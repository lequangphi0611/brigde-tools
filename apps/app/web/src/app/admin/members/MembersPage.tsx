import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { copy } from "./member-copy.ts";
import { MemberRow } from "./MemberRow.tsx";
import { useMembers } from "./use-members.ts";
import styles from "./MembersPage.module.css";

/** `/admin/members`: mọi tài khoản dạng bảng + thao tác qua menu ⋯ và hộp thoại (033, 063). */
export function MembersPage() {
  const members = useMembers();
  // Mật khẩu tạm theo id member: sống ở trang (không mất khi danh sách tải lại lúc focus), mất khi rời trang.
  const [temporary, setTemporary] = useState<Readonly<Record<number, string>>>({});
  const [openMenu, setOpenMenu] = useState<number | null>(null);
  const setMenu = (id: number, open: boolean): void => setOpenMenu((cur) => (open ? id : cur === id ? null : cur));
  const set = (id: number, password: string): void => setTemporary((cur) => ({ ...cur, [id]: password }));
  const done = (id: number): void =>
    setTemporary((cur) => {
      const { [id]: _gone, ...rest } = cur;
      return rest;
    });

  return (
    <PageLayout topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="admin-members-page">
      <div className={styles.body}>
        <p className={`${styles.muted} t-meta`}>{copy.intro}</p>
        {members.isPending ? (
          <p className="t-meta" role="status" data-testid="member-list-loading">{copy.loading}</p>
        ) : members.isError && members.data === undefined ? (
          <Notice variant="error" role="alert" testId="member-list-error" title={copy.errorTitle} actions={<Button data-testid="member-list-retry" onClick={() => void members.refetch()}>{copy.retry}</Button>}>
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <>
            <table className={styles.table} data-testid="member-list">
              <caption className="sr-only">{copy.tableCaption}</caption>
              <colgroup>
                <col className={styles.cName} />
                <col className={styles.cStatus} />
                <col />
                <col className={styles.cSource} />
                <col className={styles.cLogin} />
                <col className={styles.cActions} />
              </colgroup>
              <thead className={styles.head}>
                <tr>
                  <th scope="col" className="t-label">{copy.columns.username}</th>
                  <th scope="col" className="t-label">{copy.columns.status}</th>
                  <th scope="col" className="t-label">{copy.columns.access}</th>
                  <th scope="col" className="t-label">{copy.columns.source}</th>
                  <th scope="col" className="t-label">{copy.columns.lastLogin}</th>
                  <th scope="col"><span className="sr-only">{copy.columns.actions}</span></th>
                </tr>
              </thead>
              <tbody>
                {(members.data ?? []).map((m) => (
                  <MemberRow key={m.id} member={m} temporaryPassword={temporary[m.id]} onTemporaryPassword={set} onTemporaryPasswordDone={done} menuOpen={openMenu === m.id} onMenuOpenChange={setMenu} />
                ))}
              </tbody>
            </table>
            {(members.data ?? []).every((m) => m.role === "admin") ? (
              <Notice testId="member-list-only-self" role="note" title={copy.onlySelfTitle} flush actions={<Link to="/admin/invites" className="t-ui" data-testid="member-list-only-self-link">{copy.onlySelfLink}</Link>}>
                <p>{copy.onlySelfBody}</p>
              </Notice>
            ) : null}
          </>
        )}
      </div>
    </PageLayout>
  );
}
