import { useQueryClient } from "@tanstack/react-query";
import { Link, useMatchRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { IconLogout, IconUser } from "../../shared/ui/Icons.tsx";
import { deleteSession, setAnonymous } from "./api.ts";
import { useSession } from "./use-session.ts";
import styles from "./UserBlock.module.css";

/**
 * Khối người dùng cuối sidebar (029): username, link "Tài khoản", nút "Đăng xuất". Dưới 900px cùng DOM nhưng chỉ còn hai nút icon
 * (nhãn chuyển `sr-only` bằng CSS). `pushRight`: hẹp, không có chuông đẩy khối sang phải thì khối tự đẩy (030).
 */
export function UserBlock({ pushRight = false }: { readonly pushRight?: boolean }) {
  const router = useRouter();
  const client = useQueryClient();
  const matchRoute = useMatchRoute();
  const [busy, setBusy] = useState(false);
  const session = useSession();
  if (session?.state !== "authenticated") return null;
  const username = session.user.username;
  // Sáng ở mọi trang của khu Tài khoản (`/account`, `/account/ai-key`, 073).
  const onAccount = matchRoute({ to: "/account", fuzzy: true }) !== false;

  const logout = async (): Promise<void> => {
    if (busy) return;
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
    <section className={pushRight ? `${styles.user} ${styles.pushRight}` : styles.user} aria-label="Người dùng">
      <span className={styles.who}>
        <span className={styles.dot} aria-hidden="true">{username.slice(0, 1).toUpperCase()}</span>
        <span className={`${styles.name} t-ui`} data-testid="sidebar-user">{username}</span>
      </span>
      <Link to="/account" className={`${styles.action} t-ui`} data-testid="sidebar-account" title={`Tài khoản (${username})`} {...(onAccount ? { "aria-current": "page" as const } : {})}>
        <span className={styles.icon}><IconUser /></span>
        <span className={styles.label}>Tài khoản</span>
      </Link>
      <button type="button" className={`${styles.action} t-ui`} data-testid="sidebar-logout" title="Đăng xuất" aria-busy={busy} disabled={busy} onClick={() => void logout()}>
        <span className={styles.icon}><IconLogout /></span>
        <span className={styles.label}>Đăng xuất</span>
      </button>
    </section>
  );
}
