import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { JiraGateway, JiraUnreachableReason, JiraWorklogRead, JqlWindow } from "../../../shared/ports/jira-gateway.port.ts";
import { jiraBrowseUrlOf } from "../domain/jira-issue-key.ts";
import { dayTotalsOf, myWorklogsOf } from "../domain/my-worklogs.ts";
import { jqlWindowOf, parseVnDate, vnDateOf, vnDateRangeOf, vnTimeOf, type VnDate } from "../domain/vn-date.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import type { JiraReadCache } from "./jira-read-cache.ts";

/** Hạn tổng của một lần đọc worklog (090 D-3, Câu hỏi 6); mỗi request còn bị adapter giới hạn 10 giây. */
export const JIRA_WORKLOG_READ_TIMEOUT_MS = 30_000;

/** Một worklog của chính người dùng gửi trình duyệt (090 D-5, D-6). Không có tác giả. `issueUrl` là chỗ duy nhất có địa chỉ Jira. */
export interface MyWorklog {
  readonly id: string;
  readonly issueKey: string;
  readonly issueSummary: string | null;
  /** ISO UTC. */
  readonly startedAt: string;
  /** `HH:mm` giờ VN, server tính. */
  readonly startTime: string;
  readonly timeSpentSeconds: number;
  /** `<địa chỉ Jira>/browse/<KEY>`. */
  readonly issueUrl: string;
  /** (113 D-3) Description worklog (`JiraWorklog.comment`): chữ thuần đã chuẩn hoá; không có → `null` (HTTP bỏ khoá). */
  readonly description: string | null;
}

/** Tổng giờ và worklog của một ngày VN (090 D-5). */
export interface MyWorklogDay {
  readonly date: VnDate;
  readonly totalSeconds: number;
  readonly worklogs: readonly MyWorklog[];
}

/** Response `GET /api/worklog-assistant/worklogs` (090 D-6). */
export interface MyWorklogDayDto extends MyWorklogDay {
  /** Hôm nay theo giờ VN của server. */
  readonly today: VnDate;
  /** ISO UTC lúc đọc xong. */
  readonly readAt: string;
  /** `HH:mm` giờ VN của `readAt`. */
  readonly readTime: string;
}

/** Lỗi đọc Jira gửi trình duyệt (090 D-6): không `requests`; `redirect` không kèm mã (như 088/089). */
export type JiraReadFailureDto =
  | { readonly kind: "unauthorized" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "redirect" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "too_large" }
  | { readonly kind: "too_many_issues" }
  | { readonly kind: "too_many_worklogs" }
  | { readonly kind: "incomplete" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Lỗi chung của `day`/`range`. */
export type ReadMyWorklogsFailure =
  | { readonly ok: false; readonly error: "invalid_date"; readonly today: VnDate }
  | { readonly ok: false; readonly error: "jira_url_not_set" | "not_connected" | "needs_reentry" }
  | { readonly ok: false; readonly error: "jira_read_failed"; readonly read: JiraReadFailureDto };

export type ReadMyWorklogsResult =
  | { readonly ok: true; readonly today: VnDate; readonly readAt: string; readonly readTime: string; readonly days: readonly MyWorklogDay[] }
  | ReadMyWorklogsFailure;

export type ReadMyWorklogDayResult = { readonly ok: true; readonly day: MyWorklogDayDto } | ReadMyWorklogsFailure;

/** Tổng giây của một ngày VN từ một lần đọc thành công (092 D-4). */
export interface DayTotal {
  readonly date: VnDate;
  readonly totalSeconds: number;
}

export interface ReadMyWorklogsDeps {
  readonly credentials: JiraCredentials;
  readonly gateway: JiraGateway;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Đồng hồ đơn điệu (ms) cho trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
  /**
   * (092 D-4) Gọi đồng bộ sau mỗi lần đọc THÀNH CÔNG (cả `day` lẫn `range`), trước khi trả kết quả: credential đã dùng, hôm nay của lần
   * đọc và tổng giây của mọi ngày trong khoảng. Không gọi khi lỗi. Composition root nối vào `ShortDayTracker.record` (vá bản đếm ngày
   * thiếu, không gọi Jira). Lỗi của hàm này không làm hỏng lần đọc.
   */
  readonly onDayTotals?: (credential: JiraCredential, today: VnDate, days: readonly DayTotal[]) => void;
  /** (205) Nhớ worklog vừa đọc cho phần nhìn trước tự log. Chỉ được ghi vào từ đây, không bao giờ thay cho lần đọc. */
  readonly cache?: Pick<JiraReadCache, "epochOf" | "recordDays">;
}

function failureDtoOf(read: Exclude<JiraWorklogRead, { readonly kind: "ok" }>): JiraReadFailureDto {
  switch (read.kind) {
    case "http":
      return { kind: "http", status: read.status };
    case "unreachable":
      return { kind: "unreachable", reason: read.reason };
    default:
      return { kind: read.kind };
  }
}

/**
 * Đọc worklog của chính mình theo ngày VN (090 D-5): (1) hôm nay = ngày VN của `Clock`; (2) kiểm ngày (`invalid_date`, không gọi Jira);
 * (3) PAT qua `JiraCredentials.forUser` (chưa đặt địa chỉ / chưa kết nối / cần nhập lại → không gọi Jira); (4) một lần `listWorklogs` tới
 * đúng địa chỉ đã gắn, cửa sổ `jqlWindowOf`, hạn tổng 30 giây, signal của request; (5) 401 → `reportUnauthorized` (PAT `jira_rejected`),
 * lỗi khác không đổi kết nối, không bao giờ trả tổng một phần; (6) lọc worklog của mình + tổng theo ngày; (7) một dòng
 * `[jira] WORKLOG_READ` mỗi lần gọi Jira. Không lưu; luôn đọc Jira. Đọc xong thì nạp
 * `JiraReadCache` cho phần nhìn trước tự log (205).
 */
export class ReadMyWorklogs {
  constructor(private readonly deps: ReadMyWorklogsDeps) {}

  /** Một ngày (HTTP 090): `rawDate` vắng → hôm nay. */
  async day(userId: number, rawDate: string | undefined, opts: { readonly signal?: AbortSignal } = {}): Promise<ReadMyWorklogDayResult> {
    const today = vnDateOf(this.deps.clock.now());
    const date = rawDate === undefined ? today : parseVnDate(rawDate);
    if (date === null) return { ok: false, error: "invalid_date", today };
    const result = await this.read(userId, date, date, today, opts.signal);
    if (!result.ok) return result;
    const [day] = result.days;
    if (day === undefined) throw new Error("khoảng một ngày phải có đúng một ngày"); // bất biến của dayTotalsOf
    return { ok: true, day: { date: day.date, today: result.today, readAt: result.readAt, readTime: result.readTime, totalSeconds: day.totalSeconds, worklogs: day.worklogs } };
  }

  /** Khoảng 1–31 ngày liên tiếp, không sau hôm nay (091 dùng lại). */
  async range(userId: number, rawFrom: string, rawTo: string, opts: { readonly signal?: AbortSignal } = {}): Promise<ReadMyWorklogsResult> {
    const today = vnDateOf(this.deps.clock.now());
    const from = parseVnDate(rawFrom);
    const to = parseVnDate(rawTo);
    if (from === null || to === null) return { ok: false, error: "invalid_date", today };
    return this.read(userId, from, to, today, opts.signal);
  }

  private async read(userId: number, from: VnDate, to: VnDate, today: VnDate, signal: AbortSignal | undefined): Promise<ReadMyWorklogsResult> {
    const range = vnDateRangeOf(from, to, today);
    if (range === null) return { ok: false, error: "invalid_date", today };
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };

    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const epoch = this.deps.cache?.epochOf(userId) ?? 0;
    const read = await this.listWorklogs(credential, jqlWindowOf(range.from, range.to), signal);
    const ms = elapsed() - started;
    const days = dayTotalsOf(read.kind === "ok" ? myWorklogsOf(read.worklogs, credential.link, range) : [], range);
    const mine = days.reduce((n, d) => n + d.worklogs.length, 0);
    if (read.kind === "unauthorized") this.deps.credentials.reportUnauthorized(credential); // trước dòng log và trước khi trả về
    this.deps.log(jiraLine.worklogRead(userId, days.length, read, ms, mine));
    if (read.kind !== "ok") return { ok: false, error: "jira_read_failed", read: failureDtoOf(read) };
    this.reportDayTotals(credential, today, days);
    this.deps.cache?.recordDays(credential, epoch, days);

    const readAt = this.deps.clock.now();
    return {
      ok: true,
      today,
      readAt: readAt.toISOString(),
      readTime: vnTimeOf(readAt),
      days: days.map((d) => ({
        date: d.date,
        totalSeconds: d.totalSeconds,
        worklogs: d.worklogs.map((w) => ({
          id: w.id,
          issueKey: w.issueKey,
          issueSummary: w.issueSummary,
          startedAt: w.startedAt,
          startTime: vnTimeOf(new Date(w.startedAt)),
          timeSpentSeconds: w.timeSpentSeconds,
          issueUrl: jiraBrowseUrlOf(credential.baseUrl, w.issueKey),
          description: w.comment,
        })),
      })),
    };
  }

  private reportDayTotals(credential: JiraCredential, today: VnDate, days: readonly { readonly date: VnDate; readonly totalSeconds: number }[]): void {
    if (this.deps.onDayTotals === undefined) return;
    try {
      this.deps.onDayTotals(credential, today, days.map((d) => ({ date: d.date, totalSeconds: d.totalSeconds })));
    } catch {
      // Vá bản đếm nhắc chỉ là phụ (092 D-4): không bao giờ làm hỏng lần đọc của trang.
    }
  }

  private async listWorklogs(credential: JiraCredential, window: JqlWindow, signal: AbortSignal | undefined): Promise<JiraWorklogRead> {
    try {
      return await this.deps.gateway.listWorklogs(credential.baseUrl, credential.token, window, { timeoutMs: JIRA_WORKLOG_READ_TIMEOUT_MS, ...(signal ? { signal } : {}) });
    } catch {
      return { kind: "unreachable", reason: "network", requests: 0 }; // message có thể chứa token/địa chỉ: không đi tiếp
    }
  }
}
