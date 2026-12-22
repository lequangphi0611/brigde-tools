import { useEffect, useId, useRef, useState, type MouseEvent, type Ref } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconExternal, IconUser, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { IssueSubIssuesDto, RelatedIssueDto } from "./api.ts";
import type { IssueLinkComponent } from "./issue-links.tsx";
import { collapsedRows, RELATIONS_COPY as COPY, relatedIssueRef, relatedTitle, subIssueRowView, type RelatedTitle } from "./issue-relations.ts";
import styles from "./IssueRelations.module.css";

/** Chữ title của issue liên quan: chữ Nhật có `JaTag` đứng trước, `lang` đúng (054b "Quy tắc nhãn số"). */
function TitleText({ title, testId }: { readonly title: RelatedTitle; readonly testId?: string }) {
  return (
    <>
      {title.lang === "ja" ? (
        <>
          <JaTag />{" "}
        </>
      ) : null}
      <span className={styles.title} lang={title.lang} {...(testId !== undefined ? { "data-testid": testId } : {})}>
        {title.text}
      </span>
    </>
  );
}

interface IssueParentLineProps {
  readonly parent: NonNullable<IssueSubIssuesDto["parent"]>;
  /** Repo của issue đang xem (`null` → coi như khác repo). */
  readonly viewedRepo: string | null;
  readonly IssueLink: IssueLinkComponent;
  readonly linkRef: Ref<HTMLAnchorElement>;
  /** Ở trạng thái "chưa tải nội dung": dòng đứng trước `issue-not-loaded` (cách dưới). */
  readonly beforeMessage?: boolean;
}

/** Dòng "Issue cha" ở đầu ruột (054b UI-1): link trong app, link GitHub của cha ngoài board, hoặc câu "ngoài phạm vi" (không lộ gì). */
export function IssueParentLine({ parent, viewedRepo, IssueLink, linkRef, beforeMessage = false }: IssueParentLineProps) {
  const labelId = useId();
  const linkId = useId();
  const kind = parent.kind;
  return (
    <p className={`${styles.parent} ${beforeMessage ? styles.parentBeforeMessage : ""} t-meta`} data-testid="issue-parent" data-kind={kind}>
      <span id={labelId} className={`${styles.parentLabel} t-label`}>
        {COPY.parentLabel}
      </span>{" "}
      {parent.kind === "hidden" ? (
        <span>{COPY.parentHidden}</span>
      ) : parent.kind === "in_app" ? (
        <IssueLink
          ref={linkRef}
          issueId={parent.id}
          id={linkId}
          className={styles.parentLink}
          data-testid="issue-parent-link"
          title={relatedTitle(parent).tooltip}
          aria-labelledby={`${labelId} ${linkId}`}
        >
          <span className={styles.parentText}>
            {relatedIssueRef(parent, viewedRepo)} <TitleText title={relatedTitle(parent)} />
          </span>
        </IssueLink>
      ) : (
        <>
          <a
            ref={linkRef}
            id={linkId}
            className={styles.parentLink}
            data-testid="issue-parent-github-link"
            href={parent.url}
            target="_blank"
            rel="noopener noreferrer"
            title={relatedTitle(parent).tooltip}
            aria-labelledby={`${labelId} ${linkId}`}
          >
            <span className={styles.parentText}>
              {relatedIssueRef(parent, viewedRepo)} <TitleText title={relatedTitle(parent)} />
            </span>
            <IconExternal size={12} />
            <span className="sr-only">{COPY.opensGitHub}</span>
          </a>{" "}
          <span className={styles.badge}>
            <StatusBadge tone="neutral">{COPY.offBoard}</StatusBadge>
          </span>
        </>
      )}
    </p>
  );
}

/** Một dòng sub-issue (054b UI-3 `in_app`: một link trong app cả dòng; UI-4 `off_board`: thẻ, chỉ link GitHub, không nút). */
function SubIssueRow({ item, viewedRepo, IssueLink }: { readonly item: RelatedIssueDto; readonly viewedRepo: string | null; readonly IssueLink: IssueLinkComponent }) {
  const row = subIssueRowView(item, viewedRepo);
  const line1 = (
    <span className={`${styles.line1} t-body`}>
      <span className={`${styles.ref} t-meta`} data-testid="sub-issue-ref">
        {row.ref}
      </span>{" "}
      <TitleText title={row.title} testId="sub-issue-title" />
      {item.kind === "off_board" ? (
        <>
          {" "}
          <IconExternal size={12} />
          <span className="sr-only">{COPY.opensGitHub}</span>
        </>
      ) : null}
    </span>
  );
  const closedBadge = row.closed ? (
    <StatusBadge tone="neutral" data-testid="sub-issue-closed">
      {COPY.closed}
    </StatusBadge>
  ) : null;

  if (item.kind === "off_board") {
    return (
      <li className={styles.row} data-testid="sub-issue-row" data-kind="off_board" data-closed={String(row.closed)}>
        <a className={styles.rowLink} data-testid="sub-issue-github-link" href={item.url} target="_blank" rel="noopener noreferrer" title={row.title.tooltip}>
          {line1}
          <span className={`${styles.line2} t-meta`}>
            <StatusBadge tone="neutral" data-testid="sub-issue-off-board">
              {COPY.offBoard}
            </StatusBadge>
            {closedBadge}
          </span>
        </a>
      </li>
    );
  }

  const hasLine2 = row.closed || row.contentsLoaded === false || row.status !== null || row.assignees !== null;
  return (
    <li className={styles.row} data-testid="sub-issue-row" data-kind="in_app" data-sub-issue-id={item.id} data-closed={String(row.closed)} data-loaded={String(item.contentsLoaded)}>
      <IssueLink issueId={item.id} className={styles.rowLink} data-testid="sub-issue-link" title={row.title.tooltip}>
        {line1}
        {hasLine2 ? (
          <span className={`${styles.line2} t-meta`}>
            {closedBadge}
            {row.contentsLoaded === false ? (
              <StatusBadge tone="neutral" data-testid="sub-issue-not-loaded">
                {COPY.notLoaded}
              </StatusBadge>
            ) : null}
            {row.status !== null ? (
              <span>
                <span className="sr-only">{COPY.statusSr}</span>
                <span className={styles.strong} data-testid="sub-issue-status">
                  {row.status}
                </span>
              </span>
            ) : null}
            {row.assignees !== null ? (
              <span className={styles.assignees}>
                <IconUser size={12} />
                <span className="sr-only">{COPY.assigneesSr}</span>
                <span className={styles.strong} data-testid="sub-issue-assignees">
                  {row.assignees}
                </span>
              </span>
            ) : null}
          </span>
        ) : null}
      </IssueLink>
    </li>
  );
}

interface SubIssueBlockProps {
  readonly subIssues: NonNullable<IssueSubIssuesDto["subIssues"]>;
  readonly viewedRepo: string | null;
  readonly IssueLink: IssueLinkComponent;
  readonly headingRef: Ref<HTMLHeadingElement>;
  /** Ở trạng thái "chưa tải nội dung" (sau `issue-not-loaded`): tiêu đề cách trên ít hơn. */
  readonly afterMessage?: boolean;
}

const rowKey = (item: RelatedIssueDto, i: number): string => (item.kind === "in_app" ? item.id : `off:${item.repo}#${item.number}:${i}`);

/**
 * Khối "Sub-issue ({total})" (054b UI-2, UI-5): các dòng theo đúng thứ tự `items`, thu gọn 10 dòng khi nhiều hơn, rồi hai dòng đếm
 * (ngoài phạm vi, không đọc được; chỉ số, không lộ gì). Trạng thái mở/thu là state của khối (đổi issue thì dựng lại, về thu gọn).
 */
export function SubIssueBlock({ subIssues, viewedRepo, IssueLink, headingRef, afterMessage = false }: SubIssueBlockProps) {
  const headingId = useId();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const { rows, hiddenRows, collapsible } = collapsedRows(subIssues.items, expanded);
  const listRef = useRef<HTMLUListElement>(null);
  const ownHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const focusFirstRevealed = useRef(false);
  const moreFocused = useRef(false);

  const setHeading = (el: HTMLHeadingElement | null): void => {
    ownHeadingRef.current = el;
    if (typeof headingRef === "function") headingRef(el);
    else if (headingRef !== null) (headingRef as { current: HTMLHeadingElement | null }).current = el;
  };

  // "Hiện thêm": focus vào link của dòng đầu vừa hiện (dòng thứ 11).
  useEffect(() => {
    if (!expanded || !focusFirstRevealed.current) return;
    focusFirstRevealed.current = false;
    listRef.current?.children.item(10)?.querySelector<HTMLElement>("a")?.focus({ preventScroll: false });
  }, [expanded]);

  // Tự cập nhật làm số dòng xuống ≤ 10 khi focus đang ở nút thu gọn: nút mất, focus vào `h2` của khối.
  useEffect(() => {
    if (collapsible || !moreFocused.current) return;
    moreFocused.current = false;
    const active = document.activeElement;
    if (active === null || active === document.body) ownHeadingRef.current?.focus({ preventScroll: true });
  }, [collapsible]);

  const toggle = (): void => {
    if (!expanded) focusFirstRevealed.current = true;
    setExpanded(!expanded);
  };

  return (
    <section className={styles.subIssues} data-testid="issue-sub-issues" aria-labelledby={headingId}>
      <h2 id={headingId} ref={setHeading} className={`${styles.heading} ${afterMessage ? styles.headingAfterMessage : ""} t-title-section`} tabIndex={-1}>
        {COPY.heading} (
        <span data-testid="issue-sub-issues-total" data-total={subIssues.total}>
          {subIssues.total}
        </span>
        )
      </h2>
      {subIssues.items.length > 0 ? (
        <ul id={listId} ref={listRef} className={styles.list}>
          {rows.map((item, i) => (
            <SubIssueRow key={rowKey(item, i)} item={item} viewedRepo={viewedRepo} IssueLink={IssueLink} />
          ))}
        </ul>
      ) : null}
      {collapsible ? (
        <div className={styles.more}>
          <Button
            variant="ghost"
            data-testid="issue-sub-issues-more"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={toggle}
            onFocus={() => {
              moreFocused.current = true;
            }}
            onBlur={() => {
              moreFocused.current = false;
            }}
          >
            {expanded ? COPY.less : COPY.more(hiddenRows)}
          </Button>
        </div>
      ) : null}
      {subIssues.hidden > 0 ? (
        <p className={`${styles.count} t-meta`} data-testid="issue-sub-issues-hidden" data-count={subIssues.hidden}>
          {COPY.hidden(subIssues.hidden)}
        </p>
      ) : null}
      {subIssues.inaccessible > 0 ? (
        <p className={`${styles.count} t-meta`} data-testid="issue-sub-issues-inaccessible" data-count={subIssues.inaccessible}>
          {COPY.inaccessible(subIssues.inaccessible)}
        </p>
      ) : null}
    </section>
  );
}

/** Lỗi lần đầu của query quan hệ (054b UI-6, D-6): ở chỗ của khối Sub-issue; không `role="alert"`, không đụng `issue-load-error`. */
export function RelationsError({ retrying, onRetry, afterMessage = false }: { readonly retrying: boolean; readonly onRetry: (e: MouseEvent<HTMLButtonElement>) => void; readonly afterMessage?: boolean }) {
  return (
    <div className={`${styles.relError} ${afterMessage ? styles.relErrorAfterMessage : ""}`} data-testid="issue-relations-error">
      <p className={`${styles.relErrorText} t-meta`} role="status">
        <IconWarn />
        <span>{COPY.error}</span>
      </p>
      {/* Đang thử lại: `aria-disabled` + `aria-busy` (không `disabled`) để nút giữ focus (như InterestControl, RowPinButton). */}
      <Button variant="secondary" onClick={onRetry} {...(retrying ? { "aria-disabled": "true" as const, "aria-busy": "true" as const } : {})}>
        {retrying ? COPY.retrying : COPY.retry}
      </Button>
    </div>
  );
}
