import { Link, useMatchRoute, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import type { NavBadge, ToolDefinition, ToolNavItem } from "../../shared/router/tool-definition.ts";
import { IconPause, IconWarn } from "../../shared/ui/Icons.tsx";
import { visibleBell, visibleNavItems, visibleTools } from "../identity/tool-access.ts";
import { useSession } from "../identity/use-session.ts";
import { UserBlock } from "../identity/UserBlock.tsx";
import { Bell } from "./Bell.tsx";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  readonly tools: readonly ToolDefinition[];
}

/** Mục có huy hiệu: gọi hook của tool ở component riêng (số hook cố định theo mục). */
function BadgedNavLink({ item, useBadge }: { readonly item: ToolNavItem; readonly useBadge: () => NavBadge | null }) {
  return <NavLinkView item={item} badge={useBadge()} />;
}

function NavLink({ item }: { readonly item: ToolNavItem }) {
  return item.useBadge ? <BadgedNavLink item={item} useBadge={item.useBadge} /> : <NavLinkView item={item} badge={null} />;
}

function NavLinkView({ item, badge }: { readonly item: ToolNavItem; readonly badge: NavBadge | null }) {
  const matchRoute = useMatchRoute();
  const current = item.activeOn.some((to) => {
    try {
      return matchRoute({ to }) !== false;
    } catch {
      return false; // URL mã hoá hỏng (vd. `%E0%A4%A`): không mục nào là trang hiện tại
    }
  });
  const Icon = item.icon;
  const alertId = badge?.testId ?? `${item.testId}-alert`;
  const descId = `${alertId}-desc`;
  return (
    <>
      <Link
        to={item.to}
        className={`${styles.item} t-ui`}
        data-testid={item.testId}
        activeOptions={{ exact: true }}
        activeProps={{}}
        {...(current ? { "aria-current": "page" as const } : { "aria-current": undefined })}
        {...(badge ? { "aria-describedby": descId } : {})}
      >
        <Icon />
        {item.label}
        {badge ? (
          badge.tone === "neutral" ? (
            <span className={`${styles.badge} ${styles.badgeNeutral} t-meta`} data-testid={alertId} aria-hidden="true">
              <IconPause size={12} />
            </span>
          ) : badge.tone === "info" ? (
            <span className={`${styles.badge} ${styles.badgeInfo} t-meta`} data-testid={alertId} aria-hidden="true">
              {badge.count}
            </span>
          ) : (
            <span className={`${styles.badge} t-meta`} data-testid={alertId} aria-hidden="true">
              <IconWarn size={12} />
              {badge.count}
            </span>
          )
        ) : null}
      </Link>
      {badge ? (
        <span id={descId} className="sr-only">
          {badge.description}
        </span>
      ) : null}
    </>
  );
}

/** Sidebar: thương hiệu + nhóm "Công cụ", mỗi tool hiển thị với người dùng (030) một mục với các trang con. Không có tool nào thì dòng "Không có tool", không chuông, không ô project. */
export function Sidebar({ tools: allTools }: SidebarProps) {
  const session = useSession();
  const tools = visibleTools(allTools, session);
  const bell = visibleBell(tools, session) ?? undefined;
  const Header = tools.find((t) => t.sidebarHeader !== undefined)?.sidebarHeader;
  const navRef = useRef<HTMLElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Cửa sổ hẹp: nav là một hàng cuộn ngang (190 A1). Đổi route thì chỉ cuộn vùng nav (không cuộn trang) để thấy mục đang mở.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const reveal = (): void => {
      const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!current) return;
      const box = nav.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.left < box.left) nav.scrollLeft -= box.left - item.left + 8;
      else if (item.right > box.right) nav.scrollLeft += item.right - box.right + 8;
    };
    reveal();
    // Huy hiệu và chữ về sau làm các mục rộng ra: cuộn lại khi danh sách hoặc vùng nav đổi cỡ.
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    Array.from(nav.children).forEach((child) => observer.observe(child));
    // 191 A14: người dùng đã tự cuộn thì thôi kéo về mục đang mở, tới lần đổi route kế.
    const inputs = ["wheel", "touchstart", "pointerdown"] as const;
    const stop = (): void => observer.disconnect();
    inputs.forEach((type) => nav.addEventListener(type, stop, { passive: true }));
    return () => {
      observer.disconnect();
      inputs.forEach((type) => nav.removeEventListener(type, stop));
    };
  }, [pathname, tools.length]);
  return (
    <header className={styles.sidebar} data-testid="app-sidebar">
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden="true">B</span>
        <span className={`${styles.brandName} t-ui`}>Bridge Tools</span>
      </div>
      {bell ? (
        <div className={styles.bell}>
          <Bell bell={bell} />
        </div>
      ) : null}
      {Header ? (
        <div className={styles.header}>
          <Header />
        </div>
      ) : null}
      <nav ref={navRef} className={styles.nav} aria-label="Điều hướng">
        <p className={`${styles.group} t-label`} id="nav-tools-label">Công cụ</p>
        {tools.length === 0 ? (
          <p className={`${styles.empty} t-meta`} data-testid="sidebar-no-tools">Không có tool</p>
        ) : (
        <ul className={styles.list} aria-labelledby="nav-tools-label">
          {tools.map((tool) => {
            const ToolIcon = tool.icon;
            return (
              <li key={tool.id} data-tool={tool.id}>
                <span className={`${styles.toolName} t-ui`} id={`nav-tool-${tool.id}`}>
                  <ToolIcon />
                  {tool.name}
                </span>
                <ul className={styles.sub} aria-labelledby={`nav-tool-${tool.id}`}>
                  {visibleNavItems(tool, session).map((item) => (
                    <li key={item.testId}>
                      <NavLink item={item} />
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
        )}
      </nav>
      <UserBlock pushRight={!bell} />
    </header>
  );
}
