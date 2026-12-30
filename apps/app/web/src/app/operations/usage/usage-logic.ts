/** Logic thuần của trang Mức sử dụng (224). Ngày tính trên chuỗi `YYYY-MM-DD` của server, không dùng đồng hồ trình duyệt. */
import type { PersonDto, ToolState, ToolUseDto, UsageOverviewDto } from "./api.ts";
import { usageCopy as copy } from "./usage-copy.ts";

export const THRESHOLD_LIMITS = { startDays: { min: 1, max: 90 }, idleDays: { min: 7, max: 180 } } as const;

const DAY_MS = 86_400_000;
const epoch = (day: string): number => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number): string => new Date(epoch(day) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number => Math.round((epoch(to) - epoch(from)) / DAY_MS);
/** Đồng hồ máy từng chạy trước thì ngày bắt đầu đếm có thể ở tương lai: coi như 0 ngày. */
const countedDays = (since: string, today: string): number => Math.max(0, daysBetween(since, today));
const shortDate = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const longDate = (day: string): string => `${shortDate(day)}/${day.slice(0, 4)}`;

const agoText = (n: number): string => (n === 0 ? copy.today : n === 1 ? copy.yesterday : copy.daysAgo(n));
const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** App đếm chưa đủ `idleDays` ngày (hoặc chưa đếm được gì): chưa kết luận được ai lâu không dùng. */
export const isNotEnough = ({ countedSince, today, thresholds }: UsageOverviewDto): boolean => countedSince === null || countedDays(countedSince, today) < thresholds.idleDays;

export function summaryText(overview: UsageOverviewDto): string {
  const { people, countedSince, thresholds } = overview;
  const active = people.filter((p) => p.group === "active").length;
  if (countedSince === null) return copy.summaryNothing(people.length);
  return isNotEnough(overview) ? copy.summarySince(active, people.length, shortDate(countedSince)) : copy.summary(active, people.length, thresholds.idleDays);
}

/** `null`: đã đủ số liệu, không hiện khối. */
export function notEnoughText(overview: UsageOverviewDto): string | null {
  const { countedSince, today, thresholds } = overview;
  if (!isNotEnough(overview)) return null;
  if (countedSince === null) return copy.notEnoughNothing(thresholds.idleDays);
  return copy.notEnough(longDate(countedSince), countedDays(countedSince, today), longDate(addDays(countedSince, thresholds.idleDays)));
}

export function emptyText(group: "not_started" | "idle" | "active", overview: UsageOverviewDto): string {
  const { countedSince, thresholds } = overview;
  if (countedSince === null) return group === "active" ? copy.empty.activeUnknown : copy.empty.unknown;
  if (group === "not_started") return copy.empty.not_started(thresholds.startDays);
  if (group === "active") return copy.empty.active(thresholds.idleDays);
  return isNotEnough(overview) ? copy.empty.idleNotEnough(longDate(addDays(countedSince, thresholds.idleDays))) : copy.empty.idle(thresholds.idleDays);
}

export interface CellView {
  readonly state: ToolState | "none";
  readonly title: string;
  readonly sub: string | null;
}

/** `use` vắng: người này không được cấp tool của cột. */
export function cellView(use: ToolUseDto | undefined, countedSince: string | null): CellView {
  if (use === undefined) return { state: "none", title: copy.cells.none, sub: null };
  const { state, lastUsedDaysAgo, grantedDaysAgo, uses } = use;
  const since = countedSince === null ? null : copy.notUsedSince(shortDate(countedSince));
  switch (state) {
    case "active":
    case "idle": {
      // Không có số nào: nói rõ ngày đó là ngày bắt đầu đếm, không phải lần dùng cuối.
      if (lastUsedDaysAgo === null) return { state, title: since ?? copy.cells.unknown, sub: since === null ? null : copy.sinceNote };
      const last = capitalized(agoText(lastUsedDaysAgo));
      const days = uses.filter((n) => n > 0).length;
      return { state, title: days === 0 ? last : copy.usedDays(last, days), sub: null };
    }
    case "unknown":
      return { state, title: copy.cells.unknown, sub: since };
    case "not_started":
    case "new":
      return { state, title: copy.cells[state], sub: grantedDaysAgo === null ? null : copy.granted(agoText(grantedDaysAgo)) };
    case "unused":
      return { state, title: copy.cells.unused, sub: null };
  }
}

export interface Bar {
  readonly x: number;
  readonly height: number;
}

const BAR_STEP = 5;
const BAR_MAX = 17;
const BAR_MIN = 3;

/** Vạch theo ngày: cao theo lượt cao nhất của chính ô đó (lượt của hai tool không so được, ADR-0086). `null` = cả dãy bằng 0, không vẽ. */
export function barsOf(uses: readonly number[]): readonly Bar[] | null {
  const max = Math.max(0, ...uses);
  if (max === 0) return null;
  return uses.flatMap((n, i) => (n > 0 ? [{ x: i * BAR_STEP, height: Math.max(BAR_MIN, (BAR_MAX * n) / max) }] : []));
}

/** Dòng dưới tên. Đang dùng hay lâu không dùng mà không ô nào giải thích được là do một tool nay đã thu hồi. */
export function personNote(person: PersonDto, viewer: string | null): string | null {
  if (person.isAdmin) return person.username === viewer ? copy.adminYou : copy.admin;
  const { group, lastUsedDaysAgo, tools } = person;
  if ((group !== "active" && group !== "idle") || lastUsedDaysAgo === null || tools.some((t) => t.state === group || t.lastUsedDaysAgo === lastUsedDaysAgo)) return null;
  return copy.revoked(agoText(lastUsedDaysAgo));
}

export type UndecidedReason = "unknown" | "new" | "no_tool" | "admin";

export interface UndecidedRow {
  readonly reason: UndecidedReason;
  readonly title: string;
  readonly names: readonly string[];
  readonly explain: string;
}

/** Thứ tự xét: không có tool; có `unknown`; mọi tool `new`; còn lại là admin chưa dùng. */
function reasonOf({ tools }: PersonDto): UndecidedReason {
  if (tools.length === 0) return "no_tool";
  if (tools.some((t) => t.state === "unknown")) return "unknown";
  return tools.every((t) => t.state === "new") ? "new" : "admin";
}

function nameOf(person: PersonDto, reason: UndecidedReason): string {
  if (reason !== "new") return person.username;
  return `${person.username} (${agoText(Math.max(0, ...person.tools.map((t) => t.grantedDaysAgo ?? 0)))})`;
}

function explainOf(reason: UndecidedReason, { countedSince, thresholds }: UsageOverviewDto): string {
  if (reason === "unknown") return countedSince === null ? copy.reasons.unknown.nothing : copy.reasons.unknown.explain;
  return reason === "new" ? copy.reasons.new.explain(thresholds.startDays) : copy.reasons[reason].explain;
}

/** Người chưa xếp, gom theo lý do (tối đa 4 hàng). */
export function undecidedRows(people: readonly PersonDto[], overview: UsageOverviewDto): readonly UndecidedRow[] {
  const undecided = people.filter((p) => p.group === "undecided");
  return (["unknown", "new", "no_tool", "admin"] as const).flatMap((reason) => {
    const names = undecided.filter((p) => reasonOf(p) === reason).map((p) => nameOf(p, reason));
    return names.length === 0 ? [] : [{ reason, title: copy.reasons[reason].title, names, explain: explainOf(reason, overview) }];
  });
}

/** Người nhận tin hỏi thăm: cả danh sách, trừ chính người đang xem. */
export const askRecipients = (people: readonly PersonDto[], viewer: string | null): ReadonlyArray<{ readonly userId: number; readonly username: string }> =>
  people.filter((p) => p.username !== viewer).map(({ userId, username }) => ({ userId, username }));

export const hasAdmin = (people: readonly PersonDto[]): boolean => people.some((p) => p.isAdmin);

/** Số nguyên trong khoảng, hoặc `null`. */
export function parseThreshold(text: string, { min, max }: { readonly min: number; readonly max: number }): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= min && n <= max ? n : null;
}
