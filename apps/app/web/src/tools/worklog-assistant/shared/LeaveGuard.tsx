import { useBlocker } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { registerLeaveQuestion } from "../../../shared/router/leave-question.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { createLeaveAsker } from "./leave-asker.ts";
import { shouldBlockLeave } from "./leave-guard-logic.ts";
import styles from "./LeaveGuard.module.css";

/**
 * Chặn rời trang khi còn thay đổi chưa lưu (190 B2): link và nút back trong app hiện hộp hỏi, tải lại / đóng tab để trình duyệt hỏi.
 * Đặt trong trang giữ thay đổi; `dirty` là cờ của form. Trang tự lưu (201) đưa thêm `trySave`: chỉ hỏi khi lưu không được. Đăng xuất không đi qua router nên đăng ký thêm cùng câu hỏi đó (192 AC-11).
 */
export function LeaveGuard({ dirty, trySave }: { readonly dirty: boolean; readonly trySave?: () => Promise<boolean> }) {
  const save = useRef(trySave);
  save.current = trySave;
  const opener = useRef<Element | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next, action }) => {
      const block = shouldBlockLeave({ dirty, action, from: current, to: next });
      if (!block) return false;
      opener.current = document.activeElement;
      // 201: trang tự lưu được thì lưu rồi đi, không hỏi.
      return save.current === undefined ? true : save.current().then((saved) => !saved);
    },
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  const [askingSignOut, setAskingSignOut] = useState(false);
  const [asker] = useState(() =>
    createLeaveAsker((open) => {
      if (open) opener.current = document.activeElement;
      setAskingSignOut(open);
    }),
  );
  useEffect(() => {
    if (!dirty) return;
    const unregister = registerLeaveQuestion(async () => (save.current !== undefined && (await save.current()) ? true : asker.ask()));
    return () => {
      unregister();
      asker.reply(false);
    };
  }, [dirty, asker]);
  // Trả focus sau khi hộp rời DOM.
  const refocus = () => {
    const el = opener.current;
    setTimeout(() => {
      if (el instanceof HTMLElement && el.isConnected) el.focus();
    }, 0);
  };
  if (askingSignOut) {
    const staySignedIn = () => {
      asker.reply(false);
      refocus();
    };
    return <LeaveDialog onStay={staySignedIn} onLeave={() => asker.reply(true)} />;
  }
  if (blocker.status !== "blocked") return null;
  const stay = () => {
    blocker.reset();
    refocus();
  };
  return <LeaveDialog onStay={stay} onLeave={blocker.proceed} />;
}

function LeaveDialog({ onStay, onLeave }: { readonly onStay: () => void; readonly onLeave: () => void }) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <Dialog testId="worklog-leave-dialog" labelledBy={titleId} describedBy={bodyId} initialFocus={['[data-testid="worklog-leave-dialog-stay"]']} onDismiss={onStay}>
      <h2 className={`${styles.title} t-title-section`} id={titleId}>
        Rời trang khi chưa lưu?
      </h2>
      <p className={`${styles.body} t-body`} id={bodyId}>
        Thay đổi trên trang này chưa được lưu và sẽ mất. Không lấy lại được.
      </p>
      <div className={styles.actions}>
        <Button variant="secondary" data-testid="worklog-leave-dialog-confirm" onClick={onLeave}>
          Rời trang, bỏ thay đổi
        </Button>
        <Button variant="primary" data-testid="worklog-leave-dialog-stay" onClick={onStay}>
          Ở lại
        </Button>
      </div>
    </Dialog>
  );
}
