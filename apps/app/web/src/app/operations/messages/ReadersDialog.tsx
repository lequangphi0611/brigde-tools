import { useId, useRef, type Ref } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { More } from "../../../shared/ui/More.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import type { PersonDto, SentMessageDto } from "./api.ts";
import { CopyButton } from "../CopyButton.tsx";
import { MessageQuote } from "./MessageQuote.tsx";
import { readersCopy as copy, recallCopy, sentCopy } from "./message-copy.ts";
import { correctionPeople, readersView } from "./sent-logic.ts";
import { useRecipients } from "./use-sent.ts";
import styles from "./AdminMessagesPage.module.css";

interface ReadersDialogProps {
  readonly message: SentMessageDto;
  readonly sendable: readonly PersonDto[];
  readonly onCorrect: (people: readonly PersonDto[]) => void;
  readonly onClose: () => void;
}

/** Hộp "Ai chưa đọc" / "Ai đã đọc" (223 AC-14, 233). */
export function ReadersDialog({ message, sendable, onCorrect, onClose }: ReadersDialogProps) {
  const query = useRecipients(message.id);
  const names = useRef<HTMLParagraphElement>(null);
  const titleId = useId();
  const recalled = message.recalled !== null;
  const view = query.data === undefined ? null : readersView(query.data, recalled);
  const targets = recalled && query.data !== undefined ? correctionPeople(query.data, sendable) : [];
  return (
    <Dialog testId="readers-dialog" labelledBy={titleId} initialFocus={['[data-testid="readers-close"]']} onDismiss={onClose}>
      <h2 id={titleId} className={`${styles.title} t-title-section`}>
        {view?.title ?? (recalled ? sentCopy.readButton : sentCopy.unreadButton)}
      </h2>
      <MessageQuote body={message.body} testId="readers-excerpt" />
      {view === null ? (
        query.isError ? (
          <Notice variant="error" role="alert" flush testId="readers-error" title={copy.errorTitle} actions={<Button data-testid="readers-retry" onClick={() => void query.refetch()}>{copy.retry}</Button>}>
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className="t-meta" role="status" aria-busy="true" data-testid="readers-loading">
            {copy.loading}
          </p>
        )
      ) : (
        <>
          {view.main.names.length > 0 ? <Names nodeRef={names} testId={`readers-${view.main.kind}-names`} names={view.main.names} /> : null}
          {view.locked.map((name) => (
            <p key={name} className={`${styles.muted} t-meta`} data-testid="readers-locked">
              {copy.locked(name)}
            </p>
          ))}
          {view.more !== null ? (
            <More summary={view.more.summary}>
              <Names testId={`readers-${view.more.kind}-names`} names={view.more.names} />
            </More>
          ) : null}
        </>
      )}
      <div className={styles.dialogActions}>
        {view?.copy ? <CopyButton variant={recalled && targets.length > 0 ? "secondary" : "primary"} label={copy.copy} testId="readers-copy" text={view.main.names.join(", ")} getTarget={() => names.current} /> : null}
        {targets.length > 0 ? (
          <Button variant="primary" data-testid="readers-correct" onClick={() => onCorrect(targets)}>
            {recallCopy.correct}
          </Button>
        ) : null}
        <Button variant={view?.copy || targets.length > 0 ? "secondary" : "primary"} data-testid="readers-close" onClick={onClose}>
          {copy.close}
        </Button>
      </div>
    </Dialog>
  );
}

/** Tên cách nhau ", ", mỗi tên không bẻ dòng. */
function Names({ nodeRef, testId, names }: { readonly nodeRef?: Ref<HTMLParagraphElement>; readonly testId: string; readonly names: readonly string[] }) {
  return (
    <p ref={nodeRef} className="t-body" data-testid={testId}>
      {names.map((name, i) => (
        <span key={name + i}>
          {i > 0 ? ", " : null}
          <span className={styles.name}>{name}</span>
        </span>
      ))}
    </p>
  );
}
