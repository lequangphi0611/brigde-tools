import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { fetchIssueList, issueListQueryKey, type InboxFilters } from "./api.ts";

/** Danh sách issue ở `/` theo bộ lọc, tự cập nhật khi tab hiện. Giữ dữ liệu cũ khi đổi bộ lọc (không nháy trạng thái tải). */
export const useIssueList = (filters: InboxFilters) =>
  usePolledQuery(issueListQueryKey(filters), (signal) => fetchIssueList(filters, signal), { keepPrevious: true });
