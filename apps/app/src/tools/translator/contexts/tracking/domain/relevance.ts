import type { ContentKind } from "./content.ts";
import { assigneeKeyOf } from "./assignee-change.ts";

/**
 * "Liên quan tới tôi" (105, D-4/D-5, ADR-0050): đang assign cho tôi HOẶC đang Quan tâm. Quan tâm ở 105 chỉ có nguồn tự bật
 * (mention `@tôi` trong body/comment, comment của tôi). Tính lúc đọc theo khoá login đã khớp hiện tại. Hàm thuần.
 */

export type RelevanceReason = "assigned" | "mentioned" | "commented";

/** Siêu dữ liệu một `Content` mà hàm liên quan cần (không có `text`). */
export interface RelevanceContent {
  readonly kind: ContentKind;
  readonly author: string | null;
  /** Khoá login được `@` (`Content.mentions`); title luôn rỗng. */
  readonly mentions: readonly string[];
  readonly ghCreatedAt: string | null;
  readonly ghUpdatedAt: string;
}

export interface RelevanceInput {
  /** Assignee hiện tại của issue (`currentAssignees`). */
  readonly assignees: readonly string[];
  readonly contents: readonly RelevanceContent[];
}

export interface Relevance {
  readonly relevant: boolean;
  /** Thứ tự cố định `assigned`, `mentioned`, `commented` (109 dùng; 105 không trả ra API). */
  readonly reasons: readonly RelevanceReason[];
}

const instant = (at: string | null): number => (at === null ? Number.NEGATIVE_INFINITY : Date.parse(at));
const later = (a: string | null, b: string | null): string | null => (instant(b) > instant(a) ? b : a);

/** Thời điểm nguồn tự bật mới nhất của người có khoá `loginKey`: mention (`ghUpdatedAt`) hoặc comment của họ (`ghCreatedAt`); `null` khi không có nguồn. */
export function autoInterestSourceAt(contents: readonly RelevanceContent[], loginKey: string): string | null {
  let at: string | null = null;
  for (const c of contents) {
    if (c.kind === "title") continue;
    if (c.mentions.includes(loginKey)) at = later(at, c.ghUpdatedAt);
    if (c.kind === "comment" && c.author !== null && assigneeKeyOf(c.author) === loginKey) at = later(at, c.ghCreatedAt ?? c.ghUpdatedAt);
  }
  return at;
}

/**
 * Quan tâm: có nguồn tự bật. `manual` để sẵn cho 106 (bản ghi tay bật/bỏ; bản ghi mới nhất giữa nguồn tự bật và bản ghi tay thắng);
 * 105 luôn `manual = null`.
 */
export function interestOf(input: {
  readonly autoSourceAt: string | null;
  readonly manual: { readonly state: "on" | "off"; readonly at: string } | null;
}): boolean {
  const { autoSourceAt, manual } = input;
  if (manual === null) return autoSourceAt !== null;
  if (autoSourceAt !== null && instant(autoSourceAt) > instant(manual.at)) return true;
  return manual.state === "on";
}

/** Đang assign cho người có khoá login `loginKey` (so không phân biệt hoa thường). */
export function isAssignedTo(assignees: readonly string[], loginKey: string): boolean {
  return assignees.some((login) => assigneeKeyOf(login) === loginKey);
}

/** Liên quan của issue với người xem có khoá login `loginKey` (chữ thường). Tác giả issue không tính. */
export function relevanceFor(input: RelevanceInput, loginKey: string): Relevance {
  const reasons: RelevanceReason[] = [];
  if (isAssignedTo(input.assignees, loginKey)) reasons.push("assigned");
  const sources = input.contents.filter((c) => c.kind !== "title");
  if (sources.some((c) => c.mentions.includes(loginKey))) reasons.push("mentioned");
  if (sources.some((c) => c.kind === "comment" && c.author !== null && assigneeKeyOf(c.author) === loginKey)) reasons.push("commented");
  const interested = interestOf({ autoSourceAt: autoInterestSourceAt(input.contents, loginKey), manual: null });
  return { relevant: reasons.includes("assigned") || interested, reasons };
}
