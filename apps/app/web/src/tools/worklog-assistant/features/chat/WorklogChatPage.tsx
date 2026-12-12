import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconRetry } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { useWorklogReminder } from "../reminder/index.ts";
import type { TurnError } from "./api.ts";
import { boardNav, boardTotalView } from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import { aiNoticeView, canSend, composerLocked, countView, turnErrorView, type AiNoticeReason, type TurnErrorView } from "./chat-logic.ts";
import { ChatPanel } from "./ChatPanel.tsx";
import { DraftBoard } from "./DraftBoard.tsx";
import { DraftForm } from "./DraftForm.tsx";
import { useChat } from "./use-chat.ts";
import { useBoardLogged, useDraftBoard } from "./use-draft-board.ts";
import styles from "./WorklogChatPage.module.css";

const route = getRouteApi("/worklog-assistant/chat");

/**
 * `/worklog-assistant/chat?date=` (095 D-12, UI-1): cột Chat + cột Bảng ngày (Đã log + Nháp). `?date=` giữ nguyên văn (server quyết), vắng
 * = hôm nay của server (`today` của query nhắc 092, cùng query với banner của shell: không thêm request). Trang không dùng đồng hồ hay múi
 * giờ của trình duyệt. Mở trang / đổi ngày đọc Jira đúng một lần (khối Đã log); lượt chat do server đọc, web không đọc lại.
 */
export function WorklogChatPage() {
  const raw = route.useSearch().date;
  const urlDate = raw === undefined ? undefined : String(raw);
  const navigate = useNavigate();
  const reminder = useWorklogReminder();
  const boardDate = urlDate ?? reminder.data?.today ?? null;

  const { query: chatQuery, send, startNew } = useChat();
  const board = useDraftBoard(boardDate);
  const logged = useBoardLogged(boardDate);

  const [text, setText] = useState("");
  const [turnError, setTurnError] = useState<TurnErrorView | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const chat = chatQuery.data ?? null;
  const loadState = chat !== null ? "ready" : chatQuery.isError ? "error" : "loading";
  const ai = chat?.ai ?? null;
  const pending = send.isPending;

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
            setText("");
            if (outcome.focusDate !== null && outcome.focusDate !== boardDate) goTo(outcome.focusDate);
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

  const nav = boardNav({ date: boardDate, today: board.read?.kind === "ok" ? board.read.day.today : null, dirty: board.dirty });
  const loggedSeconds = logged.read?.kind === "ok" && !logged.fetching ? logged.read.day.totalSeconds : null;
  const total = board.state !== null ? boardTotalView(board.state.rows, loggedSeconds) : null;

  let draftBlock;
  if (board.state !== null) {
    draftBlock = (
      <DraftForm
        state={board.state}
        dirty={board.dirty}
        saving={board.saving}
        reloading={board.reloading}
        onEdit={board.edit}
        onBlurDuration={board.blurDuration}
        onAdd={board.add}
        onRemove={board.remove}
        onSave={board.submit}
        onDiscard={board.discard}
        onReload={() => void board.reload()}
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
      topbar={<TopbarTitle>{copy.title}</TopbarTitle>}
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
          newDialogOpen={newOpen}
          startingNew={startNew.isPending}
          onTextChange={setText}
          onSend={onSend}
          onOpenNew={() => setNewOpen(true)}
          onCancelNew={() => setNewOpen(false)}
          onConfirmNew={onConfirmNew}
        />
        <DraftBoard date={boardDate} nav={nav} onGo={goTo} total={total} logged={logged.read} loggedFetching={logged.fetching} onLoggedRetry={logged.retry}>
          {draftBlock}
        </DraftBoard>
      </div>
    </PageLayout>
  );
}
