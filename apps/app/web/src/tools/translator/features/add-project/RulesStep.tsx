import type { RefObject } from "react";
import type { InspectOkDto } from "./api.ts";
import type { RulesForm } from "./rules-form.ts";
import { RulesPicker } from "./RulesPicker.tsx";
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
  return (
    <div data-testid="wizard-step-rules" className={styles.step}>
      <StepHeading titleRef={titleRef}>Chọn cột đã đóng</StepHeading>
      <p className="t-body">
        App coi issue là đã đóng khi issue bị đóng trên GitHub, hoặc khi nằm ở một cột bạn chọn dưới đây. Issue đã đóng không được dịch hay báo, kể cả comment mới.
      </p>
      <RulesPicker
        testIdPrefix="wizard-rules"
        radioName="wizard-rules-field"
        fields={fields}
        suggestion={suggestion}
        form={form}
        showSuggestedNote
        onSelectField={onSelectField}
        onToggle={onToggle}
      />
    </div>
  );
}
