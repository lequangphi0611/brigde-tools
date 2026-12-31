import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fetchLogBatchPreview, logBatchPreviewQueryKey, postLogBatch, type BatchOutcome, type LogBatchPayload, type PreviewRead } from "./api.ts";
import { batchFailureView, datesToRefresh, dialogPhase, type BatchPanel, type DaySelection, type LogNoticeView } from "./log-batch-logic.ts";

/**
 * Hộp xác nhận log lên Jira (096 D-13, UI-2). Preview mỗi lần là một lần đọc Jira nên query **tắt** (`enabled: false`, `gcTime: 0`) và chỉ
 * tải khi mở hộp, "Thử lại", "Kiểm lại dòng còn lại" và sau `draft_changed`/`lines_blocked`. Bấm xác nhận khoá hộp **ngay** (cờ đồng bộ
 * + trạng thái `logging` trước khi gửi request: chống bấm hai lần; server vẫn là chốt chặn, D-8). Có response (200, `draft_changed`,
 * `lines_blocked`, không response) thì `onRefresh(ngày)` làm mới bảng phía sau hộp ngay, không đợi đóng.
 */
export function useLogBatch(initialDates: readonly string[], onRefresh: (dates: readonly string[]) => void) {
  // 203: chuyển ngày trong hộp thêm ngày đích vào lần kiểm sau.
  const [dates, setDates] = useState(initialDates);
  const query = useQuery<PreviewRead>({
    queryKey: logBatchPreviewQueryKey(dates),
    queryFn: ({ signal }) => fetchLogBatchPreview(dates, signal),
    enabled: false,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const { refetch } = query;
  const [selection, setSelection] = useState<DaySelection>({});
  const [notice, setNotice] = useState<LogNoticeView | null>(null);
  const [batch, setBatch] = useState<BatchPanel>(null);
  const [sending, setSending] = useState(false);
  const guard = useRef(false);
  // Chỉ tin preview tải SAU khi hộp mở (bản cũ cùng khoá lỡ còn trong cache không được hiện như bản mới).
  // 203: sau khi chuyển ngày, bản kiểm trước đó cũng là bản cũ.
  const [since, setSince] = useState(() => Date.now());
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  // Khoá đổi (ngày gửi đổi sau khi chuyển) hay vừa đánh dấu bản cũ thì kiểm lại.
  const datesKey = dates.join(",");
  useEffect(() => {
    void refetch();
  }, [refetch, datesKey, since]);

  const mutation = useMutation<BatchOutcome, Error, LogBatchPayload>({
    // 204 AC-13: mất mạng thì báo lỗi ngay. Mặc định react-query giữ lệnh rồi tự gửi khi có mạng lại.
    networkMode: "always",
    mutationFn: (payload) => postLogBatch(payload),
  });

  const settle = (outcome: BatchOutcome, payload: LogBatchPayload) => {
    guard.current = false;
    setSending(false);
    const days = datesToRefresh(outcome, payload);
    if (days !== null) refresh.current(days);
    if (outcome.ok) {
      setBatch({ kind: "done", result: outcome.result });
      return;
    }
    const view = batchFailureView(outcome.failure);
    if (view.place === "error") {
      setBatch({ kind: "error", notice: view.notice });
      return;
    }
    setNotice(view.notice);
    if (view.recheck) void refetch();
  };

  const read = query.dataUpdatedAt >= since ? query.data : undefined;
  const phase = dialogPhase({ sending: sending || mutation.isPending, batch, fetching: query.isFetching, read });

  return {
    phase,
    read,
    readAt: query.dataUpdatedAt,
    selection,
    notice,
    batch,
    toggle: (date: string, selected: boolean) => setSelection((s) => ({ ...s, [date]: selected })),
    confirm: (payload: LogBatchPayload) => {
      if (guard.current) return;
      guard.current = true;
      setSending(true);
      setNotice(null);
      mutation.mutate(payload, {
        onSuccess: (outcome) => settle(outcome, payload),
        onError: () => settle({ ok: false, failure: { error: "app_error" } }, payload),
      });
    },
    /** "Thử lại" (lỗi preview) và "Kiểm lại dòng còn lại" (sau kết quả): bỏ kết quả/Notice cũ, gọi lại preview, giữ lựa chọn ngày. */
    recheck: () => {
      setBatch(null);
      setNotice(null);
      mutation.reset();
      void refetch();
    },
    /** 203: sau một lần chuyển ngày (xong, hay hộp đã cũ): kiểm lại từ đầu với `dates`; `select` đặt lựa chọn của ngày đích. */
    recheckAfterMove: (next: { readonly dates?: readonly string[]; readonly select?: { readonly date: string; readonly selected: boolean }; readonly notice: LogNoticeView | null }) => {
      setNotice(next.notice);
      const select = next.select;
      if (select !== undefined) setSelection((s) => ({ ...s, [select.date]: select.selected }));
      if (next.dates !== undefined) setDates(next.dates);
      // Lớn hơn mọi `dataUpdatedAt` đã có, kể cả cùng mili giây.
      setSince((v) => Math.max(Date.now(), v, query.dataUpdatedAt) + 1);
    },
  };
}
