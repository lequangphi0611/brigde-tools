import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCalendar, IconPlus, IconRetry } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import type { BoardAutoLogState } from "../auto-log/index.ts";
import { changingFrom, MAX_ENTRIES_PER_DAY, rowDirty, showOutside, ticketCount } from "./board-logic.ts";
import { parseLineError } from "./api.ts";
import { copy } from "./chat-copy.ts";
import styles from "./DraftBoard.module.css";
import { DraftEntry } from "./DraftEntry.tsx";
import { DraftSaveBar } from "./DraftSaveBar.tsx";
import type { DraftSession, SessionState } from "./draft-session.ts";
import { lineCheckView, type LineChecks } from "./line-check.ts";
import type { BoardLogView } from "./log-batch-logic.ts";
import type { boardMoveView } from "./move-day-logic.ts";
import { holdTop, reducedMotion } from "./row-motion.ts";
import { announcementText, saveStatusView } from "./save-status.ts";
import { titleOf, uncheckedKeys, type TitlesSnapshot } from "./ticket-titles.ts";

interface DraftFormProps {
  readonly state: SessionState;
  readonly session: DraftSession;
  /** 192: lý do của lần kiểm gần nhất ở hộp log. */
  readonly checks: LineChecks;
  /** 201: tiêu đề ticket của các dòng đã lưu. */
  readonly titles: { readonly snapshot: TitlesSnapshot; readonly keys: readonly string[]; readonly status: string; readonly retry: () => void };
  readonly reloading: boolean;
  readonly onReload: () => void;
  /** 096 UI-1: nút "Log ngày này lên Jira" ở thanh dưới. */
  readonly log: BoardLogView;
  /** Ô bọc nút log: trang trả focus về nút khi đóng hộp (`Button` không nhận ref). */
  readonly logButtonRef: RefObject<HTMLSpanElement>;
  readonly onLog: () => void;
  /** 203: nút "Chuyển ngày" của cả ngày và của từng dòng. */
  readonly move: ReturnType<typeof boardMoveView>;
  /** `key` vắng = cả ngày. */
  readonly onMove: (key?: string) => void;
  /** 203: câu báo vừa chuyển xong. */
  readonly moved: ReactNode;
  /** 205: nhãn lý do ở dòng và giữ, bỏ giữ. */
  readonly auto: BoardAutoLogState;
  readonly onHold: (key: string, held: boolean) => void;
  /** 206: "Chưa có, giữ để log"; dòng đang gửi và câu lỗi của lần vừa rồi. */
  readonly onNotLogged: (key: string) => void;
  readonly confirming: { readonly key: string; readonly error: string | null } | null;
  /** 205: dòng tự log, đứng trên nút log. */
  readonly autoLine: ReactNode;
}

/**
 * Khối Nháp của bảng ngày (095 UI-1; 192; 201): mỗi dòng ở dạng đọc, bấm bút thì sửa tại chỗ (mỗi lúc một dòng); nháp tự lưu nên không có
 * nút Lưu; thanh dưới nói tình trạng lưu, cho Hoàn tác và log.
 */
export function DraftForm({ state, session, checks, titles, reloading, onReload, log, logButtonRef, onLog, move, onMove, moved, auto, onHold, autoLine, onNotLogged, confirming }: DraftFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const headingId = useId();
  const moveHintId = useId();
  const d = copy.board.draft;
  const { board, openKey, failure, announce } = state;
  const full = board.rows.length >= MAX_ENTRIES_PER_DAY;
  const status = saveStatusView(state);
  const unchecked = uncheckedKeys(titles.snapshot, titles.keys).length;
  const notSaved = failure !== null || board.conflict !== null;
  const anchor = useRowAnchor(formRef, openKey);
  useSessionFocus(formRef, state.focus);

  return (
    <form ref={formRef} className={styles.block} aria-labelledby={headingId} data-testid="worklog-board-draft" noValidate onSubmit={(e) => e.preventDefault()}>
      <div className={`${styles.blockHead} ${styles.draftHead}`}>
        <div className={styles.headTitle}>
          <h3 className={`${styles.blockTitle} ${styles.draftHeading} t-body-strong`} id={headingId} tabIndex={-1}>
            {d.heading}
          </h3>
          <span className={`${styles.muted} t-meta`} data-testid="worklog-board-draft-count">
            {d.count(board.rows.length)}
          </span>
        </div>
        {move.shown ? (
          <Button
            variant="ghost"
            data-testid="worklog-board-move"
            disabled={move.hint !== null}
            {...(move.hint !== null ? { "aria-describedby": moveHintId } : {})}
            {...(state.want === "move" ? { "aria-busy": true } : {})}
            onClick={() => onMove()}
          >
            <IconCalendar />
            {state.want === "move" ? copy.board.save.saving : copy.move.open}
          </Button>
        ) : null}
      </div>
      {move.shown && move.hint !== null ? (
        <p id={moveHintId} className={`${styles.muted} t-meta`} data-testid="worklog-board-move-hint" data-reason={move.hint}>
          {copy.move.lock[move.hint]}
        </p>
      ) : null}
      <div role="status" className={styles.moved}>
        {moved}
      </div>
      {board.rows.length === 0 ? (
        <p className={`${styles.muted} t-body`} data-testid="worklog-board-draft-empty">
          {d.empty}
        </p>
      ) : (
        <div className={styles.entries}>
          {board.rows.map((row, i) => (
            <DraftEntry
              key={row.key}
              row={row}
              index={i + 1}
              open={openKey === row.key}
              issues={board.issues.filter((x) => x.rowKey === row.key)}
              changingFrom={changingFrom(row)}
              title={row.savedTicket === null ? null : titleOf(titles.snapshot, row.savedTicket)}
              unchecked={unchecked}
              count={ticketCount(board.rows, row)}
              unsaved={notSaved && rowDirty(row)}
              check={lineCheckView(checks, row, parseLineError(auto.failureOf(row.id, rowDirty(row))))}
              moveLocked={move.hint !== null}
              moving={state.want === "move"}
              session={session}
              onPen={(key, el) => {
                anchor(key, el);
                session.toggle(key);
              }}
              onMove={onMove}
              onRetryTitles={titles.retry}
              stay={auto.stayOf({ id: row.id, held: row.held === true, dirty: rowDirty(row), outsideShown: showOutside(row) })}
              onHold={auto.canHold(row.held === true) ? onHold : null}
              holding={auto.holding}
              onNotLogged={onNotLogged}
              confirming={confirming !== null && confirming.key === row.key && confirming.error === null}
              confirmError={confirming?.key === row.key ? confirming.error : null}
            />
          ))}
        </div>
      )}
      <div className={styles.addLine}>
        <Button variant={board.rows.length === 0 ? "primary" : "secondary"} data-testid="worklog-board-add" disabled={full} onClick={session.add}>
          <IconPlus />
          {d.add}
        </Button>
        {full ? (
          <span className={`${styles.muted} t-meta`} data-testid="worklog-board-full">
            {d.full(MAX_ENTRIES_PER_DAY)}
          </span>
        ) : null}
      </div>

      <div className={styles.stick}>
        <div role="alert" className={styles.live}>
          {board.conflict !== null ? (
            <Notice
              variant="warning"
              flush
              testId="worklog-board-conflict"
              title={copy.board.conflict.title}
              {...(board.conflict.version !== null ? { "data-current-version": String(board.conflict.version) } : {})}
              actions={
                <Button variant="secondary" data-testid="worklog-board-reload" disabled={reloading} {...(reloading ? { "aria-busy": true } : {})} onClick={onReload}>
                  <IconRetry />
                  {copy.board.conflict.reload}
                </Button>
              }
            >
              <p>{copy.board.conflict.body(board.conflict.version ?? 0)}</p>
            </Notice>
          ) : null}
        </div>
        {autoLine}
        <DraftSaveBar
          status={status}
          log={log}
          logWaiting={state.want === "log"}
          logButtonRef={logButtonRef}
          onLog={onLog}
          onGoRow={session.goToProblem}
          onRetry={session.retry}
          onUndo={session.undo}
        />
      </div>

      {/* Chữ tình trạng không nằm trong vùng đọc tự động: chỉ đọc lỗi lưu, lưu được sau lỗi, xoá và hoàn tác. */}
      <div role="alert" className="sr-only">
        {status.alert}
      </div>
      <div role="status" className="sr-only">
        {announce === null ? null : <span key={announce.seq}>{announcementText(announce)}</span>}
      </div>
      <div role="status" className="sr-only" data-testid="worklog-board-title-status">
        {titles.status}
      </div>
    </form>
  );
}

/** Đặt focus theo yêu cầu của bộ điều phối (mở, đóng, xoá, hoàn tác, dòng sai). */
function useSessionFocus(formRef: RefObject<HTMLFormElement>, focus: SessionState["focus"]) {
  const done = useRef(focus?.seq);
  useLayoutEffect(() => {
    if (focus === null || focus.seq === done.current) return;
    done.current = focus.seq;
    const { target } = focus;
    const row = target.field === "add" ? null : formRef.current?.querySelector<HTMLElement>(`[data-row-key="${target.key}"]`);
    const testId = target.field === "add" ? "worklog-board-add" : `worklog-board-entry-${target.field === "pen" ? "edit" : target.field === "ref" ? "ticket" : target.field}`;
    const el = (row ?? formRef.current)?.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    el?.focus({ preventScroll: true });
    if (focus.reveal) (row ?? el)?.scrollIntoView({ block: "nearest" });
  }, [focus, formRef]);
}

/** Mở dòng phía dưới trong lúc dòng phía trên đang đóng: giữ dòng vừa bấm đứng yên. */
function useRowAnchor(formRef: RefObject<HTMLFormElement>, openKey: string | null) {
  const pending = useRef<{ readonly key: string; readonly top: number } | null>(null);
  useLayoutEffect(() => {
    const wanted = pending.current;
    pending.current = null;
    if (wanted === null || wanted.key !== openKey) return;
    const el = formRef.current?.querySelector<HTMLElement>(`[data-row-key="${wanted.key}"]`);
    if (el === null || el === undefined) return;
    holdTop(el, wanted.top);
    if (reducedMotion()) el.scrollIntoView({ block: "nearest" });
  }, [openKey, formRef]);
  return (key: string, el: HTMLElement) => {
    const open = formRef.current?.querySelector<HTMLElement>('[data-mode="edit"]');
    const above = open !== null && open !== undefined && open !== el && (open.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    pending.current = above ? { key, top: el.getBoundingClientRect().top } : null;
  };
}
