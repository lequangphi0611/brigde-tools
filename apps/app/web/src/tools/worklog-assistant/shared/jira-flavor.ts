import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

/**
 * Loại Jira của app (102 D-2): `GET /api/worklog-assistant/jira-flavor` → `{ flavor }`, đọc được bởi mọi người được cấp tool. Dùng chung
 * cho Cài đặt Jira (admin), khối Kết nối Jira và câu "chưa kết nối" ở trang chủ tool, ngày, lịch, hộp log. Không mang bí mật nào.
 */
export type JiraFlavor = "server" | "cloud";

export const JIRA_FLAVORS: readonly JiraFlavor[] = ["server", "cloud"];

export const jiraFlavorQueryKey = ["worklog-assistant", "jira-flavor"] as const;

/** JSON thô → loại; sai dạng → `null` (query báo lỗi tải). */
export function parseJiraFlavor(json: unknown): JiraFlavor | null {
  const flavor = typeof json === "object" && json !== null ? (json as { flavor?: unknown }).flavor : undefined;
  return flavor === "server" || flavor === "cloud" ? flavor : null;
}

export const fetchJiraFlavor = (signal?: AbortSignal): Promise<FetchResult<JiraFlavor | null>> =>
  getJson("/api/worklog-assistant/jira-flavor", signal, parseJiraFlavor);

/**
 * Loại dùng cho câu "chưa kết nối" (102 mục UI): chỉ khi đã tải được và là `cloud` thì nói "email và API token"; đang tải hay lỗi → câu
 * Server (câu 089/090/091 nguyên văn).
 */
export const copyFlavorOf = (flavor: JiraFlavor | undefined): JiraFlavor => (flavor === "cloud" ? "cloud" : "server");
