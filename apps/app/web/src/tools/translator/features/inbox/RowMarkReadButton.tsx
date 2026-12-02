import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconCheck } from "../../../../shared/ui/Icons.tsx";
import { useMarkIssueRead } from "../unread/index.ts";
import styles from "./IssueRow.module.css";

interface RowMarkReadButtonProps {
  readonly issueId: string;
  readonly lastTranslatedAt: string | null;
}

/** Nút icon "Đánh dấu đã đọc" của dòng chưa đọc (anh em của link, không nằm trong `<a>`). `upTo` = mốc dòng đang hiển thị. */
export function RowMarkReadButton({ issueId, lastTranslatedAt }: RowMarkReadButtonProps) {
  const mark = useMarkIssueRead();
  return (
    <>
      <div className={styles.action}>
        <IconButton label="Đánh dấu đã đọc" data-testid="issue-row-mark-read" busy={mark.isPending} onClick={() => mark.mutate({ issueId, upTo: lastTranslatedAt })}>
          <IconCheck size={16} />
        </IconButton>
      </div>
      {mark.isError && !mark.isPending ? (
        <p className={`${styles.error} t-meta`} role="status" data-testid="issue-row-mark-error">Không đánh dấu được, hãy thử lại.</p>
      ) : null}
    </>
  );
}
