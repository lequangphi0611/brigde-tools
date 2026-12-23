import { todoCopy } from "./copy.ts";
import { linkParts } from "./link-parts.ts";
import { ArrangeButton } from "./TaskArrange.tsx";
import { previousTitle, type TodayRowView, type TodayView } from "./today-logic.ts";
import styles from "./TodayStrip.module.css";

interface TodayPreviousProps {
  readonly today: string;
  readonly previous: NonNullable<TodayView["previous"]>;
  readonly busy: boolean;
  readonly onRechoose: (item: TodayRowView) => void;
}

/** Việc chưa xong của ngày gần nhất có chọn: mỗi việc một lần bấm để chọn lại. */
export function TodayPrevious({ today, previous, busy, onRechoose }: TodayPreviousProps) {
  return (
    <div className={styles.previous} data-testid="todo-today-previous">
      <h3 className={`${styles.previousTitle} t-label`}>{previousTitle(today, previous.day, previous.rows.length)}</h3>
      <ul className={styles.previousList}>
        {previous.rows.map((item) => (
          <li key={item.taskId} className={`${styles.previousItem} t-body`} data-testid="todo-today-previous-item" data-task={item.taskId}>
            <span className={styles.previousName}>
              {linkParts(item.title).map((part, index) =>
                part.link ? (
                  <a key={index} href={part.text} target="_blank" rel="noopener noreferrer" data-testid="todo-today-link">
                    {part.text}
                  </a>
                ) : (
                  part.text
                ),
              )}
            </span>
            <ArrangeButton testId="todo-today-rechoose" variant="ghost" ariaLabel={todoCopy.rechooseLabel(item.title)} label={todoCopy.rechoose} busy={busy} act={() => onRechoose(item)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
