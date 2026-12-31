import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { TicketCheck } from "../domain/auto-log-plan.ts";
import type { ExistingWorklog } from "../domain/duplicate-check.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { JiraCredential } from "./jira-credentials.ts";

/** Kết quả đọc Jira còn dùng được bao lâu cho phần nhìn trước (205, ADR-0077). */
export const JIRA_READ_CACHE_TTL_MS = 5 * 60_000;
/** Sau một lần đọc lỗi thì bao lâu không tự đọc lại: nháp tự lưu liên tục không được chờ Jira hỏng mỗi lần. */
export const JIRA_READ_FAILURE_TTL_MS = 60_000;

type Owner = Pick<JiraCredential, "userId" | "patRef">;

interface Remembered<T> {
  readonly value: T;
  readonly atMs: number;
}

interface UserReads {
  readonly patRef: string;
  readonly days: Map<VnDate, Remembered<readonly ExistingWorklog[]>>;
  readonly tickets: Map<string, Remembered<TicketCheck>>;
  failedAtMs: number | null;
}

/**
 * Kết quả đọc Jira gần nhất của từng người, trong bộ nhớ tiến trình, chỉ để tính lại phần nhìn trước tự log sau mỗi lần nháp tự lưu mà không đọc lại
 * Jira (205, ADR-0077). `ReadMyWorklogs` và `ReadTicketTitles` nạp vào mỗi lần đọc xong. Gắn với token đã đọc: đổi token thì bỏ hết. **Không bao giờ**
 * là căn cứ để ghi lên Jira: hộp log và lần tự log luôn đọc mới. Không lưu xuống đĩa, không giữ summary hay mô tả.
 */
export class JiraReadCache {
  private readonly users = new Map<number, UserReads>();
  /** Tăng mỗi lần app ghi worklog cho người đó hoặc họ bấm "Kiểm lại": lần đọc bắt đầu trước lúc đó thì kết quả bị bỏ. */
  private readonly epochs = new Map<number, number>();

  constructor(private readonly clock: Clock) {}

  /** Lấy trước khi đọc worklog, đưa lại cho `recordDays`. */
  epochOf(userId: number): number {
    return this.epochs.get(userId) ?? 0;
  }

  recordDays(owner: Owner, epoch: number, days: ReadonlyArray<{ readonly date: VnDate; readonly worklogs: readonly ExistingWorklog[] }>): void {
    if (epoch !== this.epochOf(owner.userId)) return;
    const reads = this.readsOf(owner);
    const atMs = this.clock.now().getTime();
    for (const [date, day] of reads.days) if (!this.isFresh(day.atMs, JIRA_READ_CACHE_TTL_MS)) reads.days.delete(date);
    for (const { date, worklogs } of days) {
      reads.days.set(date, { value: worklogs.map((w) => ({ id: w.id, issueKey: w.issueKey, startedAt: w.startedAt, timeSpentSeconds: w.timeSpentSeconds })), atMs });
    }
  }

  recordTickets(owner: Owner, tickets: ReadonlyMap<string, TicketCheck>): void {
    const reads = this.readsOf(owner);
    const atMs = this.clock.now().getTime();
    for (const [key, ticket] of reads.tickets) if (!this.isFresh(ticket.atMs, JIRA_READ_CACHE_TTL_MS)) reads.tickets.delete(key);
    for (const [key, value] of tickets) reads.tickets.set(key, { value, atMs });
  }

  recordFailure(owner: Owner): void {
    this.readsOf(owner).failedAtMs = this.clock.now().getTime();
  }

  dayOf(owner: Owner, date: VnDate): readonly ExistingWorklog[] | null {
    const day = this.existing(owner)?.days.get(date);
    return day !== undefined && this.isFresh(day.atMs, JIRA_READ_CACHE_TTL_MS) ? day.value : null;
  }

  ticketsOf(owner: Owner, keys: Iterable<string>): Map<string, TicketCheck> {
    const reads = this.existing(owner);
    const out = new Map<string, TicketCheck>();
    for (const key of keys) {
      const ticket = reads?.tickets.get(key);
      if (ticket !== undefined && this.isFresh(ticket.atMs, JIRA_READ_CACHE_TTL_MS)) out.set(key, ticket.value);
    }
    return out;
  }

  failedRecently(owner: Owner): boolean {
    const failedAtMs = this.existing(owner)?.failedAtMs ?? null;
    return failedAtMs !== null && this.isFresh(failedAtMs, JIRA_READ_FAILURE_TTL_MS);
  }

  /** App vừa ghi (hoặc có thể đã ghi) worklog cho người này: bỏ worklog đã nhớ và kết quả của lần đọc đang chạy. */
  forgetDays(userId: number): void {
    this.epochs.set(userId, this.epochOf(userId) + 1);
    this.users.get(userId)?.days.clear();
  }

  /** Người dùng bấm "Kiểm lại": bỏ mọi thứ đã nhớ của họ, kể cả lần đọc lỗi và kết quả của lần đọc đang chạy. */
  forget(userId: number): void {
    this.forgetDays(userId);
    this.users.delete(userId);
  }

  /** Harness `/__test__/reset`. */
  forgetAll(): void {
    for (const userId of this.users.keys()) this.forgetDays(userId);
    this.users.clear();
  }

  private existing(owner: Owner): UserReads | undefined {
    const reads = this.users.get(owner.userId);
    return reads?.patRef === owner.patRef ? reads : undefined;
  }

  private readsOf(owner: Owner): UserReads {
    const existing = this.existing(owner);
    if (existing !== undefined) return existing;
    const reads: UserReads = { patRef: owner.patRef, days: new Map(), tickets: new Map(), failedAtMs: null };
    this.users.set(owner.userId, reads);
    return reads;
  }

  /** Đồng hồ lùi → coi như cũ. */
  private isFresh(atMs: number, ttlMs: number): boolean {
    const age = this.clock.now().getTime() - atMs;
    return age >= 0 && age < ttlMs;
  }
}
