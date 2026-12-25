import { IconExternal } from "../../../../shared/ui/Icons.tsx";
import { readerCopy } from "./memo-reader-copy.ts";
import { originView, type MemoSource } from "./memo-reader-logic.ts";
import styles from "./MemoReader.module.css";

interface OriginProps {
  readonly source: MemoSource | null;
  /** `#tên`, cho phần chỉ trình đọc màn hình nghe. */
  readonly channel: string;
  readonly memoTo: string;
  /** Nói "trả lời trong thread" cạnh giờ. */
  readonly thread?: boolean;
}

/** Một tin gốc: giờ gửi, là link khi link dùng được. */
export function Origin({ source, channel, memoTo, thread = false }: OriginProps) {
  const view = originView(source, memoTo);
  return (
    <>
      {view.href !== null ? (
        <a href={view.href} target="_blank" rel="noopener noreferrer" className={styles.origin} data-testid="catchup-origin" data-linked="true">
          {view.label}
          <IconExternal size={12} />
          <span className="sr-only">{readerCopy.originName(channel)}</span>
        </a>
      ) : (
        <span className={styles.originPlain} data-testid="catchup-origin" data-linked="false">{view.label}</span>
      )}
      {thread && source?.inThread === true ? <span className={styles.muted}>{readerCopy.inThread}</span> : null}
    </>
  );
}
