import { todoCopy } from "./copy.ts";
import styles from "./StickyCard.module.css";

/** Hàng ở chân sticky con (158), dưới vùng cuộn và dải đáy. `data-sticky-footer`: `use-sticky-scroll.ts` trừ chiều cao hàng khỏi chỗ cuộn. */
export function ChildFooter() {
  return (
    <div className={styles.footer} data-sticky-footer>
      <p className={`${styles.footerText} t-meta`} data-testid="todo-child-held">
        {todoCopy.childHeld}
      </p>
    </div>
  );
}
