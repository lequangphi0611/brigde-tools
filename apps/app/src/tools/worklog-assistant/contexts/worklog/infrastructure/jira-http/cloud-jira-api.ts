import {
  JIRA_WORKLOG_MAX_ISSUES,
  type JiraCallOptions,
  type JiraCloudAuth,
  type JiraIssueRead,
  type JiraWhoAmI,
  type JiraWorklog,
  type JiraWorklogDelete,
  type JiraWorklogEntryRead,
  type JiraWorklogRead,
  type JiraWorklogStarted,
  type JiraWorklogUpdate,
  type JiraWorklogWrite,
  type JqlWindow,
  type WorklogWriteRequest,
} from "../../../../shared/ports/jira-gateway.port.ts";
import { cloudIdentityOf } from "../../domain/jira-identity.ts";
import { isJiraIssueKey } from "../../domain/jira-issue-key.ts";
import { cloudWorklogOf } from "../../domain/jira-worklog.ts";
import {
  type CandidateIssue,
  classifySent,
  deleteResultOf,
  entryReadOf,
  issueKeySegment,
  issueOf,
  issueReadStatusOf,
  JIRA_SEARCH_MAX_BODY_BYTES,
  JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES,
  parseJsonObject,
  readIssueWorklogs,
  summaryOfFields,
  updateResultOf,
  whoAmIStatusOf,
  WORKLOG_DELETE_QUERY,
  WORKLOG_UPDATE_QUERY,
  type WorklogFailure,
  worklogFailureOf,
  worklogIdSegment,
  worklogJqlOf,
  worklogPageQuery,
  worklogStartedBodyOf,
  writeResultOf,
} from "./jira-responses.ts";
import { adfDocOf, withPlainTextComment } from "./jira-adf.ts";
import { callSignalOf, JIRA_MAX_BODY_BYTES, readSessionOf, type Sent, type SendHeaders, type SendRequest } from "./jira-transport.ts";

/**
 * Biến thể Jira Cloud của `HttpJiraGateway` (102 D-7, ADR-0047), tự chứa: REST v3, `Authorization: Basic base64(utf8("<email>:<apiToken>"))`,
 * `POST /rest/api/3/search/jql` phân trang `nextPageToken`/`isLast`, tác giả `accountId`, comment worklog ADF. Đi qua vận chuyển dùng chung
 * (`jira-transport.ts`): cùng rào an toàn với Server (không theo chuyển hướng, không thử lại, timeout, trần thân, kết quả chỉ mang mã).
 * Chỉ `HttpJiraGateway` gọi các hàm ở đây.
 */

const MYSELF_PATH = "/rest/api/3/myself";
const SEARCH_JQL_PATH = "/rest/api/3/search/jql";
const issuePath = (key: string): string => `/rest/api/3/issue/${issueKeySegment(key)}`;

/** Trần số trang `search/jql` của một lần đọc (102 D-7, phòng vệ); cần trang thứ 52 → `incomplete`. */
export const JIRA_CLOUD_SEARCH_MAX_PAGES = 51;
/** Độ dài tối đa của `nextPageToken` nhận được (102 D-7); dài hơn hay sai kiểu → `not_jira`. */
export const JIRA_CLOUD_PAGE_TOKEN_MAX_LENGTH = 4096;

/** Gửi một request tới địa chỉ đã gắn (vận chuyển dùng chung, `HttpJiraGateway` buộc `baseUrl` và `fetch`). */
export type CloudSend = (path: string, extra: SendHeaders, signal: AbortSignal, maxBytes: number, request?: SendRequest) => Promise<Sent>;

/** Header `Authorization` của Cloud (102 D-7): `Basic ` + base64 của UTF-8 `"<email>:<apiToken>"` (email đã cấm `:`). Không bao giờ log. */
export function basicAuthorizationOf(auth: JiraCloudAuth): string {
  return `Basic ${Buffer.from(`${auth.email}:${auth.apiToken}`, "utf8").toString("base64")}`;
}

/** Thân `POST …/worklog` Cloud (102 D-7): **đúng ba khoá** `comment` (ADF), `started`, `timeSpentSeconds` dựng từ ba trường của yêu cầu. */
export function cloudWorklogWriteBodyOf(request: WorklogWriteRequest): string {
  return JSON.stringify({ comment: adfDocOf(request.comment), started: request.started, timeSpentSeconds: request.timeSpentSeconds });
}

/** 2xx của `myself` Cloud: object có `accountId` đúng dạng → `ok` (`key = name = accountId`); còn lại `not_jira`. */
function myselfOf(text: string): JiraWhoAmI {
  const body = parseJsonObject(text);
  const identity = body === null ? null : cloudIdentityOf(body);
  return identity ? { kind: "ok", identity } : { kind: "not_jira" };
}

/** `GET /rest/api/3/myself`, Basic (102 D-7). Đúng một request, thân ≤ 64 KiB. */
export async function cloudWhoAmI(send: CloudSend, auth: JiraCloudAuth, opts: JiraCallOptions): Promise<JiraWhoAmI> {
  const sent = await send(MYSELF_PATH, { authorization: basicAuthorizationOf(auth) }, callSignalOf(opts), JIRA_MAX_BODY_BYTES);
  return classifySent(sent, { ok: myselfOf, tooBig: { kind: "not_jira" }, status: whoAmIStatusOf, unreachable: (reason) => ({ kind: "unreachable", reason }) });
}

interface SearchPage {
  readonly kind: "ok";
  readonly issues: readonly CandidateIssue[];
  readonly nextPageToken: string | null;
  readonly isLast: boolean | null;
}

/**
 * Thân 2xx của một trang `search/jql` (102 D-7): object có `issues` (mảng, mỗi phần tử object có `key` qua `isJiraIssueKey`);
 * `nextPageToken` nếu có (không `undefined`/`null`) là chuỗi 1–4096 ký tự; `isLast` nếu có là boolean. Sai → `not_jira`. Khoá trùng trong một
 * trang được kiểm cùng các trang khác ở `cloudSearch`.
 */
function searchPageOf(text: string): SearchPage | WorklogFailure {
  const body = parseJsonObject(text);
  if (body === null || !Array.isArray(body["issues"])) return { kind: "not_jira" };
  const token = body["nextPageToken"] ?? null;
  if (token !== null && (typeof token !== "string" || token.length === 0 || token.length > JIRA_CLOUD_PAGE_TOKEN_MAX_LENGTH)) return { kind: "not_jira" };
  const isLast = body["isLast"] ?? null;
  if (isLast !== null && typeof isLast !== "boolean") return { kind: "not_jira" };
  const issues: CandidateIssue[] = [];
  for (const item of body["issues"] as unknown[]) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return { kind: "not_jira" };
    const { key, fields } = item as Record<string, unknown>;
    if (!isJiraIssueKey(key)) return { kind: "not_jira" };
    issues.push({ key, summary: summaryOfFields(fields) });
  }
  return { kind: "ok", issues, nextPageToken: token, isLast };
}

/**
 * Ticket ứng viên qua `POST /rest/api/3/search/jql` (102 D-7): thân đúng `{ jql, fields: ["summary"], maxResults: 50 }`, từ trang 2 thêm
 * `nextPageToken`. Đi tiếp khi có `nextPageToken` và `isLast !== true`. Khoá khác nhau cộng dồn > 50 → `too_many_issues` ngay (không request
 * nào nữa); `isLast === false` mà không có token, trang rỗng mà còn trang sau, token lặp lại, khoá trùng giữa/trong trang, hay cần trang thứ
 * 52 → `incomplete`.
 */
async function cloudSearch(call: (path: string, maxBytes: number, request: SendRequest) => Promise<Sent>, jql: string): Promise<{ readonly kind: "ok"; readonly issues: readonly CandidateIssue[] } | WorklogFailure> {
  const issues: CandidateIssue[] = [];
  const keys = new Set<string>();
  const tokens = new Set<string>();
  let nextPageToken: string | null = null;
  for (let page = 0; ; page++) {
    if (page === JIRA_CLOUD_SEARCH_MAX_PAGES) return { kind: "incomplete" };
    const body = { jql, fields: ["summary"], maxResults: JIRA_WORKLOG_MAX_ISSUES, ...(nextPageToken !== null ? { nextPageToken } : {}) };
    const sent = await call(SEARCH_JQL_PATH, JIRA_SEARCH_MAX_BODY_BYTES, { method: "POST", json: JSON.stringify(body) });
    if (sent.kind !== "body") return worklogFailureOf(sent);
    const p = searchPageOf(sent.text);
    if (p.kind !== "ok") return p;
    for (const issue of p.issues) {
      if (keys.has(issue.key)) return { kind: "incomplete" }; // Jira lặp ticket giữa hai trang: không bao giờ đếm trùng
      keys.add(issue.key);
      issues.push(issue);
    }
    if (keys.size > JIRA_WORKLOG_MAX_ISSUES) return { kind: "too_many_issues" };
    if (p.isLast === false && p.nextPageToken === null) return { kind: "incomplete" };
    if (p.nextPageToken === null || p.isLast === true) return { kind: "ok", issues };
    if (p.issues.length === 0) return { kind: "incomplete" }; // trang rỗng mà còn trang sau
    if (tokens.has(p.nextPageToken)) return { kind: "incomplete" }; // token lặp lại: Jira không tiến
    tokens.add(p.nextPageToken);
    nextPageToken = p.nextPageToken;
  }
}

/**
 * `listWorklogs` Cloud (102 D-7): `cloudSearch` rồi tuần tự `GET /rest/api/3/issue/<key>/worklog?startAt&maxResults=1000` từng ticket, cùng
 * kiểm toàn vẹn và giới hạn của Server (090 D-4), tác giả qua `accountId`. Hạn tổng `opts.timeoutMs`, mỗi request ≤ `perRequestMs`. Lỗi ở
 * bất kỳ request nào → cả lần đọc lỗi; không thử lại. `requests` đếm mọi request đã gửi. (113 D-2) `comment` ADF → chữ (`adfPlainTextOf`)
 * trước `cloudWorklogOf`; comment sai dạng chỉ cho `comment: null`.
 */
export async function cloudListWorklogs(send: CloudSend, auth: JiraCloudAuth, window: JqlWindow, opts: JiraCallOptions, perRequestMs: number): Promise<JiraWorklogRead> {
  const jql = worklogJqlOf(window);
  const session = readSessionOf(send, basicAuthorizationOf(auth), opts, perRequestMs);
  const done = (r: WorklogFailure | { readonly kind: "ok"; readonly issues: number; readonly worklogs: readonly JiraWorklog[] }): JiraWorklogRead => ({ ...r, requests: session.requests() });
  const search = await cloudSearch((path, maxBytes, request) => session.call(path, maxBytes, request), jql);
  if (search.kind !== "ok") return done(search);
  const read = await readIssueWorklogs(search.issues, (path, maxBytes) => session.call(path, maxBytes), (key, startAt) => `/rest/api/3/issue/${key}/worklog${worklogPageQuery(startAt)}`, cloudListedWorklogOf);
  if (read.kind !== "ok") return done(read);
  return done({ kind: "ok", issues: search.issues.length, worklogs: read.worklogs });
}

/** Một worklog của `issue/<key>/worklog` Cloud (113 D-2): comment ADF → chữ rồi `cloudWorklogOf`. */
const cloudListedWorklogOf = (raw: unknown, issueKey: string, issueSummary: string | null): JiraWorklog | null =>
  cloudWorklogOf(withPlainTextComment(raw), issueKey, issueSummary);

/** `GET /rest/api/3/issue/<KEY>?fields=summary`, Basic (102 D-7). Khoá sai dạng → ném đồng bộ (lỗi lập trình), không gửi request. */
export function cloudReadIssue(send: CloudSend, auth: JiraCloudAuth, key: string, opts: JiraCallOptions): Promise<JiraIssueRead> {
  const path = `${issuePath(key)}?fields=summary`;
  return send(path, { authorization: basicAuthorizationOf(auth) }, callSignalOf(opts), JIRA_MAX_BODY_BYTES).then((sent) =>
    classifySent(sent, { ok: issueOf, tooBig: { kind: "not_jira" }, status: issueReadStatusOf, unreachable: (reason) => ({ kind: "unreachable", reason }) }),
  );
}

/**
 * `POST /rest/api/3/issue/<KEY>/worklog`, Basic (102 D-7): thân đúng ba khoá, comment ADF (`adfDocOf`), không query, không `author`.
 * Không thử lại trong mọi trường hợp; thân response ≤ 64 KiB; tác giả của worklog vừa tạo qua `accountId`.
 */
export async function cloudAddWorklog(send: CloudSend, auth: JiraCloudAuth, key: string, request: WorklogWriteRequest, opts: JiraCallOptions): Promise<JiraWorklogWrite> {
  const path = `${issuePath(key)}/worklog`;
  const sent = await send(path, { authorization: basicAuthorizationOf(auth) }, callSignalOf(opts), JIRA_MAX_BODY_BYTES, { method: "POST", json: cloudWorklogWriteBodyOf(request) });
  return writeResultOf(sent, key, cloudWorklogOf);
}

/** `GET /rest/api/3/issue/<KEY>/worklog/<ID>`, Basic (204 D-2); tác giả `accountId`, comment ADF → chữ như lần đọc danh sách. */
export async function cloudReadWorklog(send: CloudSend, auth: JiraCloudAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogEntryRead> {
  const path = `${issuePath(key)}/worklog/${worklogIdSegment(worklogId)}`;
  return entryReadOf(await send(path, { authorization: basicAuthorizationOf(auth) }, callSignalOf(opts), JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES), key, worklogId, cloudListedWorklogOf);
}

/** `PUT /rest/api/3/issue/<KEY>/worklog/<ID>?adjustEstimate=leave`, Basic (204 D-2): thân đúng khoá `started` như Server. Không thử lại. */
export async function cloudUpdateWorklogStarted(send: CloudSend, auth: JiraCloudAuth, key: string, worklogId: string, started: JiraWorklogStarted, opts: JiraCallOptions): Promise<JiraWorklogUpdate> {
  const path = `${issuePath(key)}/worklog/${worklogIdSegment(worklogId)}${WORKLOG_UPDATE_QUERY}`;
  const sent = await send(path, { authorization: basicAuthorizationOf(auth) }, callSignalOf(opts), JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES, { method: "PUT", json: worklogStartedBodyOf(started) });
  return updateResultOf(sent, key, worklogId, cloudListedWorklogOf);
}

/** `DELETE /rest/api/3/issue/<KEY>/worklog/<ID>?adjustEstimate=auto`, Basic (207). Không thân, không thử lại. */
export async function cloudDeleteWorklog(send: CloudSend, auth: JiraCloudAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogDelete> {
  const path = `${issuePath(key)}/worklog/${worklogIdSegment(worklogId)}${WORKLOG_DELETE_QUERY}`;
  return deleteResultOf(await send(path, { authorization: basicAuthorizationOf(auth) }, callSignalOf(opts), JIRA_MAX_BODY_BYTES, { method: "DELETE" }));
}
