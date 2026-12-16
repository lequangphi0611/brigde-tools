import type { Ref } from "react";
import styles from "./TextField.module.css";

interface TextFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly type?: "text" | "password";
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly testId: string;
  readonly autoComplete: "username" | "new-password" | "current-password" | "off";
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly describedBy?: string | undefined;
  readonly disabled?: boolean;
}

/** Ô nhập có nhãn + gợi ý `t-meta` (dùng cho /setup, /login, /account). */
export function TextField({ label, hint, type = "text", value, onChange, testId, autoComplete, inputRef, describedBy, disabled = false }: TextFieldProps) {
  // Username và ô gõ login (104, `off`): không tự viết hoa, không bắt chính tả.
  const isUsername = autoComplete === "username" || autoComplete === "off";
  const hintId = hint !== undefined ? `${testId}-hint` : undefined;
  const described = [hintId, describedBy].filter(Boolean).join(" ") || undefined;
  return (
    <label className={styles.field}>
      <span className={`${styles.label} t-ui`}>{label}</span>
      <input
        ref={inputRef}
        className={`${styles.input} t-ui`}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testId}
        autoComplete={autoComplete}
        disabled={disabled}
        aria-describedby={described}
        {...(isUsername ? { autoCapitalize: "none", spellCheck: false } : {})}
      />
      {hint !== undefined ? (
        <span id={hintId} className={`${styles.hint} t-meta`}>
          {hint}
        </span>
      ) : null}
    </label>
  );
}
