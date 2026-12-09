import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { copy } from "./member-copy.ts";
import { MemberRow } from "./MemberRow.tsx";
import { useMembers } from "./use-members.ts";
import styles from "./MembersPage.module.css";

/** `/admin/members`: mọi tài khoản + sửa quyền, khoá/mở, đặt lại mật khẩu, sửa username (033). */
export function MembersPage() {
  const members = useMembers();
  // Mật khẩu tạm theo id member: sống ở trang (không mất khi danh sách tải lại lúc focus), mất khi rời trang.
  const [temporary, setTemporary] = useState<Readonly<Record<number, string>>>({});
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
            <ul className={styles.list} data-testid="member-list">
              {(members.data ?? []).map((m) => (
                <MemberRow key={m.id} member={m} temporaryPassword={temporary[m.id]} onTemporaryPassword={set} onTemporaryPasswordDone={done} />
              ))}
            </ul>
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
