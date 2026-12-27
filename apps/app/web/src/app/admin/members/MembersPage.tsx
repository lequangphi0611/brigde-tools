import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import type { BulkGrantResultDto } from "./api.ts";
import { BulkGrantDialog } from "./BulkGrantDialog.tsx";
import { bulkCandidates, bulkResultLines } from "./bulk-grant-logic.ts";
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
  // 131: hộp "Cấp thêm quyền" và câu kết quả (sống ở trang, mất khi rời trang).
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkResult, setBulkResult] = useState<readonly string[] | null>(null);
  const bulkButton = useRef<HTMLDivElement>(null);
  const closeBulk = (): void => {
    setBulkOpen(false);
    bulkButton.current?.querySelector("button")?.focus();
  };
  const bulkDone = (toolName: string, results: readonly BulkGrantResultDto[]): void => {
    setBulkResult(bulkResultLines(toolName, results));
    closeBulk();
  };
  const setMenu = (id: number, open: boolean): void => setOpenMenu((cur) => (open ? id : cur === id ? null : cur));
  const set = (id: number, password: string): void => setTemporary((cur) => ({ ...cur, [id]: password }));
  const done = (id: number): void =>
    setTemporary((cur) => {
      const { [id]: _gone, ...rest } = cur;
      return rest;
    });

  return (
    <PageLayout
      topbar={
        <>
          <TopbarTitle>{copy.title}</TopbarTitle>
          <TopbarActions>
            {bulkCandidates(members.data ?? []).length > 0 ? (
              <div ref={bulkButton}>
                <Button data-testid="member-bulk-open" aria-haspopup="dialog" onClick={() => setBulkOpen(true)}>{copy.bulkOpen}</Button>
              </div>
            ) : null}
            <Link to="/admin/invites" className={`${styles.invite} t-ui`} data-testid="member-invite-link">
              {copy.invite}
            </Link>
          </TopbarActions>
        </>
      }
      data-testid="admin-members-page"
    >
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
            {bulkResult !== null ? (
              <Notice variant="success" role="status" testId="member-bulk-result" flush actions={<Button variant="ghost" data-testid="member-bulk-result-close" onClick={() => setBulkResult(null)}>{copy.bulkResultClose}</Button>}>
                {bulkResult.map((line) => <p key={line}>{line}</p>)}
              </Notice>
            ) : null}
            {bulkOpen ? <BulkGrantDialog members={members.data ?? []} onClose={closeBulk} onDone={bulkDone} /> : null}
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
