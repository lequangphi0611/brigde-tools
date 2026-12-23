import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { checkTaskTitle, skipRename } from "./board-logic.ts";
import { renameTask } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import { focusStayed } from "./focus.ts";
import { enterAction, isCancelKey } from "./quick-add-keys.ts";
import styles from "./TaskEditor.module.css";

interface TaskEditorProps {
  readonly taskId: number;
  /** Tên đang có trên bảng (tab khác có thể đổi trong lúc đang sửa). */
  readonly title: string;
  /** Phần tử của dòng mang tên việc đang sửa (ô tick), để ô sửa được đọc kèm tên đó. */
  readonly describedBy: string;
  readonly onClose: () => void;
}

/** Ô sửa một dòng ngay tại chỗ tên việc. Bấm ra ngoài không đóng, không mất chữ. */
export function TaskEditor({ taskId, title, describedBy, onClose }: TaskEditorProps) {
  const [opened] = useState(title);
  const [text, setText] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  /** Cờ đồng bộ chống bấm Lưu hai lần liền. */
  const busy = useRef(false);
  const sent = useRef(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const save = async (): Promise<void> => {
    if (busy.current) return;
    const checked = checkTaskTitle(text);
    if (checked.kind !== "ok") return setError(checked.kind === "empty" ? todoCopy.taskNameEmpty : todoCopy.titleTooLong(checked.length));
    if (skipRename(checked.text, opened, title, sent.current)) return onClose();
    busy.current = true;
    sent.current = true;
    setSending(true);
    setError(null);
    const outcome = await renameTask(taskId, checked.text);
    busy.current = false;
    setSending(false);
    if (outcome !== "failed") return onClose();
    setError(todoCopy.renameFailed);
    if (focusStayed(editorRef.current)) inputRef.current?.focus();
  };

  return (
    <div
      ref={editorRef}
      className={styles.editor}
      onKeyDown={(event) => {
        const { key, keyCode, repeat, isComposing } = event.nativeEvent;
        if (isCancelKey({ key, keyCode, repeat, isComposing })) {
          event.preventDefault();
          event.stopPropagation();
          if (!busy.current) onClose();
        }
      }}
    >
      <input
        ref={inputRef}
        className={`${styles.input} t-body`}
        type="text"
        autoComplete="off"
        enterKeyHint="done"
        data-testid="todo-task-edit-input"
        aria-label={todoCopy.taskNameLabel}
        aria-describedby={describedBy}
        value={text}
        readOnly={sending}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          const { key, keyCode, repeat, isComposing } = event.nativeEvent;
          if (enterAction({ key, keyCode, repeat, isComposing }) !== "submit") return;
          event.preventDefault();
          void save();
        }}
      />
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-task-edit-error">
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <Button variant="primary" data-testid="todo-task-edit-save" disabled={sending} onClick={() => void save()}>
          {sending ? todoCopy.savingAction : todoCopy.save}
        </Button>
        <Button data-testid="todo-task-edit-cancel" disabled={sending} onClick={onClose}>
          {todoCopy.cancel}
        </Button>
      </div>
    </div>
  );
}
