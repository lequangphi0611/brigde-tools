import { test as base, type APIRequestContext } from "@playwright/test";

export interface SeedComment {
  nodeId: string;
  author: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}
export interface SeedIssue {
  nodeId: string;
  repo: string;
  number: number;
  url: string;
  title: string;
  body: string;
  assignees: string[];
  updatedAt: string;
  comments?: SeedComment[];
  state?: "OPEN" | "CLOSED";
  status?: string;
  /** `false`: issue tồn tại trên GitHub nhưng không nằm trên board (vào `extraIssues` của fake). Mặc định trên board. */
  onBoard?: false;
  /** 054a: node id con theo thứ tự GitHub (Sub-issues gốc); id không có trên board nào / ngoài board nào = con không đọc được. Nạp lại board thì thay. */
  subIssues?: string[];
  /** 135: tên label của Issue theo thứ tự GitHub (lần quét đọc `labels(first: 20)`); vắng = không label. Nạp lại board thì thay. */
  labels?: string[];
}

/** Project khai báo cho `setProjects` (013a); mặc định ownerType "org", statusField "Status", closedStatuses []. */
export interface ProjectSpec {
  owner: string;
  number: number;
  ownerType?: "org" | "user";
  statusField?: string;
  closedStatuses?: string[];
}
/** Board giả của một project (013a). `statusOptions` là các option của field Status. */
export interface BoardSeed {
  project: { owner: string; number: number; ownerType?: "org" | "user" };
  title: string;
  issues: SeedIssue[];
  statusOptions?: string[];
}

export type ClaudeCliProbeResult =
  | { status: "ok"; version: string | null }
  | { status: "config_problem"; code: string; field?: string }
  | { status: "not_runnable"; reason: "not_found" | "timeout" | "process_failed" };

/** Loại lỗi mạng của gateway giả (068 D-6), cùng giá trị `NetworkFailureKind` của `@app/ai-core/anthropic-api`. */
export type AiGatewayUnreachable = "tls_untrusted" | "tls_hostname" | "tls_expired" | "dns" | "refused" | "reset" | "timeout" | "network";
/** Kịch bản của `FakeAiGateway` (068 D-6). */
export type AiGatewayScript =
  | { models: string[]; acceptToken?: string }
  | { status: number }
  | { unreachable: AiGatewayUnreachable }
  | { badResponse: true };

/** Provider của một lần gọi engine dịch (071 D-9), cùng giá trị `AiProviderId`. */
export type TranslationProviderId = "claude-cli" | "anthropic-api";
/** Một lần gọi engine dịch (lần trượt cache) ghi bởi `RecordingEngine` của nhánh fake (071 D-9). */
export interface EngineCall {
  provider: TranslationProviderId;
  /** Model của key app với `anthropic-api`; `null` với `claude-cli`. */
  model: string | null;
}

/** Lý do không tới được Jira của `FakeJiraGateway` (088 D-4), cùng giá trị `reason` của `JiraServerProbe` kind `unreachable`. */
export type JiraUnreachable = "timeout" | "dns" | "refused" | "tls" | "network";
/**
 * Kịch bản của `FakeJiraGateway.checkServer` (088 D-4), thay cho `GET <baseUrl>/rest/api/2/serverInfo` của Jira thật.
 * - `{ serverInfo }`: 2xx đúng dạng Jira → `ok` (fake trả nguyên `version`; `versionNumbers` vắng thì tách từ `version`;
 *   `deploymentType` vắng = `null`). (102) Version có hậu tố (`1001.0.0-SNAPSHOT`) chỉ `ok` khi `deploymentType` là Cloud, không thì
 *   `not_jira`, như adapter.
 * - `{ status }` (400–599): 401/403 → `auth_required`, còn lại → `http` với mã đó.
 * - `{ redirect }` (300–399): → `redirect`. `{ notJira: true }`: 2xx không phải Jira → `not_jira`.
 * - `{ unreachable }`: không có HTTP response → `unreachable` với lý do đó.
 */
export type JiraServerScript =
  | { serverInfo: { version: string; versionNumbers?: number[]; deploymentType?: string } }
  | { status: number }
  | { redirect: number }
  | { notJira: true }
  | { unreachable: JiraUnreachable };

/** Người Jira giả mà `myself` trả cho một token (089 D-9). `displayName` vắng = Jira không trả tên hiển thị. */
export interface JiraMyselfUser {
  key: string;
  name: string;
  displayName?: string;
}
/**
 * Người Jira Cloud giả mà `myself` trả cho một API token (102 mục "Harness" 1). `accountId` khớp `^[A-Za-z0-9:_-]{1,128}$`;
 * `email` 3–254 ký tự (fake chỉ so chuỗi, không kiểm dạng email); `displayName` ≤ 255, vắng = Jira không trả tên hiển thị.
 * Lời gọi bằng email + API token khớp khi `token` (= API token) có phản hồi dạng `cloudUser` **và** `email` bằng đúng email
 * đã gửi; email khác → `unauthorized`. Lời gọi bằng PAT (Server) tới token có phản hồi `cloudUser` → `unauthorized`.
 */
export interface JiraMyselfCloudUser {
  accountId: string;
  email: string;
  displayName?: string;
}
/**
 * Phản hồi của `FakeJiraGateway.whoAmI` cho **một token** (089 D-9), thay cho `GET <baseUrl>/rest/api/2/myself`
 * với `Authorization: Bearer <token>` của Jira thật. Đặt lại cùng token thì thay phản hồi cũ của token đó;
 * token chưa đặt → `unauthorized` (như Jira trả 401).
 * - `{ token, user }`: 2xx đúng dạng → `ok` với người Jira đó (Server/DC, PAT).
 * - `{ token, cloudUser }` (102): `token` là API token Jira Cloud; khớp cặp email + API token → `ok`, định danh chuẩn hoá
 *   `{ key: accountId, name: accountId, displayName }`; xem `JiraMyselfCloudUser`.
 * - `{ token, status }` (400–599): 401 → `unauthorized`, 403 → `forbidden`, còn lại → `http` với mã đó.
 * - `{ token, redirect }` (300–399): → `redirect`. `{ token, notJira: true }`: 2xx không phải Jira → `not_jira`.
 * - `{ token, unreachable }`: không có HTTP response → `unreachable` với lý do đó.
 * Token trong e2e luôn là chuỗi giả, không bao giờ là PAT thật.
 */
export type JiraMyselfScript =
  | { token: string; user: JiraMyselfUser }
  | { token: string; cloudUser: JiraMyselfCloudUser }
  | { token: string; status: number }
  | { token: string; redirect: number }
  | { token: string; notJira: true }
  | { token: string; unreachable: JiraUnreachable };

/**
 * Một worklog giả trên Jira (090 D-10). `started` là chuỗi dạng Jira (vd. `2026-12-11T09:00:00.000+0700`), 1–64 ký tự;
 * `id` là chuỗi chữ số (vắng thì fake tự đánh số tăng dần); `timeSpentSeconds` nguyên 0–604800. `author` so với người
 * đang dùng token (bảng `myself` của 089) theo `key`, thiếu `key` thì theo `name`.
 */
export interface JiraWorklogSeed {
  id?: string;
  /** Server/DC: `key`/`name` (089, 090). Jira Cloud (102): `accountId`, so với `accountId` của `cloudUser` của API token. */
  author: { key?: string; name?: string; accountId?: string };
  started: string;
  timeSpentSeconds: number;
  /**
   * (113 D-6) Comment thô như Jira trả: Server/DC chuỗi (≤ 4000 ký tự), Jira Cloud tài liệu ADF (object); giá trị JSON khác (vd. số)
   * cũng nhận để mô phỏng Jira trả sai dạng; ≤ 64 KiB khi `JSON.stringify`. Vắng = Jira không trả comment. Fake đọc như adapter thật.
   */
  comment?: unknown;
  /** (204) Worklog giới hạn người xem, như Jira trả; vắng = không giới hạn. */
  visibility?: { type: "role" | "group"; value: string };
}
/** Một ticket giả và mọi worklog (mọi tác giả) trên đó (090 D-10). `key` 1–255; `summary` ≤ 255 (vắng = Jira không trả summary). */
export interface JiraIssueSeed {
  key: string;
  summary?: string;
  worklogs: JiraWorklogSeed[];
}
/** Kết quả giới hạn của `listWorklogs` mà fake trả thẳng (090 D-10), cùng giá trị `kind` của `JiraWorklogRead`. */
export type JiraWorklogLimit = "too_large" | "too_many_issues" | "too_many_worklogs" | "incomplete";
/**
 * Dữ liệu/kịch bản của `FakeJiraGateway.listWorklogs` cho **một token** (090 D-10), thay cho JQL search + `issue/{key}/worklog`
 * của Jira thật. Đặt lại cùng token thì thay dữ liệu cũ của token đó; token khác giữ nguyên; mặc định (sau `reset`) rỗng.
 * Token không có phản hồi `myself` dạng `user` → `unauthorized`.
 * - `{ token, issues, jqlOffsetMinutes? }`: ticket ứng viên = có worklog của người đang dùng **và** có worklog (bất kỳ tác giả)
 *   mà "ngày Jira" (ngày lịch của `started` theo `jqlOffsetMinutes`, mặc định 420, khoảng −720…840) nằm trong cửa sổ JQL;
 *   fake trả mọi worklog (mọi tác giả) của ứng viên. Tối đa 100 ticket, 3000 worklog mỗi ticket.
 * - `{ token, status }` (400–599): 401 → `unauthorized`, 403 → `forbidden`, còn lại → `http` với mã đó.
 * - `{ token, redirect }` (300–399) → `redirect`. `{ token, notJira: true }` → `not_jira`.
 * - `{ token, unreachable }` → `unreachable` với lý do đó. `{ token, limit }` → kết quả giới hạn đó.
 * Jira Cloud (102): `token` là API token; "người đang dùng" là `accountId` của phản hồi `cloudUser` của token đó (lời gọi phải
 * mang đúng email của `cloudUser`, không thì `unauthorized`), tác giả so theo `author.accountId`. `setJiraIssues`,
 * `setJiraWrites` cũng tra theo API token; bản ghi lần ghi có `asKey` = `accountId`.
 * Token trong e2e luôn là chuỗi giả, không bao giờ là PAT thật.
 */
export type JiraWorklogsScript =
  | { token: string; issues: JiraIssueSeed[]; jqlOffsetMinutes?: number }
  | { token: string; status: number }
  | { token: string; redirect: number }
  | { token: string; notJira: true }
  | { token: string; unreachable: JiraUnreachable }
  | { token: string; limit: JiraWorklogLimit };

/** Một ticket "tồn tại" trên Jira giả với một token (096 Harness 1). `key` 1–255; `summary` ≤ 255 (vắng = Jira không trả summary). */
export interface JiraIssueRef {
  key: string;
  summary?: string;
}
/**
 * Kịch bản `FakeJiraGateway.readIssue` cho một ticket của một token (096 Harness 1), thay cho kết quả mặc định
 * (`ok` khi ticket tồn tại, `not_found` khi không, `unauthorized` khi token lạ):
 * - `{ key, status }` (400–599): 404 → `not_found`, 403 → `forbidden`, 401 → `unauthorized`, còn lại → `http` với mã đó.
 * - `{ key, redirect }` (300–399) → `redirect`. `{ key, notJira: true }` → `not_jira`. `{ key, unreachable }` → `unreachable`.
 */
export type JiraIssueReadScript =
  | { key: string; status: number }
  | { key: string; redirect: number }
  | { key: string; notJira: true }
  | { key: string; unreachable: JiraUnreachable };
/**
 * Thân `POST /__test__/worklog-assistant/jira/issues` (096 Harness 1), một trong:
 * - `{ token, issues }`: thêm ticket (hoặc thay summary) vào tập ticket của token; không xoá ticket/worklog nào, bỏ kịch bản đọc
 *   của các khoá đó. Tập này cộng với các ticket trong dữ liệu `setJiraWorklogs` của token.
 * - `{ token, script }`: đặt (thay) kịch bản `readIssue` cho một khoá của token.
 */
export type JiraIssuesScript = { token: string; issues: JiraIssueRef[] } | { token: string; script: JiraIssueReadScript };
/**
 * Một bước kịch bản `FakeJiraGateway.addWorklog` (096 Harness 3):
 * - `{ ok: true }`: tạo worklog (id tự tăng từ `"700001"`, tác giả = `myself` của token, `started` = chuỗi đã gửi), thêm vào dữ liệu
 *   worklog của token; `startedOverride` / `authorOverride` chỉ đổi **response** (và worklog lưu theo response đó).
 * - `{ status }` (400–599, kèm `errorMessages`/`errors` cho thân lỗi kiểu Jira): 400 → `rejected`, 401 → `unauthorized`,
 *   403 → `forbidden`, 404 → `not_found`, còn lại → `http`. `{ unreachable }` → `unreachable`. `{ notJira: true }` → 2xx thân hỏng.
 *   `{ redirect }` (300–399) → `redirect`. Không bước lỗi nào tạo worklog.
 */
export type JiraWriteStep =
  | { ok: true; startedOverride?: string; authorOverride?: { key: string; name: string } }
  | { status: number; errorMessages?: string[]; errors?: Record<string, string> }
  | { unreachable: JiraUnreachable }
  | { notJira: true }
  | { redirect: number };
/**
 * Thân `POST /__test__/worklog-assistant/jira/writes` (096 Harness 3): thay **toàn bộ** kịch bản ghi của token. `steps` là hàng
 * đợi theo thứ tự lần ghi của token (hết → mặc định thành công); `perIssue` áp cho mọi lần ghi vào ticket đó, ưu tiên hơn hàng đợi
 * và **không** lấy bước của hàng đợi. `{ token, steps: [] }` = mọi lần ghi thành công.
 */
export interface JiraWritesScript {
  token: string;
  steps: JiraWriteStep[];
  perIssue?: Record<string, JiraWriteStep>;
}
/**
 * Một lần app gọi `addWorklog` (096 Harness 4): thân JSON nguyên văn, chuỗi query ("" khi không có), key `myself` của token
 * (Jira Cloud, 102: `accountId` của `cloudUser`; thân vẫn ba khoá thuần, fake không dựng ADF).
 */
export interface JiraWriteRecord {
  issueKey: string;
  body: unknown;
  query: string;
  asKey: string | null;
}

/** Một bước đọc một worklog theo id (204): `ok` đọc dữ liệu của fake; còn lại là lỗi của lần đọc đó. */
export type JiraWorklogReadStep = { ok: true } | { status: number } | { unreachable: JiraUnreachable } | { notJira: true } | { redirect: number };
/**
 * Một bước sửa ngày worklog (204). `ok`: `keepStarted` = Jira trả 2xx mà không đổi ngày; `timeSpentSeconds` / `comment` = Jira đổi
 * luôn giờ hay mô tả. Bước lỗi có `applied: true` = Jira **đã** sửa rồi mới lỗi (vd. mất phản hồi).
 */
export type JiraWorklogEditStep =
  | { ok: true; keepStarted?: true; timeSpentSeconds?: number; comment?: unknown }
  | { status: number; errorMessages?: string[]; errors?: Record<string, string>; applied?: true }
  | { unreachable: JiraUnreachable; applied?: true }
  | { notJira: true; applied?: true }
  | { redirect: number; applied?: true };
/** Một bước xoá một worklog (207). Bước lỗi có `applied: true` = Jira **đã** xoá rồi mới lỗi. */
export type JiraWorklogDeleteStep =
  | { ok: true }
  | { status: number; errorMessages?: string[]; errors?: Record<string, string>; applied?: true }
  | { unreachable: JiraUnreachable; applied?: true }
  | { notJira: true; applied?: true }
  | { redirect: number; applied?: true };
/** Một lần app gọi `deleteWorklog` (207), mọi kết quả. */
export interface JiraWorklogDeleteRecord {
  issueKey: string;
  worklogId: string;
  asKey: string | null;
}
/** Thân `POST /__test__/worklog-assistant/jira/worklog-edits` (204): thay **toàn bộ** kịch bản đọc/sửa của token; hàng đợi hết → `ok`. */
export interface JiraWorklogEditsScript {
  token: string;
  reads?: JiraWorklogReadStep[];
  steps?: JiraWorklogEditStep[];
  /** (207) */
  deletes?: JiraWorklogDeleteStep[];
}
/** `GET` cùng đường dẫn (204): số lần đọc một worklog và mọi lần sửa từ lần reset gần nhất; `body` nguyên văn (`{ started }`). */
export interface JiraWorklogEdits {
  reads: number;
  edits: Array<{ issueKey: string; worklogId: string; body: unknown; asKey: string | null }>;
}

/** Lý do lỗi một bước của AI giả soạn nháp (095 D-10), cùng giá trị `AiCallFailure.reason` mà fake ném. */
export type WorklogAiFailReason = "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "process_failed";
/**
 * Một bước kịch bản của AI giả soạn nháp (095 D-10), dùng cho đúng một lần app gọi model:
 * - `{ output }`: provider trả `output` nguyên văn (đã "parse", chưa kiểm schema: app tự kiểm theo D-4).
 * - `{ fail }`: provider ném `AiCallFailure(fail)`.
 * Hàng đợi rỗng mà app vẫn gọi → `AiCallFailure("process_failed")` (port ánh xạ thành `failed`).
 */
export type WorklogAiStep = { output: unknown } | { fail: WorklogAiFailReason };

/**
 * Một ví dụ sửa gieo thẳng vào kho ví dụ (099 D-8, `POST /__test__/worklog-assistant/edit-examples`), như khi người dùng sửa nháp
 * AI rồi log: `userText` = câu chat gốc, `aiEntry` = bản AI soạn đầu tiên, `logged` = bản đã log. Vắng cả `ruleSetId` lẫn
 * `ruleVersion` → bộ đang dùng + phiên bản hiện hành của người đó; vắng `createdAt` (ISO UTC) → đồng hồ harness, phần tử sau +1 giây.
 */
export interface EditExampleSeed {
  userText: string;
  aiEntry: { logTicket: string | null; workRef: string | null; durationMinutes: number | null; description: string };
  logged: { date: string; logTicket: string; workRef: string | null; durationMinutes: number; description: string };
  ruleSetId?: number;
  ruleVersion?: number;
  createdAt?: string;
}

/** Một mục của đợt Có gì mới (122, ADR-0059): `tool` = `app` hoặc id tool cấp được; `text` 10–200 ký tự, không từ cấm. */
export interface WhatsNewEntrySeed {
  tool: string;
  audience: "everyone" | "admin";
  kind: "feature" | "fix";
  text: string;
}
/**
 * Một file trong thư mục đợt giả của nhánh fake (125 D-8). `name` khớp `^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$` (không `/`, `\`, `..`);
 * `content` là nội dung nguyên văn (≤ 64 KiB), có thể là JSON hỏng hay file không phải `.json` để mô phỏng file lỗi.
 */
export interface WhatsNewBatchFile {
  name: string;
  content: string;
}
/** Kết quả nạp của `POST /__test__/whats-new/batches` (125 D-8): như báo cáo `WhatsNewCatalog.load()`; `invalid` = tên file lỗi. */
export interface WhatsNewLoadResult {
  ok: true;
  published: number;
  skipped: number;
  invalid: string[];
}
/**
 * Dựng file đợt hợp lệ theo schema 122 (tên file = `<id>.json`, `date` = 10 ký tự đầu `id`, `publish` mặc định `true`,
 * `stories` mặc định `["125"]`). `extra` gộp thêm khoá vào gốc (vd. trường thừa để mô phỏng file lỗi). Chỉ dựng dữ liệu, không gọi app.
 */
export function whatsNewBatchFile(batch: {
  id: string;
  entries: WhatsNewEntrySeed[];
  publish?: boolean;
  stories?: string[];
  date?: string;
  name?: string;
  extra?: Record<string, unknown>;
}): WhatsNewBatchFile {
  const body = {
    id: batch.id,
    date: batch.date ?? batch.id.slice(0, 10),
    publish: batch.publish ?? true,
    stories: batch.stories ?? ["125"],
    entries: batch.entries,
    ...batch.extra,
  };
  return { name: batch.name ?? `${batch.id}.json`, content: `${JSON.stringify(body, null, 2)}\n` };
}
/** Route chưa có thì app trả HTML của SPA (200): coi là lỗi để không nhầm với thành công. */
function pushOk(res: { ok(): boolean; status(): number; headers(): Record<string, string> }, what: string) {
  if (!res.ok() || !(res.headers()["content-type"] ?? "").includes("application/json")) {
    throw new Error(`${what} failed: ${res.status()} (endpoint harness chưa có?)`);
  }
}

/**
 * 156: trạng thái sao lưu khi lần thử gần nhất lỗi. `reason` là mã lỗi (nhận cả mã lạ); `lastGoodAt` là giờ ISO UTC của bản sao
 * định kỳ tốt gần nhất (`null` = chưa có bản nào); `folder` là đường dẫn đầy đủ của `<dataDir>/backups` (`null` = không có).
 */
export interface BackupStatusSeed {
  reason: string;
  lastGoodAt: string | null;
  folder: string | null;
}

/** 174f: lỗi của một lời gọi Slack giả, cùng dạng `SlackCallFailure` của app. */
export type SlackFailureScript =
  | { kind: "slack_error"; code: string }
  | { kind: "rate_limited"; retryAfterSec: number | null }
  | { kind: "http_status"; status: number }
  | { kind: "redirected" }
  | { kind: "bad_response" }
  | { kind: "unreachable"; reason: "dns" | "refused" | "timeout" | "tls" | "reset" | "proxy" | "network" };

/** 176f: lỗi của một lần gọi AI memo giả (`AiCallFailure`); `retryAfterSec` = gateway bảo chờ. */
export interface CatchupAiFailureScript {
  reason: "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "process_failed";
  retryAfterSec?: number;
}

type SeedNoteGroup = "waiting_on_me" | "decided" | "deadline_scope_change" | "open_issue" | "fyi";
/** 177f: một tin trên Slack của memo gieo; `ts` dạng Slack (sai dạng thì không có giờ, không có link). */
export interface SeedMemoMessage {
  ts: string;
  threadTs?: string;
}
export interface SeedMemoChannel {
  workspaceId: number;
  channelId: string;
  /** Vắng thì lấy tên trong Slack giả. */
  name?: string;
  read: "ok" | "not_connected" | "needs_reentry" | "workspace_not_found" | "slack_unreachable" | "slack_error" | "slack_rate_limited" | "timeout" | "too_many_messages";
  counts?: { messages?: number; threadsRead?: number; threadsSkipped?: number; oldThreads?: number; lookbackDays?: number; lookbackNeededDays?: number; messagesWithoutText?: number | null };
  points?: Array<{ group: SeedNoteGroup; text: string; messages: SeedMemoMessage[] }>;
  /** `null` = AI chưa tóm channel này. */
  coverage?: {
    chunks?: number;
    chunksFailed?: number;
    chunksNotRun?: number;
    truncated?: number;
    messagesUnsummarized?: number;
    messagesUncited?: number;
    discardedPoints?: number;
    threadsUnjudged?: string[];
    threadsWithoutPoints?: string[];
  } | null;
  mentions?: Array<SeedMemoMessage & { kind: "tag" | "name" }>;
}
/** 177f: memo đã có kết quả. `pointCodes` dạng `ch<n>-p<m>` (channel thứ n, ý thứ m). Vắng `merge`: mỗi ý một mục. */
export interface SeedMemo {
  username?: string;
  from: string;
  to: string;
  status: "done" | "partial" | "failed";
  reason?: string;
  aiCalls?: number;
  channels: SeedMemoChannel[];
  merge?: {
    status: "done" | "skipped" | "too_large" | "failed" | "stopped";
    reason?: string;
    discardedItems?: number;
    items?: Array<{ group: SeedNoteGroup; text: string; pointCodes: string[] }>;
  };
}

/** 175f: một channel của Slack giả; khoá vắng = công khai, không dùng chung; `isExtShared: null` = Slack không nói rõ. */
export interface SlackChannelSeed {
  id: string;
  name: string;
  isPrivate?: boolean;
  isOrgShared?: boolean;
  isExtShared?: boolean | null;
}

/** 220: số đếm lượt dùng của một người, một tool, một ngày VN. */
export interface UsageDay {
  day: string;
  userId: number;
  tool: string;
  opens: number;
  actions: number;
}
/** 220: số người dùng cùng lúc cao nhất của một ngày VN, `at` là giờ đạt số đó. */
export interface UsagePeak {
  day: string;
  users: number;
  at: string;
}

/** 224: số đếm lượt dùng cần dựng cho một người (theo username), một tool, một ngày VN. */
export interface SeedUsageDay {
  username: string;
  tool: string;
  day: string;
  opens?: number;
  actions?: number;
}

/** 221: một dòng chi tiết lỗi; `userId` là `null` khi lỗi không của ai, `source` là đường route, tên tiến trình hay vị trí trong file JS. */
export interface ErrorEventRow {
  day: string;
  userId: number | null;
  tool: string;
  kind: "system" | "external" | "web" | "input";
  code: string;
  source: string;
  firstAt: string;
  lastAt: string;
  count: number;
}
/** 221: số đếm lỗi của một ngày VN. */
export type ErrorDayRow = Pick<ErrorEventRow, "day" | "userId" | "tool" | "kind" | "code" | "count">;

/** 225: một dòng chi tiết lỗi dựng sẵn; `username: null` = việc nền của app; `at`, `until` là ISO UTC trong cùng một ngày VN. */
export interface SeedError {
  username: string | null;
  tool: string;
  kind: "system" | "external" | "web" | "input";
  /** Mã đúng như lưu: `mã` hoặc `mã:lý_do`. */
  code: string;
  source?: string;
  at: string;
  until?: string;
  count?: number;
}

/** 226: một chuỗi số đo tốc độ cần dựng; `at` là ISO UTC, `times` lần giống nhau (mặc định 1). */
export interface SeedTiming {
  at: string;
  tool: string;
  /** `request`: `name` là đường route. `external`: `name` là `github|jira|slack|ai`. `wait`: `translate` (hàng đợi dịch) hoặc `stall` (app đứng). */
  kind: "request" | "external" | "wait";
  name: string;
  ms: number;
  outcome?: "ok" | "failed" | "limited";
  times?: number;
}
/** 226: một lần đọc số của máy; dung lượng tính bằng byte. */
export interface SeedMachineReading {
  at: string;
  cpuPercent: number | null;
  ramUsedBytes: number;
  ramTotalBytes: number;
  appRamBytes: number;
  diskFreeBytes: number | null;
  diskTotalBytes: number | null;
}

/** 223: cách chọn người nhận khi test gửi tin; `people` theo username (harness đổi sang id). */
export type SeedMessageTo = { kind: "people"; usernames: string[] } | { kind: "tool"; tool: string } | { kind: "everyone" };
/** 234: việc một tin nói tới, đúng dạng `about` của `POST /api/admin/messages`. `to: null` = lúc gửi vẫn đang hỏng. */
export type SeedAbout =
  | { kind: "outage"; service: "github" | "jira" | "slack" | "ai"; from: string; to: string | null }
  | { kind: "error"; tool: string; code: string };
export interface SentMessageRow {
  id: number;
  level: "info" | "important";
  body: string;
  recipients: number;
  read: number;
  recalled: { at: string; by: string | null } | null;
  /** 234: việc tin nói tới; tin thường là `null`. */
  about: SeedAbout | null;
}

/** 230: một lượt dọn nội dung issue đã đóng (`lastRun` của `GET /api/issue-cleanup`). */
export interface IssueCleanupRun {
  startedAt: string;
  finishedAt: string;
  cleaned: number;
  bytes: number;
  cacheEntries: number;
  cacheBytes: number;
  unconfirmed: number;
  githubFailed: string | null;
}
/** 230: phần của `GET /api/issue-cleanup/preview` mà Given cần. */
export interface IssueCleanupPreview {
  previewId: string;
  issues: Array<{ id: string; askGitHub: boolean }>;
  bytes: number;
  cache: { entries: number; bytes: number };
  kept: Record<string, number>;
}

/** Client cho test-harness API. Spec dùng `harness` thay vì gọi /__test__ trực tiếp. */
export class Harness {
  constructor(private readonly api: APIRequestContext) {}
  async reset() {
    await this.api.post("/__test__/reset");
  }
  async seedIssues(issues: SeedIssue[]) {
    await this.api.post("/__test__/github/issues", { data: issues });
  }
  async setClock(nowIso: string) {
    await this.api.post("/__test__/clock", { data: { now: nowIso } });
  }
  /** 225: thêm thẳng các dòng lỗi (và số đếm ngày) ở giờ bất kỳ, không gộp. Một dòng sai thì 400, không ghi gì → throw. */
  async seedErrors(events: SeedError[]) {
    const data = events.map(({ code: full, ...event }) => {
      const [code, detail] = full.split(":");
      return { ...event, code, ...(detail === undefined ? {} : { detail }) };
    });
    const res = await this.api.post("/__test__/errors", { data: { events: data } });
    pushOk(res, "POST /__test__/errors");
  }
  /** 226: thêm thẳng số đo tốc độ và số của máy ở giờ bất kỳ. Một dòng sai thì 400, không ghi gì → throw. Mỗi lần gọi tối đa 1000 số đo, 400 lần đọc máy. */
  async seedSpeed(data: { timings?: SeedTiming[]; machine?: SeedMachineReading[] }) {
    const res = await this.api.post("/__test__/speed", { data });
    pushOk(res, "POST /__test__/speed");
  }
  /** Chạy một chu kỳ poll (005b); trả `PollReport`. Chu kỳ đầu sau reset là BASELINE. */
  async runPoll(): Promise<{ status: string; stats?: Record<string, unknown>; cause?: unknown; projects?: Array<{ seq: number; projectId: string; report: { status: string } }> }> {
    return (await this.api.post("/__test__/poll")).json();
  }
  /** Chạy hàng đợi dịch (006) tới khi hết job chạy được tại giờ hiện tại; trả `TranslationReport`. */
  async runTranslation(): Promise<{ ok: number; retried: number; failed: number; skipped: number; remaining: number }> {
    return (await this.api.post("/__test__/translate")).json();
  }
  /**
   * Làm `count` lần dịch kế tiếp lỗi với `reason` (timeout, process_failed, bad_output, input_too_large, output_too_large, not_configured).
   * (116, D-9) `detail`: lý do AI giữ ở `TranslationFailure.detail` như khi LiteLLM trả lỗi key (`key_rejected` 401, `access_denied` 403,
   * `rate_limited` 429; cả `unreachable`, `credential_unsupported`), thường đi với `reason = "process_failed"`. Có `detail` mà route
   * từ chối (harness chưa có / giá trị lạ) → throw.
   */
  async failTranslations(count: number, reason: string, detail?: string) {
    const res = await this.api.post("/__test__/translator/failures", { data: detail === undefined ? { count, reason } : { count, reason, detail } });
    if (detail !== undefined) pushOk(res, "POST /__test__/translator/failures (detail)");
  }
  /** Các lần dịch kế tiếp treo tới `releaseTranslations()`. */
  async holdTranslations() {
    await this.api.post("/__test__/translator/hold");
  }
  async releaseTranslations() {
    await this.api.post("/__test__/translator/release");
  }
  /** Bắt đầu dịch (bơm hàng đợi) mà không chờ xong. */
  async startTranslation() {
    await this.api.post("/__test__/translate/start");
  }
  /** `count` lần gọi GitHubGateway kế tiếp ném `GitHubFailure(reason)` (not_authenticated, network, timeout, ...). */
  async failGitHub(count: number, reason: string) {
    await this.api.post("/__test__/github/failures", { data: { count, reason } });
  }
  /**
   * 104 (D-4): thay **toàn bộ** tập login mà `FakeGitHub.findUser` biết (so không phân biệt hoa thường, trả login như đã nạp).
   * Mặc định (sau `reset`) rỗng: GitHub giả không biết login nào, kể cả `fake-user`. Không xoá bộ đếm, không phát tín hiệu đẩy.
   * Route chưa có hoặc body sai → throw (không nhầm với thành công).
   */
  async setGitHubUsers(logins: string[]) {
    const res = await this.api.post("/__test__/github/users", { data: { logins } });
    pushOk(res, "POST /__test__/github/users");
  }
  /**
   * 104 (D-4): `count` lần gọi `FakeGitHub.findUser` kế tiếp ném `GitHubFailure(reason)`. Công tắc riêng: **không** dùng chung
   * bộ đếm với `failGitHub` (lần tra login không tiêu lỗi đã cài cho poller), và `failGitHub` không làm `findUser` lỗi.
   * `reset` xoá. Route chưa có hoặc body sai → throw.
   */
  async failGitHubUserLookup(count: number, reason: string) {
    const res = await this.api.post("/__test__/github/user-lookup-failures", { data: { count, reason } });
    pushOk(res, "POST /__test__/github/user-lookup-failures");
  }
  /**
   * 104 (D-4): số lần app gọi `FakeGitHub.findUser` (mọi login, mọi kết quả, kể cả lần bị làm lỗi) từ lần `reset` gần nhất.
   * Không trả login. Route chưa có hoặc sai dạng → throw.
   */
  async gitHubUserLookups(): Promise<number> {
    const res = await this.api.get("/__test__/github/user-lookups");
    pushOk(res, "GET /__test__/github/user-lookups");
    const { lookups } = (await res.json()) as { lookups?: unknown };
    if (typeof lookups !== "number") throw new Error("GET /__test__/github/user-lookups sai dạng (harness 104 chưa có?)");
    return lookups;
  }
  /** Đặt kết quả cho mọi lần kiểm Claude CLI kế tiếp (tới khi đặt lại hoặc reset). Mặc định: ok, version "0.0.0-fake". */
  async setClaudeCliProbe(result: ClaudeCliProbeResult) {
    await this.api.post("/__test__/claude-cli/probe", { data: result });
  }
  /** `false`: mô phỏng config.json không có `project` (022). `reset` khôi phục về đã cấu hình. */
  async setProjectConfigured(configured: boolean) {
    const res = await this.api.post("/__test__/project", { data: { configured } });
    if (!res.ok()) throw new Error(`POST /__test__/project failed: ${res.status()}`);
  }
  /** Đồng bộ danh sách project đang theo dõi như khi khởi động (013a, `SyncConfiguredProjects`). `reset` về `[org:fake/1]`. */
  async setProjects(projects: ProjectSpec[]) {
    const res = await this.api.post("/__test__/projects", { data: { projects } });
    if (!res.ok()) throw new Error(`POST /__test__/projects failed: ${res.status()}`);
  }
  /** Nạp board riêng cho một project (013a); board chưa nạp là rỗng. `seedIssues` vẫn là board của org:fake/1. */
  async seedBoard(board: BoardSeed) {
    const res = await this.api.post("/__test__/github/board", { data: board });
    if (!res.ok()) throw new Error(`POST /__test__/github/board failed: ${res.status()}`);
  }
  /** Bản dịch cố định theo text nguồn (010): mục khớp đúng khoá trả bản đã nạp, mục khác giữ "[vi] " + text. `reset` xoá. */
  async setTranslationOutputs(outputs: Record<string, string>) {
    const res = await this.api.post("/__test__/translator/outputs", { data: { outputs } });
    if (!res.ok()) throw new Error(`POST /__test__/translator/outputs failed: ${res.status()}`);
  }
  /** Đặt BuildInfo của app fake (020a); `null` về mặc định `dev` (chạy từ mã nguồn). `reset` cũng về `dev`. */
  async setBuildInfo(info: { version: string; commit: string | null } | null) {
    const res = await this.api.post("/__test__/build-info", { data: info });
    if (!res.ok()) throw new Error(`POST /__test__/build-info failed: ${res.status()}`);
  }
  /** Xoá mọi tài khoản và phiên → app ở trạng thái `setup_required` (029). `reset` tạo lại admin mặc định. */
  async clearAccounts() {
    const res = await this.api.post("/__test__/identity/clear");
    if (!res.ok()) throw new Error(`POST /__test__/identity/clear failed: ${res.status()}`);
  }
  /** Tạo tài khoản qua chính sách username/mật khẩu của app (029); `role` mặc định `admin`. */
  async createAccount(account: { username: string; password: string; role?: "admin" | "member" }) {
    const res = await this.api.post("/__test__/identity/accounts", { data: account });
    if (!res.ok()) throw new Error(`POST /__test__/identity/accounts failed: ${res.status()}`);
  }
  /** Tạo phiên mới cho tài khoản (hạn theo đồng hồ hiện tại); trả tên cookie và token để gắn vào browser context. */
  async createSession(username: string): Promise<{ cookieName: string; token: string }> {
    const res = await this.api.post("/__test__/identity/sessions", { data: { username } });
    if (!res.ok()) throw new Error(`POST /__test__/identity/sessions failed: ${res.status()}`);
    return res.json();
  }
  /** Thay toàn bộ quyền truy cập tool/project của một member qua `SetUserAccess` (030); `[]` = thu hồi hết. */
  async setAccess(username: string, tools: Array<{ tool: string; projects?: string[] }>) {
    const res = await this.api.put("/__test__/identity/access", { data: { username, tools } });
    if (!res.ok()) throw new Error(`PUT /__test__/identity/access failed: ${res.status()}`);
  }
  /** Đặt lại mật khẩu bằng use case `ResetPassword` với mật khẩu tạm cố định (060): bật cờ buộc đổi, thu hồi mọi phiên. */
  async resetPassword(username: string, temporaryPassword: string): Promise<{ userId: number; revoked: number }> {
    const res = await this.api.post("/__test__/identity/reset-password", { data: { username, temporaryPassword } });
    if (!res.ok()) throw new Error(`POST /__test__/identity/reset-password failed: ${res.status()}`);
    return res.json();
  }
  /** Mọi request `/api/*` kế tiếp coi như đến từ địa chỉ này; `null` = địa chỉ socket thật. `reset` về `null`. */
  async setClientAddress(address: string | null) {
    const res = await this.api.post("/__test__/identity/client-address", { data: { address } });
    if (!res.ok()) throw new Error(`POST /__test__/identity/client-address failed: ${res.status()}`);
  }
  /**
   * 052: phát tín hiệu thay đổi qua đúng đường lọc người nhận như tín hiệu thật. `"all"` = mọi chủ đề.
   * Chủ đề lạ hoặc sai dạng → 400 (throw).
   */
  async signalChange(topics: string[] | "all") {
    const res = await this.api.post("/__test__/push/signal", { data: { topics } });
    pushOk(res, "POST /__test__/push/signal");
  }
  /** 052: các kết nối đẩy (`GET /api/events`) đang mở, mỗi kết nối một phần tử. */
  async pushConnections(): Promise<Array<{ userId: number; username: string }>> {
    const res = await this.api.get("/__test__/push/connections");
    pushOk(res, "GET /__test__/push/connections");
    return ((await res.json()) as { connections: Array<{ userId: number; username: string }> }).connections;
  }
  /** 052: server đóng mọi luồng đẩy đang mở (mô phỏng mất mạng, restart). */
  async dropPushConnections() {
    const res = await this.api.post("/__test__/push/drop");
    pushOk(res, "POST /__test__/push/drop");
  }
  /** 052: `true` thì `GET /api/events` trả 503 `push_unavailable` (không nối được). `reset` tắt. */
  async refusePush(refuse: boolean) {
    const res = await this.api.post("/__test__/push/refuse", { data: { refuse } });
    pushOk(res, "POST /__test__/push/refuse");
  }
  /**
   * 032: đặt chế độ mạng của app fake trong bộ nhớ (không đổi bind). `string[]` = chế độ lan với các host đó
   * (host đầu tiên là địa chỉ chia sẻ cho link mời); `null` = loopback. `reset` về loopback.
   * Route chưa có hoặc body sai → throw (không nhầm với thành công).
   */
  async setNetwork(lanHosts: string[] | null) {
    const res = await this.api.post("/__test__/network", { data: { lanHosts } });
    pushOk(res, "POST /__test__/network");
  }
  /**
   * 067: mô phỏng khoá chủ của Kho bí mật AI. `lost` = khoá chủ biến mất; `corrupt` = file khoá sai định dạng.
   * Cả hai làm giá trị đã niêm phong thành "cần nhập lại" (lần lưu kế tiếp tạo khoá mới). `reset` về khoá fake rỗng.
   * Route chưa có hoặc state lạ → throw (không nhầm với thành công).
   */
  async setAiMasterKey(state: "lost" | "corrupt") {
    const res = await this.api.post("/__test__/ai-secrets/master-key", { data: { state } });
    pushOk(res, "POST /__test__/ai-secrets/master-key");
  }
  /**
   * 068 (D-6): đặt kịch bản cho `FakeAiGateway` (thay cho LiteLLM `GET /v1/models`) cho mọi lần gọi kế tiếp
   * tới khi đặt lại hoặc `reset` (mặc định `{ models: [] }`, không `acceptToken`).
   * - `{ models, acceptToken? }`: trả danh sách id nguyên văn; có `acceptToken` thì token khác → HTTP 401.
   * - `{ status }` (300–599): trả HTTP lỗi đó. `{ unreachable: kind }`: không có HTTP response. `{ badResponse: true }`: 2xx sai dạng.
   * Đặt kịch bản không xoá bộ đếm lần gọi (chỉ `reset` xoá). Route chưa có hoặc body sai → throw.
   */
  async setAiGateway(script: AiGatewayScript) {
    const res = await this.api.post("/__test__/ai-secrets/gateway", { data: script });
    pushOk(res, "POST /__test__/ai-secrets/gateway");
  }
  /**
   * 068 (D-6): số lần app đã gọi gateway giả từ lần `reset` gần nhất (mọi kịch bản, kể cả lần bị 401 vì
   * `acceptToken`) và kiểu header xác thực của lần gọi cuối (`null` khi chưa gọi). Không trả token hay URL.
   */
  async aiGatewayCalls(): Promise<{ calls: number; lastAuthHeader: "bearer" | "x-api-key" | null }> {
    const res = await this.api.get("/__test__/ai-secrets/gateway");
    pushOk(res, "GET /__test__/ai-secrets/gateway");
    return res.json();
  }
  /**
   * 071 (D-9): các lần gọi engine dịch từ lần `reset` gần nhất, theo thứ tự. Ghi khi engine được gọi (lần trượt
   * cache; lần trúng cache không ghi), trước `hold` và trước lỗi nạp bằng `failTranslations` (lần gọi bị làm lỗi vẫn
   * ghi). Credential không dùng được (`not_configured` trước khi gọi engine) không ghi. Không trả token hay URL.
   * Route chưa có → throw (không nhầm với thành công).
   */
  async translatorEngineCalls(): Promise<EngineCall[]> {
    const res = await this.api.get("/__test__/translator/engine-calls");
    pushOk(res, "GET /__test__/translator/engine-calls");
    return ((await res.json()) as { calls: EngineCall[] }).calls;
  }
  /**
   * 088 (D-4): đặt kịch bản cho `FakeJiraGateway` cho mọi lần `checkServer` kế tiếp tới khi đặt lại hoặc `reset`
   * (mặc định `{ serverInfo: { version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" } }`).
   * Đặt kịch bản không xoá bộ đếm lần gọi (chỉ `reset` xoá). Route chưa có hoặc body sai → throw.
   */
  async setJiraServer(script: JiraServerScript) {
    const res = await this.api.post("/__test__/worklog-assistant/jira", { data: script });
    pushOk(res, "POST /__test__/worklog-assistant/jira");
  }
  /**
   * 088 (D-4): số lần app gọi `FakeJiraGateway.checkServer` từ lần `reset` gần nhất (mọi kịch bản). Không trả URL
   * (địa chỉ truyền vào fake chỉ unit đọc). Route chưa có → throw (không nhầm với thành công).
   */
  async jiraCalls(): Promise<number> {
    const res = await this.api.get("/__test__/worklog-assistant/jira");
    pushOk(res, "GET /__test__/worklog-assistant/jira");
    return ((await res.json()) as { calls: number }).calls;
  }
  /**
   * 089 (D-9): đặt phản hồi `myself` của `FakeJiraGateway.whoAmI` cho một token (thay phản hồi cũ của token đó;
   * token khác giữ nguyên). Không xoá bộ đếm, không phát tín hiệu đẩy. `reset` làm bảng token rỗng.
   * Route chưa có hoặc body sai → throw (không nhầm với thành công).
   */
  async setJiraMyself(script: JiraMyselfScript) {
    const res = await this.api.post("/__test__/worklog-assistant/jira/myself", { data: script });
    pushOk(res, "POST /__test__/worklog-assistant/jira/myself");
  }
  /**
   * 089 (D-9): số lần app gọi `FakeJiraGateway.whoAmI` (mọi token, mọi phản hồi) từ lần `reset` gần nhất, đọc trường
   * `myselfCalls` của `GET /__test__/worklog-assistant/jira` (trường `calls` của 088 vẫn chỉ đếm `checkServer`).
   * Không trả token hay URL. Route chưa có hoặc chưa có trường → throw.
   */
  async jiraMyselfCalls(): Promise<number> {
    const res = await this.api.get("/__test__/worklog-assistant/jira");
    pushOk(res, "GET /__test__/worklog-assistant/jira");
    const { myselfCalls } = (await res.json()) as { myselfCalls?: unknown };
    if (typeof myselfCalls !== "number") {
      throw new Error("GET /__test__/worklog-assistant/jira chưa có trường myselfCalls (harness 089 chưa có?)");
    }
    return myselfCalls;
  }
  /**
   * 090 (D-10): đặt (thay) dữ liệu worklog hoặc kịch bản lỗi của `FakeJiraGateway.listWorklogs` cho một token; token khác giữ
   * nguyên. Không xoá bộ đếm, không phát tín hiệu đẩy. `reset` làm dữ liệu của mọi token rỗng.
   * Route chưa có hoặc body sai → throw (không nhầm với thành công).
   */
  async setJiraWorklogs(script: JiraWorklogsScript) {
    const res = await this.api.post("/__test__/worklog-assistant/jira/worklogs", { data: script });
    pushOk(res, "POST /__test__/worklog-assistant/jira/worklogs");
  }
  /**
   * 090 (D-10): số lần app gọi `FakeJiraGateway.listWorklogs` (mọi token, mọi kết quả) từ lần `reset` gần nhất, đọc trường
   * `worklogReads` của `GET /__test__/worklog-assistant/jira`. Không trả token, URL hay cửa sổ JQL. Route chưa có hoặc chưa có
   * trường → throw.
   */
  async jiraWorklogReads(): Promise<number> {
    const res = await this.api.get("/__test__/worklog-assistant/jira");
    pushOk(res, "GET /__test__/worklog-assistant/jira");
    const { worklogReads } = (await res.json()) as { worklogReads?: unknown };
    if (typeof worklogReads !== "number") {
      throw new Error("GET /__test__/worklog-assistant/jira chưa có trường worklogReads (harness 090 chưa có?)");
    }
    return worklogReads;
  }
  /**
   * 204: đặt (thay) kịch bản đọc và sửa một worklog của một token. Route chưa có hoặc body sai → throw.
   */
  async setJiraWorklogEdits(script: JiraWorklogEditsScript) {
    const res = await this.api.post("/__test__/worklog-assistant/jira/worklog-edits", { data: script });
    pushOk(res, "POST /__test__/worklog-assistant/jira/worklog-edits");
  }
  /** 204: `{ reads, edits }` của lần đọc/sửa một worklog từ lần `reset` gần nhất. Sai dạng → throw. */
  async jiraWorklogEdits(): Promise<JiraWorklogEdits> {
    const res = await this.api.get("/__test__/worklog-assistant/jira/worklog-edits");
    pushOk(res, "GET /__test__/worklog-assistant/jira/worklog-edits");
    const body = (await res.json()) as Partial<JiraWorklogEdits>;
    if (typeof body.reads !== "number" || !Array.isArray(body.edits)) throw new Error("GET /__test__/worklog-assistant/jira/worklog-edits sai dạng");
    return { reads: body.reads, edits: body.edits };
  }
  /** 207: mọi lần app gọi `deleteWorklog` từ lần `reset` gần nhất, theo thứ tự. Route chưa có hoặc sai dạng → throw. */
  async jiraWorklogDeletes(): Promise<JiraWorklogDeleteRecord[]> {
    const res = await this.api.get("/__test__/worklog-assistant/jira/worklog-deletes");
    pushOk(res, "GET /__test__/worklog-assistant/jira/worklog-deletes");
    const { deletes } = (await res.json()) as { deletes?: unknown };
    if (!Array.isArray(deletes)) throw new Error("GET /__test__/worklog-assistant/jira/worklog-deletes sai dạng");
    return deletes as JiraWorklogDeleteRecord[];
  }
  /**
   * 092 (D-11): bật/tắt tự đếm ngày thiếu của nhánh fake (`ShortDayTracker.autoRefresh`). Tắt: không bao giờ tự đọc Jira để
   * đếm (`GET /api/worklog-assistant/reminder` trả bản đếm còn tươi nếu có, không thì `counting`). Mặc định (sau `reset`) tắt,
   * để số lần đọc Jira của 090/091 giữ nguyên. Không phát tín hiệu đẩy. Route chưa có hoặc body sai → throw.
   */
  async setReminderAutoRefresh(on: boolean) {
    const res = await this.api.post("/__test__/worklog-assistant/reminder", { data: { autoRefresh: on } });
    pushOk(res, "POST /__test__/worklog-assistant/reminder");
  }
  /**
   * 092 (D-11): `{ autoRefresh, refreshes }` của bản đếm ngày thiếu: `refreshes` = số lần làm mới ở nền đã **xong** (thành công,
   * lỗi hay cửa sổ rỗng) từ lần `reset` gần nhất. Không trả số đếm, ngày, token. Route chưa có hoặc sai dạng → throw.
   */
  async reminderState(): Promise<{ autoRefresh: boolean; refreshes: number }> {
    const res = await this.api.get("/__test__/worklog-assistant/reminder");
    pushOk(res, "GET /__test__/worklog-assistant/reminder");
    const body = (await res.json()) as { autoRefresh?: unknown; refreshes?: unknown };
    if (typeof body.autoRefresh !== "boolean" || typeof body.refreshes !== "number") {
      throw new Error("GET /__test__/worklog-assistant/reminder sai dạng (harness 092 chưa có?)");
    }
    return { autoRefresh: body.autoRefresh, refreshes: body.refreshes };
  }
  /** 092 (D-11): số lần làm mới bản đếm ngày thiếu đã xong từ lần `reset` gần nhất (trường `refreshes` của `reminderState`). */
  async reminderRefreshes(): Promise<number> {
    return (await this.reminderState()).refreshes;
  }
  /**
   * 095 (D-10): thay hàng đợi kịch bản của AI giả soạn nháp (`FakeAiProvider` nhánh fake của port `DraftAssistantAi`); mỗi lần app
   * gọi model lấy một bước đầu hàng đợi. Không xoá bộ đếm. `reset` làm hàng đợi rỗng. Route chưa có hoặc body sai → throw.
   */
  async setWorklogAi(steps: WorklogAiStep[]) {
    const res = await this.api.post("/__test__/worklog-assistant/ai", { data: { steps } });
    pushOk(res, "POST /__test__/worklog-assistant/ai");
  }
  /**
   * 095 (D-10): `{ calls, lastModel }` của AI giả soạn nháp từ lần `reset` gần nhất: `calls` = số lần app gọi model (mọi bước, kể cả
   * bước lỗi và lần gọi khi hàng đợi rỗng); `lastModel` = `credential.model` của lần gọi cuối (`null` khi chưa gọi). Không trả
   * token hay URL. Route chưa có hoặc sai dạng → throw.
   * 099: route có thêm khoá `lastExamples`, nhưng hàm này vẫn chỉ trả đúng hai khoá (e2e 095/098 so `toEqual` cả object); đọc
   * `lastExamples` bằng `worklogAiLastExamples()`.
   */
  async worklogAiCalls(): Promise<{ calls: number; lastModel: string | null }> {
    const res = await this.api.get("/__test__/worklog-assistant/ai");
    pushOk(res, "GET /__test__/worklog-assistant/ai");
    const body = (await res.json()) as { calls?: unknown; lastModel?: unknown };
    if (typeof body.calls !== "number" || !(body.lastModel === null || typeof body.lastModel === "string")) {
      throw new Error("GET /__test__/worklog-assistant/ai sai dạng (harness 095 chưa có?)");
    }
    return { calls: body.calls, lastModel: body.lastModel };
  }
  /**
   * 099 (D-8): khoá `lastExamples` của `GET /__test__/worklog-assistant/ai` = khoá `examples` trong JSON `content` mà app gửi cho
   * provider AI giả ở **lần gọi gần nhất** (lượt chat soạn nháp); `null` khi chưa gọi từ lần `reset`, `content` không phải JSON object
   * hoặc không có khoá `examples` (vd lần gọi xem lại instruction 098). Route chưa có, thiếu khoá hoặc sai kiểu → throw (không nhầm
   * với "không có ví dụ").
   */
  async worklogAiLastExamples(): Promise<unknown[] | null> {
    const res = await this.api.get("/__test__/worklog-assistant/ai");
    pushOk(res, "GET /__test__/worklog-assistant/ai");
    const body = (await res.json()) as { lastExamples?: unknown };
    if (!("lastExamples" in body)) {
      throw new Error("GET /__test__/worklog-assistant/ai chưa có trường lastExamples (harness 099 chưa có?)");
    }
    if (!(body.lastExamples === null || Array.isArray(body.lastExamples))) {
      throw new Error("GET /__test__/worklog-assistant/ai: lastExamples sai kiểu (harness 099)");
    }
    return body.lastExamples;
  }
  /**
   * 099 (D-8): gieo ví dụ sửa cho tài khoản `username` qua đúng `EditExampleRepository.add` (cùng luật cắt 50 mỗi người); trả id
   * theo thứ tự gieo. 1–60 phần tử. Người dùng chưa có bộ đang dùng mà phần tử vắng `ruleSetId` → 409 (throw); body sai → 400
   * (throw), không ghi gì. Không phát tín hiệu đẩy. Route chưa có → throw.
   */
  async seedEditExamples(username: string, examples: EditExampleSeed[]): Promise<number[]> {
    const res = await this.api.post("/__test__/worklog-assistant/edit-examples", { data: { username, examples } });
    if (!res.ok() || !(res.headers()["content-type"] ?? "").includes("application/json")) {
      throw new Error(`POST /__test__/worklog-assistant/edit-examples failed: ${res.status()} ${await res.text()} (harness 099 chưa có?)`);
    }
    const { ids } = (await res.json()) as { ids?: unknown };
    if (!Array.isArray(ids) || ids.length !== examples.length || !ids.every((id) => Number.isSafeInteger(id) && (id as number) > 0)) {
      throw new Error("POST /__test__/worklog-assistant/edit-examples sai dạng (harness 099)");
    }
    return ids as number[];
  }
  /**
   * 205/206: chạy một vòng tự log tại giờ hiện tại của đồng hồ (app fake không có bộ hẹn giờ riêng). Chờ vòng xong. Route chưa có → throw.
   */
  async runAutoLog() {
    const res = await this.api.post("/__test__/worklog-assistant/auto-log/run");
    pushOk(res, "POST /__test__/worklog-assistant/auto-log/run");
  }
  /**
   * 096 (Harness 1): thêm ticket vào tập ticket của một token (`{ token, issues }`) hoặc đặt kịch bản `readIssue` cho một khoá
   * (`{ token, script }`). Không xoá bộ đếm, không phát tín hiệu đẩy. `reset` xoá tập ticket thêm và kịch bản.
   * Route chưa có hoặc body sai → throw (không nhầm với thành công).
   */
  async setJiraIssues(script: JiraIssuesScript) {
    const res = await this.api.post("/__test__/worklog-assistant/jira/issues", { data: script });
    pushOk(res, "POST /__test__/worklog-assistant/jira/issues");
  }
  /**
   * 096 (Harness 3): thay kịch bản ghi worklog của một token (hàng đợi `steps` + `perIssue`). Không xoá bộ đếm hay bản ghi lần ghi.
   * `reset` xoá mọi kịch bản. Route chưa có hoặc body sai → throw.
   */
  async setJiraWrites(script: JiraWritesScript) {
    const res = await this.api.post("/__test__/worklog-assistant/jira/writes", { data: script });
    pushOk(res, "POST /__test__/worklog-assistant/jira/writes");
  }
  /**
   * 096 (Harness 4): mọi lần app gọi `FakeJiraGateway.addWorklog` (mọi token, mọi kết quả, kể cả lần bị kịch bản làm lỗi) từ lần
   * `reset` gần nhất, theo thứ tự. Không trả token hay URL. Route chưa có hoặc sai dạng → throw.
   */
  async jiraWrites(): Promise<JiraWriteRecord[]> {
    const res = await this.api.get("/__test__/worklog-assistant/jira/writes");
    pushOk(res, "GET /__test__/worklog-assistant/jira/writes");
    const { writes } = (await res.json()) as { writes?: unknown };
    if (!Array.isArray(writes)) throw new Error("GET /__test__/worklog-assistant/jira/writes sai dạng (harness 096 chưa có?)");
    return writes as JiraWriteRecord[];
  }
  /**
   * 096 (Harness 5): số lần app gọi `FakeJiraGateway.readIssue` (mọi token, mọi kết quả) từ lần `reset` gần nhất, đọc trường
   * `issueReads` của `GET /__test__/worklog-assistant/jira`. Route chưa có hoặc chưa có trường → throw.
   */
  async jiraIssueReads(): Promise<number> {
    return this.jiraCounter("issueReads");
  }
  /**
   * 096 (Harness 5): số lần app gọi `FakeJiraGateway.addWorklog` (mọi token, mọi kết quả) từ lần `reset` gần nhất, đọc trường
   * `worklogWrites` của `GET /__test__/worklog-assistant/jira`. Route chưa có hoặc chưa có trường → throw.
   */
  async jiraWorklogWrites(): Promise<number> {
    return this.jiraCounter("worklogWrites");
  }
  private async jiraCounter(field: "issueReads" | "worklogWrites"): Promise<number> {
    const res = await this.api.get("/__test__/worklog-assistant/jira");
    pushOk(res, "GET /__test__/worklog-assistant/jira");
    const value = ((await res.json()) as Record<string, unknown>)[field];
    if (typeof value !== "number") {
      throw new Error(`GET /__test__/worklog-assistant/jira chưa có trường ${field} (harness 096 chưa có?)`);
    }
    return value;
  }
  /**
   * 125 (D-8): **thay** toàn bộ thư mục đợt giả của nhánh fake bằng `files` (0–20 file) rồi gọi lại đúng `WhatsNewCatalog.load()`
   * như lúc khởi động; trả báo cáo nạp. `[]` = không còn đợt nào. Mặc định (sau `reset`) thư mục rỗng; app fake không bao giờ đọc
   * `apps/app/whats-new` của repo. Không phát tín hiệu đẩy, không đụng dấu đã xem. Route chưa có, body sai (400) hay sai dạng → throw.
   */
  async seedWhatsNewBatches(files: WhatsNewBatchFile[]): Promise<WhatsNewLoadResult> {
    const res = await this.api.post("/__test__/whats-new/batches", { data: { files } });
    pushOk(res, "POST /__test__/whats-new/batches");
    const body = (await res.json()) as Partial<WhatsNewLoadResult>;
    if (
      body.ok !== true ||
      typeof body.published !== "number" ||
      typeof body.skipped !== "number" ||
      !Array.isArray(body.invalid) ||
      !body.invalid.every((f) => typeof f === "string")
    ) {
      throw new Error("POST /__test__/whats-new/batches sai dạng (harness 125 chưa có?)");
    }
    return body as WhatsNewLoadResult;
  }
  /**
   * 156: đặt trạng thái sao lưu của app fake (fake không sao lưu thật); `null` = không lỗi (mặc định, và sau `reset`).
   * Không tự phát tín hiệu đẩy: trang đang mở cần tải lại hoặc `signalChange`. Route chưa có hoặc body sai → throw.
   */
  async setBackupStatus(status: BackupStatusSeed | null) {
    const res = await this.api.post("/__test__/backup-status", { headers: { "content-type": "application/json" }, data: JSON.stringify(status) });
    pushOk(res, "POST /__test__/backup-status");
  }
  /**
   * 174f: đổi câu trả lời `auth.test` của workspace giả giữ `token` (khoá vắng giữ nguyên; `scopes: null` = không đọc được quyền).
   * Route chưa có, body sai hay token lạ → throw. `reset` đưa Slack giả về ban đầu.
   */
  async setSlackWorkspace(token: string, changes: { scopes?: string[] | null; url?: string | null; enterpriseId?: string | null; isEnterpriseInstall?: boolean }) {
    const res = await this.api.post("/__test__/slack-catchup/slack/workspace", { data: { token, ...changes } });
    pushOk(res, "POST /__test__/slack-catchup/slack/workspace");
  }
  /**
   * 174f: xếp lỗi cho các lời gọi Slack giả kế tiếp, mỗi lời gọi một lỗi. Có `token` (175f): chỉ lời gọi của workspace đó nhận lỗi.
   * Có `channelId` (176f): chỉ lời gọi đọc tin (`conversations.history`, `conversations.replies`) của channel đó nhận lỗi.
   */
  async failSlack(failures: SlackFailureScript[], token?: string, channelId?: string) {
    const res = await this.api.post("/__test__/slack-catchup/slack/fail", { data: { failures, ...(token === undefined ? {} : { token }), ...(channelId === undefined ? {} : { channelId }) } });
    pushOk(res, "POST /__test__/slack-catchup/slack/fail");
  }
  /** 175f: thay danh sách channel của workspace giả giữ `token`; mã đã có thì giữ tin mẫu. */
  async setSlackChannels(token: string, channels: SlackChannelSeed[]) {
    const res = await this.api.post("/__test__/slack-catchup/slack/channels", { data: { token, channels } });
    pushOk(res, "POST /__test__/slack-catchup/slack/channels");
  }
  /** 174f: số lần app gọi `auth.test` của Slack giả từ lần `reset` gần nhất. */
  async slackAuthTests(): Promise<number> {
    const res = await this.api.get("/__test__/slack-catchup/slack");
    pushOk(res, "GET /__test__/slack-catchup/slack");
    return ((await res.json()) as { authTests: number }).authTests;
  }
  /** 176f: treo mọi lần gọi AI memo kế tiếp tới `releaseCatchupAi()` hoặc tới khi app cắt (huỷ, gỡ workspace, reset). */
  async holdCatchupAi() {
    const res = await this.api.post("/__test__/slack-catchup/ai/hold");
    pushOk(res, "POST /__test__/slack-catchup/ai/hold");
  }
  async releaseCatchupAi() {
    const res = await this.api.post("/__test__/slack-catchup/ai/release");
    pushOk(res, "POST /__test__/slack-catchup/ai/release");
  }
  /** 176f: xếp lỗi cho các lần gọi AI memo kế tiếp, mỗi lần một lỗi. */
  async failCatchupAi(failures: CatchupAiFailureScript[]) {
    const res = await this.api.post("/__test__/slack-catchup/ai/fail", { data: { failures } });
    pushOk(res, "POST /__test__/slack-catchup/ai/fail");
  }
  /** 176f: số lần AI memo được gọi từ lần `reset` gần nhất và cách gọi người đọc ở lần gọi tóm gần nhất. */
  async catchupAi(): Promise<{ calls: number; callNames: string[] | null }> {
    const res = await this.api.get("/__test__/slack-catchup/ai");
    pushOk(res, "GET /__test__/slack-catchup/ai");
    return res.json();
  }
  /** 176f: treo việc đọc tin của một channel tới `releaseSlack()`. */
  async holdSlackChannel(channelId: string) {
    const res = await this.api.post("/__test__/slack-catchup/slack/hold", { data: { channelId } });
    pushOk(res, "POST /__test__/slack-catchup/slack/hold");
  }
  async releaseSlack() {
    const res = await this.api.post("/__test__/slack-catchup/slack/release");
    pushOk(res, "POST /__test__/slack-catchup/slack/release");
  }
  /** 176f: ghi thẳng một memo `running` không ai chạy (app tắt đột ngột): đọc ra là `interrupted`. Mặc định của admin mặc định. */
  async seedInterruptedMemo(memo: { username?: string; from: string; to: string; channels: Array<{ workspaceId: number; channelId: string }> }) {
    const res = await this.api.post("/__test__/slack-catchup/memos/interrupted", { data: memo });
    pushOk(res, "POST /__test__/slack-catchup/memos/interrupted");
  }
  /** 177f: ghi thẳng một memo đã có kết quả (giờ tạo theo đồng hồ harness), phát tín hiệu cho chủ memo; trả id. */
  async seedMemo(memo: SeedMemo): Promise<number> {
    const res = await this.api.post("/__test__/slack-catchup/memos", { data: memo });
    pushOk(res, "POST /__test__/slack-catchup/memos");
    return ((await res.json()) as { id: number }).id;
  }
  /** 220: mọi số đếm lượt dùng từ lần `reset` gần nhất, mới nhất trước. */
  async usage(): Promise<{ days: UsageDay[]; peaks: UsagePeak[] }> {
    const res = await this.api.get("/__test__/usage");
    pushOk(res, "GET /__test__/usage");
    return res.json();
  }
  /** 224: cộng số đếm lượt dùng của ngày VN bất kỳ. Ngày được cấp tool thì lấy theo đồng hồ lúc `setAccess`. */
  async seedUsage(days: SeedUsageDay[]) {
    const res = await this.api.post("/__test__/usage", { data: { days } });
    pushOk(res, "POST /__test__/usage");
  }
  /** 221: mọi lỗi từ lần `reset` gần nhất (ghi ngay các lỗi đang chờ rồi mới đọc), mới nhất trước. */
  async errors(): Promise<{ events: ErrorEventRow[]; days: ErrorDayRow[] }> {
    const res = await this.api.get("/__test__/errors");
    pushOk(res, "GET /__test__/errors");
    return res.json();
  }
  // 223, 233: Given về tin nhắn đi qua đúng API thật của app, bằng một phiên mới của người làm (không phải route `/__test__`).
  private async messagingCall<T>(username: string, method: "GET" | "POST" | "PUT", path: string, data?: unknown): Promise<T> {
    const { cookieName, token } = await this.createSession(username);
    const res = await this.api.fetch(path, { method, headers: { cookie: `${cookieName}=${token}` }, ...(data === undefined ? {} : { data }) });
    if (!res.ok()) throw new Error(`${method} ${path} (${username}) failed: ${res.status()} ${await res.text()}`);
    return res.json() as Promise<T>;
  }
  /** Id của một tài khoản chưa khoá, khác `fake-user` (lấy từ danh sách người gửi được). */
  async userIdOf(username: string, asAdmin = "fake-user"): Promise<number> {
    const { people } = await this.messagingCall<{ people: Array<{ userId: number; username: string }> }>(asAdmin, "GET", "/api/admin/messages/audiences");
    const found = people.find((p) => p.username === username);
    if (!found) throw new Error(`không có tài khoản gửi được tên ${username}`);
    return found.userId;
  }
  /** Gửi tin thật bằng admin `from` (mặc định `fake-user`); trả id tin. */
  async sendMessage(input: { to: SeedMessageTo; level: "info" | "important"; body: string; about?: SeedAbout }, from = "fake-user"): Promise<number> {
    const to = input.to.kind === "people" ? { kind: "people", userIds: await Promise.all(input.to.usernames.map((u) => this.userIdOf(u))) } : input.to;
    const { message } = await this.messagingCall<{ message: SentMessageRow }>(from, "POST", "/api/admin/messages", { to, level: input.level, body: input.body, ...(input.about ? { about: input.about } : {}) });
    return message.id;
  }
  /** Người nhận `username` bấm "Đã hiểu" tin quan trọng `id`. */
  async ackMessage(username: string, id: number): Promise<void> {
    await this.messagingCall(username, "POST", `/api/messages/${id}/ack`, {});
  }
  async recallMessage(id: number, by = "fake-user"): Promise<void> {
    await this.messagingCall(by, "POST", `/api/admin/messages/${id}/recall`, {});
  }
  /** Mục Đã gửi như server đang giữ (mới nhất trước). */
  async sentMessages(): Promise<SentMessageRow[]> {
    return (await this.messagingCall<{ messages: SentMessageRow[] }>("fake-user", "GET", "/api/admin/messages")).messages;
  }
  /** Username những người nhận tin `id`, tách theo đã đọc hay chưa (đã xếp theo chữ). */
  async messageReaders(id: number): Promise<{ read: string[]; unread: string[] }> {
    const { recipients } = await this.messagingCall<{ recipients: Array<{ username: string; read: boolean }> }>("fake-user", "GET", `/api/admin/messages/${id}/recipients`);
    const pick = (read: boolean) => recipients.filter((r) => r.read === read).map((r) => r.username).sort();
    return { read: pick(true), unread: pick(false) };
  }
  /** Số tin chưa đọc server đang tính cho `username`. */
  async unreadMessageCount(username: string): Promise<number> {
    return (await this.messagingCall<{ count: number }>(username, "GET", "/api/messages/unread")).count;
  }
  /** Admin khoá tài khoản (route thật của màn Thành viên). */
  async lockAccount(username: string): Promise<void> {
    await this.messagingCall("fake-user", "POST", `/api/admin/members/${await this.userIdOf(username)}/lock`, {});
  }
  /** 227: chạy một lượt xét việc nặng như nhịp 5 phút của app thật; trả số việc vừa báo. Thông báo đọc bằng `toasts()`. */
  async checkAttention(): Promise<number> {
    const res = await this.api.post("/__test__/attention/check");
    pushOk(res, "POST /__test__/attention/check");
    return ((await res.json()) as { notified: number }).notified;
  }
  /** 230: chạy một lượt dọn nội dung issue đã đóng (app fake không tự dọn); `null` = đang tắt. */
  async runIssueCleanup(): Promise<IssueCleanupRun | null> {
    const res = await this.api.post("/__test__/issue-cleanup");
    pushOk(res, "POST /__test__/issue-cleanup");
    return ((await res.json()) as { run: IssueCleanupRun | null }).run;
  }
  // 230: Given về luật dọn, Ghim, Quan tâm và tạm dừng quét đi qua đúng API thật của app, bằng một phiên mới của admin.
  async previewIssueCleanup(days: number): Promise<IssueCleanupPreview> {
    return this.messagingCall("fake-user", "GET", `/api/issue-cleanup/preview?days=${days}`);
  }
  /** Bật (hoặc đổi số ngày) với đúng danh sách server đang thấy. */
  async enableIssueCleanup(afterDays: number): Promise<void> {
    const { previewId } = await this.previewIssueCleanup(afterDays);
    await this.messagingCall("fake-user", "PUT", "/api/issue-cleanup", { enabled: true, afterDays, previewId });
  }
  async issueCleanupRule(): Promise<{ afterDays: number } | null> {
    return (await this.messagingCall<{ rule: { afterDays: number } | null }>("fake-user", "GET", "/api/issue-cleanup")).rule;
  }
  async pinIssue(issueId: string): Promise<void> {
    await this.messagingCall("fake-user", "PUT", `/api/issues/${issueId}/inbox-pin`, { pinned: true });
  }
  async markInterested(issueId: string): Promise<void> {
    await this.messagingCall("fake-user", "PUT", `/api/issues/${issueId}/interest`, { interested: true });
  }
  async pauseBoardScan(seq: number): Promise<void> {
    await this.messagingCall("fake-user", "PUT", `/api/projects/${seq}/scan`, { paused: true });
  }
  async toasts():Promise<Array<{ title: string; body: string; openUrl: string }>> {
    return (await this.api.get("/__test__/toasts")).json();
  }
}

/**
 * 192 (N4): menu mặc định gập nhóm "Quản trị"; spec không nói về menu dùng menu mở sẵn mọi nhóm. Mặc định thật kiểm ở
 * `192-ui-modernize.spec.ts` bằng context tự tạo (`browser.newContext`, không qua fixture này).
 */
const NAV_ALL_OPEN = JSON.stringify({
  rail: false,
  open: { translator: true, "worklog-assistant": true, "slack-catchup": true, todo: true, setup: true, admin: true },
});

export const test = base.extend<{ harness: Harness; defaultSession: void }>({
  /** Chỉ đặt khi chưa có giá trị: tải lại trang không ghi đè lựa chọn người dùng vừa đổi trong test. */
  context: async ({ context }, use) => {
    await context.addInitScript((value) => {
      try {
        if (window.localStorage.getItem("bridge-tools.nav") === null) window.localStorage.setItem("bridge-tools.nav", value);
      } catch {
        // trang không có localStorage (about:blank)
      }
    }, NAV_ALL_OPEN);
    await use(context);
  },
  harness: async ({ request }, use) => {
    const h = new Harness(request);
    await h.reset();
    await use(h);
  },
  /**
   * 029 (D-14): mọi test mở sẵn phiên của admin mặc định `fake-user` bằng cookie trong browser context.
   * Endpoint chưa có (trước khi 029 được implement) → bỏ qua để e2e cũ vẫn chạy như trước.
   */
  defaultSession: [
    async ({ request, context, baseURL }, use) => {
      const res = await request.post("/__test__/identity/default");
      if (res.ok() && baseURL) {
        const { cookieName, token } = (await res.json()) as { cookieName: string; token: string };
        await context.addCookies([{ name: cookieName, value: token, url: baseURL }]);
      }
      await use();
    },
    { auto: true },
  ],
});
export { expect } from "@playwright/test";
