import type { RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { Fact, Facts, RichText } from "../status/index.ts";
import type { CopyRole } from "../../shared/github-hint.ts";
import type { MemberOwnersState } from "../../shared/use-member-owners.ts";
import { inspectErrorCopy, type ErrorContext } from "./add-project-error.ts";
import type { InspectOkDto, InspectResult, SelfGrantResult } from "./api.ts";
import { selfGrantBlockState, selfGrantCopy, selfGrantErrorCopy, selfGrantName, selfGrantStatusLine } from "./self-grant.ts";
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
  /** (119 UI-1) Trạng thái "Xem board này" khi kết quả kiểm là `self_grantable`. */
  readonly selfGrant: SelfGrantProps;
}

/** (119) Tự cấp: đang gửi, lỗi của lần bấm gần nhất (null = chưa lỗi), bấm nút. */
export interface SelfGrantProps {
  readonly pending: boolean;
  readonly error: Extract<SelfGrantResult, { kind: "error" }> | null;
  readonly onSubmit: () => void;
}

/** Nút "Xem board này" (dùng ở bước Project và trong `wizard-add-error` của bước Xác nhận). */
export function SelfGrantButton({ pending, onSubmit }: Pick<SelfGrantProps, "pending" | "onSubmit">) {
  return (
    <Button variant="primary" data-testid="wizard-self-grant-submit" disabled={pending} aria-busy={pending ? "true" : undefined} onClick={onSubmit}>
      {pending ? selfGrantCopy.pending : selfGrantCopy.button}
    </Button>
  );
}

/** Dòng lỗi `wizard-self-grant-error` (UI-3): `already_tracked` kèm link Backlog. */
export function SelfGrantError({ error, step }: { readonly error: NonNullable<SelfGrantProps["error"]>; readonly step: "project" | "confirm" }) {
  const copy = selfGrantErrorCopy(error.code, step);
  return (
    <p className={`${styles.selfGrantError} t-meta`} role="alert" data-testid="wizard-self-grant-error" data-error-code={error.code}>
      {copy.text}
      {copy.backlogLink && error.seq !== undefined ? (
        <>
          {" "}
          <Link to="/backlog" search={{ project: error.seq }} data-testid="wizard-self-grant-link">{selfGrantCopy.backlogLink}</Link>
        </>
      ) : null}
    </p>
  );
}

/** Khối `wizard-self-grant` (UI-1): `Notice` mặc định, tên board, hai câu, nút; lỗi khi bấm ngay sau thân. */
function SelfGrantBlock({ name, selfGrant }: { readonly name: string | null; readonly selfGrant: SelfGrantProps }) {
  const { pending, error, onSubmit } = selfGrant;
  const errorCopy = error !== null ? selfGrantErrorCopy(error.code, "project") : null;
  const showButton = pending || errorCopy === null || errorCopy.keepButton;
  return (
    <Notice
      flush
      id="wizard-self-grant"
      testId="wizard-self-grant"
      title={selfGrantCopy.title(name)}
      data-state={selfGrantBlockState(pending, error?.code ?? null)}
      {...(showButton ? { actions: <SelfGrantButton pending={pending} onSubmit={onSubmit} /> } : {})}
    >
      <p>{selfGrantCopy.body1}</p>
      <p>{selfGrantCopy.body2}</p>
      {error !== null && !pending ? <SelfGrantError error={error} step="project" /> : null}
    </Notice>
  );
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
export function ProjectStep({ titleRef, urlText, placeholder, pending, result, role, memberOwners, errorContext, onUrlChange, onInspect, selfGrant }: ProjectStepProps) {
  const failed = result?.kind === "error" ? result.error : null;
  // (119 UI-1) `self_grantable` không phải lỗi: khối tự cấp thay chỗ `wizard-project-error`.
  const grantable = failed?.code === "self_grantable" ? failed : null;
  const error = grantable === null ? failed : null;
  const copy = error !== null ? inspectErrorCopy(error, errorContext, role) : null;
  const owners = memberOwners !== null ? memberOwnersLine(memberOwners.owners, memberOwners.state) : null;
  const describedBy =
    error !== null
      ? "wizard-project-error"
      : ["wizard-project-hint", owners !== null ? "wizard-member-owners" : null, grantable !== null ? "wizard-self-grant" : null].filter((x) => x !== null).join(" ");
  const granting = grantable !== null && selfGrant.pending;
  return (
    <div data-testid="wizard-step-project" className={styles.step}>
      <StepHeading titleRef={titleRef}>Dán URL project</StepHeading>
      <form
        className={styles.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending && !granting && urlText.trim() !== "") onInspect();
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
            aria-describedby={describedBy}
            disabled={granting}
            onChange={(e) => onUrlChange(e.target.value)}
          />
          <Button type="submit" data-testid="wizard-project-inspect" disabled={pending || granting || urlText.trim() === ""} aria-busy={pending ? "true" : undefined}>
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
          {pending ? "Đang đọc project trên GitHub…" : result?.kind === "ok" ? "Đã tìm thấy project." : grantable !== null ? selfGrantStatusLine(granting) : ""}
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
      {grantable !== null ? <SelfGrantBlock name={selfGrantName(grantable.title, urlText)} selfGrant={selfGrant} /> : null}
      {result?.kind === "ok" ? <Summary data={result.data} /> : null}
    </div>
  );
}
