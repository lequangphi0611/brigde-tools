import type { JiraGateway, JiraWhoAmI } from "../../../shared/ports/jira-gateway.port.ts";
import { JIRA_CHECK_TIMEOUT_MS } from "./check-jira-server.ts";
import { tokenCheckOf, whoAmILogDetail, type JiraConnectionView, type JiraTokenCheckDto } from "./jira-connection-view.ts";
import type { GetJiraConnection } from "./jira-connection.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";

export type CheckJiraConnectionResult =
  | { readonly ok: true; readonly result: JiraTokenCheckDto; readonly view: JiraConnectionView }
  | { readonly ok: false; readonly error: "jira_url_not_set" | "not_connected" | "needs_reentry" };

/**
 * Kiểm tra kết nối (089 D-4): chỉ khi `connected` (qua `JiraCredentials`, nên token chỉ tới địa chỉ đã gắn) → một lần `whoAmI`.
 * 401 → `jira_rejected`; khác key → `identity_changed`; cùng key → làm mới tên; lỗi tạm không đổi trạng thái. Ghi một dòng
 * `[jira] PAT_CHECK` mỗi lần gọi Jira.
 */
export class CheckJiraConnection {
  constructor(
    private readonly deps: {
      readonly credentials: JiraCredentials;
      readonly gateway: JiraGateway;
      readonly connection: GetJiraConnection;
      readonly log: (line: string) => void;
    },
  ) {}

  async check(userId: number, opts: { readonly signal?: AbortSignal } = {}): Promise<CheckJiraConnectionResult> {
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };
    const who = await this.whoAmI(credential, opts.signal);
    let result: JiraTokenCheckDto;
    if (who.kind === "ok") {
      result = this.deps.credentials.reportIdentity(credential, who.identity) === "same" ? { kind: "ok" } : { kind: "identity_changed" };
    } else {
      if (who.kind === "unauthorized") this.deps.credentials.reportUnauthorized(credential);
      result = tokenCheckOf(who);
    }
    this.deps.log(jiraLine.patCheck(userId, result.kind, { ...whoAmILogDetail(who), flavor: credential.flavor }));
    const view = this.deps.connection.read(userId);
    if (!view.ok) return { ok: false, error: view.error };
    return { ok: true, result, view: view.view };
  }

  private async whoAmI(credential: JiraCredential, signal: AbortSignal | undefined): Promise<JiraWhoAmI> {
    try {
      return await this.deps.gateway.whoAmI(credential.baseUrl, credential.token, { timeoutMs: JIRA_CHECK_TIMEOUT_MS, ...(signal ? { signal } : {}) });
    } catch {
      return { kind: "unreachable", reason: "network" }; // message có thể chứa token/địa chỉ: không đi tiếp
    }
  }
}
