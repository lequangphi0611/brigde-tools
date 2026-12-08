import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconInbox, IconSearch } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { useSelectViewingProject, type ViewingProjectSelection } from "../../shared/use-select-viewing-project.ts";
import { searchNoResultsCopy, stateNoResultsCopy, type NoResultsCopy } from "../../shared/no-results-copy.ts";
import { inboxSequence, IssuePanel } from "../issue-reader/index.ts";
import { OpenIssueForm } from "../open-issue/index.ts";
import type { InboxFilters as Filters, IssueListDto } from "./api.ts";
import { InboxFilters } from "./InboxFilters.tsx";
import { dataFilters, filtersFromSearch, listKind, projectNotFound, searchFromFilters, truncatedLine } from "./inbox-search.ts";
import { IssueRow } from "./IssueRow.tsx";
import { useIssueList } from "./use-issue-list.ts";
import styles from "./InboxPage.module.css";

const route = getRouteApi("/");

/** Inbox ở `/` (008, 010): issue đã tải nội dung, lọc Mở/Đóng, project đang xem, tìm theo số / title; mới cập nhật trước. */
export function InboxPage() {
  const search = route.useSearch();
  const navigate = useNavigate();
  const filters = filtersFromSearch(search);
  const { value, retry, stale } = useIssueList(filters);
  const selection = useSelectViewingProject();

  const go = (next: Filters, replace: boolean): void => void navigate({ to: "/", search: searchFromFilters(next), replace });

  return (
    <PageLayout topbar={<TopbarTitle>Inbox</TopbarTitle>}>
      <OpenIssueForm />
      {value.state === "error" ? (
        <Notice variant="error" role="alert" title="Không tải được danh sách" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
        </Notice>
      ) : null}
      {value.state === "ok" ? (
        <Body
          data={value.data}
          filters={filters}
          search={search}
          panelIssue={search.issue}
          busy={stale}
          selection={selection}
          onQChange={(q) => go({ ...filters, q }, true)}
          onStateChange={(state) => go({ ...filters, state }, false)}
        />
      ) : null}
      {search.issue !== undefined ? <IssuePanel issueId={search.issue} list="/" sequence={value.state === "ok" ? inboxSequence(value.data.issues) : []} /> : null}
    </PageLayout>
  );
}

interface BodyProps {
  readonly data: IssueListDto;
  readonly filters: Filters;
  readonly search: object;
  readonly panelIssue: string | undefined;
  readonly busy: boolean;
  readonly selection: ViewingProjectSelection;
  readonly onQChange: (q: string) => void;
  readonly onStateChange: (state: Filters["state"]) => void;
}

function Body({ data, filters, search, panelIssue, busy, selection, onQChange, onStateChange }: BodyProps) {
  const now = new Date();
  // `filters` (URL) chỉ cho control; trạng thái hiển thị theo bộ lọc của chính dữ liệu (có thể là placeholder của key cũ).
  const shown = dataFilters(data);
  const missing = projectNotFound(data);
  if (missing !== null) {
    return (
      <section aria-label="Danh sách issue" className={styles.list}>
        <div className={styles.message} data-testid="inbox-project-not-found">
          <p className="t-body-strong">Không tìm thấy project.</p>
          <p className={`${styles.muted} t-meta`}>Project #{missing} không có trong danh sách đang theo dõi.</p>
          <Link to="/" search={{}}>Về project đang xem</Link>
        </div>
      </section>
    );
  }
  const kind = listKind(data, shown.q);
  const showAll = (): void => onStateChange("all");
  const copy: NoResultsCopy | null =
    kind !== "no-results" ? null : shown.q !== "" ? searchNoResultsCopy(shown.q, shown.state, data.counts) : stateNoResultsCopy(shown.state === "closed" ? "closed" : "open");

  return (
    <section aria-label="Danh sách issue" className={styles.list} aria-busy={busy ? "true" : undefined}>
      <InboxFilters
        q={filters.q}
        projects={data.projects}
        selectedSeq={data.project?.seq}
        selection={selection}
        state={filters.state}
        counts={data.counts}
        showSearchAndState={kind !== "empty"}
        onQChange={onQChange}
        onStateChange={onStateChange}
      />
      {selection.pending ? (
        <p className={`${styles.muted} t-meta`} role="status" data-testid="viewing-project-pending">Đang đổi project…</p>
      ) : null}
      {selection.pending ? null : shown.q !== "" ? <p className="sr-only" role="status" data-testid="inbox-result-status">{data.total} issue.</p> : null}
      {!selection.pending && kind === "empty" ? (
        <div className={styles.empty}>
          <IconInbox size={28} strokeWidth={1.25} />
          <p className="t-body-strong" data-testid="inbox-empty">Chưa có issue nào.</p>
          <p className={`${styles.muted} t-meta`}>Issue sẽ hiện ở đây khi app tải nội dung của issue từ board.</p>
        </div>
      ) : null}
      {!selection.pending && copy !== null ? (
        <div className={styles.message} data-testid="inbox-no-results" data-reason={shown.q !== "" ? "search" : "state"}>
          <IconSearch size={28} strokeWidth={1.25} />
          <p className="t-body-strong">{copy.title}</p>
          <p className={`${styles.muted} t-meta`}>{copy.detail}</p>
          {copy.showAll ? <Button variant="secondary" data-testid="inbox-no-results-show-all" onClick={showAll}>Xem Tất cả</Button> : null}
        </div>
      ) : null}
      {!selection.pending && kind === "list" ? (
        <>
          <p className={`${styles.sub} t-meta`}>Issue đã tải nội dung, mới cập nhật trước.</p>
          {data.total > data.issues.length ? (
            <p role="note" className={`${styles.sub} t-meta`} data-testid="inbox-truncated">{truncatedLine(data.issues.length, data.total)}</p>
          ) : null}
          <ul className={styles.rows}>
            {data.issues.map((r) => <IssueRow key={r.id} row={r} now={now} search={search} panelCurrent={panelIssue === r.id} />)}
          </ul>
        </>
      ) : null}
    </section>
  );
}
