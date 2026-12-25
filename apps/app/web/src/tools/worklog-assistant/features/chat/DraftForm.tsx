import { useId, useRef, type RefObject } from "react";
import { patternsForTicket, useActiveRuleRows } from "../rules/index.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconCheck, IconPlus, IconRetry, IconWarn, IconX } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import {
  descriptionWithRef,
  hasFieldError,
  issueCount,
  issueText,
  MAX_ENTRIES_PER_DAY,
  refMissingFromDescription,
  showDurationError,
  showIssues,
  showOutside,
  type BoardIssue,
  type BoardRow,
  type BoardState,
  type RowField,
} from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import styles from "./DraftBoard.module.css";
import { lineCheckView, type LineChecks, type LineCheckView } from "./line-check.ts";
import type { BoardLogView } from "./log-batch-logic.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";

interface DraftFormProps {
  readonly state: BoardState;
  readonly dirty: boolean;
  /** 192: lý do của lần kiểm gần nhất ở hộp log. */
  readonly checks: LineChecks;
  readonly saving: boolean;
  readonly reloading: boolean;
  readonly onEdit: (key: string, field: RowField, value: string) => void;
  readonly onBlurDuration: (key: string) => void;
  readonly onAdd: () => void;
  readonly onRemove: (key: string) => void;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
  readonly onUndoDiscard: () => void;
  readonly onReload: () => void;
  /** 096 UI-1: nút "Log ngày này lên Jira" ở hàng tiêu đề khối Nháp. */
  readonly log: BoardLogView;
  /** Ô bọc nút log: trang trả focus về nút khi đóng hộp (`Button` không nhận ref). */
  readonly logButtonRef: RefObject<HTMLSpanElement>;
  readonly onLog: () => void;
}

/**
 * Khối Nháp của bảng ngày (095 UI-1; 192): mỗi dòng một nhóm lưới "số | Ticket log, Tham chiếu, Giờ, nút xoá", Description ngay dưới (nhãn "AI"
 * ở cột số; dấu "Ngoài bộ rule", "Thiếu giờ"), lỗi dưới đúng ô (`aria-invalid` + `aria-describedby`), "Thêm dòng", thanh lưu kiểu 093 (badge chưa lưu, vùng
 * `status`, vùng `alert`, xung đột 409 + "Tải bản mới nhất", "Huỷ thay đổi", "Lưu nháp").
 */
export function DraftForm({ state, dirty, checks, saving, reloading, onEdit, onBlurDuration, onAdd, onRemove, onSave, onDiscard, onUndoDiscard, onReload, log, logButtonRef, onLog }: DraftFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const toFirstError = () => {
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
  };
  const headingId = useId();
  const logHintId = useId();
  const d = copy.board.draft;
  const formIssues = state.issues.filter((i) => i.field === "form");
  const count = issueCount(state);
  const full = state.rows.length >= MAX_ENTRIES_PER_DAY;
  const ruleRows = useActiveRuleRows();
  // 191 B2: mỗi lúc đúng một nút xanh. Còn thay đổi → Lưu; đã lưu và log được → Log; chưa có dòng nào → Thêm dòng.
  const primary = dirty ? "save" : log.enabled ? "log" : state.rows.length === 0 ? "add" : "save";
  const variantOf = (button: typeof primary) => (button === primary ? "primary" : "secondary");
  return (
    <form
      ref={formRef}
      className={styles.block}
      aria-labelledby={headingId}
      data-testid="worklog-board-draft"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <div className={styles.blockHead}>
        <h3 className={`${styles.blockTitle} ${styles.draftHeading} t-body-strong`} id={headingId} tabIndex={-1}>
          {d.heading}
        </h3>
        <span className={`${styles.muted} t-meta`} data-testid="worklog-board-draft-count">
          {d.count(state.rows.length)}
        </span>
      </div>
      {state.rows.length === 0 ? (
        <p className={`${styles.muted} t-body`} data-testid="worklog-board-draft-empty">
          {d.empty}
        </p>
      ) : (
        <>
          {state.rows.map((row, i) => (
            <EntryRow
              key={row.key}
              row={row}
              index={i + 1}
              issues={state.issues.filter((x) => x.rowKey === row.key)}
              durationError={showDurationError(state, row)}
              onEdit={onEdit}
              onBlurDuration={onBlurDuration}
              onRemove={onRemove}
              refPattern={patternsForTicket(row.ticket, ruleRows)?.patterns[0] ?? null}
              check={lineCheckView(checks, row)}
              ruleRows={ruleRows}
            />
          ))}
        </>
      )}
      <div className={styles.addLine}>
        <Button variant={variantOf("add")} data-testid="worklog-board-add" disabled={full} onClick={onAdd}>
          <IconPlus />
          {d.add}
        </Button>
        {full ? (
          <span className={`${styles.muted} t-meta`} data-testid="worklog-board-full">
            {d.full(MAX_ENTRIES_PER_DAY)}
          </span>
        ) : null}
      </div>

      <div role="alert" className={styles.live}>
          {state.conflict !== null ? (
            <Notice
              variant="warning"
              flush
              testId="worklog-board-conflict"
              title={copy.board.conflict.title}
              {...(state.conflict.version !== null ? { "data-current-version": String(state.conflict.version) } : {})}
              actions={
                <Button variant="secondary" data-testid="worklog-board-reload" disabled={reloading} {...(reloading ? { "aria-busy": true } : {})} onClick={onReload}>
                  <IconRetry />
                  {copy.board.conflict.reload}
                </Button>
              }
            >
              <p>{copy.board.conflict.body(state.conflict.version ?? 0)}</p>
            </Notice>
          ) : null}
      </div>
      <div className={styles.saveBar}>
          {dirty ? (
            <span className={`${styles.dirtyBadge} t-meta`} data-testid="worklog-board-dirty">
              {copy.board.dirty}
            </span>
          ) : null}
          <div role="status" className={styles.live}>
            {state.discarded !== null ? (
              <p className={`${styles.note} ${styles.muted} t-meta`}>
                <span>{copy.board.discarded}</span>
                <Button variant="ghost" data-testid="worklog-board-undo-discard" onClick={onUndoDiscard}>
                  {copy.board.undoDiscard}
                </Button>
              </p>
            ) : null}
            {state.saved !== null && !dirty ? (
              <p className={`${styles.note} ${state.saved.changed ? styles.ok : styles.muted} t-meta`} data-testid="worklog-board-saved" data-changed={String(state.saved.changed)}>
                <IconCheck />
                <span>{state.saved.changed ? copy.board.saved : copy.board.unchanged}</span>
              </p>
            ) : null}
          </div>
          <div role="alert" className={styles.live}>
            {showIssues(state) ? (
              <p className={`${styles.note} ${styles.failed} t-meta`} data-testid="worklog-board-issues" data-count={String(count)}>
                <IconWarn />
                <span>{copy.board.issues(count)}</span>
              </p>
            ) : null}
            {showIssues(state) && hasFieldError(state) ? (
              <Button variant="ghost" data-testid="worklog-board-first-error" onClick={toFirstError}>
                {copy.board.firstError}
              </Button>
            ) : null}
            {formIssues.map((issue) => (
              <p key={issue.path + issue.code} className={`${styles.note} ${styles.failed} t-meta`} data-testid="worklog-board-form-error" data-code={issue.code}>
                <IconWarn />
                <span>{issueText(issue)}</span>
              </p>
            ))}
            {state.saveError !== null ? (
              <p
                className={`${styles.note} ${styles.failed} t-meta`}
                data-testid="worklog-board-save-error"
                {...(state.saveError === "batch_in_progress" ? { "data-error": "batch_in_progress" } : {})}
              >
                <IconWarn />
                <span>{state.saveError === "batch_in_progress" ? copy.board.batchInProgress : copy.board.saveError}</span>
              </p>
            ) : null}
          </div>
          <div className={styles.buttons}>
            <Button variant="secondary" data-testid="worklog-board-discard" disabled={(!dirty && !state.attempted && state.issues.length === 0) || saving} onClick={onDiscard}>
              {copy.board.discard}
            </Button>
            <Button variant={variantOf("save")} type="submit" data-testid="worklog-board-save" disabled={saving || state.conflict !== null} {...(saving ? { "aria-busy": true } : {})}>
              {saving ? copy.board.saving : copy.board.save}
            </Button>
            <span ref={logButtonRef}>
              <Button
                variant={variantOf("log")}
                data-testid="worklog-board-log"
                disabled={!log.enabled}
                {...(log.hint !== null ? { "aria-describedby": logHintId } : {})}
                onClick={() => {
                  if (log.enabled) onLog();
                }}
              >
                {copy.board.log}
              </Button>
            </span>
          </div>
          {log.hint !== null ? (
            <p id={logHintId} className={`${styles.muted} ${styles.logHint} t-meta`} data-testid="worklog-board-log-hint" data-reason={log.hint}>
              {copy.board.logHint[log.hint]}
            </p>
          ) : null}
      </div>
    </form>
  );
}

interface EntryRowProps {
  readonly row: BoardRow;
  readonly index: number;
  readonly issues: readonly BoardIssue[];
  readonly durationError: boolean;
  readonly onEdit: (key: string, field: RowField, value: string) => void;
  readonly onBlurDuration: (key: string) => void;
  readonly onRemove: (key: string) => void;
  /** 191 B4: mẫu tham chiếu đầu của dự án khớp ticket; `null` khi không chắc dự án. */
  readonly refPattern: string | null;
  /** 192: lần kiểm gần nhất nói gì về dòng này; `null` = không có, hoặc dòng đã sửa sau đó. */
  readonly check: LineCheckView | null;
  readonly ruleRows: ReturnType<typeof useActiveRuleRows>;
}

function EntryRow({ row, index, issues, durationError, onEdit, onBlurDuration, onRemove, refPattern, check, ruleRows }: EntryRowProps) {
  const base = useId();
  const d = copy.board.draft;
  const titleId = `${base}-title`;
  const missingId = `${base}-missing`;
  const errorId = (field: RowField | "row") => `${base}-err-${field}`;
  const issueOf = (field: RowField): BoardIssue | undefined => issues.find((i) => i.field === field);
  const rowIssue = issues.find((i) => i.field === "row");
  const missing = row.duration.trim() === "";

  /** Câu lỗi của ô: lỗi client của ô Giờ thắng lỗi server cùng ô. */
  const errorOf = (field: RowField): { readonly text: string; readonly path: string; readonly code: string } | null => {
    if (field === "duration" && durationError) return { text: copy.board.fieldError.durationInput, path: "duration", code: "invalid_format" };
    const issue = issueOf(field);
    return issue === undefined ? null : { text: issueText(issue), path: issue.path, code: issue.code };
  };
  const refNoteId = `${base}-ref-note`;
  const refNote = refMissingFromDescription(row.ref, row.description, row.ticket);
  const checkId = `${base}-check`;
  const fieldProps = (field: RowField, extra: readonly string[] = []) => {
    const err = errorOf(field);
    const describedBy = [err !== null ? errorId(field) : null, check?.fields.has(field) ? checkId : null, ...extra].filter((x) => x !== null).join(" ");
    return {
      ...(err !== null ? { "aria-invalid": true as const } : {}),
      ...(describedBy !== "" ? { "aria-describedby": describedBy } : {}),
    };
  };
  const errorLine = (field: RowField | "row", err: { readonly text: string; readonly path: string; readonly code: string } | null) =>
    err === null ? null : (
      <p id={errorId(field)} className={`${styles.fieldError} t-meta`} data-testid="worklog-board-entry-error" data-path={err.path} data-code={err.code}>
        <IconWarn />
        <span>{err.text}</span>
      </p>
    );

  return (
    <div
      className={styles.entry}
      role="group"
      aria-labelledby={titleId}
      data-testid="worklog-board-entry"
      data-entry-id={row.id === null ? "new" : String(row.id)}
      data-from-ai={String(row.fromAi)}
      {...(row.ticketSource !== null ? { "data-ticket-source": row.ticketSource } : {})}
    >
      {/* 192: tên nhóm a11y vẫn đủ "Dòng N, Từ AI"; mắt đọc số dòng và nhãn "AI". */}
      <span className="sr-only" id={titleId}>
        {row.fromAi ? `${d.row(index)}, ${d.fromAi}` : d.row(index)}
      </span>
      {index === 1 ? (
        <div className={`${styles.entryGrid} ${styles.columns} t-meta`} aria-hidden="true">
          <span>{d.columns.ticket}</span>
          <span>{d.columns.ref}</span>
          <span>{d.columns.duration}</span>
        </div>
      ) : null}
      <span className={`${styles.entryNo} t-meta`} aria-hidden="true">
        {index}
      </span>
      <div className={styles.entryGrid}>
        <div className={styles.cell} data-label={d.columns.ticket}>
          <input
            className={`${styles.input} ${styles.mono}`}
            type="text"
            aria-label={d.ticketLabel(index)}
            placeholder={d.ticketPlaceholder}
            data-testid="worklog-board-entry-ticket"
            value={row.ticket}
            autoComplete="off"
            spellCheck={false}
            {...fieldProps("ticket")}
            onChange={(e) => onEdit(row.key, "ticket", e.target.value)}
          />
          {showOutside(row) ? (
            <StatusBadge tone="warning" data-testid="worklog-board-entry-outside">
              {d.outside}
            </StatusBadge>
          ) : null}
        </div>
        <div className={styles.cell} data-label={d.columns.ref}>
          <input
            className={`${styles.input} ${styles.mono}`}
            type="text"
            aria-label={d.refLabel(index)}
            placeholder={d.refPlaceholder(refPattern)}
            data-testid="worklog-board-entry-ref"
            value={row.ref}
            autoComplete="off"
            spellCheck={false}
            {...fieldProps("ref")}
            onChange={(e) => onEdit(row.key, "ref", e.target.value)}
          />
        </div>
        <div className={styles.cell} data-label={d.columns.duration}>
          <input
            className={styles.input}
            type="text"
            inputMode="decimal"
            aria-label={d.durationLabel(index)}
            placeholder={d.durationPlaceholder}
            data-testid="worklog-board-entry-duration"
            value={row.duration}
            autoComplete="off"
            {...fieldProps("duration", missing ? [missingId] : [])}
            onChange={(e) => onEdit(row.key, "duration", e.target.value)}
            onBlur={() => onBlurDuration(row.key)}
          />
          {missing ? (
            <span id={missingId} className={`${styles.missing} t-meta`} data-testid="worklog-board-entry-missing-duration">
              <IconWarn />
              {d.missing}
            </span>
          ) : null}
        </div>
        <span className={styles.remove}>
          <IconButton label={d.deleteLabel(index)} data-testid="worklog-board-entry-delete" onClick={() => onRemove(row.key)}>
            <IconX />
          </IconButton>
        </span>
        {errorLine("ticket", errorOf("ticket"))}
        {errorLine("ref", errorOf("ref"))}
        {errorLine("duration", errorOf("duration"))}
      </div>
      {row.fromAi ? (
        <span className={`${styles.fromAi} t-label`} aria-hidden="true" title={d.fromAi}>
          {d.fromAiShort}
        </span>
      ) : null}
      <textarea
        className={styles.textarea}
        rows={1}
        aria-label={d.descriptionLabel(index)}
        placeholder={d.descriptionPlaceholder}
        data-testid="worklog-board-entry-description"
        value={row.description}
        {...fieldProps("description", refNote ? [refNoteId] : [])}
        onChange={(e) => onEdit(row.key, "description", e.target.value)}
      />
      {errorLine("description", errorOf("description"))}
      {refNote ? (
        <p id={refNoteId} className={`${styles.refNote} t-meta`} data-testid="worklog-board-entry-ref-note">
          <IconWarn />
          <span>{copy.board.refNotInDescription}</span>
          <span className={styles.copyRef}>
            <Button variant="ghost" data-testid="worklog-board-entry-copy-ref" onClick={() => onEdit(row.key, "description", descriptionWithRef(row.ref, row.description))}>
              {copy.board.copyRef}
            </Button>
          </span>
        </p>
      ) : null}
      {check !== null ? <CheckNote id={checkId} check={check} ticket={row.ticket.trim().toUpperCase()} ruleRows={ruleRows} /> : null}
      {rowIssue !== undefined ? errorLine("row", { text: issueText(rowIssue), path: rowIssue.path, code: rowIssue.code }) : null}
    </div>
  );
}

/** Lý do của lần kiểm vừa rồi, đúng câu của hộp log. */
function CheckNote({ id, check, ticket, ruleRows }: { readonly id: string; readonly check: LineCheckView; readonly ticket: string; readonly ruleRows: ReturnType<typeof useActiveRuleRows> }) {
  const t = copy.logBatch;
  const has = (code: string): boolean => check.blocks.some((b) => b.code === code);
  const found = has("reference_missing") ? patternsForTicket(ticket, ruleRows) : null;
  return (
    <div id={id} className={`${styles.check} t-meta`} data-testid="worklog-board-entry-check">
      {check.blocks.length > 0 ? (
        <p className={styles.checkLead}>
          <span className={styles.failed}>{copy.board.checkBlocked}</span>
          {check.blocks.map((b) => (
            <StatusBadge key={b.code} tone="failed" data-code={b.code}>
              {b.label}
            </StatusBadge>
          ))}
        </p>
      ) : null}
      {check.failure !== null ? (
        <>
          <p className={styles.checkLead}>
            <span className={styles.failed}>{copy.board.checkFailed}</span>
            <StatusBadge tone={check.failure.status === "failed" ? "failed" : "warning"}>{t.status[check.failure.status]}</StatusBadge>
          </p>
          {check.failure.lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </>
      ) : null}
      {has("ticket_not_found") ? <p className={styles.muted}>{t.ticketNotFoundHelp}</p> : null}
      {has("reference_missing") ? <p className={styles.muted}>{found === null ? t.referenceHelp : t.referenceHelpFor(found.project, found.patterns)}</p> : null}
    </div>
  );
}
