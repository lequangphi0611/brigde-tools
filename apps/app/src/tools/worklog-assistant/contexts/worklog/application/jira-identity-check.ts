import type { JiraGateway, JiraIdentity, JiraWhoAmI } from "../../../shared/ports/jira-gateway.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraCheckOf, type JiraCheckDto } from "./jira-issue-check.ts";

export type JiraIdentityCheck =
  | { readonly ok: true; readonly identity: JiraIdentity }
  | { readonly ok: false; readonly error: "needs_reentry"; readonly reason?: "identity_changed" }
  | { readonly ok: false; readonly error: "identity_check_failed"; readonly check: JiraCheckDto };

/**
 * Kiểm danh tính trước khi ghi lên Jira (096 D-9 bước 5, ADR-0044 "Bổ sung 089" mục 5; 204 dùng chung): `whoAmI` đúng một lần bằng credential
 * của `JiraCredentials.forUser`. Token của người khác hoặc 401 → đánh dấu cần nhập lại; lỗi khác → không ghi gì.
 */
export async function checkJiraIdentity(
  deps: { readonly credentials: Pick<JiraCredentials, "reportUnauthorized" | "reportIdentity">; readonly gateway: Pick<JiraGateway, "whoAmI"> },
  credential: JiraCredential,
  timeoutMs: number,
): Promise<JiraIdentityCheck> {
  let who: JiraWhoAmI;
  try {
    who = await deps.gateway.whoAmI(credential.baseUrl, credential.token, { timeoutMs });
  } catch {
    who = { kind: "unreachable", reason: "network" }; // message có thể chứa token/địa chỉ
  }
  if (who.kind === "ok") {
    if (deps.credentials.reportIdentity(credential, who.identity) === "changed") return { ok: false, error: "needs_reentry", reason: "identity_changed" };
    return { ok: true, identity: who.identity };
  }
  if (who.kind === "unauthorized") {
    deps.credentials.reportUnauthorized(credential);
    return { ok: false, error: "needs_reentry" };
  }
  return { ok: false, error: "identity_check_failed", check: jiraCheckOf(who) };
}
