import type { Memo } from "../../shared/memo.ts";
import { channelLabel } from "./memo-reader-logic.ts";
import styles from "./MemoReader.module.css";

/** Dòng channel của một memo, ở danh sách và đầu trang đọc. */
export function ChannelLine({ memo, testId }: { readonly memo: Memo; readonly testId: string }) {
  return (
    <p className={`${styles.channels} ${styles.wrap} t-ui`} data-testid={testId}>
      {memo.channels.map((c, i) => {
        const label = channelLabel(c);
        return (
          <span key={`${c.workspaceId}:${c.channelId}`}>
            {label.text}
            {label.suffix !== "" ? <span className={label.unread ? styles.failed : styles.muted}>{label.suffix}</span> : null}
            {i < memo.channels.length - 1 ? ", " : ""}
          </span>
        );
      })}
    </p>
  );
}
