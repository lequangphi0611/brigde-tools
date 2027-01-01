import { useEffect, useRef } from "react";
import { useViewerName } from "../../../shared/api/viewer-role.ts";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import ops from "../Operations.module.css";
import type { ErrorOverviewDto } from "./api.ts";
import { errorsCopy as copy } from "./errors-copy.ts";
import { adviceText, headlineText } from "./errors-logic.ts";
import { HoursBlock } from "./HoursBlock.tsx";
import { LoadState } from "./LoadState.tsx";
import { RepeatedBlock } from "./RepeatedBlock.tsx";
import { takeViewed } from "./return-focus.ts";
import { SourcesBlock } from "./SourcesBlock.tsx";
import { useErrors } from "./use-errors.ts";

/** `/admin/errors` (225): lỗi đến từ đâu, ai đang bị, có nên nhắn ai. */
export function ErrorsPage() {
  const errors = useErrors();
  const title = useRef<HTMLHeadingElement>(null);
  const returned = useRef(false);
  // Quay về từ trang của một người: focus vào link của họ, không còn thì vào tiêu đề.
  useEffect(() => {
    if (errors.data === undefined || returned.current) return;
    returned.current = true;
    const userId = takeViewed();
    if (userId === null) return;
    (document.querySelector<HTMLElement>(`[data-testid="errors-person-open"][data-user-id="${userId}"]`) ?? title.current)?.focus();
  }, [errors.data]);
  // Nút "Thử lại" biến mất khi tải được.
  const retry = (): void => void errors.refetch().then((r) => (r.isSuccess ? title.current?.focus() : undefined));
  return (
    <PageLayout topbar={<TopbarTitle titleRef={title}>{copy.title}</TopbarTitle>} data-testid="errors-page">
      {errors.data !== undefined ? <Overview overview={errors.data} refreshError={errors.isError} /> : <LoadState testId="errors" failed={errors.isError} onRetry={retry} />}
    </PageLayout>
  );
}

function Overview({ overview, refreshError }: { readonly overview: ErrorOverviewDto; readonly refreshError: boolean }) {
  const viewer = useViewerName();
  return (
    <div className={ops.page}>
      <div className={ops.head}>
        {refreshError ? (
          <StatusBadge tone="warning" role="status" data-testid="errors-refresh-error">
            {copy.refreshError}
          </StatusBadge>
        ) : null}
        <p className="t-title-page" data-testid="errors-summary">
          {headlineText(overview)}
        </p>
        <p className="t-body" data-testid="errors-advice">
          {adviceText(overview, viewer)}
        </p>
        <p className={`${ops.muted} t-meta`}>{copy.codesOnly}</p>
        {overview.total === 0 ? (
          <p className={`${ops.sub} t-body`} data-testid="errors-empty">
            {copy.emptyHint}
          </p>
        ) : null}
        {overview.incomplete ? (
          <Notice flush testId="errors-incomplete" title={copy.incompleteTitle}>
            <p>{copy.incompleteBody}</p>
          </Notice>
        ) : null}
      </div>
      {overview.total > 0 ? <RepeatedBlock rows={overview.repeated} today={overview.today} /> : null}
      {overview.sources.length > 0 ? <SourcesBlock overview={overview} viewer={viewer} /> : null}
      {overview.weekTotal > 0 ? <HoursBlock days={overview.hours} /> : null}
    </div>
  );
}
