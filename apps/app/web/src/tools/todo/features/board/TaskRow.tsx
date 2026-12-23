import { useEffect, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import type { TaskRowView } from "./board-logic.ts";
import { todoCopy, UNSAVED_REASONS } from "./copy.ts";
import styles from "./TaskRow.module.css";

/** "Đang lưu" chỉ hiện khi lần lưu lâu hơn mức này, để mạng nhanh không nháy chữ. */
const SAVING_LABEL_DELAY_MS = 400;

interface TaskRowProps {
  readonly task: TaskRowView;
  readonly onToggle: (taskId: number, title: string, done: boolean) => void;
  readonly onRetry: (clientKey: string) => void;
  readonly onDiscard: (clientKey: string) => void;
}

function SavingLabel() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), SAVING_LABEL_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return visible ? <span className={`${styles.saving} t-meta`}>{todoCopy.saving}</span> : null;
}

/** Một dòng việc. Chỉ ô tick đổi trạng thái, bấm chữ thì không. Tên hiện nguyên văn (không markdown, không link). */
export function TaskRow({ task, onToggle, onRetry, onDiscard }: TaskRowProps) {
  const { taskId, title, clientKey, state } = task;
  const titleId = `todo-task-title-${clientKey}`;
  return (
    <li className={`${styles.row} t-body`} data-testid="todo-task" data-state={state} data-key={clientKey}>
      <span className={styles.hit}>
        {state === "unsaved" ? (
          <span className={styles.warn}>
            <IconWarn />
          </span>
        ) : (
          <input
            type="checkbox"
            className={styles.toggle}
            data-testid="todo-task-toggle"
            aria-label={title}
            checked={state === "done"}
            disabled={taskId === null}
            onChange={(event) => {
              if (taskId !== null) onToggle(taskId, title, event.target.checked);
            }}
          />
        )}
      </span>
      <span className={styles.title} id={titleId}>
        {title}
      </span>
      {state === "saving" ? <SavingLabel /> : null}
      {state === "unsaved" && task.reason !== null ? (
        <div className={`${styles.problem} t-meta`}>
          <p className={styles.reason}>
            {task.reason === "task_deleted" ? null : <strong>{todoCopy.unsaved}</strong>} <span>{UNSAVED_REASONS[task.reason]}</span>
          </p>
          {task.reason === "task_deleted" ? null : (
            <Button data-testid="todo-task-retry" aria-describedby={titleId} onClick={() => onRetry(clientKey)}>
              {todoCopy.retry}
            </Button>
          )}
          <Button data-testid="todo-task-discard" aria-describedby={titleId} onClick={() => onDiscard(clientKey)}>
            {todoCopy.discard}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
