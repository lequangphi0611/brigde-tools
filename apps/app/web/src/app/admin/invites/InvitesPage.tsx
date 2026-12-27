import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { CreateInviteForm } from "./CreateInviteForm.tsx";
import { InviteRow } from "./InviteRow.tsx";
import { copy, LAN_HINT } from "./invite-copy.ts";
import { useInviteNetwork, useInvites } from "./use-invites.ts";
import styles from "./InvitesPage.module.css";

/** `/admin/invites`: tạo link mời, xem danh sách theo trạng thái, dừng mời (058). */
export function InvitesPage() {
  const network = useInviteNetwork();
  return (
    <PageLayout width="form" topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="admin-invites-page">
      <div className={styles.body}>
        {network === "loopback" ? (
          <Notice testId="invite-lan-hint" variant="warning" role="note" flush>
            <p>{LAN_HINT}</p>
          </Notice>
        ) : null}
        <CreateInviteForm />
        <InviteList />
      </div>
    </PageLayout>
  );
}

function InviteList() {
  const invites = useInvites();
  return (
    <section aria-labelledby="invite-list-h" className={styles.section}>
      <h2 id="invite-list-h" className="t-title-section">{copy.listH}</h2>
      {invites.isPending ? (
        <p className="t-meta" data-testid="invite-list-loading" role="status">{copy.loadingList}</p>
      ) : invites.isError ? (
        <Notice variant="error" role="alert" testId="invite-list-error" title={copy.listErrorTitle} actions={<Button data-testid="invite-list-retry" onClick={() => void invites.refetch()}>{copy.retry}</Button>}>
          <p>{copy.listErrorBody}</p>
        </Notice>
      ) : invites.data.length === 0 ? (
        <div data-testid="invite-list-empty">
          <p className="t-body-strong">{copy.emptyTitle}</p>
          <p className={`${styles.muted} t-meta`}>{copy.emptyBody}</p>
        </div>
      ) : (
        <ul className={styles.list} data-testid="invite-list">
          {invites.data.map((invite) => (
            <InviteRow key={invite.id} invite={invite} />
          ))}
        </ul>
      )}
    </section>
  );
}
