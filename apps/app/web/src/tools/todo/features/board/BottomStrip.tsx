import { IconArrow, IconChevron } from "../../../../shared/ui/Icons.tsx";
import styles from "./BottomStrip.module.css";
import type { StripState } from "./bottom-strip.ts";
import { todoCopy } from "./copy.ts";

interface BottomStripProps {
  readonly strip: StripState;
  readonly doneCount: number;
  readonly onDone: () => void;
  readonly onMore: (button: HTMLElement) => void;
}

/** Dải đáy của sticky đang tràn, ngoài vùng cuộn, một dòng cao không đổi: giữ chỗ kể cả khi trống chữ để cuộn không làm vùng cuộn nhảy. */
export function BottomStrip({ strip, doneCount, onDone, onMore }: BottomStripProps) {
  if (!strip.overflow) return null;
  return (
    <div className={`${styles.strip} t-meta`} data-testid="todo-sticky-strip" data-empty={strip.done === null && !strip.more}>
      {strip.done === null ? null : (
        <button type="button" className={styles.jump} data-testid="todo-sticky-done-jump" data-direction={strip.done} onClick={onDone}>
          <IconArrow direction={strip.done} />
          {todoCopy.doneHeading(doneCount)}
        </button>
      )}
      {strip.more ? (
        <button type="button" className={`${styles.jump} ${styles.more}`} data-testid="todo-sticky-more" onClick={(event) => onMore(event.currentTarget)}>
          <IconChevron />
          {todoCopy.moreBelow}
        </button>
      ) : null}
    </div>
  );
}
