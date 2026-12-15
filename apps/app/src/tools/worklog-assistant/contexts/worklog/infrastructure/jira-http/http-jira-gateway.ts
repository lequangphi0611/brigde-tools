import {
  JIRA_WORKLOG_MAX_ISSUES,
  type JiraBaseUrl,
  type JiraCallOptions,
  type JiraGateway,
  type JiraIssueRead,
  type JiraPat,
  type JiraServerProbe,
  type JiraWhoAmI,
  type JiraWorklog,
  type JiraWorklogRead,
  type JiraWorklogWrite,
  type JqlWindow,
  type WorklogWriteRequest,
} from "../../../../shared/ports/jira-gateway.port.ts";
import { jiraIdentityOf } from "../../domain/jira-identity.ts";
import { isJiraIssueKey } from "../../domain/jira-issue-key.ts";
import { isJiraVersion, versionNumbersOf } from "../../domain/jira-server-check.ts";
import { jiraWorklogOf } from "../../domain/jira-worklog.ts";
import { worklogWriteBodyOf } from "../../domain/log-batch.ts";
import {
  type CandidateIssue,
  type Classify,
  classifySent,
  issueKeySegment,
  issueOf,
  issueReadStatusOf,
  isCount,
  JIRA_SEARCH_MAX_BODY_BYTES,
  JIRA_WORKLOG_MAX_BODY_BYTES,
  parseJsonObject,
  readIssueWorklogs,
  summaryOfFields,
  whoAmIStatusOf,
  type WorklogFailure,
  worklogFailureOf,
  worklogJqlOf,
  worklogPageQuery,
  writeResultOf,
} from "./jira-responses.ts";
import { callSignalOf, JIRA_MAX_BODY_BYTES, type JiraFetch, type Sent, type SendHeaders, type SendRequest, sendJiraRequest } from "./jira-transport.ts";

export { JIRA_MAX_BODY_BYTES, JIRA_SEARCH_MAX_BODY_BYTES, JIRA_WORKLOG_MAX_BODY_BYTES };
export type { JiraFetch };

/** Giới hạn mỗi request của `listWorklogs` (090 D-3); `opts.timeoutMs` là hạn tổng của cả lần đọc. */
export const JIRA_WORKLOG_REQUEST_TIMEOUT_MS = 10_000;
const SERVER_INFO_PATH = "/rest/api/2/serverInfo";
const MYSELF_PATH = "/rest/api/2/myself";
const SEARCH_PATH = "/rest/api/2/search";
const DEPLOYMENT_TYPE_MAX_LENGTH = 20;

export interface HttpJiraGatewayOptions {
  /** Chỉ test tiêm; mặc định `globalThis.fetch`. */
  readonly fetch?: JiraFetch;
  /** Chỉ test tiêm; mặc định `JIRA_WORKLOG_REQUEST_TIMEOUT_MS`. */
  readonly worklogRequestTimeoutMs?: number;
}

const isVersionNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((n) => Number.isSafeInteger(n) && (n as number) >= 0);

/** 2xx: JSON có `version` đúng dạng → `ok`; còn lại `not_jira`. Không giữ trường nào khác của thân. */
function serverInfoOf(text: string): JiraServerProbe {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { kind: "not_jira" };
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { kind: "not_jira" };
  const { version, versionNumbers, deploymentType } = body as Record<string, unknown>;
  if (typeof version !== "string" || !isJiraVersion(version)) return { kind: "not_jira" };
  return {
    kind: "ok",
    version,
    versionNumbers: isVersionNumbers(versionNumbers) ? [...versionNumbers] : versionNumbersOf(version),
    deploymentType: typeof deploymentType === "string" && deploymentType.length <= DEPLOYMENT_TYPE_MAX_LENGTH ? deploymentType : null,
  };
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

  whoAmI(baseUrl: JiraBaseUrl, token: JiraPat, opts: JiraCallOptions): Promise<JiraWhoAmI> {
    return this.get<JiraWhoAmI>(baseUrl, MYSELF_PATH, { authorization: `Bearer ${token}` }, opts, {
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
  async listWorklogs(baseUrl: JiraBaseUrl, token: JiraPat, window: JqlWindow, opts: JiraCallOptions): Promise<JiraWorklogRead> {
    const jql = worklogJqlOf(window);
    const deadline = AbortSignal.timeout(opts.timeoutMs);
    const overall = opts.signal ? AbortSignal.any([deadline, opts.signal]) : deadline;
    const perRequest = this.options.worklogRequestTimeoutMs ?? JIRA_WORKLOG_REQUEST_TIMEOUT_MS;
    const authorization = `Bearer ${token}`;
    let requests = 0;
    const call = async (path: string, maxBytes: number): Promise<Sent> => {
      if (overall.aborted) return { kind: "unreachable", reason: "timeout" }; // hết hạn tổng giữa hai request: không gửi thêm
      requests++;
      return this.send(baseUrl, path, { authorization }, AbortSignal.any([overall, AbortSignal.timeout(perRequest)]), maxBytes);
    };
    const done = (r: WorklogFailure | { readonly kind: "ok"; readonly issues: number; readonly worklogs: readonly JiraWorklog[] }): JiraWorklogRead => ({ ...r, requests });

    const sent = await call(`${SEARCH_PATH}?jql=${encodeURIComponent(jql)}&fields=summary&startAt=0&maxResults=${JIRA_WORKLOG_MAX_ISSUES}`, JIRA_SEARCH_MAX_BODY_BYTES);
    if (sent.kind !== "body") return done(worklogFailureOf(sent));
    const search = searchOf(sent.text);
    if (search.kind !== "ok") return done(search);

    const read = await readIssueWorklogs(search.issues, call, (key, startAt) => `/rest/api/2/issue/${key}/worklog${worklogPageQuery(startAt)}`, jiraWorklogOf);
    if (read.kind !== "ok") return done(read);
    return done({ kind: "ok", issues: search.issues.length, worklogs: read.worklogs });
  }

  /**
   * 096 D-7: đúng một `GET <baseUrl>/rest/api/2/issue/<KEY>?fields=summary`, cùng rào của `whoAmI` (Bearer, không theo chuyển hướng, không
   * thử lại), thân ≤ 64 KiB. 404 → `not_found`, 403 → `forbidden`, 401 → `unauthorized`.
   */
  readIssue(baseUrl: JiraBaseUrl, token: JiraPat, key: string, opts: JiraCallOptions): Promise<JiraIssueRead> {
    return this.get<JiraIssueRead>(baseUrl, `${issuePath(key)}?fields=summary`, { authorization: `Bearer ${token}` }, opts, {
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
  async addWorklog(baseUrl: JiraBaseUrl, token: JiraPat, key: string, request: WorklogWriteRequest, opts: JiraCallOptions): Promise<JiraWorklogWrite> {
    const path = `${issuePath(key)}/worklog`;
    const sent = await this.send(baseUrl, path, { authorization: `Bearer ${token}` }, callSignalOf(opts), JIRA_MAX_BODY_BYTES, { method: "POST", json: worklogWriteBodyOf(request) });
    return writeResultOf(sent, key, jiraWorklogOf);
  }

  /** Đúng một `GET <baseUrl><path>` cho `serverInfo`/`myself`/ticket (khung chung, ADR-0044), thân ≤ 64 KiB. */
  private async get<T>(baseUrl: JiraBaseUrl, path: string, extra: SendHeaders, opts: JiraCallOptions, classify: Classify<T>): Promise<T> {
    return classifySent(await this.send(baseUrl, path, extra, callSignalOf(opts), JIRA_MAX_BODY_BYTES), classify);
  }

  /** Đúng một request tới `<baseUrl><path>` qua vận chuyển dùng chung (`sendJiraRequest`, 102 D-1). Không ném. */
  private send(baseUrl: JiraBaseUrl, path: string, extra: SendHeaders, signal: AbortSignal, maxBytes: number, request: SendRequest = { method: "GET" }): Promise<Sent> {
    return sendJiraRequest(this.options.fetch, baseUrl, path, extra, signal, maxBytes, request);
  }
}
