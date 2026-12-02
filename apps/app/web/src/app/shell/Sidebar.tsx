import { Link, useMatchRoute } from "@tanstack/react-router";
import type { ToolDefinition, ToolNavItem } from "../../shared/router/tool-definition.ts";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  readonly tools: readonly ToolDefinition[];
}

function NavLink({ item }: { readonly item: ToolNavItem }) {
  const matchRoute = useMatchRoute();
  const current = item.activeOn.some((to) => {
    try {
      return matchRoute({ to }) !== false;
    } catch {
      return false; // URL mã hoá hỏng (vd. `%E0%A4%A`): không mục nào là trang hiện tại
    }
  });
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      className={`${styles.item} t-ui`}
      data-testid={item.testId}
      activeOptions={{ exact: true }}
      activeProps={{}}
      {...(current ? { "aria-current": "page" as const } : { "aria-current": undefined })}
    >
      <Icon />
      {item.label}
    </Link>
  );
}

/** Sidebar: thương hiệu + nhóm "Công cụ", mỗi tool một mục với các trang con. */
export function Sidebar({ tools }: SidebarProps) {
  return (
    <div className={styles.sidebar} data-testid="app-sidebar">
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden="true">B</span>
        <span className={`${styles.brandName} t-ui`}>Bridge Tools</span>
      </div>
      <nav className={styles.nav} aria-label="Điều hướng">
        <p className={`${styles.group} t-label`} id="nav-tools-label">Công cụ</p>
        <ul className={styles.list} aria-labelledby="nav-tools-label">
          {tools.map((tool) => {
            const ToolIcon = tool.icon;
            return (
              <li key={tool.id}>
                <span className={`${styles.toolName} t-ui`}>
                  <ToolIcon />
                  {tool.name}
                </span>
                <ul className={styles.sub}>
                  {tool.nav.map((item) => (
                    <li key={item.testId}>
                      <NavLink item={item} />
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
