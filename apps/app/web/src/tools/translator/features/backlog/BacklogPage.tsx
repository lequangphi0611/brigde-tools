import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconList, IconPlus, IconSearch } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { searchNoResultsCopy } from "../../shared/no-results-copy.ts";
import { normalizeSearchText } from "../../shared/search-param.ts";
import type { BacklogDto, BacklogState } from "./api.ts";
import { BacklogFilters } from "./BacklogFilters.tsx";
import { BacklogRow } from "./BacklogRow.tsx";
import { emptyCopy, projectName, projectRefLabel, scanLine, truncatedLine } from "./backlog-labels.ts";
import { useBacklog, useLoadIssue } from "./use-backlog.ts";
import styles from "./BacklogPage.module.css";

const route = getRouteApi("/backlog");

/** Trang `/backlog` (023): mọi issue đang nằm trên một board, kể cả issue chỉ có mốc. Nối hook dữ liệu với phần trình bày. */
export function BacklogPage() {
  const search = route.useSearch();
  const navigate = useNavigate();
  const state: BacklogState = search.state ?? "open";
  const q = normalizeSearchText(search.q) ?? "";
  const { value, retry, stale } = useBacklog(search.project, state, q);
  const [typing, setTyping] = useState(false);
  const { load, pendingId, failureOf } = useLoadIssue();
  const now = new Date();

  // Ô tìm dùng replace (không đầy lịch sử); đổi board/trạng thái giữ từ khoá.
  const go = (project: number | undefined, next: BacklogState, nextQ: string, replace = false): void =>
    void navigate({
      to: "/backlog",
      search: { ...(project !== undefined ? { project } : {}), ...(next !== "open" ? { state: next } : {}), ...(nextQ !== "" ? { q: nextQ } : {}) },
      replace,
    });

  return (
    <PageLayout topbar={<TopbarTitle>Backlog</TopbarTitle>}>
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
              state={state}
              q={q}
              stale={stale || typing}
              onQPendingChange={setTyping}
              requestedSeq={search.project}
              now={now}
              pendingId={pendingId}
              failureOf={failureOf}
              onLoad={load}
              onProjectChange={(seq) => go(seq, state, q)}
              onStateChange={(next) => go(search.project ?? value.data.project?.seq, next, q)}
              onQChange={(next) => go(search.project, state, next, true)}
            />
          </>
        ) : null}
      </div>
    </PageLayout>
  );
}

interface BodyProps {
  readonly data: BacklogDto;
  readonly state: BacklogState;
  readonly q: string;
  /** Đang hiện dữ liệu của bộ lọc trước: giữ thanh lọc (để ô tìm không mất focus) nhưng không hiện dòng cũ như kết quả mới. */
  readonly stale: boolean;
  readonly requestedSeq: number | undefined;
  readonly now: Date;
  readonly pendingId: string | null;
  readonly failureOf: ReturnType<typeof useLoadIssue>["failureOf"];
  readonly onLoad: (issueId: string) => void;
  readonly onProjectChange: (seq: number) => void;
  readonly onStateChange: (state: BacklogState) => void;
  readonly onQChange: (q: string) => void;
  readonly onQPendingChange: (pending: boolean) => void;
}

function Body({ data, state, q, stale, requestedSeq, now, pendingId, failureOf, onLoad, onProjectChange, onStateChange, onQChange, onQPendingChange }: BodyProps) {
  const { project } = data;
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
  return (
    <>
      <header className={styles.head}>
        <div className={styles.headText}>
          <h2 className="t-title-section" data-testid="backlog-project-title">{projectName(project)}</h2>
          <p className={`${styles.muted} t-meta`}>
            {scanned ? scanLine(project, project.lastPolledAt, formatTime(project.lastPolledAt ?? "", now)) : `${projectRefLabel(project)} · Chưa quét`}
          </p>
        </div>
        <Link to="/projects/new" search={{}} className={styles.addProject} data-testid="backlog-add-project">
          <IconPlus />
          Thêm project
        </Link>
      </header>
      {!scanned && data.projects.length >= 2 ? (
        <BacklogFilters projects={data.projects} selectedSeq={project.seq} state={state} counts={data.counts} onProjectChange={onProjectChange} onStateChange={onStateChange} showState={false} q={q} onQChange={onQChange} onQPendingChange={onQPendingChange} />
      ) : null}
      {!scanned ? (
        <div className={styles.message} data-testid="backlog-not-scanned">
          <IconList size={28} strokeWidth={1.25} />
          <p className="t-body-strong">Board chưa được quét.</p>
          <p className={`${styles.muted} t-meta`}>Danh sách có sau lần poll đầu tiên.</p>
          <Link to="/status">Xem trang Tình trạng</Link>
        </div>
      ) : (
        <>
          <BacklogFilters projects={data.projects} selectedSeq={project.seq} state={state} q={q} counts={data.counts} onProjectChange={onProjectChange} onStateChange={onStateChange} onQChange={onQChange} onQPendingChange={onQPendingChange} />
          {stale ? <p className={`${styles.muted} t-meta`} aria-busy="true">Đang tải…</p> : <>
          <p className={`${styles.muted} t-meta`}>Issue đang nằm trên board, mới cập nhật trước.</p>
          {data.total > data.rows.length ? (
            <p role="note" className={`${styles.muted} t-meta`} data-testid="backlog-truncated">{truncatedLine(data.rows.length, data.total)}</p>
          ) : null}
          {q !== "" ? <p className="sr-only" role="status">{data.total} issue.</p> : null}
          {data.rows.length === 0 && q !== "" ? (
            <NoResults q={q} state={state} counts={data.counts} onShowAll={() => onStateChange("all")} />
          ) : data.rows.length === 0 ? (
            <div className={styles.message} data-testid="backlog-empty" data-state={state}>
              <IconList size={28} strokeWidth={1.25} />
              <p className="t-body-strong">{emptyCopy(state)}</p>
              <p className={`${styles.muted} t-meta`}>Pull request và draft issue không hiển thị ở đây.</p>
            </div>
          ) : (
            <ul className={styles.list} data-testid="backlog-list">
              {data.rows.map((r) => (
                <BacklogRow key={r.id} row={r} now={now} pending={pendingId === r.id} busy={pendingId !== null} failure={failureOf(r.id)} onLoad={onLoad} />
              ))}
            </ul>
          )}
          </>}
        </>
      )}
    </>
  );
}

interface NoResultsProps {
  readonly q: string;
  readonly state: BacklogState;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly onShowAll: () => void;
}

function NoResults({ q, state, counts, onShowAll }: NoResultsProps) {
  const copy = searchNoResultsCopy(q, state, counts);
  return (
    <div className={styles.message} data-testid="backlog-no-results">
      <IconSearch size={28} strokeWidth={1.25} />
      <p className="t-body-strong">{copy.title}</p>
      <p className={`${styles.muted} t-meta`}>{copy.detail}</p>
      {copy.showAll ? <Button variant="secondary" data-testid="backlog-no-results-show-all" onClick={onShowAll}>Xem Tất cả</Button> : null}
    </div>
  );
}
