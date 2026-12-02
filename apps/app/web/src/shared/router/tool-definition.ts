import type { LinkProps } from "@tanstack/react-router";
import type { ComponentType } from "react";

/** Mục điều hướng của một tool trong sidebar. */
export interface ToolNavItem {
  readonly label: string;
  readonly icon: ComponentType;
  readonly to: NonNullable<LinkProps["to"]>;
  readonly testId: string;
  /** Mục được đánh dấu `aria-current="page"` khi URL khớp **chính xác** một trong các route này. */
  readonly activeOn: ReadonlyArray<NonNullable<LinkProps["to"]>>;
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
