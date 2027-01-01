import { useLayoutEffect, useRef } from "react";
import { formatTime } from "../../shared/lib/format-time.ts";
import { Button } from "../../shared/ui/Button.tsx";
import { IconCheck, IconWarn } from "../../shared/ui/Icons.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../shared/ui/StatusBadge.tsx";
import type { MessageDto } from "./api.ts";
import { messageCopy } from "./message-copy.ts";
import { RECENT_LIMIT } from "./message-logic.ts";
import { useAckMessage } from "./use-ack-message.ts";
import { useMyMessages } from "./use-my-messages.ts";
import styles from "./MessagesPage.module.css";

/** `/messages` (223): tin mình nhận, mới nhất trước. Trang nền tảng, ai đăng nhập cũng vào được. */
export function MessagesPage() {
  const { value, retry, newIds } = useMyMessages();
  return (
    <PageLayout width="form" data-testid="messages-page" topbar={<TopbarTitle>{messageCopy.title}</TopbarTitle>}>
      {value.state === "loading" ? (
        <p role="status" aria-busy="true" data-testid="messages-loading">
          {messageCopy.loading}
        </p>
      ) : value.state !== "ok" ? (
        <Notice variant="error" role="alert" testId="messages-error" title={messageCopy.errorTitle} actions={<Button data-testid="messages-retry" onClick={retry}>{messageCopy.retry}</Button>}>
          {messageCopy.errorHint}
        </Notice>
      ) : (
        <>
          {value.refreshError ? (
            <p>
              <StatusBadge tone="failed" role="status">
                <IconWarn />
                {messageCopy.refreshError}
              </StatusBadge>
            </p>
          ) : null}
          {value.data.length === 0 ? (
            <Notice testId="messages-empty" title={messageCopy.emptyTitle}>
              {messageCopy.emptyHint}
            </Notice>
          ) : (
            <ul className={styles.list} data-testid="message-list">
              {value.data.map((m) => (
                <MessageItem key={m.id} message={m} isNew={newIds.has(m.id)} />
              ))}
            </ul>
          )}
          {value.data.length >= RECENT_LIMIT ? <p className={`${styles.meta} t-meta`}>{messageCopy.recentOnly(RECENT_LIMIT)}</p> : null}
        </>
      )}
    </PageLayout>
  );
}

function MessageItem({ message, isNew }: { readonly message: MessageDto; readonly isNew: boolean }) {
  const important = message.level === "important";
  return (
    <li className={styles.item} data-testid="message" data-message-id={message.id} data-level={message.level} data-read={message.read}>
      <p className={`${styles.meta} t-meta`}>
        {messageCopy.from(formatTime(message.sentAt))}
        {important ? <StatusBadge tone="warning">{messageCopy.important}</StatusBadge> : null}
        {isNew ? <StatusBadge tone="accent">{messageCopy.unread}</StatusBadge> : null}
      </p>
      <p className={styles.text} data-testid="message-text">
        {message.body}
      </p>
      {important ? <Acknowledgement message={message} /> : null}
    </li>
  );
}

function Acknowledgement({ message }: { readonly message: MessageDto }) {
  const ack = useAckMessage();
  // Nút bị thay bằng chữ sau khi ghi nhận: bấm bằng bàn phím thì focus đi theo, không rơi về body.
  const pressed = useRef(false);
  const acked = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (message.read && pressed.current && document.activeElement === document.body) acked.current?.focus();
  }, [message.read]);
  if (message.read) {
    return (
      <p ref={acked} tabIndex={-1} className={`${styles.acked} t-meta`} data-testid="message-acked">
        <IconCheck />
        {messageCopy.ack}
      </p>
    );
  }
  return (
    <div className={styles.ack}>
      <Button data-testid="message-ack" aria-disabled={ack.isPending} onClick={() => {
          if (ack.isPending) return;
          pressed.current = true;
          ack.mutate(message.id);
        }}>
        {messageCopy.ack}
      </Button>
      {ack.isError ? (
        <p className={`${styles.error} t-body`} role="alert" data-testid="message-ack-error">
          {messageCopy.ackError}
        </p>
      ) : null}
    </div>
  );
}
