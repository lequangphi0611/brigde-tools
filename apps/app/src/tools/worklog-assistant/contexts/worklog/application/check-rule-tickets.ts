import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway } from "../../../shared/ports/jira-gateway.port.ts";
import { ruleTicketCheckPlan, type RuleTicketStatus } from "../domain/rule-ticket-check.ts";
import { ISSUE_READ_TIMEOUT_MS, readIssuesInOrder, ticketReadStopOf, type TicketReadStopDto } from "./jira-issue-check.ts";
import type { JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import type { RuleSetVersionReader } from "./rule-set-version-reader.port.ts";

/** Một ticket của bộ rule và trạng thái kiểm (093b D-3). Không summary, tác giả, URL hay bất kỳ phần nào của thân Jira. */
export interface RuleTicketDto {
  readonly key: string;
  readonly status: RuleTicketStatus;
}

/** Response `200` của `GET /rule-sets/:id/ticket-check?version=` (093b D-8): đúng bốn khoá này. */
export interface RuleTicketCheckDto {
  readonly ruleSetId: number;
  readonly version: number;
  readonly tickets: readonly RuleTicketDto[];
  readonly stopped: TicketReadStopDto | null;
}

export type CheckRuleTicketsResult =
  | { readonly ok: true; readonly check: RuleTicketCheckDto }
  | { readonly ok: false; readonly error: "not_found" }
  | { readonly ok: false; readonly error: "jira_url_not_set" | "not_connected" | "needs_reentry" };

export interface CheckRuleTicketsDeps {
  /** Phiên bản bộ rule của chính người gọi (099, adapter bọc Logging Rules ở composition root). */
  readonly ruleSets: Pick<RuleSetVersionReader, "of">;
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized">;
  readonly gateway: Pick<JiraGateway, "readIssue">;
  readonly unitOfWork: UnitOfWork;
  readonly log: (line: string) => void;
  /** Đồng hồ đơn điệu (ms) cho trường `ms` của dòng log; mặc định `performance.now`. */
  readonly elapsedMs?: () => number;
  /** Hạn tổng của các lần đọc (mặc định 30 giây); unit test truyền số nhỏ. */
  readonly deadlineMs?: number;
}

/**
 * Kiểm ticket của một phiên bản bộ rule trên Jira (093b D-4, `GET /rule-sets/:id/ticket-check?version=`): (1) đọc phiên bản qua
 * `RuleSetVersionReader.of` (chỉ bộ của chính `userId`) → không có: `not_found`, không đọc credentials; (2) không có ticket nào để đọc → trả
 * ngay, không đọc credentials, không gọi Jira, không log; (3) thông tin đăng nhập qua `JiraCredentials.forUser` → lỗi: mã 409; (4) đọc tuần
 * tự (một request tại một thời điểm, mỗi lần 10 giây, hạn tổng 30 giây cùng signal của request); 404/403 ghi theo ticket và đọc tiếp, lỗi
 * khác dừng (ticket đó và các ticket sau `unchecked`), 401 → `reportUnauthorized` + `needs_reentry`. Không ghi DB (trừ đánh dấu cần nhập lại),
 * không cache, không lưu kết quả. Xác thực truyền nguyên cho cổng: adapter chọn biến thể theo `JiraAuth` (ADR-0047), không có nhánh ở đây.
 * Một dòng `[jira] RULE_TICKET_CHECK` khi có ít nhất một lần đọc.
 */
export class CheckRuleTickets {
  constructor(private readonly deps: CheckRuleTicketsDeps) {}

  async check(userId: number, ruleSetId: number, version: number, opts: { readonly signal?: AbortSignal } = {}): Promise<CheckRuleTicketsResult> {
    const ruleSet = this.deps.unitOfWork.run(() => this.deps.ruleSets.of(userId, ruleSetId, version));
    if (ruleSet === null) return { ok: false, error: "not_found" };
    const plan = ruleTicketCheckPlan(ruleSet);
    const result = (statuses: ReadonlyMap<string, RuleTicketStatus>, stopped: TicketReadStopDto | null): CheckRuleTicketsResult => ({
      ok: true,
      check: { ruleSetId, version, tickets: plan.keys.map((key) => ({ key, status: statuses.get(key) ?? (plan.skipped.includes(key) ? "skipped" : "unchecked") })), stopped },
    });
    if (plan.toRead.length === 0) return result(new Map(), null);

    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };

    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const { settled, reads, failure } = await readIssuesInOrder(
      plan.toRead,
      (key, signal) => this.deps.gateway.readIssue(credential.baseUrl, credential.token, key, { timeoutMs: ISSUE_READ_TIMEOUT_MS, signal }),
      { deadlineMs: this.deps.deadlineMs, signal: opts.signal },
    );
    const statuses = new Map([...settled].map(([key, t]) => [key, t.status]));

    if (failure?.kind === "unauthorized") this.deps.credentials.reportUnauthorized(credential); // trước dòng log và trước khi trả về
    const count = (s: RuleTicketStatus): number => [...statuses.values()].filter((x) => x === s).length;
    const counts = { tickets: plan.keys.length, read: reads, ok: count("ok"), notFound: count("not_found"), forbidden: count("forbidden"), skipped: plan.skipped.length };
    if (reads > 0) this.deps.log(jiraLine.ruleTicketCheck(credential.userId, counts, failure?.kind ?? "ok", elapsed() - started));
    if (failure?.kind === "unauthorized") return { ok: false, error: "needs_reentry" };
    return result(statuses, failure === null ? null : ticketReadStopOf(failure));
  }
}
