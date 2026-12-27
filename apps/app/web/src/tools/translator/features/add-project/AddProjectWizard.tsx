import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { copyRoleOf, hostOfUrl } from "../../shared/github-hint.ts";
import { useMemberOwners } from "../../shared/use-member-owners.ts";
import { ConfirmStep } from "./ConfirmStep.tsx";
import { EnvStep } from "./EnvStep.tsx";
import { ProjectStep } from "./ProjectStep.tsx";
import { RulesStep } from "./RulesStep.tsx";
import { STEP_TITLE_ID } from "./StepHeading.tsx";
import { WizardSteps } from "./WizardSteps.tsx";
import { initialRules, rulesPayload, selectField, toggleOption, type RulesForm } from "./rules-form.ts";
import { useAddProject, useInspectProject, useSelfGrant } from "./use-add-project.ts";
import { useEnvCheck } from "./use-env-check.ts";
import { neighbour, resolveStep, type WizardFlow, type WizardStep } from "./wizard-step.ts";
import styles from "./AddProjectWizard.module.css";

/** Placeholder ô URL của member (118 UI-4): member không gọi `/api/status` nên không biết máy chủ GitHub của app. */
const MEMBER_PLACEHOLDER = "https://<máy chủ GitHub>/orgs/<org>/projects/<số>";

export interface WizardLocation {
  readonly step: WizardStep;
  readonly url?: string;
}

interface AddProjectWizardProps {
  readonly flow: WizardFlow;
  /** Search param `step` thô (đã qua zod; sai thì `undefined`). */
  readonly step: string | undefined;
  /** Search param `url`: điền sẵn ô URL khi tải lại trang. */
  readonly url: string | undefined;
  /** Đổi bước = đổi search param của route đang mở. */
  readonly onNavigate: (to: WizardLocation, options?: { readonly replace: boolean }) => void;
}

/**
 * Wizard thêm project (013b): 4 bước ở `/onboarding`, 3 bước ở `/projects/new`. Bước nằm trên search param; kết quả kiểm
 * project là dữ liệu mutation trong bộ nhớ nên mở thẳng `rules`/`confirm` thì về bước Project. Lựa chọn field/cột là
 * state form cục bộ.
 */
export function AddProjectWizard({ flow, step: rawStep, url, onNavigate }: AddProjectWizardProps) {
  const inspect = useInspectProject();
  const add = useAddProject();
  const selfGrant = useSelfGrant();
  const [urlText, setUrlText] = useState(url ?? "");
  const [rules, setRules] = useState<RulesForm | null>(null);
  const inspected = inspect.result?.kind === "ok" ? inspect.result.data : null;
  const step = resolveStep(flow, rawStep, inspected !== null);
  const env = useEnvCheck(step === "env");
  // 118: biến thể member (chưa biết phiên → member, như 117); danh sách owner chỉ đọc ở luồng `add` của member.
  const role = copyRoleOf(useIsAdmin());
  const memberOwners = useMemberOwners(flow === "add" && role === "member");
  const form = rules ?? (inspected !== null ? initialRules(inspected.fields, inspected.suggestion) : null);

  // Đổi bước (không phải lần mở trang): focus h2 của bước mới.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    titleRef.current?.focus();
    titleRef.current?.scrollIntoView({ block: "nearest" });
  }, [step]);

  const trimmed = urlText.trim();
  const go = (to: WizardStep | null): void => {
    add.reset(); // lỗi thêm project của lần trước không còn đúng sau khi rời bước (quay lại sửa)
    selfGrant.reset();
    if (to !== null) onNavigate({ step: to, ...(trimmed !== "" ? { url: trimmed } : {}) });
  };
  const host = env.env?.ghHost ?? hostOfUrl(urlText);
  const login = env.env?.github?.status === "ok" ? env.env.github.login : null;

  const runInspect = (): void => {
    add.reset();
    selfGrant.reset();
    setRules(null);
    onNavigate({ step: "project", url: trimmed }, { replace: true });
    inspect.run(trimmed, (data) => setRules(initialRules(data.fields, data.suggestion)));
  };
  const changeUrl = (text: string): void => {
    setUrlText(text);
    setRules(null);
    inspect.reset();
    selfGrant.reset();
  };

  // (119 UI-1, UI-2) "Xem board này" với URL đã kiểm. Bước Xác nhận: `not_tracked` (board vừa bị gỡ) xoá lỗi thêm để thêm như board mới.
  const selfGrantProps = {
    pending: selfGrant.pending,
    error: selfGrant.error,
    onSubmit: () => selfGrant.run(trimmed, (code) => (step === "confirm" && code === "not_tracked" ? add.reset() : undefined)),
  };
  const addBlocked = add.error?.code === "self_grantable"; // thêm lại chắc chắn cùng lỗi; tránh hai nút chính cùng lúc

  const back = neighbour(flow, step, "back");
  const next = neighbour(flow, step, "next");

  return (
    <section className={styles.wizard} data-testid="wizard" data-step={step} data-flow={flow} aria-labelledby={STEP_TITLE_ID}>
      <WizardSteps flow={flow} current={step} />
      {step === "env" ? <EnvStep titleRef={titleRef} check={env} /> : null}
      {step === "project" ? (
        <ProjectStep
          titleRef={titleRef}
          urlText={urlText}
          placeholder={role === "member" ? MEMBER_PLACEHOLDER : `https://${host}/orgs/<org>/projects/<số>`}
          pending={inspect.pending}
          result={inspect.result}
          role={role}
          memberOwners={flow === "add" && role === "member" ? memberOwners : null}
          errorContext={{ host, login, owners: memberOwners.owners }}
          onUrlChange={changeUrl}
          onInspect={runInspect}
          selfGrant={selfGrantProps}
        />
      ) : null}
      {step === "rules" && inspected !== null && form !== null ? (
        <RulesStep
          titleRef={titleRef}
          fields={inspected.fields}
          suggestion={inspected.suggestion}
          form={form}
          onSelectField={(name) => setRules(selectField(inspected.fields, inspected.suggestion, name))}
          onToggle={(option, checked) => setRules(toggleOption(form, inspected.fields, option, checked))}
        />
      ) : null}
      {step === "confirm" && inspected !== null && form !== null ? <ConfirmStep titleRef={titleRef} project={inspected.project} rules={form} error={add.error} role={role} selfGrant={selfGrantProps} /> : null}
      <div className={styles.footer}>
        <div className={styles.side}>
          {back !== null ? (
            <Button data-testid="wizard-back" disabled={add.pending || selfGrant.pending} onClick={() => go(back)}>Quay lại</Button>
          ) : flow === "add" ? (
            <Link to="/backlog" search={{}} className={`${styles.cancel} t-ui`} data-testid="wizard-cancel">Huỷ</Link>
          ) : null}
        </div>
        <div className={styles.side}>
          {step === "env" ? (
            <Button variant="primary" data-testid="wizard-next" disabled={!env.gate.canContinue} aria-busy={env.gate.busy ? "true" : undefined} onClick={() => go(next)}>Tiếp tục</Button>
          ) : null}
          {step === "project" && inspected !== null ? (
            <Button variant="primary" data-testid="wizard-next" onClick={() => go(next)}>Tiếp tục</Button>
          ) : null}
          {step === "rules" ? (
            <Button variant="primary" data-testid="wizard-next" onClick={() => go(next)}>Tiếp tục</Button>
          ) : null}
          {step === "confirm" && form !== null ? (
            <Button
              variant="primary"
              data-testid="wizard-add"
              disabled={add.pending || addBlocked || selfGrant.pending}
              aria-busy={add.pending ? "true" : undefined}
              onClick={() => {
                selfGrant.reset();
                add.run({ url: trimmed, ...rulesPayload(form) });
              }}
            >
              {add.pending ? "Đang thêm…" : "Thêm project"}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
