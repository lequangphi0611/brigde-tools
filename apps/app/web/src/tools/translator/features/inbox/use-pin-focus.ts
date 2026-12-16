import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Loaded } from "../../../../shared/api/polled.ts";
import { issueListQueryKey, type InboxFilters, type IssueListDto } from "./api.ts";
import { pinFocusTarget, type PinFocusTarget } from "./inbox-pin.ts";
import type { InboxPinEvents } from "./use-inbox-pin.ts";

interface PendingPinFocus {
  readonly issueId: string;
  /** Dãy id dàn phẳng đang hiển thị lúc bấm (`flattenSections`). */
  readonly order: readonly string[];
  /** Phần tử có focus lúc bấm (thường là chính nút Ghim). */
  readonly button: Element | null;
  done: boolean;
}

const rowSelector = (issueId: string): string => `[data-testid="issue-row"][data-issue-id="${CSS.escape(issueId)}"]`;

function focusTarget(target: PinFocusTarget): void {
  let el: HTMLElement | null = null;
  if (target.kind === "pin") el = document.querySelector<HTMLElement>(`${rowSelector(target.issueId)} [data-testid="issue-row-pin"]`);
  else if (target.kind === "link") el = document.querySelector<HTMLElement>(`${rowSelector(target.issueId)} a`);
  else {
    el = document.querySelector<HTMLElement>('[data-testid="inbox-relevant-empty-all"]');
    if (el === null) {
      el = document.querySelector<HTMLElement>("main");
      // Như trả focus khi đóng panel (112): `tabindex` tạm, gỡ khi rời focus.
      if (el !== null && !el.hasAttribute("tabindex")) {
        const main = el;
        main.setAttribute("tabindex", "-1");
        main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
      }
    }
  }
  el?.focus();
}

/**
 * Trả focus sau khi Ghim / Bỏ ghim (111, mục UI "Focus và trả focus"). Dòng đổi khối thì React dựng lại phần tử và focus rơi về `body`.
 * Lúc bấm lưu `{ issueId, order }`; khi mutation xong (đã tải lại danh sách) và lần render đang hiện đúng là dữ liệu mới nhất trong cache,
 * nếu focus còn ở `body` hoặc vẫn ở nút cũ thì focus theo `pinFocusTarget`. Người dùng đã đưa focus đi chỗ khác thì không giật. Lỗi: không đổi.
 * `shown` = dữ liệu đang hiện (`null` khi chưa có hoặc là placeholder của key cũ); `order` = dãy id dàn phẳng của lần render này.
 */
export function usePinFocus(filters: InboxFilters, shown: IssueListDto | null, order: readonly string[]): InboxPinEvents {
  const client = useQueryClient();
  const pending = useRef<PendingPinFocus | null>(null);
  const orderRef = useRef(order);
  orderRef.current = order;
  const [tick, setTick] = useState(0);

  const events = useMemo<InboxPinEvents>(
    () => ({
      onStart: (issueId) => {
        pending.current = { issueId, order: orderRef.current, button: document.activeElement, done: false };
      },
      onDone: (issueId) => {
        if (pending.current?.issueId !== issueId) return;
        pending.current.done = true;
        setTick((t) => t + 1);
      },
      onFailed: (issueId) => {
        if (pending.current?.issueId === issueId) pending.current = null;
      },
    }),
    [],
  );

  useEffect(() => {
    const p = pending.current;
    if (p === null || !p.done || shown === null) return;
    // Chờ lần render của dữ liệu mới nhất (thông báo của query có thể tới sau lần render do `tick`).
    const cached = client.getQueryData<Loaded<IssueListDto>>(issueListQueryKey(filters));
    if (cached?.kind !== "ok" || cached.data !== shown) return;
    pending.current = null;
    const active = document.activeElement;
    if (active !== null && active !== document.body && active !== p.button) return;
    focusTarget(pinFocusTarget(p.issueId, p.order, new Set(orderRef.current)));
    // `filters`/`client` đọc từ lần render này là đủ mới.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, shown]);

  return events;
}
