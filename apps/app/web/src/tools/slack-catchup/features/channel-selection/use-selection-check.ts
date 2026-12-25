import { useEffect, useRef, useState } from "react";
import { postSelectionCheck, type CheckOutcome, type SelectionInput } from "./api.ts";

export interface CheckResult {
  readonly input: SelectionInput;
  readonly outcome: CheckOutcome;
}

export interface CheckFlight {
  /** Bản của lựa chọn lúc gửi. */
  readonly revision: number;
  /** Bản danh sách lúc response về; `null` khi còn đang chạy. */
  readonly listStamp: number | null;
  readonly result: CheckResult | null;
}

/**
 * Lựa chọn đổi thì lần kiểm không còn hiện. Danh sách tải lại chỉ ẩn kết quả đã có; request đang chạy vẫn là của lựa chọn hiện tại
 * nên giữ, và kết quả của nó hiện trên danh sách mới.
 */
export function visibleFlight(flight: CheckFlight | null, revision: number, listStamp: number): CheckFlight | null {
  if (flight === null || flight.revision !== revision) return null;
  return flight.result === null || flight.listStamp === listStamp ? flight : null;
}

/** Request đang chạy chỉ bị huỷ khi lựa chọn đổi hoặc rời trang, nên response về muộn không đè được gì. Mỗi lúc một request. */
export function useSelectionCheck(revision: number, listStamp: number) {
  const [flight, setFlight] = useState<CheckFlight | null>(null);
  const running = useRef<AbortController | null>(null);
  const latestList = useRef(listStamp);
  latestList.current = listStamp;
  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [revision],
  );

  const current = visibleFlight(flight, revision, listStamp);

  /** `null`: không gửi (đang có request) hoặc đã bị bỏ giữa chừng. */
  const send = async (input: SelectionInput): Promise<CheckResult | null> => {
    if (running.current !== null) return null;
    const controller = new AbortController();
    running.current = controller;
    setFlight({ revision, listStamp: null, result: null });
    const outcome = await postSelectionCheck(input, controller.signal);
    if (controller.signal.aborted) return null;
    running.current = null;
    const result = { input, outcome };
    setFlight({ revision, listStamp: latestList.current, result });
    return result;
  };

  /** Bỏ kết quả và lần kiểm đang chạy (176f: bấm tạo memo). */
  const clear = (): void => {
    running.current?.abort();
    running.current = null;
    setFlight(null);
  };

  return { clear, pending: current !== null && current.result === null, result: current?.result ?? null, send };
}
