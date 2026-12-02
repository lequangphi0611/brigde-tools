import { Button } from "../../../../shared/ui/Button.tsx";
import { IconInbox } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { OpenIssueForm } from "../open-issue/index.ts";
import { IssueRow } from "./IssueRow.tsx";
import { useIssueList } from "./use-issue-list.ts";
import styles from "./InboxPage.module.css";

/** Danh sách tối thiểu ở `/` (008): issue đã tải nội dung, mới cập nhật trước. 010 thay thế bằng Inbox đầy đủ. */
export function InboxPage() {
  const { value, retry } = useIssueList();
  const rows = value.state === "ok" ? value.data : null;
  const now = new Date();

  return (
    <PageLayout topbar={<TopbarTitle>Inbox</TopbarTitle>}>
      <OpenIssueForm />
      {value.state === "error" ? (
        <Notice variant="error" role="alert" title="Không tải được danh sách" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
        </Notice>
      ) : null}
      {rows !== null && rows.length === 0 ? (
        <div className={styles.empty}>
          <IconInbox size={28} strokeWidth={1.25} />
          <p className="t-body-strong" data-testid="inbox-empty">Chưa có issue nào.</p>
          <p className={`${styles.muted} t-meta`}>Issue sẽ hiện ở đây khi app tải nội dung của issue từ board.</p>
        </div>
      ) : null}
      {rows !== null && rows.length > 0 ? (
        <>
          <p className={`${styles.sub} t-meta`}>Issue đã tải nội dung, mới cập nhật trước.</p>
          <ul className={styles.rows}>
            {rows.map((r) => <IssueRow key={r.id} row={r} now={now} />)}
          </ul>
        </>
      ) : null}
    </PageLayout>
  );
}
