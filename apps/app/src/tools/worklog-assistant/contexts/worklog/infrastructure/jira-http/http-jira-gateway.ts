import {
  JIRA_WORKLOG_MAX_ISSUES,
  JIRA_WORKLOG_MAX_PAGES,
  JIRA_WORKLOG_PAGE_SIZE,
  type JiraBaseUrl,
  type JiraCallOptions,
  type JiraGateway,
  type JiraIssueRead,
  type JiraPat,
  type JiraServerProbe,
  type JiraUnreachableReason,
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
import { jiraIssueSummaryOf, jiraWorklogOf } from "../../domain/jira-worklog.ts";
import { jiraMessagesOfText, worklogWriteBodyOf } from "../../domain/log-batch.ts";
import { classifyJiraNetworkError } from "./jira-network-error.ts";

/** Đọc tối đa 64 KiB thân response của `serverInfo`/`myself` (088 D-4); dài hơn → `not_jira`. */
export const JIRA_MAX_BODY_BYTES = 64 * 1024;
/** Thân của `search` (090 D-4, `fields=summary`, ≤ 50 ticket); dài hơn → `too_large`. */
export const JIRA_SEARCH_MAX_BODY_BYTES = 1024 * 1024;
/** Thân của một trang `issue/{key}/worklog` (090 D-4; ticket kiểu B có thể có hàng nghìn worklog ~1–2 KB); dài hơn → `too_large`. */
export const JIRA_WORKLOG_MAX_BODY_BYTES = 8 * 1024 * 1024;
/** Giới hạn mỗi request của `listWorklogs` (090 D-3); `opts.timeoutMs` là hạn tổng của cả lần đọc. */
export const JIRA_WORKLOG_REQUEST_TIMEOUT_MS = 10_000;
const SERVER_INFO_PATH = "/rest/api/2/serverInfo";
const MYSELF_PATH = "/rest/api/2/myself";
const SEARCH_PATH = "/rest/api/2/search";
const JQL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DEPLOYMENT_TYPE_MAX_LENGTH = 20;

export type JiraFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface HttpJiraGatewayOptions {
  /** Chỉ test tiêm; mặc định `globalThis.fetch`. */
  readonly fetch?: JiraFetch;
  /** Chỉ test tiêm; mặc định `JIRA_WORKLOG_REQUEST_TIMEOUT_MS`. */
  readonly worklogRequestTimeoutMs?: number;
}

/** Thân response tối đa `max` byte; dài hơn → `null` (huỷ đọc). Lỗi đọc (timeout, mất kết nối) ném ra. */
async function readLimited(res: Response, max: number): Promise<string | null> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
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

/** Cách một endpoint diễn giải response: thân 2xx (≤ 64 KiB), thân quá lớn, mã khác 2xx (thân bị bỏ, không đọc), lỗi mạng. */
type Classify<T> = { readonly ok: (text: string) => T; readonly status: (status: number) => T; readonly unreachable: (reason: JiraUnreachableReason) => T; readonly tooBig: T };

/**
 * Kết quả của một request: thân 2xx (đã giới hạn), thân quá lớn, mã khác 2xx, không có response. Với mã khác 2xx, `text` chỉ có khi người
 * gọi xin đọc thân lỗi (096 `addWorklog`, mã 4xx/5xx, ≤ 64 KiB); còn lại thân bị bỏ, không đọc.
 */
type Sent =
  | { readonly kind: "body"; readonly text: string }
  | { readonly kind: "too_big" }
  | { readonly kind: "status"; readonly status: number; readonly text?: string }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Request của `send`: `GET` (mặc định) hoặc `POST` thân JSON (096 `addWorklog`, đọc thân lỗi 4xx/5xx). */
type SendRequest = { readonly method: "GET" } | { readonly method: "POST"; readonly json: string };

/** Lỗi đọc worklog không mang `requests` (được thêm ở cuối). */
type WorklogFailure = Exclude<JiraWorklogRead, { readonly kind: "ok" }> extends infer F ? (F extends unknown ? Omit<F, "requests"> : never) : never;

const parseJson = (text: string): Record<string, unknown> | null => {
  try {
    const body: unknown = JSON.parse(text);
    return body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** Response không phải thân 2xx của request mang PAT (090 D-4): 3xx → redirect, 401 → unauthorized, 403 → forbidden. */
function worklogFailureOf(sent: Exclude<Sent, { readonly kind: "body" }>): WorklogFailure {
  if (sent.kind === "too_big") return { kind: "too_large" };
  if (sent.kind === "unreachable") return { kind: "unreachable", reason: sent.reason };
  const { status } = sent;
  if (status >= 300 && status < 400) return { kind: "redirect", status };
  if (status === 401) return { kind: "unauthorized" };
  if (status === 403) return { kind: "forbidden" };
  return { kind: "http", status };
}

interface CandidateIssue {
  readonly key: string;
  readonly summary: string | null;
}

/**
 * Thân 2xx của `search` (090 D-4): object có `total` (số nguyên ≥ 0) và `issues` (mảng). `total` > 50 → `too_many_issues`; ít ticket
 * hơn `total` → `incomplete`; ticket thiếu/sai `key` (qua `isJiraIssueKey`), trùng `key` hay nhiều hơn `total` → `not_jira`.
 */
function searchOf(text: string): { readonly kind: "ok"; readonly issues: readonly CandidateIssue[] } | WorklogFailure {
  const body = parseJson(text);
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
    const summary = fields !== null && typeof fields === "object" && !Array.isArray(fields) ? (fields as Record<string, unknown>)["summary"] : undefined;
    issues.push({ key, summary: jiraIssueSummaryOf(summary) });
  }
  return { kind: "ok", issues };
}

/**
 * Thân 2xx của một trang `issue/{key}/worklog` (090 D-4): object có `total` (số nguyên ≥ 0), `worklogs` (mảng, mỗi phần tử qua
 * `jiraWorklogOf`); `startAt` nếu có phải bằng `startAt` đã gửi (khác → `incomplete`: Jira bỏ qua phân trang). Một trang có nhiều
 * worklog hơn chính `total` của nó (kể cả `total` 0 với mảng không rỗng) → `not_jira`, như `searchOf` với `issues` > `total`. Kiểm
 * chéo giữa các trang (id trùng, `total` đổi, cộng dồn vượt `total`) nằm ở `listWorklogs`.
 */
function worklogPageOf(text: string, startAt: number, issue: CandidateIssue): { readonly kind: "ok"; readonly total: number; readonly worklogs: readonly JiraWorklog[] } | WorklogFailure {
  const body = parseJson(text);
  if (body === null || !isCount(body["total"]) || !Array.isArray(body["worklogs"])) return { kind: "not_jira" };
  if (body["worklogs"].length > body["total"]) return { kind: "not_jira" };
  if (body["startAt"] !== undefined) {
    if (!isCount(body["startAt"])) return { kind: "not_jira" };
    if (body["startAt"] !== startAt) return { kind: "incomplete" };
  }
  const worklogs: JiraWorklog[] = [];
  for (const raw of body["worklogs"] as unknown[]) {
    const w = jiraWorklogOf(raw, issue.key, issue.summary);
    if (w === null) return { kind: "not_jira" };
    worklogs.push(w);
  }
  return { kind: "ok", total: body["total"], worklogs };
}

/** 2xx của `issue/<KEY>?fields=summary` (096 D-7): object có `key` đúng dạng → `ok` (summary sai/vắng → `null`); còn lại `not_jira`. */
function issueOf(text: string): JiraIssueRead {
  const body = parseJson(text);
  if (body === null || !isJiraIssueKey(body["key"])) return { kind: "not_jira" };
  const fields = body["fields"];
  const summary = fields !== null && typeof fields === "object" && !Array.isArray(fields) ? (fields as Record<string, unknown>)["summary"] : undefined;
  return { kind: "ok", key: body["key"], summary: jiraIssueSummaryOf(summary) };
}

/** 2xx của `POST issue/<KEY>/worklog` (096 D-7): thân qua `jiraWorklogOf` → `created` (không giữ comment, `self`, `updateAuthor`); sai → `not_jira`. */
function createdOf(text: string, key: string): JiraWorklogWrite {
  const w = jiraWorklogOf(parseJson(text), key, null);
  return w === null ? { kind: "not_jira" } : { kind: "created", worklog: { id: w.id, startedAt: w.startedAt, author: { key: w.author.key, name: w.author.name }, timeSpentSeconds: w.timeSpentSeconds } };
}

/** Mã khác 2xx của lần ghi (096 D-7): thông điệp Jira đã làm sạch từ thân lỗi (nếu đọc được). */
function writeStatusOf(status: number, text: string | undefined): JiraWorklogWrite {
  if (status >= 300 && status < 400) return { kind: "redirect", status };
  if (status === 401) return { kind: "unauthorized" };
  if (status === 404) return { kind: "not_found" };
  const messages = jiraMessagesOfText(text ?? "");
  if (status === 400) return { kind: "rejected", status: 400, messages };
  if (status === 403) return { kind: "forbidden", messages };
  return { kind: "http", status, messages };
}

const issuePath = (key: string): string => {
  if (!isJiraIssueKey(key)) throw new TypeError("khoá ticket sai dạng"); // chỉ nhận khoá đã qua isJiraIssueKey
  return `/rest/api/2/issue/${encodeURIComponent(key)}`;
};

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
      status: (status) =>
        status >= 300 && status < 400
          ? { kind: "redirect", status }
          : status === 401
            ? { kind: "unauthorized" }
            : status === 403
              ? { kind: "forbidden" }
              : { kind: "http", status },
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
    if (!JQL_DATE.test(window.from) || !JQL_DATE.test(window.to)) throw new TypeError("cửa sổ JQL sai dạng"); // chỉ dựng bằng jqlWindowOf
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

    const jql = `worklogAuthor = currentUser() AND worklogDate >= "${window.from}" AND worklogDate <= "${window.to}"`;
    const sent = await call(`${SEARCH_PATH}?jql=${encodeURIComponent(jql)}&fields=summary&startAt=0&maxResults=${JIRA_WORKLOG_MAX_ISSUES}`, JIRA_SEARCH_MAX_BODY_BYTES);
    if (sent.kind !== "body") return done(worklogFailureOf(sent));
    const search = searchOf(sent.text);
    if (search.kind !== "ok") return done(search);

    const worklogs: JiraWorklog[] = [];
    for (const issue of search.issues) {
      // Không bao giờ sai tổng (D-4): Jira bỏ qua `startAt` mà không trả `startAt`, hay worklog thêm/xoá giữa hai trang → `incomplete`.
      const ids = new Set<string>();
      let total: number | null = null;
      for (let page = 0; ; page++) {
        if (page === JIRA_WORKLOG_MAX_PAGES) return done({ kind: "too_many_worklogs" });
        const r = await call(`/rest/api/2/issue/${issue.key}/worklog?startAt=${ids.size}&maxResults=${JIRA_WORKLOG_PAGE_SIZE}`, JIRA_WORKLOG_MAX_BODY_BYTES);
        if (r.kind !== "body") return done(worklogFailureOf(r));
        const p = worklogPageOf(r.text, ids.size, issue);
        if (p.kind !== "ok") return done(p);
        if (total !== null && p.total !== total) return done({ kind: "incomplete" }); // total đổi giữa các trang
        total = p.total;
        for (const w of p.worklogs) {
          if (ids.has(w.id)) return done({ kind: "incomplete" }); // trang lặp lại hoặc worklog dời chỗ
          ids.add(w.id);
          worklogs.push(w);
        }
        if (ids.size > total) return done({ kind: "incomplete" }); // các trang cộng lại vượt total
        if (ids.size === total) break;
        if (p.worklogs.length === 0) return done({ kind: "incomplete" }); // trang rỗng trước khi đủ total
      }
    }
    return done({ kind: "ok", issues: search.issues.length, worklogs });
  }

  /**
   * 096 D-7: đúng một `GET <baseUrl>/rest/api/2/issue/<KEY>?fields=summary`, cùng rào của `whoAmI` (Bearer, không theo chuyển hướng, không
   * thử lại), thân ≤ 64 KiB. 404 → `not_found`, 403 → `forbidden`, 401 → `unauthorized`.
   */
  readIssue(baseUrl: JiraBaseUrl, token: JiraPat, key: string, opts: JiraCallOptions): Promise<JiraIssueRead> {
    return this.get<JiraIssueRead>(baseUrl, `${issuePath(key)}?fields=summary`, { authorization: `Bearer ${token}` }, opts, {
      ok: issueOf,
      tooBig: { kind: "not_jira" },
      status: (status) =>
        status >= 300 && status < 400
          ? { kind: "redirect", status }
          : status === 401
            ? { kind: "unauthorized" }
            : status === 403
              ? { kind: "forbidden" }
              : status === 404
                ? { kind: "not_found" }
                : { kind: "http", status },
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
    const timeout = AbortSignal.timeout(opts.timeoutMs);
    const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
    const sent = await this.send(baseUrl, path, { authorization: `Bearer ${token}` }, signal, JIRA_MAX_BODY_BYTES, { method: "POST", json: worklogWriteBodyOf(request) });
    if (sent.kind === "body") return createdOf(sent.text, key);
    if (sent.kind === "too_big") return { kind: "not_jira" };
    if (sent.kind === "unreachable") return { kind: "unreachable", reason: sent.reason };
    return writeStatusOf(sent.status, sent.text);
  }

  /** Đúng một `GET <baseUrl><path>` cho `serverInfo`/`myself` (khung chung, ADR-0044), thân ≤ 64 KiB. */
  private async get<T>(baseUrl: JiraBaseUrl, path: string, extra: { readonly authorization?: string }, opts: JiraCallOptions, classify: Classify<T>): Promise<T> {
    const timeout = AbortSignal.timeout(opts.timeoutMs);
    const sent = await this.send(baseUrl, path, extra, opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout, JIRA_MAX_BODY_BYTES);
    if (sent.kind === "body") return classify.ok(sent.text);
    if (sent.kind === "too_big") return classify.tooBig;
    if (sent.kind === "status") return classify.status(sent.status);
    return classify.unreachable(sent.reason);
  }

  /**
   * Đúng một request tới `<baseUrl><path>` (khung chung của mọi endpoint, ADR-0044): `GET` mặc định, `POST` thân JSON cho 096 (thêm đúng
   * header `content-type`); `Accept: application/json`, header thêm chỉ là `authorization`; `redirect: "manual"`, `credentials: "omit"`;
   * khoá origin; `signal` huỷ cả kết nối lẫn đọc thân. Thân lỗi 4xx/5xx chỉ đọc khi được xin (≤ 64 KiB; đọc hỏng → không có thân). Không ném.
   */
  private async send(baseUrl: JiraBaseUrl, path: string, extra: { readonly authorization?: string }, signal: AbortSignal, maxBytes: number, request: SendRequest = { method: "GET" }): Promise<Sent> {
    const url = new URL(`${baseUrl}${path}`);
    if (url.origin !== new URL(baseUrl).origin) return { kind: "unreachable", reason: "network" }; // không thể xảy ra với địa chỉ đã kiểm
    const fetchImpl: JiraFetch = this.options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    try {
      const headers: Record<string, string> = { accept: "application/json", ...extra };
      const init: RequestInit =
        request.method === "GET"
          ? { method: "GET", headers, redirect: "manual", credentials: "omit", signal }
          : { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: request.json, redirect: "manual", credentials: "omit", signal };
      const res = await fetchImpl(url.href, init);
      const status = res.status;
      if (status >= 200 && status < 300) {
        const text = await readLimited(res, maxBytes);
        return text === null ? { kind: "too_big" } : { kind: "body", text };
      }
      if (request.method === "POST" && status >= 400) {
        const text = await readLimited(res, JIRA_MAX_BODY_BYTES).catch(() => null);
        return text === null ? { kind: "status", status } : { kind: "status", status, text };
      }
      await res.body?.cancel().catch(() => {});
      return { kind: "status", status };
    } catch (error) {
      return { kind: "unreachable", reason: classifyJiraNetworkError(error) };
    }
  }
}
