import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconList, IconPlus } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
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
  const { value, retry } = useBacklog(search.project, state);
  const { load, pendingId, failureOf } = useLoadIssue();
  const now = new Date();

  const go = (project: number | undefined, next: BacklogState): void =>
    void navigate({ to: "/backlog", search: { ...(project !== undefined ? { project } : {}), ...(next !== "open" ? { state: next } : {}) } });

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
              requestedSeq={search.project}
              now={now}
              pendingId={pendingId}
              failureOf={failureOf}
              onLoad={load}
              onProjectChange={(seq) => go(seq, state)}
              onStateChange={(next) => go(search.project ?? value.data.project?.seq, next)}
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
  readonly requestedSeq: number | undefined;
  readonly now: Date;
  readonly pendingId: string | null;
  readonly failureOf: ReturnType<typeof useLoadIssue>["failureOf"];
  readonly onLoad: (issueId: string) => void;
  readonly onProjectChange: (seq: number) => void;
  readonly onStateChange: (state: BacklogState) => void;
}

function Body({ data, state, requestedSeq, now, pendingId, failureOf, onLoad, onProjectChange, onStateChange }: BodyProps) {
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
        <BacklogFilters projects={data.projects} selectedSeq={project.seq} state={state} counts={data.counts} onProjectChange={onProjectChange} onStateChange={onStateChange} showState={false} />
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
          <BacklogFilters projects={data.projects} selectedSeq={project.seq} state={state} counts={data.counts} onProjectChange={onProjectChange} onStateChange={onStateChange} />
          <p className={`${styles.muted} t-meta`}>Issue đang nằm trên board, mới cập nhật trước.</p>
          {data.total > data.rows.length ? (
            <p role="note" className={`${styles.muted} t-meta`} data-testid="backlog-truncated">{truncatedLine(data.rows.length, data.total)}</p>
          ) : null}
          {data.rows.length === 0 ? (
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
        </>
      )}
    </>
  );
}
