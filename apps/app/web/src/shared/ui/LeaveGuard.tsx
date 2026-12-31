import { useBlocker } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { createLeaveAsker } from "../router/leave-asker.ts";
import { shouldBlockLeave } from "../router/leave-guard-logic.ts";
import { registerLeaveQuestion } from "../router/leave-question.ts";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import styles from "./LeaveGuard.module.css";

export interface LeaveGuardText {
  readonly title: string;
  readonly body: string;
  readonly leave: string;
  readonly stay: string;
}

export interface LeaveGuardTestIds {
  readonly dialog: string;
  readonly confirm: string;
  readonly stay: string;
}

interface LeaveGuardProps {
  readonly dirty: boolean;
  /** Trang tự lưu (201): lưu được (`true`) thì đi luôn, không lưu được mới hỏi. */
  readonly trySave?: (() => Promise<boolean>) | undefined;
  readonly text: LeaveGuardText;
  readonly testIds: LeaveGuardTestIds;
}

/**
 * Chặn rời trang khi còn thay đổi chưa lưu (190 B2): link và nút back trong app hiện hộp hỏi, tải lại / đóng tab để trình duyệt hỏi.
 * Đặt trong trang giữ thay đổi; `dirty` là cờ của form. Đăng xuất không đi qua router nên đăng ký thêm cùng câu hỏi đó (192 AC-11).
 */
export function LeaveGuard({ dirty, trySave, text, testIds }: LeaveGuardProps) {
  const save = useRef(trySave);
  save.current = trySave;
  const opener = useRef<Element | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next, action }) => {
      const block = shouldBlockLeave({ dirty, action, from: current, to: next });
      if (!block) return false;
      opener.current = document.activeElement;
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
  const dialog = { text, testIds };
  if (askingSignOut) {
    const staySignedIn = () => {
      asker.reply(false);
      refocus();
    };
    return <LeaveDialog {...dialog} onStay={staySignedIn} onLeave={() => asker.reply(true)} />;
  }
  if (blocker.status !== "blocked") return null;
  const stay = () => {
    blocker.reset();
    refocus();
  };
  return <LeaveDialog {...dialog} onStay={stay} onLeave={blocker.proceed} />;
}

interface LeaveDialogProps {
  readonly text: LeaveGuardText;
  readonly testIds: LeaveGuardTestIds;
  readonly onStay: () => void;
  readonly onLeave: () => void;
}

function LeaveDialog({ text, testIds, onStay, onLeave }: LeaveDialogProps) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <Dialog testId={testIds.dialog} labelledBy={titleId} describedBy={bodyId} initialFocus={[`[data-testid="${testIds.stay}"]`]} onDismiss={onStay}>
      <h2 className={`${styles.title} t-title-section`} id={titleId}>
        {text.title}
      </h2>
      <p className={`${styles.body} t-body`} id={bodyId}>
        {text.body}
      </p>
      <div className={styles.actions}>
        <Button variant="secondary" data-testid={testIds.confirm} onClick={onLeave}>
          {text.leave}
        </Button>
        <Button variant="primary" data-testid={testIds.stay} onClick={onStay}>
          {text.stay}
        </Button>
      </div>
    </Dialog>
  );
}
