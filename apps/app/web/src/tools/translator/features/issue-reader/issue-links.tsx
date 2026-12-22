import { Link, useSearch } from "@tanstack/react-router";
import { forwardRef, type ForwardRefExoticComponent, type ReactNode, type RefAttributes } from "react";
import { issuePanelNav, type IssuePanelList } from "./issue-panel-nav.ts";
import { PanelRowLink } from "./PanelRowLink.tsx";

/** Link trong app tới một issue liên quan (link cha, dòng sub-issue của khối quan hệ, 054b). `href` do vỏ quyết định. */
export interface IssueLinkProps {
  readonly issueId: string;
  readonly id?: string | undefined;
  readonly className?: string | undefined;
  readonly title?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
  readonly "data-testid"?: string | undefined;
  readonly children?: ReactNode;
}

/** Cách vỏ (trang đầy đủ hoặc panel) dựng link tới issue khác cho ruột `IssueReader` (054b D-3). */
export type IssueLinkComponent = ForwardRefExoticComponent<IssueLinkProps & RefAttributes<HTMLAnchorElement>>;

/** Trang đầy đủ: `Link` tới `/issues/$id` (`push`), Back về issue trước (054b D-3). */
export const PageIssueLink: IssueLinkComponent = forwardRef<HTMLAnchorElement, IssueLinkProps>(function PageIssueLink({ issueId, ...rest }, ref) {
  return <Link ref={ref} to="/issues/$id" params={{ id: issueId }} {...rest} />;
});

const panelLinks = new Map<IssuePanelList, IssueLinkComponent>();

/**
 * Panel: `PanelRowLink` với `issuePanelNav(list, search hiện tại, id, { panelOpen: true, push: true })` (054b D-3): `push` một mục giữ
 * cờ + search lúc mở, độ sâu + 1; `href` là URL mặt nạ `/issues/<id>` (Ctrl/Meta/Shift + bấm, chuột giữa mở trang đầy đủ ở tab mới).
 * Không `panelCurrent` (không `aria-current`). Một component cho mỗi danh sách (định danh ổn định giữa các lần render).
 */
export function panelIssueLink(list: IssuePanelList): IssueLinkComponent {
  const known = panelLinks.get(list);
  if (known !== undefined) return known;
  const created = forwardRef<HTMLAnchorElement, IssueLinkProps>(function PanelIssueLink({ issueId, ...rest }, ref) {
    const search = useSearch({ strict: false });
    return <PanelRowLink ref={ref} {...issuePanelNav(list, search, issueId, { panelOpen: true, push: true })} {...rest} />;
  });
  panelLinks.set(list, created);
  return created;
}
