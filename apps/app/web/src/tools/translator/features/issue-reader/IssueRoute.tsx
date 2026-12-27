import { getRouteApi, useRouterState } from "@tanstack/react-router";
import { PageLayout, TopbarActions } from "../../../../shared/ui/PageLayout.tsx";
import { IssueReader } from "./IssueReader.tsx";
import { PageIssueLink } from "./issue-links.tsx";
import { IssueTrail } from "./IssueTrail.tsx";
import { readKeptUnread } from "./reading-handoff.ts";

const route = getRouteApi("/issues/$id");

/** Vỏ trang đầy đủ của route `/issues/$id`: `key` theo id để đổi issue thì state (chế độ mở/đóng từng khối) làm lại từ đầu. */
export function IssueRoute() {
  const { id } = route.useParams();
  const keptUnread = useRouterState({ select: (s) => readKeptUnread(s.location.state) });
  return (
    <IssueReader
      key={id}
      issueId={id}
      issueLink={PageIssueLink}
      initialKeptUnread={keptUnread}
      frame={({ label, controls, mode, children }) => (
        <PageLayout
          topbar={
            <>
              <IssueTrail label={label} />
              {controls !== null ? <TopbarActions>{controls}</TopbarActions> : null}
            </>
          }
          data-testid="issue-page"
          data-view-mode={mode}
        >
          {children}
        </PageLayout>
      )}
    />
  );
}
