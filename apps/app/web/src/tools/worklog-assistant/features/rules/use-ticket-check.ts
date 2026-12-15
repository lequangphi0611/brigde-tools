import { useCallback, useEffect, useReducer, useRef } from "react";
import { checkRuleTickets } from "./api.ts";
import { INITIAL_TICKET_CHECK, ticketCheckReducer, type TicketCheckState, type TicketCheckTarget } from "./ticket-check-logic.ts";

/**
 * Lần kiểm ticket của bộ đang xem (093b D-5). Không cache, không lưu: state sống trong trang. Mỗi lần chạy huỷ request trước (signal →
 * server dừng đọc Jira) và cấp `seq` mới; response chỉ được nhận qua `ticketCheckReducer` (đúng `seq`, đúng `(ruleSetId, version)`).
 * Đổi bộ đang xem (khác bộ trước, không phải lần đầu có bộ) và rời trang huỷ request đang chạy.
 */
export function useTicketCheck(setId: number | null): { readonly state: TicketCheckState; readonly run: (target: TicketCheckTarget) => void } {
  const [state, dispatch] = useReducer(ticketCheckReducer, INITIAL_TICKET_CHECK);
  const seq = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const prevSet = useRef(setId);

  const run = useCallback((target: TicketCheckTarget): void => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const mine = ++seq.current;
    dispatch({ type: "start", seq: mine, target });
    void checkRuleTickets(target.ruleSetId, target.version, controller.signal).then((outcome) => {
      if (controller.signal.aborted) return;
      if (abort.current === controller) abort.current = null;
      dispatch({ type: "result", seq: mine, ruleSetId: target.ruleSetId, version: target.version, outcome });
    });
  }, []);

  useEffect(() => {
    const prev = prevSet.current;
    prevSet.current = setId;
    if (prev === null || prev === setId) return;
    abort.current?.abort();
    abort.current = null;
    seq.current += 1;
    dispatch({ type: "reset" });
  }, [setId]);

  useEffect(() => () => abort.current?.abort(), []);

  return { state, run };
}
