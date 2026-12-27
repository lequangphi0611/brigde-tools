import { PageLayout, TopbarTitle } from "../../shared/ui/PageLayout.tsx";
import { AccountAiKeyBlock } from "./AccountAiKeyBlock.tsx";
import { AccountArea } from "./AccountArea.tsx";
import styles from "./AccountPage.module.css";

/**
 * `/account/ai-key` (073 D-9): mục "Key AI" của khu Tài khoản, chỉ có khối "Key AI của bạn". Địa chỉ ổn định để tool khác dẫn tới
 * khi thiếu key AI cá nhân (D-10). Mọi người dùng đã đăng nhập vào được (không `requireTool`).
 */
export function AccountAiKeyPage() {
  return (
    <PageLayout width="form" topbar={<TopbarTitle>Tài khoản</TopbarTitle>} data-testid="account-ai-key-page">
      <AccountArea>
        <div className={styles.body}>
          <AccountAiKeyBlock />
        </div>
      </AccountArea>
    </PageLayout>
  );
}
