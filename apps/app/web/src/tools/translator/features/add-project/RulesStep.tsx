import type { RefObject } from "react";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { InspectOkDto } from "./api.ts";
import type { RulesForm } from "./rules-form.ts";
import { StepHeading } from "./StepHeading.tsx";
import styles from "./RulesStep.module.css";

interface RulesStepProps {
  readonly titleRef: RefObject<HTMLHeadingElement>;
  readonly fields: InspectOkDto["fields"];
  readonly suggestion: InspectOkDto["suggestion"];
  readonly form: RulesForm;
  readonly onSelectField: (name: string | null) => void;
  readonly onToggle: (option: string, checked: boolean) => void;
}

/** Bước Cột đã đóng: chọn field single select (hoặc không dùng) rồi các option coi là đã đóng. */
export function RulesStep({ titleRef, fields, suggestion, form, onSelectField, onToggle }: RulesStepProps) {
  const options = fields.find((f) => f.name === form.field)?.options ?? [];
  const suggested = form.field !== null && form.field === suggestion.statusField && suggestion.closedStatuses.length > 0;
  return (
    <div data-testid="wizard-step-rules" className={styles.step}>
      <StepHeading titleRef={titleRef}>Chọn cột đã đóng</StepHeading>
      <p className="t-body">
        App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới.
      </p>
      <fieldset className={styles.group} data-testid="wizard-rules-field" data-value={form.field ?? ""}>
        <legend className="t-label">Field trạng thái</legend>
        {fields.map((f) => (
          <label key={f.name} className={styles.choice}>
            <input type="radio" name="wizard-rules-field" data-testid="wizard-rules-field-choice" data-field={f.name} checked={form.field === f.name} onChange={() => onSelectField(f.name)} />
            <span>{f.name}</span>
            {f.name === suggestion.statusField ? <StatusBadge tone="neutral">Gợi ý</StatusBadge> : null}
          </label>
        ))}
        <label className={styles.choice}>
          <input type="radio" name="wizard-rules-field" data-testid="wizard-rules-field-none" checked={form.field === null} onChange={() => onSelectField(null)} />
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
                  <input type="checkbox" data-testid="wizard-rules-option" data-option={o} checked={form.closed.includes(o)} onChange={(e) => onToggle(o, e.target.checked)} />
                  <span>{o}</span>
                </label>
              ))}
            </div>
          )}
          {suggested ? <p className="t-meta">Đã chọn sẵn theo tên cột thường gặp (Done, Closed, 完了…). Kiểm lại cho đúng board của bạn.</p> : null}
          {options.length > 0 && form.closed.length === 0 ? <p className="t-meta">Chưa chọn cột nào: chỉ issue đóng trên GitHub được coi là đã đóng.</p> : null}
        </fieldset>
      ) : null}
    </div>
  );
}
