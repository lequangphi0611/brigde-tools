import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconList, IconPlus, IconSearch, IconSliders, IconX } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { BoardPausedLine } from "../../shared/BoardPausedLine.tsx";
import { NoBoardMessage } from "../../shared/NoBoardMessage.tsx";
import { canMemberAddProject } from "../../shared/member-owners.ts";
import { useMemberOwners } from "../../shared/use-member-owners.ts";
import { searchNoResultsCopy } from "../../shared/no-results-copy.ts";
import { normalizeSearchText } from "../../shared/search-param.ts";
import { backlogQueryKeyBase, type BacklogDto, type BacklogState } from "./api.ts";
import { backlogUrlSearch, claimableNote, hasExtraFilter, withoutExtraFilters, type BacklogFilter } from "./backlog-filter-logic.ts";
import { ClaimableStatusDialog } from "./ClaimableStatusDialog.tsx";
import { SavedFilterBar } from "./SavedFilterBar.tsx";
import { backlogSequence, IssuePanel, issuePanelNav } from "../issue-reader/index.ts";
import { canRemoveFromBacklog, ProjectRemoveDialog, removalCopy } from "../project-removal/index.ts";
import { canEditCloseRuleFromBacklog, CloseRuleDialog, closeRuleCopy } from "../close-rule/index.ts";
import { BacklogFilters } from "./BacklogFilters.tsx";
import { BacklogRow } from "./BacklogRow.tsx";
import { emptyCopy, FILTERED_EMPTY, projectName, projectRefLabel, scanLine, truncatedLine } from "./backlog-labels.ts";
import { useBacklog, useLoadIssue } from "./use-backlog.ts";
import styles from "./BacklogPage.module.css";

const route = getRouteApi("/backlog");

/** Trang `/backlog` (023): mọi issue đang nằm trên một board, kể cả issue chỉ có mốc. Nối hook dữ liệu với phần trình bày. */
export function BacklogPage() {
  const search = route.useSearch();
  const navigate = useNavigate();
  const state: BacklogState = search.state ?? "open";
  const q = normalizeSearchText(search.q) ?? "";
  // 134: Status (nhiều), chưa assign ai, "Việc có thể nhận"; (135) label nằm trên URL như trạng thái và từ khoá.
  const filter: BacklogFilter = {
    state,
    q,
    statuses: search.status ?? [],
    labels: search.label ?? [],
    unassigned: search.assignee === "none",
    claimable: search.view === "claimable",
  };
  const { value, retry, stale } = useBacklog(search.project, filter);
  const { load, pendingId, failureOf } = useLoadIssue();
  // 118 (UI-1): member có lối vào "Thêm project" khi admin đã cho phép ≥ 1 owner; admin không chờ query (không gọi).
  const isAdmin = useIsAdmin();
  const owners = useMemberOwners(!isAdmin);
  const canAdd = isAdmin || canMemberAddProject(owners.owners);
  // 192: tên board, lần quét và thao tác của board đứng trên thanh tiêu đề trang (portal vào chỗ dưới đây).
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null);
  const now = new Date();

  // Ô tìm dùng replace (không đầy lịch sử); đổi bộ lọc giữ từ khoá và các bộ lọc khác. Project không nằm trên URL (048).
  // Panel đang mở: đổi lọc/tìm giữ panel và issue đang xem, `replace` để Back vẫn đóng panel (112 D-4).
  const go = (next: BacklogFilter, replace = false): void => {
    const nextSearch = backlogUrlSearch(next);
    void navigate(search.issue !== undefined ? issuePanelNav("/backlog", nextSearch, search.issue, { panelOpen: true }) : { to: "/backlog", search: nextSearch, replace });
  };

  return (
    <PageLayout
      topbar={
        <>
          <TopbarTitle>Backlog</TopbarTitle>
          <div ref={setHeadSlot} className={styles.slot} />
        </>
      }
    >
      <div data-testid="backlog-page" className={styles.page}>
        {value.state === "loading" ? (
          <p className={`${styles.muted} t-meta`} data-testid="backlog-loading" aria-busy="true">Đang tải backlog…</p>
        ) : null}
        {value.state === "error" || value.state === "not_found" ? (
          <Notice variant="error" role="alert" testId="backlog-error" title="Không tải được backlog" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
            <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
          </Notice>
        ) : null}
        {value.state === "ok" ? (
          <>
            {value.refreshError ? (
              <StatusBadge tone="failed" role="status" data-testid="backlog-refresh-error">Không cập nhật được, đang thử lại…</StatusBadge>
            ) : null}
            <Body
              data={value.data}
              headSlot={headSlot}
              filter={filter}
              busy={stale}
              requestedSeq={search.project}
              canAdd={canAdd}
              search={search}
              panelIssue={search.issue}
              now={now}
              pendingId={pendingId}
              failureOf={failureOf}
              onLoad={load}
              onFilterChange={(next) => go(next)}
              onQChange={(next) => go({ ...filter, q: next }, true)}
            />
          </>
        ) : null}
      </div>
      {search.issue !== undefined ? <IssuePanel issueId={search.issue} list="/backlog" sequence={value.state === "ok" ? backlogSequence(value.data.rows) : []} /> : null}
    </PageLayout>
  );
}

interface BodyProps {
  readonly data: BacklogDto;
  /** Chỗ trên thanh tiêu đề cho tên board và thao tác (192); `null` ở lần vẽ đầu. */
  readonly headSlot: HTMLElement | null;
  /** Bộ lọc trên URL (control); hiển thị theo `data.filter`/`data.state` (bộ lọc mà dữ liệu thực sự thuộc về). */
  readonly filter: BacklogFilter;
  /** Đang hiện dữ liệu của bộ lọc trước (keepPreviousData): giữ nguyên danh sách, chỉ đánh dấu `aria-busy`. */
  readonly busy: boolean;
  readonly requestedSeq: number | undefined;
  /** Hiện "Thêm project" (`backlog-add-project`): admin, hoặc member khi danh sách owner cho phép không rỗng (118). */
  readonly canAdd: boolean;
  readonly search: object;
  readonly panelIssue: string | undefined;
  readonly now: Date;
  readonly pendingId: string | null;
  readonly failureOf: ReturnType<typeof useLoadIssue>["failureOf"];
  readonly onLoad: (issueId: string) => void;
  readonly onFilterChange: (next: BacklogFilter) => void;
  readonly onQChange: (q: string) => void;
}

function Body({ data, headSlot, filter, busy, requestedSeq, canAdd, search, panelIssue, now, pendingId, failureOf, onLoad, onFilterChange, onQChange }: BodyProps) {
  const isAdmin = useIsAdmin();
  const [claimableOpen, setClaimableOpen] = useState(false);
  const { project } = data;
  if (!isAdmin && data.projects.length === 0) return <NoBoardMessage />;
  if (project === null) {
    return (
      <div className={styles.message} data-testid="backlog-project-not-found">
        <p className="t-body-strong">Không tìm thấy board.</p>
        <p className={`${styles.muted} t-meta`}>
          {requestedSeq !== undefined ? `Board #${requestedSeq} không có trong danh sách đang theo dõi.` : "Chưa có board nào đang theo dõi."}
        </p>
        <Link to="/backlog" search={{}}>Về Backlog</Link>
      </div>
    );
  }
  const scanned = project.lastPolledAt !== null;
  // 120a (UI-6): member là người thêm board gỡ được ở đây; admin gỡ ở `/admin/projects`.
  const canRemove = canRemoveFromBacklog({ isAdmin, addedByMe: project.addedByMe });
  // 120b (UI-2): cùng điều kiện, không phụ thuộc người xem khác (board đã chia sẻ → hộp ở `denied`); admin sửa ở `/admin/projects`.
  const canEditCloseRule = canEditCloseRuleFromBacklog({ isAdmin, addedByMe: project.addedByMe });
  // URL (`state`, `q`) chỉ cho control; trạng thái hiển thị theo bộ lọc mà dữ liệu thực sự thuộc về (có thể là placeholder của key cũ).
  const shownState = data.state;
  const shownQ = data.filter.q ?? "";
  // 134: "Việc có thể nhận" của dữ liệu đang hiện; chưa chọn Status thì thay danh sách bằng lời nhắc.
  const shownClaimable = data.filter.view === "claimable";
  const claimableUnset = shownClaimable && data.claimableStatuses.length === 0;
  const shownFiltered = hasExtraFilter({ statuses: data.filter.statuses, labels: data.filter.labels, unassigned: data.filter.unassigned, claimable: shownClaimable });
  return (
    <div className={styles.body} aria-busy={busy ? "true" : undefined}>
      {headSlot === null ? null : createPortal(
        <header className={styles.head}>
          <div className={styles.headText}>
            <h2 className="t-meta" data-testid="backlog-project-title">{projectName(project)}</h2>
            <p className={`${styles.muted} t-meta`}>
              {scanned ? scanLine(project, project.lastPolledAt, formatTime(project.lastPolledAt ?? "", now)) : `${projectRefLabel(project)} · Chưa quét`}
            </p>
          </div>
          {canAdd || canEditCloseRule || canRemove ? (
            <div className={styles.headActions}>
              {canAdd ? (
                <Link to="/projects/new" search={{}} className={styles.addProject} data-testid="backlog-add-project">
                  <IconPlus />
                  Thêm project
                </Link>
              ) : null}
              {canEditCloseRule ? <CloseRuleAction seq={project.seq} name={projectName(project)} /> : null}
              {canRemove ? <RemoveBoardAction seq={project.seq} name={projectName(project)} /> : null}
            </div>
          ) : null}
        </header>,
        headSlot,
      )}
      {!scanned ? (
        <>
        <BoardPausedLine testId="backlog-board-paused" scan={project.scan} />
        <div className={styles.message} data-testid="backlog-not-scanned">
          <IconList size={28} strokeWidth={1.25} />
          <p className="t-body-strong">Board chưa được quét.</p>
          <p className={`${styles.muted} t-meta`}>Danh sách có sau lần poll đầu tiên.</p>
          {isAdmin ? <Link to="/status">Xem trang Tình trạng</Link> : null}
        </div>
        </>
      ) : (
        <>
          <BacklogFilters
            filter={filter}
            counts={data.counts}
            statusOptions={data.statusOptions}
            labelOptions={data.labelOptions}
            onChange={onFilterChange}
            onQChange={onQChange}
            onEditClaimable={() => setClaimableOpen(true)}
            claimableReady={data.claimableStatuses.length > 0}
            saved={<SavedFilterBar seq={project.seq} filter={filter} saved={data.savedFilter} />}
          />
          {claimableOpen ? (
            <ClaimableStatusDialog
              seq={project.seq}
              boardName={projectName(project)}
              options={data.statusOptions.map((o) => o.name)}
              saved={data.claimableStatuses}
              onClose={() => setClaimableOpen(false)}
              onSaved={() => {
                setClaimableOpen(false);
                if (!filter.claimable) onFilterChange({ ...filter, claimable: true });
              }}
            />
          ) : null}
          <BoardPausedLine testId="backlog-board-paused" scan={project.scan} />
          <div className={styles.listBlock}>
            {shownClaimable && !claimableUnset ? (
              <p className={`${styles.muted} t-meta`} data-testid="backlog-claimable-note">{claimableNote(data.claimableStatuses)}</p>
            ) : null}
            {data.total > data.rows.length ? (
              <p role="note" className={`${styles.muted} t-meta`} data-testid="backlog-truncated">{truncatedLine(data.rows.length, data.total)}</p>
            ) : null}
            {shownQ !== "" ? <p className="sr-only" role="status">{data.total} issue.</p> : null}
            {claimableUnset ? (
              <div className={styles.message} data-testid="backlog-claimable-unset">
                <IconList size={28} strokeWidth={1.25} />
                <p className="t-body-strong">Bạn chưa chọn Status có thể nhận cho board này.</p>
                <p className={`${styles.muted} t-meta`}>Chọn các Status mà việc ở đó có thể nhận (vd việc chưa bắt đầu).</p>
                <Button variant="primary" data-testid="backlog-claimable-setup" onClick={() => setClaimableOpen(true)}>Chọn Status</Button>
              </div>
            ) : data.rows.length === 0 && shownQ !== "" ? (
              <NoResults
                q={shownQ}
                state={shownState}
                counts={data.counts}
                filtered={shownFiltered}
                onShowAll={() => onFilterChange({ ...filter, state: "all" })}
                onClearFilters={() => onFilterChange(withoutExtraFilters(filter))}
              />
            ) : data.rows.length === 0 ? (
              <div className={styles.message} data-testid="backlog-empty" data-state={shownState} {...(shownFiltered ? { "data-filtered": "true" } : {})}>
                <IconList size={28} strokeWidth={1.25} />
                <p className="t-body-strong">{shownFiltered ? FILTERED_EMPTY.title : emptyCopy(shownState)}</p>
                <p className={`${styles.muted} t-meta`}>{shownFiltered ? FILTERED_EMPTY.detail : "Pull request và draft issue không hiển thị ở đây."}</p>
              </div>
            ) : (
              <ul className={styles.list} data-testid="backlog-list">
                {data.rows.map((r) => (
                  <BacklogRow key={r.id} row={r} now={now} search={search} panelCurrent={panelIssue === r.id} panelOpen={panelIssue !== undefined} pending={pendingId === r.id} busy={pendingId !== null} failure={failureOf(r.id)} onLoad={onLoad} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Nút "Quy tắc đóng" của member là người thêm board (120b UI-2) + hộp sửa quy tắc (biến thể member). Hộp sống qua lần làm mới Backlog
 * (không tải lại kiểm). Đóng hộp trả focus về nút; board không còn thì làm mới Backlog (hiện "không tìm thấy board").
 */
function CloseRuleAction({ seq, name }: { readonly seq: number; readonly name: string }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  // Trả focus sau khi hộp (modal) đã rời DOM; nút không còn (board vừa gỡ) thì thôi.
  useEffect(() => {
    if (!returnFocus) return;
    wrapRef.current?.querySelector<HTMLElement>('[data-testid="backlog-close-rule"]')?.focus();
    setReturnFocus(false);
  }, [returnFocus]);
  return (
    <span ref={wrapRef} className={styles.removeAction}>
      <Button variant="ghost" data-testid="backlog-close-rule" onClick={() => setOpen(true)}>
        <IconSliders size={14} />
        {closeRuleCopy.button}
      </Button>
      {open ? (
        <CloseRuleDialog
          seq={seq}
          name={name}
          role="member"
          onClose={(refresh) => {
            setOpen(false);
            setReturnFocus(true);
            if (refresh) void client.invalidateQueries({ queryKey: backlogQueryKeyBase });
          }}
        />
      ) : null}
    </span>
  );
}

/**
 * Nút "Gỡ board" của member là người thêm board (120a UI-6) + hộp xác nhận (biến thể member). Đóng hộp trả focus về nút; gỡ xong về `/`
 * (project đang xem rơi về mặc định, hết board thì màn chưa có board).
 */
function RemoveBoardAction({ seq, name }: { readonly seq: number; readonly name: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  // Trả focus sau khi hộp (modal) đã rời DOM.
  useEffect(() => {
    if (!returnFocus) return;
    wrapRef.current?.querySelector<HTMLElement>('[data-testid="backlog-remove-project"]')?.focus();
    setReturnFocus(false);
  }, [returnFocus]);
  return (
    <span ref={wrapRef} className={styles.removeAction}>
      <Button variant="ghost" data-testid="backlog-remove-project" onClick={() => setOpen(true)}>
        <IconX />
        {removalCopy.backlogButton}
      </Button>
      {open ? (
        <ProjectRemoveDialog
          seq={seq}
          name={name}
          role="member"
          onClose={(refresh) => {
            setOpen(false);
            setReturnFocus(true);
            if (refresh) void client.invalidateQueries({ queryKey: backlogQueryKeyBase });
          }}
          onRemoved={() => {
            setOpen(false);
            // Rời Backlog trước; hook làm mới query của translator sau khi điều hướng xong (không nháy "không tìm thấy project").
            return navigate({ to: "/", search: {} });
          }}
        />
      ) : null}
    </span>
  );
}

interface NoResultsProps {
  readonly q: string;
  readonly state: BacklogState;
  readonly counts: { readonly open: number; readonly closed: number };
  /** Đang lọc thêm ngoài trạng thái và từ khoá: nói rõ và cho bỏ (190 A5). */
  readonly filtered: boolean;
  readonly onShowAll: () => void;
  readonly onClearFilters: () => void;
}

function NoResults({ q, state, counts, filtered, onShowAll, onClearFilters }: NoResultsProps) {
  const copy = searchNoResultsCopy(q, state, counts);
  return (
    <div className={styles.message} data-testid="backlog-no-results">
      <IconSearch size={28} strokeWidth={1.25} />
      <p className="t-body-strong">{copy.title}</p>
      <p className={`${styles.muted} t-meta`}>{copy.detail}</p>
      {copy.showAll ? <Button variant="secondary" data-testid="backlog-no-results-show-all" onClick={onShowAll}>Xem Tất cả</Button> : null}
      {filtered ? (
        <>
          <p className={`${styles.muted} t-meta`} data-testid="backlog-no-results-filtered">Đang lọc thêm theo Status, Label hoặc người nhận, nên có thể còn issue khớp bị ẩn.</p>
          <Button variant="secondary" data-testid="backlog-no-results-clear" onClick={onClearFilters}>Bỏ các bộ lọc thêm</Button>
        </>
      ) : null}
    </div>
  );
}
