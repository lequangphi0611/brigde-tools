import { Link } from "@tanstack/react-router";
import { Fragment, useState, type ReactNode } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { AutoLogSettingsBlock } from "../auto-log/index.ts";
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
 * kể cả admin; chưa đặt / đang tải / lỗi thì không có khối, không có ô token. Sau khối đó là khối "Nhắc log work" (092) rồi "Tự log lên Jira" (205), cùng điều kiện.
 * Khối link "Bộ rule log work" (093) ở `unset` (sau Notice) và `ready` khi chưa kết nối (sau khối Nhắc log work), không ở `loading`/`error`.
 * 192: đã kết nối thì bỏ lời dẫn, Notice đã có địa chỉ và khối link (đã ở menu).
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

  const lead = <p className={`${styles.lead} t-body`}>{copy.lead}</p>;

  return (
    <PageLayout width="form" topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="worklog-home" data-state={state}>
      <div className={styles.body}>
        {state === "ready" ? null : lead}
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
          <ReadyBlocks
            onUrlNotSet={() => void setup.refetch()}
            intro={[
              <Fragment key="lead">{lead}</Fragment>,
              <Notice key="ready" flush testId="worklog-jira-ready" data-role={role} title={copy.readyTitle} {...settingsLink}>
                <p>{readyBodyOf(flavor.data)}</p>
              </Notice>,
            ]}
          />
        )}
      </div>
    </PageLayout>
  );
}

/**
 * Khối kết nối, nhắc log, và (chưa kết nối) lời dẫn, trạng thái địa chỉ Jira, lối vào Bộ rule. Đã kết nối thì trang mở đầu bằng khối kết
 * nối: phần còn lại đã có ở menu (192). Hình dạng chốt một lần theo trạng thái lúc mở trang để lưu token xong không đảo khối; chưa biết
 * trạng thái thì chưa vẽ phần nào ngoài hai khối.
 */
function ReadyBlocks({ onUrlNotSet, intro }: { readonly onUrlNotSet: () => void; readonly intro: ReactNode }) {
  const conn = useJiraConnection();
  const [connectedAtOpen, setConnectedAtOpen] = useState<boolean | null>(null);
  if (connectedAtOpen === null) {
    if (conn.data?.kind === "view") setConnectedAtOpen(conn.data.view.state === "connected");
    else if (conn.data !== undefined || conn.isError) setConnectedAtOpen(false);
  }
  return (
    <>
      {[
        connectedAtOpen === false ? intro : null,
        <JiraConnectionBlock key="connection" onUrlNotSet={onUrlNotSet} />,
        <ReminderSettingsBlock key="reminder" />,
        <AutoLogSettingsBlock key="auto-log" />,
        connectedAtOpen === false ? <RulesHomeLink key="rules" /> : null,
      ]}
    </>
  );
}
