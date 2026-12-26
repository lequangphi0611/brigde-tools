import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconChevronLeft, IconChevronRight, IconExternal, IconX } from "../../../../shared/ui/Icons.tsx";
import { IconLink } from "../../../../shared/ui/IconLink.tsx";
import { IssueReader } from "./IssueReader.tsx";
import { panelIssueLink } from "./issue-links.tsx";
import { issuePanelNav, type IssuePanelList } from "./issue-panel-nav.ts";
import { nextIssueId, type SequenceDirection } from "./issue-sequence.ts";
import { panelKeyAction } from "./panel-keys.ts";
import { fullPageState, readKeptUnread } from "./reading-handoff.ts";
import { captureSpot, entryKeyOf, forgetReading, recallReading, rememberReading, restoreListSpot, spotState } from "./reading-return.ts";
import { useCloseIssuePanel, usePanelFocus } from "./use-issue-panel.ts";
import { usePanelLayout } from "./use-panel-layout.ts";
import styles from "./IssuePanel.module.css";

interface IssuePanelProps {
  readonly issueId: string;
  /** Route danh sách đang nằm sau panel. */
  readonly list: IssuePanelList;
  /** Dãy id đang hiển thị trên danh sách, cho phím j/k; thiếu thì j/k không làm gì. */
  readonly sequence?: readonly string[];
  /** Vừa bấm Ghim / Bỏ ghim trong panel (Inbox giữ chỗ cho dòng tới khi đóng panel). */
  readonly onPinToggle?: (issueId: string, wasPinned: boolean) => void;
}

/**
 * Panel issue (027, ADR-0025, sửa đổi 112): hộp thoại **không modal** neo phải, ruột là `IssueReader` như trang đầy đủ.
 * Danh sách, ô tìm, chuông, sidebar vẫn dùng được khi panel mở; bấm dòng khác thì panel đổi issue. Dựng bằng portal vào `body`
 * (nằm sau `#root` trong thứ tự Tab: Shift+Tab từ gốc panel về danh sách).
 */
export function IssuePanel({ issueId, list, sequence = [], onPinToggle }: IssuePanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCloseIssuePanel(list);
  const navigate = useNavigate();
  usePanelFocus(panelRef, issueId, close);
  const { mode: layout, coverTop } = usePanelLayout(issueId);
  const keptUnread = useRouterState({ select: (s) => readKeptUnread(s.location.state) });

  // j/k: chuyển issue bằng `replace` (không thêm lịch sử), giữ cờ `issuePanel` và search lúc mở để đóng panel vẫn lùi đúng.
  const router = useRouter();
  // 192: quay lại mục này từ trang đầy đủ thì danh sách và ruột panel đứng lại đúng chỗ, "chưa đọc" đang giữ vẫn giữ.
  const [returned] = useState(() => {
    const key = entryKeyOf(router.state.location.state);
    const value = recallReading(key, issueId);
    return key !== null && value !== null ? { key, ...value } : null;
  });
  useEffect(() => {
    if (returned === null) return;
    forgetReading(returned.key);
    restoreListSpot(returned.spot);
    requestAnimationFrame(() => {
      const body = panelRef.current?.querySelector<HTMLElement>('[data-testid="issue-page"]');
      if (body) body.scrollTop = returned.panelTop;
    });
  }, [returned]);

  const stepRef = useRef<(dir: "next" | "prev") => void>(() => {});
  stepRef.current = (dir) => {
    const target = nextIssueId(sequence, issueId, dir);
    if (target === null) return;
    const { issue: _drop, ...rest } = router.state.location.search as Record<string, unknown>;
    void navigate(issuePanelNav(list, rest, target, { panelOpen: true }));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const dir = panelKeyAction({ key: e.key, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, shiftKey: e.shiftKey, repeat: e.repeat, isComposing: e.isComposing, target: e.target as HTMLElement | null });
      if (dir === null) return;
      e.preventDefault();
      stepRef.current(dir);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const stepButton = (dir: SequenceDirection, label: string, testId: string, icon: ReactNode) => (
    <IconButton label={label} tooltipSide="below" data-testid={testId} disabled={nextIssueId(sequence, issueId, dir) === null} onClick={() => stepRef.current(dir)}>
      {icon}
    </IconButton>
  );

  const openFullPage = (e: React.MouseEvent<HTMLAnchorElement>, keptUnread: boolean): void => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    // Thêm một mục lịch sử (192): Back về đúng danh sách với panel này đang mở.
    const { location } = router.state;
    const { issue: _drop, ...listSearch } = location.search as Record<string, unknown>;
    const spot = captureSpot(list, listSearch, issueId);
    const key = entryKeyOf(location.state);
    const panelTop = panelRef.current?.querySelector('[data-testid="issue-page"]')?.scrollTop ?? 0;
    if (key !== null) rememberReading(key, { spot, panelTop, keptUnread });
    void navigate({ to: "/issues/$id", params: { id: issueId }, state: { ...fullPageState(list, keptUnread), ...spotState(spot) } as never });
  };

  return createPortal(
    <IssueReader
      issueId={issueId}
      issueLink={panelIssueLink(list)}
      {...(onPinToggle ? { onPinToggle } : {})}
      initialKeptUnread={returned?.keptUnread ?? keptUnread}
      notFoundAction={<Button variant="secondary" data-testid="issue-not-found-close" onClick={close}>Quay lại danh sách</Button>}
      frame={({ label, controls, mode, keptUnread, children }) => (
        <div
          ref={panelRef}
          className={styles.panel}
          role="dialog"
          tabIndex={-1}
          aria-describedby="issue-panel-keys"
          {...(controls !== null ? { "aria-labelledby": "issue-panel-title" } : { "aria-label": "Issue" })}
          data-testid="issue-panel"
          data-layout={layout}
          style={{ "--issue-panel-top": `${coverTop}px` } as CSSProperties}
        >
          <div className={styles.sheet}>
          <div className={styles.topbar}>
            <p className={`${styles.ref} t-ui`} data-testid="issue-panel-ref">{label}</p>
            {sequence.length > 1 ? (
              <span className={styles.steps}>
                {stepButton("prev", "Issue trước (phím k)", "issue-panel-prev", <IconChevronLeft />)}
                {stepButton("next", "Issue sau (phím j)", "issue-panel-next", <IconChevronRight />)}
              </span>
            ) : null}
            <p id="issue-panel-keys" className="sr-only" data-testid="issue-panel-keys">
              j/k: issue sau / trước · Esc: đóng
            </p>
            <div className={styles.actions}>
              {controls}
              {controls !== null ? <span className={styles.divider} aria-hidden="true" /> : null}
              <IconLink label="Mở trang đầy đủ" href={`/issues/${encodeURIComponent(issueId)}`} data-testid="issue-panel-full-page" onClick={(e) => openFullPage(e, keptUnread)}>
                <IconExternal size={16} />
              </IconLink>
              <IconButton label="Đóng" data-testid="issue-panel-close" onClick={close}>
                <IconX size={16} />
              </IconButton>
            </div>
          </div>
          <div key={issueId} className={styles.body} data-testid="issue-page" data-view-mode={mode}>
            {children}
          </div>
          </div>
        </div>
      )}
    />,
    document.body,
  );
}
