import {
  JIRA_WORKLOG_MAX_PAGES,
  JIRA_WORKLOG_PAGE_SIZE,
  type JiraIssueRead,
  type JiraUnreachableReason,
  type JiraWhoAmI,
  type JiraWorklog,
  type JiraWorklogDelete,
  type JiraWorklogEntryRead,
  type JiraWorklogRead,
  type JiraWorklogUpdate,
  type JiraWorklogWrite,
  type JqlWindow,
} from "../../../../shared/ports/jira-gateway.port.ts";
import { isRichAdf } from "./jira-adf.ts";
import { isJiraIssueKey } from "../../domain/jira-issue-key.ts";
import { isJiraWorklogId, jiraIssueSummaryOf } from "../../domain/jira-worklog.ts";
import { jiraMessagesOfText } from "../../domain/log-batch.ts";
import type { Sent } from "./jira-transport.ts";

/**
 * Bộ đọc response dùng chung cho mọi biến thể của `HttpJiraGateway` (088–096, ADR-0044; tách ra ở 102 D-1, ADR-0047, không đổi hành vi):
 * ánh xạ mã, kiểm toàn vẹn phân trang worklog, đọc ticket/worklog vừa tạo. Bộ đọc tác giả worklog do biến thể truyền vào.
 */

/** Thân của `search` (090 D-4, `fields=summary`, ≤ 50 ticket); dài hơn → `too_large`. Cloud: mỗi trang `search/jql`. */
export const JIRA_SEARCH_MAX_BODY_BYTES = 1024 * 1024;
/** Thân của một trang `issue/{key}/worklog` (090 D-4; ticket kiểu B có thể có hàng nghìn worklog ~1–2 KB); dài hơn → `too_large`. */
export const JIRA_WORKLOG_MAX_BODY_BYTES = 8 * 1024 * 1024;

const JQL_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * JQL cố định của `listWorklogs` (090 D-3), dựng từ cửa sổ đã kiểm; không nhận chuỗi JQL từ ngoài. Cửa sổ sai dạng (không dựng bằng
 * `jqlWindowOf`) → ném (lỗi lập trình), trước mọi request.
 */
export function worklogJqlOf(window: JqlWindow): string {
  if (!JQL_DATE.test(window.from) || !JQL_DATE.test(window.to)) throw new TypeError("cửa sổ JQL sai dạng"); // chỉ dựng bằng jqlWindowOf
  return `worklogAuthor = currentUser() AND worklogDate >= "${window.from}" AND worklogDate <= "${window.to}"`;
}

/** Khoá ticket vào đường dẫn: chỉ khoá đã qua `isJiraIssueKey` (khoá sai là lỗi lập trình → ném, không gửi request). */
export function issueKeySegment(key: string): string {
  if (!isJiraIssueKey(key)) throw new TypeError("khoá ticket sai dạng"); // chỉ nhận khoá đã qua isJiraIssueKey
  return encodeURIComponent(key);
}

/** Cách một endpoint diễn giải response: thân 2xx (≤ 64 KiB), thân quá lớn, mã khác 2xx (thân bị bỏ, không đọc), lỗi mạng. */
export type Classify<T> = { readonly ok: (text: string) => T; readonly status: (status: number) => T; readonly unreachable: (reason: JiraUnreachableReason) => T; readonly tooBig: T };

/** Kết quả của một request GET theo `Classify`. */
export function classifySent<T>(sent: Sent, classify: Classify<T>): T {
  if (sent.kind === "body") return classify.ok(sent.text);
  if (sent.kind === "too_big") return classify.tooBig;
  if (sent.kind === "status") return classify.status(sent.status);
  return classify.unreachable(sent.reason);
}

/** Mã khác 2xx của `myself` (089 D-2): 3xx → redirect, 401 → unauthorized, 403 → forbidden, còn lại http. */
export const whoAmIStatusOf = (status: number): JiraWhoAmI =>
  status >= 300 && status < 400 ? { kind: "redirect", status } : status === 401 ? { kind: "unauthorized" } : status === 403 ? { kind: "forbidden" } : { kind: "http", status };

/** Mã khác 2xx của đọc ticket (096 D-7): 3xx → redirect, 401, 403, 404 → not_found, còn lại http. */
export const issueReadStatusOf = (status: number): Exclude<JiraIssueRead, { readonly kind: "ok" }> =>
  status >= 300 && status < 400
    ? { kind: "redirect", status }
    : status === 401
      ? { kind: "unauthorized" }
      : status === 403
        ? { kind: "forbidden" }
        : status === 404
          ? { kind: "not_found" }
          : { kind: "http", status };

/** Lỗi đọc worklog không mang `requests` (được thêm ở cuối). */
export type WorklogFailure = Exclude<JiraWorklogRead, { readonly kind: "ok" }> extends infer F ? (F extends unknown ? Omit<F, "requests"> : never) : never;

export const parseJsonObject = (text: string): Record<string, unknown> | null => {
  try {
    const body: unknown = JSON.parse(text);
    return body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
export const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** Response không phải thân 2xx của request mang thông tin đăng nhập (090 D-4): 3xx → redirect, 401 → unauthorized, 403 → forbidden. */
export function worklogFailureOf(sent: Exclude<Sent, { readonly kind: "body" }>): WorklogFailure {
  if (sent.kind === "too_big") return { kind: "too_large" };
  if (sent.kind === "unreachable") return { kind: "unreachable", reason: sent.reason };
  const { status } = sent;
  if (status >= 300 && status < 400) return { kind: "redirect", status };
  if (status === 401) return { kind: "unauthorized" };
  if (status === 403) return { kind: "forbidden" };
  return { kind: "http", status };
}

export interface CandidateIssue {
  readonly key: string;
  readonly summary: string | null;
}

/** `summary` từ `fields` của một ticket (090 D-3, 096 D-7): sai/vắng → `null`. */
export function summaryOfFields(fields: unknown): string | null {
  const summary = fields !== null && typeof fields === "object" && !Array.isArray(fields) ? (fields as Record<string, unknown>)["summary"] : undefined;
  return jiraIssueSummaryOf(summary);
}

/** Một worklog từ JSON của biến thể (Server: `jiraWorklogOf`; Cloud: tác giả `accountId`). Sai → `null` (`not_jira`). */
export type WorklogParser = (raw: unknown, issueKey: string, issueSummary: string | null) => JiraWorklog | null;

/**
 * Thân 2xx của một trang `issue/{key}/worklog` (090 D-4): object có `total` (số nguyên ≥ 0), `worklogs` (mảng, mỗi phần tử qua `parse`);
 * `startAt` nếu có phải bằng `startAt` đã gửi (khác → `incomplete`: Jira bỏ qua phân trang). Một trang có nhiều worklog hơn chính `total`
 * của nó (kể cả `total` 0 với mảng không rỗng) → `not_jira`. Kiểm chéo giữa các trang (id trùng, `total` đổi, cộng dồn vượt `total`) nằm
 * ở `readIssueWorklogs`.
 */
export function worklogPageOf(
  text: string,
  startAt: number,
  issue: CandidateIssue,
  parse: WorklogParser,
): { readonly kind: "ok"; readonly total: number; readonly worklogs: readonly JiraWorklog[] } | WorklogFailure {
  const body = parseJsonObject(text);
  if (body === null || !isCount(body["total"]) || !Array.isArray(body["worklogs"])) return { kind: "not_jira" };
  if (body["worklogs"].length > body["total"]) return { kind: "not_jira" };
  if (body["startAt"] !== undefined) {
    if (!isCount(body["startAt"])) return { kind: "not_jira" };
    if (body["startAt"] !== startAt) return { kind: "incomplete" };
  }
  const worklogs: JiraWorklog[] = [];
  for (const raw of body["worklogs"] as unknown[]) {
    const w = parse(raw, issue.key, issue.summary);
    if (w === null) return { kind: "not_jira" };
    worklogs.push(w);
  }
  return { kind: "ok", total: body["total"], worklogs };
}

/**
 * Đọc tuần tự worklog của từng ticket ứng viên (090 D-3/D-4), phân trang theo `startAt`/`maxResults` qua `call` (một request đang chạy tại
 * một thời điểm). Lỗi ở bất kỳ request nào → dừng ngay. Mỗi ticket: id worklog trùng (trong hay giữa các trang), `total` đổi giữa các trang,
 * cộng dồn vượt `total`, hay trang rỗng trước khi đủ → `incomplete`; cần trang thứ 6 → `too_many_worklogs`.
 */
export async function readIssueWorklogs(
  issues: readonly CandidateIssue[],
  call: (path: string, maxBytes: number) => Promise<Sent>,
  pathOf: (issueKey: string, startAt: number) => string,
  parse: WorklogParser,
): Promise<{ readonly kind: "ok"; readonly worklogs: readonly JiraWorklog[] } | WorklogFailure> {
  const worklogs: JiraWorklog[] = [];
  for (const issue of issues) {
    // Không bao giờ sai tổng (D-4): Jira bỏ qua `startAt` mà không trả `startAt`, hay worklog thêm/xoá giữa hai trang → `incomplete`.
    const ids = new Set<string>();
    let total: number | null = null;
    for (let page = 0; ; page++) {
      if (page === JIRA_WORKLOG_MAX_PAGES) return { kind: "too_many_worklogs" };
      const r = await call(pathOf(issue.key, ids.size), JIRA_WORKLOG_MAX_BODY_BYTES);
      if (r.kind !== "body") return worklogFailureOf(r);
      const p = worklogPageOf(r.text, ids.size, issue, parse);
      if (p.kind !== "ok") return p;
      if (total !== null && p.total !== total) return { kind: "incomplete" }; // total đổi giữa các trang
      total = p.total;
      for (const w of p.worklogs) {
        if (ids.has(w.id)) return { kind: "incomplete" }; // trang lặp lại hoặc worklog dời chỗ
        ids.add(w.id);
        worklogs.push(w);
      }
      if (ids.size > total) return { kind: "incomplete" }; // các trang cộng lại vượt total
      if (ids.size === total) break;
      if (p.worklogs.length === 0) return { kind: "incomplete" }; // trang rỗng trước khi đủ total
    }
  }
  return { kind: "ok", worklogs };
}

/** Query của một trang worklog (090 D-4): `startAt` + `maxResults=1000`. */
export const worklogPageQuery = (startAt: number): string => `?startAt=${startAt}&maxResults=${JIRA_WORKLOG_PAGE_SIZE}`;

/** 2xx của `issue/<KEY>?fields=summary` (096 D-7): object có `key` đúng dạng → `ok` (summary sai/vắng → `null`); còn lại `not_jira`. */
export function issueOf(text: string): JiraIssueRead {
  const body = parseJsonObject(text);
  if (body === null || !isJiraIssueKey(body["key"])) return { kind: "not_jira" };
  return { kind: "ok", key: body["key"], summary: summaryOfFields(body["fields"]) };
}

/** 2xx của `POST issue/<KEY>/worklog` (096 D-7): thân qua `parse` → `created` (không giữ comment, `self`, `updateAuthor`); sai → `not_jira`. */
export function createdOf(text: string, key: string, parse: WorklogParser): JiraWorklogWrite {
  const w = parse(parseJsonObject(text), key, null);
  return w === null ? { kind: "not_jira" } : { kind: "created", worklog: { id: w.id, startedAt: w.startedAt, author: { key: w.author.key, name: w.author.name }, timeSpentSeconds: w.timeSpentSeconds } };
}

/** Mã khác 2xx của lần ghi (096 D-7): thông điệp Jira đã làm sạch từ thân lỗi (nếu đọc được). */
export function writeStatusOf(status: number, text: string | undefined): Exclude<JiraWorklogWrite, { readonly kind: "created" }> {
  if (status >= 300 && status < 400) return { kind: "redirect", status };
  if (status === 401) return { kind: "unauthorized" };
  if (status === 404) return { kind: "not_found" };
  const messages = jiraMessagesOfText(text ?? "");
  if (status === 400) return { kind: "rejected", status: 400, messages };
  if (status === 403) return { kind: "forbidden", messages };
  return { kind: "http", status, messages };
}

/** Kết quả của lần ghi từ một request đã gửi (096 D-7): 2xx qua `createdOf`, 2xx quá lớn → `not_jira`, còn lại theo mã. */
export function writeResultOf(sent: Sent, key: string, parse: WorklogParser): JiraWorklogWrite {
  if (sent.kind === "body") return createdOf(sent.text, key, parse);
  if (sent.kind === "too_big") return { kind: "not_jira" };
  if (sent.kind === "unreachable") return { kind: "unreachable", reason: sent.reason };
  return writeStatusOf(sent.status, sent.text);
}

// ---- 204: một worklog theo id ----

/** Thân của một worklog đọc hay sửa theo id (204 D-2): comment log tay có thể dài hơn 64 KiB; dài hơn 1 MiB → `not_jira`. */
export const JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES = 1024 * 1024;

/** Id worklog vào đường dẫn: chỉ chuỗi chữ số đã qua `isJiraWorklogId` (sai là lỗi lập trình → ném, không gửi request). */
export function worklogIdSegment(id: string): string {
  if (!isJiraWorklogId(id)) throw new TypeError("id worklog sai dạng");
  return id;
}

/** Query của lần sửa (204 D-2): đổi ngày không đụng ước lượng còn lại của ticket. */
export const WORKLOG_UPDATE_QUERY = "?adjustEstimate=leave";

/** Thân của lần sửa (204 D-2): đúng một khoá. */
export const worklogStartedBodyOf = (started: string): string => JSON.stringify({ started });

/** Thân 2xx là worklog đúng dạng và đúng `id` đã hỏi; sai → `null`. */
function entryOf(text: string, key: string, id: string, parse: WorklogParser): { readonly worklog: JiraWorklog; readonly restricted: boolean; readonly richComment: boolean } | null {
  const body = parseJsonObject(text);
  const worklog = body === null ? null : parse(body, key, null);
  if (body === null || worklog === null || worklog.id !== id) return null;
  return { worklog, restricted: body["visibility"] !== undefined && body["visibility"] !== null, richComment: isRichAdf(body["comment"]) };
}

/** Kết quả của `readWorklog` từ một request đã gửi. */
export function entryReadOf(sent: Sent, key: string, id: string, parse: WorklogParser): JiraWorklogEntryRead {
  return classifySent<JiraWorklogEntryRead>(sent, {
    ok: (text) => {
      const entry = entryOf(text, key, id, parse);
      return entry === null ? { kind: "not_jira" } : { kind: "ok", ...entry };
    },
    tooBig: { kind: "not_jira" },
    status: issueReadStatusOf,
    unreachable: (reason) => ({ kind: "unreachable", reason }),
  });
}

/** Kết quả của `updateWorklogStarted` từ một request đã gửi: 2xx không đọc được worklog → `not_jira` (không rõ đã sửa chưa). */
export function updateResultOf(sent: Sent, key: string, id: string, parse: WorklogParser): JiraWorklogUpdate {
  if (sent.kind === "body") {
    const entry = entryOf(sent.text, key, id, parse);
    return entry === null ? { kind: "not_jira" } : { kind: "updated", worklog: entry.worklog };
  }
  if (sent.kind === "too_big") return { kind: "not_jira" };
  if (sent.kind === "unreachable") return { kind: "unreachable", reason: sent.reason };
  return writeStatusOf(sent.status, sent.text);
}

// ---- 207: xoá một worklog ----

/** Query của lần xoá (207): ước lượng còn lại của ticket đổi ngược với lúc log, vì lần log (096) để Jira tự trừ (mặc định `auto`). */
export const WORKLOG_DELETE_QUERY = "?adjustEstimate=auto";

/** Kết quả của `deleteWorklog` từ một request đã gửi: chỉ 204 là đã xoá; 2xx khác là trang lạ (vd. proxy, đăng nhập) → `not_jira`. */
export function deleteResultOf(sent: Sent): JiraWorklogDelete {
  if (sent.kind === "body") return sent.status === 204 ? { kind: "deleted" } : { kind: "not_jira" };
  if (sent.kind === "too_big") return { kind: "not_jira" };
  if (sent.kind === "unreachable") return { kind: "unreachable", reason: sent.reason };
  return writeStatusOf(sent.status, sent.text);
}
