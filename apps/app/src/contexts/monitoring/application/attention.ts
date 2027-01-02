import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { ExternalService } from "../../../shared/ports/external-calls.port.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import type { AppErrorKind } from "../domain/app-error.ts";
import { APP_ERROR_MIN, backupLevel, DISK_LOOK_BYTES, diskLevel, isIgnoredAppError, isSevereOutage, type AttentionLevel } from "../domain/attention.ts";
import type { BackupFailure, BackupHealth } from "./backup-health.port.ts";
import type { AffectedPerson, ErrorGroup, ErrorOverview, GetErrorOverview, OutageView } from "./error-overview.ts";
import type { IdleBoard, IdleBoardList, IdleBoards } from "./idle-boards.port.ts";
import type { GetSpeedOverview, ServiceSpeed, SlowRoute, SpeedOverview } from "./speed-overview.ts";
import type { GetUsageOverview, UsageOverview } from "./usage-overview.ts";

interface Item<K extends string> {
  /** Ổn định giữa hai lần đọc. */
  readonly id: string;
  readonly kind: K;
  readonly level: AttentionLevel;
}

/** Một hệ ngoài cần để ý (226). */
export interface ServiceItem extends Item<"service"> {
  readonly service: ExternalService;
  readonly over: boolean;
  /** Ngưỡng tỷ lệ hỏng. */
  readonly failedPercent: number;
  readonly now: Pick<ServiceSpeed["now"], "from" | "calls" | "failed" | "limited" | "percent">;
  readonly outage: OutageView | null;
}

/** Ổ chứa dữ liệu của app sắp đầy. */
export interface DiskItem extends Item<"disk"> {
  readonly freeBytes: number;
  readonly totalBytes: number | null;
  readonly limitBytes: number;
}

/** Lần sao lưu gần nhất hỏng. */
export interface BackupItem extends Item<"backup">, BackupFailure {}

/** Có người bị từ chối nhiều lần vì cùng một lỗi, không phải vì sự cố (225). */
export interface StuckItem extends Item<"stuck"> {
  readonly tool: string;
  readonly code: string;
  readonly people: readonly { readonly person: AffectedPerson; readonly count: number; readonly firstAt: string; readonly lastAt: string; readonly toldAt: string | null }[];
  /** Người khác cũng gặp lỗi này hôm nay nhưng chưa đủ số lần. */
  readonly others: readonly AffectedPerson[];
}

export interface QueueItem extends Item<"queue"> {
  readonly over: boolean;
  readonly paused: boolean;
  readonly waiting: number;
  readonly longestWaitMs: number | null;
  /** Ngưỡng chờ. */
  readonly waitMinutes: number;
  /** Job hỏng hẳn mà admin xử lý được. */
  readonly failed: number;
  readonly later: number;
}

export interface AppSlowItem extends Item<"app_slow"> {
  /** App hôm nay vượt ngưỡng; `false` thì chỉ có route trong 7 ngày vượt. */
  readonly over: boolean;
  readonly percent: number | null;
  readonly slowMs: number;
  readonly slowPercent: number;
  readonly routes: readonly SlowRoute[];
}

export interface AppErrorItem extends Item<"app_error"> {
  readonly count: number;
  readonly people: readonly AffectedPerson[];
  readonly errors: readonly { readonly tool: string; readonly kind: AppErrorKind; readonly code: string; readonly source: string; readonly count: number; readonly lastAt: string }[];
}

export interface NotStartedItem extends Item<"not_started"> {
  readonly startDays: number;
  readonly people: readonly AffectedPerson[];
}

export interface IdleItem extends Item<"idle"> {
  readonly idleDays: number;
  readonly people: readonly { readonly person: AffectedPerson; readonly lastUsedDaysAgo: number | null }[];
}

/** Board app vẫn quét mà lâu không ai mở (228). Chỉ gợi ý: admin có thể cố ý giữ board, nên không tính vào số ở menu. */
export interface IdleBoardItem extends Item<"idle_board"> {
  readonly idleAfterDays: number;
  readonly boards: readonly Omit<IdleBoard, "removable">[];
}

export type AttentionItem = ServiceItem | DiskItem | BackupItem | StuckItem | QueueItem | AppSlowItem | AppErrorItem | NotStartedItem | IdleItem | IdleBoardItem;
/** Các loại có thể thành việc nặng. */
export type SevereCandidate = ServiceItem | DiskItem | BackupItem;

/** `count` không tính việc `info`; `severe` là số việc `now`. */
export interface AttentionCounts {
  readonly count: number;
  readonly severe: number;
}

export interface Attention extends AttentionCounts {
  readonly today: VnDate;
  /** Lúc tính (ISO UTC). */
  readonly checkedAt: string;
  readonly items: readonly AttentionItem[];
}

export function serviceItemsOf({ services, thresholds }: Pick<SpeedOverview, "services" | "thresholds">): ServiceItem[] {
  return services
    .filter((s) => s.attention)
    .map(({ service, over, now, outage }): ServiceItem => {
      const { from, calls, failed, limited, percent } = now;
      const severe = outage !== null && isSevereOutage({ from: outage.from, to: outage.to, people: outage.directPeople, unattributed: outage.unattributed, now: { count: calls, failed, limited }, over });
      return { id: `service:${service}`, kind: "service", level: severe ? "now" : "look", service, over, failedPercent: thresholds.failedPercent, now: { from, calls, failed, limited, percent }, outage };
    });
}

export function diskItemOf(freeBytes: number | null, totalBytes: number | null): DiskItem | null {
  const level = diskLevel(freeBytes);
  return level === null ? null : { id: "disk", kind: "disk", level, freeBytes: freeBytes!, totalBytes, limitBytes: DISK_LOOK_BYTES };
}

export const backupItemOf = (failure: BackupFailure | null, now: Date): BackupItem | null =>
  failure === null ? null : { id: "backup", kind: "backup", level: backupLevel(failure, now), reason: failure.reason, lastGoodAt: failure.lastGoodAt };

const byTool = (tool: string, code: string): string => JSON.stringify([tool, code]);
const present = <T>(item: T | null): T[] => (item === null ? [] : [item]);

/** Hợp danh sách người của nhiều nhóm lỗi, giữ thứ tự theo tên. */
function peopleOf(groups: readonly ErrorGroup[]): AffectedPerson[] {
  const byId = new Map(groups.flatMap((g) => g.people).map((p) => [p.userId, p]));
  return [...byId.values()].sort((a, b) => (a.username.toLowerCase() < b.username.toLowerCase() ? -1 : 1));
}

function stuckItemsOf(errors: ErrorOverview): StuckItem[] {
  const rows = errors.repeated.filter((r) => r.kind === "input" && r.outage === null);
  const input = errors.sources.find((s) => s.source === "input")?.errors ?? [];
  return [...new Set(rows.map((r) => byTool(r.tool, r.code)))].map((key): StuckItem => {
    const mine = rows.filter((r) => byTool(r.tool, r.code) === key);
    const { tool, code } = mine[0]!;
    const named = new Set(mine.map((r) => r.person.userId));
    return {
      id: `stuck:${tool}:${code}`, kind: "stuck", level: "look", tool, code,
      people: mine.map(({ person, count, firstAt, lastAt, toldAt }) => ({ person, count, firstAt, lastAt, toldAt })),
      others: peopleOf(input.filter((g) => byTool(g.tool, g.code) === key)).filter((p) => !named.has(p.userId)),
    };
  });
}

function queueItemOf({ queue, thresholds }: SpeedOverview): QueueItem | null {
  const failed = queue.failed - queue.failedOwnKey;
  if (!queue.over && failed <= 0) return null;
  const { over, paused, waiting, longestWaitMs, later } = queue;
  return { id: "queue", kind: "queue", level: "look", over, paused, waiting, longestWaitMs, waitMinutes: thresholds.waitMinutes, failed, later };
}

function appSlowItemOf({ app, thresholds: { slowMs, slowPercent } }: SpeedOverview): AppSlowItem | null {
  const routes = app.routes.filter((r) => r.over);
  if (!app.over && routes.length === 0) return null;
  // Số của route là của 7 ngày: sửa xong vẫn còn đó vài ngày, nên tự nó không gọi admin.
  return { id: "app_slow", kind: "app_slow", level: app.over ? "look" : "info", over: app.over, percent: app.days.at(-1)!.percent, slowMs, slowPercent, routes };
}

function appErrorItemOf(errors: ErrorOverview): AppErrorItem | null {
  const groups = (errors.sources.find((s) => s.source === "app")?.errors ?? []).filter((g) => g.count >= APP_ERROR_MIN && !isIgnoredAppError(g));
  if (groups.length === 0) return null;
  return {
    id: "app_error", kind: "app_error", level: "look",
    count: groups.reduce((n, g) => n + g.count, 0),
    people: peopleOf(groups),
    errors: groups.map(({ tool, kind, code, source, count, lastAt }) => ({ tool, kind, code, source, count, lastAt })),
  };
}

function usageItemsOf({ people, thresholds }: UsageOverview): (NotStartedItem | IdleItem)[] {
  const personOf = (p: UsageOverview["people"][number]): AffectedPerson => ({ userId: p.userId, username: p.username, locked: false });
  const notStarted = people.filter((p) => p.group === "not_started").map(personOf);
  const idle = people.filter((p) => p.group === "idle").map((p) => ({ person: personOf(p), lastUsedDaysAgo: p.lastUsedDaysAgo }));
  return [
    ...(notStarted.length > 0 ? [{ id: "not_started", kind: "not_started", level: "info", startDays: thresholds.startDays, people: notStarted } as const] : []),
    ...(idle.length > 0 ? [{ id: "idle", kind: "idle", level: "info", idleDays: thresholds.idleDays, people: idle } as const] : []),
  ];
}

function idleBoardItemOf({ idle, idleAfterDays }: IdleBoardList): IdleBoardItem | null {
  if (idle.length === 0) return null;
  const boards = idle.map(({ seq, title, owner, number, lastOpenedOn, idleDays }) => ({ seq, title, owner, number, lastOpenedOn, idleDays }));
  return { id: "idle_board", kind: "idle_board", level: "info", idleAfterDays, boards };
}

const LEVELS: readonly AttentionLevel[] = ["now", "look", "info"];

export interface GetAttentionDeps {
  readonly speed: Pick<GetSpeedOverview, "execute">;
  readonly errors: Pick<GetErrorOverview, "execute">;
  readonly usage: Pick<GetUsageOverview, "execute">;
  readonly backup: BackupHealth;
  readonly boards: Pick<IdleBoards, "list">;
  readonly clock: Clock;
}

/**
 * Việc đang cần admin quyết (227, spec mục Luật): gom kết quả của trang Mức sử dụng, Lỗi, Tốc độ, tình trạng sao lưu và board không ai mở (228). Không đo gì thêm, nên không nói
 * khác các trang đó. Mỗi use case con tự mở transaction: chỉ gọi khi không ở trong transaction nào.
 */
export class GetAttention {
  constructor(private readonly deps: GetAttentionDeps) {}

  execute(): Attention {
    const { clock, backup } = this.deps;
    const now = clock.now();
    const speed = this.deps.speed.execute();
    const errors = this.deps.errors.execute();
    const usage = this.deps.usage.execute();
    const { diskFreeBytes, diskTotalBytes } = speed.machine.recent;
    const all: AttentionItem[] = [
      ...serviceItemsOf(speed),
      ...present(diskItemOf(diskFreeBytes, diskTotalBytes)),
      ...present(backupItemOf(backup.failure(), now)),
      ...stuckItemsOf(errors),
      ...present(queueItemOf(speed)),
      ...present(appSlowItemOf(speed)),
      ...present(appErrorItemOf(errors)),
      ...usageItemsOf(usage),
      ...present(idleBoardItemOf(this.deps.boards.list())),
    ];
    const items = LEVELS.flatMap((level) => all.filter((i) => i.level === level));
    return { today: speed.today, checkedAt: now.toISOString(), count: items.filter((i) => i.level !== "info").length, severe: items.filter((i) => i.level === "now").length, items };
  }
}

/** Số ở menu được phép cũ chừng này: mọi tab admin hỏi lại thường xuyên, mà mỗi lần tính phải đọc 7 ngày số đo và sổ lỗi. */
export const COUNT_MAX_AGE_MS = 2 * 60_000;

/** Trang và số ở menu (227) dùng chung một kết quả: mở trang luôn tính lại, và số ở menu theo luôn. */
export class AttentionBoard {
  private last: { readonly at: number; readonly counts: AttentionCounts } | null = null;

  constructor(private readonly deps: { readonly attention: Pick<GetAttention, "execute">; readonly clock: Clock; readonly maxAgeMs?: number }) {}

  open(): Attention {
    const at = this.deps.clock.now().getTime();
    const view = this.deps.attention.execute();
    this.last = { at, counts: { count: view.count, severe: view.severe } };
    return view;
  }

  counts(): AttentionCounts {
    const age = this.last === null ? null : this.deps.clock.now().getTime() - this.last.at;
    // Tuổi âm: đồng hồ máy vừa được chỉnh lùi.
    if (age === null || age < 0 || age >= (this.deps.maxAgeMs ?? COUNT_MAX_AGE_MS)) this.open();
    return this.last!.counts;
  }
}
