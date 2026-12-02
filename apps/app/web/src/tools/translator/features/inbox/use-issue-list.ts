import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { fetchIssueList, issueListQueryKey } from "./api.ts";

/** Danh sách issue ở `/`, tự cập nhật khi tab hiện. */
export const useIssueList = () => usePolledQuery(issueListQueryKey, fetchIssueList);
