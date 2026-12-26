import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { mayTakeFocus } from "../../shared/may-take-focus.ts";
import { useFocusRequest } from "../../shared/use-focus-request.ts";
import { ConnectionCard } from "./ConnectionCard.tsx";
import { SetupGuide } from "./SetupGuide.tsx";
import { copy } from "./slack-connections-copy.ts";
import { emptyViewOf, goneNameOf, guideOpenOf, type ConnectionDto, type GoneWorkspace } from "./slack-connections-logic.ts";
import { useSlackConnections } from "./use-slack-connections.ts";
import styles from "./SlackConnections.module.css";

/** `/slack-catchup/connections` (174f): người dùng dán, kiểm tra, thay, xoá token Slack của mình cho từng workspace. */
export function SlackConnectionsPage() {
  const query = useSlackConnections();
  const view = query.data;
  return (
    <PageLayout width="form" topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="catchup-connections-page">
      <div className={styles.body}>
        <p className={`${styles.intro} t-meta`}>{copy.lead}</p>
        {view !== undefined ? (
          <Connections connections={view.connections} />
        ) : query.isError ? (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="catchup-connections-error"
            title={copy.errorTitle}
            actions={<Button data-testid="catchup-connections-retry" onClick={() => void query.refetch()}>{copy.retry}</Button>}
          >
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className="t-meta" role="status" aria-busy="true" data-testid="catchup-connections-loading">{copy.loading}</p>
        )}
      </div>
    </PageLayout>
  );
}

function Connections({ connections }: { readonly connections: readonly ConnectionDto[] }) {
  const isAdmin = useIsAdmin();
  const [gone, setGone] = useState<GoneWorkspace | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const revokeRef = useRef<HTMLDetailsElement>(null);
  const requestFocus = useFocusRequest();
  // Chốt một lần: lưu token đầu tiên không tự gập hướng dẫn đang đọc.
  const createOpen = useRef<boolean | null>(null);
  createOpen.current ??= guideOpenOf(connections);

  const onGone = (connection: ConnectionDto, card: HTMLLIElement | null): void => {
    setGone(connection);
    if (mayTakeFocus<Node>(document.activeElement, document.body, card)) requestFocus(headingRef);
  };
  const showRevoke = (): void => {
    const details = revokeRef.current;
    if (details === null) return;
    details.open = true;
    const summary = details.querySelector("summary");
    summary?.scrollIntoView({ block: "nearest" });
    summary?.focus();
  };

  const goneName = goneNameOf(gone, connections);
  // Chưa kết nối gì thì đọc hướng dẫn trước; đã có kết nối thì workspace lên trước, hướng dẫn để tra lại.
  const guideFirst = createOpen.current ?? false;
  const guide = <SetupGuide key="guide" createOpen={guideFirst} revokeRef={revokeRef} />;

  return (
    <>
      <Notice role="note" flush testId="catchup-connections-http">
        <span className="t-meta">{copy.http}</span>
      </Notice>
      {guideFirst ? guide : null}
      <section className={styles.section} data-testid="catchup-connections">
        <h2 ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{copy.listTitle}</h2>
        <div role="status">
          {goneName !== null ? <p className={`${styles.warn} ${styles.wrap} t-meta`} data-testid="catchup-connections-gone">{copy.gone(goneName)}</p> : null}
        </div>
        {connections.length === 0 ? (
          <Notice
            flush
            testId="catchup-connections-empty"
            title={copy.emptyTitle}
            actions={
              emptyViewOf(isAdmin).settingsLink ? (
                <Link to="/slack-catchup/admin" className={`${styles.link} t-ui`} data-testid="catchup-connections-settings-link">{copy.openSettings}</Link>
              ) : undefined
            }
          >
            <p>{copy.emptyBody}</p>
          </Notice>
        ) : (
          <ul className={styles.list} data-testid="catchup-connection-list">
            {connections.map((c) => (
              <ConnectionCard key={c.workspaceId} connection={c} connections={connections} onGone={onGone} onShowRevoke={showRevoke} />
            ))}
          </ul>
        )}
      </section>
      {guideFirst ? null : guide}
    </>
  );
}
