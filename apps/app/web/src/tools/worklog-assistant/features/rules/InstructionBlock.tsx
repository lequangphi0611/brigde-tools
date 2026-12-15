import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconSparkle } from "../../../../shared/ui/Icons.tsx";
import { errorElementId, FieldErrors } from "./FieldErrors.tsx";
import { instructionCount, instructionRows } from "./instruction.ts";
import { canImprove } from "./review-logic.ts";
import { reviewCopy, setCopy } from "./rules-copy.ts";
import type { FieldError } from "./rules-logic.ts";
import styles from "./InstructionBlock.module.css";

interface InstructionBlockProps {
  readonly value: string;
  /** Lỗi của ô (path `instruction`). */
  readonly errors: readonly FieldError[];
  readonly idBase: string;
  readonly onChange: (value: string) => void;
  /** Nút "Cải thiện instruction bằng AI" (098): mở hộp xem lại với nội dung form hiện tại. */
  readonly onImprove: () => void;
}

/**
 * Khối Instruction (094 mục UI): nhãn, gợi ý, `textarea` (gửi nguyên văn, server chuẩn hoá), bộ đếm code point sau chuẩn hoá (quá 4000 chỉ
 * đổi màu + "quá M", không chặn Lưu), câu lỗi dưới cùng như ô khác của 093. Bên trái hàng dưới: nút "Cải thiện instruction bằng AI" (098),
 * vô hiệu khi instruction chuẩn hoá rỗng (kèm câu lý do nhìn thấy, là `aria-describedby` của nút).
 */
export function InstructionBlock({ value, errors, idBase, onChange, onImprove }: InstructionBlockProps) {
  const id = `${idBase}-instruction`;
  const hintId = `${id}-hint`;
  const countId = `${id}-count`;
  const count = instructionCount(value);
  const improveHintId = `${id}-improve-hint`;
  const improvable = canImprove(value);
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
        <IconButton
          label={reviewCopy.button}
          tooltipSide="right"
          data-testid="worklog-rules-instruction-improve"
          disabled={!improvable}
          aria-describedby={improvable ? undefined : improveHintId}
          onClick={onImprove}
        >
          <IconSparkle />
        </IconButton>
        {improvable ? null : (
          <p id={improveHintId} className={`${styles.muted} t-meta`} data-testid="worklog-rules-instruction-improve-hint">
            {reviewCopy.buttonHint}
          </p>
        )}
        <p id={countId} className={`${styles.count} t-meta`} data-testid="worklog-rules-instruction-count" data-count={count.count} data-over={String(count.over)}>
          {count.text}
        </p>
      </div>
      <FieldErrors errors={errors} idBase={idBase} />
    </div>
  );
}
