import { useId, type Ref } from "react";
import ops from "./Operations.module.css";

interface NumberFieldProps {
  readonly text: { readonly label: string; readonly before: string; readonly after: string };
  /** Dòng gợi ý khoảng cho phép. */
  readonly hint: string;
  /** Câu lỗi thay dòng gợi ý; `null` là số hợp lệ. */
  readonly error: string | null;
  readonly inputRef: Ref<HTMLInputElement>;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly testId: string;
  readonly errorTestId: string;
}

/** Một ô số trong câu của form đổi ngưỡng (224, 226). */
export function NumberField({ text, hint, error, inputRef, value, onChange, testId, errorTestId }: NumberFieldProps) {
  const id = useId();
  return (
    <div className={ops.field}>
      <label className="t-label" htmlFor={id}>
        {text.label}
      </label>
      <p className={`${ops.sentence} t-body`}>
        {text.before}
        <input id={id} ref={inputRef} type="text" inputMode="numeric" className={ops.number} data-testid={testId} value={value} aria-invalid={error !== null} aria-describedby={`${id}-help`} onChange={(e) => onChange(e.target.value)} />
        {text.after}
      </p>
      {error !== null ? (
        <p id={`${id}-help`} className={`${ops.error} t-meta`} role="alert" data-testid={errorTestId}>
          {error}
        </p>
      ) : (
        <p id={`${id}-help`} className={`${ops.muted} t-meta`}>
          {hint}
        </p>
      )}
    </div>
  );
}
