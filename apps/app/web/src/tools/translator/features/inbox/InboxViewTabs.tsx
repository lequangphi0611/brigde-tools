import { useRef, type KeyboardEvent } from "react";
import type { InboxView } from "./api.ts";
import { tabKeyTarget, VIEW_TABS } from "./inbox-search.ts";
import styles from "./InboxViewTabs.module.css";

/** Id của tabpanel bọc nội dung danh sách (107, mục UI). */
export const INBOX_VIEW_PANEL_ID = "inbox-view-panel";

interface InboxViewTabsProps {
  /** Tab đang chọn theo URL (`filters.view`): đổi ngay khi bấm, không chờ dữ liệu. */
  readonly view: InboxView;
  readonly onViewChange: (view: InboxView) => void;
}

/**
 * Thanh tab Inbox "Liên quan tới tôi" / "Tất cả" (107): tablist WAI-ARIA, roving tabindex, ←/→ chuyển vòng, Home/End, kích hoạt tự động.
 * Chỉ vẽ khi người xem đã khớp GitHub login (`relevantTab` của dữ liệu); cha quyết định.
 */
export function InboxViewTabs({ view, onViewChange }: InboxViewTabsProps) {
  const refs = useRef(new Map<InboxView, HTMLButtonElement>());
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, from: InboxView): void => {
    const target = tabKeyTarget(e.key, from);
    if (target === null || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    refs.current.get(target)?.focus();
    if (target !== view) onViewChange(target);
  };
  return (
    <div role="tablist" aria-label="Phạm vi Inbox" data-testid="inbox-view-tabs" className={styles.tabs}>
      {VIEW_TABS.map((t) => {
        const selected = t.view === view;
        return (
          <button
            key={t.view}
            ref={(el) => {
              if (el) refs.current.set(t.view, el);
              else refs.current.delete(t.view);
            }}
            type="button"
            role="tab"
            id={t.id}
            data-testid={t.id}
            className={styles.tab}
            aria-selected={selected}
            aria-controls={INBOX_VIEW_PANEL_ID}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              if (!selected) onViewChange(t.view);
            }}
            onKeyDown={(e) => onKeyDown(e, t.view)}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
