import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { fetchStatus, statusQueryKey } from "./api.ts";

/** Dữ liệu trang tình trạng, tự cập nhật khi tab hiện. */
export const useStatus = () => usePolledQuery(statusQueryKey, fetchStatus);
