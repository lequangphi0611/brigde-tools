import { formatTime } from "../../../../shared/lib/format-time.ts";
import { IconChevron } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { Markdown } from "../../../../shared/ui/Markdown.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { ContentDto } from "./api.ts";
import { blockLayout, contentEmptyText } from "./content-block.ts";
import { placeholderText, statusBadge } from "./status-labels.ts";
import type { ViewMode } from "./view-mode.ts";
import styles from "./ContentBlock.module.css";

interface ContentBlockProps {
  readonly content: ContentDto;
  readonly mode: ViewMode;
  /** Chỉ dùng ở chế độ "vi": cột Nhật đang mở (đã tính mặc định + lựa chọn của user). */
  readonly jaOpen: boolean;
  readonly onToggleJa: () => void;
  readonly now: Date;
}

function Body({ content, text, muted = false }: { readonly content: ContentDto; readonly text: string; readonly muted?: boolean }) {
  if (content.kind === "title") return <p className={styles.titleText}>{text}</p>;
  return muted ? (
    <div className={styles.muted}>
      <Markdown text={text} />
    </div>
  ) : (
    <Markdown text={text} />
  );
}

/** Một khối nội dung (title / body / comment): cột Việt và cột Nhật cùng một hàng lưới. */
export function ContentBlock({ content, mode, jaOpen, onToggleJa, now }: ContentBlockProps) {
  const { empty, viMode, open, stale } = blockLayout(content, mode, jaOpen);
  const emptyText = contentEmptyText(content.kind);
  const jaId = `ja-${content.id}`;
  const { translation, job } = content;
  const badge = empty ? null : statusBadge(translation, job, now);
  const placeholder = empty ? null : placeholderText(translation, job);

  return (
    <section
      className={styles.block}
      data-testid="content"
      data-content-id={content.id}
      data-kind={content.kind}
      {...(viMode ? { "data-ja-open": String(open) } : {})}
    >
      <div className={`${styles.meta} t-meta`}>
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
          <button type="button" className={styles.jaToggle} data-testid="content-toggle-ja" aria-expanded={open} aria-controls={jaId} onClick={onToggleJa}>
            {open ? "Ẩn bản gốc" : "Xem bản gốc"}
            <IconChevron />
          </button>
        ) : null}
      </div>

      <div className={`${styles.colVi} t-body`} lang="vi" data-testid="content-vi" {...(stale ? { "data-stale": "true" } : {})}>
        {empty ? (
          <p className={styles.mutedText}>{emptyText}</p>
        ) : (
          <>
            {stale || badge ? (
              <div className={styles.statuses}>
                {stale ? <StatusBadge tone="neutral" data-testid="content-stale">Bản dịch cũ</StatusBadge> : null}
                {badge ? (
                  <StatusBadge
                    tone={badge.tone}
                    data-testid="content-status"
                    data-status={badge.status}
                    {...(badge.errorCode ? { "data-error-code": badge.errorCode } : {})}
                    {...(badge.nextAttemptAt ? { "data-next-attempt-at": badge.nextAttemptAt } : {})}
                  >
                    {badge.text}
                  </StatusBadge>
                ) : null}
              </div>
            ) : null}
            {placeholder ? <p className={`${styles.mutedText} t-meta`}>{placeholder}</p> : null}
            {translation ? <Body content={content} text={translation.text} muted={stale} /> : null}
          </>
        )}
      </div>

      <div className={`${styles.colJa} t-body-ja`} data-testid="content-ja" id={jaId} {...(open ? {} : { hidden: true })}>
        <div className={styles.jaTag}>
          <JaTag block />
        </div>
        {empty ? (
          <p className={styles.mutedText} lang="vi">{emptyText}</p>
        ) : (
          <div lang="ja">
            <Body content={content} text={content.source} />
          </div>
        )}
      </div>
    </section>
  );
}
