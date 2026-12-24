import { normalizeName } from "./name-text.ts";

export const MAX_STICKY_NAME_LENGTH = 40;
export const MAX_STICKIES = 20;
/** Số màu sticky. `color` là 1–`STICKY_COLOR_COUNT`, nghĩa hiển thị do token `--sticky-N` quyết. */
export const STICKY_COLOR_COUNT = 6;

export type StickyColor = 1 | 2 | 3 | 4 | 5 | 6;

import type { Spot } from "./spot.ts";

interface StickyBase {
  readonly id: number;
  readonly createdAt: string;
  /** Chỗ đứng trong bảng (146), xếp theo `(position, id)`. */
  readonly position: number;
  /** Lúc xoá (ISO UTC), `null` = chưa xoá riêng (146). */
  readonly deletedAt: string | null;
  /** Toạ độ trên bảng tự do (159), `null` = chưa có. */
  readonly spot: Spot | null;
}

/** Sticky chủ đề: một chủ đề trên bảng của một người. */
export interface TopicSticky extends StickyBase {
  readonly parent: null;
  readonly name: string;
  readonly color: StickyColor;
}

/** Sticky con (157): mở từ một việc gõ tay. Không lưu tên, màu: tên là tên việc gốc, màu là màu sticky chủ đề ở gốc cây. */
export interface ChildSticky extends StickyBase {
  readonly parent: { readonly kind: "task"; readonly id: number };
  readonly name: null;
  readonly color: null;
}

export type Sticky = TopicSticky | ChildSticky;

export const isTopic = (sticky: Sticky): sticky is TopicSticky => sticky.parent === null;

export function parseStickyName(raw: string): { readonly ok: true; readonly name: string } | { readonly ok: false } {
  const name = normalizeName(raw, MAX_STICKY_NAME_LENGTH);
  return name === null ? { ok: false } : { ok: true, name };
}

export function parseStickyColor(raw: number): { readonly ok: true; readonly color: StickyColor } | { readonly ok: false } {
  return Number.isInteger(raw) && raw >= 1 && raw <= STICKY_COLOR_COUNT ? { ok: true, color: raw as StickyColor } : { ok: false };
}

const nameKey = (name: string): string => name.normalize("NFC").trim().toLowerCase();

/** Tên trùng một sticky chủ đề đã có của cùng người, không phân biệt hoa thường. `selfId`: sticky đang sửa (146), không tính chính nó. */
export function stickyNameTaken(name: string, existing: ReadonlyArray<{ readonly id?: number; readonly name: string }>, selfId?: number): boolean {
  const key = nameKey(name);
  return existing.some((s) => (selfId === undefined || s.id !== selfId) && nameKey(s.name) === key);
}

/** `count`: số sticky chủ đề; sticky con không có trần (157). */
export const stickyLimitReached = (count: number): boolean => count >= MAX_STICKIES;
