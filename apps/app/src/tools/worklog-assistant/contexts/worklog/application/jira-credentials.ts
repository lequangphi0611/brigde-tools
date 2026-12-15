import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { SealedSecret, SecretCipher } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraAuth, JiraBaseUrl, JiraFlavor, JiraIdentity } from "../../../shared/ports/jira-gateway.port.ts";
import { decodeJiraCloudSecret } from "../domain/jira-cloud-auth.ts";
import { connectionStateOf, type JiraConnectionState } from "../domain/jira-connection.ts";
import { parseJiraPat } from "../domain/jira-pat.ts";
import type { JiraConnectionRepository, StoredJiraLink, StoredJiraPat } from "./jira-connection-repository.port.ts";
import type { JiraConnectionView } from "./jira-connection-view.ts";
import { jiraLine } from "./jira-line.ts";
import { jiraCloudContext, jiraPatContext } from "./jira-pat-seal.ts";
import { readJiraBaseUrl, readJiraFlavor } from "./jira-setup.ts";

/** Phụ thuộc chung của các use case Kết nối Jira (089). */
export interface JiraConnectionDeps {
  readonly repository: JiraConnectionRepository;
  readonly cipher: SecretCipher;
  readonly settings: SettingStore;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
}

/** Ảnh chụp kết nối của một người, KHÔNG có bản rõ token (dùng để dựng view và danh sách). */
export interface JiraConnectionSnapshot {
  readonly state: JiraConnectionState;
  readonly link: StoredJiraLink | null;
  readonly pat: StoredJiraPat | null;
}

/** Hiện trạng Jira (địa chỉ + loại) mà thông tin đăng nhập phải khớp mới được mở. */
interface CurrentJira {
  readonly url: JiraBaseUrl;
  readonly flavor: JiraFlavor;
}

/**
 * Bản rõ thông tin đăng nhập chỉ khi nó gắn đúng địa chỉ hiện tại **và** loại của nó = loại của liên kết = loại hiện tại (102 D-5), và mở
 * được; còn lại `null`. Chỉ file này gọi `cipher.open` (089 D-7, 102 D-13). Server: PAT (`jira/pat`); Cloud: gói `{ email, apiToken }`
 * (`jira/cloud`) → `JiraCloudAuth`. Ngữ cảnh niêm phong chọn theo `flavor` của hàng, nên gói của loại này không mở được như loại kia.
 */
function openCredential(deps: JiraConnectionDeps, pat: StoredJiraPat, link: StoredJiraLink | null, current: CurrentJira, userId: number): JiraAuth | null {
  // Token gắn địa chỉ lúc lưu: địa chỉ đã đổi thì không mở (không bao giờ có cơ hội gửi tới địa chỉ khác).
  if (pat.jiraBaseUrl !== current.url) return null;
  // (102) Loại đã đổi: không mở (bí mật của loại này không bao giờ đi tới loại kia).
  if (!flavorMatches(pat, link, current.flavor)) return null;
  if ((pat.flavor ?? "server") === "cloud") {
    const opened = deps.cipher.open(pat.sealedToken, jiraCloudContext(userId));
    if (!opened.ok) return null;
    const secret = decodeJiraCloudSecret(opened.plain);
    return secret === null ? null : { flavor: "cloud", email: secret.email, apiToken: secret.apiToken };
  }
  const opened = deps.cipher.open(pat.sealedToken, jiraPatContext(userId));
  if (!opened.ok) return null;
  const parsed = parseJiraPat(opened.plain);
  return parsed.ok ? parsed.token : null;
}

/** Loại của thông tin đăng nhập và (nếu có) của liên kết đều bằng loại hiện tại (vắng = `server`). */
function flavorMatches(pat: StoredJiraPat, link: StoredJiraLink | null, current: JiraFlavor): boolean {
  return (pat.flavor ?? "server") === current && (link === null || (link.flavor ?? "server") === current);
}

function read(deps: JiraConnectionDeps, userId: number, url: JiraBaseUrl): JiraConnectionSnapshot & { readonly token: JiraAuth | null; readonly flavor: JiraFlavor } {
  const current: CurrentJira = { url, flavor: readJiraFlavor(deps.settings) };
  const link = deps.repository.linkOf(userId);
  const pat = deps.repository.patOf(userId);
  const token = pat ? openCredential(deps, pat, link, current, userId) : null;
  const openable = pat !== null && pat.jiraBaseUrl === url && flavorMatches(pat, link, current.flavor);
  const state = connectionStateOf({
    currentBaseUrl: url,
    currentFlavor: current.flavor,
    linked: link !== null,
    ...(link?.flavor !== undefined ? { linkFlavor: link.flavor } : {}),
    pat: pat
      ? { jiraBaseUrl: pat.jiraBaseUrl, ...(pat.flavor !== undefined ? { flavor: pat.flavor } : {}), readable: !openable || token !== null, rejectedReason: pat.rejectedReason }
      : null,
  });
  return { state, link, pat, token, flavor: current.flavor };
}

/** Ảnh chụp kết nối (089 D-1); `null` khi chưa đặt địa chỉ Jira. Không log, không cache. */
export function jiraConnectionSnapshot(deps: JiraConnectionDeps, userId: number): JiraConnectionSnapshot | null {
  const current = readJiraBaseUrl(deps.settings);
  if (current === null) return null;
  const { state, link, pat } = read(deps, userId, current.url);
  return { state, link, pat };
}

/** View cho trình duyệt (089 D-6): chỉ `displayName`, `linkedAt` của liên kết; dạng che và `updatedAt` chỉ khi có PAT dùng được/cần nhập lại. */
export function jiraConnectionViewOf(snapshot: JiraConnectionSnapshot): JiraConnectionView {
  const link = snapshot.link ? { displayName: snapshot.link.displayName, linkedAt: snapshot.link.linkedAt } : null;
  if (snapshot.state.state === "not_connected" || snapshot.pat === null) return { state: "not_connected", link };
  return {
    state: snapshot.state.state,
    ...(snapshot.state.state === "needs_reentry" ? { reason: snapshot.state.reason } : {}),
    masked: snapshot.pat.tokenHint,
    updatedAt: snapshot.pat.updatedAt,
    link,
  };
}

/** Thông tin xác thực Jira của một người để gọi Jira thay họ (089 D-7). Giữ trong bộ nhớ một lần gọi; không log, không trả trình duyệt. */
export interface JiraCredential {
  readonly ok: true;
  readonly userId: number;
  /** Địa chỉ PAT gắn lúc lưu (= địa chỉ hiện tại). Chỉ gửi token tới đây. */
  readonly baseUrl: JiraBaseUrl;
  /**
   * (102 D-4) Xác thực để truyền nguyên cho cổng Jira: chuỗi PAT (Server) hoặc `JiraCloudAuth` (Cloud). Giữ tên `token` (test Server có
   * sẵn). Không use case nào đọc `email`/`apiToken` bên trong.
   */
  readonly token: JiraAuth;
  /** (102) Loại Jira của thông tin đăng nhập (= loại hiện tại = loại của liên kết). */
  readonly flavor: JiraFlavor;
  /** `linkedAt` (092): ISO UTC của lần liên kết định danh đầu (giữ khi thay PAT); mốc đầu cửa sổ đếm ngày thiếu. */
  readonly link: { readonly jiraKey: string; readonly jiraName: string; readonly linkedAt: string };
  /** Dạng niêm phong của PAT đã đọc: chặn đánh dấu nhầm PAT đã được thay trong lúc gọi Jira. */
  readonly patRef: SealedSecret;
}

export type JiraCredentialResult = JiraCredential | { readonly ok: false; readonly reason: "jira_url_not_set" | "not_connected" | "needs_reentry" };

/**
 * Cổng duy nhất của Worklog tới PAT bản rõ (089 D-7): đọc mỗi lần (không cache), chỉ trả khi `connected`. Báo lại kết quả dùng token
 * (401, định danh) để đánh dấu "cần nhập lại" — ghi một dòng `[jira] PAT_NEEDS_REENTRY` khi trạng thái chuyển.
 */
export class JiraCredentials {
  constructor(private readonly deps: JiraConnectionDeps) {}

  forUser(userId: number): JiraCredentialResult {
    const current = readJiraBaseUrl(this.deps.settings);
    if (current === null) return { ok: false, reason: "jira_url_not_set" };
    const { state, link, pat, token, flavor } = read(this.deps, userId, current.url);
    if (state.state === "not_connected") return { ok: false, reason: "not_connected" };
    if (state.state === "needs_reentry" || link === null || pat === null || token === null) return { ok: false, reason: "needs_reentry" };
    return { ok: true, userId, baseUrl: current.url, token, flavor, link: { jiraKey: link.jiraKey, jiraName: link.jiraName, linkedAt: link.linkedAt }, patRef: pat.sealedToken };
  }

  /** Jira trả 401 cho token này: đánh dấu `jira_rejected` (tới lần Lưu kế tiếp). Không thử lại. */
  reportUnauthorized(credential: JiraCredential): void {
    if (this.deps.repository.markPatRejected(credential.userId, "jira_rejected", credential.patRef)) {
      this.deps.log(jiraLine.patNeedsReentry(credential.userId, "jira_rejected"));
    }
  }

  /** Jira trả định danh cho token này: cùng `key` → làm mới tên (`same`); khác `key` → đánh dấu `identity_changed` (`changed`). */
  reportIdentity(credential: JiraCredential, identity: JiraIdentity): "same" | "changed" {
    const { repository, clock } = this.deps;
    const outcome = this.deps.unitOfWork.run(() => {
      const link = repository.linkOf(credential.userId);
      if (link !== null && link.jiraKey === identity.key) {
        repository.refreshLink(credential.userId, identity.name, identity.displayName, clock.now().toISOString());
        return { kind: "same" as const, marked: false };
      }
      return { kind: "changed" as const, marked: repository.markPatRejected(credential.userId, "identity_changed", credential.patRef) };
    });
    if (outcome.marked) this.deps.log(jiraLine.patNeedsReentry(credential.userId, "identity_changed"));
    return outcome.kind;
  }
}
