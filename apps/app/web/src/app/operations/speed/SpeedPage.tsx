import { useRef } from "react";
import { useViewerName } from "../../../shared/api/viewer-role.ts";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { LoadState } from "../errors/LoadState.tsx";
import { toolName } from "../errors/tool-name.ts";
import ops from "../Operations.module.css";
import type { SpeedOverviewDto } from "./api.ts";
import { MachineBlock } from "./MachineBlock.tsx";
import { PlacesBlock } from "./PlacesBlock.tsx";
import { RoutesBlock } from "./RoutesBlock.tsx";
import { speedCopy as copy } from "./speed-copy.ts";
import { adviceText, capacityText, headlineText, lagText } from "./summary-logic.ts";
import { useSpeed } from "./use-speed.ts";

/** `/admin/speed` (226): chỗ nào đang nghẽn và máy nặng lên bao nhiêu. */
export function SpeedPage() {
  const speed = useSpeed();
  const title = useRef<HTMLHeadingElement>(null);
  // Nút "Thử lại" biến mất khi tải được.
  const retry = (): void => void speed.refetch().then((r) => (r.isSuccess ? title.current?.focus() : undefined));
  return (
    <PageLayout topbar={<TopbarTitle titleRef={title}>{copy.title}</TopbarTitle>} data-testid="speed-page">
      {speed.data !== undefined ? (
        <Overview overview={speed.data} updatedAt={speed.dataUpdatedAt} refreshError={speed.isError} />
      ) : (
        <LoadState testId="speed" failed={speed.isError} onRetry={retry} />
      )}
    </PageLayout>
  );
}

function Overview({ overview, updatedAt, refreshError }: { readonly overview: SpeedOverviewDto; readonly updatedAt: number; readonly refreshError: boolean }) {
  const viewer = useViewerName();
  const advice = adviceText(overview, viewer);
  const lag = lagText(overview);
  return (
    <div className={ops.page}>
      <div className={ops.head}>
        {refreshError ? (
          <StatusBadge tone="warning" role="status" data-testid="speed-refresh-error">
            {copy.refreshError}
          </StatusBadge>
        ) : null}
        <p className="t-title-page" data-testid="speed-summary">
          {headlineText(overview, toolName)}
        </p>
        {advice !== null ? (
          <p className="t-body" data-testid="speed-advice">
            {advice}
          </p>
        ) : null}
        <p className="t-body" data-testid="speed-capacity">
          {capacityText(overview)}
        </p>
        {lag !== null ? <p className={`${ops.muted} t-meta`}>{lag}</p> : null}
      </div>
      <PlacesBlock overview={overview} updatedAt={updatedAt} viewer={viewer} />
      <MachineBlock overview={overview} />
      <RoutesBlock overview={overview} />
    </div>
  );
}
