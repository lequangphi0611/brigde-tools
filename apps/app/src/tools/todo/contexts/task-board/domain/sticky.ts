import { normalizeName } from "./name-text.ts";

export const MAX_STICKY_NAME_LENGTH = 40;
export const MAX_STICKIES = 20;
/** Số màu sticky. `color` là 1–`STICKY_COLOR_COUNT`, nghĩa hiển thị do token `--sticky-N` quyết. */
export const STICKY_COLOR_COUNT = 6;

export type StickyColor = 1 | 2 | 3 | 4 | 5 | 6;

/** Một chủ đề trên bảng của một người. */
export interface Sticky {
  readonly id: number;
  readonly name: string;
  readonly color: StickyColor;
  readonly createdAt: string;
  /** Chỗ đứng trong bảng (146), xếp theo `(position, id)`. */
  readonly position: number;
  /** Lúc xoá (ISO UTC), còn trên bảng = `null` (146). */
  readonly deletedAt: string | null;
}

export function parseStickyName(raw: string): { readonly ok: true; readonly name: string } | { readonly ok: false } {
  const name = normalizeName(raw, MAX_STICKY_NAME_LENGTH);
  return name === null ? { ok: false } : { ok: true, name };
}

export function parseStickyColor(raw: number): { readonly ok: true; readonly color: StickyColor } | { readonly ok: false } {
  return Number.isInteger(raw) && raw >= 1 && raw <= STICKY_COLOR_COUNT ? { ok: true, color: raw as StickyColor } : { ok: false };
}

const nameKey = (name: string): string => name.normalize("NFC").trim().toLowerCase();

/** Tên trùng một sticky đã có của cùng người, không phân biệt hoa thường. `selfId`: sticky đang sửa (146), không tính chính nó. */
export function stickyNameTaken(name: string, existing: ReadonlyArray<{ readonly id?: number; readonly name: string }>, selfId?: number): boolean {
  const key = nameKey(name);
  return existing.some((s) => (selfId === undefined || s.id !== selfId) && nameKey(s.name) === key);
}

export const stickyLimitReached = (count: number): boolean => count >= MAX_STICKIES;
