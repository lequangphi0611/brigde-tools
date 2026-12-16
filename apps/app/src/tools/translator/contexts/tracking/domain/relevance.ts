import type { ContentKind } from "./content.ts";
import { assigneeKeyOf } from "./assignee-change.ts";

/**
 * "Liên quan tới tôi" (105, D-4/D-5, ADR-0050): đang assign cho tôi HOẶC đang Quan tâm. Quan tâm ở 105 chỉ có nguồn tự bật
 * (mention `@tôi` trong body/comment, comment của tôi). Tính lúc đọc theo khoá login đã khớp hiện tại. Hàm thuần.
 * 109 (D-1): lý do liên quan theo thứ tự ưu tiên, chỗ sẵn cho bản ghi Quan tâm tay của 106 (`manualInterest`).
 */

/** Thứ tự ưu tiên cố định (109 D-1): `assigned` > `mentioned` > `commented` > `interested`. Thêm mã mới chỉ ở đây. */
export const RELEVANCE_REASONS = ["assigned", "mentioned", "commented", "interested"] as const;

/** Lý do liên quan (109). Thứ tự trong `RELEVANCE_REASONS` là thứ tự ưu tiên: lý do đầu là lý do chính. */
export type RelevanceReason = (typeof RELEVANCE_REASONS)[number];

/** Bản ghi Quan tâm tay của người xem với một issue (106 cấp từ `getManualInterests`): "Quan tâm" (`on`) hoặc "Bỏ quan tâm" (`off`) lúc `at`. */
export interface ManualInterest {
  readonly state: "on" | "off";
  readonly at: string;
}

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
  /** Bản ghi Quan tâm tay (106); vắng = `null` = chưa bấm (106 cấp từ `getManualInterests`). */
  readonly manualInterest?: ManualInterest | null;
}

export interface Relevance {
  /** Invariant (109): `relevant ⇔ reasons.length > 0`. */
  readonly relevant: boolean;
  /** Theo thứ tự ưu tiên (`RELEVANCE_REASONS`), không trùng. */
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
export function interestOf(input: { readonly autoSourceAt: string | null; readonly manual: ManualInterest | null }): boolean {
  const { autoSourceAt, manual } = input;
  if (manual === null) return autoSourceAt !== null;
  if (autoSourceAt !== null && instant(autoSourceAt) > instant(manual.at)) return true;
  return manual.state === "on";
}

/** Đang assign cho người có khoá login `loginKey` (so không phân biệt hoa thường). */
export function isAssignedTo(assignees: readonly string[], loginKey: string): boolean {
  return assignees.some((login) => assigneeKeyOf(login) === loginKey);
}

/**
 * Liên quan của issue với người xem có khoá login `loginKey` (chữ thường). Tác giả issue không tính.
 * 109 (D-1): nguồn tự bật (mention: `ghUpdatedAt`; comment của tôi: `ghCreatedAt ?? ghUpdatedAt`) chỉ là lý do khi không có bản ghi
 * "Bỏ quan tâm" hoặc mới hơn bản ghi đó; bản ghi "Quan tâm" là lý do `interested`. Tương đương
 * `relevant = assigned ∨ interestOf({ autoSourceAt, manual })` (bản ghi mới nhất thắng, ADR-0050).
 */
export function relevanceFor(input: RelevanceInput, loginKey: string): Relevance {
  const manual = input.manualInterest ?? null;
  const effective = (at: string | null): boolean => manual === null || manual.state === "on" || instant(at) > instant(manual.at);
  const sources = input.contents.filter((c) => c.kind !== "title");
  const reasons: RelevanceReason[] = [];
  if (isAssignedTo(input.assignees, loginKey)) reasons.push("assigned");
  if (sources.some((c) => c.mentions.includes(loginKey) && effective(c.ghUpdatedAt))) reasons.push("mentioned");
  if (sources.some((c) => c.kind === "comment" && c.author !== null && assigneeKeyOf(c.author) === loginKey && effective(c.ghCreatedAt ?? c.ghUpdatedAt)))
    reasons.push("commented");
  if (manual?.state === "on") reasons.push("interested");
  return { relevant: reasons.length > 0, reasons };
}

/** Lý do chính (109 D-1): lý do đầu theo thứ tự ưu tiên; không có lý do → `null`. */
export function primaryReason(reasons: readonly RelevanceReason[]): RelevanceReason | null {
  return RELEVANCE_REASONS.find((r) => reasons.includes(r)) ?? null;
}

/**
 * Trạng thái nút Quan tâm (106 D-2): bật ⇔ đang Quan tâm, tức có lý do `mentioned`, `commented` hoặc `interested`; `assigned` không tính
 * (Bỏ quan tâm một issue đang assign thì nút tắt, issue vẫn liên quan). Tương đương `interestOf({ autoSourceAt, manual })`.
 */
export function interestOn(reasons: readonly RelevanceReason[]): boolean {
  return reasons.some((r) => r !== "assigned");
}
