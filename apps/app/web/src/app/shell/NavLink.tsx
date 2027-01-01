/** Một mục của menu (192): link, huy hiệu, chú thích tên khi menu thu gọn. */
import { Link } from "@tanstack/react-router";
import { useEffect, type MouseEvent } from "react";
import type { NavBadge, ToolNavItem } from "../../shared/router/tool-definition.ts";
import { IconPause } from "../../shared/ui/Icons.tsx";
import styles from "./Sidebar.module.css";

/** Tên mục khi menu thu gọn: một chú thích dùng chung, `position: fixed` để hộp cuộn của menu không cắt. */
export interface Tip {
  readonly text: string;
  readonly top: number;
}

export const tipHandlers = (text: string, onTip: (tip: Tip | null) => void) => {
  const show = (e: { readonly currentTarget: Element }): void => {
    const box = e.currentTarget.getBoundingClientRect();
    onTip({ text, top: box.top + box.height / 2 });
  };
  const hide = (): void => onTip(null);
  return { onPointerEnter: show, onFocus: show, onPointerLeave: hide, onBlur: hide };
};

/** Gọi hook huy hiệu của một mục (số hook cố định theo mục) và báo lên menu, để nhóm đang gập vẫn biết số. */
export function BadgeProbe({ id, useBadge, onBadge }: { readonly id: string; readonly useBadge: () => NavBadge | null; readonly onBadge: (id: string, badge: NavBadge | null) => void }) {
  const badge = useBadge();
  const key = JSON.stringify(badge);
  useEffect(() => {
    onBadge(id, badge);
    return () => onBadge(id, null);
    // `key` thay cho `badge`: hook của tool trả object mới mỗi lần render.
  }, [id, key, onBadge]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const toneClass = (badge: NavBadge): string => (badge.tone === "neutral" ? (styles.badgeNeutral ?? "") : badge.tone === "info" ? (styles.badgeInfo ?? "") : "");

interface NavLinkProps {
  readonly item: ToolNavItem;
  readonly label: string;
  readonly current: boolean;
  readonly badge: NavBadge | null;
  readonly rail: boolean;
  readonly onTip: (tip: Tip | null) => void;
  readonly onOpen: (item: ToolNavItem, e: MouseEvent) => void;
}

export function NavLink({ item, label, current, badge, rail, onTip, onOpen }: NavLinkProps) {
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
        {...(rail ? tipHandlers(label, onTip) : {})}
        onClick={(e) => {
          onTip(null);
          onOpen(item, e);
        }}
      >
        <Icon />
        <span className={styles.label}>{label}</span>
        {badge ? (
          <span className={`${styles.badge} ${toneClass(badge)} t-meta`} data-testid={alertId} data-tone={badge.tone ?? "warning"} aria-hidden="true">
            {badge.tone === "neutral" ? <IconPause size={12} /> : badge.count}
          </span>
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
