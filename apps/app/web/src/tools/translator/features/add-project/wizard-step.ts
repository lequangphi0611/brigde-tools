export type WizardStep = "env" | "project" | "rules" | "confirm";
/** `onboarding`: 4 bước (chưa có project). `add`: 3 bước, không có bước Môi trường (đã có project, môi trường chạy được). */
export type WizardFlow = "onboarding" | "add";

export const WIZARD_STEP_VALUES = ["env", "project", "rules", "confirm"] as const satisfies readonly WizardStep[];

export const STEP_LABEL: Readonly<Record<WizardStep, string>> = {
  env: "Môi trường",
  project: "Project",
  rules: "Cột đã đóng",
  confirm: "Xác nhận",
};

export const stepsOf = (flow: WizardFlow): readonly WizardStep[] => (flow === "onboarding" ? ["env", "project", "rules", "confirm"] : ["project", "rules", "confirm"]);

/**
 * Bước đang hiện từ search param `step` (thuần). Giá trị sai hoặc không thuộc luồng → bước đầu; `rules`/`confirm` mà chưa
 * có kết quả kiểm project (tải lại trang, mở link trực tiếp) → `project`.
 */
export function resolveStep(flow: WizardFlow, raw: string | undefined, hasInspected: boolean): WizardStep {
  const steps = stepsOf(flow);
  const first = steps[0] as WizardStep;
  const step = steps.find((s) => s === raw);
  if (step === undefined) return first;
  if ((step === "rules" || step === "confirm") && !hasInspected) return "project";
  return step;
}

/** Bước kế / trước trong luồng; không còn thì `null`. */
export function neighbour(flow: WizardFlow, step: WizardStep, direction: "next" | "back"): WizardStep | null {
  const steps = stepsOf(flow);
  const i = steps.indexOf(step);
  return steps[direction === "next" ? i + 1 : i - 1] ?? null;
}

/** Số thứ tự bắt đầu từ 1 trong luồng (`/projects/new` đánh số từ 1 ở bước Project). */
export const stepNumber = (flow: WizardFlow, step: WizardStep): number => stepsOf(flow).indexOf(step) + 1;

export type StepStatus = "done" | "current" | "upcoming";
export function stepStatus(flow: WizardFlow, step: WizardStep, current: WizardStep): StepStatus {
  const a = stepNumber(flow, step);
  const b = stepNumber(flow, current);
  return a < b ? "done" : a === b ? "current" : "upcoming";
}
