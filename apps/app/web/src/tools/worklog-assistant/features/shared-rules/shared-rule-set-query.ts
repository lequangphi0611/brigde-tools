import type { QueryClient } from "@tanstack/react-query";
import type { FetchResult } from "../../../../shared/api/get-json.ts";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import type { SharedRuleSetDto } from "../../shared/shared-rule-set-dto.ts";
import { loadSharedRuleSet, sharedRuleSetQueryKey } from "./api.ts";

/** Chi tiết trả `404 not_found` (tắt share, xoá bộ, bộ của chính mình, không có). */
export class SharedRuleSetGone extends Error {
  constructor() {
    super("shared rule set not found");
    this.name = "SharedRuleSetGone";
  }
}

type LoadDetail = (id: number, signal: AbortSignal) => Promise<FetchResult<SharedRuleSetDto | undefined>>;

const detailQueryFn =
  (id: number, load: LoadDetail) =>
  async ({ signal }: { readonly signal: AbortSignal }): Promise<SharedRuleSetDto> => {
    const r = await loadWithTimeout((s) => load(id, s), signal);
    if (r.kind === "not_found") throw new SharedRuleSetGone();
    if (r.kind !== "ok" || r.data === undefined) throw new Error("shared rule set load failed");
    return r.data;
  };

/**
 * Tuỳ chọn query chi tiết bộ được share (100). **Tắt** (`enabled: false`): luồng đẩy (`shared/api/change-feed/controller.ts`) tải lại
 * mọi query đang bật khi luồng mở lần đầu, nối lại hay có chủ đề `app.session` (`invalidateQueries` `refetchType: "active"`, bất kể
 * `staleTime`/`refetchOnMount`), còn query tắt thì không phải "active" nên không bao giờ bị tải lại. Trang đang xem phiên bản nào thì
 * "Copy" gửi đúng phiên bản đó, để server báo `share_changed` / `404` khi bản share đã đổi (100 AC-4/AC-5). Chỉ tải: một lần khi dựng
 * (`refetch` của observer), "Thử lại" (`refetch`) và `refetchSharedRuleSet` (sau copy `share_changed` / `404`).
 */
export function sharedRuleSetQueryOptions(id: number, load: LoadDetail = loadSharedRuleSet) {
  return {
    queryKey: sharedRuleSetQueryKey(id),
    queryFn: detailQueryFn(id, load),
    enabled: false,
    gcTime: 0,
    retry: false,
  } as const;
}

/**
 * Tải lại chi tiết đang mở một cách tường minh. `refetchQueries` / `invalidateQueries` **bỏ qua** query tắt (TanStack lọc
 * `query.isDisabled()`), nên đi qua `fetchQuery` với `staleTime: 0`: cập nhật trạng thái query, observer của trang nhận dữ liệu mới hay lỗi
 * (`SharedRuleSetGone` → "Bộ này không còn được share"). Không bao giờ ném.
 */
export function refetchSharedRuleSet(client: QueryClient, id: number, load: LoadDetail = loadSharedRuleSet): Promise<void> {
  return client.fetchQuery({ queryKey: sharedRuleSetQueryKey(id), queryFn: detailQueryFn(id, load), gcTime: 0, retry: false, staleTime: 0 }).then(
    () => undefined,
    () => undefined,
  );
}
