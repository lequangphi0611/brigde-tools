import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { issueSubIssuesQueryKey, type IssueSubIssuesDto } from "./api.ts";
import { useIssueSubIssues } from "./use-issue-sub-issues.ts";

/** Đưa focus vào một phần tử không nằm trong thứ tự Tab (gốc panel có sẵn `tabIndex=-1`; `main` thì gắn tạm). */
function focusContainer(el: HTMLElement): void {
  if (!el.hasAttribute("tabindex")) {
    el.setAttribute("tabindex", "-1");
    el.addEventListener("blur", () => el.removeAttribute("tabindex"), { once: true });
  }
  el.focus({ preventScroll: true });
}

export interface IssueRelationsState {
  /** Dữ liệu quan hệ khi query `ok` (kể cả đang có lỗi khi tự cập nhật: giữ dữ liệu cũ, không báo riêng); còn lại `null`. */
  readonly view: IssueSubIssuesDto | null;
  /** Hiện dòng `issue-relations-error`: lỗi lần đầu, hoặc đang thử lại sau khi bấm "Thử lại" của khối (dòng ở lại, nút bận). */
  readonly showError: boolean;
  readonly retrying: boolean;
  /** Nút "Thử lại" của khối. */
  readonly onRetry: (e: MouseEvent<HTMLButtonElement>) => void;
  /** Cho nút "Thử lại" của `issue-load-error` (UI-6): thử lại cả quan hệ khi query quan hệ đang `error`. */
  readonly retryIfFailed: () => void;
  /** Đích focus sau khi thử lại thành công (UI-6): `h2` của khối, không có thì link cha. */
  readonly headingRef: { current: HTMLHeadingElement | null };
  readonly parentLinkRef: { current: HTMLAnchorElement | null };
}

/**
 * Trạng thái khối quan hệ của ruột (054b D-1, D-6, UI-6): query riêng tải song song với trang; 404 / đang tải → không hiện gì;
 * lỗi lần đầu → dòng lỗi + "Thử lại". Thử lại thành công khi focus đang ở nút → focus vào `h2` của khối, không có thì link cha,
 * không có gì thì gốc panel / `main` (`root` là gốc ruột).
 */
export function useIssueRelations(issueId: string, root: { readonly current: HTMLElement | null }): IssueRelationsState {
  const client = useQueryClient();
  const { value, retry } = useIssueSubIssues(issueId);
  // Đang thử lại bằng nút của khối: từ lúc bấm tới khi lần tải xong (`settled`) và query đã ra kết quả (không còn `loading`).
  const [retrying, setRetrying] = useState(false);
  const [settled, setSettled] = useState(false);
  const focusAfterRetry = useRef(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const parentLinkRef = useRef<HTMLAnchorElement | null>(null);

  // Panel đổi issue: ruột không dựng lại (chỉ thân panel), nên bỏ trạng thái thử lại của issue trước.
  const shownRef = useRef(issueId);
  if (shownRef.current !== issueId) {
    shownRef.current = issueId;
    focusAfterRetry.current = false;
    if (retrying) setRetrying(false);
    if (settled) setSettled(false);
  }

  useEffect(() => {
    if (!retrying || !settled || value.state === "loading") return;
    setRetrying(false);
    setSettled(false);
    const moveFocus = focusAfterRetry.current && value.state === "ok";
    focusAfterRetry.current = false;
    if (!moveFocus) return;
    const target = headingRef.current ?? parentLinkRef.current;
    if (target !== null) {
      target.focus({ preventScroll: true });
      return;
    }
    const container = root.current?.closest<HTMLElement>('[data-testid="issue-panel"]') ?? root.current?.closest<HTMLElement>("main") ?? null;
    if (container !== null) focusContainer(container);
  }, [retrying, settled, value.state, root]);

  const onRetry = (e: MouseEvent<HTMLButtonElement>): void => {
    if (retrying) return;
    // Nút giữ focus trong lúc bận (`aria-disabled`, không `disabled`); thành công mới chuyển focus (UI-6).
    focusAfterRetry.current = document.activeElement === e.currentTarget;
    setRetrying(true);
    setSettled(false);
    const forIssue = issueId;
    // Như `retry` của `usePolledQuery` (về `loading` rồi tải lại), nhưng chờ được lần tải xong.
    void client.resetQueries({ queryKey: issueSubIssuesQueryKey(issueId), exact: true }).finally(() => {
      if (shownRef.current === forIssue) setSettled(true);
    });
  };

  return {
    view: value.state === "ok" ? value.data : null,
    showError: value.state === "error" || (retrying && value.state === "loading"),
    retrying,
    onRetry,
    retryIfFailed: () => {
      if (value.state === "error") retry();
    },
    headingRef,
    parentLinkRef,
  };
}
