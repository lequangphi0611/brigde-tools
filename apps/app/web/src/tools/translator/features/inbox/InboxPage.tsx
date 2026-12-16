import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { useLocalDayTick } from "../../../../shared/lib/use-local-day-tick.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconInbox, IconSearch, IconUser } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { NoBoardMessage } from "../../shared/NoBoardMessage.tsx";
import { searchNoResultsCopy, stateNoResultsCopy, type NoResultsCopy } from "../../shared/no-results-copy.ts";
import { inboxSequence, IssuePanel, issuePanelNav } from "../issue-reader/index.ts";
import { OpenIssueForm } from "../open-issue/index.ts";
import type { InboxFilters as Filters, IssueListDto } from "./api.ts";
import { InboxFilters } from "./InboxFilters.tsx";
import { InboxGroup } from "./InboxGroup.tsx";
import { flattenSections, groupInboxRows, inboxRowTime, inboxSectionHeadingIds, type InboxSection } from "./inbox-sections.ts";
import { dataFilters, filtersFromSearch, listKind, projectNotFound, searchFromFilters, truncatedLine, VIEW_TABS } from "./inbox-search.ts";
import { INBOX_VIEW_PANEL_ID, InboxViewTabs } from "./InboxViewTabs.tsx";
import { IssueRow } from "./IssueRow.tsx";
import { useIssueList } from "./use-issue-list.ts";
import styles from "./InboxPage.module.css";

const route = getRouteApi("/");

/**
 * Inbox ở `/` (008, 010): issue đã tải nội dung, lọc Mở/Đóng, project đang xem, tìm theo số / title; mới cập nhật trước.
 * Chia thành mục theo ngày của `Issue.updatedAt` theo giờ máy người xem (108); render lại lúc nửa đêm địa phương.
 * Người đã khớp GitHub login có tab "Liên quan tới tôi" / "Tất cả" (107, `view` trên URL).
 */
export function InboxPage() {
  const search = route.useSearch();
  const navigate = useNavigate();
  const filters = filtersFromSearch(search);
  const { value, retry, stale } = useIssueList(filters);
  const isAdmin = useIsAdmin();
  const noBoard = !isAdmin && value.state === "ok" && value.data.projects.length === 0;
  useLocalDayTick();
  const now = new Date();
  const sections =
    value.state === "ok" ? groupInboxRows(value.data.issues, now, { nextOmittedUpdatedAt: value.data.nextOmittedUpdatedAt }) : [];

  // Panel đang mở: đổi lọc/tìm/tab giữ panel và issue đang xem, `replace` để Back vẫn đóng panel (112 D-4).
  const go = (next: Filters, replace: boolean): void =>
    void navigate(
      search.issue !== undefined
        ? issuePanelNav("/", searchFromFilters(next), search.issue, { panelOpen: true })
        : { to: "/", search: searchFromFilters(next), replace },
    );

  return (
    <PageLayout topbar={<TopbarTitle>Inbox</TopbarTitle>}>
      {isAdmin ? <OpenIssueForm /> : null}
      {value.state === "error" ? (
        <Notice variant="error" role="alert" title="Không tải được danh sách" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
        </Notice>
      ) : null}
      {noBoard ? <NoBoardMessage /> : null}
      {value.state === "ok" && !noBoard ? (
        <Body
          isAdmin={isAdmin}
          data={value.data}
          sections={sections}
          now={now}
          filters={filters}
          search={search}
          panelIssue={search.issue}
          busy={stale}
          onQChange={(q) => go({ ...filters, q }, true)}
          onStateChange={(state) => go({ ...filters, state }, false)}
          onViewChange={(view) => go({ ...filters, view }, false)}
        />
      ) : null}
      {search.issue !== undefined ? <IssuePanel issueId={search.issue} list="/" sequence={inboxSequence(flattenSections(sections))} /> : null}
    </PageLayout>
  );
}

interface BodyProps {
  readonly isAdmin: boolean;
  readonly data: IssueListDto;
  /** Mục của danh sách theo thứ tự hiển thị (108). */
  readonly sections: readonly InboxSection[];
  readonly now: Date;
  readonly filters: Filters;
  readonly search: object;
  readonly panelIssue: string | undefined;
  readonly busy: boolean;
  readonly onQChange: (q: string) => void;
  readonly onStateChange: (state: Filters["state"]) => void;
  readonly onViewChange: (view: Filters["view"]) => void;
}

function Body({ isAdmin, data, sections, now, filters, search, panelIssue, busy, onQChange, onStateChange, onViewChange }: BodyProps) {
  // `filters` (URL) chỉ cho control; trạng thái hiển thị theo bộ lọc của chính dữ liệu (có thể là placeholder của key cũ).
  const shown = dataFilters(data);
  const missing = projectNotFound(data);
  if (missing !== null) {
    return (
      <section aria-label="Danh sách issue" className={isAdmin ? styles.list : `${styles.list} ${styles.listFirst}`}>
        <div className={styles.message} data-testid="inbox-project-not-found">
          <p className="t-body-strong">Không tìm thấy project.</p>
          <p className={`${styles.muted} t-meta`}>Project #{missing} không có trong danh sách đang theo dõi.</p>
          <Link to="/" search={{}}>Về project đang xem</Link>
        </div>
      </section>
    );
  }
  const kind = listKind(data, shown.q);
  const headingIds = inboxSectionHeadingIds(sections);
  const showAll = (): void => onStateChange("all");
  const copy: NoResultsCopy | null =
    kind !== "no-results" ? null : shown.q !== "" ? searchNoResultsCopy(shown.q, shown.state, data.counts) : stateNoResultsCopy(shown.state === "closed" ? "closed" : "open");

  const content = (
    <>
      {kind !== "empty" && kind !== "relevant-empty" ? (
        <InboxFilters q={filters.q} state={filters.state} counts={data.counts} onQChange={onQChange} onStateChange={onStateChange} />
      ) : null}
      {shown.q !== "" ? <p className="sr-only" role="status" data-testid="inbox-result-status">{data.total} issue.</p> : null}
      {kind === "relevant-empty" ? (
        <div className={styles.empty} data-testid="inbox-relevant-empty">
          <IconUser size={28} strokeWidth={1.25} />
          <p className="t-body-strong">Chưa có issue nào liên quan tới bạn.</p>
          <p className={`${styles.muted} t-meta`}>Issue đang assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.</p>
          <Button variant="secondary" data-testid="inbox-relevant-empty-all" onClick={() => onViewChange("all")}>Xem tab Tất cả</Button>
        </div>
      ) : null}
      {kind === "empty" ? (
        <div className={styles.empty}>
          <IconInbox size={28} strokeWidth={1.25} />
          <p className="t-body-strong" data-testid="inbox-empty">Chưa có issue nào.</p>
          <p className={`${styles.muted} t-meta`}>Issue sẽ hiện ở đây khi app tải nội dung của issue từ board.</p>
        </div>
      ) : null}
      {copy !== null ? (
        <div className={styles.message} data-testid="inbox-no-results" data-reason={shown.q !== "" ? "search" : "state"}>
          <IconSearch size={28} strokeWidth={1.25} />
          <p className="t-body-strong">{copy.title}</p>
          <p className={`${styles.muted} t-meta`}>{copy.detail}</p>
          {copy.showAll ? <Button variant="secondary" data-testid="inbox-no-results-show-all" onClick={showAll}>Xem Tất cả</Button> : null}
        </div>
      ) : null}
      {kind === "list" ? (
        <>
          <p className={`${styles.sub} t-meta`}>Issue đã tải nội dung, mới cập nhật trước.</p>
          {data.total > data.issues.length ? (
            <p role="note" className={`${styles.sub} t-meta`} data-testid="inbox-truncated">{truncatedLine(data.issues.length, data.total)}</p>
          ) : null}
          {sections.map((section, i) => (
            <InboxGroup key={headingIds[i]} section={section} headingId={headingIds[i]!}>
              {section.rows.map((r) => (
                <IssueRow key={r.id} row={r} time={inboxRowTime(section.kind, r.ghUpdatedAt, now)} search={search} panelCurrent={panelIssue === r.id} panelOpen={panelIssue !== undefined} />
              ))}
            </InboxGroup>
          ))}
        </>
      ) : null}
    </>
  );
  // Tab chọn theo URL (`filters.view`, đổi ngay khi bấm); thanh tab chỉ khi dữ liệu báo người xem đã khớp (107). Chưa khớp: DOM như trước 107.
  const selectedTabId = VIEW_TABS.find((t) => t.view === filters.view)?.id;

  return (
    <section aria-label="Danh sách issue" className={isAdmin ? styles.list : `${styles.list} ${styles.listFirst}`} aria-busy={busy ? "true" : undefined}>
      {data.relevantTab ? (
        <>
          <InboxViewTabs view={filters.view} onViewChange={onViewChange} />
          <div role="tabpanel" id={INBOX_VIEW_PANEL_ID} data-testid="inbox-view-panel" aria-labelledby={selectedTabId} className={styles.tabpanel}>
            {content}
          </div>
        </>
      ) : (
        content
      )}
    </section>
  );
}
