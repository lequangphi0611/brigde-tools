import { useQueryClient } from "@tanstack/react-query";
import { Link, useMatchRoute, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { IconLogout } from "../../shared/ui/Icons.tsx";
import { MessagesNavLink } from "../messages/index.ts";
import { mayLeave } from "../../shared/router/leave-question.ts";
import { deleteSession, setAnonymous } from "./api.ts";
import { useSession } from "./use-session.ts";
import styles from "./UserBlock.module.css";

/** Khối người dùng cuối menu (029, 192): hàng Tin nhắn (223) rồi hàng bấm tên tới Tài khoản, nút hình để đăng xuất. Còn thay đổi chưa lưu thì hỏi trước khi đăng xuất. */
export function UserBlock() {
  const router = useRouter();
  const client = useQueryClient();
  const matchRoute = useMatchRoute();
  const [busy, setBusy] = useState(false);
  // Đang chờ trả lời hộp "chưa lưu": bấm thêm không hỏi hai lần.
  const asking = useRef(false);
  const session = useSession();
  if (session?.state !== "authenticated") return null;
  const username = session.user.username;
  // Sáng ở mọi trang của khu Tài khoản (`/account`, `/account/ai-key`, 073).
  const onAccount = matchRoute({ to: "/account", fuzzy: true }) !== false;

  const logout = async (): Promise<void> => {
    if (busy || asking.current) return;
    asking.current = true;
    const leave = await mayLeave();
    asking.current = false;
    if (!leave) return;
    setBusy(true);
    const result = await deleteSession();
    setBusy(false);
    // 401 coi như đã đăng xuất; lỗi mạng ở lại.
    if (!result.ok && result.status !== 401) return;
    setAnonymous(client);
    router.history.push("/login");
    window.setTimeout(() => client.clear(), 0);
  };

  return (
    <section className={styles.user} aria-label="Người dùng">
      <MessagesNavLink />
      <div className={styles.row}>
        <Link to="/account" className={`${styles.who} t-ui`} data-testid="sidebar-account" title={`Tài khoản (${username})`} {...(onAccount ? { "aria-current": "page" as const } : {})}>
          <span className={styles.dot} aria-hidden="true">{username.slice(0, 1).toUpperCase()}</span>
          <span className={styles.text}>
            <span className={styles.name} data-testid="sidebar-user">{username}</span>
            <span className={`${styles.sub} t-meta`}>Tài khoản</span>
          </span>
        </Link>
        <button type="button" className={`${styles.action} t-ui`} data-testid="sidebar-logout" title="Đăng xuất" aria-busy={busy} disabled={busy} onClick={() => void logout()}>
          <span className={styles.icon}><IconLogout /></span>
          <span className={styles.label}>Đăng xuất</span>
        </button>
      </div>
    </section>
  );
}
