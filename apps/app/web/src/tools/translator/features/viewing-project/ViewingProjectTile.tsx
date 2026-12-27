import { useLinkProps, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { setVisitScope } from "../../../../shared/router/nav-memory.ts";
import { IconSwap } from "../../../../shared/ui/Icons.tsx";
import { fromState } from "./return-target.ts";
import { projectDisplayName, tileAccessibleName, tileRefText, tileTarget } from "./viewing-project-labels.ts";
import { useViewingProjects } from "./use-viewing-project.ts";
import styles from "./ViewingProjectTile.module.css";

/**
 * Ô "Project đang xem" ở đầu menu (048), do tool translator cung cấp qua `ToolDefinition.sidebarHeader`. Cả ô là link:
 * ≥ 2 project → `/projects` (đổi), đúng 1 → `/projects/new` (thêm). Không render khi chưa có dữ liệu hoặc chưa có project.
 * Bấm vào `/projects` ghi màn hiện tại vào state để màn đó biết đường về.
 */
export function ViewingProjectTile() {
  const { value } = useViewingProjects();
  const isAdmin = useIsAdmin();
  const location = useRouterState({ select: (s) => s.location });
  const onProjects = location.pathname === "/projects";
  const to = tileTarget(value.state === "ok" ? value.data.projects.length : 0, isAdmin);
  // `aria-current` do TanStack tự gắn theo tiền tố; lấy props rồi tự quyết: chỉ trang `/projects` đúng là "page", `/projects/new` thì không.
  const linkProps = useLinkProps({
    to,
    ...(to === "/projects" ? { state: fromState(onProjects, location.href, location.state) } : { search: {} }),
    activeOptions: { exact: true, includeSearch: false },
  });
  // Đổi project đang xem thì menu quên địa chỉ đã nhớ của tool: bộ lọc, issue đang mở thuộc project cũ (192 AC-6).
  const scope = value.state === "ok" ? value.data.project?.seq : undefined;
  useEffect(() => {
    if (scope !== undefined) setVisitScope("translator", String(scope));
  }, [scope]);
  if (value.state !== "ok" || value.data.project === null) return null;
  const { project, projects } = value.data;
  const ref = tileRefText(project);
  return (
    <a
      {...linkProps}
      className={styles.tile}
      data-testid="sidebar-project"
      data-seq={project.seq}
      aria-label={tileAccessibleName(project, projects.length, isAdmin)}
      aria-current={onProjects ? "page" : undefined}
      data-status={undefined}
    >
      {/* Chữ đầu vẽ bằng CSS: nằm trong DOM thì bị tính là chữ thấy được mà tên truy cập không có. */}
      <span className={styles.initial} aria-hidden="true" data-initial={projectDisplayName(project).slice(0, 1).toUpperCase()} />
      <span className={styles.text}>
        <span className={`${styles.label} t-label`}>Project đang xem</span>
        <span className={`${styles.name} t-ui`} data-testid="sidebar-project-name">{projectDisplayName(project)}</span>
        {/* Khoảng trắng tách tên và ref trong chữ thấy được, để khớp tên truy cập. */}
        {" "}
        {ref !== null ? <span className={`${styles.ref} t-meta`} data-testid="sidebar-project-ref">{ref}</span> : null}
      </span>
      <span className={styles.icon}>
        <IconSwap />
      </span>
    </a>
  );
}
