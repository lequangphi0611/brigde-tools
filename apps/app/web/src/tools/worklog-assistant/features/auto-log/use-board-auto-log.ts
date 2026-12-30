import { useEffect, useRef, useState } from "react";
import { postHold } from "./api.ts";
import { boardAutoView, stayView, type StayView } from "./board-view.ts";
import { useAutoLogPreview, useAutoLogSchedule, useSaveAutoLogSchedule } from "./use-auto-log.ts";

export interface BoardAutoLogInput {
  readonly date: string | null;
  /** Phiên bản nháp đang hiện; `null` = chưa có form. */
  readonly version: number | null;
  readonly settled: boolean;
  /** Lưu nháp trước khi giữ; `false` = chưa lưu được. */
  readonly save: () => Promise<boolean>;
  /** App đã ghi dấu giữ: form nhận ngay. */
  readonly mark: (ids: readonly number[], held: boolean) => void;
  /** Đọc lại nháp của ngày (dấu giữ đổi mà phiên bản không đổi). */
  readonly reread: (date: string) => Promise<unknown>;
}

/** Trạng thái tự log của bảng nháp: dòng ở thanh đáy, nhãn lý do, giữ và bỏ giữ, bật tại chỗ. */
export function useBoardAutoLog({ date, version, settled, save, mark, reread }: BoardAutoLogInput) {
  const schedule = useAutoLogSchedule();
  const { snapshot, session } = useAutoLogPreview({ date, version, settled, stamp: schedule.dataUpdatedAt });
  const enable = useSaveAutoLogSchedule();
  const [holding, setHolding] = useState(false);
  const [holdError, setHoldError] = useState<{ readonly date: string; readonly held: boolean } | null>(null);
  const busy = useRef(false);
  /** "Chưa bật được" chỉ của lần bấm trên ngày đang mở; đóng khung hay đổi ngày thì bỏ. */
  const [failedFor, setFailedFor] = useState<string | null>(null);
  useEffect(() => setFailedFor(null), [date]);
  // Bật được ở đâu đó (trang cài đặt, tab khác) thì câu lỗi cũ hết đúng.
  const enabled = schedule.data?.enabled === true;
  useEffect(() => {
    if (enabled) setFailedFor(null);
  }, [enabled]);

  const view =
    version === null
      ? null
      : boardAutoView({
          schedule: schedule.data,
          scheduleFailed: schedule.isError,
          preview: snapshot,
          version,
          enableFailed: failedFor !== null && failedFor === date,
        });

  const data = schedule.data;
  const fresh = snapshot.preview?.date === date && snapshot.preview?.version === version ? snapshot.preview.lines : [];
  const reasons = new Map(fresh.map((l) => [l.entryId, l.reasons]));

  const hold = async (pick: () => readonly number[], held: boolean): Promise<void> => {
    if (busy.current || date === null) return;
    busy.current = true;
    setHolding(true);
    setHoldError(null);
    try {
      if (!(await save())) return;
      const ids = pick();
      if (ids.length === 0) return;
      const ok = await postHold(date, ids, held);
      if (ok) mark(ids, held);
      await reread(date);
      if (ok) session.changed();
      else setHoldError({ date, held });
    } finally {
      busy.current = false;
      setHolding(false);
    }
  };

  return {
    schedule: data,
    view,
    enabling: enable.isPending,
    /** Đang chờ bản nhìn trước. */
    checking: snapshot.pending !== null,
    enableFailed: failedFor !== null && failedFor === date,
    resetEnable: () => setFailedFor(null),
    /** "Bật tự log" ở bảng: gửi đúng giờ và ngưỡng đang hiện. Không được thì khung ở lại. */
    turnOn: (onDone: () => void) => {
      if (data === undefined || enable.isPending) return;
      setFailedFor(null);
      enable.mutate({ enabled: true, days: data.days, thresholdMinutes: data.thresholdMinutes }, { onSuccess: (saved) => (saved === null ? setFailedFor(date) : onDone()) });
    },
    recheck: session.recheck,
    reload: () => {
      void schedule.refetch();
      session.retry();
    },
    holding,
    holdError: holdError !== null && holdError.date === date ? holdError : null,
    hold,
    /** Nút "Giữ lại" của dòng chỉ có nghĩa khi đang bật tự log, hoặc dòng đang giữ. */
    canHold: (held: boolean): boolean => held || data?.enabled === true,
    stayOf: (row: { readonly id: number | null; readonly held: boolean; readonly uncertain: boolean; readonly dirty: boolean; readonly outsideShown: boolean }): StayView | null =>
      stayView({ ...row, reasons: (row.id === null ? undefined : reasons.get(row.id)) ?? [], noRules: snapshot.preview?.state === "no_rules" }),
  };
}

export type BoardAutoLogState = ReturnType<typeof useBoardAutoLog>;
