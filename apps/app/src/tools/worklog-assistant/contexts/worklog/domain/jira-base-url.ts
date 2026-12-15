import type { JiraBaseUrl } from "../../../shared/ports/jira-gateway.port.ts";

/** Độ dài tối đa của địa chỉ Jira (088 D-5). */
export const JIRA_BASE_URL_MAX_LENGTH = 2048;

/** Lý do từ chối địa chỉ Jira, theo thứ tự xét (088 D-5); cũng là `reason` của `400 invalid_jira_url`. */
export type JiraUrlRejection = "empty" | "too_long" | "has_query" | "has_fragment" | "not_absolute" | "bad_scheme" | "has_credentials" | "has_rest_path";

export type ParsedJiraBaseUrl = { readonly ok: true; readonly url: JiraBaseUrl; readonly insecure: boolean } | { readonly ok: false; readonly reason: JiraUrlRejection };

function tryUrl(s: string): URL | null {
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

/**
 * Kiểm + chuẩn hoá địa chỉ Jira (088 D-5). Trả lý do đầu tiên gặp. Chuẩn hoá: `URL.href` (host chữ thường, bỏ cổng mặc định)
 * bỏ mọi `/` cuối, giữ đường dẫn ngữ cảnh (vd `/jira`). `insecure` = scheme `http:`. Thuần.
 */
export function parseJiraBaseUrl(raw: string): ParsedJiraBaseUrl {
  const s = raw.trim();
  if (s === "") return { ok: false, reason: "empty" };
  if (s.length > JIRA_BASE_URL_MAX_LENGTH) return { ok: false, reason: "too_long" };
  if (s.includes("?")) return { ok: false, reason: "has_query" };
  if (s.includes("#")) return { ok: false, reason: "has_fragment" };
  const u = tryUrl(s);
  if (!u || u.host === "") return { ok: false, reason: "not_absolute" };
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, reason: "bad_scheme" };
  if (u.username !== "" || u.password !== "") return { ok: false, reason: "has_credentials" };
  if (u.pathname.split("/").includes("rest")) return { ok: false, reason: "has_rest_path" };
  const url = u.href.replace(/\/+$/, "");
  if (url.length > JIRA_BASE_URL_MAX_LENGTH) return { ok: false, reason: "too_long" };
  return { ok: true, url: url as JiraBaseUrl, insecure: u.protocol === "http:" };
}
