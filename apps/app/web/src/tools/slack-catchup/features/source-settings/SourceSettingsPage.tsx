import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { DomainBlock } from "./DomainBlock.tsx";
import { GatewayBlock } from "./GatewayBlock.tsx";
import { copy } from "./source-settings-copy.ts";
import { useSourceSettings } from "./use-source-settings.ts";
import { WorkspaceBlock } from "./WorkspaceBlock.tsx";
import styles from "./SourceSettings.module.css";

/** `/slack-catchup/admin` (173f, chỉ admin): domain Slack, workspace được phép, xác nhận địa chỉ AI. Ba khối đọc chung một query. */
export function SourceSettingsPage() {
  const settings = useSourceSettings();
  const view = settings.data;
  return (
    <PageLayout width="form" topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="catchup-settings-page">
      <div className={styles.body}>
        <p className={`${styles.intro} t-meta`}>{copy.lead}</p>
        {view !== undefined ? (
          <>
            <DomainBlock view={view} />
            <WorkspaceBlock view={view} />
            <GatewayBlock gateway={view.gateway} />
          </>
        ) : settings.isError ? (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="catchup-settings-error"
            title={copy.errorTitle}
            actions={<Button data-testid="catchup-settings-retry" onClick={() => void settings.refetch()}>{copy.retry}</Button>}
          >
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className="t-meta" role="status" aria-busy="true" data-testid="catchup-settings-loading">{copy.loading}</p>
        )}
      </div>
    </PageLayout>
  );
}
