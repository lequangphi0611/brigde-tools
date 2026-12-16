import type { RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { Fact, Facts, RichText } from "../status/index.ts";
import type { CopyRole } from "../../shared/github-hint.ts";
import type { MemberOwnersState } from "../../shared/use-member-owners.ts";
import { inspectErrorCopy, type ErrorContext } from "./add-project-error.ts";
import type { InspectOkDto, InspectResult } from "./api.ts";
import { StepHeading } from "./StepHeading.tsx";
import { EMPTY_REPOS, inaccessibleLine, memberOwnersLine, moreReposLine, ownerTypeLabel, projectRef, projectTitle, repoLines, reposLabel } from "./wizard-labels.ts";
import styles from "./ProjectStep.module.css";

interface ProjectStepProps {
  readonly titleRef: RefObject<HTMLHeadingElement>;
  readonly urlText: string;
  readonly placeholder: string;
  readonly pending: boolean;
  readonly result: InspectResult | null;
  /** Biến thể copy lỗi (118). */
  readonly role: CopyRole;
  /** (118) Danh sách owner cho member ở luồng `add` (dòng `wizard-member-owners`); null = không hiện (admin, `/onboarding`). */
  readonly memberOwners: MemberOwnersState | null;
  readonly errorContext: ErrorContext;
  readonly onUrlChange: (text: string) => void;
  readonly onInspect: () => void;
}

function Summary({ data }: { readonly data: InspectOkDto }) {
  const repos = repoLines(data.sample.repos);
  return (
    <div className={styles.summary} data-testid="wizard-project-summary">
      <p className="t-body-strong">{projectTitle(data.project)}</p>
      <Facts>
        <Fact label="Project">{projectRef(data.project)}</Fact>
        <Fact label="Loại">{ownerTypeLabel(data.project.ownerType)}</Fact>
        <Fact label="Item trên board">{data.itemCount} item</Fact>
        <Fact label={reposLabel(data.itemCount, data.sample.items)}>
          {repos.lines.length === 0 ? (
            EMPTY_REPOS
          ) : (
            <ul className={styles.repos}>
              {repos.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
              {repos.more > 0 ? <li>{moreReposLine(repos.more)}</li> : null}
            </ul>
          )}
        </Fact>
      </Facts>
      {data.sample.inaccessible > 0 ? <p className="t-meta">{inaccessibleLine(data.sample.inaccessible)}</p> : null}
    </div>
  );
}

/** Bước Project: dán URL, "Kiểm tra", tóm tắt hoặc hộp lỗi theo mã. Giữ nguyên nội dung ô khi lỗi. */
export function ProjectStep({ titleRef, urlText, placeholder, pending, result, role, memberOwners, errorContext, onUrlChange, onInspect }: ProjectStepProps) {
  const error = result?.kind === "error" ? result.error : null;
  const copy = error !== null ? inspectErrorCopy(error, errorContext, role) : null;
  const owners = memberOwners !== null ? memberOwnersLine(memberOwners.owners, memberOwners.state) : null;
  return (
    <div data-testid="wizard-step-project" className={styles.step}>
      <StepHeading titleRef={titleRef}>Dán URL project</StepHeading>
      <form
        className={styles.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending && urlText.trim() !== "") onInspect();
        }}
      >
        <label htmlFor="wizard-project-url" className="t-label">URL project</label>
        <div className={styles.urlRow}>
          <input
            id="wizard-project-url"
            className={styles.input}
            type="url"
            data-testid="wizard-project-url"
            value={urlText}
            placeholder={placeholder}
            aria-invalid={error !== null ? "true" : undefined}
            aria-describedby={error !== null ? "wizard-project-error" : owners !== null ? "wizard-project-hint wizard-member-owners" : "wizard-project-hint"}
            onChange={(e) => onUrlChange(e.target.value)}
          />
          <Button type="submit" data-testid="wizard-project-inspect" disabled={pending || urlText.trim() === ""} aria-busy={pending ? "true" : undefined}>
            {pending ? "Đang kiểm…" : "Kiểm tra"}
          </Button>
        </div>
        <p id="wizard-project-hint" className="t-meta">
          <RichText text="Mở board trên GitHub rồi chép URL trên thanh địa chỉ; URL có `/views/…` vẫn dùng được. Project cấp repo (`…/<owner>/<repo>/projects/<số>`) chưa hỗ trợ." />
        </p>
        {owners !== null ? (
          <p id="wizard-member-owners" className={`${styles.owners} t-meta`} data-testid="wizard-member-owners" data-state={owners.state}>
            {owners.text}
          </p>
        ) : null}
        <span role="status" className={`${styles.status} t-meta`}>
          {pending ? "Đang đọc project trên GitHub…" : result?.kind === "ok" ? "Đã tìm thấy project." : ""}
        </span>
      </form>
      {error !== null && copy !== null ? (
        <Notice
          flush
          variant="error"
          role="alert"
          id="wizard-project-error"
          testId="wizard-project-error"
          title={copy.title}
          data-error-code={error.code}
          {...(error.reason !== undefined ? { "data-reason": error.reason } : {})}
        >
          <p><RichText text={copy.hint} /></p>
          {copy.backlogSeq !== null ? (
            <Link to="/backlog" search={{ project: copy.backlogSeq }} data-testid="wizard-project-error-link">Mở Backlog của project này</Link>
          ) : null}
        </Notice>
      ) : null}
      {result?.kind === "ok" ? <Summary data={result.data} /> : null}
    </div>
  );
}
