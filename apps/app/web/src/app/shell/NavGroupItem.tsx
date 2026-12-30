/** Một nhóm của menu (192): tiêu đề gập/mở; khi thu gọn, nhóm "Thiết lập", "Vận hành", "Quản trị" và nhóm đang gập thành một hình, bấm thì mở khung cạnh menu. */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { NavBadge, ToolNavItem } from "../../shared/router/tool-definition.ts";
import { IconChevron } from "../../shared/ui/Icons.tsx";
import { menuKeyAction } from "../../shared/ui/menu-keys.ts";
import { rollUp, type NavGroup, type RollUp } from "./nav-model.ts";
import { NavLink, tipHandlers, type Tip } from "./NavLink.tsx";
import styles from "./Sidebar.module.css";

export interface GroupProps {
  readonly group: NavGroup;
  readonly label: string;
  readonly open: boolean;
  readonly rail: boolean;
  readonly badges: Readonly<Record<string, NavBadge | null>>;
  readonly isCurrent: (item: ToolNavItem) => boolean;
  readonly onToggle: () => void;
  readonly onTip: (tip: Tip | null) => void;
  readonly onOpen: (item: ToolNavItem, e: MouseEvent) => void;
}

function TotalMark({ total }: { readonly total: RollUp }) {
  return (
    <span className={`${styles.badge} ${total.warning ? "" : styles.badgeInfo} t-meta`} aria-hidden="true">
      {total.count}
    </span>
  );
}

function GroupList({ label, labelId, listId, ...props }: GroupProps & { readonly labelId: string; readonly listId: string }) {
  const { group, rail, badges, isCurrent, onTip, onOpen } = props;
  // Tool chỉ có một trang: một dòng mang tên tool.
  const single = group.kind === "tool" && group.items.length === 1;
  return (
    <ul className={styles.sub} id={listId} aria-labelledby={labelId}>
      {group.items.map((item) => (
        <li key={item.testId}>
          <NavLink item={item} label={single ? label : item.label} current={isCurrent(item)} badge={badges[item.testId] ?? null} rail={rail} onTip={onTip} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

const FLYOUT_GAP = 8;

/** Khung cạnh menu thu gọn (AC-4): focus vào mục đầu; ↑/↓ đi giữa các mục; Escape hay bấm ra ngoài thì đóng, focus về hình của nhóm. */
function FlyoutGroup(props: GroupProps & { readonly labelId: string; readonly listId: string; readonly total: RollUp | null }) {
  const { group, label, labelId, listId, total, isCurrent, onTip } = props;
  const [anchor, setAnchor] = useState<number | null>(null);
  const [top, setTop] = useState(0);
  const rootRef = useRef<HTMLLIElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const open = anchor !== null;
  const links = (): HTMLElement[] => Array.from(flyoutRef.current?.querySelectorAll<HTMLElement>("a") ?? []);

  useLayoutEffect(() => {
    if (anchor === null) return;
    const height = flyoutRef.current?.offsetHeight ?? 0;
    setTop(Math.max(FLYOUT_GAP, Math.min(anchor, window.innerHeight - height - FLYOUT_GAP)));
    links()[0]?.focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent): void => {
      if (rootRef.current?.contains(e.target as Node)) return;
      setAnchor(null);
      // Bấm vào chỗ không nhận focus thì trả focus về nút; bấm vào ô hay nút khác thì để focus ở đó.
      window.setTimeout(() => {
        if (document.activeElement === document.body) buttonRef.current?.focus({ preventScroll: true });
      });
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!open) return;
    const all = links();
    const action = menuKeyAction(e.key, all.indexOf(document.activeElement as HTMLElement), all.length);
    if (action === "close") {
      e.stopPropagation(); // panel phía sau không đóng theo
      e.preventDefault();
      setAnchor(null);
      buttonRef.current?.focus();
    } else if (typeof action === "object" && action !== null) {
      e.preventDefault();
      all[action.focus]?.focus();
    }
  };

  const Icon = group.icon;
  return (
    <li
      {...groupAttrs(group)}
      ref={rootRef}
      className={styles.group}
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (open && e.relatedTarget !== null && !e.currentTarget.contains(e.relatedTarget as Node)) setAnchor(null);
      }}
    >
      <button
        type="button"
        ref={buttonRef}
        className={`${styles.item} ${group.items.some(isCurrent) ? styles.hasCurrent : ""} t-ui`}
        data-testid={`nav-group-${group.id}`}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        {...(total ? { "aria-describedby": `${labelId}-desc` } : {})}
        {...tipHandlers(label, onTip)}
        onClick={(e) => {
          onTip(null);
          const box = e.currentTarget.getBoundingClientRect();
          setAnchor((a) => (a === null ? box.top : null));
        }}
      >
        <Icon />
        <span className={styles.label}>{label}</span>
        {total ? <TotalMark total={total} /> : null}
      </button>
      {total ? (
        <span id={`${labelId}-desc`} className="sr-only">
          {total.description}
        </span>
      ) : null}
      {open ? (
        <div
          ref={flyoutRef}
          className={styles.flyout}
          style={{ top }}
          onClick={(e) => {
            if ((e.target as Element).closest("a")) setAnchor(null);
          }}
        >
          <p id={labelId} className={`${styles.flyoutTitle} t-ui`}>
            {label}
          </p>
          <GroupList {...props} rail={false} />
        </div>
      ) : null}
    </li>
  );
}

const groupAttrs = (group: NavGroup) => (group.kind === "tool" ? { "data-tool": group.id } : { "data-nav-group": group.id });

export function NavGroupItem(props: GroupProps) {
  const { group, label, open, rail, badges, onToggle } = props;
  const listId = `nav-list-${group.id}`;
  const labelId = `nav-tool-${group.id}`;
  const single = group.kind === "tool" && group.items.length === 1;
  const total = rollUp(group.items, badges);

  if (!single && rail && (group.kind !== "tool" || !open)) return <FlyoutGroup {...props} labelId={labelId} listId={listId} total={total} />;

  const hidden: ReactNode = (
    <span id={labelId} hidden>
      {label}
    </span>
  );
  if (single || rail) {
    return (
      <li {...groupAttrs(group)} className={styles.group}>
        {hidden}
        <GroupList {...props} labelId={labelId} listId={listId} />
      </li>
    );
  }
  const summary = !open && total ? total : null;
  return (
    <li {...groupAttrs(group)} className={styles.group}>
      <button
        type="button"
        className={`${styles.head} t-meta`}
        data-testid={`nav-group-${group.id}`}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={onToggle}
        {...(summary ? { "aria-describedby": `${labelId}-desc` } : {})}
      >
        <span id={labelId} className={styles.headLabel}>
          {label}
        </span>
        {summary ? <TotalMark total={summary} /> : null}
        <span className={styles.chevron}>
          <IconChevron />
        </span>
      </button>
      {summary ? (
        <span id={`${labelId}-desc`} className="sr-only">
          {summary.description}
        </span>
      ) : null}
      {open ? <GroupList {...props} labelId={labelId} listId={listId} /> : null}
    </li>
  );
}
