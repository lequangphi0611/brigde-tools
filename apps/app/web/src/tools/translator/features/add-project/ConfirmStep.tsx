import type { RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { Fact, Facts, RichText } from "../status/index.ts";
import { addErrorCopy } from "./add-project-error.ts";
import type { InspectOkDto, WizardError } from "./api.ts";
import { rulesSummary, type RulesForm } from "./rules-form.ts";
import { StepHeading } from "./StepHeading.tsx";
import { projectRef, projectTitle } from "./wizard-labels.ts";
import styles from "./ConfirmStep.module.css";

interface ConfirmStepProps {
  readonly titleRef: RefObject<HTMLHeadingElement>;
  readonly project: InspectOkDto["project"];
  readonly rules: RulesForm;
  readonly error: WizardError | null;
}

/** Bước Xác nhận: tóm tắt, lưu ý "lần quét đầu chỉ lấy mốc", lỗi khi thêm (nút ở footer của wizard). */
export function ConfirmStep({ titleRef, project, rules, error }: ConfirmStepProps) {
  const summary = rulesSummary(rules);
  const copy = error !== null ? addErrorCopy(error) : null;
  return (
    <div data-testid="wizard-step-confirm" className={styles.step}>
      <StepHeading titleRef={titleRef}>Xác nhận và thêm</StepHeading>
      <Facts testId="wizard-confirm">
        <Fact label="Project">{`${projectTitle(project)} · ${projectRef(project)}`}</Fact>
        <Fact label="Field trạng thái">{summary.field}</Fact>
        <Fact label="Cột đã đóng">{summary.closed}</Fact>
      </Facts>
      <Notice flush role="note" testId="wizard-confirm-baseline-note">
        <p>Lần quét đầu chỉ lấy mốc: issue đang có trên board sẽ không được báo hay dịch. Chỉ issue mới và comment mới từ sau lúc đó.</p>
      </Notice>
      <p className="t-meta">Sau khi thêm, app quét board ngay; danh sách ở Backlog hiện ra sau vài giây.</p>
      <p className="t-meta">
        <RichText text="Cột đã đóng chưa sửa được trong app. Muốn đổi sau này, khai báo project trong `config.json`." />
      </p>
      {error !== null && copy !== null ? (
        <Notice flush variant="error" role="alert" testId="wizard-add-error" title={copy.title} data-error-code={error.code}>
          <p>{copy.hint}</p>
          {copy.backlogSeq !== null ? <Link to="/backlog" search={{ project: copy.backlogSeq }}>Mở Backlog của project này</Link> : null}
        </Notice>
      ) : null}
    </div>
  );
}
