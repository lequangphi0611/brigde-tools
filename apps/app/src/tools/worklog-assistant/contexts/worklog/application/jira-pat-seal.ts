import type { SealContext, SecretKind } from "../../../../../shared/ports/secret-cipher.port.ts";

/** Loại bí mật Jira PAT trong kernel (089 D-3, ADR-0043): không gian tên `jira`, trường `pat`. */
export const JIRA_PAT_KIND: SecretKind = { namespace: "jira", field: "pat" };

/** Ngữ cảnh niêm phong PAT của một người: AAD `bt-jira:v1:pat:user:<id>`; hoán đổi giữa hai người thì không mở được. */
export const jiraPatContext = (userId: number): SealContext => ({ kind: JIRA_PAT_KIND, subject: `user:${userId}` });

/**
 * Loại bí mật thông tin đăng nhập Jira Cloud (102 D-5, ADR-0047): không gian tên `jira`, trường `cloud`. Bản rõ là gói JSON
 * `{"email","apiToken"}` (`encodeJiraCloudSecret`); AAD khác PAT nên gói Cloud không mở được như PAT và ngược lại.
 */
export const JIRA_CLOUD_KIND: SecretKind = { namespace: "jira", field: "cloud" };

/** Ngữ cảnh niêm phong thông tin đăng nhập Cloud của một người: AAD `bt-jira:v1:cloud:user:<id>`. */
export const jiraCloudContext = (userId: number): SealContext => ({ kind: JIRA_CLOUD_KIND, subject: `user:${userId}` });
