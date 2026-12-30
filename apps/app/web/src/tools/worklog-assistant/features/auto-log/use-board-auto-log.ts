import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { postHold } from "./api.ts";
import { autoLogResultQueryKey, fetchAutoLogResult } from "./day-result-api.ts";
import { boardAutoView, stayView, type StayView } from "./board-view.ts";
import { useAutoLogPreview, useAutoLogSchedule, useSaveAutoLogSchedule } from "./use-auto-log.ts";

export interface BoardAutoLogInput {
  readonly date: string | null;
  /** Phiên bản nháp đang hiện; `null` = chưa có form. */
  readonly version: number | null;
  readonly settled: boolean;
  /** Lưu nháp trước khi giữ (app đang log thì không báo lỗi); `false` = chưa lưu được. */
  readonly save: () => Promise<boolean>;
  /** Lần lưu vừa rồi chưa được chỉ vì app đang log. */
  readonly waitingBatch: () => boolean;
  /** Số dòng đang lỗi chưa lưu được. */
  readonly unsavedRow: number | null;
  /** App đã ghi dấu giữ: form nhận ngay. */
  readonly mark: (ids: readonly number[], held: boolean) => void;
  /** Đọc lại nháp của ngày (dấu giữ đổi mà phiên bản không đổi). */
  readonly reread: (date: string) => Promise<unknown>;
}

/** App đang log thì giữ, bỏ giữ đợi chừng này rồi thử lại. */
const HOLD_RETRY_MS = 3000;

/** Trạng thái tự log của bảng nháp: dòng ở thanh đáy, nhãn lý do, giữ và bỏ giữ, bật tại chỗ. */
export function useBoardAutoLog({ date, version, settled, save, waitingBatch, unsavedRow, mark, reread }: BoardAutoLogInput) {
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

  // Đổi ngày hay rời trang thì thôi đợi.
  const current = useRef(date);
  current.current = date;
  useEffect(() => {
    current.current = date;
    return () => {
      current.current = null;
    };
  }, [date]);

  // Câu "đã xong" nêu ticket lệch ngày, lệch người: chỉ đọc thêm khi có dòng lệch.
  const result = snapshot.preview?.date === date && snapshot.preview?.state === "done" ? snapshot.preview.result : undefined;
  const checks = useQuery({
    queryKey: autoLogResultQueryKey(date ?? ""),
    queryFn: ({ signal }) => fetchAutoLogResult(date ?? "", signal),
    enabled: date !== null && result !== undefined && result.checkLines > 0,
    retry: false,
  });

  const view =
    version === null
      ? null
      : boardAutoView({
          schedule: schedule.data,
          scheduleFailed: schedule.isError,
          preview: snapshot,
          version,
          enableFailed: failedFor !== null && failedFor === date,
          unsavedRow,
          ...(checks.data && checks.data.ranAt === result?.ranAt ? { checks: checks.data.checks } : {}),
        });

  const data = schedule.data;
  const fresh = snapshot.preview?.date === date && snapshot.preview?.version === version ? snapshot.preview.lines : [];
  const reasons = new Map(fresh.map((l) => [l.entryId, l.reasons]));
  const failures = new Map(fresh.map((l) => [l.entryId, l.failure]));

  const hold = async (pick: () => readonly number[], held: boolean): Promise<void> => {
    if (busy.current || date === null) return;
    busy.current = true;
    setHolding(true);
    setHoldError(null);
    const later = () => new Promise<void>((resume) => setTimeout(resume, HOLD_RETRY_MS));
    try {
      // App đang log: đợi rồi làm lại, không báo lỗi.
      while (current.current === date) {
        if (!(await save())) {
          if (!waitingBatch()) return;
          await later();
          continue;
        }
        const ids = pick();
        if (ids.length === 0) return;
        const outcome = await postHold(date, ids, held);
        if (outcome === "batch") {
          await later();
          continue;
        }
        if (outcome === "ok") mark(ids, held);
        await reread(date);
        if (outcome === "ok") session.changed();
        else setHoldError({ date, held });
        return;
      }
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
    /** Nháp đổi mà phiên bản không đổi (bỏ dấu "chưa rõ"): nhìn trước lại. */
    changed: session.changed,
    /** 206: lỗi Jira của lần tự log ở dòng này; dòng đã sửa thì không. */
    failureOf: (id: number | null, dirty: boolean): unknown => (id === null || dirty ? null : (failures.get(id) ?? null)),
    /** Lần tự log mà màn đang thấy; `preview === null` = chưa đọc được. */
    preview: snapshot.preview,
    /** Nút "Giữ lại" của dòng chỉ có nghĩa khi đang bật tự log, hoặc dòng đang giữ. */
    canHold: (held: boolean): boolean => held || data?.enabled === true,
    stayOf: (row: { readonly id: number | null; readonly held: boolean; readonly dirty: boolean; readonly outsideShown: boolean }): StayView | null =>
      stayView({ ...row, reasons: (row.id === null ? undefined : reasons.get(row.id)) ?? [], noRules: snapshot.preview?.state === "no_rules" }),
  };
}

export type BoardAutoLogState = ReturnType<typeof useBoardAutoLog>;
