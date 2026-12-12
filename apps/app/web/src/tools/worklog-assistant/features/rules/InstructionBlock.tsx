import { errorElementId, FieldErrors } from "./FieldErrors.tsx";
import { instructionCount, instructionRows } from "./instruction.ts";
import { setCopy } from "./rules-copy.ts";
import type { FieldError } from "./rules-logic.ts";
import styles from "./InstructionBlock.module.css";

interface InstructionBlockProps {
  readonly value: string;
  /** Lỗi của ô (path `instruction`). */
  readonly errors: readonly FieldError[];
  readonly idBase: string;
  readonly onChange: (value: string) => void;
}

/**
 * Khối Instruction (094 mục UI): nhãn, gợi ý, `textarea` (gửi nguyên văn, server chuẩn hoá), bộ đếm code point sau chuẩn hoá (quá 4000 chỉ
 * đổi màu + "quá M", không chặn Lưu), câu lỗi dưới cùng như ô khác của 093. Bên trái hàng dưới để trống cho nút "Cải thiện bằng AI" (098).
 */
export function InstructionBlock({ value, errors, idBase, onChange }: InstructionBlockProps) {
  const id = `${idBase}-instruction`;
  const hintId = `${id}-hint`;
  const countId = `${id}-count`;
  const count = instructionCount(value);
  const describedBy = [hintId, countId, ...errors.map((e) => errorElementId(idBase, e))].join(" ");
  return (
    <div className={styles.block}>
      <label htmlFor={id} className="t-title-section">
        {setCopy.instruction.label}
      </label>
      <p id={hintId} className={`${styles.muted} t-meta`}>
        {setCopy.instruction.hint}
      </p>
      <textarea
        id={id}
        className={`${styles.textarea} t-body`}
        rows={instructionRows(value)}
        value={value}
        spellCheck={false}
        aria-invalid={errors.length > 0 ? "true" : undefined}
        aria-describedby={describedBy}
        data-testid="worklog-rules-instruction"
        onChange={(e) => onChange(e.target.value)}
      />
      <div className={styles.foot}>
        <p id={countId} className={`${styles.count} t-meta`} data-testid="worklog-rules-instruction-count" data-count={count.count} data-over={String(count.over)}>
          {count.text}
        </p>
      </div>
      <FieldErrors errors={errors} idBase={idBase} />
    </div>
  );
}
