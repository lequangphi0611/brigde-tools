import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type MouseEvent, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconCalendar, IconClock, IconExternal, IconRetry, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { copy } from "./chat-copy.ts";
import type { EditTarget } from "./edit-request.ts";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import { noticeForFlavor, canEditLine, previewNoticeView, resultView, selectionView, type LogNoticeView, type ResultView, type SelectionView } from "./log-batch-logic.ts";
import styles from "./LogBatchDialog.module.css";
import { useLogBatch } from "./use-log-batch.ts";
import { isRepeatClick, joinedView, moveFailureView, movedInBoxView, recheckDates, targetSelected, type MoveNoticeView } from "./move-day-logic.ts";
import { jiraDatesOf, type UncertainLines } from "./line-check.ts";
import { MoveDayPanel, type MoveLineView } from "./MoveDayPanel.tsx";
import { addDays, formatWorklogDuration } from "../day/index.ts";
import { useMoveDraft } from "./use-move-draft.ts";
import type { LogBatchPreviewDto, LogBatchResultDto } from "./api.ts";

interface LogBatchDialogProps {
  /** Ngày đang mở trên bảng và còn thay đổi chưa lưu không: quyết dòng nào được "Sửa dòng này". */
  readonly boardDate: string | null;
  readonly boardDirty: boolean;
  /** 203: dòng "không rõ đã ghi chưa" mà trang đang giữ (AC-10). */
  readonly uncertain: UncertainLines;
  readonly onEditLine: (target: EditTarget) => void;
  /** Ngày gửi cho preview: `[ngày đang xem]` từ bảng, 31 ngày tới hôm nay từ "Log đi". */
  readonly dates: readonly string[];
  readonly onClose: () => void;
  /** Có response của lô (200, `draft_changed`, `lines_blocked`, không response): làm mới nháp các ngày, Đã log, nhắc. */
  readonly onRefresh: (dates: readonly string[]) => void;
  /** 192: kết quả lần kiểm / lần log, trang giữ lại để nhắc trên bảng nháp sau khi đóng hộp. */
  readonly onChecked: (preview: LogBatchPreviewDto) => void;
  readonly onLogged: (sent: LogBatchPreviewDto, result: LogBatchResultDto) => void;
  /** 203: sau một lần chuyển ngày (kể cả khi bị từ chối vì nháp cũ): làm mới nháp các ngày và nhắc còn nháp. */
  readonly onMoved: (moved: MovedDrafts) => void;
}

export interface MovedDrafts {
  readonly changedDates: readonly string[];
  /** Cả ngày `from` vừa sang `to` (bảng đang mở `from` thì theo sang); `null` = không. */
  readonly wholeDay: { readonly from: string; readonly to: string } | null;
}

/** Màn chọn đang mở trong hộp: ngày nguồn và các dòng tick sẵn. */
interface MovingFrom {
  readonly from: string;
  readonly initialIds: readonly number[];
}

/** Lần chuyển xong gần nhất, cho thông báo xanh và câu "Có sẵn … dòng". */
interface Moved {
  readonly count: number;
  readonly to: string;
  readonly ids: readonly number[];
  readonly outside: boolean;
  /** Hôm nay của server lúc chuyển. */
  readonly today: string;
}

const t = copy.logBatch;

/**
 * Hộp xác nhận và kết quả log lên Jira (096 UI-2): `Dialog` `wide`, `data-state` = checking | ready | logging | done | error. Đầu (tiêu đề,
 * focus đầu để Enter không ghi Jira), thân cuộn (vùng alert, tóm tắt, ngày, ticket, dòng; hoặc kết quả theo dòng), chân đứng yên (nút).
 */
export function LogBatchDialog({ dates, boardDate, boardDirty, uncertain, onEditLine, onClose, onRefresh, onChecked, onLogged, onMoved }: LogBatchDialogProps) {
  const titleId = useId();
  const summaryId = useId();
  const resultSummaryId = useId();
  const noticeId = useId();
  const resultRef = useRef<HTMLDivElement>(null);
  const b = useLogBatch(dates, onRefresh);
  const flavor = useJiraFlavor();
  const { phase } = b;

  const preview = b.read?.ok === true ? b.read.preview : null;
  const view: SelectionView | null = preview !== null ? selectionView(preview, b.selection, uncertain) : null;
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

  const move = useMoveDraft();
  const [moving, setMoving] = useState<MovingFrom | null>(null);
  const [moveNotice, setMoveNotice] = useState<MoveNoticeView | null>(null);
  const [moved, setMoved] = useState<Moved | null>(null);
  // Mất trả lời: chưa biết đã chuyển chưa, lần kiểm lại mới cho biết dòng nào đang ở ngày đích.
  const [unsure, setUnsure] = useState<{ readonly to: string; readonly ids: readonly number[] } | null>(null);
  // Đổi màn (mở hay rời màn chọn, chuyển xong) thì focus về tiêu đề hộp.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  const focusTitle = () => setFocusTick((n) => n + 1);
  useEffect(() => {
    if (focusTick > 0) titleRef.current?.focus();
  }, [focusTick]);

  const openMove = (from: string, initialIds: readonly number[]) => {
    setMoveNotice(null);
    setMoving({ from, initialIds });
    focusTitle();
  };
  const leaveMove = () => {
    setMoving(null);
    setMoveNotice(null);
    focusTitle();
  };
  const runMove = async (from: string, to: string, entryIds: readonly number[]) => {
    if (preview === null || view === null) return;
    setMoveNotice(null);
    setUnsure(null);
    const outcome = await move.run({ fromDate: from, toDate: to, entryIds });
    if (outcome === null) return;
    const dates = preview.days.map((d) => d.date);
    const whole = view.days.find((d) => d.date === from)?.entryIds.every((id) => entryIds.includes(id)) === true;
    const target = view.days.find((d) => d.date === to);
    const select = { date: to, selected: targetSelected(whole, target !== undefined, target?.selected === true) };
    if (outcome.ok) {
      const next = recheckDates(dates, to, whole, from);
      setMoving(null);
      setMoved({ count: entryIds.length, to, ids: entryIds, outside: next.outside, today: preview.today });
      onMoved({ changedDates: outcome.changedDates, wholeDay: whole ? { from, to } : null });
      b.recheckAfterMove({ dates: next.dates, ...(next.outside ? {} : { select }), notice: null });
    } else {
      const failure = moveFailureView(outcome.failure, "box", to, preview.today);
      if (outcome.failure.error === "draft_changed" || outcome.failure.error === "app_error") {
        // Không biết nháp đang ra sao: về hộp và kiểm lại (mất trả lời thì gồm cả ngày đích).
        const lost = outcome.failure.error === "app_error";
        setMoving(null);
        setMoved(null);
        if (lost) setUnsure({ to, ids: entryIds });
        onMoved({ changedDates: lost ? [from, to] : [from], wholeDay: null });
        b.recheckAfterMove({
          ...(lost ? { dates: recheckDates(dates, to, false, from).dates, select } : {}),
          notice: { error: failure.error, variant: failure.variant, title: failure.title, body: failure.body, connectLink: false, retry: false },
        });
      } else {
        setMoving((current) => current ?? { from, initialIds: entryIds });
        setMoveNotice(failure);
      }
    }
    focusTitle();
    move.finish();
  };

  // 203: cú bấm đúp ở nút chuyển không được rơi vào "Log" hay "Huỷ" vừa hiện ra cùng chỗ.
  const cancel = (e: MouseEvent) => {
    if (!isRepeatClick(e.detail)) onClose();
  };

  const describedBy = moving !== null ? undefined : phase === "done" ? resultSummaryId : phase === "error" ? noticeId : view !== null ? summaryId : undefined;
  const logging = phase === "logging";
  const showSelection = (phase === "ready" || phase === "logging") && view !== null;
  const moveScreen = moving !== null && preview !== null && phase === "ready" ? moving : null;
  // Tính từ `today` cất lúc chuyển: lúc đang kiểm lại thì chưa có `preview`.
  const movedView = moved === null ? null : movedInBoxView(moved, preview?.today ?? moved.today);
  const target = moved !== null && !moved.outside ? moved : unsure;
  const joined = target !== null && preview !== null ? joinedView(preview.lines, target.to, target.ids) : null;

  return (
    <Dialog
      testId="worklog-log-dialog"
      data-state={phase}
      {...(moveScreen !== null ? { "data-view": "move" } : {})}
      wide
      labelledBy={titleId}
      {...(describedBy !== undefined ? { describedBy } : {})}
      initialFocus={['[data-testid="worklog-log-title"]']}
      dismissible={!logging && !move.pending}
      onDismiss={moveScreen !== null ? leaveMove : onClose}
    >
      <div className={styles.head}>
        <h2 ref={titleRef} className={`${styles.title} t-title-section`} id={titleId} tabIndex={-1} data-testid="worklog-log-title">
          {moveScreen !== null ? copy.move.title : phase === "done" ? t.titleDone : t.title}
        </h2>
      </div>

      {moveScreen !== null && preview !== null ? (
        <MoveDayPanel
          from={moveScreen.from}
          today={preview.today}
          lines={preview.lines.filter((l) => l.date === moveScreen.from).map((l) => moveLineOf(l, uncertain))}
          initialIds={moveScreen.initialIds}
          pending={move.pending}
          notice={moveNotice}
          backLabel={copy.move.back}
          onMove={(to, ids) => void runMove(moveScreen.from, to, ids)}
          onBack={leaveMove}
        />
      ) : (
        <>

      <div className={styles.body}>
        <div role="alert" className={styles.alert}>
          {errorNotice !== null ? <LogNotice notice={errorNotice} id={noticeId} onRetry={b.recheck} onNavigate={onClose} /> : null}
          {errorNotice === null && b.notice !== null && phase !== "done" ? <LogNotice notice={b.notice} onRetry={b.recheck} onNavigate={onClose} /> : null}
        </div>

        {movedView !== null && moved !== null && (phase === "checking" || phase === "ready" || phase === "error") ? (
          <Notice
            variant="success"
            role="status"
            flush
            testId="worklog-log-moved"
            data-count={String(moved.count)}
            {...(moved.outside ? { "data-outside": "true" } : {})}
            {...(movedView.title !== null ? { title: movedView.title } : {})}
          >
            <p>{movedView.body}</p>
          </Notice>
        ) : null}

        {move.pending ? (
          <p className={`${styles.waiting} t-body`} role="status">
            <IconClock />
            <span>{copy.move.moving}</span>
          </p>
        ) : null}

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
            disabled={logging || move.pending}
            joined={joined}
            onToggle={b.toggle}
            onMove={openMove}
            onMoveNow={(from, ids) => {
              if (preview !== null) void runMove(from, addDays(preview.today, -1), ids);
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
                disabled={logging || move.pending || boardDirty || !view.canConfirm}
                {...(logging ? { "aria-busy": true } : {})}
                onClick={(e) => {
                  if (isRepeatClick(e.detail) || logging || move.pending || boardDirty || view.payload === null) return;
                  setMoved(null);
                  b.confirm(view.payload);
                }}
              >
                {logging ? t.logging : view.confirmLabel}
              </Button>
              <Button variant="secondary" data-testid="worklog-log-cancel" disabled={logging || move.pending} onClick={cancel}>
                {t.cancel}
              </Button>
            </>
          ) : null}
          {phase === "checking" ? (
            <Button variant="secondary" data-testid="worklog-log-cancel" onClick={cancel}>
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
        </>
      )}
    </Dialog>
  );
}

function moveLineOf(line: LogBatchPreviewDto["lines"][number], uncertain: UncertainLines): MoveLineView {
  return {
    entryId: line.entryId,
    ticket: line.logTicket ?? t.empty,
    duration: line.durationMinutes === null ? t.empty : formatWorklogDuration(line.durationMinutes * 60),
    description: line.description,
    jiraDates: jiraDatesOf(uncertain, line.entryId, line.duplicates.length > 0 ? line.date : null),
  };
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
  readonly joined: { readonly date: string; readonly existing: number; readonly moved: number } | null;
  readonly onToggle: (date: string, selected: boolean) => void;
  readonly onMove: (date: string, entryIds: readonly number[]) => void;
  /** Nút một bấm: chuyển cả ngày sang hôm qua. */
  readonly onMoveNow: (date: string, entryIds: readonly number[]) => void;
  readonly canEdit: (date: string) => boolean;
  readonly onEditLine: (target: EditTarget) => void;
}

function SelectionBody({ view, summaryId, disabled, joined, canEdit, onEditLine, onToggle, onMove, onMoveNow }: SelectionBodyProps) {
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
          <div
            key={d.date}
            className={`${styles.day} ${d.selected ? "" : styles.dayOff}`}
            data-testid="worklog-log-day"
            data-date={d.date}
            data-selected={String(d.selected)}
            data-lines={String(d.loggableLines)}
            data-minutes={String(d.loggableMinutes)}
          >
            <div className={styles.dayHead}>
              <label className={styles.dayPick}>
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
              </label>
              {d.relative !== null ? (
                <StatusBadge tone="accent" data-testid="worklog-log-day-relative" data-day={d.relative}>
                  {copy.move.relative[d.relative]}
                </StatusBadge>
              ) : null}
              <span className={styles.dayMove}>
                <Button variant="ghost" data-testid="worklog-log-day-move" disabled={disabled} onClick={() => onMove(d.date, d.entryIds)}>
                  {copy.move.open}
                </Button>
              </span>
            </div>
            <div className={styles.dayBody}>
              <span className={`${styles.muted} t-meta`} id={`${base}-stats-${d.date}`}>
                {d.stats}
              </span>
              {joined?.date === d.date && !d.selected ? (
                <span className="t-meta" data-testid="worklog-log-day-not-joined" data-moved={String(joined.moved)}>
                  {copy.move.notJoined(joined.moved)}
                </span>
              ) : null}
              {joined?.date === d.date && d.selected && joined.existing > 0 ? (
                <span className="t-meta" data-testid="worklog-log-day-joined" data-existing={String(joined.existing)} data-moved={String(joined.moved)}>
                  {copy.move.joined(joined.existing, joined.moved)}
                </span>
              ) : null}
              {d.canMoveToYesterday ? (
                <span className={styles.oneClick}>
                  <Button variant="secondary" data-testid="worklog-log-day-to-yesterday" disabled={disabled} onClick={() => onMoveNow(d.date, d.entryIds)}>
                    {copy.move.toYesterday(d.entryIds.length)}
                  </Button>
                </span>
              ) : null}
            </div>
          </div>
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
          {view.summary.loggable > 0 ? (
            <p className={`${styles.startsNote} ${styles.muted} t-meta`} data-testid="worklog-log-starts-note">
              {t.startsNote}
            </p>
          ) : null}
          {view.groups.map((g) => (
            <div key={g.date} className={styles.group}>
              <p className={`${styles.muted} t-label`}>{g.label}</p>
              <ul className={styles.list} aria-label={g.listLabel}>
                {g.lines.map((l) => (
                  <li key={l.entryId} className={styles.item} data-testid="worklog-log-line" data-entry-id={String(l.entryId)} data-blocked={String(l.blocked)}>
                    <div className={`${styles.row} ${styles.movableRow}`}>
                      <span className={styles.mono}>{l.ticket}</span>
                      <span className={`${styles.num} ${styles.right}`}>
                        {l.duration}
                        {l.startTime !== null ? (
                          <>
                            {" "}
                            <span className={`${styles.start} ${styles.muted} t-meta`} data-testid="worklog-log-start">
                              {t.startsAt(l.startTime)}
                            </span>
                          </>
                        ) : null}
                      </span>
                      <span className={styles.description} title={l.description}>
                        {l.description}
                      </span>
                      <span className={styles.lineMove}>
                        <IconButton label={copy.move.lineLabel(l.ticket, l.description)} data-testid="worklog-log-line-move" disabled={disabled} onClick={() => onMove(g.date, [l.entryId])}>
                          <IconCalendar />
                        </IconButton>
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
                          <Button variant="secondary" data-testid="worklog-log-edit-line" disabled={disabled} onClick={() => onEditLine({ date: g.date, entryId: l.entryId, field: l.editField! })}>
                            {t.editLine}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    {l.blocks.some((c) => c.code === "ticket_not_found") ? <p className={`${styles.muted} ${styles.ticketHelp} t-meta`}>{t.ticketNotFoundHelp}</p> : null}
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
