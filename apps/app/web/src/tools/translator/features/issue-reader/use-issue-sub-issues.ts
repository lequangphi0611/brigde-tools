import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { fetchIssueSubIssues, issueSubIssuesQueryKey } from "./api.ts";

/**
 * Quan hệ cha/con của issue (054b D-1, JSON 054a D-6): query riêng, tải song song với trang issue (bật ngay khi ruột dựng),
 * tự cập nhật theo change-feed (`translator.issues`). Lỗi của query này không đổi trạng thái của ruột (D-6).
 */
export const useIssueSubIssues = (id: string) => usePolledQuery(issueSubIssuesQueryKey(id), (signal) => fetchIssueSubIssues(id, signal));
