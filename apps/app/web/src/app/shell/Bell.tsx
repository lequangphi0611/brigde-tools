import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { bellCountLabel, bellDescription, bellEmptyHint, bellEmptyText } from "../../shared/lib/bell-count-label.ts";
import { formatTime } from "../../shared/lib/format-time.ts";
import type { BellData, BellEntry, BellStatusLine, ToolBell } from "../../shared/router/tool-definition.ts";
import { Button } from "../../shared/ui/Button.tsx";
import { IconBell, IconCheck } from "../../shared/ui/Icons.tsx";
import { JaTag } from "../../shared/ui/JaTag.tsx";
import styles from "./Bell.module.css";

interface BellProps {
  readonly bell: ToolBell;
}

const MARK_ERROR_TEXT = "Không đánh dấu được, hãy thử lại.";

function BellItem({ entry, now, onNavigate }: { readonly entry: BellEntry; readonly now: Date; readonly onNavigate: () => void }) {
  return (
    <li>
      <Link
        to={entry.to}
        {...({ params: entry.params } as object)}
        className={styles.item}
        data-testid="bell-item"
        data-issue-id={entry.id}
        onClick={onNavigate}
      >
        {entry.titleLang === "vi" ? (
          <span className={`${styles.itemTitle} t-body`} lang="vi">{entry.title}</span>
        ) : (
          <span className={`${styles.itemTitle} t-body`}>
            <JaTag /> <span lang="ja">{entry.title}</span>
          </span>
        )}
        <span className={`${styles.itemMeta} t-meta`}>
          {/* 190 A17: "·" luôn đứng cuối cụm trước, không mở đầu dòng; mã issue đi cùng giờ. */}
          {entry.reason !== undefined ? (
            <span className={styles.itemSegment}>
              <span className={styles.itemReason} data-testid="bell-item-reason" data-reason={entry.reason.code}>{entry.reason.text}</span>
              <span aria-hidden="true">·</span>
            </span>
          ) : null}
          {entry.projectTitle !== null ? (
            <span className={styles.itemSegment}>
              <span>{entry.projectTitle}</span>
              <span aria-hidden="true">·</span>
            </span>
          ) : null}
          <span className={styles.itemTail}>
            {entry.label !== null ? (
              <>
                <span>{entry.label}</span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            <time dateTime={entry.at}>{formatTime(entry.at, now)}</time>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Dòng trạng thái do tool cung cấp (104, D-7). Đứng sau hàng đầu theo DOM: Tab đầu tiên trong panel vẫn tới "Đánh dấu tất cả đã đọc" (084 AC-4). */
function BellStatus({ status, onNavigate }: { readonly status: BellStatusLine; readonly onNavigate: () => void }) {
  return (
    <p className={`${styles.status} t-meta`} data-testid="bell-github-status" data-state={status.state}>
      {status.state === "matched" ? (
        <span className={styles.statusOk} aria-hidden="true">
          <IconCheck size={12} />
        </span>
      ) : null}
      <span>
        {status.text}
        {status.login !== null ? <span className={styles.statusLogin} data-testid="bell-github-login">{status.login}</span> : null}
      </span>
      <Link to={status.link.to} className={styles.statusLink} data-testid="bell-github-link" onClick={onNavigate}>
        {status.link.label}
      </Link>
    </p>
  );
}

interface PanelBodyProps {
  readonly bell: ToolBell;
  readonly onNavigate: () => void;
  readonly onMarkedAll: () => void;
}

/** Nội dung panel: chỉ render khi mở (gọi hook dữ liệu ở đây để huy hiệu và panel dùng cùng một query). */
function PanelBody({ data, refreshError, bell, onNavigate, onMarkedAll }: PanelBodyProps & { readonly data: BellData; readonly refreshError: boolean }) {
  const markAll = bell.useMarkAllRead();
  const now = new Date();
  const more = data.count - data.entries.length;
  return (
    <>
      <div className={styles.head}>
        <p className="t-ui" id="bell-title">Issue chưa đọc</p>
        {data.count > 0 ? (
          <Button
            variant="ghost"
            data-testid="bell-mark-all-read"
            disabled={markAll.pending}
            aria-busy={markAll.pending ? "true" : undefined}
            onClick={() => {
              markAll.markAll(data.asOf);
              onMarkedAll();
            }}
          >
            Đánh dấu tất cả đã đọc
          </Button>
        ) : null}
      </div>
      {data.status !== undefined ? <BellStatus status={data.status} onNavigate={onNavigate} /> : null}
      {markAll.failed && !markAll.pending ? (
        <p className={`${styles.note} t-meta`} role="status" data-testid="bell-mark-all-error">{MARK_ERROR_TEXT}</p>
      ) : null}
      {refreshError ? (
        <p className={`${styles.note} t-meta`} role="status" data-testid="bell-refresh-error">Không cập nhật được, đang thử lại…</p>
      ) : null}
      {data.count === 0 ? (
        <div className={styles.empty}>
          <p className="t-body-strong" data-testid="bell-empty">{bellEmptyText(data)}</p>
          <p className={`${styles.muted} t-meta`} data-testid="bell-empty-hint">{bellEmptyHint(data)}</p>
        </div>
      ) : (
        <ul className={styles.list} data-testid="bell-list">
          {data.entries.map((e) => <BellItem key={e.id} entry={e} now={now} onNavigate={onNavigate} />)}
        </ul>
      )}
      {more > 0 ? <p className={`${styles.more} t-meta`} data-testid="bell-more">Còn {more} issue chưa đọc khác.</p> : null}
    </>
  );
}

/** Chuông chưa đọc ở hàng thương hiệu của sidebar (006b): huy hiệu số + dropdown nổi (disclosure, không bẫy focus). */
export function Bell({ bell }: BellProps) {
  const { value, retry } = bell.useBell();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const close = (): void => setOpen(false);
  const focusButton = (): void => buttonRef.current?.focus();
  const closeAndFocus = (): void => {
    setOpen(false);
    focusButton();
  };

  // Cửa sổ rộng: khung là `position: fixed` (sidebar cuộn được sẽ cắt khung absolute, 084), toạ độ theo nút chuông.
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = (): void => {
      const r = buttonRef.current?.getBoundingClientRect();
      if (r) setAnchor((a) => (a && a.top === r.bottom && a.left === r.left ? a : { top: r.bottom, left: r.left }));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  const panelStyle = anchor
    ? ({ "--bell-panel-top": `${anchor.top}px`, "--bell-panel-left": `${anchor.left}px` } as CSSProperties)
    : undefined;

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent): void => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const count = value.state === "ok" ? value.data.count : null;
  const label = count !== null ? bellCountLabel(count) : null;

  return (
    <div
      className={styles.root}
      ref={rootRef}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          closeAndFocus();
        }
      }}
    >
      <button
        type="button"
        ref={buttonRef}
        className={styles.button}
        data-testid="bell"
        // Tên phải chứa chữ thấy được trên nút (số ở huy hiệu).
        aria-label={label !== null ? `Issue chưa đọc: ${label}` : "Issue chưa đọc"}
        aria-expanded={open}
        aria-controls="bell-panel"
        {...(count !== null ? { "aria-describedby": "bell-desc" } : {})}
        onClick={() => setOpen((o) => !o)}
      >
        <IconBell size={18} />
        {label !== null ? (
          <span className={`${styles.badge} t-label`} data-testid="bell-count" aria-hidden="true">{label}</span>
        ) : null}
      </button>
      {count !== null ? <span id="bell-desc" className="sr-only">{bellDescription(count)}</span> : null}
      <div id="bell-panel" className={styles.panel} style={panelStyle} data-testid="bell-panel" role="region" aria-labelledby="bell-title" hidden={!open}>
        {open ? (
          value.state === "loading" ? (
            <>
              <div className={styles.head}>
                <p className="t-ui" id="bell-title">Issue chưa đọc</p>
              </div>
              <p className={`${styles.note} t-meta`} data-testid="bell-loading" aria-busy="true">Đang tải…</p>
            </>
          ) : value.state === "ok" ? (
            <PanelBody data={value.data} refreshError={value.refreshError} bell={bell} onNavigate={close} onMarkedAll={focusButton} />
          ) : (
            <BellError onRetry={retry} />
          )
        ) : null}
      </div>
    </div>
  );
}

function BellError({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <div className={styles.empty} role="alert" data-testid="bell-error">
      <p className="t-ui" id="bell-title">Issue chưa đọc</p>
      <p className="t-body-strong">Không tải được danh sách chưa đọc.</p>
      <p className={`${styles.muted} t-meta`}>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
      <Button variant="ghost" onClick={onRetry}>Thử lại</Button>
    </div>
  );
}
