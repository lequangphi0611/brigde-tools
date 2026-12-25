import { maskSlackUserToken, type SlackCheckFailure, type SlackConnectionState } from "../domain/slack-connection.ts";
import { parseSlackUserToken } from "../domain/slack-user-token.ts";
import { catchupLine } from "./catchup-line.ts";
import { allowedWorkspaceOf, askSlack, judgeSlackAuth, slackTokenContext, type SlackConnectionDeps, type SlackCredentials, type VerifySlackResult } from "./slack-credentials.ts";

/** Một workspace trong danh sách và kết nối của chính người gọi ở đó. Không token, team id, user id Slack. */
export type SlackConnectionView = { readonly workspaceId: number; readonly name: string; readonly host: string } & (
  | { readonly state: "not_connected" }
  | (Exclude<SlackConnectionState, { state: "not_connected" }> & { readonly tokenHint: string; readonly savedAt: string; readonly checkedAt: string })
);

export type SaveSlackTokenError = "token_not_user" | "token_invalid" | "workspace_not_found" | "secret_store_unavailable";

export type SaveSlackTokenResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: SaveSlackTokenError }
  | { readonly ok: false; readonly error: "slack_check_failed"; readonly check: SlackCheckFailure };

/** Kết nối Slack của chính người gọi (174): xem, lưu hoặc thay token, kiểm tra, xoá. `userId` luôn lấy từ phiên. */
export class SlackConnections {
  constructor(
    private readonly deps: SlackConnectionDeps,
    private readonly credentials: SlackCredentials,
  ) {}

  /** Không gọi Slack, không log. */
  list(userId: number): readonly SlackConnectionView[] {
    const stored = new Map(this.deps.connections.listOf(userId).map((c) => [c.workspaceId, c]));
    return this.deps.workspaces.list().map(({ id, name, host }) => {
      const connection = stored.get(id) ?? null;
      const state = this.credentials.stateOf(connection);
      if (connection === null || state.state === "not_connected") return { workspaceId: id, name, host, state: "not_connected" };
      return { workspaceId: id, name, host, ...state, tokenHint: connection.tokenHint, savedAt: connection.savedAt, checkedAt: connection.checkedAt };
    });
  }

  /**
   * Lưu hoặc thay token: kiểm dạng → workspace → `auth.test` một lần → scope, workspace, tổ chức → niêm phong → ghi. Trong transaction ghi,
   * đối chiếu lại với cấu hình lúc đó (workspace có thể vừa bị xoá). Mọi từ chối không ghi gì, kết nối cũ giữ nguyên.
   */
  async save(userId: number, workspaceId: number, raw: string, opts: { readonly signal?: AbortSignal } = {}): Promise<SaveSlackTokenResult> {
    const parsed = parseSlackUserToken(raw);
    if (!parsed.ok) return this.refuse(userId, workspaceId, parsed.reason);
    if (allowedWorkspaceOf(this.deps, workspaceId) === null) return this.refuse(userId, workspaceId, "workspace_not_found");
    const asked = await askSlack(this.deps, parsed.token, opts.signal);
    // Đối chiếu trước khi niêm phong, để lần lưu bị từ chối không tạo khoá chủ.
    const early = judgeSlackAuth(this.deps, userId, workspaceId, asked);
    if (early === null) return this.refuse(userId, workspaceId, "workspace_not_found");
    if (!early.ok) return this.refuseCheck(userId, workspaceId, early.failure);

    let sealedToken: string;
    try {
      sealedToken = this.deps.cipher.seal(parsed.token, slackTokenContext(userId, workspaceId)).sealed;
    } catch {
      return this.refuse(userId, workspaceId, "secret_store_unavailable");
    }
    const { connections, unitOfWork, clock, log } = this.deps;
    const outcome = unitOfWork.run(() => {
      const check = judgeSlackAuth(this.deps, userId, workspaceId, asked);
      if (check === null || !check.ok) return { check, replaced: false };
      const at = clock.now().toISOString();
      const replaced = connections.of(userId, workspaceId) !== null;
      const { teamId, userId: slackUserId, enterpriseId } = check.identity;
      connections.save({ userId, workspaceId, sealedToken, tokenHint: maskSlackUserToken(parsed.token), teamId, slackUserId, enterpriseId, rejectedReason: null, savedAt: at, checkedAt: at });
      return { check, replaced };
    });
    if (outcome.check === null) return this.refuse(userId, workspaceId, "workspace_not_found");
    if (!outcome.check.ok) return this.refuseCheck(userId, workspaceId, outcome.check.failure);
    log(catchupLine.tokenSaved(userId, workspaceId, outcome.replaced));
    return { ok: true };
  }

  check(userId: number, workspaceId: number, opts: { readonly signal?: AbortSignal } = {}): Promise<VerifySlackResult> {
    return this.credentials.verify(userId, workspaceId, opts);
  }

  /** Xoá hẳn token trong app; không gọi Slack (token trên Slack vẫn sống tới khi người dùng thu hồi). Chưa kết nối thì coi như xong. */
  remove(userId: number, workspaceId: number): { readonly ok: true } | { readonly ok: false; readonly error: "workspace_not_found" } {
    if (this.deps.connections.delete(userId, workspaceId)) {
      this.deps.log(catchupLine.tokenDeleted(userId, workspaceId));
      return { ok: true };
    }
    return this.deps.workspaces.list().some((w) => w.id === workspaceId) ? { ok: true } : { ok: false, error: "workspace_not_found" };
  }

  private refuse(userId: number, workspaceId: number, error: SaveSlackTokenError): SaveSlackTokenResult {
    this.deps.log(catchupLine.tokenRefused(userId, workspaceId, error));
    return { ok: false, error };
  }

  private refuseCheck(userId: number, workspaceId: number, check: SlackCheckFailure): SaveSlackTokenResult {
    this.deps.log(catchupLine.tokenRefused(userId, workspaceId, check.reason));
    return { ok: false, error: "slack_check_failed", check };
  }
}
