import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useViewerName } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconRetry } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout } from "../../../../shared/ui/PageLayout.tsx";
import { LeaveGuard } from "../../shared/LeaveGuard.tsx";
import { WorklogTrail } from "../../shared/WorklogTrail.tsx";
import { appRunOf, AutoLogHint, BoardAutoLog, onUndoFinished, undoKeyOf, useBoardAutoLog } from "../auto-log/index.ts";
import { dayCopy, formatWorklogDuration, pastPendingDate, PendingDraftsBar, pendingDraftsQueryKey, usePendingDrafts } from "../day/index.ts";
import { useWorklogReminder, worklogReminderQueryKey } from "../reminder/index.ts";
import { draftDayQueryKey, postConfirmNotLogged, type DraftDayRead, type DraftEntryDto, type TurnError } from "./api.ts";
import { BoardMoveDialog, type BoardMoveResult } from "./BoardMoveDialog.tsx";
import { SINGLE_COLUMN_QUERY, takeBoardFocus } from "./board-focus.ts";
import { boardNav, boardProblem, boardTotalView, chatFocusDate } from "./board-logic.ts";
import { chatTextStore } from "./chat-text-store.ts";
import { confirmErrorText, copy } from "./chat-copy.ts";
import { aiNoticeView, canSend, composerLocked, countView, turnErrorView, type AiNoticeReason, type TurnErrorView } from "./chat-logic.ts";
import { ChatPanel } from "./ChatPanel.tsx";
import { DraftBoard } from "./DraftBoard.tsx";
import { DraftForm } from "./DraftForm.tsx";
import { entryIdOf, type SessionState } from "./draft-session.ts";
import { dropEditRequest, readEditRequest, type EditTarget } from "./edit-request.ts";
import { boardLogView, lastDays, opensLogDialog } from "./log-batch-logic.ts";
import { LogBatchDialog, type MovedDrafts } from "./LogBatchDialog.tsx";
import { checksAfterPreview, checksAfterResult, forgetUncertain, jiraWarnDates, NO_CHECKS, uncertainAfterResult, type LineChecks, type UncertainLines } from "./line-check.ts";
import { boardMoveView, dayName, moveTodayOf } from "./move-day-logic.ts";
import type { MoveLineView } from "./MoveDayPanel.tsx";
import { filledRows } from "./save-status.ts";
import { useChat } from "./use-chat.ts";
import { useBoardLogged, useDraftBoard } from "./use-draft-board.ts";
import { titlesSettled } from "./ticket-titles.ts";
import { useTicketTitles } from "./use-ticket-titles.ts";
import styles from "./WorklogChatPage.module.css";

const route = getRouteApi("/worklog-assistant/chat");

/** 206: dòng lỗi làm cả ngày chưa lưu được (chỉ sau khi lần lưu đã báo). */
function unsavedRowOf(state: SessionState | null): number | null {
  if (state === null || state.failure?.kind !== "problem") return null;
  const problem = boardProblem(state.board);
  return problem?.kind === "rows" ? problem.no : null;
}

/** Hộp log đang mở: ngày gửi cho preview, và mở từ đâu để trả focus khi đóng. */
interface LogDialogRequest {
  readonly dates: readonly string[];
  readonly from: "board" | "chat" | "pending";
}

/**
 * `/worklog-assistant/chat?date=` (095 D-12, UI-1): cột Chat + cột Bảng ngày (Đã log + Nháp). `?date=` giữ nguyên văn (server quyết), vắng
 * = hôm nay của server (`today` của query nhắc 092, cùng query với banner của shell: không thêm request). Trang không dùng đồng hồ hay múi
 * giờ của trình duyệt. Mở trang / đổi ngày đọc Jira đúng một lần (khối Đã log); lượt chat do server đọc, web không đọc lại.
 * 096: hộp log lên Jira mở từ nút "Log ngày này lên Jira" (`[ngày đang xem]`) hoặc ngay khi lượt chat trả tin `log_request` (31 ngày tới hôm
 * nay của server); có response của lô thì làm mới nháp các ngày, đọc lại khối Đã log đúng một lần và invalidate query nhắc.
 */
export function WorklogChatPage() {
  const raw = route.useSearch().date;
  const urlDate = raw === undefined ? undefined : String(raw);
  const navigate = useNavigate();
  const reminder = useWorklogReminder();
  const boardDate = urlDate ?? reminder.data?.today ?? null;

  const { query: chatQuery, send, sending: pending, startNew } = useChat();
  const board = useDraftBoard(boardDate);
  const logged = useBoardLogged(boardDate);
  const { session } = board;
  // Đọc lúc câu trả lời về, không phải lúc bấm Gửi: người dùng có thể đã sửa bảng trong khi AI soạn.
  const boardDirtyRef = useRef(false);
  boardDirtyRef.current = board.dirty;
  /** Còn chữ chưa lưu hay đang mở một dòng: lượt chat trả lời không được đổi ngày. */
  const boardBusyRef = useRef(false);
  boardBusyRef.current = board.dirty || (board.state !== null && board.state.openKey !== null);
  /** Lưu rồi mới làm tiếp (201); `false` = không lưu được. */
  const saveFirst = (want: "log" | "move" | null = null, waitTicket = false): Promise<boolean> => (board.state === null ? Promise.resolve(true) : session.flush(want, true, waitTicket));
  // Đang chờ AI thì hoãn tự lưu.
  useLayoutEffect(() => session.setChatPending(pending), [session, pending]);

  const username = useViewerName();
  // 192: câu đang gõ còn khi rời trang rồi quay lại (trong phiên của tab).
  const [text, setTextState] = useState(() => chatTextStore.read(username));
  const setText = (value: string) => {
    chatTextStore.write(username, value);
    setTextState(value);
  };
  useEffect(() => chatTextStore.onSent((sent) => setTextState((now) => (now === sent ? "" : now))), []);
  // Hộp log ghi lên Jira theo nháp đã lưu: còn chữ chưa lưu thì lưu xong mới mở.
  const openLog = async (request: LogDialogRequest) => {
    // "Log đi" từ chat không làm rời ô nào: đang gõ dở mã thì đợi.
    if (await saveFirst("log", request.from === "chat")) setLogDialog(request);
  };
  const openChatLog = (today: string) => void openLog({ dates: lastDays(today), from: "chat" });
  const [turnError, setTurnError] = useState<TurnErrorView | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [logDialog, setLogDialog] = useState<LogDialogRequest | null>(null);
  const boardLogRef = useRef<HTMLSpanElement>(null);
  // 192: lý do của lần kiểm gần nhất, còn trên bảng nháp sau khi đóng hộp (chỉ trong trang này).
  // "Sửa dòng này" từ hộp log của trang ngày: mang theo ô cần sửa và lý do.
  const [editRequest] = useState(() => readEditRequest(window.history.state));
  useEffect(() => dropEditRequest(window.history), []);
  const [checks, setChecks] = useState<LineChecks>(() => (editRequest === null ? NO_CHECKS : new Map(editRequest.checks)));
  // 203: dòng "không rõ đã ghi chưa" còn nhắc sau các lần kiểm sau đó (AC-10).
  const [uncertain, setUncertain] = useState<UncertainLines>(() => new Map(editRequest?.uncertain ?? []));
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const rereadLogged = useCallback(() => logged.retry(), [logged.retry]);
  // 207: hoàn tác xong lúc đang ở bảng thì khối "Đã log trên Jira" (query tắt) phải đọc lại, không thì đếm đôi với dòng vừa về nháp.
  useEffect(() => onUndoFinished(logged.rereadAfter), [logged.rereadAfter]);
  const client = useQueryClient();
  const serverToday = board.read?.kind === "ok" ? board.read.day.today : (reminder.data?.today ?? null);
  // "Log đi" tới khi chưa biết hôm nay của server: nhớ yêu cầu và mở hộp ngay khi biết (không bỏ qua lặng lẽ).
  const [logRequested, setLogRequested] = useState(false);
  useEffect(() => {
    if (!logRequested || serverToday === null) return;
    setLogRequested(false);
    openChatLog(serverToday);
  }, [logRequested, serverToday]);

  const chat = chatQuery.data ?? null;
  const loadState = chat !== null ? "ready" : chatQuery.isError ? "error" : "loading";
  const ai = chat?.ai ?? null;

  const notice: AiNoticeReason | null = ai !== null && ai !== "ready" ? ai : turnError?.kind === "notice" ? turnError.reason : null;
  const errorLine = turnError?.kind === "error" ? turnError : null;
  const sendEnabled = canSend({ ai, pending, hasBoardDate: boardDate !== null, text });

  const goTo = (date: string) => void navigate({ to: "/worklog-assistant/chat", search: { date } });
  // Đổi ngày (nút, link trong trang): lưu xong mới đổi, không lưu được thì ở lại. Back/forward do `LeaveGuard` lo.
  useBlocker({
    shouldBlockFn: ({ current, next, action }) => {
      if ((action !== "PUSH" && action !== "REPLACE") || !boardDirtyRef.current) return false;
      if (current.pathname !== next.pathname || JSON.stringify(current.search) === JSON.stringify(next.search)) return false;
      return session.flush(null).then((saved) => !saved);
    },
    enableBeforeUnload: false,
  });

  // Bấm Gửi hai lần trong lúc đang lưu nháp chỉ gửi một lần.
  const sendingRef = useRef(false);
  const onSend = async () => {
    if (boardDate === null || sendingRef.current) return;
    sendingRef.current = true;
    const saved = await saveFirst().finally(() => (sendingRef.current = false));
    if (!saved) return;
    setTurnError(null);
    send.mutate(
      { text, boardDate },
      {
        onSuccess: (outcome) => {
          if (outcome.ok) {
            const focus = chatFocusDate(outcome.focusDate, boardDate, boardBusyRef.current);
            if (focus !== null) goTo(focus);
            if (opensLogDialog(outcome.messages)) {
              if (serverToday !== null) openChatLog(serverToday);
              else setLogRequested(true);
            }
            return;
          }
          const failure: TurnError = outcome.failure;
          // Nháp đổi ở nơi khác trong lúc AI soạn: đọc lại nháp ngày đang xem (bảng còn chữ chưa lưu thì giữ nguyên, lưu sẽ gặp 409).
          if (failure.error === "draft_changed") board.retry();
          setTurnError(turnErrorView(failure));
        },
        onError: () => setTurnError(turnErrorView({ error: "app_error" })),
      },
    );
  };

  const onConfirmNew = () =>
    startNew.mutate(undefined, {
      onSuccess: (ok) => {
        if (ok) {
          setNewOpen(false);
          setTurnError(null);
        }
      },
    });

  const closeLog = () => {
    const from = logDialog?.from;
    setLogDialog(null);
    // Trả focus sau khi hộp rời DOM: về nút log (bảng) hoặc ô soạn (chat).
    setTimeout(() => {
      const pendingLog = from === "pending" ? document.querySelector<HTMLElement>('[data-testid="worklog-pending-log"]') : null;
      if (pendingLog !== null) pendingLog.focus();
      else if (from === "board" || from === "pending") boardLogRef.current?.querySelector("button")?.focus();
      else if (from === "chat") chatInputRef.current?.focus();
    }, 0);
  };

  // 192: "Sửa dòng này" ở hộp log: đóng hộp, về đúng ngày, rồi mở dòng và focus đúng ô khi dòng đã hiện.
  const [target, setTarget] = useState<EditTarget | null>(editRequest?.target ?? null);
  const onEditLine = (next: EditTarget) => {
    setLogDialog(null);
    setTarget(next);
    if (next.date !== boardDate) goTo(next.date);
  };
  // `reveal` đổi store ngay (đồng bộ), render lại trước khi `setTarget(null)` kịp áp: ref chặn làm lần hai.
  const revealed = useRef<EditTarget | null>(null);
  useEffect(() => {
    if (target === null || revealed.current === target || logDialog !== null || boardDate !== target.date || board.state === null) return;
    const row = board.state.board.rows.find((r) => r.id === target.entryId);
    if (row === undefined && board.fetching) return;
    revealed.current = target;
    setTarget(null);
    if (row !== undefined) session.reveal(row.key, target.field);
  }, [target, logDialog, boardDate, board.state, board.fetching, session]);

  // 192: vào bằng "Sửa nháp" ở màn một cột thì tới khối Nháp; khối Đã log về sau thì căn lại, trừ khi người dùng đã đi chỗ khác.
  const [toDraft, setToDraft] = useState(false);
  useEffect(() => {
    if (takeBoardFocus(window.history) && window.matchMedia(SINGLE_COLUMN_QUERY).matches) setToDraft(true);
  }, []);
  const draftShown = board.state !== null && chat !== null;
  const loggedShown = logged.read !== undefined && !logged.fetching;
  const draftFocused = useRef(false);
  useEffect(() => {
    if (!toDraft || !draftShown) return;
    const heading = document.querySelector<HTMLElement>('[data-testid="worklog-board-draft"] h3');
    if (heading === null) return;
    if (!draftFocused.current || document.activeElement === heading) {
      heading.scrollIntoView({ block: "start" });
      heading.focus({ preventScroll: true });
    }
    draftFocused.current = true;
    if (loggedShown) setToDraft(false);
  }, [toDraft, draftShown, loggedShown]);

  const base = board.state?.board.base ?? null;
  const titles = useTicketTitles({ date: boardDate, base, logged: logged.read, loggedFetching: logged.fetching, onNeedsReentry: rereadLogged });
  const lines = board.state === null ? 0 : filledRows(board.state.board);

  // 205: nhìn trước chỉ đọc Jira sau khi bảng đã đọc xong title ticket và worklog của ngày, để không tốn thêm lượt đọc.
  const jiraRead = base !== null && logged.read !== undefined && !logged.fetching && titlesSettled(titles.snapshot, titles.keys);
  const auto = useBoardAutoLog({
    date: boardDate,
    version: base?.version ?? null,
    settled: jiraRead,
    save: () => (board.state === null ? Promise.resolve(true) : session.flush(null, true, false, true)),
    waitingBatch: () => session.get().waitingBatch,
    unsavedRow: unsavedRowOf(board.state),
    mark: session.mark,
    reread: (date) => client.refetchQueries({ queryKey: draftDayQueryKey(date), exact: true }),
  });
  // 206: app tự log lúc bảng mở (tín hiệu làm nhìn trước đọc lại): đọc lại nháp; có kết quả mới thì đọc lại khối Đã log đúng một lần.
  const seenRun = useRef<{ readonly date: string; readonly run: string | null } | null>(null);
  const baseVersion = useRef<number | null>(null);
  baseVersion.current = board.state?.board.base?.version ?? null;
  useEffect(() => {
    const preview = auto.preview;
    if (preview === null || preview.date !== boardDate) return;
    const appRun = appRunOf(preview);
    session.noteAppRun(preview.date, appRun);
    const run = appRun === null || appRun === "running" ? appRun : appRun.run;
    const before = seenRun.current;
    seenRun.current = { date: preview.date, run };
    if (run === null) return;
    const changed = before !== null && before.date === preview.date && before.run !== run;
    // Lần log xong trước khi nhìn trước đầu tiên về: form còn ở bản cũ hơn thì cũng đọc lại.
    const behind = baseVersion.current !== null && preview.version > baseVersion.current;
    if (!changed && !behind) return;
    void client.invalidateQueries({ queryKey: draftDayQueryKey(preview.date), exact: true });
    void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
    if (changed && run !== "running") logged.retry();
  }, [auto.preview, boardDate, session, client, logged.retry]);

  // 207: hoàn tác ở tab khác chỉ thấy được qua số đã hoàn tác, chưa rõ của nhìn trước: đổi thì khối "Đã log trên Jira" đã cũ.
  const seenUndo = useRef<{ readonly date: string; readonly key: string } | null>(null);
  useEffect(() => {
    const preview = auto.preview;
    if (preview === null || preview.date !== boardDate || preview.result === undefined) return;
    const before = seenUndo.current;
    const key = undoKeyOf(preview.result);
    seenUndo.current = { date: preview.date, key };
    if (before !== null && before.date === preview.date && before.key !== key) logged.rereadAfter();
  }, [auto.preview, boardDate, logged.rereadAfter]);

  // 206: "Chưa có, giữ để log".
  const [confirming, setConfirming] = useState<{ readonly key: string; readonly error: string | null } | null>(null);
  useEffect(() => setConfirming(null), [boardDate]);
  const onNotLogged = async (key: string) => {
    if (boardDate === null) return;
    setConfirming({ key, error: null });
    const fail = (kind: "batch" | "changed" | "failed") => setConfirming({ key, error: confirmErrorText(kind) });
    // Dòng vừa "Hoàn tác" chưa có id: lưu trước.
    if (!(await saveFirst())) return fail("failed");
    const id = entryIdOf(session.get(), key);
    if (id === null) return fail("failed");
    const outcome = await postConfirmNotLogged(boardDate, [id]);
    if (outcome !== "failed") void client.invalidateQueries({ queryKey: draftDayQueryKey(boardDate), exact: true });
    if (outcome !== "ok") return fail(outcome);
    session.confirmed([id]);
    setChecks((previous) => forgetUncertain(previous, id));
    setUncertain((previous) => new Map([...previous].filter(([entry]) => entry !== id)));
    setConfirming(null);
    auto.changed();
  };
  const dayIds = () => session.get().board.rows.flatMap((r) => (r.id === null ? [] : [r.id]));
  const onHold = (key: string, held: boolean) =>
    void auto.hold(() => {
      const id = entryIdOf(session.get(), key);
      return id === null ? [] : [id];
    }, held);
  // Khung bật tại chỗ gắn với ngày đang mở.
  const [enableFor, setEnableFor] = useState<string | null>(null);
  // Đổi ngày hay đóng khung thì bỏ câu "Chưa bật được".
  useEffect(() => setEnableFor(null), [boardDate]);
  const autoEnabled = auto.schedule?.enabled === true;
  useEffect(() => {
    if (autoEnabled) setEnableFor(null);
  }, [autoEnabled]);
  const pendingDrafts = usePendingDrafts();
  const hinted = auto.schedule?.hintAvailable === true && pastPendingDate(pendingDrafts.data) !== null;

  const refreshAfterBatch = (dates: readonly string[]) => {
    // Đã gửi lô lên Jira: câu "đã chuyển" của bảng không còn đúng.
    setBoardMoved(null);
    for (const day of dates) void client.invalidateQueries({ queryKey: draftDayQueryKey(day), exact: true });
    logged.retry();
    void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
    void client.invalidateQueries({ queryKey: worklogReminderQueryKey, exact: true });
  };

  // 203: chuyển ngày không gọi Jira, nên chỉ đọc lại nháp và nhắc còn nháp.
  const refreshDrafts = (dates: readonly string[]) => {
    for (const day of dates) void client.invalidateQueries({ queryKey: draftDayQueryKey(day), exact: true });
    void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
    void client.invalidateQueries({ queryKey: worklogReminderQueryKey, exact: true });
  };
  const onMovedInLog = ({ changedDates, wholeDay }: MovedDrafts) => {
    refreshDrafts(changedDates);
    if (mounted.current && wholeDay !== null && wholeDay.from === boardDateRef.current && !boardDirtyRef.current) goTo(wholeDay.to);
  };

  // 203: chuyển ngày ở bảng.
  // "Hôm nay" lấy bản mới nhất: tab mở qua nửa đêm không được gọi ngày cũ là hôm nay.
  const moveToday = moveTodayOf({ read: board.read?.kind === "ok" ? board.read.day.today : null, reminder: reminder.data?.today, base: base?.today });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Trả lời của lần chuyển về sau: đọc ngày đang xem lúc đó, không phải lúc bấm.
  const boardDateRef = useRef(boardDate);
  boardDateRef.current = boardDate;
  const [boardMove, setBoardMove] = useState<{ readonly from: string; readonly lines: readonly MoveLineView[]; readonly initialIds: readonly number[] } | null>(null);
  const [boardMoved, setBoardMoved] = useState<{ readonly count: number; readonly from: string; readonly to: string; readonly whole: boolean; readonly today: string } | null>(null);
  const [focusDraft, setFocusDraft] = useState(false);
  const moveTrigger = useRef<HTMLElement | null>(null);
  const movedOn = boardMoved === null ? null : boardMoved.whole ? boardMoved.to : boardMoved.from;
  // Câu báo chỉ ở ngày nó nói tới: rời ngày đó rồi thì bỏ.
  const movedSeen = useRef(false);
  useEffect(() => {
    if (movedOn === null) movedSeen.current = false;
    else if (boardDate === movedOn) movedSeen.current = true;
    else if (movedSeen.current) setBoardMoved(null);
  }, [boardDate, movedOn]);
  useEffect(() => {
    if (!focusDraft || board.state === null || (movedOn !== null && boardDate !== movedOn)) return;
    setFocusDraft(false);
    document.querySelector<HTMLElement>('[data-testid="worklog-board-draft"] h3')?.focus();
  }, [focusDraft, board.state, boardDate, movedOn]);

  const moveLines = (from: string, entries: readonly DraftEntryDto[]): MoveLineView[] => {
    const warned = jiraWarnDates(checks, uncertain, from);
    return entries.map((e) => ({
      entryId: e.id,
      ticket: e.logTicket ?? copy.logBatch.empty,
      duration: e.durationMinutes === null ? copy.logBatch.empty : formatWorklogDuration(e.durationMinutes * 60),
      description: e.description,
      jiraDates: warned.get(e.id) ?? [],
    }));
  };
  const openBoardMove = async (key?: string) => {
    moveTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Lưu trước: hộp chuyển ngày làm việc trên nháp đã lưu (dòng mới có id sau lần lưu này).
    if (!(await saveFirst("move"))) return;
    const saved = session.get().board.base;
    if (saved === null) return;
    const entryId = key === undefined ? null : entryIdOf(session.get(), key);
    setBoardMoved(null);
    // Đọc lại (rẻ, chỉ DB) để "hôm nay" của màn chọn là của lúc này.
    board.retry();
    setBoardMove({ from: saved.date, lines: moveLines(saved.date, saved.entries), initialIds: entryId === null ? saved.entries.map((e) => e.id) : [entryId] });
  };
  const rereadMoveSource = async (from: string): Promise<MoveLineView[] | null> => {
    const queryKey = draftDayQueryKey(from);
    await client.refetchQueries({ queryKey, exact: true });
    void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
    const read = client.getQueryData<DraftDayRead>(queryKey);
    return read?.kind === "ok" ? moveLines(from, read.day.entries) : null;
  };
  const closeBoardMove = () => {
    setBoardMove(null);
    setTimeout(() => moveTrigger.current?.focus(), 0);
  };
  const onBoardMoved = ({ count, to, whole, changedDates }: BoardMoveResult) => {
    if (boardMove === null || moveToday === null) return;
    refreshDrafts(changedDates);
    setBoardMoved({ count, from: boardMove.from, to, whole, today: moveToday });
    setBoardMove(null);
    // Đã rời ngày nguồn (Back) trong lúc chờ thì ở yên chỗ người dùng đang xem, như đường trong hộp.
    if (!mounted.current || boardDateRef.current !== boardMove.from) return;
    if (whole && !boardDirtyRef.current) goTo(to);
    setFocusDraft(true);
  };
  const onBoardReload = (dates: readonly string[]) => {
    refreshDrafts(dates);
    setBoardMove(null);
    setFocusDraft(true);
  };

  let movedNotice = null;
  if (boardMoved !== null && boardDate === movedOn) {
    const { count, from, to, whole, today } = boardMoved;
    movedNotice = (
      <Notice variant="success" flush testId="worklog-board-moved">
        <p>
          {whole ? (
            copy.move.movedAll(count, dayName(from, today))
          ) : (
            <>
              {copy.move.movedSomeLead(count)}
              <Link to="/worklog-assistant/chat" search={{ date: to }} className={styles.link} data-testid="worklog-board-moved-link">
                {dayName(to, today)}
              </Link>
              .
            </>
          )}
        </p>
      </Notice>
    );
  }

  const logView = boardLogView({ lines, chatPending: pending });

  const nav = boardNav({ date: boardDate, today: board.read?.kind === "ok" ? board.read.day.today : null });
  const loggedSeconds = logged.read?.kind === "ok" && !logged.fetching ? logged.read.day.totalSeconds : null;
  const total = board.state !== null ? boardTotalView(board.state.board.rows, loggedSeconds) : null;

  let draftBlock;
  if (board.state !== null) {
    draftBlock = (
      <DraftForm
        state={board.state}
        session={session}
        checks={checks}
        titles={titles}
        reloading={board.reloading}
        onReload={() => void board.reload()}
        log={logView}
        move={boardMoveView({ lines, chatPending: pending })}
        onMove={(key) => void openBoardMove(key)}
        moved={movedNotice}
        logButtonRef={boardLogRef}
        auto={auto}
        onHold={onHold}
        onNotLogged={(key) => void onNotLogged(key)}
        confirming={confirming}
        autoLine={
          <BoardAutoLog
            key={boardDate ?? ""}
            auto={auto}
            enableOpen={enableFor !== null && enableFor === boardDate}
            onEnableOpen={(open) => {
              if (!open) auto.resetEnable();
              setEnableFor(open ? boardDate : null);
            }}
            hinted={hinted}
            dayIds={dayIds}
          />
        }
        onLog={() => {
          if (boardDate !== null) void openLog({ dates: [boardDate], from: "board" });
        }}
      />
    );
  } else if (board.read?.kind === "invalid_date") {
    draftBlock = (
      <Notice
        variant="warning"
        role="note"
        flush
        testId="worklog-board-invalid"
        title={copy.board.invalid.title}
        actions={
          <Link to="/worklog-assistant/chat" search={{}} className={`${styles.link} t-ui`} data-testid="worklog-board-back-today">
            {copy.board.invalid.backToday}
          </Link>
        }
      >
        <p>{copy.board.invalid.body}</p>
      </Notice>
    );
  } else if (board.read?.kind === "app_error" || board.isError || (boardDate === null && reminder.isError)) {
    draftBlock = (
      <Notice
        variant="error"
        role="alert"
        flush
        testId="worklog-board-error"
        title={copy.board.loadError.title}
        actions={
          <Button variant="secondary" data-testid="worklog-board-retry" onClick={() => (boardDate === null ? void reminder.refetch() : board.retry())}>
            <IconRetry />
            {copy.board.loadError.retry}
          </Button>
        }
      >
        <p>{copy.board.loadError.body}</p>
      </Notice>
    );
  } else {
    draftBlock = (
      <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-board-loading">
        {copy.board.loading}
      </p>
    );
  }

  return (
    <PageLayout
      topbar={<WorklogTrail parent={dayCopy.title} to="/worklog-assistant/day" search={boardDate === null ? {} : { date: boardDate }} title={copy.title} />}
      data-testid="worklog-chat"
      data-state={loadState}
      {...(boardDate !== null ? { "data-date": boardDate } : {})}
    >
      <div className={styles.grid}>
        <ChatPanel
          chat={chat}
          loadState={loadState}
          onRetry={() => void chatQuery.refetch()}
          notice={notice === null ? null : aiNoticeView(notice)}
          turnError={errorLine}
          text={text}
          count={countView(text)}
          locked={composerLocked(ai, pending)}
          sendEnabled={sendEnabled}
          pending={pending}
          newDialogOpen={newOpen}
          startingNew={startNew.isPending}
          onTextChange={setText}
          onSend={() => void onSend()}
          onOpenNew={() => setNewOpen(true)}
          onCancelNew={() => setNewOpen(false)}
          onConfirmNew={onConfirmNew}
          inputRef={chatInputRef}
        />
        <DraftBoard date={boardDate} nav={nav} onGo={goTo} total={total} logged={logged.read} loggedFetching={logged.fetching} onLoggedRetry={logged.retry}>
          <PendingDraftsBar
            page="/worklog-assistant/chat"
            currentDate={boardDate}
            disabled={pending}
            onLog={(dates) => void openLog({ dates, from: "pending" })}
            extra={hinted ? (alone) => <AutoLogHint date={alone} onEnable={() => setEnableFor(boardDate)} /> : undefined}
          />
          {draftBlock}
        </DraftBoard>
      </div>
      <LeaveGuard dirty={board.dirty} trySave={() => session.flush(null, false)} />
      {boardMove !== null && moveToday !== null ? (
        <BoardMoveDialog
          from={boardMove.from}
          today={moveToday}
          lines={boardMove.lines}
          initialIds={boardMove.initialIds}
          reread={() => rereadMoveSource(boardMove.from)}
          onMoved={onBoardMoved}
          onReload={onBoardReload}
          onClose={closeBoardMove}
        />
      ) : null}
      {logDialog !== null ? (
        <LogBatchDialog
          dates={logDialog.dates}
          uncertain={uncertain}
          onEditLine={onEditLine}
          onClose={closeLog}
          onRefresh={refreshAfterBatch}
          onChecked={(preview) => {
            titles.seedPreview(preview);
            setChecks((previous) => checksAfterPreview(previous, preview));
          }}
          onLogged={(sent, result) => {
            setChecks((previous) => checksAfterResult(previous, sent, result));
            setUncertain((previous) => uncertainAfterResult(previous, result));
          }}
          onMoved={onMovedInLog}
        />
      ) : null}
    </PageLayout>
  );
}
