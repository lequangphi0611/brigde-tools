import { Button } from "../../../../shared/ui/Button.tsx";
import { IconRetry, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { copy } from "./chat-copy.ts";
import styles from "./DraftEntry.module.css";
import { titleLang, type TitleState } from "./ticket-titles.ts";

interface TicketTitleProps {
  readonly id: string;
  readonly ticket: string;
  readonly title: TitleState;
  /** Số ticket chưa đọc được trên bảng, cho chữ của nút "Đọc lại". */
  readonly unchecked: number;
  readonly onRetry: () => void;
}

/** Tiêu đề ticket cạnh mã (201): đang đọc, đọc được, hay vì sao không đọc được. `ok` mà Jira không trả tiêu đề thì chỉ có mã. */
export function TicketTitle({ id, ticket, title, unchecked, onRetry }: TicketTitleProps) {
  const t = copy.board.title;
  if (title.status === "ok" && title.summary === null) return null;
  const shared = { id, "data-testid": "worklog-board-title", "data-ticket": ticket, "data-status": title.status } as const;
  if (title.status === "ok") {
    return (
      <span className={styles.name} lang={titleLang(title.summary ?? "")} {...shared}>
        {title.summary}
      </span>
    );
  }
  const warn = title.status === "not_found" || title.status === "forbidden";
  return (
    <span className={`${warn ? styles.titleWarn : styles.titleMuted} t-meta`} {...shared}>
      {warn ? <IconWarn /> : null}
      {t[title.status]}
      {title.status === "unchecked" ? (
        <>
          {" "}
          <Button variant="ghost" size="compact" data-testid="worklog-board-title-retry" onClick={onRetry}>
            <IconRetry />
            {t.retry(unchecked)}
          </Button>
        </>
      ) : null}
    </span>
  );
}
