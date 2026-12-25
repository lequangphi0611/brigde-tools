import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { SealContext, SealedSecret, SecretCipher, SecretKind } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { SlackAuthInfo, SlackCallFailure, SlackGateway, SlackResult, SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import { hostWithinDomain, type AllowedWorkspace } from "../domain/allowed-workspace.ts";
import {
  checkSlackAuth,
  rejectionOf,
  slackCallRefusal,
  slackConnectionStateOf,
  type SlackAuthCheck,
  type SlackCheckFailure,
  type SlackConnectionState,
} from "../domain/slack-connection.ts";
import { parseSlackUserToken } from "../domain/slack-user-token.ts";
import type { AllowedWorkspaceRepository } from "./allowed-workspace-repository.port.ts";
import { catchupLine } from "./catchup-line.ts";
import type { SlackConnectionRepository, StoredSlackConnection } from "./slack-connection-repository.port.ts";
import { readSlackDomain } from "./source-settings.ts";

/** Hạn một lần `auth.test` khi lưu hay kiểm lại token. */
export const SLACK_AUTH_TIMEOUT_MS = 15_000;

/** Loại bí mật của user token Slack trong kernel (174, ADR-0043). */
export const SLACK_USER_TOKEN_KIND: SecretKind = { namespace: "slack", field: "user_token" };

/** AAD `bt-slack:v1:user_token:user:<id>:workspace:<id>`: chép sang người hay workspace khác thì không mở được. */
export const slackTokenContext = (userId: number, workspaceId: number): SealContext => ({
  kind: SLACK_USER_TOKEN_KIND,
  subject: `user:${userId}:workspace:${workspaceId}`,
});

/** Phụ thuộc chung của Kết nối Slack (174). */
export interface SlackConnectionDeps {
  readonly connections: SlackConnectionRepository;
  readonly workspaces: Pick<AllowedWorkspaceRepository, "list">;
  readonly settings: SettingStore;
  readonly slack: Pick<SlackGateway, "authTest">;
  readonly cipher: SecretCipher;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** Chỉ nhận dòng dựng từ `catchupLine`. */
  readonly log: (line: string) => void;
}

/** Workspace trong danh sách và còn nằm trong domain được phép; không thì `null`. */
export function allowedWorkspaceOf(deps: Pick<SlackConnectionDeps, "workspaces" | "settings">, workspaceId: number): AllowedWorkspace | null {
  const domain = readSlackDomain(deps.settings);
  const workspace = deps.workspaces.list().find((w) => w.id === workspaceId);
  return domain !== null && workspace !== undefined && hostWithinDomain(domain, workspace.host) ? workspace : null;
}

/** Hỏi `auth.test` đúng một lần, không gọi lại. Adapter không ném theo hợp đồng; nếu ném thì message (có thể chứa token) không đi tiếp. */
export async function askSlack(deps: Pick<SlackConnectionDeps, "slack">, token: SlackUserToken, signal: AbortSignal | undefined): Promise<SlackResult<SlackAuthInfo>> {
  try {
    return await deps.slack.authTest(token, { timeoutMs: SLACK_AUTH_TIMEOUT_MS, ...(signal ? { signal } : {}) });
  } catch {
    return { ok: false, failure: { kind: "unreachable", reason: "network" } };
  }
}

/** Đối chiếu câu trả lời của Slack với cấu hình **hiện tại**. `null` = workspace không còn trong danh sách. */
export function judgeSlackAuth(deps: SlackConnectionDeps, userId: number, workspaceId: number, asked: SlackResult<SlackAuthInfo>): SlackAuthCheck | null {
  const domain = readSlackDomain(deps.settings);
  const workspace = allowedWorkspaceOf(deps, workspaceId);
  if (domain === null || workspace === null) return null;
  if (!asked.ok) return { ok: false, failure: slackCallRefusal(asked.failure) };
  return checkSlackAuth(asked.value, { domain, workspace, workspaces: deps.workspaces.list(), otherEnterpriseIds: deps.connections.otherEnterpriseIds(userId, workspaceId) });
}

/** Token bản rõ của một người ở một workspace, cho một lần dùng. Không log, không trả trình duyệt, không giữ lại. */
export interface SlackCredential {
  readonly ok: true;
  readonly userId: number;
  readonly workspace: AllowedWorkspace;
  readonly token: SlackUserToken;
  /** Mã người Slack của chủ token (người đọc memo). */
  readonly slackUserId: string;
  /** Dạng niêm phong đã đọc: không đánh dấu nhầm token vừa được thay trong lúc gọi Slack. */
  readonly ref: SealedSecret;
}

export type SlackCredentialResult = SlackCredential | { readonly ok: false; readonly reason: "workspace_not_found" | "not_connected" | "needs_reentry" };

export type VerifySlackResult =
  | { readonly kind: "ok" }
  | { readonly kind: "failed"; readonly failure: SlackCheckFailure }
  | { readonly kind: "unusable"; readonly reason: "workspace_not_found" | "not_connected" | "secret_unreadable" };

/** Cổng duy nhất tới token Slack bản rõ (174): chỉ file này mở niêm phong. Đọc lại mỗi lần, không cache. */
export class SlackCredentials {
  constructor(private readonly deps: SlackConnectionDeps) {}

  /** Trạng thái của một hàng đã lưu; thử mở niêm phong để biết còn đọc được không. */
  stateOf(stored: StoredSlackConnection | null): SlackConnectionState {
    return slackConnectionStateOf(stored === null ? null : { readable: this.open(stored) !== null, rejectedReason: stored.rejectedReason });
  }

  /** Token chỉ khi `connected`. Không gọi Slack. */
  forUser(userId: number, workspaceId: number): SlackCredentialResult {
    const workspace = allowedWorkspaceOf(this.deps, workspaceId);
    if (workspace === null) return { ok: false, reason: "workspace_not_found" };
    const stored = this.deps.connections.of(userId, workspaceId);
    if (stored === null) return { ok: false, reason: "not_connected" };
    const token = this.open(stored);
    if (token === null || stored.rejectedReason !== null) return { ok: false, reason: "needs_reentry" };
    return { ok: true, userId, workspace, token, slackUserId: stored.slackUserId, ref: stored.sealedToken };
  }

  /**
   * Kiểm lại token đã lưu bằng `auth.test` (AC-7): đủ các bước như lúc lưu, kể cả khi đang cần nhập lại. Đạt → `connected`; không đạt →
   * đánh dấu; Slack không trả lời được → giữ nguyên. 176 gọi trước mỗi lần tạo memo (ADR-0070).
   */
  async verify(userId: number, workspaceId: number, opts: { readonly signal?: AbortSignal } = {}): Promise<VerifySlackResult> {
    const { connections, unitOfWork, clock, log } = this.deps;
    if (allowedWorkspaceOf(this.deps, workspaceId) === null) return { kind: "unusable", reason: "workspace_not_found" };
    const stored = connections.of(userId, workspaceId);
    if (stored === null) return { kind: "unusable", reason: "not_connected" };
    const token = this.open(stored);
    if (token === null) return { kind: "unusable", reason: "secret_unreadable" };
    const asked = await askSlack(this.deps, token, opts.signal);
    const outcome = unitOfWork.run(() => {
      const check = judgeSlackAuth(this.deps, userId, workspaceId, asked);
      if (check === null) return null;
      if (check.ok) {
        connections.markChecked(userId, workspaceId, clock.now().toISOString(), stored.sealedToken);
        return { check, marked: null };
      }
      const rejection = rejectionOf(check.failure);
      const marked = rejection !== null && connections.markRejected(userId, workspaceId, rejection, stored.sealedToken) ? rejection : null;
      return { check, marked };
    });
    if (outcome === null) return { kind: "unusable", reason: "workspace_not_found" };
    log(catchupLine.tokenCheck(userId, workspaceId, outcome.check.ok ? "ok" : outcome.check.failure.reason));
    if (outcome.marked !== null) log(catchupLine.tokenNeedsReentry(userId, workspaceId, outcome.marked));
    return outcome.check.ok ? { kind: "ok" } : { kind: "failed", failure: outcome.check.failure };
  }

  /** Slack trả lỗi khi đang dùng token (175, 176): chỉ lỗi từ chối chính token mới đánh dấu cần nhập lại. */
  reportFailure(credential: SlackCredential, failure: SlackCallFailure): void {
    const rejection = rejectionOf(slackCallRefusal(failure));
    if (rejection === null) return;
    const { userId, workspace, ref } = credential;
    if (this.deps.connections.markRejected(userId, workspace.id, rejection, ref)) this.deps.log(catchupLine.tokenNeedsReentry(userId, workspace.id, rejection));
  }

  private open(stored: StoredSlackConnection): SlackUserToken | null {
    const opened = this.deps.cipher.open(stored.sealedToken, slackTokenContext(stored.userId, stored.workspaceId));
    if (!opened.ok) return null;
    const parsed = parseSlackUserToken(opened.plain);
    return parsed.ok ? parsed.token : null;
  }
}
