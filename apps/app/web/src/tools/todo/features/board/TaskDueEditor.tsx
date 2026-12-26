import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { saveDue } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import { focusStayed } from "./focus.ts";
import { enterAction, isCancelKey } from "./quick-add-keys.ts";
import { checkDue, DUE_MAX, DUE_MIN, dueEcho, quickDues } from "./signal-logic.ts";
import styles from "./TaskDueEditor.module.css";

interface TaskDueEditorProps {
  readonly taskId: number;
  readonly title: string;
  /** Hạn đang có lúc này; ô giữ giá trị lúc mở, tab khác đổi hạn không đè ngày đang nhập. */
  readonly due: string | null;
  /** Ngày hôm nay theo server. */
  readonly day: string;
  /** `gone`: lưu mới biết việc không còn trên bảng. */
  readonly onClose: (gone: boolean) => void;
}

/** Phím đổi phần ngày, tháng, năm của ô. Nhập dở thì `value` vẫn rỗng và không có sự kiện đổi, nên câu lỗi phải xoá theo phím. */
const EDIT_KEY = /^([0-9]|Backspace|Delete|ArrowUp|ArrowDown)$/;

/** Ô nhập hạn ngay dưới tên việc. Chỉ kiểm lúc Lưu. Bấm ra ngoài không đóng, không mất ngày. */
export function TaskDueEditor({ taskId, title, due, day, onClose }: TaskDueEditorProps) {
  const [opened] = useState(due);
  /** Bản sao của `value` để đọc lại ngày; ô không bị React ghi đè nên phần đang nhập dở còn nguyên. */
  const [value, setValue] = useState(opened ?? "");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  /** Cờ đồng bộ chống gửi hai lần liền. */
  const busy = useRef(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    // Cả hàng việc (tên, ô ngày, Lưu) trong vùng cuộn (191 A13).
    editorRef.current?.closest("li")?.scrollIntoView({ block: "nearest" });
  }, []);

  const send = async (next: string | null): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    setError(null);
    const outcome = await saveDue(taskId, title, next);
    busy.current = false;
    setSending(false);
    if (outcome !== "failed" && outcome !== "done") return onClose(outcome === "gone");
    setError(outcome === "done" ? todoCopy.dueTaskDone : todoCopy.dueFailed);
    if (focusStayed(editorRef.current)) inputRef.current?.focus();
  };

  const save = (): void => {
    const input = inputRef.current;
    if (input === null || busy.current) return;
    const checked = checkDue(input.value, input.validity.badInput);
    if (checked.kind === "ok") return void send(checked.due);
    setError(checked.kind === "incomplete" ? todoCopy.dueIncomplete : todoCopy.dueYear);
    input.focus();
  };

  const keys = (event: KeyboardEvent<HTMLDivElement>): void => {
    const { key, keyCode, repeat, isComposing } = event.nativeEvent;
    if (!isCancelKey({ key, keyCode, repeat, isComposing })) return;
    event.preventDefault();
    event.stopPropagation();
    if (!busy.current) onClose(false);
  };

  const echo = dueEcho(day, value);
  const noteId = `todo-task-due-note-${taskId}`;
  return (
    <div ref={editorRef} className={styles.editor} onKeyDown={keys}>
      <div className={styles.field}>
        <input
          ref={inputRef}
          className={`${styles.input} t-body`}
          type="date"
          min={DUE_MIN}
          max={DUE_MAX}
          data-testid="todo-task-due-input"
          aria-label={todoCopy.dueLabel(title)}
          aria-describedby={noteId}
          defaultValue={opened ?? ""}
          readOnly={sending}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            const { key, keyCode, repeat, isComposing } = event.nativeEvent;
            if (EDIT_KEY.test(key)) setError(null);
            if (enterAction({ key, keyCode, repeat, isComposing }) !== "submit") return;
            event.preventDefault();
            save();
          }}
        />
        {opened === null ? null : (
          <span className={styles.clear}>
            <Button data-testid="todo-task-due-clear" disabled={sending} onClick={() => void send(null)}>
              {todoCopy.clearDue}
            </Button>
          </span>
        )}
        {quickDues(day, opened).map(({ when, due: quick }) => (
          <Button key={when} data-testid={`todo-task-due-${when}`} disabled={sending} onClick={() => void send(quick)}>
            {todoCopy.quickDue[when]}
          </Button>
        ))}
      </div>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-task-due-error">
          {error}
        </p>
      ) : null}
      {/* Gợi ý và hai nút chung hàng khi đủ chỗ (191 A13). */}
      <div className={styles.foot}>
        {/* Dòng này luôn có chỗ: gõ đủ ngày thì "Lưu", "Huỷ" không nhảy. */}
        <p className={`${styles.note} t-meta`} id={noteId}>
          {echo !== null ? <span data-testid="todo-task-due-echo">{echo}</span> : value === "" ? <span data-testid="todo-task-due-hint">{todoCopy.dueHint}</span> : null}
        </p>
        <div className={styles.actions}>
          <Button variant="primary" data-testid="todo-task-due-save" disabled={sending} onClick={save}>
            {sending ? todoCopy.savingAction : todoCopy.save}
          </Button>
          <Button data-testid="todo-task-due-cancel" disabled={sending} onClick={() => onClose(false)}>
            {todoCopy.cancel}
          </Button>
        </div>
      </div>
    </div>
  );
}
