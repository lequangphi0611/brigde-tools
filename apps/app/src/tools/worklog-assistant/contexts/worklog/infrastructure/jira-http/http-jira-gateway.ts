import {
  JIRA_WORKLOG_MAX_ISSUES,
  type JiraBaseUrl,
  type JiraCallOptions,
  type JiraAuth,
  type JiraGateway,
  type JiraIssueRead,
  type JiraServerProbe,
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
import { jiraIdentityOf } from "../../domain/jira-identity.ts";
import { isJiraIssueKey } from "../../domain/jira-issue-key.ts";
import { serverInfoOf as serverProbeOf } from "../../domain/jira-server-check.ts";
import { jiraWorklogOf } from "../../domain/jira-worklog.ts";
import { worklogWriteBodyOf } from "../../domain/log-batch.ts";
import {
  type CandidateIssue,
  type Classify,
  classifySent,
  deleteResultOf,
  entryReadOf,
  issueKeySegment,
  issueOf,
  issueReadStatusOf,
  isCount,
  JIRA_SEARCH_MAX_BODY_BYTES,
  JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES,
  JIRA_WORKLOG_MAX_BODY_BYTES,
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
import { cloudAddWorklog, cloudDeleteWorklog, cloudListWorklogs, cloudReadIssue, cloudReadWorklog, type CloudSend, cloudUpdateWorklogStarted, cloudWhoAmI } from "./cloud-jira-api.ts";
import { callSignalOf, JIRA_MAX_BODY_BYTES, type JiraFetch, readSessionOf, type Sent, type SendHeaders, type SendRequest, sendJiraRequest } from "./jira-transport.ts";

export { JIRA_MAX_BODY_BYTES, JIRA_SEARCH_MAX_BODY_BYTES, JIRA_WORKLOG_MAX_BODY_BYTES };
export type { JiraFetch };

/** Giới hạn mỗi request của `listWorklogs` (090 D-3); `opts.timeoutMs` là hạn tổng của cả lần đọc. */
export const JIRA_WORKLOG_REQUEST_TIMEOUT_MS = 10_000;
const SERVER_INFO_PATH = "/rest/api/2/serverInfo";
const MYSELF_PATH = "/rest/api/2/myself";
const SEARCH_PATH = "/rest/api/2/search";

export interface HttpJiraGatewayOptions {
  /** Chỉ test tiêm; mặc định `globalThis.fetch`. */
  readonly fetch?: JiraFetch;
  /** Chỉ test tiêm; mặc định `JIRA_WORKLOG_REQUEST_TIMEOUT_MS`. */
  readonly worklogRequestTimeoutMs?: number;
}

/**
 * 2xx của `serverInfo`: JSON object → `serverInfoOf` của domain (088 D-4; 102 D-3: version có hậu tố chỉ nhận khi `deploymentType` Cloud);
 * còn lại `not_jira`. Không giữ trường nào khác của thân.
 */
function serverInfoOf(text: string): JiraServerProbe {
  const body = parseJsonObject(text);
  return body === null ? { kind: "not_jira" } : serverProbeOf(body);
}

/** 2xx của `myself`: JSON object có `key`, `name` đúng dạng → `ok`; còn lại `not_jira`. Chỉ giữ `key`, `name`, `displayName`. */
function myselfOf(text: string): JiraWhoAmI {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { kind: "not_jira" };
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { kind: "not_jira" };
  const identity = jiraIdentityOf(body as Record<string, unknown>);
  return identity ? { kind: "ok", identity } : { kind: "not_jira" };
}

/**
 * Thân 2xx của `search` (090 D-4): object có `total` (số nguyên ≥ 0) và `issues` (mảng). `total` > 50 → `too_many_issues`; ít ticket
 * hơn `total` → `incomplete`; ticket thiếu/sai `key` (qua `isJiraIssueKey`), trùng `key` hay nhiều hơn `total` → `not_jira`.
 */
function searchOf(text: string): { readonly kind: "ok"; readonly issues: readonly CandidateIssue[] } | WorklogFailure {
  const body = parseJsonObject(text);
  if (body === null || !isCount(body["total"]) || !Array.isArray(body["issues"])) return { kind: "not_jira" };
  const total = body["total"];
  const raw: unknown[] = body["issues"];
  if (total > JIRA_WORKLOG_MAX_ISSUES) return { kind: "too_many_issues" };
  if (raw.length < total) return { kind: "incomplete" };
  if (raw.length > total) return { kind: "not_jira" };
  const issues: CandidateIssue[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return { kind: "not_jira" };
    const { key, fields } = item as Record<string, unknown>;
    if (!isJiraIssueKey(key) || seen.has(key)) return { kind: "not_jira" };
    seen.add(key);
    issues.push({ key, summary: summaryOfFields(fields) });
  }
  return { kind: "ok", issues };
}

const issuePath = (key: string): string => `/rest/api/2/issue/${issueKeySegment(key)}`;

/**
 * Adapter thật của `JiraGateway` (088 D-4, 089 D-2, ADR-0044): `fetch` của Node, `Accept: application/json`, `redirect: "manual"` (3xx là
 * kết quả, không đi theo: `Authorization` không bao giờ rời origin), `credentials: "omit"`, không cookie, không retry, timeout
 * (`AbortSignal.timeout` + signal của người gọi) cho cả kết nối lẫn đọc thân, thân có giới hạn theo endpoint (64 KiB `serverInfo`/`myself`;
 * 090: 1 MiB `search`, 8 MiB mỗi trang worklog). URL = địa chỉ đã kiểm + đường dẫn cố định (khoá origin; khoá ticket qua `isJiraIssueKey`
 * trước khi vào đường dẫn). `checkServer` không xác thực; `whoAmI`, `listWorklogs` thêm `Authorization: Bearer <PAT>`. Không ném cho ca dự
 * kiến; kết quả không mang token, URL, host, JQL, thân response hay `message` lỗi. Chỉ `composition-root.ts` dựng.
 * (102 D-1, ADR-0047) Chọn biến thể **duy nhất** theo `JiraAuth`: chuỗi (PAT) → Server/DC (code dưới đây, không đổi); `JiraCloudAuth` →
 * biến thể Cloud tự chứa (`cloud-jira-api.ts`: REST v3, Basic, `search/jql`, ADF). Hai biến thể đi qua cùng vận chuyển (`jira-transport.ts`).
 * `checkServer` chung cho cả hai (một `GET /rest/api/2/serverInfo` ẩn danh).
 */
export class HttpJiraGateway implements JiraGateway {
  constructor(private readonly options: HttpJiraGatewayOptions = {}) {}

  checkServer(baseUrl: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe> {
    return this.get<JiraServerProbe>(baseUrl, SERVER_INFO_PATH, {}, opts, {
      ok: serverInfoOf,
      tooBig: { kind: "not_jira" },
      status: (status) => (status >= 300 && status < 400 ? { kind: "redirect", status } : status === 401 || status === 403 ? { kind: "auth_required", status } : { kind: "http", status }),
      unreachable: (reason) => ({ kind: "unreachable", reason }),
    });
  }

  whoAmI(baseUrl: JiraBaseUrl, auth: JiraAuth, opts: JiraCallOptions): Promise<JiraWhoAmI> {
    if (typeof auth !== "string") return cloudWhoAmI(this.sendTo(baseUrl), auth, opts);
    return this.get<JiraWhoAmI>(baseUrl, MYSELF_PATH, { authorization: `Bearer ${auth}` }, opts, {
      ok: myselfOf,
      tooBig: { kind: "not_jira" },
      status: whoAmIStatusOf,
      unreachable: (reason) => ({ kind: "unreachable", reason }),
    });
  }

  /**
   * 090 D-3/D-4: đúng một `search` (JQL cố định, cửa sổ đã nới) rồi tuần tự `issue/<key>/worklog` từng ticket ứng viên, phân trang theo
   * `startAt`/`maxResults` (một request đang chạy tại một thời điểm). Mỗi request ≤ 10 giây; cả lần đọc ≤ `opts.timeoutMs`. Lỗi ở bất kỳ
   * request nào → dừng ngay, cả lần đọc lỗi (không kết quả một phần); không thử lại. Đếm mọi request đã gửi. Mỗi ticket: id worklog trùng
   * (trong hay giữa các trang), `total` đổi giữa các trang, hay cộng dồn vượt `total` → `incomplete`.
   */
  async listWorklogs(baseUrl: JiraBaseUrl, auth: JiraAuth, window: JqlWindow, opts: JiraCallOptions): Promise<JiraWorklogRead> {
    const perRequest = this.options.worklogRequestTimeoutMs ?? JIRA_WORKLOG_REQUEST_TIMEOUT_MS;
    if (typeof auth !== "string") return cloudListWorklogs(this.sendTo(baseUrl), auth, window, opts, perRequest);
    const jql = worklogJqlOf(window);
    const session = readSessionOf(this.sendTo(baseUrl), `Bearer ${auth}`, opts, perRequest);
    const done = (r: WorklogFailure | { readonly kind: "ok"; readonly issues: number; readonly worklogs: readonly JiraWorklog[] }): JiraWorklogRead => ({ ...r, requests: session.requests() });

    const sent = await session.call(`${SEARCH_PATH}?jql=${encodeURIComponent(jql)}&fields=summary&startAt=0&maxResults=${JIRA_WORKLOG_MAX_ISSUES}`, JIRA_SEARCH_MAX_BODY_BYTES);
    if (sent.kind !== "body") return done(worklogFailureOf(sent));
    const search = searchOf(sent.text);
    if (search.kind !== "ok") return done(search);

    const read = await readIssueWorklogs(search.issues, (path, maxBytes) => session.call(path, maxBytes), (key, startAt) => `/rest/api/2/issue/${key}/worklog${worklogPageQuery(startAt)}`, jiraWorklogOf);
    if (read.kind !== "ok") return done(read);
    return done({ kind: "ok", issues: search.issues.length, worklogs: read.worklogs });
  }

  /**
   * 096 D-7: đúng một `GET <baseUrl>/rest/api/2/issue/<KEY>?fields=summary`, cùng rào của `whoAmI` (Bearer, không theo chuyển hướng, không
   * thử lại), thân ≤ 64 KiB. 404 → `not_found`, 403 → `forbidden`, 401 → `unauthorized`.
   */
  readIssue(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, opts: JiraCallOptions): Promise<JiraIssueRead> {
    if (typeof auth !== "string") return cloudReadIssue(this.sendTo(baseUrl), auth, key, opts);
    return this.get<JiraIssueRead>(baseUrl, `${issuePath(key)}?fields=summary`, { authorization: `Bearer ${auth}` }, opts, {
      ok: issueOf,
      tooBig: { kind: "not_jira" },
      status: issueReadStatusOf,
      unreachable: (reason) => ({ kind: "unreachable", reason }),
    });
  }

  /**
   * 096 D-7: đúng một `POST <baseUrl>/rest/api/2/issue/<KEY>/worklog`, `Content-Type: application/json`, thân đúng ba khoá dựng từ
   * `WorklogWriteRequest` (`worklogWriteBodyOf`, không `author`). Không theo chuyển hướng, không thử lại trong mọi trường hợp; thân response
   * ≤ 64 KiB (2xx quá lớn → `not_jira`); thân lỗi 4xx/5xx chỉ để lấy thông điệp đã làm sạch.
   */
  async addWorklog(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, request: WorklogWriteRequest, opts: JiraCallOptions): Promise<JiraWorklogWrite> {
    if (typeof auth !== "string") return cloudAddWorklog(this.sendTo(baseUrl), auth, key, request, opts);
    const path = `${issuePath(key)}/worklog`;
    const sent = await this.send(baseUrl, path, { authorization: `Bearer ${auth}` }, callSignalOf(opts), JIRA_MAX_BODY_BYTES, { method: "POST", json: worklogWriteBodyOf(request) });
    return writeResultOf(sent, key, jiraWorklogOf);
  }

  /** 204 D-2: đúng một `GET <baseUrl>/rest/api/2/issue/<KEY>/worklog/<ID>`, cùng rào của `readIssue`, thân ≤ 1 MiB. */
  async readWorklog(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogEntryRead> {
    if (typeof auth !== "string") return cloudReadWorklog(this.sendTo(baseUrl), auth, key, worklogId, opts);
    const path = `${issuePath(key)}/worklog/${worklogIdSegment(worklogId)}`;
    return entryReadOf(await this.send(baseUrl, path, { authorization: `Bearer ${auth}` }, callSignalOf(opts), JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES), key, worklogId, jiraWorklogOf);
  }

  /** 204 D-2: đúng một `PUT <baseUrl>/rest/api/2/issue/<KEY>/worklog/<ID>?adjustEstimate=leave`, thân đúng khoá `started`. Không thử lại. */
  async updateWorklogStarted(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, started: JiraWorklogStarted, opts: JiraCallOptions): Promise<JiraWorklogUpdate> {
    if (typeof auth !== "string") return cloudUpdateWorklogStarted(this.sendTo(baseUrl), auth, key, worklogId, started, opts);
    const path = `${issuePath(key)}/worklog/${worklogIdSegment(worklogId)}${WORKLOG_UPDATE_QUERY}`;
    const sent = await this.send(baseUrl, path, { authorization: `Bearer ${auth}` }, callSignalOf(opts), JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES, { method: "PUT", json: worklogStartedBodyOf(started) });
    return updateResultOf(sent, key, worklogId, jiraWorklogOf);
  }

  /** 207: đúng một `DELETE <baseUrl>/rest/api/2/issue/<KEY>/worklog/<ID>?adjustEstimate=auto`, không thân. Không thử lại. */
  async deleteWorklog(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogDelete> {
    if (typeof auth !== "string") return cloudDeleteWorklog(this.sendTo(baseUrl), auth, key, worklogId, opts);
    const path = `${issuePath(key)}/worklog/${worklogIdSegment(worklogId)}${WORKLOG_DELETE_QUERY}`;
    return deleteResultOf(await this.send(baseUrl, path, { authorization: `Bearer ${auth}` }, callSignalOf(opts), JIRA_MAX_BODY_BYTES, { method: "DELETE" }));
  }

  /** Đúng một `GET <baseUrl><path>` cho `serverInfo`/`myself`/ticket (khung chung, ADR-0044), thân ≤ 64 KiB. */
  private async get<T>(baseUrl: JiraBaseUrl, path: string, extra: SendHeaders, opts: JiraCallOptions, classify: Classify<T>): Promise<T> {
    return classifySent(await this.send(baseUrl, path, extra, callSignalOf(opts), JIRA_MAX_BODY_BYTES), classify);
  }

  /** Gửi tới đúng `baseUrl` này (biến thể Cloud và phiên đọc chỉ nhận đường dẫn, không nhận địa chỉ). */
  private sendTo(baseUrl: JiraBaseUrl): CloudSend {
    return (path, extra, signal, maxBytes, request) => this.send(baseUrl, path, extra, signal, maxBytes, request);
  }

  /** Đúng một request tới `<baseUrl><path>` qua vận chuyển dùng chung (`sendJiraRequest`, 102 D-1). Không ném. */
  private send(baseUrl: JiraBaseUrl, path: string, extra: SendHeaders, signal: AbortSignal, maxBytes: number, request: SendRequest = { method: "GET" }): Promise<Sent> {
    return sendJiraRequest(this.options.fetch, baseUrl, path, extra, signal, maxBytes, request);
  }
}
