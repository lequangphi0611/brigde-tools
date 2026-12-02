import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { fetchIssuePage, issuePageQueryKey } from "./api.ts";

/** Dữ liệu trang issue, tự cập nhật khi tab hiện. */
export const useIssuePage = (id: string) => usePolledQuery(issuePageQueryKey(id), (signal) => fetchIssuePage(id, signal));
