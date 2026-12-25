import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconPlus, IconRetry, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import type { ChatDto, ChatMessageDto } from "./api.ts";
import { copy } from "./chat-copy.ts";
import { messageMeta, type AiNoticeView, type CountView, type TurnErrorView } from "./chat-logic.ts";
import { ChatAnswer } from "./ChatAnswer.tsx";
import styles from "./ChatPanel.module.css";
import { ChatTable } from "./ChatTable.tsx";

type TurnErrorLine = Extract<TurnErrorView, { kind: "error" }>;

interface ChatPanelProps {
  /** `null` khi đang tải hoặc lỗi tải. */
  readonly chat: ChatDto | null;
  readonly loadState: "loading" | "ready" | "error";
  readonly onRetry: () => void;
  readonly notice: AiNoticeView | null;
  readonly turnError: TurnErrorLine | null;
  readonly text: string;
  readonly count: CountView;
  readonly locked: boolean;
  readonly sendEnabled: boolean;
  readonly pending: boolean;
  readonly boardDirty: boolean;
  /** AI vừa bảo log nhưng bảng còn thay đổi chưa lưu (192). */
  readonly logBlocked: boolean;
  readonly newDialogOpen: boolean;
  readonly startingNew: boolean;
  readonly onTextChange: (text: string) => void;
  readonly onSend: () => void;
  readonly onOpenNew: () => void;
  readonly onCancelNew: () => void;
  readonly onConfirmNew: () => void;
  /** Ô soạn: trang trả focus về đây khi đóng hộp log mở từ "Log đi" (096 UI-1). */
  readonly inputRef: RefObject<HTMLTextAreaElement>;
}

/**
 * Cột Chat (095 UI-1): h2 + "Chat mới", dòng bộ rule / Notice chưa có bộ rule, khung tin `role="log"` (cuộn trong ô, tin mới thì cuộn
 * xuống đáy), Notice key AI (073 D-10), ô soạn (label, vùng `alert` cho lỗi lượt, gợi ý phím, bộ đếm, "Gửi"). Lúc chờ AI không thêm tin của
 * người dùng vào khung: chữ ở lại trong ô soạn (khoá) tới khi lượt thành công.
 */
export function ChatPanel(p: ChatPanelProps) {
  const headingId = useId();
  const inputId = useId();
  const errorId = useId();
  const countId = useId();
  const blockedId = useId();
  const dialogTitleId = useId();
  const dialogBodyId = useId();
  const logRef = useRef<HTMLDivElement>(null);
  const messages = p.chat?.messages ?? [];

  useEffect(() => {
    const el = logRef.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
  }, [messages.length, p.pending]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (p.sendEnabled) p.onSend();
  };

  // 191 B6: chưa có key thì báo key và lối tự nhập đứng đầu khung; lý do khác ở trên ô soạn như cũ.
  const noKey = p.notice?.reason === "key_not_set";
  const aiNotice =
    p.notice === null ? null : (
      <Notice
        variant="warning"
        role="note"
        flush
        testId="worklog-chat-ai-notice"
        data-reason={p.notice.reason}
        title={p.notice.title}
        {...(p.notice.keyLink
          ? {
              actions: (
                <Link to="/account/ai-key" className={`${styles.link} t-ui`} data-testid="worklog-chat-ai-key-link">
                  {copy.aiKeyLink}
                </Link>
              ),
            }
          : {})}
      >
        <p>{p.notice.body}</p>
      </Notice>
    );

  const describedBy = [p.turnError !== null ? errorId : null, countId, p.boardDirty ? blockedId : null].filter((x) => x !== null).join(" ");

  return (
    <section className={styles.panel} aria-labelledby={headingId} data-testid="worklog-chat-panel">
      <div className={styles.head}>
        <h2 className={`${styles.heading} t-title-section`} id={headingId}>
          {copy.chat.heading}
        </h2>
        <Button variant="secondary" data-testid="worklog-chat-new" disabled={messages.length === 0 || p.pending || p.startingNew} onClick={p.onOpenNew}>
          <IconPlus />
          {copy.chat.newChat}
        </Button>
      </div>
      {noKey ? (
        <>
          {aiNotice}
          <p className={`${styles.manual} t-body`} data-testid="worklog-chat-manual-hint">
            {copy.manualHint}
          </p>
        </>
      ) : null}
      {p.chat !== null && p.chat.ruleSet !== null ? (
        <p className={`${styles.muted} t-meta`} data-testid="worklog-chat-rule-set" data-version={String(p.chat.ruleSet.version)}>
          {copy.chat.ruleLine(p.chat.ruleSet.version)}
          {" · "}
          <Link to="/worklog-assistant/rules" className={styles.link}>
            {copy.chat.ruleLink}
          </Link>
        </p>
      ) : null}
      {p.chat !== null && p.chat.ruleSet === null ? (
        <Notice
          role="note"
          flush
          testId="worklog-chat-no-rules"
          title={copy.chat.noRules.title}
          actions={
            <Link to="/worklog-assistant/rules" className={`${styles.link} t-ui`} data-testid="worklog-chat-rules-link">
              {copy.chat.noRules.link}
            </Link>
          }
        >
          <p>{copy.chat.noRules.body}</p>
        </Notice>
      ) : null}

      {p.loadState === "error" ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="worklog-chat-load-error"
          title={copy.chat.loadError.title}
          actions={
            <Button variant="secondary" data-testid="worklog-chat-retry" onClick={p.onRetry}>
              <IconRetry />
              {copy.chat.loadError.retry}
            </Button>
          }
        >
          <p>{copy.chat.loadError.body}</p>
        </Notice>
      ) : null}

      <div className={styles.log} ref={logRef} role="log" aria-label={copy.chat.logLabel} data-testid="worklog-chat-messages">
        {p.loadState === "loading" ? (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-chat-loading">
            {copy.chat.loading}
          </p>
        ) : null}
        {p.loadState === "ready" && messages.length === 0 ? <ChatIntro /> : null}
        {messages.map((m) => (
          <ChatMessageItem key={m.id} message={m} boardDirty={p.boardDirty} />
        ))}
        {p.pending ? (
          <div className={styles.aiMessage} role="status" data-testid="worklog-chat-pending">
            <p className={`${styles.meta} t-meta`}>{copy.chat.metaAiPending}</p>
            <p className={`${styles.text} ${styles.muted} t-body`}>{copy.chat.pending}</p>
          </div>
        ) : null}
      </div>

      {noKey ? null : aiNotice}

      <form
        className={styles.composer}
        data-testid="worklog-chat-composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (p.sendEnabled) p.onSend();
        }}
      >
        <label className="t-label" htmlFor={inputId}>
          {copy.composer.label}
        </label>
        <textarea
          ref={p.inputRef}
          id={inputId}
          className={styles.input}
          rows={3}
          data-testid="worklog-chat-input"
          value={p.text}
          disabled={p.locked}
          aria-describedby={describedBy}
          {...(p.turnError !== null ? { "aria-invalid": true } : {})}
          onChange={(e) => p.onTextChange(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div role="alert" className={styles.alert}>
          {p.turnError !== null ? (
            <p
              id={errorId}
              className={`${styles.error} t-meta`}
              data-testid="worklog-chat-error"
              data-error={p.turnError.error}
              {...(p.turnError.reason !== undefined ? { "data-reason": p.turnError.reason } : {})}
            >
              <IconWarn />
              <span>{p.turnError.text}</span>
            </p>
          ) : null}
        </div>
        {p.logBlocked ? (
          <p className={`${styles.blocked} t-meta`} role="status" data-testid="worklog-chat-log-blocked">
            {copy.composer.logBlockedDirty}
          </p>
        ) : null}
        {p.boardDirty ? (
          <p id={blockedId} className={`${styles.blocked} t-meta`} data-testid="worklog-chat-blocked" data-reason="draft_dirty">
            {copy.composer.blockedDirty}
          </p>
        ) : null}
        <div className={styles.composerRow}>
          <span className={`${styles.muted} t-meta`}>{copy.composer.hint}</span>
          <span
            id={countId}
            className={`${styles.count} ${p.count.over ? styles.warning : styles.muted} t-meta`}
            data-testid="worklog-chat-count"
            data-count={String(p.count.count)}
            data-over={String(p.count.over)}
          >
            {p.count.text}
          </span>
          <Button variant="primary" type="submit" data-testid="worklog-chat-send" disabled={!p.sendEnabled} {...(p.pending ? { "aria-busy": true } : {})}>
            {p.pending ? copy.composer.sending : copy.composer.send}
          </Button>
        </div>
      </form>

      {p.newDialogOpen ? (
        <Dialog testId="worklog-chat-new-dialog" labelledBy={dialogTitleId} describedBy={dialogBodyId} initialFocus={['[data-testid="worklog-chat-new-cancel"]']} onDismiss={p.onCancelNew}>
          <h2 className={`${styles.dialogTitle} t-title-section`} id={dialogTitleId}>
            {copy.newDialog.title}
          </h2>
          <p className="t-body" id={dialogBodyId}>
            {copy.newDialog.body}
          </p>
          <div className={styles.dialogActions}>
            <Button variant="secondary" data-testid="worklog-chat-new-cancel" onClick={p.onCancelNew}>
              {copy.newDialog.cancel}
            </Button>
            <Button variant="primary" data-testid="worklog-chat-new-confirm" disabled={p.startingNew} {...(p.startingNew ? { "aria-busy": true } : {})} onClick={p.onConfirmNew}>
              {copy.newDialog.confirm}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

/** Khối giới thiệu khi luồng chưa có tin (UI-2 Empty). */
function ChatIntro() {
  return (
    <div className={styles.intro} data-testid="worklog-chat-empty">
      <p className="t-body">{copy.chat.intro}</p>
      <p className={`${styles.muted} t-meta`}>{copy.chat.examplesLabel}</p>
      <ul className={styles.examples}>
        {copy.chat.examples.map((x) => (
          <li key={x} className="t-body">
            {x}
          </li>
        ))}
      </ul>
      <p className={`${styles.muted} t-meta`}>{copy.chat.questionsLabel}</p>
      <ul className={styles.examples}>
        {copy.chat.questions.map((x) => (
          <li key={x} className="t-body">
            {x}
          </li>
        ))}
      </ul>
      <p className={`${styles.muted} t-meta`}>{copy.chat.retention}</p>
    </div>
  );
}

function ChatMessageItem({ message, boardDirty }: { readonly message: ChatMessageDto; readonly boardDirty: boolean }) {
  const user = message.role === "user";
  return (
    <div
      className={user ? styles.userMessage : styles.aiMessage}
      data-testid="worklog-chat-message"
      data-role={message.role}
      data-message-id={String(message.id)}
      {...(!user && message.kind !== undefined ? { "data-kind": message.kind } : {})}
    >
      <p className={`${styles.meta} t-meta`}>{messageMeta(message)}</p>
      {!user && message.answer !== undefined ? (
        <ChatAnswer message={message} answer={message.answer} linkLocked={boardDirty} />
      ) : (
        <p className={`${user ? styles.bubble : styles.text} t-body`}>{message.text}</p>
      )}
      {!user && message.table !== undefined ? <ChatTable message={message} table={message.table} linkLocked={boardDirty} /> : null}
    </div>
  );
}
