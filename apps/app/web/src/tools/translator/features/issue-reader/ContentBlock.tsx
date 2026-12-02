import type { ContentDto } from "../api/types.ts";
import { formatTime } from "../lib/format-time.ts";
import { placeholderText, statusBadge } from "../lib/status-labels.ts";
import type { ViewMode } from "../lib/view-mode.ts";
import { IconChevron } from "./Icons.tsx";
import { Markdown } from "./Markdown.tsx";

interface ContentBlockProps {
  readonly content: ContentDto;
  readonly mode: ViewMode;
  /** Chỉ dùng ở chế độ "vi": cột Nhật đang mở (đã tính mặc định + lựa chọn của user). */
  readonly jaOpen: boolean;
  readonly onToggleJa: () => void;
  readonly now: Date;
}

const isBlank = (s: string): boolean => s.trim() === "";

/** Mặc định của chế độ "vi": mở bản gốc khi chưa có bản Việt và nội dung không rỗng. */
export const defaultJaOpen = (c: ContentDto): boolean => c.translation === null && !isBlank(c.source);

function Body({ content, text }: { readonly content: ContentDto; readonly text: string }) {
  return content.kind === "title" ? <p className="title-text">{text}</p> : <Markdown text={text} />;
}

export function ContentBlock({ content, mode, jaOpen, onToggleJa, now }: ContentBlockProps) {
  const empty = isBlank(content.source);
  const emptyText = content.kind === "body" ? "Không có mô tả." : "Không có nội dung.";
  const jaId = `ja-${content.id}`;
  const viMode = mode === "vi";
  const open = !viMode || (jaOpen && !empty);
  const { translation, job } = content;
  const badge = empty ? null : statusBadge(translation, job, now);
  const stale = !empty && translation?.stale === true;
  const placeholder = empty ? null : placeholderText(translation, job);

  return (
    <section
      className="block"
      data-testid="content"
      data-content-id={content.id}
      data-kind={content.kind}
      {...(viMode ? { "data-ja-open": String(open) } : {})}
    >
      <div className="block__meta t-meta">
        {content.kind === "title" ? <strong>Tiêu đề</strong> : content.kind === "body" ? <strong>Mô tả</strong> : (
          <>
            <strong data-testid="content-author">{content.author ?? "Tài khoản đã xoá"}</strong>
            {content.ghCreatedAt ? (
              <>
                <span aria-hidden="true">·</span>
                <time data-testid="content-created-at" dateTime={content.ghCreatedAt}>{formatTime(content.ghCreatedAt, now)}</time>
              </>
            ) : null}
          </>
        )}
        {viMode && !empty ? (
          <button type="button" className="ja-toggle" data-testid="content-toggle-ja" aria-expanded={open} aria-controls={jaId} onClick={onToggleJa}>
            {open ? "Ẩn bản gốc" : "Xem bản gốc"}
            <IconChevron />
          </button>
        ) : null}
      </div>

      <div className="col-vi t-body" lang="vi" data-testid="content-vi" {...(stale ? { "data-stale": "true" } : {})}>
        {empty ? (
          <p className="empty-text">{emptyText}</p>
        ) : (
          <>
            {stale || badge ? (
              <div className="statuses">
                {stale ? <span className="status status--neutral" data-testid="content-stale">Bản dịch cũ</span> : null}
                {badge ? (
                  <span
                    className={`status status--${badge.tone}`}
                    data-testid="content-status"
                    data-status={badge.status}
                    {...(badge.errorCode ? { "data-error-code": badge.errorCode } : {})}
                    {...(badge.nextAttemptAt ? { "data-next-attempt-at": badge.nextAttemptAt } : {})}
                  >
                    {badge.text}
                  </span>
                ) : null}
              </div>
            ) : null}
            {placeholder ? <p className="placeholder t-meta">{placeholder}</p> : null}
            {translation ? <Body content={content} text={translation.text} /> : null}
          </>
        )}
      </div>

      <div className="col-ja t-body-ja" data-testid="content-ja" id={jaId} {...(open ? {} : { hidden: true })}>
        <span className="tag-ja" lang="vi">JA</span>
        {empty ? (
          <p className="empty-text" lang="vi">{emptyText}</p>
        ) : (
          <div lang="ja">
            <Body content={content} text={content.source} />
          </div>
        )}
      </div>
    </section>
  );
}
