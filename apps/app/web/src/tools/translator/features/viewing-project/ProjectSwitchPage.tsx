import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconBack, IconCheck, IconPlus } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { NoBoardMessage } from "../../shared/NoBoardMessage.tsx";
import { canMemberAddProject } from "../../shared/member-owners.ts";
import { useMemberOwners } from "../../shared/use-member-owners.ts";
import type { ViewingProjectDto } from "./api.ts";
import { readFrom } from "./return-target.ts";
import { cardRefText, projectDisplayName, switchErrorCopy } from "./viewing-project-labels.ts";
import { useSwitchProject, useViewingProjects } from "./use-viewing-project.ts";
import styles from "./ProjectSwitchPage.module.css";

/**
 * Màn `/projects` "Đổi project" (048). Chọn card để đổi project đang xem rồi về màn trước (trang trong app mà người dùng bấm ô
 * sidebar từ đó; vào thẳng thì về `/`). Esc / "Quay lại" về màn trước mà không đổi. Vào màn: focus card đang xem; ↑/↓ chuyển focus.
 */
export function ProjectSwitchPage() {
  const router = useRouter();
  const navigate = useNavigate();
  const from = readFrom(useRouterState({ select: (s) => s.location.state }));
  const { value, retry } = useViewingProjects();
  const isAdmin = useIsAdmin();
  const noBoard = !isAdmin && value.state === "ok" && value.data.projects.length === 0;
  // 118 (UI-1): nút "Thêm project" của member khi admin đã cho phép ≥ 1 owner; admin không chờ query (không gọi).
  const owners = useMemberOwners(!isAdmin);
  const canAdd = isAdmin || canMemberAddProject(owners.owners);

  const goBack = (): void => {
    if (router.state.location.pathname !== "/projects") return;
    if (from !== null) router.history.back();
    else void navigate({ to: "/", replace: true });
  };
  const { select, pending, pendingSeq, failure } = useSwitchProject();

  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  useEffect(() => {
    if (pending) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape" && !e.defaultPrevented) goBackRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pending]);

  const lastPicked = useRef<number | null>(null);

  const listRef = useRef<HTMLUListElement>(null);
  const focused = useRef(false);
  const ready = value.state === "ok";
  useEffect(() => {
    if (!ready || focused.current) return;
    const target = listRef.current?.querySelector<HTMLButtonElement>('button[aria-current="true"]') ?? listRef.current?.querySelector<HTMLButtonElement>("button");
    if (target) {
      target.focus();
      focused.current = true;
    }
  }, [ready, value]);

  const hasFailure = failure !== null;
  useEffect(() => {
    if (!hasFailure) return;
    const list = listRef.current;
    const picked = lastPicked.current;
    const target =
      (picked !== null ? list?.querySelector<HTMLButtonElement>(`button[data-seq="${picked}"]`) : null) ??
      list?.querySelector<HTMLButtonElement>('button[aria-current="true"]');
    target?.focus();
  }, [failure, hasFailure]);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>): void => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    if (buttons.length === 0) return;
    e.preventDefault();
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (at + 1) % buttons.length : (at <= 0 ? buttons.length : at) - 1;
    buttons[next]?.focus();
  };

  const onPick = (p: ViewingProjectDto, current: ViewingProjectDto | null): void => {
    if (pending) return;
    if (current !== null && p.seq === current.seq) goBack();
    else {
      lastPicked.current = p.seq;
      select(p.seq, goBack);
    }
  };

  const error = failure === null ? null : switchErrorCopy(failure);
  return (
    <PageLayout
      data-testid="project-switch-page"
      topbar={
        <>
          <button type="button" className={styles.back} data-testid="project-switch-back" aria-disabled={pending ? "true" : undefined} onClick={() => { if (!pending) goBack(); }}>
            <IconBack />
            Quay lại
          </button>
          <TopbarTitle>Đổi project</TopbarTitle>
          {canAdd ? (
            <TopbarActions>
              <Link to="/projects/new" search={{}} className={styles.add} data-testid="project-switch-add">
                <IconPlus />
                Thêm project
              </Link>
            </TopbarActions>
          ) : null}
        </>
      }
    >
      {noBoard ? <NoBoardMessage /> : (
      <div className={styles.switch}>
        <p className={`${styles.muted} t-body`}>Inbox và Backlog chỉ hiện issue của project đang xem. Chọn project để đổi, app đưa bạn về màn vừa mở.</p>
        {value.state === "loading" ? (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="project-switch-loading">Đang tải danh sách project…</p>
        ) : null}
        {value.state === "error" || value.state === "not_found" ? (
          <Notice variant="error" role="alert" testId="project-switch-load-error" title="Không tải được danh sách project" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
            <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
          </Notice>
        ) : null}
        {error !== null ? (
          <Notice variant="error" role="alert" testId="viewing-project-error" title={error.title}>
            {error.detail !== null ? <p className="t-meta">{error.detail}</p> : null}
          </Notice>
        ) : null}
        {pending ? <p className={`${styles.muted} t-meta`} role="status" data-testid="viewing-project-pending">Đang đổi project…</p> : null}
        {value.state === "ok" ? (
          <ul ref={listRef} className={styles.options} aria-label="Project xem được" aria-busy={pending ? "true" : undefined} onKeyDown={onKeyDown}>
            {value.data.projects.map((p) => {
              const isCurrent = value.data.project?.seq === p.seq;
              return (
                <li key={p.seq}>
                  <button
                    type="button"
                    className={styles.card}
                    data-testid="viewing-project-option"
                    data-seq={p.seq}
                    data-pending={pendingSeq === p.seq ? "true" : undefined}
                    aria-current={isCurrent ? "true" : undefined}
                    disabled={pending}
                    onClick={() => onPick(p, value.data.project)}
                  >
                    <span className={styles.cardText}>
                      <span className={styles.cardName}>{projectDisplayName(p)}</span>
                      <span className={`${styles.cardRef} t-meta`} data-testid="viewing-project-option-ref">{cardRefText(p)}</span>
                    </span>
                    <span className={styles.cardSide}>
                      {isCurrent ? (
                        <span className={`${styles.tag} t-label`} data-testid="viewing-project-current">
                          <IconCheck size={12} strokeWidth={2} />
                          Đang xem
                        </span>
                      ) : null}
                      {p.unreadCount > 0 ? (
                        <>
                          <span className={styles.unread} data-testid="viewing-project-unread" aria-hidden="true">{p.unreadCount}</span>
                          <span className="sr-only">{`, ${p.unreadCount} issue chưa đọc`}</span>
                        </>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <p className={`${styles.muted} t-meta`}>Nhấn Esc hoặc “Quay lại” để về màn trước mà không đổi project.</p>
      </div>
      )}
    </PageLayout>
  );
}
