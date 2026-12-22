import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { aiKeyCopy } from "./account-ai-key-copy.ts";
import { inUseDisplay } from "./account-ai-key-logic.ts";
import { useAiKeyInUse } from "./use-account-ai-key.ts";
import styles from "./AccountAiKeyBlock.module.css";

/**
 * Phần tử "key đang dùng" (114) trên `/account/ai-key`, ngay sau câu giới thiệu: các tool AI của app đang gọi bằng key của bạn, key chung
 * của app, hay chưa dùng được (theo lý do); 115: đang dùng key chung mà admin tắt key chung cho tính năng nào thì thêm đoạn thứ hai nêu tính
 * năng đó. Query riêng: đang tải / lỗi tải chỉ ở phần tử này, khối Key AI vẫn dùng được. Không hiện
 * dạng che, model hay base URL của key app.
 */
export function AccountAiKeyInUse() {
  const query = useAiKeyInUse();
  const display = inUseDisplay(query.data, query.isError);
  const c = aiKeyCopy.inUse;

  if (display.kind === "loading") {
    return (
      <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="account-ai-key-in-use" data-state="loading">{c.loading}</p>
    );
  }
  if (display.kind === "error") {
    return (
      <Notice
        variant="error"
        role="alert"
        flush
        testId="account-ai-key-in-use"
        data-state="error"
        title={c.loadErrorTitle}
        actions={<Button data-testid="account-ai-key-in-use-retry" onClick={() => void query.refetch()}>{c.retry}</Button>}
      >
        <p>{c.loadErrorBody}</p>
      </Notice>
    );
  }
  const { view } = display;
  return (
    <Notice
      variant={view.variant}
      role="status"
      flush
      testId="account-ai-key-in-use"
      data-source={view.source}
      {...(view.reason !== null ? { "data-reason": view.reason } : {})}
      title={view.title}
    >
      <p>{view.body}</p>
      {view.excluded !== null ? <p data-testid="account-ai-key-in-use-excluded">{view.excluded}</p> : null}
    </Notice>
  );
}
