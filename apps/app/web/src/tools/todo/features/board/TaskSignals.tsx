import { IconClock, IconFlag, IconPlay } from "../../../../shared/ui/Icons.tsx";
import { todoCopy } from "./copy.ts";
import { dueView, type TaskSignal } from "./signal-logic.ts";
import styles from "./TaskSignals.module.css";

interface TaskSignalsProps {
  /** Tiền tố testid: dòng việc, mục trong dải hay trong khu Ngày mai. */
  readonly prefix: "todo-task" | "todo-today" | "todo-plan";
  readonly signal: TaskSignal;
  /** Ngày hôm nay theo server. */
  readonly day: string;
  readonly className?: string | undefined;
}

/** Dòng chữ dưới tên: nhãn Đang làm (195), cờ, rồi hạn (150a). Quá hạn khác còn hạn bằng chữ và biểu tượng, không bằng màu. */
export function TaskSignals({ prefix, signal, day, className = "" }: TaskSignalsProps) {
  const due = signal.due === null ? null : dueView(day, signal.due);
  return (
    <span className={`${styles.line} ${className} t-meta`}>
      {signal.doing ? (
        <span className={`${styles.signal} ${styles.doing}`} data-testid={`${prefix}-doing`}>
          <IconPlay size={12} />
          {todoCopy.doing}
        </span>
      ) : null}
      {signal.important ? (
        <span className={`${styles.signal} ${styles.important}`} data-testid={`${prefix}-important`}>
          <IconFlag />
          {todoCopy.important}
        </span>
      ) : null}
      {due === null ? null : (
        <span
          className={`${styles.signal} ${styles.due}`}
          data-testid={`${prefix}-due`}
          data-overdue={due.overdue}
          data-today={due.today || undefined}
          title={due.title ?? undefined}
        >
          {due.overdue ? <IconClock size={12} /> : null}
          {due.text}
        </span>
      )}
    </span>
  );
}
