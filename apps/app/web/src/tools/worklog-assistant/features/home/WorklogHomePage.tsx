import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { JiraConnectionBlock, useJiraConnection } from "../jira-connection/index.ts";
import { ReminderSettingsBlock } from "../reminder/index.ts";
import { RulesHomeLink } from "../rules/index.ts";
import { copy } from "./home-copy.ts";
import { homeState, readyBodyOf } from "./home-logic.ts";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import { useWorklogSetup } from "./use-worklog-setup.ts";
import styles from "./WorklogHomePage.module.css";

/**
 * `/worklog-assistant` (088 UI-1): lời dẫn + trạng thái địa chỉ Jira (chưa đặt / đã có). Admin có link tới Cài đặt Jira;
 * member không thấy link và trang không gọi API chỉ admin. Đã có địa chỉ: thêm khối "Kết nối Jira của bạn" (089) cho mọi người dùng,
 * kể cả admin; chưa đặt / đang tải / lỗi thì không có khối, không có ô token. Sau khối đó là khối "Nhắc log work" (092), cùng điều kiện.
 * Khối link "Bộ rule log work" (093) ở `unset` (sau Notice) và `ready` (sau khối Nhắc log work; đã kết nối thì trước khối kết nối, 191),
 * không ở `loading`/`error`.
 */
export function WorklogHomePage() {
  const setup = useWorklogSetup();
  const isAdmin = useIsAdmin();
  const flavor = useJiraFlavor();
  const state = homeState(setup.data, setup.isError);
  const role = isAdmin ? "admin" : "member";
  const settingsLink = isAdmin
    ? { actions: <Link to="/worklog-assistant/admin" className={`${styles.link} t-ui`} data-testid="worklog-jira-settings-link">{copy.settingsLink}</Link> }
    : {};

  return (
    <PageLayout width="form" topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="worklog-home" data-state={state}>
      <div className={styles.body}>
        <p className={`${styles.lead} t-body`}>{copy.lead}</p>
        {state === "loading" ? (
          <p className="t-meta" role="status" aria-busy="true" data-testid="worklog-home-loading">{copy.loading}</p>
        ) : state === "error" ? (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="worklog-home-error"
            title={copy.errorTitle}
            actions={<Button variant="secondary" data-testid="worklog-home-retry" onClick={() => void setup.refetch()}>{copy.retry}</Button>}
          >
            <p>{copy.errorBody}</p>
          </Notice>
        ) : state === "unset" ? (
          <>
            <Notice role="note" flush testId="worklog-jira-unset" data-role={role} title={copy.unsetTitle} {...settingsLink}>
              <p>{isAdmin ? copy.unsetAdmin : copy.unsetMember}</p>
            </Notice>
            <RulesHomeLink />
          </>
        ) : (
          <>
            <Notice flush testId="worklog-jira-ready" data-role={role} title={copy.readyTitle} {...settingsLink}>
              <p>{readyBodyOf(flavor.data)}</p>
            </Notice>
            <ReadyBlocks onUrlNotSet={() => void setup.refetch()} />
          </>
        )}
      </div>
    </PageLayout>
  );
}

/**
 * Khối kết nối, nhắc log, bộ rule. Đã kết nối thì lối vào bộ rule đứng trước khối kết nối (191 B10; khối nhắc vẫn sau khối kết nối, e2e
 * 092); thứ tự chốt một lần theo trạng thái lúc mở trang để lưu token xong không đảo khối. Chưa biết trạng thái thì chưa vẽ lối vào này.
 */
function ReadyBlocks({ onUrlNotSet }: { readonly onUrlNotSet: () => void }) {
  const conn = useJiraConnection();
  const [connectedAtOpen, setConnectedAtOpen] = useState<boolean | null>(null);
  if (connectedAtOpen === null) {
    if (conn.data?.kind === "view") setConnectedAtOpen(conn.data.view.state === "connected");
    else if (conn.data !== undefined || conn.isError) setConnectedAtOpen(false);
  }
  const rules = <RulesHomeLink key="rules" />;
  return (
    <>
      {[
        connectedAtOpen === true ? rules : null,
        <JiraConnectionBlock key="connection" onUrlNotSet={onUrlNotSet} />,
        <ReminderSettingsBlock key="reminder" />,
        connectedAtOpen === false ? rules : null,
      ]}
    </>
  );
}
