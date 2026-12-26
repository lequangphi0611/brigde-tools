import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useViewerName } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconRetry } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout } from "../../../../shared/ui/PageLayout.tsx";
import { LeaveGuard } from "../../shared/LeaveGuard.tsx";
import { WorklogTrail } from "../../shared/WorklogTrail.tsx";
import { dayCopy, PendingDraftsBar, pendingDraftsQueryKey } from "../day/index.ts";
import { useWorklogReminder, worklogReminderQueryKey } from "../reminder/index.ts";
import { draftDayQueryKey, type TurnError } from "./api.ts";
import { SINGLE_COLUMN_QUERY, takeBoardFocus } from "./board-focus.ts";
import { boardNav, boardTotalView, chatFocusDate } from "./board-logic.ts";
import { chatTextStore } from "./chat-text-store.ts";
import { copy } from "./chat-copy.ts";
import { aiNoticeView, canSend, composerLocked, countView, turnErrorView, type AiNoticeReason, type TurnErrorView } from "./chat-logic.ts";
import { ChatPanel } from "./ChatPanel.tsx";
import { DraftBoard } from "./DraftBoard.tsx";
import { DraftForm } from "./DraftForm.tsx";
import { dropEditRequest, readEditRequest, type EditTarget } from "./edit-request.ts";
import { boardLogView, lastDays, opensLogDialog } from "./log-batch-logic.ts";
import { LogBatchDialog } from "./LogBatchDialog.tsx";
import { checksAfterPreview, checksAfterResult, NO_CHECKS, type LineChecks } from "./line-check.ts";
import { useChat } from "./use-chat.ts";
import { useBoardLogged, useDraftBoard } from "./use-draft-board.ts";
import styles from "./WorklogChatPage.module.css";

const route = getRouteApi("/worklog-assistant/chat");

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
  // Đọc lúc câu trả lời về, không phải lúc bấm Gửi: người dùng có thể đã sửa bảng trong khi AI soạn.
  const boardDirtyRef = useRef(false);
  boardDirtyRef.current = board.dirty;

  const username = useViewerName();
  // 192: câu đang gõ còn khi rời trang rồi quay lại (trong phiên của tab).
  const [text, setTextState] = useState(() => chatTextStore.read(username));
  const setText = (value: string) => {
    chatTextStore.write(username, value);
    setTextState(value);
  };
  useEffect(() => chatTextStore.onSent((sent) => setTextState((now) => (now === sent ? "" : now))), []);
  // 192: AI bảo "log đi" lúc bảng còn thay đổi chưa lưu: không mở hộp (sẽ ghi bản cũ lên Jira).
  const [logBlocked, setLogBlocked] = useState(false);
  if (logBlocked && !board.dirty) setLogBlocked(false);
  const openChatLog = (today: string) => {
    if (boardDirtyRef.current) setLogBlocked(true);
    else setLogDialog({ dates: lastDays(today), from: "chat" });
  };
  const [turnError, setTurnError] = useState<TurnErrorView | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [logDialog, setLogDialog] = useState<LogDialogRequest | null>(null);
  const boardLogRef = useRef<HTMLSpanElement>(null);
  // 192: lý do của lần kiểm gần nhất, còn trên bảng nháp sau khi đóng hộp (chỉ trong trang này).
  // "Sửa dòng này" từ hộp log của trang ngày: mang theo ô cần sửa và lý do.
  const [editRequest] = useState(() => readEditRequest(window.history.state));
  useEffect(() => dropEditRequest(window.history), []);
  const [checks, setChecks] = useState<LineChecks>(() => (editRequest === null ? NO_CHECKS : new Map(editRequest.checks)));
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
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
  const sendEnabled = canSend({ ai, pending, boardDirty: board.dirty, hasBoardDate: boardDate !== null, text });

  const goTo = (date: string) => void navigate({ to: "/worklog-assistant/chat", search: { date } });

  const onSend = () => {
    if (boardDate === null) return;
    setTurnError(null);
    send.mutate(
      { text, boardDate },
      {
        onSuccess: (outcome) => {
          if (outcome.ok) {
            const focus = chatFocusDate(outcome.focusDate, boardDate, boardDirtyRef.current);
            if (focus !== null) goTo(focus);
            if (opensLogDialog(outcome.messages)) {
              if (serverToday !== null) openChatLog(serverToday);
              else setLogRequested(true);
            }
            return;
          }
          const failure: TurnError = outcome.failure;
          // Nháp đổi ở nơi khác trong lúc AI soạn: đọc lại nháp ngày đang xem (bảng sạch vì "Gửi" bị chặn khi bẩn).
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

  // 192: "Sửa dòng này" ở hộp log: đóng hộp, về đúng ngày, rồi focus đúng ô khi dòng đã hiện.
  const [target, setTarget] = useState<EditTarget | null>(editRequest?.target ?? null);
  const onEditLine = (next: EditTarget) => {
    setLogDialog(null);
    setTarget(next);
    if (next.date !== boardDate) goTo(next.date);
  };
  useEffect(() => {
    if (target === null || logDialog !== null || boardDate !== target.date || board.state === null) return;
    const field = document.querySelector<HTMLElement>(
      `[data-testid="worklog-board-entry"][data-entry-id="${target.entryId}"] [data-testid="worklog-board-entry-${target.field}"]`,
    );
    if (field === null && board.fetching) return;
    setTarget(null);
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
  }, [target, logDialog, boardDate, board.state, board.fetching]);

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

  const refreshAfterBatch = (dates: readonly string[]) => {
    for (const day of dates) void client.invalidateQueries({ queryKey: draftDayQueryKey(day), exact: true });
    logged.retry();
    void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
    void client.invalidateQueries({ queryKey: worklogReminderQueryKey, exact: true });
  };

  const logView = boardLogView({ savedEntries: board.state?.base?.entries.length ?? 0, dirty: board.dirty, chatPending: pending });

  const nav = boardNav({ date: boardDate, today: board.read?.kind === "ok" ? board.read.day.today : null, dirty: board.dirty });
  const loggedSeconds = logged.read?.kind === "ok" && !logged.fetching ? logged.read.day.totalSeconds : null;
  const total = board.state !== null ? boardTotalView(board.state.rows, loggedSeconds) : null;

  let draftBlock;
  if (board.state !== null) {
    draftBlock = (
      <DraftForm
        state={board.state}
        dirty={board.dirty}
        checks={checks}
        saving={board.saving}
        reloading={board.reloading}
        onEdit={board.edit}
        onBlurDuration={board.blurDuration}
        onAdd={board.add}
        onRemove={board.remove}
        onSave={board.submit}
        onDiscard={board.discard}
        onUndoDiscard={board.undoDiscard}
        onReload={() => void board.reload()}
        log={logView}
        logButtonRef={boardLogRef}
        onLog={() => {
          if (boardDate !== null) setLogDialog({ dates: [boardDate], from: "board" });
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
          boardDirty={board.dirty}
          logBlocked={logBlocked}
          newDialogOpen={newOpen}
          startingNew={startNew.isPending}
          onTextChange={setText}
          onSend={onSend}
          onOpenNew={() => setNewOpen(true)}
          onCancelNew={() => setNewOpen(false)}
          onConfirmNew={onConfirmNew}
          inputRef={chatInputRef}
        />
        <DraftBoard date={boardDate} nav={nav} onGo={goTo} total={total} logged={logged.read} loggedFetching={logged.fetching} onLoggedRetry={logged.retry}>
          <PendingDraftsBar page="/worklog-assistant/chat" currentDate={boardDate} disabled={board.dirty || pending} onLog={(dates) => setLogDialog({ dates, from: "pending" })} />
          {draftBlock}
        </DraftBoard>
      </div>
      <LeaveGuard dirty={board.dirty} />
      {logDialog !== null ? (
        <LogBatchDialog
          dates={logDialog.dates}
          boardDate={boardDate}
          boardDirty={board.dirty}
          onEditLine={onEditLine}
          onClose={closeLog}
          onRefresh={refreshAfterBatch}
          onChecked={(preview) => setChecks((previous) => checksAfterPreview(previous, preview))}
          onLogged={(sent, result) => setChecks((previous) => checksAfterResult(previous, sent, result))}
        />
      ) : null}
    </PageLayout>
  );
}
