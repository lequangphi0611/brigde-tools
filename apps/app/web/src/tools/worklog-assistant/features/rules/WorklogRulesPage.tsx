import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { copy } from "./rules-copy.ts";
import { pageStateOf } from "./rules-logic.ts";
import { RulesEditor } from "./RulesEditor.tsx";
import { useWorklogRules } from "./use-worklog-rules.ts";
import styles from "./RulesEditor.module.css";

/**
 * `/worklog-assistant/rules` (093): bộ rule log work của chính người dùng. Chưa có dữ liệu → `loading` / `load_error` (Notice + Thử lại);
 * có dữ liệu → `RulesEditor` (form khởi tạo một lần từ dữ liệu đầu). Tải lại nền lỗi khi đã có dữ liệu: không đổi gì. Không gọi Jira.
 */
export function WorklogRulesPage() {
  const query = useWorklogRules();
  const state = pageStateOf(query.data !== undefined, query.isError);

  if (query.data !== undefined) {
    return (
      <RulesEditor
        initial={query.data}
        latest={query.data}
        reload={async () => {
          const r = await query.refetch();
          return r.status === "success" ? { ruleSet: r.data } : null;
        }}
      />
    );
  }

  return (
    <PageLayout topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="worklog-rules" data-state={state} data-dirty="false">
      <div className={styles.body}>
        {state === "loading" ? (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-rules-loading">{copy.loading}</p>
        ) : (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="worklog-rules-load-error"
            title={copy.loadErrorTitle}
            actions={<Button variant="secondary" data-testid="worklog-rules-retry" onClick={() => void query.refetch()}>{copy.retry}</Button>}
          >
            <p>{copy.loadErrorBody}</p>
          </Notice>
        )}
      </div>
    </PageLayout>
  );
}
