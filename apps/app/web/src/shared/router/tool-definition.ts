import type { LinkProps } from "@tanstack/react-router";
import type { ComponentType } from "react";

/** Huy hiệu cảnh báo cạnh mục điều hướng: hiện `count` (số, không chỉ màu); `description` là câu cho trình đọc màn hình. */
export interface NavBadge {
  readonly count: number;
  readonly description: string;
}

/** Mục điều hướng của một tool trong sidebar. */
export interface ToolNavItem {
  readonly label: string;
  readonly icon: ComponentType;
  readonly to: NonNullable<LinkProps["to"]>;
  readonly testId: string;
  /** Mục được đánh dấu `aria-current="page"` khi URL khớp **chính xác** một trong các route này. */
  readonly activeOn: ReadonlyArray<NonNullable<LinkProps["to"]>>;
  /** Hook do tool cung cấp (ADR-0017): `null` = không huy hiệu. Sidebar gọi nó ở mục có trường này. */
  readonly useBadge?: () => NavBadge | null;
}

/**
 * Khai báo một tool trong shell "Bridge Tools" (ADR-0017). Shell dựng sidebar từ danh sách tool ở `app/tool-registry.ts`;
 * cây route của tool được nối trong `app/router.tsx`. Sau này lọc theo quyền của người xem.
 */
export interface ToolDefinition {
  readonly id: string;
  readonly name: string;
  readonly icon: ComponentType;
  readonly nav: readonly ToolNavItem[];
}
