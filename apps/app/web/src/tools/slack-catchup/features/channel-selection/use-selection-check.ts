import { useEffect, useRef, useState } from "react";
import { postSelectionCheck, type CheckOutcome, type SelectionInput } from "./api.ts";

export interface CheckResult {
  readonly input: SelectionInput;
  readonly outcome: CheckOutcome;
}

/**
 * Lần kiểm gắn với `stamp` (bản của lựa chọn và của danh sách). `stamp` đổi thì request đang chạy bị huỷ và kết quả cũ không còn hiện,
 * nên response về muộn không đè được gì. Mỗi lúc một request.
 */
export function useSelectionCheck(stamp: string) {
  const [flight, setFlight] = useState<{ readonly stamp: string; readonly result: CheckResult | null } | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [stamp],
  );

  const current = flight?.stamp === stamp ? flight : null;

  /** `null`: không gửi (đang có request) hoặc đã bị bỏ giữa chừng. */
  const send = async (input: SelectionInput): Promise<CheckResult | null> => {
    if (running.current !== null) return null;
    const controller = new AbortController();
    running.current = controller;
    setFlight({ stamp, result: null });
    const outcome = await postSelectionCheck(input, controller.signal);
    if (controller.signal.aborted) return null;
    running.current = null;
    const result = { input, outcome };
    setFlight({ stamp, result });
    return result;
  };

  return { pending: current !== null && current.result === null, result: current?.result ?? null, send };
}
