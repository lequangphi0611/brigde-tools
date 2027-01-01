import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { addVnDays, vnDateOf, vnDaysBetween, type VnDate } from "../../../shared/vn-date.ts";
import { toolUseState, usageGroup, type ToolUseState, type UsageGroup, type UsageThresholds } from "../domain/usage-status.ts";
import type { AccountDirectory } from "./account-directory.port.ts";
import type { UsageRepository } from "./usage-repository.port.ts";
import type { UsageThresholdSetting } from "./usage-thresholds.ts";

/** Số ngày của dãy vạch, tính cả hôm nay. Không đổi theo mốc admin chỉnh. */
export const USES_DAYS = 30;
/** Có dùng từ ngần này ngày trong `USES_DAYS` ngày thì là dùng đều. */
export const REGULAR_DAYS = 10;

/** Tool được đếm lượt dùng (nền tảng khai, context nhận như dữ liệu). `adminOnly`: member không bao giờ có. */
export interface MeasuredTool {
  readonly id: string;
  readonly adminOnly: boolean;
}

export interface ToolTotals {
  readonly tool: string;
  readonly adminOnly: boolean;
  /** Số người được cấp, gồm mọi admin. */
  readonly granted: number;
  readonly active: number;
  /** Đang dùng, và có dùng từ `REGULAR_DAYS` ngày trở lên trong `USES_DAYS` ngày gần nhất. */
  readonly regular: number;
}

export interface PersonToolUse {
  readonly tool: string;
  readonly state: ToolUseState;
  readonly lastUsedDaysAgo: number | null;
  readonly grantedDaysAgo: number | null;
  /** Số lượt của từng ngày, `USES_DAYS` phần tử, hôm nay ở cuối. */
  readonly uses: readonly number[];
}

export interface PersonUsage {
  readonly userId: number;
  readonly username: string;
  readonly isAdmin: boolean;
  readonly group: UsageGroup;
  /** Lần dùng gần nhất ở mọi tool, kể cả tool nay đã thu hồi. */
  readonly lastUsedDaysAgo: number | null;
  /** Chỉ tool đang được cấp, theo thứ tự danh mục. */
  readonly tools: readonly PersonToolUse[];
}

export interface UsageOverview {
  readonly today: VnDate;
  /** Ngày cũ nhất còn số đếm; `null` khi chưa đếm được gì. */
  readonly countedSince: VnDate | null;
  readonly thresholds: UsageThresholds;
  readonly regularDays: number;
  readonly tools: readonly ToolTotals[];
  readonly people: readonly PersonUsage[];
}

export interface GetUsageOverviewDeps {
  readonly usage: Pick<UsageRepository, "daysSince" | "lastUses" | "firstDay">;
  readonly accounts: AccountDirectory;
  readonly thresholds: Pick<UsageThresholdSetting, "read">;
  readonly tools: readonly MeasuredTool[];
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

const byUsername = (a: { readonly username: string }, b: { readonly username: string }): number => {
  const [x, y] = [a.username.toLowerCase(), b.username.toLowerCase()];
  return x < y ? -1 : x > y ? 1 : 0;
};

/**
 * Ai chưa bắt đầu, ai lâu không dùng, ai đang dùng (224, spec mục Luật). Chỉ xét tài khoản không bị khoá và tool đang được cấp. Nơi duy nhất
 * tính nhóm: trang Mức sử dụng và trang Cần xử lý (227) cùng đọc ở đây.
 */
export class GetUsageOverview {
  constructor(private readonly deps: GetUsageOverviewDeps) {}

  execute(): UsageOverview {
    const { usage, accounts, thresholds: setting, tools: catalog, unitOfWork, clock } = this.deps;
    const today = vnDateOf(clock.now());
    const firstShown = addVnDays(today, 1 - USES_DAYS);
    // Đồng hồ máy từng chạy trước rồi được chỉnh lại thì có thể có ngày ở tương lai: coi như hôm nay.
    const daysAgo = (day: VnDate): number => Math.max(0, vnDaysBetween(day, today));
    const read = unitOfWork.run(() => ({ thresholds: setting.read(), accounts: accounts.list(), countedSince: usage.firstDay(), lastUses: usage.lastUses(), days: usage.daysSince(firstShown) }));
    const { thresholds, countedSince } = read;
    const countedDaysAgo = countedSince === null ? null : daysAgo(countedSince);

    const lastUsed = new Map<string, number>();
    const lastUsedAnywhere = new Map<number, number>();
    const key = (userId: number, tool: string): string => `${userId} ${tool}`;
    for (const { userId, tool, day } of read.lastUses) {
      const ago = daysAgo(day);
      lastUsed.set(key(userId, tool), ago);
      lastUsedAnywhere.set(userId, Math.min(ago, lastUsedAnywhere.get(userId) ?? ago));
    }
    const uses = new Map<string, number[]>();
    const noUses = (): number[] => new Array<number>(USES_DAYS).fill(0);
    for (const d of read.days) {
      const k = key(d.userId, d.tool);
      const row = uses.get(k) ?? noUses();
      const at = USES_DAYS - 1 - daysAgo(d.day);
      row[at] = (row[at] ?? 0) + d.opens + d.actions;
      uses.set(k, row);
    }

    const people = read.accounts
      .filter((a) => !a.locked)
      .sort(byUsername)
      .map((a): PersonUsage => {
        const grantedAt = new Map(a.tools.map((g) => [g.tool, g.grantedAt]));
        const mine = catalog
          .filter((t) => a.isAdmin || (!t.adminOnly && grantedAt.has(t.id)))
          .map((t): PersonToolUse => {
            const at = a.isAdmin ? undefined : grantedAt.get(t.id);
            const lastUsedDaysAgo = lastUsed.get(key(a.userId, t.id)) ?? null;
            const grantedDaysAgo = at === undefined ? null : daysAgo(vnDateOf(new Date(at)));
            return { tool: t.id, state: toolUseState({ lastUsedDaysAgo, grantedDaysAgo, countedDaysAgo }, thresholds), lastUsedDaysAgo, grantedDaysAgo, uses: uses.get(key(a.userId, t.id)) ?? noUses() };
          });
        const last = lastUsedAnywhere.get(a.userId) ?? null;
        return { userId: a.userId, username: a.username, isAdmin: a.isAdmin, group: usageGroup(mine.map((t) => t.state), last, thresholds), lastUsedDaysAgo: last, tools: mine };
      });

    const totals = catalog.map((t): ToolTotals => {
      const rows = people.flatMap((p) => p.tools.filter((u) => u.tool === t.id));
      const active = rows.filter((u) => u.state === "active");
      const regular = active.filter((u) => u.uses.filter((n) => n > 0).length >= REGULAR_DAYS);
      return { tool: t.id, adminOnly: t.adminOnly, granted: rows.length, active: active.length, regular: regular.length };
    });
    return { today, countedSince, thresholds, regularDays: REGULAR_DAYS, tools: totals, people };
  }
}
