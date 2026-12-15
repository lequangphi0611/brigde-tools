import type { SealContext } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { JiraAuth, JiraBaseUrl, JiraCloudAuth, JiraFlavor, JiraGateway, JiraIdentity, JiraWhoAmI } from "../../../shared/ports/jira-gateway.port.ts";
import { encodeJiraCloudSecret, maskJiraApiToken, parseJiraApiToken, parseJiraEmail } from "../domain/jira-cloud-auth.ts";
import { decideIdentityLink } from "../domain/jira-identity.ts";
import { maskJiraPat, parseJiraPat } from "../domain/jira-pat.ts";
import { JIRA_CHECK_TIMEOUT_MS } from "./check-jira-server.ts";
import { tokenCheckOf, whoAmILogDetail, type JiraConnectionView, type JiraTokenCheckDto } from "./jira-connection-view.ts";
import { jiraConnectionSnapshot, jiraConnectionViewOf, type JiraConnectionDeps } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import { jiraCloudContext, jiraPatContext } from "./jira-pat-seal.ts";
import { readJiraBaseUrl, readJiraFlavor } from "./jira-setup.ts";

export type GetJiraConnectionResult = { readonly ok: true; readonly view: JiraConnectionView } | { readonly ok: false; readonly error: "jira_url_not_set" };

/** Đọc Kết nối Jira của chính người gọi (089 D-4). Không gọi Jira, không log. */
export class GetJiraConnection {
  constructor(private readonly deps: JiraConnectionDeps) {}

  read(userId: number): GetJiraConnectionResult {
    const snapshot = jiraConnectionSnapshot(this.deps, userId);
    return snapshot === null ? { ok: false, error: "jira_url_not_set" } : { ok: true, view: jiraConnectionViewOf(snapshot) };
  }
}

export type SaveJiraTokenResult =
  | { readonly ok: true; readonly view: JiraConnectionView }
  | { readonly ok: false; readonly error: SaveJiraTokenError }
  | { readonly ok: false; readonly error: "jira_check_failed"; readonly check: JiraTokenCheckDto };

/** Mã từ chối Lưu thông tin đăng nhập (089 D-6; 102 D-8 thêm `invalid_email`, `flavor_mismatch`). */
export type SaveJiraTokenError =
  | "jira_url_not_set"
  | "invalid_token"
  | "invalid_email"
  | "flavor_mismatch"
  | "identity_mismatch"
  | "identity_linked_elsewhere"
  | "secret_store_unavailable";

/**
 * Thông tin đăng nhập người dùng gửi (102 D-8): chuỗi = PAT Jira Server/DC (089, giữ chữ ký cũ); `{ email, apiToken }` = Jira Cloud. Giá trị
 * thô, chưa kiểm (use case kiểm bằng domain).
 */
export type JiraCredentialInput = string | { readonly email: string; readonly apiToken: string };

/** Thông tin đăng nhập đã kiểm, sẵn sàng hỏi Jira và niêm phong. */
interface ParsedCredential {
  readonly auth: JiraAuth;
  readonly flavor: JiraFlavor;
  /** Bản rõ niêm phong: PAT (Server) hoặc gói JSON `{ email, apiToken }` (Cloud). */
  readonly plain: string;
  readonly hint: string;
  readonly context: SealContext;
}

/**
 * Lưu thông tin đăng nhập Jira (089 D-4, D-2; 102 D-4, D-5, D-6): loại của input phải bằng Loại Jira hiện tại (khác → `flavor_mismatch`, không
 * gọi Jira); Cloud kiểm email trước API token. Hỏi Jira `whoAmI` tới địa chỉ hiện tại (một lần, không thử lại) → quyết định liên kết (cùng
 * loại như 089; liên kết khác loại → `relink`, giữ `linkedAt`) → niêm phong theo loại (`jira/pat` | `jira/cloud`) → trong một transaction:
 * (tạo | làm mới | thay) liên kết + upsert thông tin đăng nhập gắn địa chỉ và loại, xoá đánh dấu. Mọi từ chối không ghi gì và ghi một dòng
 * `[jira] PAT_SAVE_REFUSED`; thành công ghi `[jira] PAT_SAVED` (Cloud thêm ` flavor=cloud`). Token, email, `accountId` không bao giờ vào
 * log hay kết quả.
 */
export class SaveJiraToken {
  constructor(private readonly deps: JiraConnectionDeps & { readonly gateway: JiraGateway }) {}

  async save(userId: number, input: JiraCredentialInput, opts: { readonly signal?: AbortSignal } = {}): Promise<SaveJiraTokenResult> {
    const { log } = this.deps;
    const current = readJiraBaseUrl(this.deps.settings);
    if (current === null) return this.refuse(userId, "jira_url_not_set");
    const flavor = readJiraFlavor(this.deps.settings);
    const inputFlavor: JiraFlavor = typeof input === "string" ? "server" : "cloud";
    if (inputFlavor !== flavor) return this.refuse(userId, "flavor_mismatch", flavor);
    const parsed = parseCredential(userId, input);
    if (!parsed.ok) return this.refuse(userId, parsed.error, flavor);
    const credential = parsed.credential;
    const who = await this.whoAmI(current.url, credential.auth, opts.signal);
    if (who.kind !== "ok") {
      log(jiraLine.patSaveRefused(userId, who.kind, { ...whoAmILogDetail(who), flavor }));
      return { ok: false, error: "jira_check_failed", check: tokenCheckOf(who) };
    }
    const identity = who.identity;
    // Quyết định trước khi niêm phong (tránh tạo khoá chủ cho lần lưu sẽ bị từ chối); quyết định lại trong transaction.
    const early = this.decide(userId, identity, flavor);
    if (early === "mismatch") return this.refuse(userId, "identity_mismatch", flavor);
    if (early === "linked_elsewhere") return this.refuse(userId, "identity_linked_elsewhere", flavor);

    let sealed: string;
    try {
      sealed = this.deps.cipher.seal(credential.plain, credential.context).sealed;
    } catch {
      // MasterKeyStoreError (không ghi được khoá chủ) hay lỗi lạ của kernel: không lưu gì, message không đi tiếp.
      return this.refuse(userId, "secret_store_unavailable", flavor);
    }

    const now = this.deps.clock.now().toISOString();
    const outcome = this.deps.unitOfWork.run(() => this.write(userId, identity, flavor, sealed, credential.hint, current.url, now));
    if (outcome === "mismatch") return this.refuse(userId, "identity_mismatch", flavor);
    if (outcome === "linked_elsewhere") return this.refuse(userId, "identity_linked_elsewhere", flavor);
    log(jiraLine.patSaved(userId, outcome === "create" ? "created" : outcome === "relink" ? "relinked" : "kept", flavor));
    const snapshot = jiraConnectionSnapshot(this.deps, userId);
    return snapshot === null ? { ok: false, error: "jira_url_not_set" } : { ok: true, view: jiraConnectionViewOf(snapshot) };
  }

  private decide(userId: number, identity: JiraIdentity, flavor: JiraFlavor) {
    const { repository } = this.deps;
    const link = repository.linkOf(userId);
    return decideIdentityLink(link, repository.linkOwnerOf(identity.key), identity, flavor);
  }

  private write(userId: number, identity: JiraIdentity, flavor: JiraFlavor, sealedToken: string, tokenHint: string, url: JiraBaseUrl, now: string) {
    const { repository } = this.deps;
    const decision = this.decide(userId, identity, flavor);
    if (decision === "mismatch" || decision === "linked_elsewhere") return decision;
    if (decision === "create") {
      const inserted = repository.insertLink({
        userId,
        jiraKey: identity.key,
        jiraName: identity.name,
        displayName: identity.displayName,
        linkedAt: now,
        refreshedAt: now,
        ...(flavor === "cloud" ? { flavor } : {}),
      });
      if (!inserted) return "linked_elsewhere" as const;
    } else if (decision === "relink") {
      // 102 D-6: liên kết khác loại được thay bằng định danh của chính token vừa kiểm; giữ `linkedAt` (cửa sổ đếm ngày thiếu 092 không đổi).
      const relinked = repository.relink(userId, { jiraKey: identity.key, jiraName: identity.name, displayName: identity.displayName, flavor }, now);
      if (!relinked) return "linked_elsewhere" as const;
    } else {
      repository.refreshLink(userId, identity.name, identity.displayName, now);
    }
    repository.savePat({ userId, sealedToken, tokenHint, jiraBaseUrl: url, rejectedReason: null, createdAt: now, updatedAt: now, ...(flavor === "cloud" ? { flavor } : {}) });
    return decision;
  }

  private async whoAmI(url: JiraBaseUrl, auth: JiraAuth, signal: AbortSignal | undefined): Promise<JiraWhoAmI> {
    try {
      return await this.deps.gateway.whoAmI(url, auth, { timeoutMs: JIRA_CHECK_TIMEOUT_MS, ...(signal ? { signal } : {}) });
    } catch {
      // Adapter không ném theo hợp đồng; lỗi lắp ráp thì coi như không tới được, và message (có thể chứa token, địa chỉ) không đi tiếp.
      return { kind: "unreachable", reason: "network" };
    }
  }

  private refuse(userId: number, error: SaveJiraTokenError, flavor?: JiraFlavor) {
    this.deps.log(jiraLine.patSaveRefused(userId, error, flavor !== undefined ? { flavor } : {}));
    return { ok: false, error } as const;
  }
}

/** Kiểm input theo loại (102 D-4): Server `parseJiraPat`; Cloud email trước (`invalid_email`) rồi API token (`invalid_token`). Thuần. */
function parseCredential(
  userId: number,
  input: JiraCredentialInput,
): { readonly ok: true; readonly credential: ParsedCredential } | { readonly ok: false; readonly error: "invalid_token" | "invalid_email" } {
  if (typeof input === "string") {
    const pat = parseJiraPat(input);
    if (!pat.ok) return { ok: false, error: "invalid_token" };
    return { ok: true, credential: { auth: pat.token, flavor: "server", plain: pat.token, hint: maskJiraPat(pat.token), context: jiraPatContext(userId) } };
  }
  const email = parseJiraEmail(input.email);
  if (!email.ok) return { ok: false, error: "invalid_email" };
  const token = parseJiraApiToken(input.apiToken);
  if (!token.ok) return { ok: false, error: "invalid_token" };
  const auth: JiraCloudAuth = { flavor: "cloud", email: email.email, apiToken: token.apiToken };
  return {
    ok: true,
    credential: {
      auth,
      flavor: "cloud",
      plain: encodeJiraCloudSecret({ email: email.email, apiToken: token.apiToken }),
      hint: maskJiraApiToken(token.apiToken),
      context: jiraCloudContext(userId),
    },
  };
}

/** Xoá PAT của chính người gọi (089 D-4): giữ liên kết; idempotent; `[jira] PAT_DELETED` chỉ khi có PAT bị xoá. */
export class DeleteJiraToken {
  constructor(private readonly deps: JiraConnectionDeps) {}

  delete(userId: number): GetJiraConnectionResult {
    if (this.deps.repository.deletePat(userId)) this.deps.log(jiraLine.patDeleted(userId));
    return new GetJiraConnection(this.deps).read(userId);
  }
}
