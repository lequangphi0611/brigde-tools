import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway, JiraIssueRead, JiraUnreachableReason } from "../../../shared/ports/jira-gateway.port.ts";
import { ruleTicketCheckPlan, ruleTicketStatusOf, type RuleTicketStatus } from "../domain/rule-ticket-check.ts";
import { ISSUE_CHECK_TIMEOUT_MS, ISSUE_READ_TIMEOUT_MS } from "./jira-issue-check.ts";
import type { JiraCredential, JiraCredentials } from "./jira-credentials.ts";
import { jiraLine } from "./jira-line.ts";
import type { RuleSetVersionReader } from "./rule-set-version-reader.port.ts";

/** Một ticket của bộ rule và trạng thái kiểm (093b D-3). Không summary, tác giả, URL hay bất kỳ phần nào của thân Jira. */
export interface RuleTicketDto {
  readonly key: string;
  readonly status: RuleTicketStatus;
}

/** Lý do việc kiểm dừng giữa chừng (093b D-8): lỗi gọi Jira không phải 404/403/401. `redirect` không kèm mã. */
export type RuleTicketStopDto =
  | { readonly kind: "redirect" | "not_jira" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Response `200` của `GET /rule-sets/:id/ticket-check?version=` (093b D-8): đúng bốn khoá này. */
export interface RuleTicketCheckDto {
  readonly ruleSetId: number;
  readonly version: number;
  readonly tickets: readonly RuleTicketDto[];
  readonly stopped: RuleTicketStopDto | null;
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

/** Lỗi gọi Jira làm dừng việc kiểm → `stopped` gửi trình duyệt (không bao giờ là 404/403/401: các mã đó không dừng hoặc thành 409). */
function stoppedOf(read: JiraIssueRead): RuleTicketStopDto {
  switch (read.kind) {
    case "http":
      return { kind: "http", status: read.status };
    case "unreachable":
      return { kind: "unreachable", reason: read.reason };
    case "redirect":
      return { kind: "redirect" };
    default:
      return { kind: "not_jira" };
  }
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
    const statuses = new Map<string, RuleTicketStatus>();
    const result = (stopped: RuleTicketStopDto | null): CheckRuleTicketsResult => ({
      ok: true,
      check: { ruleSetId, version, tickets: plan.keys.map((key) => ({ key, status: statuses.get(key) ?? (plan.skipped.includes(key) ? "skipped" : "unchecked") })), stopped },
    });
    if (plan.toRead.length === 0) return result(null);

    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };

    const elapsed = this.deps.elapsedMs ?? (() => performance.now());
    const started = elapsed();
    const deadline = AbortSignal.timeout(this.deps.deadlineMs ?? ISSUE_CHECK_TIMEOUT_MS);
    const overall = opts.signal ? AbortSignal.any([deadline, opts.signal]) : deadline;
    let reads = 0;
    let failure: JiraIssueRead | null = null;
    for (const key of plan.toRead) {
      let read: JiraIssueRead;
      if (overall.aborted) read = { kind: "unreachable", reason: "timeout" };
      else {
        reads += 1;
        read = await this.readIssue(credential, key, overall);
      }
      const status = ruleTicketStatusOf(read);
      if (status === "stop") {
        failure = read;
        break;
      }
      statuses.set(key, status);
    }

    if (failure?.kind === "unauthorized") this.deps.credentials.reportUnauthorized(credential); // trước dòng log và trước khi trả về
    const count = (s: RuleTicketStatus): number => [...statuses.values()].filter((x) => x === s).length;
    const counts = { tickets: plan.keys.length, read: reads, ok: count("ok"), notFound: count("not_found"), forbidden: count("forbidden"), skipped: plan.skipped.length };
    if (reads > 0) this.deps.log(jiraLine.ruleTicketCheck(credential.userId, counts, failure?.kind ?? "ok", elapsed() - started));
    if (failure?.kind === "unauthorized") return { ok: false, error: "needs_reentry" };
    return result(failure === null ? null : stoppedOf(failure));
  }

  private async readIssue(credential: JiraCredential, key: string, signal: AbortSignal): Promise<JiraIssueRead> {
    try {
      return await this.deps.gateway.readIssue(credential.baseUrl, credential.token, key, { timeoutMs: ISSUE_READ_TIMEOUT_MS, signal });
    } catch {
      return { kind: "unreachable", reason: "network" }; // message có thể chứa token/địa chỉ: không đi tiếp
    }
  }
}
