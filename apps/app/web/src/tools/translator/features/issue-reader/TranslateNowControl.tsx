import { Button } from "../../../../shared/ui/Button.tsx";
import { IconTranslate } from "../../../../shared/ui/Icons.tsx";
import { isDoneVisible, showTranslateNow, translateNowDoneText, translateNowLabel, type TranslateNowDone } from "./translate-now.ts";
import styles from "./TranslateNowControl.module.css";

interface TranslateNowControlProps {
  readonly count: number;
  readonly pending: boolean;
  readonly done: TranslateNowDone | null;
  readonly onSend: () => void;
}

/** Nút "Dịch ngay (N)" ở đầu trang issue, kèm trạng thái đang gửi và câu "đã gửi" (011). Không render gì khi không có việc. */
export function TranslateNowControl({ count, pending, done, onSend }: TranslateNowControlProps) {
  const showButton = showTranslateNow(count);
  const showDone = isDoneVisible(done, count);
  if (!showButton && !showDone && !pending) return null;
  return (
    <div className={styles.control}>
      {showButton ? (
        <Button variant="primary" data-testid="translate-now" disabled={pending} aria-busy={pending ? "true" : undefined} onClick={onSend}>
          <IconTranslate />
          {translateNowLabel(count)}
        </Button>
      ) : null}
      <span role="status" className={`${styles.sending} t-meta`}>
        {pending ? "Đang gửi…" : ""}
      </span>
      {showDone && done ? (
        <p role="status" data-testid="translate-now-done" className={`${styles.done} t-meta`}>
          {translateNowDoneText(done.queued)}
        </p>
      ) : null}
    </div>
  );
}
