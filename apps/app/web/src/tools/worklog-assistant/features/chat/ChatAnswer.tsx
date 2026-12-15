import type { MouseEvent } from "react";
import { Link } from "@tanstack/react-router";
import { IconChevronRight } from "../../../../shared/ui/Icons.tsx";
import type { ChatMessageDto, QuestionAnswerDto } from "./api.ts";
import { answerLinkView } from "./chat-logic.ts";
import styles from "./ChatPanel.module.css";
import { LoggedTable } from "./LoggedTable.tsx";

interface ChatAnswerProps {
  readonly message: ChatMessageDto;
  readonly answer: QuestionAnswerDto;
  /** Bảng nháp còn thay đổi chưa lưu: link câu trả lời khoá (101 UI-5 làm rõ 4). */
  readonly linkLocked: boolean;
}

/**
 * Câu trả lời câu hỏi trong chat (101 UI-1): chữ của server (chữ thuần, nhiều dòng) + bảng worklog đã log (nếu có) + một link (nếu có).
 * Câu trả lời lỗi hiện như chữ thường: không Notice, không màu trạng thái (lượt vẫn thành công).
 */
export function ChatAnswer({ message, answer, linkLocked }: ChatAnswerProps) {
  const link = answerLinkView(answer.link);
  return (
    <div
      className={styles.answer}
      data-testid="worklog-chat-answer"
      data-question-type={answer.type}
      data-status={answer.status}
      {...(answer.status === "jira_unavailable" && answer.reason !== undefined ? { "data-reason": answer.reason } : {})}
    >
      <p className={`${styles.text} t-body`}>{message.text}</p>
      {answer.logged !== null ? <LoggedTable table={answer.logged} createdTime={message.createdTime} /> : null}
      {link !== null ? (
        <Link
          to={link.to}
          className={`${styles.answerLink} t-ui`}
          data-testid="worklog-chat-answer-link"
          data-link={link.link}
          {...(linkLocked ? { "aria-disabled": "true", onClick: (e: MouseEvent) => e.preventDefault() } : {})}
        >
          {link.label}
          <IconChevronRight />
        </Link>
      ) : null}
    </div>
  );
}
