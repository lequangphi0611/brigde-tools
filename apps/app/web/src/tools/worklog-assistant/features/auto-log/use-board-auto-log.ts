import { useRef, useState } from "react";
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
  /** Đọc lại nháp của ngày (dấu giữ đổi mà phiên bản không đổi). */
  readonly reread: (date: string) => Promise<unknown>;
}

/** Trạng thái tự log của bảng nháp: dòng ở thanh đáy, nhãn lý do, giữ và bỏ giữ, bật tại chỗ. */
export function useBoardAutoLog({ date, version, settled, save, reread }: BoardAutoLogInput) {
  const schedule = useAutoLogSchedule();
  const { snapshot, session } = useAutoLogPreview({ date, version, settled, stamp: schedule.dataUpdatedAt });
  const enable = useSaveAutoLogSchedule();
  const [holding, setHolding] = useState(false);
  const [holdError, setHoldError] = useState<{ readonly date: string; readonly held: boolean } | null>(null);
  const busy = useRef(false);

  const view =
    version === null
      ? null
      : boardAutoView({
          schedule: schedule.data,
          scheduleFailed: schedule.isError,
          preview: snapshot,
          version,
          enableFailed: enable.data === null,
        });

  const data = schedule.data;
  const reasons = new Map(snapshot.preview?.date === date ? snapshot.preview.lines.map((l) => [l.entryId, l.reasons]) : []);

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
    /** "Bật tự log" ở bảng: gửi đúng giờ và ngưỡng đang hiện. */
    turnOn: (onDone: () => void) => {
      if (data === undefined || enable.isPending) return;
      enable.mutate({ enabled: true, days: data.days, thresholdMinutes: data.thresholdMinutes }, { onSettled: onDone });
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
