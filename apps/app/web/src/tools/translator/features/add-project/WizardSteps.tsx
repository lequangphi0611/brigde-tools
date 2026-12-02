import { IconCheck } from "../../../../shared/ui/Icons.tsx";
import { STEP_LABEL, stepNumber, stepsOf, stepStatus, type WizardFlow, type WizardStep } from "./wizard-step.ts";
import styles from "./WizardSteps.module.css";

interface WizardStepsProps {
  readonly flow: WizardFlow;
  readonly current: WizardStep;
}

/** Thanh bước: không bấm nhảy bước; bước hiện tại `aria-current="step"`. Màn hẹp chỉ hiện nhãn của bước hiện tại. */
export function WizardSteps({ flow, current }: WizardStepsProps) {
  return (
    <ol className={styles.list} aria-label="Các bước thêm project">
      {stepsOf(flow).map((step) => {
        const status = stepStatus(flow, step, current);
        return (
          <li key={step} className={styles.item} data-step={step} data-status={status} aria-current={status === "current" ? "step" : undefined}>
            <span className={`${styles.num} t-meta`} aria-hidden={status === "done" ? undefined : "true"}>
              {status === "done" ? <IconCheck /> : stepNumber(flow, step)}
            </span>
            <span className={`${styles.label} t-meta`}>
              {STEP_LABEL[step]}
              {status === "done" ? <span className="sr-only"> (đã xong)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
