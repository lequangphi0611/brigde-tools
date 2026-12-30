import type { JiraGateway } from "../../../shared/ports/jira-gateway.port.ts";
import { ticketTitleKeysOf } from "../domain/ticket-title.ts";
import { ISSUE_READ_TIMEOUT_MS, readIssuesInOrder, ticketReadStopOf, type SettledTicketRead, type TicketReadStopDto } from "./jira-issue-check.ts";
import type { JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import type { JiraReadCache } from "./jira-read-cache.ts";

/**
 * Title của một ticket (201). `not_found` = không tồn tại **hoặc** không có quyền xem (Jira không phân biệt); `unchecked` = chưa đọc được,
 * không bao giờ có nghĩa là không tồn tại. `summary` khác `null` chỉ khi `ok`; `ok` mà `null` = Jira không trả title đúng dạng.
 */
export interface TicketTitleDto {
  readonly key: string;
  readonly status: SettledTicketRead["status"] | "unchecked";
  readonly summary: string | null;
}

/** Response `200` của `GET /ticket-titles?keys=` (201): đủ mọi khoá đã hỏi, đúng thứ tự hỏi. */
export interface TicketTitlesDto {
  readonly tickets: readonly TicketTitleDto[];
  readonly stopped: TicketReadStopDto | null;
}

export type ReadTicketTitlesResult =
  | { readonly ok: true; readonly titles: TicketTitlesDto }
  | { readonly ok: false; readonly error: "invalid_input" | "jira_url_not_set" | "not_connected" | "needs_reentry" };

export interface ReadTicketTitlesDeps {
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized">;
  readonly gateway: Pick<JiraGateway, "readIssue">;
  readonly log: (line: string) => void;
  /** (205) Nhớ trạng thái ticket vừa đọc cho phần nhìn trước tự log. */
  readonly cache?: Pick<JiraReadCache, "recordTickets">;
  /** Đồng hồ đơn điệu (ms) cho trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
  /** Hạn tổng của các lần đọc (mặc định 30 giây); unit test truyền số nhỏ. */
  readonly deadlineMs?: number;
}

/**
 * Đọc title ticket cho bảng nháp (201, `GET /ticket-titles?keys=`), tách khỏi việc đọc nháp nên bảng không bao giờ chờ Jira: (1) kiểm khoá;
 * (2) thông tin đăng nhập của chính người gọi; (3) đọc tuần tự như 093b (`readIssuesInOrder`): 404/403 là kết quả của ticket đó, lỗi khác
 * dừng và **giữ phần đã đọc**, 401 → `reportUnauthorized` + `needs_reentry`. Chỉ đọc: không đụng nháp, không lưu title (205: chỉ trạng thái ticket được nhớ vài phút cho phần nhìn trước). Một dòng
 * `[jira] TICKET_TITLES` khi có ít nhất một lần đọc.
 */
export class ReadTicketTitles {
  constructor(private readonly deps: ReadTicketTitlesDeps) {}

  async read(userId: number, rawKeys: readonly string[], opts: { readonly signal?: AbortSignal } = {}): Promise<ReadTicketTitlesResult> {
    const keys = ticketTitleKeysOf(rawKeys);
    if (keys === null) return { ok: false, error: "invalid_input" };
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };

    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const { settled, reads, failure } = await readIssuesInOrder(
      keys,
      (key, signal) => this.deps.gateway.readIssue(credential.baseUrl, credential.token, key, { timeoutMs: ISSUE_READ_TIMEOUT_MS, signal }),
      { deadlineMs: this.deps.deadlineMs, signal: opts.signal },
    );

    if (failure?.kind === "unauthorized") this.deps.credentials.reportUnauthorized(credential); // trước dòng log và trước khi trả về
    this.deps.cache?.recordTickets(credential, new Map([...settled].map(([key, t]) => [key, t.status])));
    const count = (s: SettledTicketRead["status"]): number => [...settled.values()].filter((t) => t.status === s).length;
    const counts = { tickets: keys.length, read: reads, ok: count("ok"), notFound: count("not_found"), forbidden: count("forbidden") };
    if (reads > 0) this.deps.log(jiraLine.ticketTitles(credential.userId, counts, failure?.kind ?? "ok", elapsed() - started));
    if (failure?.kind === "unauthorized") return { ok: false, error: "needs_reentry" };
    return {
      ok: true,
      titles: {
        tickets: keys.map((key) => ({ key, status: settled.get(key)?.status ?? "unchecked", summary: settled.get(key)?.summary ?? null })),
        stopped: failure === null ? null : ticketReadStopOf(failure),
      },
    };
  }
}
