import { Fragment, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconCalendar, IconPencil, IconTrash, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { StayView } from "../auto-log/index.ts";
import { issueText, showDurationError, showOutside, type BoardIssue, type BoardRow, type RowField } from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import styles from "./DraftEntry.module.css";
import type { DraftSession } from "./draft-session.ts";
import type { LineCheckView } from "./line-check.ts";
import { animateHeight, reducedMotion } from "./row-motion.ts";
import { TicketTitle } from "./TicketTitle.tsx";
import { UncertainNote } from "./UncertainNote.tsx";
import type { TitleState } from "./ticket-titles.ts";

export interface DraftEntryProps {
  readonly row: BoardRow;
  readonly index: number;
  readonly open: boolean;
  readonly issues: readonly BoardIssue[];
  /** Mã đã lưu khi ô đang là mã khác. */
  readonly changingFrom: string | null;
  readonly title: TitleState | null;
  readonly unchecked: number;
  readonly count: string | null;
  /** Lần lưu vừa rồi không được và dòng này còn chữ chưa lưu. */
  readonly unsaved: boolean;
  /** 192: lần kiểm gần nhất nói gì về dòng này; `null` = không có, hoặc dòng đã sửa sau đó. */
  readonly check: LineCheckView | null;
  readonly moveLocked: boolean;
  readonly moving: boolean;
  readonly session: DraftSession;
  readonly onPen: (key: string, row: HTMLElement) => void;
  readonly onMove: (key: string) => void;
  readonly onRetryTitles: () => void;
  /** 205: nhãn lý do dòng này không được tự log. */
  readonly stay: StayView | null;
  /** 205: nút "Giữ lại" / "Bỏ giữ" của dạng sửa; `null` = không hiện. */
  readonly onHold: ((key: string, held: boolean) => void) | null;
  readonly holding: boolean;
  /** 206: "Chưa có, giữ để log" của dòng chưa rõ. */
  readonly onNotLogged: (key: string) => void;
  readonly confirming: boolean;
  readonly confirmError: string | null;
}

interface FieldError {
  readonly text: string;
  readonly path: string;
  readonly code: string;
}

/**
 * Một dòng nháp (201 D-7): dạng đọc (mã, tiêu đề, giờ, mô tả, nút bút và xoá) và dạng sửa tại chỗ. Cùng một phần tử cho cả hai dạng để
 * chiều cao chuyển được và `group` không bị dựng lại.
 */
export function DraftEntry(props: DraftEntryProps) {
  const { row, index, open, issues, changingFrom, title, count, unsaved, check, session } = props;
  const base = useId();
  const d = copy.board.draft;
  const r = copy.board.row;
  const ids = { name: `${base}-name`, missing: `${base}-missing`, title: `${base}-title`, count: `${base}-count`, check: `${base}-check` };
  const errorId = (field: RowField | "row") => `${base}-err-${field}`;
  const ref = useEntryMotion(open);
  const ticket = row.ticket.trim();
  const missingDuration = row.duration.trim() === "";

  /** Câu lỗi của ô: lỗi client của ô Giờ thắng lỗi server cùng ô. */
  const errorOf = (field: RowField | "row"): FieldError | null => {
    if (field === "duration" && showDurationError(row)) return { text: copy.board.fieldError.durationInput, path: "duration", code: "invalid_format" };
    const issue = issues.find((i) => i.field === field);
    return issue === undefined ? null : { text: issueText(issue), path: issue.path, code: issue.code };
  };
  const fieldProps = (field: RowField, extra: ReadonlyArray<string | false> = []) => {
    const invalid = errorOf(field) !== null;
    const describedBy = [invalid && errorId(field), check?.fields.has(field) === true && ids.check, ...extra].filter(Boolean).join(" ");
    return { ...(invalid ? { "aria-invalid": true as const } : {}), ...(describedBy !== "" ? { "aria-describedby": describedBy } : {}) };
  };
  const errorLine = (field: RowField | "row", extra = "") => {
    const err = errorOf(field);
    return err === null ? null : (
      <p key={`err-${field}`} id={errorId(field)} className={`${styles.fieldError} ${extra} t-meta`} data-testid="worklog-board-entry-error" data-path={err.path} data-code={err.code}>
        <IconWarn />
        <span>{err.text}</span>
      </p>
    );
  };
  const errorFields = ["ticket", "ref", "duration", "description", "row"] as const;
  const hasError = errorFields.some((f) => errorOf(f) !== null);
  // Dạng sửa: lỗi của mã và giờ đứng ngay sau hàng ô; dạng đọc giữ một chỗ cho mọi lỗi.
  const headFields: readonly (RowField | "row")[] = open ? ["ticket", "duration"] : [];

  let ticketInfo: ReactNode = null;
  if (changingFrom !== null) {
    const t = copy.board.title;
    ticketInfo = (
      <span id={ids.title} className={`${styles.titleMuted} t-meta`} data-testid="worklog-board-entry-changing" data-from={changingFrom}>
        {unsaved ? t.changingUnsaved(changingFrom) : open ? `${t.changing(changingFrom)} ${t.changingHint}` : t.changing(changingFrom)}
      </span>
    );
  } else if (title !== null && row.savedTicket !== null && ticket !== "") {
    ticketInfo = (
      <TicketTitle
        id={ids.title}
        ticket={row.savedTicket}
        title={title}
        unchecked={props.unchecked}
        onRetry={() => {
          // Nút "Đọc lại" biến mất khi đang đọc: focus sang bút của dòng để không rơi về body.
          ref.current?.querySelector<HTMLElement>('[data-testid="worklog-board-entry-edit"]')?.focus();
          props.onRetryTitles();
        }}
      />
    );
  }
  const outside = showOutside(row) ? (
    <StatusBadge key="outside" tone="warning" data-testid="worklog-board-entry-outside">
      {d.outside}
    </StatusBadge>
  ) : null;
  const stay =
    props.stay === null ? null : (
      <span key="stay" data-testid="worklog-board-entry-stay" data-reasons={props.stay.codes}>
        {props.stay.labels.map((label) => (
          <Fragment key={label.text}>
            <StatusBadge tone={label.tone}>{label.text}</StatusBadge>{" "}
          </Fragment>
        ))}
      </span>
    );
  const countLine =
    count === null ? null : (
      <span key="count" id={ids.count} data-testid="worklog-board-entry-ticket-count">
        {count}
      </span>
    );
  const missingDurationMark = missingDuration ? (
    <span id={ids.missing} className={`${styles.missing} t-meta`} data-testid="worklog-board-entry-missing-duration">
      <IconWarn />
      {d.missing}
    </span>
  ) : null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Đang ghép chữ (IME) thì phím là của bộ gõ.
    if (!open || e.nativeEvent.isComposing || e.keyCode === 229) return;
    const inInput = e.target instanceof HTMLInputElement;
    if (e.key !== "Escape" && !(e.key === "Enter" && inInput)) return;
    e.preventDefault();
    session.close();
  };

  const actions = (
    <span key="acts" className={styles.acts}>
      <IconButton
        label={r.edit(index)}
        tooltipSide="below-end"
        aria-expanded={open}
        data-testid="worklog-board-entry-edit"
        onClick={() => {
          if (ref.current !== null) props.onPen(row.key, ref.current);
        }}
      >
        <IconPencil />
      </IconButton>
      <IconButton
        label={d.deleteLabel(index)}
        tooltipSide="below-end"
        data-testid="worklog-board-entry-delete"
        onClick={(e) => {
          // Cú bấm thứ hai của double-click rơi vào nút xoá của dòng vừa trượt lên.
          if (e.detail < 2) session.remove(row.key);
        }}
      >
        <IconTrash />
      </IconButton>
    </span>
  );
  const fromAi = row.fromAi ? (
    <span key="ai" className={`${styles.fromAi} t-label`} aria-hidden="true" title={d.fromAi}>
      {d.fromAiShort}
    </span>
  ) : null;

  return (
    <div
      ref={ref}
      className={open ? `${styles.entry} ${styles.open}` : styles.entry}
      role="group"
      aria-labelledby={ids.name}
      data-testid="worklog-board-entry"
      data-row-key={row.key}
      data-mode={open ? "edit" : "read"}
      data-entry-id={row.id === null ? "new" : String(row.id)}
      data-from-ai={String(row.fromAi)}
      {...(row.ticketSource !== null ? { "data-ticket-source": row.ticketSource } : {})}
      onKeyDown={onKeyDown}
    >
      {/* 192: tên nhóm a11y vẫn đủ "Dòng N, Từ AI"; mắt đọc số dòng và nhãn "AI". */}
      <span key="name" className="sr-only" id={ids.name}>
        {row.fromAi ? `${d.row(index)}, ${d.fromAi}` : d.row(index)}
      </span>
      <span key="no" className={`${styles.entryNo} t-meta`} aria-hidden="true">
        {index}
      </span>
      {open ? (
        <>
          <div key="ticket" className={styles.cell} data-label={d.columns.ticket}>
            <input
              className={`${styles.input} ${styles.mono}`}
              type="text"
              aria-label={d.ticketLabel(index)}
              placeholder={d.ticketPlaceholder}
              data-testid="worklog-board-entry-ticket"
              value={row.ticket}
              autoComplete="off"
              spellCheck={false}
              {...fieldProps("ticket", [ticketInfo !== null && ids.title, count !== null && ids.count])}
              onChange={(e) => session.edit(row.key, "ticket", e.target.value)}
              onFocus={() => session.focusTicket(row.key)}
              onBlur={() => session.blurTicket()}
            />
          </div>
          <div key="duration" className={styles.cell} data-label={d.columns.duration}>
            <input
              className={styles.input}
              type="text"
              inputMode="decimal"
              aria-label={d.durationLabel(index)}
              placeholder={d.durationPlaceholder}
              data-testid="worklog-board-entry-duration"
              value={row.duration}
              autoComplete="off"
              {...fieldProps("duration", [missingDuration && ids.missing])}
              onChange={(e) => session.edit(row.key, "duration", e.target.value)}
              // Rời ô sang một nút thì chưa hiện lỗi: dòng lỗi đẩy nút đi giữa lúc bấm (mất cú bấm). Việc của nút đó sẽ hiện.
              onBlur={(e) => {
                if (!(e.relatedTarget instanceof HTMLButtonElement)) session.blurDuration(row.key);
              }}
            />
          </div>
          {actions}
          {headFields.map((f) => errorLine(f, styles.headError))}
          <div key="under" className={`${styles.under} ${styles.fresh}`}>
            {ticketInfo !== null || outside !== null || stay !== null || countLine !== null || missingDuration ? (
              <p className={`${styles.note} t-meta`}>
                {ticketInfo}
                {outside}
                {stay}
                {countLine}
                {missingDurationMark}
              </p>
            ) : null}
          </div>
          {fromAi}
          <div key="description" className={`${styles.cell} ${styles.wide} ${styles.fresh}`} data-label={d.descriptionPlaceholder}>
            <textarea
              className={styles.textarea}
              rows={1}
              aria-label={d.descriptionLabel(index)}
              placeholder={d.descriptionPlaceholder}
              data-testid="worklog-board-entry-description"
              value={row.description}
              {...fieldProps("description")}
              onChange={(e) => session.edit(row.key, "description", e.target.value)}
            />
          </div>
        </>
      ) : (
        <>
          <p key="ticketText" className={styles.ticketText}>
            {ticket === "" ? (
              <span className={`${styles.missing} t-meta`} data-testid="worklog-board-entry-missing-ticket">
                <IconWarn />
                {r.noTicket}
              </span>
            ) : (
              <>
                <span className={styles.key} data-testid="worklog-board-entry-ticket-text">
                  {ticket}
                </span>{" "}
                {ticketInfo}
              </>
            )}
          </p>
          <p key="hours" className={styles.hours} data-testid="worklog-board-entry-duration-text">
            {missingDuration ? missingDurationMark : row.duration}
          </p>
          {actions}
          {fromAi}
          <p key="desc" className={row.description.trim() === "" ? `${styles.desc} ${styles.none}` : styles.desc} data-testid="worklog-board-entry-description-text">
            {row.description.trim() === "" ? r.noDescription : row.description}
          </p>
          {outside !== null || stay !== null || countLine !== null || (unsaved && changingFrom === null) ? (
            <p key="note" className={`${styles.note} t-meta`}>
              {outside}
              {stay}
              {countLine}
              {unsaved && changingFrom === null && !hasError ? <span data-testid="worklog-board-entry-unsaved">{r.unsaved}</span> : null}
            </p>
          ) : null}
        </>
      )}
      {errorFields.filter((f) => !headFields.includes(f)).map((f) => errorLine(f))}
      {row.uncertain === true ? (
        <UncertainNote
          key="uncertain"
          jira={row.issueUrl && row.savedTicket !== null ? { ticket: row.savedTicket, href: row.issueUrl } : null}
          busy={props.confirming}
          error={props.confirmError}
          onLogged={() => session.remove(row.key)}
          onNotLogged={() => {
            // Khối này biến mất khi xong: focus sang bút của dòng trước, không rơi về body.
            ref.current?.querySelector<HTMLElement>('[data-testid="worklog-board-entry-edit"]')?.focus({ preventScroll: true });
            props.onNotLogged(row.key);
          }}
        />
      ) : null}
      {check !== null ? <CheckNote key="check" id={ids.check} check={check} /> : null}
      {open ? (
        <div key="foot" className={`${styles.foot} ${styles.fresh}`}>
          <Button variant="secondary" data-testid="worklog-board-entry-done" onClick={() => session.close()}>
            {r.done}
          </Button>
          <span className={styles.acts}>
            {props.onHold === null ? null : (
              <Button variant="ghost" data-testid="worklog-board-entry-hold" disabled={props.holding} onClick={() => props.onHold?.(row.key, row.held !== true)}>
                {row.held === true ? r.unhold : r.hold}
              </Button>
            )}
            <Button
              variant="ghost"
              aria-label={copy.move.rowLabel(index)}
              data-testid="worklog-board-entry-move"
              disabled={props.moveLocked || (row.id === null && row.saved === null && ticket === "" && missingDuration && row.description.trim() === "")}
              {...(props.moving ? { "aria-busy": true } : {})}
              onClick={() => props.onMove(row.key)}
            >
              <IconCalendar />
              {props.moving ? copy.board.save.saving : r.move}
            </Button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** Đổi dạng thì chiều cao chạy từ cũ sang mới; mở xong mới cuộn cho thấy cả dòng. */
function useEntryMotion(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<{ readonly open: boolean; readonly height: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const before = last.current;
    const changed = before !== null && before.open !== open;
    if (!changed) {
      if (!el.classList.contains(styles.moving ?? "moving")) last.current = { open, height: el.offsetHeight };
      return;
    }
    el.style.height = "";
    last.current = { open, height: el.offsetHeight };
    animateHeight(el, before.height, styles.moving ?? "moving", () => {
      if (open && el.isConnected) el.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    });
  });
  // Dòng mới thêm mở ngay từ đầu.
  useLayoutEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return ref;
}

/** Lý do của lần kiểm vừa rồi, đúng câu của hộp log. */
function CheckNote({ id, check }: { readonly id: string; readonly check: LineCheckView }) {
  const t = copy.logBatch;
  const has = (code: string): boolean => check.blocks.some((b) => b.code === code);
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
    </div>
  );
}
