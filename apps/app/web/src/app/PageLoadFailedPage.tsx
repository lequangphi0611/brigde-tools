import { useState } from "react";
import { Button } from "../shared/ui/Button.tsx";
import { PageLayout } from "../shared/ui/PageLayout.tsx";
import { PageMessage } from "../shared/ui/PageMessage.tsx";
import { fetchServerVersion } from "./new-version/index.ts";
import { PAGE_LOAD_FAILED_COPY as COPY, reloadWhenServerAnswers } from "./page-load-failed.ts";
import styles from "./PageLoadFailedPage.module.css";

/** File của trang không tải được (199): menu giữ nguyên, URL đã là trang vừa bấm nên tải lại là vào đúng trang đó. */
export function PageLoadFailedPage() {
  const [checking, setChecking] = useState(false);
  const [noReply, setNoReply] = useState(false);

  const reload = async (): Promise<void> => {
    setChecking(true);
    setNoReply(false);
    const answered = await reloadWhenServerAnswers(
      () => fetchServerVersion(),
      () => window.location.reload(),
    );
    // Người dùng có thể huỷ việc tải lại (hộp hỏi của trình duyệt): nút phải bấm lại được.
    setChecking(false);
    setNoReply(!answered);
  };

  return (
    <PageLayout data-testid="page-load-failed">
      <div role="alert">
        <PageMessage title={COPY.title}>
          <p className="t-body">{COPY.body}</p>
        </PageMessage>
      </div>
      <div className={styles.actions}>
        <Button variant="primary" data-testid="page-load-reload" disabled={checking} onClick={() => void reload()}>
          {checking ? COPY.checking : COPY.reload}
        </Button>
        <p className={`${styles.noReply} t-body`} role="status" data-testid="page-load-no-reply">
          {noReply ? COPY.noReply : ""}
        </p>
      </div>
    </PageLayout>
  );
}
