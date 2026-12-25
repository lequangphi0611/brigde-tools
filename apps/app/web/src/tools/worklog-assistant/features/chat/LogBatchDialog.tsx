import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconClock, IconExternal, IconRetry, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { patternsForTicket, useActiveRuleRows } from "../rules/index.ts";
import type { RowField } from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import { noticeForFlavor, canEditLine, previewNoticeView, resultView, rulesLinkVisible, selectionView, type LogNoticeView, type ResultView, type SelectionView } from "./log-batch-logic.ts";
import styles from "./LogBatchDialog.module.css";
import { useLogBatch } from "./use-log-batch.ts";
import type { LogBatchPreviewDto, LogBatchResultDto } from "./api.ts";

/** Ô của bảng nháp cần sửa (192 AC-14). */
export interface EditTarget {
  readonly date: string;
  readonly entryId: number;
  readonly field: RowField;
}

interface LogBatchDialogProps {
  /** Ngày đang mở trên bảng và còn thay đổi chưa lưu không: quyết dòng nào được "Sửa dòng này". */
  readonly boardDate: string | null;
  readonly boardDirty: boolean;
  readonly onEditLine: (target: EditTarget) => void;
  /** Sắp sang Bộ rule từ hộp này: trang đánh dấu để Back mở lại hộp. */
  readonly onOpenRules: () => void;
  /** Ngày gửi cho preview: `[ngày đang xem]` từ bảng, 31 ngày tới hôm nay từ "Log đi". */
  readonly dates: readonly string[];
  readonly onClose: () => void;
  /** Có response của lô (200, `draft_changed`, `lines_blocked`, không response): làm mới nháp các ngày, Đã log, nhắc. */
  readonly onRefresh: (dates: readonly string[]) => void;
  /** 192: kết quả lần kiểm / lần log, trang giữ lại để nhắc trên bảng nháp sau khi đóng hộp. */
  readonly onChecked: (preview: LogBatchPreviewDto) => void;
  readonly onLogged: (sent: LogBatchPreviewDto, result: LogBatchResultDto) => void;
}

const t = copy.logBatch;

/**
 * Hộp xác nhận và kết quả log lên Jira (096 UI-2): `Dialog` `wide`, `data-state` = checking | ready | logging | done | error. Đầu (tiêu đề,
 * focus đầu để Enter không ghi Jira), thân cuộn (vùng alert, tóm tắt, ngày, ticket, dòng; hoặc kết quả theo dòng), chân đứng yên (nút).
 */
export function LogBatchDialog({ dates, boardDate, boardDirty, onEditLine, onOpenRules, onClose, onRefresh, onChecked, onLogged }: LogBatchDialogProps) {
  const titleId = useId();
  const summaryId = useId();
  const resultSummaryId = useId();
  const noticeId = useId();
  const resultRef = useRef<HTMLDivElement>(null);
  const b = useLogBatch(dates, onRefresh);
  const flavor = useJiraFlavor();
  const ruleRows = useActiveRuleRows();
  const { phase } = b;

  const preview = b.read?.ok === true ? b.read.preview : null;
  const view: SelectionView | null = preview !== null ? selectionView(preview, b.selection) : null;
  const result: ResultView | null = b.batch?.kind === "done" ? resultView(b.batch.result, preview) : null;
  const rawErrorNotice: LogNoticeView | null =
    phase !== "error" ? null : b.batch?.kind === "error" ? b.batch.notice : b.read !== undefined && !b.read.ok ? previewNoticeView(b.read.failure) : null;
  const errorNotice = rawErrorNotice !== null ? noticeForFlavor(rawErrorNotice, flavor.data) : null;

  useEffect(() => {
    if (phase === "done") resultRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (preview !== null) onChecked(preview);
  }, [preview, b.readAt]);
  const logged = b.batch?.kind === "done" ? b.batch.result : null;
  useEffect(() => {
    if (logged !== null && preview !== null) onLogged(preview, logged);
  }, [logged]);

  const describedBy = phase === "done" ? resultSummaryId : phase === "error" ? noticeId : view !== null ? summaryId : undefined;
  const logging = phase === "logging";
  const showSelection = (phase === "ready" || phase === "logging") && view !== null;

  return (
    <Dialog
      testId="worklog-log-dialog"
      data-state={phase}
      wide
      labelledBy={titleId}
      {...(describedBy !== undefined ? { describedBy } : {})}
      initialFocus={['[data-testid="worklog-log-title"]']}
      dismissible={!logging}
      onDismiss={onClose}
    >
      <div className={styles.head}>
        <h2 className={`${styles.title} t-title-section`} id={titleId} tabIndex={-1} data-testid="worklog-log-title">
          {phase === "done" ? t.titleDone : t.title}
        </h2>
      </div>

      <div className={styles.body}>
        <div role="alert" className={styles.alert}>
          {errorNotice !== null ? <LogNotice notice={errorNotice} id={noticeId} onRetry={b.recheck} onNavigate={onClose} /> : null}
          {errorNotice === null && b.notice !== null && phase !== "done" ? <LogNotice notice={b.notice} onRetry={b.recheck} onNavigate={onClose} /> : null}
        </div>

        {phase === "checking" ? (
          <p className={`${styles.waiting} t-body`} role="status" aria-busy="true" data-testid="worklog-log-checking">
            <IconClock />
            <span>{t.checking}</span>
          </p>
        ) : null}

        {logging && view !== null ? (
          <p className={`${styles.waiting} t-body`} role="status" data-testid="worklog-log-progress">
            <IconClock />
            <span>{t.progress(view.summary.loggable)}</span>
          </p>
        ) : null}

        {showSelection ? (
          <SelectionBody
            view={view}
            summaryId={summaryId}
            disabled={logging}
            rulesLink={rulesLinkVisible(phase)}
            onToggle={b.toggle}
            ruleRows={ruleRows}
            onNavigate={() => {
              onOpenRules();
              onClose();
            }}
            canEdit={(date) => canEditLine({ logging, lineDate: date, boardDate, boardDirty })}
            onEditLine={onEditLine}
          />
        ) : null}

        {phase === "done" && result !== null ? <ResultBody view={result} summaryId={resultSummaryId} summaryRef={resultRef} onNavigate={onClose} /> : null}
      </div>

      <div className={styles.foot}>
        {phase === "ready" && view !== null && view.empty !== null ? (
          <p className={`${styles.footNote} ${styles.muted} t-meta`} data-testid="worklog-log-empty" data-reason={view.empty}>
            {t.emptyReason[view.empty]}
          </p>
        ) : null}
        {phase === "ready" && view !== null && view.overLimit ? (
          <p className={`${styles.footNote} ${styles.warning} t-meta`} data-testid="worklog-log-over-limit">
            <IconWarn />
            <span>{t.overLimit}</span>
          </p>
        ) : null}
        {showSelection && boardDirty ? (
          <p className={`${styles.footNote} ${styles.warning} t-meta`} data-testid="worklog-log-draft-dirty">
            <IconWarn />
            <span>{copy.composer.logBlockedDirty}</span>
          </p>
        ) : null}
        {showSelection ? (
          <p className={`${styles.footNote} ${styles.warning} t-meta`} data-testid="worklog-log-irreversible">
            <IconWarn />
            <span>{t.irreversible}</span>
          </p>
        ) : null}
        <div className={styles.buttons}>
          {(phase === "ready" || phase === "logging") && view !== null ? (
            <>
              <Button
                variant="primary"
                data-testid="worklog-log-confirm"
                disabled={logging || boardDirty || !view.canConfirm}
                {...(logging ? { "aria-busy": true } : {})}
                onClick={() => {
                  if (!logging && !boardDirty && view.payload !== null) b.confirm(view.payload);
                }}
              >
                {logging ? t.logging : view.confirmLabel}
              </Button>
              <Button variant="secondary" data-testid="worklog-log-cancel" disabled={logging} onClick={onClose}>
                {t.cancel}
              </Button>
            </>
          ) : null}
          {phase === "checking" ? (
            <Button variant="secondary" data-testid="worklog-log-cancel" onClick={onClose}>
              {t.cancel}
            </Button>
          ) : null}
          {phase === "done" || phase === "error" ? (
            <Button variant="primary" data-testid="worklog-log-close" onClick={onClose}>
              {t.close}
            </Button>
          ) : null}
          {phase === "done" && result !== null && result.recheck ? (
            <Button variant="secondary" data-testid="worklog-log-recheck" onClick={b.recheck}>
              <IconRetry />
              {t.recheck}
            </Button>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

function ConnectLink({ onNavigate }: { readonly onNavigate: () => void }) {
  return (
    <Link to="/worklog-assistant" className={`${styles.link} t-ui`} data-testid="worklog-log-connect-link" onClick={onNavigate}>
      {t.connectLink}
    </Link>
  );
}

function LogNotice({ notice, id, onRetry, onNavigate }: { readonly notice: LogNoticeView; readonly id?: string; readonly onRetry: () => void; readonly onNavigate: () => void }) {
  const actions = notice.connectLink ? (
    <ConnectLink onNavigate={onNavigate} />
  ) : notice.retry ? (
    <Button variant="secondary" data-testid="worklog-log-retry" onClick={onRetry}>
      <IconRetry />
      {t.retry}
    </Button>
  ) : undefined;
  return (
    <Notice
      variant={notice.variant}
      flush
      testId="worklog-log-notice"
      data-error={notice.error}
      {...(notice.reason !== undefined ? { "data-reason": notice.reason } : {})}
      {...(notice.kind !== undefined ? { "data-kind": notice.kind } : {})}
      {...(id !== undefined ? { id } : {})}
      {...(notice.title !== null ? { title: notice.title } : {})}
      {...(actions !== undefined ? { actions } : {})}
    >
      <p>{notice.body}</p>
    </Notice>
  );
}

interface SelectionBodyProps {
  readonly view: SelectionView;
  readonly summaryId: string;
  readonly disabled: boolean;
  readonly onToggle: (date: string, selected: boolean) => void;
  /** 191 B1: dòng dự án của bộ rule đang dùng, để câu nhắc tham chiếu nói đúng mẫu. */
  readonly ruleRows: ReturnType<typeof useActiveRuleRows>;
  readonly onNavigate: () => void;
  readonly rulesLink: boolean;
  readonly canEdit: (date: string) => boolean;
  readonly onEditLine: (target: EditTarget) => void;
}

function SelectionBody({ view, summaryId, disabled, rulesLink, canEdit, onEditLine, onToggle, ruleRows, onNavigate }: SelectionBodyProps) {
  const base = useId();
  const ticketsHeadingId = `${base}-tickets`;
  const blocked = view.summary.blocked > 0;
  return (
    <>
      <div className={styles.summary} id={summaryId} data-testid="worklog-log-summary" data-loggable={String(view.summary.loggable)} data-blocked={String(view.summary.blocked)}>
        <p className={styles.summaryMain}>{view.summary.text}</p>
        <p className={`${styles.summarySub} ${blocked ? styles.warning : styles.muted} t-meta`}>
          {blocked ? <IconWarn /> : null}
          <span>{view.summary.sub}</span>
        </p>
        {view.duplicates.text !== null ? (
          <p className={`${styles.summarySub} ${styles.warning} t-meta`} data-testid="worklog-log-duplicate-summary" data-count={String(view.duplicates.count)}>
            <IconWarn />
            <span>{view.duplicates.text}</span>
          </p>
        ) : null}
        {view.duplicateUnavailable !== null ? (
          <p className={`${styles.summarySub} ${styles.warning} t-meta`} data-testid="worklog-log-duplicate-unavailable">
            <IconWarn />
            <span>{view.duplicateUnavailable}</span>
          </p>
        ) : null}
      </div>

      <fieldset className={styles.days}>
        <legend className={`${styles.legend} t-label`}>{t.daysLegend}</legend>
        {view.days.map((d) => (
          <label
            key={d.date}
            className={`${styles.day} ${d.selected ? "" : styles.dayOff}`}
            data-testid="worklog-log-day"
            data-date={d.date}
            data-selected={String(d.selected)}
            data-lines={String(d.loggableLines)}
            data-minutes={String(d.loggableMinutes)}
          >
            <input
              type="checkbox"
              className={styles.check}
              checked={d.selected}
              disabled={disabled}
              aria-labelledby={`${base}-day-${d.date}`}
              aria-describedby={`${base}-stats-${d.date}`}
              onChange={(e) => onToggle(d.date, e.target.checked)}
            />
            <span className="t-body-strong" id={`${base}-day-${d.date}`}>
              {d.label}
            </span>
            <span className={`${styles.muted} t-meta`} id={`${base}-stats-${d.date}`}>
              {d.stats}
            </span>
          </label>
        ))}
      </fieldset>

      {view.tickets.length > 0 ? (
        <section className={styles.section}>
          <h3 className={styles.h3} id={ticketsHeadingId}>
            {t.ticketsHeading}
          </h3>
          <div className={styles.tableScroll}>
            <table className={styles.table} aria-labelledby={ticketsHeadingId}>
              <colgroup>
                <col className={styles.cTicket} />
                <col />
                <col className={styles.cLines} />
                <col className={styles.cDuration} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t.ticketColumns.ticket}</th>
                  <th scope="col">{t.ticketColumns.summary}</th>
                  <th scope="col" className={styles.right}>
                    {t.ticketColumns.lines}
                  </th>
                  <th scope="col" className={styles.right}>
                    {t.ticketColumns.duration}
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.tickets.map((tk) => (
                  <tr key={tk.ticket} data-testid="worklog-log-ticket" data-ticket={tk.ticket} data-lines={String(tk.lines)} data-minutes={String(tk.minutes)}>
                    <td className={styles.mono}>{tk.ticket}</td>
                    <td className={tk.summary === null ? styles.muted : undefined}>{tk.summary ?? t.empty}</td>
                    <td className={`${styles.num} ${styles.right}`}>{tk.lines}</td>
                    <td className={`${styles.num} ${styles.right}`}>{tk.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {view.groups.length > 0 ? (
        <section className={styles.section}>
          <h3 className={styles.h3}>{t.linesHeading}</h3>
          {view.groups.map((g) => (
            <div key={g.date} className={styles.group}>
              <p className={`${styles.muted} t-label`}>{g.label}</p>
              <ul className={styles.list} aria-label={g.listLabel}>
                {g.lines.map((l) => (
                  <li key={l.entryId} className={styles.item} data-testid="worklog-log-line" data-entry-id={String(l.entryId)} data-blocked={String(l.blocked)}>
                    <div className={styles.row}>
                      <span className={styles.mono}>{l.ticket}</span>
                      <span className={`${styles.num} ${styles.right}`}>{l.duration}</span>
                      <span className={styles.description} title={l.description}>
                        {l.description}
                      </span>
                    </div>
                    {l.blocks.length > 0 || l.warnings.length > 0 ? (
                      <div className={styles.codes}>
                        {l.blocks.length > 0 ? <span className={`${styles.failed} t-label`}>{t.blockedLead}</span> : null}
                        {l.blocks.map((c) => (
                          <StatusBadge key={c.code} tone="failed" data-testid="worklog-log-block" data-code={c.code}>
                            {c.label}
                          </StatusBadge>
                        ))}
                        {l.warnings.map((c) => (
                          <StatusBadge key={c.code} tone="warning" data-testid="worklog-log-warning" data-code={c.code}>
                            {c.label}
                          </StatusBadge>
                        ))}
                        {l.editField !== null && canEdit(g.date) ? (
                          <Button variant="secondary" data-testid="worklog-log-edit-line" onClick={() => onEditLine({ date: g.date, entryId: l.entryId, field: l.editField! })}>
                            {t.editLine}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    {l.blocks.some((c) => c.code === "ticket_not_found") ? <p className={`${styles.muted} ${styles.ticketHelp} t-meta`}>{t.ticketNotFoundHelp}</p> : null}
                    {l.blocks.some((c) => c.code === "reference_missing") ? (
                      <ReferenceHelp ticket={l.ticket} ruleRows={ruleRows} linkVisible={rulesLink} onNavigate={onNavigate} />
                    ) : null}
                    {l.duplicates.length > 0 ? (
                      <ul className={styles.dups}>
                        {l.duplicates.map((d) => (
                          <li
                            key={d.worklogId}
                            className={`${styles.muted} t-meta`}
                            data-testid="worklog-log-duplicate"
                            data-worklog-id={d.worklogId}
                            data-source={d.source}
                            data-match={d.match}
                          >
                            {d.text}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}

/** Câu dưới dòng bị chặn vì tham chiếu (191 B1): nói mẫu của dự án khi chắc dự án nào, kèm lối sang Bộ rule. */
/** `linkVisible`: đang ghi lên Jira thì không có link, vì rời trang lúc đó làm mất kết quả lô (hộp cũng không đóng được). */
function ReferenceHelp({ ticket, ruleRows, linkVisible, onNavigate }: { readonly ticket: string; readonly ruleRows: ReturnType<typeof useActiveRuleRows>; readonly linkVisible: boolean; readonly onNavigate: () => void }) {
  const found = patternsForTicket(ticket, ruleRows);
  return (
    <div className={`${styles.help} t-meta`}>
      <p className={styles.muted} data-testid="worklog-log-block-help">
        {found === null ? t.referenceHelp : t.referenceHelpFor(found.project, found.patterns)}
      </p>
      {linkVisible ? (
        <Link to="/worklog-assistant/rules" className={styles.link} data-testid="worklog-log-rules-link" onClick={onNavigate}>
          {t.rulesLink}
        </Link>
      ) : null}
    </div>
  );
}

interface ResultBodyProps {
  readonly view: ResultView;
  readonly summaryId: string;
  readonly summaryRef: RefObject<HTMLDivElement>;
  readonly onNavigate: () => void;
}

function ResultBody({ view, summaryId, summaryRef, onNavigate }: ResultBodyProps) {
  const newTabId = useId();
  return (
    <>
      <div
        ref={summaryRef}
        className={styles.summary}
        id={summaryId}
        tabIndex={-1}
        data-testid="worklog-log-result-summary"
        data-logged={String(view.logged)}
        data-total={String(view.total)}
      >
        <p className={styles.summaryMain}>{view.summary}</p>
        {view.sub !== null ? <p className={`${styles.summarySub} ${styles.muted} t-meta`}>{view.sub}</p> : null}
      </div>

      {view.stopped !== null ? (
        <Notice
          variant="warning"
          role="note"
          flush
          testId="worklog-log-stopped"
          data-reason={view.stopped.reason}
          title={t.stoppedTitle}
          {...(view.stopped.connectLink ? { actions: <ConnectLink onNavigate={onNavigate} /> } : {})}
        >
          <p>{view.stopped.text}</p>
        </Notice>
      ) : null}

      <section className={styles.section}>
        <h3 className={styles.h3}>{t.resultsHeading}</h3>
        <span id={newTabId} className="sr-only">
          {t.newTab}
        </span>
        {view.groups.map((g) => (
          <div key={g.date} className={styles.group}>
            <p className={`${styles.muted} t-label`}>{g.label}</p>
            <ul className={styles.list} aria-label={t.linesLabel(g.label)}>
              {g.rows.map((r) => (
                <li key={r.entryId} className={styles.item} data-testid="worklog-log-result" data-entry-id={String(r.entryId)} data-status={r.status}>
                  <div className={styles.row}>
                    <span className={styles.mono}>{r.ticket}</span>
                    <span className={`${styles.num} ${styles.right}`}>{r.duration}</span>
                    <span className={styles.description} title={r.description}>
                      {r.description}
                    </span>
                  </div>
                  <div className={styles.codes}>
                    <StatusBadge tone={r.tone} data-testid="worklog-log-result-status">
                      {r.statusLabel}
                    </StatusBadge>
                    {r.issueUrl !== null ? (
                      <a className={styles.link} href={r.issueUrl} target="_blank" rel="noopener noreferrer" aria-describedby={newTabId} data-testid="worklog-log-result-link">
                        {t.openOnJira}
                        <IconExternal />
                      </a>
                    ) : null}
                    {r.worklogId !== null ? (
                      <span className={`${styles.mono} ${styles.muted}`} data-testid="worklog-log-result-id">
                        {r.worklogId}
                      </span>
                    ) : null}
                  </div>
                  {r.warnings.map((w) => (
                    <p key={w.code} className={`${styles.note} ${styles.warning} t-meta`} data-testid="worklog-log-result-warning" data-code={w.code}>
                      <IconWarn />
                      <span>{w.label}</span>
                    </p>
                  ))}
                  {r.error !== null ? (
                    <p className={`${styles.note} ${r.error.tone === "failed" ? styles.failed : styles.warning} t-meta`} data-testid="worklog-log-result-error" data-kind={r.error.kind}>
                      <IconWarn />
                      <span>{r.error.text}</span>
                    </p>
                  ) : null}
                  {r.messages.map((m, i) => (
                    <p key={i} className={`${styles.message} t-meta`} data-testid="worklog-log-result-message">
                      {m}
                    </p>
                  ))}
                  {r.notAttempted !== null ? <p className={`${styles.muted} t-meta`}>{r.notAttempted}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </>
  );
}
