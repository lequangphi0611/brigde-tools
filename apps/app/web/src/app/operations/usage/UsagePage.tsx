import { useNavigate } from "@tanstack/react-router";
import { useViewerName } from "../../../shared/api/viewer-role.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { messagePrefillState } from "../messages/prefill.ts";
import type { UsageOverviewDto } from "./api.ts";
import { PeopleGroups } from "./PeopleGroups.tsx";
import { ThresholdsBlock } from "./ThresholdsBlock.tsx";
import { ToolTotalsTable } from "./ToolTotalsTable.tsx";
import { usageCopy as copy } from "./usage-copy.ts";
import { notEnoughText, summaryText } from "./usage-logic.ts";
import { useUsage } from "./use-usage.ts";
import styles from "./UsagePage.module.css";

/** `/admin/usage` (224): ai chưa bắt đầu, ai lâu không dùng, ai đang dùng. */
export function UsagePage() {
  const usage = useUsage();
  return (
    <PageLayout topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="usage-page">
      {usage.data !== undefined ? (
        <Overview overview={usage.data} updatedAt={usage.dataUpdatedAt} refreshError={usage.isError} />
      ) : usage.isError ? (
        <Notice variant="error" role="alert" flush testId="usage-error" title={copy.errorTitle} actions={<Button data-testid="usage-retry" onClick={() => void usage.refetch()}>{copy.retry}</Button>}>
          <p>{copy.errorBody}</p>
        </Notice>
      ) : (
        <p className="t-meta" role="status" aria-busy="true" data-testid="usage-loading">
          {copy.loading}
        </p>
      )}
    </PageLayout>
  );
}

function Overview({ overview, updatedAt, refreshError }: { readonly overview: UsageOverviewDto; readonly updatedAt: number; readonly refreshError: boolean }) {
  const viewer = useViewerName();
  const navigate = useNavigate();
  const notEnough = notEnoughText(overview);
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        {refreshError ? (
          <StatusBadge tone="warning" role="status" data-testid="usage-refresh-error">
            {copy.refreshError}
          </StatusBadge>
        ) : null}
        <p className="t-title-page" data-testid="usage-summary">
          {summaryText(overview)}
        </p>
        <p className={`${styles.muted} t-body`}>{copy.definition}</p>
        <ThresholdsBlock thresholds={overview.thresholds} updatedAt={updatedAt} />
      </div>
      {notEnough !== null ? (
        <Notice flush testId="usage-not-enough" title={copy.notEnoughTitle}>
          <p>{notEnough}</p>
        </Notice>
      ) : null}
      <ToolTotalsTable overview={overview} />
      <PeopleGroups
        overview={overview}
        viewer={viewer}
        onAsk={(people, body) => void navigate({ to: "/admin/messages", state: messagePrefillState({ people, body, level: "info" }) as never })}
      />
    </div>
  );
}
