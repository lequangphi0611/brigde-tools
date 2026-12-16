import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { InspectFieldDto, InspectOkDto } from "./api.ts";
import type { RulesForm } from "./rules-form.ts";
import styles from "./RulesPicker.module.css";

interface RulesPickerProps {
  /** Tiền tố testid: `wizard-rules` (bước "Cột đã đóng" của wizard) hoặc `close-rule` (hộp sửa quy tắc đóng, 120b). */
  readonly testIdPrefix: "wizard-rules" | "close-rule";
  /** `name` của nhóm radio field (wizard: `wizard-rules-field`; hộp: `useId`). */
  readonly radioName: string;
  readonly fields: readonly InspectFieldDto[];
  /** Gợi ý của server: nhãn "Gợi ý" cạnh field gợi ý. */
  readonly suggestion: InspectOkDto["suggestion"];
  readonly form: RulesForm;
  readonly disabled?: boolean;
  /** Hiện câu "Đã chọn sẵn theo tên cột thường gặp…" khi đang ở field gợi ý (chỉ wizard: hộp sửa không chọn sẵn). */
  readonly showSuggestedNote: boolean;
  readonly onSelectField: (name: string | null) => void;
  readonly onToggle: (option: string, checked: boolean) => void;
}

/**
 * Phần chọn field trạng thái và các cột coi là đã đóng (120b UI-4), tách từ `RulesStep`: hai `fieldset`, dùng chung wizard và hộp sửa
 * quy tắc đóng. DOM, testid và chữ của wizard không đổi (e2e đã khoá).
 */
export function RulesPicker({ testIdPrefix, radioName, fields, suggestion, form, disabled, showSuggestedNote, onSelectField, onToggle }: RulesPickerProps) {
  const options = fields.find((f) => f.name === form.field)?.options ?? [];
  const suggested = showSuggestedNote && form.field !== null && form.field === suggestion.statusField && suggestion.closedStatuses.length > 0;
  return (
    <>
      <fieldset className={styles.group} data-testid={`${testIdPrefix}-field`} data-value={form.field ?? ""}>
        <legend className="t-label">Field trạng thái</legend>
        {fields.map((f) => (
          <label key={f.name} className={styles.choice}>
            <input type="radio" name={radioName} data-testid={`${testIdPrefix}-field-choice`} data-field={f.name} checked={form.field === f.name} disabled={disabled} onChange={() => onSelectField(f.name)} />
            <span>{f.name}</span>
            {f.name === suggestion.statusField ? <StatusBadge tone="neutral">Gợi ý</StatusBadge> : null}
          </label>
        ))}
        <label className={styles.choice}>
          <input type="radio" name={radioName} data-testid={`${testIdPrefix}-field-none`} checked={form.field === null} disabled={disabled} onChange={() => onSelectField(null)} />
          <span>Không dùng field (chỉ coi issue đóng trên GitHub là đã đóng)</span>
        </label>
        {fields.length === 0 ? <p className="t-meta">Board không có field chọn một (single select) nào, nên app chỉ dùng trạng thái đóng của issue.</p> : null}
      </fieldset>
      {form.field !== null ? (
        <fieldset className={styles.group}>
          <legend className="t-label">Cột coi là đã đóng trong “{form.field}”</legend>
          {options.length === 0 ? (
            <p className="t-meta">Field này chưa có lựa chọn nào.</p>
          ) : (
            <div className={styles.options}>
              {options.map((o) => (
                <label key={o} className={styles.choice}>
                  <input type="checkbox" data-testid={`${testIdPrefix}-option`} data-option={o} checked={form.closed.includes(o)} disabled={disabled} onChange={(e) => onToggle(o, e.target.checked)} />
                  <span>{o}</span>
                </label>
              ))}
            </div>
          )}
          {suggested ? <p className="t-meta">Đã chọn sẵn theo tên cột thường gặp (Done, Closed, 完了…). Kiểm lại cho đúng board của bạn.</p> : null}
          {options.length > 0 && form.closed.length === 0 ? <p className="t-meta">Chưa chọn cột nào: chỉ issue đóng trên GitHub được coi là đã đóng.</p> : null}
        </fieldset>
      ) : null}
    </>
  );
}
