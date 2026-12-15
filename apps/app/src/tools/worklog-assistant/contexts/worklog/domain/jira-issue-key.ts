import type { JiraBaseUrl } from "../../../shared/ports/jira-gateway.port.ts";

/** Khoá ticket Jira mặc định: khoá dự án chữ hoa + `-` + số dương (090 D-3; mẫu khoá dự án riêng của công ty: cần kiểm chứng). */
const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,254}-[1-9][0-9]{0,17}$/;

/** Khoá ticket đúng dạng (090 D-3). Khoá sai không bao giờ vào đường dẫn hay URL. Thuần. */
export function isJiraIssueKey(raw: unknown): raw is string {
  return typeof raw === "string" && ISSUE_KEY.test(raw);
}

/**
 * Link mở ticket trên Jira: `<baseUrl>/browse/<key>` (giữ đường dẫn ngữ cảnh). `key` phải qua `isJiraIssueKey` (adapter và fake đã
 * kiểm); khoá sai là lỗi lập trình → ném.
 */
export function jiraBrowseUrlOf(baseUrl: JiraBaseUrl, key: string): string {
  if (!isJiraIssueKey(key)) throw new TypeError("khoá ticket Jira sai dạng");
  return `${baseUrl}/browse/${key}`;
}
