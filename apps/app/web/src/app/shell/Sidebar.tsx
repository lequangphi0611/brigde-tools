import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import type { NavBadge, ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconActivity, IconMenu, IconShield, IconSidebar, IconWrench, IconX } from "../../shared/ui/Icons.tsx";
import { visibleBell, visibleNavItems, visibleTools } from "../identity/tool-access.ts";
import { useSession } from "../identity/use-session.ts";
import { UserBlock } from "../identity/UserBlock.tsx";
import { unreadDescription, useUnreadMessages } from "../messages/index.ts";
import { Bell } from "./Bell.tsx";
import { navCopy } from "./nav-copy.ts";
import { groupOpen, navGroups, railState, rollUp, toggleGroup, type NavGroup } from "./nav-model.ts";
import { NavGroupItem } from "./NavGroupItem.tsx";
import { BadgeProbe, tipHandlers, type Tip } from "./NavLink.tsx";
import { isMac, NARROW_QUERY, toolOfItems, useCurrentItem, useNarrow, useNavPrefs, useRailAttribute, useSidePanel, useToggleShortcut, useVisitMemory } from "./use-nav.ts";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  readonly tools: readonly ToolDefinition[];
}

const groupLabel = (group: NavGroup): string => (group.kind === "tool" ? (group.toolName ?? "") : navCopy[group.kind]);

/** Mục đang mở luôn thấy được trong menu cao hơn cửa sổ (chỉ cuộn hộp menu, không cuộn trang). Chạy lại khi trang, nhóm hay cỡ menu đổi. */
function useRevealCurrent(changes: readonly unknown[]) {
  const navRef = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(0);
  const narrow = changes[0];
  useEffect(() => {
    if (!navRef.current) return;
    const observer = new ResizeObserver(([entry]) => setHeight(Math.round(entry?.contentRect.height ?? 0)));
    observer.observe(navRef.current);
    return () => observer.disconnect();
  }, [narrow]);
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current) return;
    const box = nav.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.bottom > box.bottom - 8) nav.scrollTop += item.bottom - box.bottom + 40;
    else if (item.top < box.top + 8) nav.scrollTop -= box.top - item.top + 40;
  }, [height, ...changes]); // eslint-disable-line react-hooks/exhaustive-deps
  return navRef;
}

/**
 * Vừa bấm mở một nhóm: cuộn hộp menu để thấy nhiều mục của nhóm nhất mà tiêu đề nhóm vẫn thấy (192). Chỉ chạy theo lần bấm, không lúc tải trang.
 */
function useRevealOpened(navRef: RefObject<HTMLElement | null>) {
  const [opened, setOpened] = useState<string | null>(null);
  useEffect(() => {
    if (opened === null) return;
    setOpened(null);
    const nav = navRef.current;
    const group = nav?.querySelector(`[data-testid="nav-group-${opened}"]`)?.closest("li");
    if (!nav || !group) return;
    const box = nav.getBoundingClientRect();
    const rect = group.getBoundingClientRect();
    const by = Math.min(rect.bottom + 8 - box.bottom, rect.top - box.top);
    if (by > 0) nav.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [opened, navRef]);
  return setOpened;
}

/**
 * Menu của "Bridge Tools" (192). Nhóm theo tool chỉ còn trang dùng hằng ngày; kết nối và bộ rule gom ở "Thiết lập"; trang chỉ admin gom ở
 * "Vận hành" và "Quản trị" (chỉ Quản trị gập sẵn). Ba dạng: đủ chữ, cột hình (nút đầu menu hoặc Ctrl+B, nhớ ở trình duyệt), và ngăn kéo khi cửa sổ < 900px.
 */
export function Sidebar({ tools: allTools }: SidebarProps) {
  const session = useSession();
  const unreadMessages = useUnreadMessages()?.count ?? 0;
  const tools = visibleTools(allTools, session);
  const bell = visibleBell(tools, session) ?? undefined;
  const Header = tools.find((t) => t.sidebarHeader !== undefined)?.sidebarHeader;
  const groups = navGroups(tools, (t) => visibleNavItems(t, session), { setup: IconWrench, ops: IconActivity, admin: IconShield });
  const items = groups.flatMap((g) => g.items);
  const [prefs, update] = useNavPrefs();
  const narrow = useNarrow();
  const beside = useSidePanel();
  const [forced, setForced] = useState<boolean | null>(null);
  useEffect(() => {
    if (!beside) setForced(null);
  }, [beside]);
  const rail = railState({ narrow, beside, prefRail: prefs.rail, forced });
  const { pathname, isCurrent } = useCurrentItem();
  const current = items.find(isCurrent);
  const currentGroup = groups.find((g) => g.items.some(isCurrent))?.id;
  const onOpen = useVisitMemory(
    session?.state === "authenticated" ? session.user.username : null,
    current ? { tool: toolOfItems(tools)(current), itemId: current.testId } : null,
  );
  // AC-3: người dùng gập đúng nhóm đang chứa trang thì thôi mở hộ, tới khi sang trang khác.
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => setDismissed(null), [pathname]);
  const [badges, setBadges] = useState<Readonly<Record<string, NavBadge | null>>>({});
  const onBadge = useCallback((id: string, badge: NavBadge | null) => setBadges((b) => ({ ...b, [id]: badge })), []);
  const [tip, setTip] = useState<Tip | null>(null);
  const [drawer, setDrawer] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);

  const toggle = useCallback(() => {
    setTip(null);
    if (window.matchMedia(NARROW_QUERY).matches) setDrawer((d) => !d);
    else if (beside) setForced(!rail);
    else update((p) => ({ ...p, rail: !p.rail }));
  }, [update, beside, rail]);
  useRailAttribute(rail, beside && !rail && !narrow);
  useToggleShortcut(toggle);
  useEffect(() => {
    setDrawer(false);
    setTip(null);
  }, [pathname, narrow]);
  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    if (drawer && !dialog.open) dialog.showModal();
    if (!drawer && dialog.open) dialog.close();
  }, [drawer]);
  const navRef = useRevealCurrent([narrow, pathname, prefs, rail, drawer]);
  const revealOpened = useRevealOpened(navRef);

  const navList = (
    <nav ref={navRef} className={styles.nav} aria-label={navCopy.navLabel}>
      {groups.length === 0 ? (
        <p className={`${styles.empty} t-meta`} data-testid="sidebar-no-tools">
          {navCopy.noTools}
        </p>
      ) : (
        <ul className={styles.list}>
          {groups.map((group) => {
            const open = groupOpen(prefs, group.id, group.id === currentGroup && dismissed !== group.id);
            return (
              <NavGroupItem
                key={group.id}
                group={group}
                label={groupLabel(group)}
                open={open}
                rail={rail}
                badges={badges}
                isCurrent={isCurrent}
                onTip={setTip}
                onOpen={onOpen}
                onToggle={() => {
                  setDismissed(open ? group.id : null);
                  update((p) => toggleGroup(p, group.id, open));
                  if (!open) revealOpened(group.id);
                }}
              />
            );
          })}
        </ul>
      )}
    </nav>
  );
  // Việc gấp (234): số ở mục menu có thể nằm dưới mép cửa sổ thấp, nên có thêm một hàng ngoài vùng cuộn.
  const urgent = items.find((i) => badges[i.testId]?.urgent !== undefined);
  const urgentText = urgent === undefined ? "" : badges[urgent.testId]!.urgent!;
  const severe =
    urgent === undefined ? null : (
      <div className={styles.severeBox}>
        <Link
          to={urgent.to}
          className="t-ui"
          data-testid="nav-severe"
          activeOptions={{ exact: true }}
          activeProps={{}}
          {...(isCurrent(urgent) ? { "aria-current": "page" as const } : { "aria-current": undefined })}
          {...(rail ? tipHandlers(urgentText, setTip) : {})}
          onClick={(e) => {
            setTip(null);
            onOpen(urgent, e);
          }}
        >
          <urgent.icon />
          <span>{urgentText}</span>
        </Link>
      </div>
    );
  // Hàng đó mất hay đổi chữ khi đang rê lên thì không có sự kiện rời chuột: tự bỏ chú thích.
  useEffect(() => setTip(null), [urgentText]);
  const probes = items.map((i) => (i.useBadge ? <BadgeProbe key={i.testId} id={i.testId} useBadge={i.useBadge} onBadge={onBadge} /> : null));
  const bellSlot = bell ? <Bell bell={bell} /> : null;
  const header = Header ? (
    <div className={styles.header}>
      <Header />
    </div>
  ) : null;

  if (narrow) {
    const total = rollUp(items, badges);
    const alert = total?.warning ? total : null;
    const openDescription = [alert?.description, unreadMessages > 0 ? unreadDescription(unreadMessages) : null].filter(Boolean).join(". ");
    return (
      <header className={styles.bar} data-testid="app-sidebar">
        {probes}
        <button
          type="button"
          className={styles.iconBtn}
          data-testid="nav-open"
          aria-label={navCopy.open}
          aria-expanded={drawer}
          aria-haspopup="dialog"
          onClick={() => setDrawer(true)}
          {...(openDescription ? { "aria-describedby": "nav-open-desc" } : {})}
        >
          <IconMenu size={18} />
          {alert ? <span className={styles.dotAlert} aria-hidden="true" /> : null}
          {unreadMessages > 0 ? <span className={styles.dotMessage} aria-hidden="true" /> : null}
        </button>
        {openDescription ? (
          <span id="nav-open-desc" className="sr-only">
            {openDescription}
          </span>
        ) : null}
        <span className={`${styles.brandName} t-ui`}>{navCopy.brand}</span>
        {bellSlot}
        <dialog
          ref={drawerRef}
          className={styles.drawer}
          aria-label={navCopy.drawerLabel}
          data-testid="nav-drawer"
          onClose={() => setDrawer(false)}
          // Escape đóng ngăn kéo, không đóng luôn panel phía sau.
          onKeyDown={(e) => {
            if (e.key === "Escape") e.stopPropagation();
          }}
          // Bấm nền (chính `dialog`) hoặc chọn một mục thì đóng.
          onClick={(e) => {
            if (e.target === e.currentTarget || (e.target as Element).closest("a")) setDrawer(false);
          }}
        >
          <div className={styles.drawerBody}>
            <div className={styles.top}>
              <span className={`${styles.brandName} t-ui`}>{navCopy.brand}</span>
              <button type="button" className={styles.iconBtn} aria-label={navCopy.close} onClick={() => setDrawer(false)}>
                <IconX size={16} />
              </button>
            </div>
            {severe}
            {header}
            {navList}
            <UserBlock />
          </div>
        </dialog>
      </header>
    );
  }
  const toggleLabel = rail ? navCopy.expand : navCopy.collapse;
  return (
    <header className={styles.sidebar} data-testid="app-sidebar" data-rail={rail}>
      {probes}
      <div className={styles.top}>
        <button
          type="button"
          className={styles.iconBtn}
          data-testid="nav-toggle"
          aria-label={toggleLabel}
          aria-keyshortcuts={navCopy.ariaShortcut(isMac())}
          aria-expanded={!rail}
          {...tipHandlers(`${toggleLabel} (${navCopy.shortcut(isMac())})`, setTip)}
          onClick={toggle}
        >
          <IconSidebar size={18} />
        </button>
        <span className={`${styles.brandName} t-ui`}>{navCopy.brand}</span>
        {bellSlot}
      </div>
      {severe}
      {header}
      {navList}
      <UserBlock />
      {tip ? (
        // Menu mở chỉ có chú thích của nút thu gọn: đặt sau tên app.
        <span className={`${styles.tip} t-meta`} style={{ top: tip.top, ...(rail ? {} : { "--tip-left": "52px" }) } as CSSProperties} aria-hidden="true">
          {tip.text}
        </span>
      ) : null}
    </header>
  );
}
