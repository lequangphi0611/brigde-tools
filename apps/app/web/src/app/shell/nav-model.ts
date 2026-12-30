/** Logic thuần của menu (192): chia nhóm, lựa chọn gập/mở, số gộp, cột hình, phím tắt. */
import type { ComponentType } from "react";
import type { NavBadge, ToolDefinition, ToolNavItem } from "../../shared/router/tool-definition.ts";

/** Nhóm của tool (việc hằng ngày), rồi "Thiết lập", "Vận hành" và "Quản trị" gom từ mọi tool. */
export interface NavGroup {
  readonly id: string;
  readonly kind: "tool" | "setup" | "ops" | "admin";
  /** Tên nhóm tool; `setup`, `ops` và `admin` lấy chữ ở `nav-copy.ts`. */
  readonly toolName?: string;
  readonly icon: ComponentType;
  readonly items: readonly ToolNavItem[];
}

/** Chia mục theo `section`. Nhóm không còn mục nào người xem thấy thì bỏ. */
export function navGroups(
  tools: readonly ToolDefinition[],
  itemsOf: (tool: ToolDefinition) => readonly ToolNavItem[],
  icons: { readonly setup: ComponentType; readonly ops: ComponentType; readonly admin: ComponentType },
): readonly NavGroup[] {
  const visible = tools.map((tool) => ({ tool, items: itemsOf(tool) }));
  const gather = (section: "setup" | "ops" | "admin") => visible.flatMap((t) => t.items.filter((i) => i.section === section));
  const groups: NavGroup[] = [
    ...visible.map(({ tool, items }): NavGroup => ({ id: tool.id, kind: "tool", toolName: tool.name, icon: tool.icon, items: items.filter((i) => i.section === undefined) })),
    { id: "setup", kind: "setup", icon: icons.setup, items: gather("setup") },
    { id: "ops", kind: "ops", icon: icons.ops, items: gather("ops") },
    { id: "admin", kind: "admin", icon: icons.admin, items: gather("admin") },
  ];
  return groups.filter((g) => g.items.length > 0);
}

export const NAV_STORAGE_KEY = "bridge-tools.nav";

export interface NavPrefs {
  readonly rail: boolean;
  /** Nhóm người dùng đã tự gập / mở; vắng thì theo mặc định (`admin` gập, còn lại mở). */
  readonly open: Readonly<Record<string, boolean>>;
}

export const DEFAULT_PREFS: NavPrefs = { rail: false, open: {} };

/** `localStorage` hỏng hay sai dạng thì về mặc định. */
export function parsePrefs(raw: string | null): NavPrefs {
  try {
    const value = JSON.parse(raw ?? "null") as { rail?: unknown; open?: unknown } | null;
    const open = typeof value?.open === "object" && value.open !== null ? value.open : {};
    return { rail: value?.rail === true, open: Object.fromEntries(Object.entries(open).filter((e): e is [string, boolean] => typeof e[1] === "boolean")) };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** `revealed`: trang đang mở nằm trong nhóm này và người dùng chưa gập nó ở lượt xem này (AC-3: hiện mở, không ghi vào lựa chọn). */
export const groupOpen = (prefs: NavPrefs, id: string, revealed = false): boolean => revealed || (prefs.open[id] ?? id !== "admin");

export const toggleGroup = (prefs: NavPrefs, id: string, openNow: boolean): NavPrefs => ({ ...prefs, open: { ...prefs.open, [id]: !openNow } });

export interface RollUp {
  readonly count: number;
  readonly warning: boolean;
  readonly description: string;
}

/** Số gộp trên nhóm đang gập: chỉ huy hiệu có số; có cảnh báo thì chỉ cộng cảnh báo. */
export function rollUp(items: readonly ToolNavItem[], badges: Readonly<Record<string, NavBadge | null>>): RollUp | null {
  const found = items.map((i) => badges[i.testId] ?? null).filter((b): b is NavBadge => b !== null);
  const counted = found.filter((b) => b.count !== undefined);
  if (counted.length === 0) return null;
  const warnings = counted.filter((b) => b.tone === undefined || b.tone === "warning");
  const shown = warnings.length > 0 ? warnings : counted;
  return { count: shown.reduce((sum, b) => sum + (b.count ?? 0), 0), warning: warnings.length > 0, description: counted.map((b) => b.description).join(". ") };
}

/**
 * Menu đang là cột hình? Panel nằm cạnh danh sách ở cửa sổ vừa thì tạm thu (AC-7); trong lúc đó người dùng bấm mở thì theo người dùng (`forced`).
 */
export function railState({ narrow, beside, prefRail, forced }: { readonly narrow: boolean; readonly beside: boolean; readonly prefRail: boolean; readonly forced: boolean | null }): boolean {
  if (narrow) return false;
  return beside ? (forced ?? true) : prefRail;
}

/** Ctrl+B (macOS: Cmd+B). Không dùng phím đơn như `[`: bộ gõ Telex biến nó thành "ơ". */
export function isToggleKey(
  e: { readonly key: string; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly shiftKey: boolean; readonly altKey: boolean; readonly isComposing: boolean },
  mac: boolean,
): boolean {
  if (e.key.toLowerCase() !== "b" || e.shiftKey || e.altKey || e.isComposing) return false;
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}
