import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { LOAD_NEW_ERROR, LOAD_NEW_LABEL, LOADING_NEW_LABEL, notScannedText } from "./not-scanned.ts";
import { useLoadNew } from "./use-load-new.ts";

interface NotScannedNoteProps {
  readonly issueId: string;
  /** `issue.notScannedSince`. */
  readonly since: string;
}

/** Hộp "Nội dung có thể đã cũ" + "Tải nội dung mới" trên trang issue và khung đọc (018 AC-15). */
export function NotScannedNote({ issueId, since }: NotScannedNoteProps) {
  const load = useLoadNew(issueId);
  const text = notScannedText(since, load.loadedAt);
  const done = load.loadedAt !== null;
  return (
    <Notice
      role="note"
      testId="issue-not-scanned"
      actions={
        <Button data-testid="issue-load-new" aria-disabled={load.pending ? "true" : undefined} aria-busy={load.pending ? "true" : undefined} onClick={load.send}>
          {load.pending ? LOADING_NEW_LABEL : LOAD_NEW_LABEL}
        </Button>
      }
    >
      {/* `key`: câu "Đã tải" là vùng status mới, câu cũ không phải. */}
      <div key={done ? "done" : "stale"} {...(done ? { role: "status", "data-testid": "issue-load-new-done" } : {})}>
        <p className="t-body-strong">{text.title}</p>
        <p>{text.body}</p>
      </div>
      {load.failed && !load.pending ? (
        <p role="alert" data-testid="issue-load-new-error">{LOAD_NEW_ERROR}</p>
      ) : null}
    </Notice>
  );
}
