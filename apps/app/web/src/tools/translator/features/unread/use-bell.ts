import { useMemo } from "react";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import type { Polled } from "../../../../shared/api/polled.ts";
import type { BellData } from "../../../../shared/router/tool-definition.ts";
import { fetchUnread, unreadQueryKey } from "./api.ts";
import { toBellData } from "./bell-data.ts";

/** Dữ liệu chuông, tự cập nhật mỗi 3 giây khi tab hiện (`GET /api/unread`). */
export function useBell(): { readonly value: Polled<BellData>; readonly retry: () => void } {
  const { value, retry } = usePolledQuery(unreadQueryKey, fetchUnread);
  const mapped = useMemo<Polled<BellData>>(
    () => (value.state === "ok" ? { state: "ok", data: toBellData(value.data), refreshError: value.refreshError } : value.state === "not_found" ? { state: "error" } : value),
    [value],
  );
  return { value: mapped, retry };
}
