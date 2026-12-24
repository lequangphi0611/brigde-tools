import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { checkStickyName, stickyNamed } from "./board-logic.ts";
import type { ShownSticky } from "./board-tree.ts";
import { editSticky } from "./board-writes.ts";
import { COLOR_NAMES, todoCopy } from "./copy.ts";
import { focusStayed } from "./focus.ts";
import { enterAction, isCancelKey } from "./quick-add-keys.ts";
import formStyles from "./StickyForm.module.css";
import styles from "./StickyEditForm.module.css";

interface StickyEditFormProps {
  readonly sticky: ShownSticky;
  /** Các sticky chủ đề khác, để câu trùng tên nêu đúng tên đang có. */
  readonly others: readonly ShownSticky[];
  /** Màu đang chọn: sticky đổi nền theo ngay. */
  readonly color: number;
  readonly onColor: (color: number) => void;
  readonly onClose: () => void;
}

/** Form sửa tên và màu, đứng chỗ dải tên. */
export function StickyEditForm({ sticky, others, color, onColor, onClose }: StickyEditFormProps) {
  const [opened] = useState(() => ({ name: sticky.name, color: sticky.color }));
  const [name, setName] = useState(sticky.name);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const sent = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const save = async (): Promise<void> => {
    if (busy.current) return;
    const checked = checkStickyName(name);
    if (checked.kind !== "ok") return setError(checked.kind === "empty" ? todoCopy.nameEmpty : todoCopy.nameTooLong(checked.length));
    // Đã gửi một lần thì luôn gửi: sau kết quả lỗi hay chưa rõ, server có thể đang giữ tên, màu khác.
    if (!sent.current && checked.text === opened.name && color === opened.color) return onClose();
    busy.current = true;
    sent.current = true;
    setSending(true);
    setError(null);
    const outcome = await editSticky(sticky.id, { name: checked.text, color });
    busy.current = false;
    setSending(false);
    // Sticky đã bị xoá: để nguyên form, nó mất cùng sticky; trang lo câu báo và focus.
    if (outcome.kind === "gone") return;
    if (outcome.kind !== "failed") return onClose();
    setError(outcome.code === "sticky_name_taken" ? todoCopy.nameTaken(stickyNamed(others, checked.text)?.name ?? checked.text) : todoCopy.stickySaveFailed);
    if (focusStayed(formRef.current)) nameRef.current?.focus();
  };

  return (
    <form
      ref={formRef}
      className={styles.form}
      data-testid="todo-sticky-edit-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        const { key, keyCode, repeat, isComposing } = event.nativeEvent;
        const press = { key, keyCode, repeat, isComposing };
        if (enterAction(press) === "block") event.preventDefault();
        if (isCancelKey(press)) {
          event.preventDefault();
          if (!busy.current) onClose();
        }
      }}
    >
      <label className={`${formStyles.field} t-label`}>
        {todoCopy.nameLabel}
        <input
          ref={nameRef}
          className={`${formStyles.input} t-body`}
          type="text"
          autoComplete="off"
          data-testid="todo-sticky-edit-name"
          value={name}
          readOnly={sending}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
      </label>
      <fieldset className={formStyles.colors} disabled={sending}>
        <legend className={`${formStyles.legend} t-label`} data-testid="todo-sticky-edit-color-name">
          {todoCopy.colorLabel(color)}
        </legend>
        {COLOR_NAMES.map((label, index) => (
          <input
            key={label}
            type="radio"
            name={`todo-sticky-edit-color-${sticky.id}`}
            className={formStyles.color}
            data-testid="todo-sticky-edit-color"
            data-swatch={index + 1}
            aria-label={label}
            title={label}
            checked={color === index + 1}
            onChange={() => onColor(index + 1)}
          />
        ))}
      </fieldset>
      {error !== null ? (
        <p className={`${formStyles.error} t-meta`} role="alert" data-testid="todo-sticky-edit-error">
          {error}
        </p>
      ) : null}
      <div className={formStyles.actions}>
        <Button type="submit" variant="primary" data-testid="todo-sticky-edit-save" disabled={sending}>
          {sending ? todoCopy.savingAction : todoCopy.save}
        </Button>
        <Button data-testid="todo-sticky-edit-cancel" disabled={sending} onClick={onClose}>
          {todoCopy.cancel}
        </Button>
      </div>
    </form>
  );
}
