import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconExternal, IconX } from "../../../../shared/ui/Icons.tsx";
import { IconLink } from "../../../../shared/ui/IconLink.tsx";
import { IssueReader } from "./IssueReader.tsx";
import { issuePanelNav, type IssuePanelList } from "./issue-panel-nav.ts";
import { nextIssueId } from "./issue-sequence.ts";
import { panelKeyAction } from "./panel-keys.ts";
import { useCloseIssuePanel, useModalPanel } from "./use-issue-panel.ts";
import styles from "./IssuePanel.module.css";

interface IssuePanelProps {
  readonly issueId: string;
  /** Route danh sách đang nằm sau panel. */
  readonly list: IssuePanelList;
  /** Dãy id đang hiển thị trên danh sách, cho phím j/k; thiếu thì j/k không làm gì. */
  readonly sequence?: readonly string[];
}

/**
 * Panel issue (027, ADR-0025): hộp thoại modal trượt từ bên phải, ruột là `IssueReader` như trang đầy đủ.
 * Dựng bằng portal vào `body` để `#root` (sidebar + danh sách) `inert` được mà panel vẫn tương tác.
 */
export function IssuePanel({ issueId, list, sequence = [] }: IssuePanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCloseIssuePanel(list);
  const navigate = useNavigate();
  useModalPanel(panelRef, issueId, close);

  // j/k: chuyển issue bằng `replace` (không thêm lịch sử), giữ cờ `issuePanel` để đóng panel vẫn lùi đúng.
  const router = useRouter();
  const stepRef = useRef<(dir: "next" | "prev") => void>(() => {});
  stepRef.current = (dir) => {
    const target = nextIssueId(sequence, issueId, dir);
    if (target === null) return;
    const { issue: _drop, ...rest } = router.state.location.search as Record<string, unknown>;
    void navigate({ ...issuePanelNav(list, rest, target), replace: true } as never);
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

  const openFullPage = (e: React.MouseEvent<HTMLAnchorElement>): void => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void navigate({ to: "/issues/$id", params: { id: issueId }, replace: true });
  };

  return createPortal(
    <>
      <div className={styles.backdrop} data-testid="issue-panel-backdrop" aria-hidden="true" onClick={close} />
      <IssueReader
        key={issueId}
        issueId={issueId}
        notFoundAction={<Button variant="secondary" data-testid="issue-not-found-close" onClick={close}>Quay lại danh sách</Button>}
        frame={({ label, controls, mode, children }) => (
          <div
            ref={panelRef}
            className={styles.panel}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            aria-describedby="issue-panel-keys"
            {...(controls !== null ? { "aria-labelledby": "issue-panel-title" } : { "aria-label": "Issue" })}
            data-testid="issue-panel"
          >
            <div className={styles.sheet}>
            <div className={styles.topbar}>
              <p className={`${styles.ref} t-ui`} data-testid="issue-panel-ref">{label}</p>
              <p id="issue-panel-keys" className={`${styles.keys} t-meta`} data-testid="issue-panel-keys">
                <kbd>j</kbd>/<kbd>k</kbd>: issue sau / trước · <kbd>Esc</kbd>: đóng
              </p>
              <div className={styles.actions}>
                {controls}
                {controls !== null ? <span className={styles.divider} aria-hidden="true" /> : null}
                <IconLink label="Mở trang đầy đủ" href={`/issues/${encodeURIComponent(issueId)}`} data-testid="issue-panel-full-page" onClick={openFullPage}>
                  <IconExternal size={16} />
                </IconLink>
                <IconButton label="Đóng" data-testid="issue-panel-close" onClick={close}>
                  <IconX size={16} />
                </IconButton>
              </div>
            </div>
            <div className={styles.body} data-testid="issue-page" data-view-mode={mode}>
              {children}
            </div>
            </div>
          </div>
        )}
      />
    </>,
    document.body,
  );
}
