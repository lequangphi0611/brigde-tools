import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { shortDate } from "../day/index.ts";
import { autoLogScheduleQueryKey, postDismissHint, type AutoLogScheduleDto } from "./api.ts";
import { copy } from "./auto-log-copy.ts";
import styles from "./AutoLog.module.css";

/** Gợi ý một lần khi còn nháp ngày trước mà chưa từng bật (205 AC-14). `date`: ngày để nói tên khi đứng riêng. */
export function AutoLogHint({ date, onEnable }: { readonly date: string | null; readonly onEnable: () => void }) {
  const client = useQueryClient();
  const [dismissing, setDismissing] = useState(false);
  const dismiss = async () => {
    setDismissing(true);
    if (await postDismissHint()) {
      client.setQueryData<AutoLogScheduleDto>(autoLogScheduleQueryKey, (s) => (s === undefined ? s : { ...s, hintAvailable: false }));
      void client.invalidateQueries({ queryKey: autoLogScheduleQueryKey });
    }
    setDismissing(false);
  };
  return (
    <div className={styles.split} role="note" data-testid="worklog-auto-log-hint">
      <p className="t-ui">{date === null ? copy.hint.bar : copy.hint.alone(shortDate(date))}</p>
      <span className={styles.acts}>
        <Button variant="ghost" data-testid="worklog-auto-log-hint-enable" onClick={onEnable}>
          {copy.on}
        </Button>
        <Button variant="ghost" data-testid="worklog-auto-log-hint-dismiss" disabled={dismissing} onClick={() => void dismiss()}>
          {copy.hint.dismiss}
        </Button>
      </span>
    </div>
  );
}
