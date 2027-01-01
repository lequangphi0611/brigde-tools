import { Link, useMatchRoute } from "@tanstack/react-router";
import { bellCountLabel } from "../../shared/lib/bell-count-label.ts";
import { IconChat } from "../../shared/ui/Icons.tsx";
import { messageCopy } from "./message-copy.ts";
import { unreadDescription } from "./message-logic.ts";
import { useUnreadMessages } from "./use-unread-messages.ts";
import styles from "./MessagesNavLink.module.css";

/** Mục "Tin nhắn" trong khối người dùng của menu (223): mọi người đăng nhập đều có; số là số tin chưa đọc. */
export function MessagesNavLink() {
  const matchRoute = useMatchRoute();
  const current = matchRoute({ to: "/messages" }) !== false;
  const count = useUnreadMessages()?.count ?? 0;
  const label = bellCountLabel(count);
  return (
    <Link to="/messages" className={`${styles.link} t-ui`} data-testid="sidebar-messages" title={messageCopy.title} {...(current ? { "aria-current": "page" as const } : {})}>
      <span className={styles.icon}>
        <IconChat />
      </span>
      <span className={styles.label}>{messageCopy.title}</span>
      {label !== null ? (
        <span className={`${styles.badge} t-meta`} data-testid="sidebar-messages-badge">
          <span aria-hidden="true">{label}</span>
          <span className="sr-only"> {unreadDescription(count)}</span>
        </span>
      ) : null}
    </Link>
  );
}
