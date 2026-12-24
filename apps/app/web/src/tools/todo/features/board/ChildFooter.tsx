import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { cutName, NOTICE_NAME_MAX } from "./board-logic.ts";
import { todoCopy } from "./copy.ts";
import styles from "./StickyCard.module.css";

/** "Đang lưu…" chỉ thay câu bên trái khi lần gửi lâu hơn mức này. */
const SAVING_LABEL_DELAY_MS = 400;

export type ChildFooterState =
  /** Việc gốc đã xong mà sticky còn hiện vì đang giữ chữ. */
  | { readonly kind: "held" }
  | {
      readonly kind: "finish";
      readonly doneCount: number;
      /** Tên việc gốc. */
      readonly title: string;
      /** Đang gửi tick việc gốc. */
      readonly busy: boolean;
      readonly failed: boolean;
      readonly onFinish: () => void;
      /** Nút bị gỡ lúc đang giữ focus. */
      readonly onFocusLost: () => void;
      /** Câu lỗi cạnh nút vừa hiện; trả hàm gọi khi nó mất. */
      readonly onErrorShown: () => () => void;
    };

/** Hàng ở chân sticky con (158), dưới vùng cuộn và dải đáy. `data-sticky-footer`: `use-sticky-scroll.ts` trừ chiều cao hàng khỏi chỗ cuộn. */
export function ChildFooter({ state }: { readonly state: ChildFooterState }) {
  return (
    <div className={styles.footer} data-sticky-footer>
      {state.kind === "held" ? (
        <p className={`${styles.footerText} t-meta`} data-testid="todo-child-held">
          {todoCopy.childHeld}
        </p>
      ) : (
        <Finish {...state} />
      )}
    </div>
  );
}

function Finish({ doneCount, title, busy, failed, onFinish, onFocusLost, onErrorShown }: Extract<ChildFooterState, { kind: "finish" }>) {
  const buttonRef = useRef<HTMLSpanElement>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), SAVING_LABEL_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy]);

  const lost = useRef(onFocusLost);
  lost.current = onFocusLost;
  // Dọn trong `useLayoutEffect`: chạy khi nút còn trong trang, còn biết được nó có đang giữ focus không.
  useLayoutEffect(() => {
    const box = buttonRef.current;
    return () => {
      if (box?.contains(document.activeElement)) lost.current();
    };
  }, []);

  const erring = failed && !busy;
  const shownError = useRef(onErrorShown);
  shownError.current = onErrorShown;
  useLayoutEffect(() => (erring ? shownError.current() : undefined), [erring]);

  return (
    <>
      <div className={styles.finish}>
        <p className={`${styles.footerText} t-meta`}>{busy && slow ? todoCopy.savingAction : todoCopy.childAllDone(doneCount)}</p>
        <span ref={buttonRef} className={styles.finishButton}>
          <Button data-testid="todo-child-finish" aria-label={todoCopy.finishRootLabel(title)} aria-disabled={busy || undefined} onClick={onFinish}>
            {todoCopy.finishRoot}
          </Button>
        </span>
      </div>
      {erring ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-child-finish-error" title={title}>
          {todoCopy.finishFailed(cutName(title, NOTICE_NAME_MAX))}
        </p>
      ) : null}
    </>
  );
}
