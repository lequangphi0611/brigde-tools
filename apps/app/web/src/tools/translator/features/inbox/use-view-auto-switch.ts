import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { polledQueryFn } from "../../../../shared/api/use-polled-query.ts";
import { fetchIssueList, issueListQueryKey, type InboxFilters, type IssueListDto } from "./api.ts";
import { autoSwitchStep, type AutoSwitchPending } from "./inbox-search.ts";

/**
 * Tự chuyển từ tab Liên quan tới tôi sang tab Tất cả sau khi người dùng đổi tìm (107b).
 * Chỉ lần đổi tìm ở tab Liên quan mới kích (`onSearchChange`); đổi tab, lọc trạng thái hay mở URL thì không (`onOtherChange` bỏ lần chờ).
 * Khi kết quả tab Liên quan của lần tìm đó rỗng, hỏi tab Tất cả cho cùng q/state bằng **đúng query key của tab Tất cả** (chuyển xong
 * danh sách hiện ngay từ cache); có dòng thì gọi `onSwitch` (cha điều hướng `replace`). Quyết định ở `autoSwitchStep` (thuần).
 * Quyết định xong (chuyển hay ở lại) thì bỏ lần chờ, nên không lặp.
 * `shown` = dữ liệu đang hiện, `null` khi chưa có hoặc đang là placeholder của key cũ.
 */
export function useViewAutoSwitch(filters: InboxFilters, shown: IssueListDto | null, onSwitch: (target: AutoSwitchPending) => void) {
  const [pending, setPending] = useState<AutoSwitchPending | null>(null);
  /** q/state của lần tự chuyển gần nhất: dòng báo hiện khi URL vẫn ở tab Tất cả với đúng q/state đó. */
  const [switched, setSwitched] = useState<AutoSwitchPending | null>(null);

  const needAll = autoSwitchStep(pending, shown) === "check-all";
  // Bộ lọc luôn khớp key (cả khi query tắt), để `queryFn` không bao giờ gọi sai URL.
  const allFilters: InboxFilters = { ...filters, q: pending?.q ?? filters.q, state: pending?.state ?? filters.state, view: "all" };
  const all = useQuery({
    queryKey: issueListQueryKey(allFilters),
    queryFn: polledQueryFn((signal) => fetchIssueList(allFilters, signal)),
    enabled: needAll,
    // Luôn tải mới khi bật: không quyết định theo cache cũ của tab Tất cả.
    staleTime: 0,
  });
  const allRows =
    !needAll || all.isFetching ? undefined : all.isError ? 0 : all.data === undefined ? undefined : all.data.kind === "ok" ? all.data.data.issues.length : 0;
  const step = autoSwitchStep(pending, shown, allRows);

  useEffect(() => {
    if (pending === null) return;
    if (step === "stay") setPending(null);
    else if (step === "switch") {
      setPending(null);
      setSwitched(pending);
      onSwitch(pending);
    }
    // `onSwitch` lấy từ lần render mà `step` đổi: đủ mới.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, pending]);

  return {
    /** Người dùng đổi tìm (ô tìm): chỉ ở tab Liên quan và từ khoá khác rỗng mới chờ quyết định. */
    onSearchChange(q: string): void {
      setSwitched(null);
      setPending(filters.view === "relevant" && q !== "" ? { q, state: filters.state } : null);
    },
    /** Người dùng đổi tab hoặc lọc trạng thái: bỏ lần chờ và dòng báo. */
    onOtherChange(): void {
      setSwitched(null);
      setPending(null);
    },
    noticeShown: switched !== null && filters.view === "all" && filters.q === switched.q && filters.state === switched.state,
  };
}
