import type { ChangeSignals } from "../../../../../shared/ports/change-signals.port.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import { shortDayCountOf, shortDayWindowOf, windowChunksOf, type ShortDayWindow } from "../domain/short-day-reminder.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import type { DayTotal, JiraReadFailureDto, ReadMyWorklogs } from "./read-my-worklogs.ts";

/** Hạn của bản đếm ngày thiếu (092 D-3, Câu hỏi 2): cả khi đọc lỗi. */
export const SHORT_DAY_COUNT_TTL_MS = 30 * 60_000;
/** Chủ đề 052 của lời nhắc (092 D-7): chỉ tên; tiền tố đúng id tool để `topicsOf("worklog-assistant")` gom. */
export const WORKLOG_REMINDER_TOPIC = "worklog-assistant.reminder";

export type JiraReadFailureKind = JiraReadFailureDto["kind"];

/** Tình trạng bản đếm ngày thiếu của một người (092 D-3, D-6 `shortDays`). */
export type ShortDayStatus =
  | {
      readonly state: "ok";
      readonly count: number;
      /** Cửa sổ đếm; `null` khi cửa sổ rỗng (khi đó `readAt` cũng `null`). */
      readonly from: VnDate | null;
      readonly to: VnDate | null;
      /** ISO UTC lúc lần làm mới xong. */
      readonly readAt: string | null;
      readonly refreshing: boolean;
    }
  | { readonly state: "counting" }
  | { readonly state: "error"; readonly kind: JiraReadFailureKind; readonly refreshing: boolean }
  | { readonly state: "unset" | "not_connected" | "needs_reentry" };

export interface ShortDayTrackerDeps {
  readonly credentials: Pick<JiraCredentials, "forUser">;
  readonly readMyWorklogs: Pick<ReadMyWorklogs, "range">;
  readonly dayOffs: Pick<DayOffRepository, "listBetween">;
  readonly clock: Clock;
  readonly signals: ChangeSignals;
  readonly log: (line: string) => void;
  /** Công tắc tự đếm (092 D-3): nhánh thật luôn `true`; nhánh fake do harness điều khiển (mặc định `false` sau `/reset`). */
  readonly autoRefresh: () => boolean;
  /** Đồng hồ đơn điệu (ms) cho trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
  /** Gọi mỗi lần một lần làm mới đã xong và được ghi (thành công, lỗi hay cửa sổ rỗng): harness đếm `refreshes` (092 D-11). */
  readonly onRefreshed?: () => void;
}

/** Bản đếm của một người: chỉ tổng giây theo ngày (không worklog, khoá ticket, summary), hoặc lỗi đọc. */
type ShortDayCount = {
  /** Ngày VN lúc bắt đầu lần làm mới (cửa sổ tính theo ngày này). */
  readonly today: VnDate;
  readonly patRef: string;
  readonly window: ShortDayWindow | null;
  readonly readAtMs: number;
  /** 096 D-9: đã có worklog mới ghi lên Jira sau lần đọc này → không còn tươi (vẫn hiện kèm `refreshing` tới khi làm mới xong). */
  readonly stale?: true;
} & ({ readonly totals: Map<VnDate, number> } | { readonly failure: JiraReadFailureKind });

/** Kết quả một lần làm mới; `abandoned`: kết nối đổi hoặc đồng hồ lùi giữa chừng → không ghi bản đếm, không tín hiệu. */
type RefreshOutcome =
  | { readonly kind: "ok"; readonly totals: Map<VnDate, number> }
  | { readonly kind: "failure"; readonly failure: JiraReadFailureKind }
  | { readonly kind: "abandoned" };

/**
 * Bản đếm ngày thiếu theo người cho lời nhắc (092 D-3, D-4; ADR-0044 "Bổ sung 092"), giữ trong bộ nhớ tiến trình (mất khi khởi động lại).
 * - `statusOf` đồng bộ, không bao giờ chờ Jira: trả bản đếm còn tươi (ngày nghỉ đọc mới từ DB mỗi lần), hoặc khởi động MỘT lần làm mới
 *   ở nền cho người đó (các lần hỏi cùng lúc dùng chung) và trả bản đếm cũ cùng PAT kèm `refreshing: true`, không thì `counting`.
 * - Làm mới: đọc tuần tự từng khoảng của `windowChunksOf` bằng `ReadMyWorklogs.range` (không `signal` của request nào); khoảng lỗi → dừng,
 *   bản đếm lỗi (không giữ tổng một phần). Xong → tín hiệu `worklog-assistant.reminder` tới đúng người đó + một dòng `[jira] REMINDER_COUNT`.
 * - `record` vá tổng từ lần đọc thành công của trang ngày/lịch (không gọi Jira, không kéo dài hạn).
 * Bản đếm chỉ phục vụ lời nhắc, không bao giờ là nguồn của trang ngày hay lịch.
 */
export class ShortDayTracker {
  private readonly counts = new Map<number, ShortDayCount>();
  /** Lần làm mới đang chạy của từng người (đối tượng định danh lần chạy; `forgetAll` xoá → kết quả bị bỏ). */
  private readonly running = new Map<number, object>();

  constructor(private readonly deps: ShortDayTrackerDeps) {}

  statusOf(userId: number): ShortDayStatus {
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) {
      this.counts.delete(userId); // không giữ bản đếm của kết nối cũ
      return { state: credential.reason === "jira_url_not_set" ? "unset" : credential.reason };
    }
    const now = this.deps.clock.now();
    const today = vnDateOf(now);
    const window = shortDayWindowOf(vnDateOf(new Date(credential.link.linkedAt)), today);
    const isFresh = (c: ShortDayCount | undefined): boolean => c !== undefined && this.isFresh(c, credential, today, window, now.getTime());
    const current = this.counts.get(userId);
    if (current !== undefined && isFresh(current)) return this.statusFrom(userId, current, today, this.running.has(userId));

    if (this.deps.autoRefresh() && !this.running.has(userId)) this.startRefresh(credential, today, window);
    // Lần làm mới không gọi Jira (cửa sổ rỗng) xong ngay trong `startRefresh`: đọc lại bản đếm.
    const count = this.counts.get(userId);
    const refreshing = this.running.has(userId);
    if (count === undefined) return { state: "counting" };
    if (isFresh(count)) return this.statusFrom(userId, count, today, refreshing);
    return refreshing && count.patRef === credential.patRef ? this.statusFrom(userId, count, today, true) : { state: "counting" };
  }

  /**
   * Vá bản đếm (092 D-4) từ một lần đọc thành công: chỉ khi có bản đếm thành công cùng `today` và cùng PAT; ghi đè tổng của những ngày
   * nằm trong cửa sổ, không đổi `readAt`; có ngày đổi → tín hiệu tới người đó. Không có bản đếm phù hợp → bỏ qua. Không gọi Jira.
   */
  record(credential: Pick<JiraCredential, "userId" | "patRef">, today: VnDate, days: readonly DayTotal[]): void {
    const count = this.counts.get(credential.userId);
    if (count === undefined || !("totals" in count) || count.window === null || count.today !== today || count.patRef !== credential.patRef) return;
    let changed = false;
    for (const { date, totalSeconds } of days) {
      if (date < count.window.from || date > count.window.to || count.totals.get(date) === totalSeconds) continue;
      count.totals.set(date, totalSeconds);
      changed = true;
    }
    if (changed) this.deps.signals.signal([WORKLOG_REMINDER_TOPIC], { userId: credential.userId });
  }

  /**
   * 096 D-9: người này vừa log lên Jira → bản đếm thành cũ (lần hỏi sau làm mới) và bỏ kết quả của lần làm mới đang chạy (có thể đọc trước
   * lần ghi). Không gọi Jira, không phát tín hiệu.
   */
  invalidate(userId: number): void {
    const count = this.counts.get(userId);
    if (count !== undefined) this.counts.set(userId, { ...count, stale: true });
    this.running.delete(userId);
  }

  /** Xoá mọi bản đếm và bỏ kết quả của mọi lần làm mới đang chạy (harness `/__test__/reset`, 092 D-11). */
  forgetAll(): void {
    this.counts.clear();
    this.running.clear();
  }

  /** Còn tươi: cùng hôm nay, cùng PAT, cùng đầu cửa sổ (liên kết không đổi), tuổi trong `[0, 30 phút)` (đồng hồ lùi → cũ). */
  private isFresh(count: ShortDayCount, credential: JiraCredential, today: VnDate, window: ShortDayWindow | null, nowMs: number): boolean {
    const age = nowMs - count.readAtMs;
    return count.stale !== true && count.today === today && count.patRef === credential.patRef && (count.window?.from ?? null) === (window?.from ?? null) && age >= 0 && age < SHORT_DAY_COUNT_TTL_MS;
  }

  private statusFrom(userId: number, count: ShortDayCount, today: VnDate, refreshing: boolean): ShortDayStatus {
    if ("failure" in count) return { state: "error", kind: count.failure, refreshing };
    if (count.window === null) return { state: "ok", count: 0, from: null, to: null, readAt: null, refreshing };
    const daysOff = this.deps.dayOffs.listBetween(userId, count.window.from, count.window.to);
    return {
      state: "ok",
      count: shortDayCountOf(count.window, today, count.totals, daysOff),
      from: count.window.from,
      to: count.window.to,
      readAt: new Date(count.readAtMs).toISOString(),
      refreshing,
    };
  }

  private startRefresh(credential: JiraCredential, today: VnDate, window: ShortDayWindow | null): void {
    const run = {};
    this.running.set(credential.userId, run);
    void this.refresh(credential, today, window, run);
  }

  private async refresh(credential: JiraCredential, today: VnDate, window: ShortDayWindow | null, run: object): Promise<void> {
    const { userId } = credential;
    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    let reads = 0;
    let outcome: RefreshOutcome;
    try {
      outcome = { kind: "ok", totals: new Map() };
      for (const chunk of window === null ? [] : windowChunksOf(window)) {
        const result = await this.deps.readMyWorklogs.range(userId, chunk.from, chunk.to);
        if (result.ok) {
          reads += 1;
          for (const day of result.days) outcome.totals.set(day.date, day.totalSeconds);
        } else if (result.error === "jira_read_failed") {
          reads += 1;
          outcome = { kind: "failure", failure: result.read.kind };
          break;
        } else {
          outcome = { kind: "abandoned" }; // kết nối đổi (chưa đặt địa chỉ/chưa kết nối/cần nhập lại) hoặc đồng hồ lùi: không gọi Jira
          break;
        }
      }
    } catch {
      outcome = { kind: "failure", failure: "unreachable" }; // lỗi bất ngờ: không ném ra ngoài, không đếm một phần
    }
    if (this.running.get(userId) !== run) return; // đã bị `forgetAll` bỏ
    this.running.delete(userId);
    if (outcome.kind === "abandoned") {
      // Không ghi, không xoá bản đếm cũ (`statusOf` tự lọc theo today/PAT/cửa sổ), và KHÔNG phát tín hiệu: tín hiệu làm mọi tab đọc lại
      // ngay, lần đọc đó lại khởi động một lần làm mới → nếu nó cũng bị bỏ thì thành vòng lặp. Thứ làm lần làm mới bị bỏ (đổi kết nối,
      // đổi đồng hồ) tự phát tín hiệu của nó; còn lại tab đọc lại ở lần poll kế (tối đa một lần làm mới mỗi lần hỏi).
      this.deps.onRefreshed?.();
      return;
    }
    const readAtMs = this.deps.clock.now().getTime();
    const base = { today, patRef: credential.patRef, window, readAtMs };
    this.counts.set(userId, outcome.kind === "ok" ? { ...base, totals: outcome.totals } : { ...base, failure: outcome.failure });
    const result = outcome.kind === "failure" ? outcome.failure : window === null ? "empty" : "ok";
    this.deps.log(jiraLine.reminderCount(userId, result, reads, elapsed() - started, outcome.kind === "ok" && window !== null ? outcome.totals.size : undefined));
    this.deps.onRefreshed?.();
    this.deps.signals.signal([WORKLOG_REMINDER_TOPIC], { userId });
  }
}
