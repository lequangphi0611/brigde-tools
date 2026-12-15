import { Link } from "@tanstack/react-router";
import { accountNavCopy } from "./account-ai-key-copy.ts";
import styles from "./AccountNav.module.css";

/**
 * Thanh điều hướng con của khu Tài khoản (073 D-9): "Thông tin" (`/account`) · "Key AI" (`/account/ai-key`). Link thật; mục hiện tại
 * mang `aria-current="page"` theo đường đi đúng (`exact`: `/account` là tiền tố của `/account/ai-key`). Mục mới thêm vào cuối.
 */
export function AccountNav() {
  return (
    <nav className={styles.nav} aria-label={accountNavCopy.label} data-testid="account-nav">
      <ul className={styles.list}>
        <li>
          <Link to="/account" activeOptions={{ exact: true }} className={`${styles.item} t-ui`} data-testid="account-nav-info">
            {accountNavCopy.info}
          </Link>
        </li>
        <li>
          <Link to="/account/ai-key" activeOptions={{ exact: true }} className={`${styles.item} t-ui`} data-testid="account-nav-ai-key">
            {accountNavCopy.aiKey}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
