import type { SealContext, SecretKind } from "../../../../../shared/ports/secret-cipher.port.ts";

/** Loại bí mật Jira PAT trong kernel (089 D-3, ADR-0043): không gian tên `jira`, trường `pat`. */
export const JIRA_PAT_KIND: SecretKind = { namespace: "jira", field: "pat" };

/** Ngữ cảnh niêm phong PAT của một người: AAD `bt-jira:v1:pat:user:<id>`; hoán đổi giữa hai người thì không mở được. */
export const jiraPatContext = (userId: number): SealContext => ({ kind: JIRA_PAT_KIND, subject: `user:${userId}` });
