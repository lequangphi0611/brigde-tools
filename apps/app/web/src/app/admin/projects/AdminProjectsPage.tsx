import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { copy } from "./member-owners-copy.ts";
import { MemberOwnersBlock } from "./MemberOwnersBlock.tsx";
import styles from "./AdminProjectsPage.module.css";

/** `/admin/projects` (118 UI-7): khu Quản trị, hiện chỉ có khối danh sách owner member được thêm board (120a thêm danh sách board). */
export function AdminProjectsPage() {
  return (
    <PageLayout topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="admin-projects-page">
      <div className={styles.body}>
        <p className={`${styles.muted} t-meta`}>{copy.intro}</p>
        <MemberOwnersBlock />
      </div>
    </PageLayout>
  );
}
