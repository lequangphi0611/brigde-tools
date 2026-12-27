import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import { copy } from "./jira-settings-copy.ts";
import { JiraLinksBlock } from "./JiraLinksBlock.tsx";
import { JiraUrlBlock } from "./JiraUrlBlock.tsx";
import { useJiraSettings } from "./use-jira-settings.ts";
import styles from "./JiraSettings.module.css";

/**
 * `/worklog-assistant/admin` (088 UI-2, chỉ admin): đặt, thay và kiểm tra địa chỉ Jira và Loại Jira (102); dưới đó khối "Liên kết Jira
 * của thành viên" (089). Khối địa chỉ chỉ vẽ khi có cả địa chỉ đang lưu và loại đang lưu. Mở trang không gọi Jira.
 */
export function JiraSettingsPage() {
  const settings = useJiraSettings();
  const flavor = useJiraFlavor();
  const view = settings.data;
  const savedFlavor = flavor.data;
  const retry = (): void => {
    if (settings.isError) void settings.refetch();
    if (flavor.isError) void flavor.refetch();
  };
  return (
    <PageLayout width="form" topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="worklog-jira-settings-page">
      <div className={styles.body}>
        <p className={`${styles.intro} t-meta`}>{copy.intro}</p>
        {view !== undefined && savedFlavor !== undefined ? (
          <JiraUrlBlock saved={view} savedFlavor={savedFlavor} />
        ) : settings.isError || flavor.isError ? (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="worklog-jira-settings-error"
            title={copy.errorTitle}
            actions={<Button data-testid="worklog-jira-settings-retry" onClick={retry}>{copy.retry}</Button>}
          >
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className="t-meta" role="status" aria-busy="true" data-testid="worklog-jira-settings-loading">{copy.loading}</p>
        )}
        <JiraLinksBlock />
      </div>
    </PageLayout>
  );
}
