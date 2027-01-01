import { Link } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatTime } from "../../shared/lib/format-time.ts";
import { Button } from "../../shared/ui/Button.tsx";
import { IconChat } from "../../shared/ui/Icons.tsx";
import type { MessageDto } from "./api.ts";
import { messageCopy } from "./message-copy.ts";
import { barOf, SWITCH_LOCK_MS, switchLocked } from "./message-logic.ts";
import { useAckMessage } from "./use-ack-message.ts";
import { useUnreadMessages } from "./use-unread-messages.ts";
import styles from "./MessageBar.module.css";

/** Khoá nút một lúc sau khi thanh đổi sang tin khác. Tính ngay lúc vẽ, để không có khung hình nào nút bật trên tin mới. */
function useSwitchLock(current: number | null): boolean {
  const [settled, setSettled] = useState<number | null>(null);
  const locked = switchLocked(settled, current);
  useEffect(() => {
    if (!locked) {
      setSettled(current);
      return;
    }
    const timer = window.setTimeout(() => setSettled(current), SWITCH_LOCK_MS);
    return () => window.clearTimeout(timer);
  }, [current, locked]);
  return locked;
}

/** Thanh ngang của tin quan trọng chưa đọc (223): mọi trang có menu, một tin một lúc. Hết tin thì không có DOM. */
export function MessageBar() {
  const bar = barOf(useUnreadMessages()?.important ?? []);
  const locked = useSwitchLock(bar?.message.id ?? null);
  const ack = useAckMessage();
  if (bar === null) return null;
  const { id } = bar.message;
  return (
    <BarView
      message={bar.message}
      others={bar.others}
      locked={locked || ack.isPending}
      failed={ack.isError && ack.variables === id}
      onAck={() => ack.mutate(id)}
    />
  );
}

interface BarViewProps {
  readonly message: MessageDto;
  readonly others: number;
  readonly locked: boolean;
  readonly failed: boolean;
  readonly onAck: () => void;
}

function BarView({ message, others, locked, failed, onAck }: BarViewProps) {
  const ref = useRef<HTMLElement>(null);
  // Thanh biến mất lúc focus đang ở trong: đưa focus về tiêu đề trang, không để rơi về body.
  useLayoutEffect(() => {
    const bar = ref.current;
    return () => {
      if (bar?.contains(document.activeElement)) queueMicrotask(() => document.querySelector<HTMLElement>("main h1")?.focus());
    };
  }, []);
  return (
    <section ref={ref} className={styles.bar} data-testid="message-bar" data-message-id={message.id} aria-label={messageCopy.barRegion}>
      <div className={styles.text}>
        <span className={styles.icon}>
          <IconChat />
        </span>
        <div className={styles.content}>
          <p className={`${styles.head} t-body`} role="status">
            {/* `key`: tin kế cùng phút có chữ giống hệt, phải là nút DOM mới thì trình đọc mới báo. */}
            <span key={message.id}>{messageCopy.barHead(formatTime(message.sentAt))}</span>
          </p>
          <BarBody key={message.id} body={message.body} />
          {failed ? (
            <p className={`${styles.error} t-body`} role="alert" data-testid="message-bar-error">
              {messageCopy.ackError}
            </p>
          ) : null}
        </div>
      </div>
      <div className={styles.actions}>
        {others > 0 ? (
          <Link to="/messages" className={`${styles.others} t-ui`} data-testid="message-bar-others" data-count={others}>
            {messageCopy.others(others)}
          </Link>
        ) : null}
        {/* `aria-disabled` (không `disabled`) để nút giữ focus khi thanh đổi tin. */}
        <span className={styles.ack} data-locked={locked}>
          <Button variant="secondary" data-testid="message-bar-ack" aria-disabled={locked} onClick={() => (locked ? undefined : onAck())}>
            {messageCopy.ack}
          </Button>
        </span>
      </div>
    </section>
  );
}

/** Nội dung cắt 3 dòng; "Xem hết" chỉ có khi thật sự bị cắt. */
function BarBody({ body }: { readonly body: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const observer = new ResizeObserver(() => setTruncated(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);
  return (
    <>
      <div ref={ref} className={`${styles.body} t-body`} data-testid="message-bar-body" data-expanded={expanded} {...(expanded ? { tabIndex: 0 } : {})}>
        {body}
      </div>
      {truncated || expanded ? (
        <Button variant="ghost" size="compact" flush="start" data-testid="message-bar-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? messageCopy.collapse : messageCopy.expand}
        </Button>
      ) : null}
    </>
  );
}
