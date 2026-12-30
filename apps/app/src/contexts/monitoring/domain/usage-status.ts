/** Hai mốc admin chỉnh được (224): được cấp quá `startDays` ngày mà chưa dùng, và không dùng từ `idleDays` ngày trở lên. */
export interface UsageThresholds {
  readonly startDays: number;
  readonly idleDays: number;
}

export const DEFAULT_USAGE_THRESHOLDS: UsageThresholds = { startDays: 7, idleDays: 30 };
/** Khoảng cho phép, gồm cả hai đầu. `idleDays` phải nhỏ hơn hẳn số ngày giữ số đếm (365). */
export const USAGE_THRESHOLD_LIMITS = { startDays: { min: 1, max: 90 }, idleDays: { min: 7, max: 180 } } as const;

/** Hai mốc từ dữ liệu ngoài: đủ hai số nguyên trong khoảng, không trường thừa; khác → `null`. */
export function parseUsageThresholds(raw: unknown): UsageThresholds | null {
  if (typeof raw !== "object" || raw === null || Object.keys(raw).length !== 2) return null;
  const { startDays, idleDays } = raw as Partial<Record<keyof UsageThresholds, unknown>>;
  const within = (n: unknown, { min, max }: { readonly min: number; readonly max: number }): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  return within(startDays, USAGE_THRESHOLD_LIMITS.startDays) && within(idleDays, USAGE_THRESHOLD_LIMITS.idleDays) ? { startDays, idleDays } : null;
}

/** Tình trạng của một người ở một tool họ được cấp (spec 224, mục Luật). `unused`: admin chưa dùng, không ai cấp nên không phải chưa bắt đầu. */
export type ToolUseState = "active" | "idle" | "not_started" | "new" | "unknown" | "unused";

/** Mỗi người thuộc đúng một nhóm. `undecided`: chưa đủ để nói gì về người này. */
export type UsageGroup = "active" | "idle" | "not_started" | "undecided";

/** Mọi số là "cách đây bao nhiêu ngày VN", 0 là hôm nay. */
export interface ToolUseFacts {
  /** `null`: không còn số đếm nào của người này ở tool này. */
  readonly lastUsedDaysAgo: number | null;
  /** Lần được cấp gần nhất; `null`: admin, có mọi tool ngầm định. */
  readonly grantedDaysAgo: number | null;
  /** App bắt đầu đếm từ khi nào; `null`: chưa đếm được gì. Trước đó không có số nào không có nghĩa là không dùng. */
  readonly countedDaysAgo: number | null;
}

export function toolUseState({ lastUsedDaysAgo, grantedDaysAgo, countedDaysAgo }: ToolUseFacts, { startDays, idleDays }: UsageThresholds): ToolUseState {
  if (lastUsedDaysAgo !== null && lastUsedDaysAgo < idleDays) return "active";
  const usedSinceGrant = lastUsedDaysAgo !== null && (grantedDaysAgo === null || lastUsedDaysAgo <= grantedDaysAgo);
  if (grantedDaysAgo !== null && grantedDaysAgo <= startDays && !usedSinceGrant) return "new";
  if (lastUsedDaysAgo !== null) return "idle";
  if (grantedDaysAgo === null) return "unused";
  if (countedDaysAgo === null) return "unknown";
  if (grantedDaysAgo < countedDaysAgo) return "not_started";
  return countedDaysAgo >= idleDays ? "idle" : "unknown";
}

/**
 * Nhóm của một người. `states`: các tool đang được cấp. `lastUsedDaysAgo`: lần dùng gần nhất ở **mọi** tool, kể cả tool nay đã thu hồi, để
 * người vừa bị đổi tool không bị coi là chưa từng dùng app.
 */
export function usageGroup(states: readonly ToolUseState[], lastUsedDaysAgo: number | null, { idleDays }: UsageThresholds): UsageGroup {
  if (states.length === 0) return "undecided";
  if (lastUsedDaysAgo !== null && lastUsedDaysAgo < idleDays) return "active";
  if (states.every((s) => s === "new")) return "undecided";
  if (lastUsedDaysAgo !== null || states.includes("idle")) return "idle";
  if (states.includes("unknown")) return "undecided";
  return states.includes("not_started") ? "not_started" : "undecided";
}
