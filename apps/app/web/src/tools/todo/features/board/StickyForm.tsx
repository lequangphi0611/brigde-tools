import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import type { Spot, StickyDto } from "./api.ts";
import { leastUsedColor } from "./board-logic.ts";
import { COLOR_NAMES, todoCopy } from "./copy.ts";
import { enterAction } from "./quick-add-keys.ts";
import styles from "./StickyForm.module.css";
import { useCreateSticky } from "./use-create-sticky.ts";

interface StickyFormProps {
  readonly stickies: readonly StickyDto[];
  /** Tăng mỗi lần bấm "Thêm sticky": đưa con trỏ về ô tên. */
  readonly focusRequest: number;
  readonly onCreated: (sticky: StickyDto) => void;
  /** Vắng ở lần đầu (bảng trống): không có nút "Huỷ". */
  readonly onCancel?: () => void;
  /** Chỗ trên bảng tự do (159); không có khi là lưới. */
  readonly place?: CSSProperties | undefined;
  /** Chỗ đã chọn trên bảng tự do, gửi kèm lúc tạo; `null` = lưới. */
  readonly spot?: Spot | null;
}

/** Form tạo là một sticky đang thành hình (lưới: ở cuối; bảng tự do: ở chỗ được chọn), nền theo màu đang chọn. */
export function StickyForm({ stickies, focusRequest, onCreated, onCancel, place, spot = null }: StickyFormProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(() => leastUsedColor(stickies));
  const { submit, error, pending } = useCreateSticky(stickies, onCreated);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
    formRef.current?.scrollIntoView({ block: "nearest" });
  }, [focusRequest]);

  return (
    <form
      ref={formRef}
      className={styles.form}
      style={place}
      data-color={color}
      data-testid="todo-sticky-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit(name, color, spot);
      }}
      onKeyDown={(event) => {
        const { key, keyCode, repeat, isComposing } = event.nativeEvent;
        if (enterAction({ key, keyCode, repeat, isComposing }) === "block") event.preventDefault();
      }}
    >
      <label className={`${styles.field} t-label`}>
        {todoCopy.nameLabel}
        <input
          ref={nameRef}
          className={`${styles.input} t-body`}
          type="text"
          autoComplete="off"
          data-testid="todo-sticky-name"
          placeholder={todoCopy.namePlaceholder}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <fieldset className={styles.colors}>
        <legend className={`${styles.legend} t-label`} data-testid="todo-sticky-color-name">
          {todoCopy.colorLabel(color)}
        </legend>
        {COLOR_NAMES.map((label, index) => (
          <input
            key={label}
            type="radio"
            name="todo-sticky-color"
            className={styles.color}
            data-testid="todo-sticky-color"
            data-swatch={index + 1}
            aria-label={label}
            title={label}
            checked={color === index + 1}
            onChange={() => setColor(index + 1)}
          />
        ))}
      </fieldset>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="todo-sticky-form-error">
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <Button type="submit" variant="primary" data-testid="todo-sticky-submit" disabled={pending}>
          {pending ? todoCopy.creating : todoCopy.createSticky}
        </Button>
        {onCancel ? (
          <Button data-testid="todo-sticky-cancel" disabled={pending} onClick={onCancel}>
            {todoCopy.cancel}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
