import { Link } from "@tanstack/react-router";
import { IconPlus } from "../../../shared/ui/Icons.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { copy } from "./member-owners-copy.ts";
import { MemberOwnersBlock } from "./MemberOwnersBlock.tsx";
import { ProjectListBlock } from "./ProjectListBlock.tsx";
import styles from "./AdminProjectsPage.module.css";

/** `/admin/projects` (118 UI-7, 120a UI-1): câu dẫn → khối "Board đang theo dõi" (120a) → khối owner member được thêm board (118). */
export function AdminProjectsPage() {
  return (
    <PageLayout
      width="form"
      topbar={
        <>
          <TopbarTitle>{copy.title}</TopbarTitle>
          <TopbarActions>
            <Link to="/projects/new" search={{}} className={`${styles.add} t-ui`} data-testid="admin-projects-add">
              <IconPlus />
              {copy.add}
            </Link>
          </TopbarActions>
        </>
      }
      data-testid="admin-projects-page"
    >
      <div className={styles.body}>
        <p className={`${styles.muted} t-meta`}>{copy.intro}</p>
        <ProjectListBlock />
        <MemberOwnersBlock />
      </div>
    </PageLayout>
  );
}
