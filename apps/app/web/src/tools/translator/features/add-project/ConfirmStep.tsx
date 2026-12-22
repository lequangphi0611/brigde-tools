import type { RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { Fact, Facts, RichText } from "../status/index.ts";
import type { CopyRole } from "../../shared/github-hint.ts";
import { addErrorCopy } from "./add-project-error.ts";
import type { InspectOkDto, WizardError } from "./api.ts";
import { rulesSummary, type RulesForm } from "./rules-form.ts";
import { SelfGrantButton, SelfGrantError, type SelfGrantProps } from "./ProjectStep.tsx";
import { selfGrantErrorCopy } from "./self-grant.ts";
import { StepHeading } from "./StepHeading.tsx";
import { projectRef, projectTitle } from "./wizard-labels.ts";
import styles from "./ConfirmStep.module.css";

interface ConfirmStepProps {
  readonly titleRef: RefObject<HTMLHeadingElement>;
  readonly project: InspectOkDto["project"];
  readonly rules: RulesForm;
  readonly error: WizardError | null;
  /** (118 UI-4, UI-6) Member: câu "chỉ bạn và admin xem được", câu meta "nhờ admin" thay `config.json`, câu lỗi không rõ "báo admin". */
  readonly role: CopyRole;
  /** (119 UI-2) Tự cấp khi đua (`wizard-add-error` mã `self_grantable`). */
  readonly selfGrant: SelfGrantProps;
}

/** Bước Xác nhận: tóm tắt, lưu ý "lần quét đầu chỉ lấy mốc", lỗi khi thêm (nút ở footer của wizard). */
export function ConfirmStep({ titleRef, project, rules, error, role, selfGrant }: ConfirmStepProps) {
  const summary = rulesSummary(rules);
  const copy = error !== null ? addErrorCopy(error, role) : null;
  // (119 UI-2) Nút tự cấp trong hộp lỗi đua; lỗi kết thúc (mọi mã trừ `unknown`) bỏ nút.
  const grantError = selfGrant.pending ? null : selfGrant.error;
  const showGrantButton = error?.code === "self_grantable" && (grantError === null || selfGrantErrorCopy(grantError.code, "confirm").keepButton);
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
      {role === "member" ? (
        <p className="t-body" data-testid="wizard-confirm-visibility-note">Board mới chỉ bạn và admin xem được; admin cấp cho người khác nếu cần.</p>
      ) : null}
      <p className="t-meta">Sau khi thêm, app quét board ngay; danh sách ở Backlog hiện ra sau vài giây.</p>
      <p className="t-meta">
        {role === "member" ? (
          "Muốn đổi cột đã đóng sau này: bấm Quy tắc đóng ở đầu Backlog khi chỉ bạn và admin xem board; board đã cấp cho người khác thì nhờ admin."
        ) : (
          <RichText text="Muốn đổi cột đã đóng sau này: bấm Quy tắc đóng ở hàng của board trong trang Project của khu Quản trị. Board khai báo trong `config.json` thì sửa ở đó." />
        )}
      </p>
      {error !== null && copy !== null ? (
        <Notice
          flush
          variant="error"
          role="alert"
          testId="wizard-add-error"
          title={copy.title}
          data-error-code={error.code}
          {...(showGrantButton ? { actions: <SelfGrantButton pending={selfGrant.pending} onSubmit={selfGrant.onSubmit} /> } : {})}
        >
          <p>{copy.hint}</p>
          {copy.backlogSeq !== null ? <Link to="/backlog" search={{ project: copy.backlogSeq }}>Mở Backlog của project này</Link> : null}
        </Notice>
      ) : null}
      {grantError !== null ? <SelfGrantError error={grantError} step="confirm" /> : null}
    </div>
  );
}
