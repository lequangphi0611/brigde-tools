import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { postRecallMessage, sentQueryKey, type PersonDto, type SentMessageDto } from "./api.ts";
import { recallCopy as copy } from "./message-copy.ts";
import { MessageQuote } from "./MessageQuote.tsx";
import { consequence, correctionPeople } from "./sent-logic.ts";
import { useRecipients } from "./use-sent.ts";
import styles from "./AdminMessagesPage.module.css";

interface RecallDialogProps {
  readonly message: SentMessageDto;
  readonly onDone: (message: SentMessageDto) => void;
  readonly onClose: () => void;
}

/** Hỏi lại trước khi thu hồi (233 AC-7): hành động không hoàn tác được. */
export function RecallDialog({ message, onDone, onClose }: RecallDialogProps) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const recalling = useRef(false);
  const client = useQueryClient();
  const titleId = useId();
  const bodyId = useId();

  const confirm = async (): Promise<void> => {
    if (recalling.current) return;
    recalling.current = true;
    setPending(true);
    setFailed(false);
    try {
      onDone((await postRecallMessage(message.id)).message);
    } catch {
      // Có thể server đã thu hồi mà mất câu trả lời: đọc lại Đã gửi.
      void client.invalidateQueries({ queryKey: sentQueryKey });
      setFailed(true);
      setPending(false);
      recalling.current = false;
    }
  };

  return (
    <Dialog testId="recall-dialog" labelledBy={titleId} describedBy={bodyId} initialFocus={['[data-testid="recall-cancel"]']} dismissible={!pending} busy={pending} onDismiss={onClose}>
      <h2 id={titleId} className={`${styles.title} t-title-section`}>
        {copy.title}
      </h2>
      <MessageQuote body={message.body} />
      <div id={bodyId} className={`${styles.sentences} t-body`}>
        <p>{consequence(message.recipients, message.read)}</p>
        <p>{copy.irreversible}</p>
      </div>
      {failed ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="recall-error">
          {copy.error}
        </p>
      ) : null}
      <div className={styles.dialogActions}>
        <Button data-testid="recall-cancel" disabled={pending} onClick={onClose}>
          {copy.keep}
        </Button>
        <Button variant="danger" data-testid="recall-confirm" disabled={pending} onClick={() => void confirm()}>
          {pending ? copy.confirming : copy.confirm}
        </Button>
      </div>
    </Dialog>
  );
}

interface RecallDoneDialogProps {
  /** Tin như response thu hồi trả về (số đã đọc mới nhất). */
  readonly message: SentMessageDto;
  readonly sendable: readonly PersonDto[];
  readonly onCorrect: (people: readonly PersonDto[]) => void;
  readonly onClose: () => void;
}

/** Đã thu hồi tin có người đọc rồi: gợi ý gửi đính chính cho họ (233 AC-9). */
export function RecallDoneDialog({ message, sendable, onCorrect, onClose }: RecallDoneDialogProps) {
  const query = useRecipients(message.id);
  const targets = query.data === undefined ? [] : correctionPeople(query.data, sendable);
  const titleId = useId();
  const bodyId = useId();
  return (
    <Dialog testId="recall-done-dialog" labelledBy={titleId} describedBy={bodyId} initialFocus={['[data-testid="recall-close"]']} onDismiss={onClose}>
      <h2 id={titleId} className={`${styles.title} t-title-section`}>
        {copy.doneTitle}
      </h2>
      <p id={bodyId} className="t-body">
        {copy.doneRead(message.read)}
        {targets.length > 0 ? ` ${copy.doneSuggest}` : null}
      </p>
      <div className={styles.dialogActions}>
        {targets.length > 0 ? (
          <Button variant="primary" data-testid="recall-correct" onClick={() => onCorrect(targets)}>
            {copy.correct}
          </Button>
        ) : null}
        <Button variant={targets.length > 0 ? "secondary" : "primary"} data-testid="recall-close" onClick={onClose}>
          {copy.close}
        </Button>
      </div>
    </Dialog>
  );
}
