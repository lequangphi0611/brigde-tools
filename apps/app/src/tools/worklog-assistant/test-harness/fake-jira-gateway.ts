import { cloudIdentityOf, jiraIdentityOf } from "../contexts/worklog/domain/jira-identity.ts";
import { isJiraIssueKey } from "../contexts/worklog/domain/jira-issue-key.ts";
import { isCloudJiraVersion, isJiraVersion, serverInfoOf } from "../contexts/worklog/domain/jira-server-check.ts";
import { cloudWorklogOf, isJiraWorklogId, jiraIssueSummaryOf, jiraWorklogOf } from "../contexts/worklog/domain/jira-worklog.ts";
import { adfDocOf, isRichAdf, withPlainTextComment } from "../contexts/worklog/infrastructure/jira-http/jira-adf.ts";
import { jiraMessagesOf, worklogWriteBodyOf } from "../contexts/worklog/domain/log-batch.ts";
import { VN_UTC_OFFSET_MINUTES } from "../contexts/worklog/domain/vn-date.ts";
import {
  JIRA_WORKLOG_MAX_ISSUES,
  JIRA_WORKLOG_MAX_PAGES,
  JIRA_WORKLOG_PAGE_SIZE,
  type JiraBaseUrl,
  type JiraCallOptions,
  type JiraGateway,
  type JiraAuth,
  type JiraIdentity,
  type JiraIssueRead,
  type JiraServerProbe,
  type JiraUnreachableReason,
  type JiraWhoAmI,
  type JiraWorklog,
  type JiraWorklogDelete,
  type JiraWorklogEntryRead,
  type JiraWorklogLimit,
  type JiraWorklogRead,
  type JiraWorklogStarted,
  type JiraWorklogUpdate,
  type JiraWorklogWrite,
  type JqlWindow,
  type WorklogWriteRequest,
} from "../shared/ports/jira-gateway.port.ts";

/** Kịch bản của `FakeJiraGateway` (088 D-4); harness `POST /__test__/worklog-assistant/jira` đặt. */
export type FakeJiraScript =
  | { readonly serverInfo: { readonly version: string; readonly versionNumbers?: readonly number[]; readonly deploymentType?: string } }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

export const DEFAULT_FAKE_JIRA_SCRIPT: FakeJiraScript = { serverInfo: { version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" } };

function probeOf(s: FakeJiraScript): JiraServerProbe {
  if ("serverInfo" in s) {
    const { version, versionNumbers, deploymentType } = s.serverInfo;
    // 102: version dạng Jira (chặt, hoặc có hậu tố) đi qua đúng luật của adapter (`serverInfoOf`): hậu tố chỉ `ok` khi `deploymentType`
    // là Cloud, không thì `not_jira`. Version sai dạng hẳn giữ hành vi lỏng của fake 088 (`ok`, `versionNumbers` rỗng; test 088 khoá).
    if (isJiraVersion(version) || isCloudJiraVersion(version)) return serverInfoOf({ version, versionNumbers, deploymentType });
    return { kind: "ok", version, versionNumbers: [...(versionNumbers ?? [])], deploymentType: deploymentType ?? null };
  }
  if ("status" in s) return s.status === 401 || s.status === 403 ? { kind: "auth_required", status: s.status } : { kind: "http", status: s.status };
  if ("redirect" in s) return { kind: "redirect", status: s.redirect };
  if ("notJira" in s) return { kind: "not_jira" };
  return { kind: "unreachable", reason: s.unreachable };
}

/** Người Jira Cloud của một API token (102 mục "Harness" 1). */
export interface FakeJiraCloudUser {
  readonly accountId: string;
  readonly email: string;
  readonly displayName?: string;
}

/**
 * Phản hồi `myself` cho một token (089 D-9); harness `POST /__test__/worklog-assistant/jira/myself` đặt. (102) `cloudUser`: token là API
 * token Cloud; chỉ lời gọi bằng `JiraCloudAuth` mang đúng `email` khớp.
 */
export type FakeJiraMyselfScript =
  | { readonly user: { readonly key: string; readonly name: string; readonly displayName?: string } }
  | { readonly cloudUser: FakeJiraCloudUser }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

/** Token chưa có trong bảng: Jira trả 401. */
const UNKNOWN_TOKEN: FakeJiraMyselfScript = { status: 401 };

function whoAmIOf(s: FakeJiraMyselfScript): JiraWhoAmI {
  if ("cloudUser" in s) {
    const identity = cloudIdentityOf(s.cloudUser); // cùng luật kiểm của adapter Cloud: accountId sai dạng → not_jira
    return identity ? { kind: "ok", identity } : { kind: "not_jira" };
  }
  if ("user" in s) {
    const identity = jiraIdentityOf(s.user); // cùng luật kiểm của adapter thật: sai dạng → not_jira
    return identity ? { kind: "ok", identity } : { kind: "not_jira" };
  }
  if ("status" in s) return s.status === 401 ? { kind: "unauthorized" } : s.status === 403 ? { kind: "forbidden" } : { kind: "http", status: s.status };
  if ("redirect" in s) return { kind: "redirect", status: s.redirect };
  if ("notJira" in s) return { kind: "not_jira" };
  return { kind: "unreachable", reason: s.unreachable };
}

/**
 * Một worklog giả (090 D-10): `id` chuỗi chữ số (vắng → fake tự đánh số tăng dần), `started` dạng Jira. (102) `author.accountId` cho dữ
 * liệu của token Cloud (đọc như adapter Cloud: chỉ `accountId`); token Server đọc `key`/`name` như cũ.
 */
export interface FakeJiraWorklogSeed {
  readonly id?: string;
  readonly author: { readonly key?: string; readonly name?: string; readonly accountId?: string };
  readonly started: string;
  readonly timeSpentSeconds: number;
  /**
   * (113 D-6) Comment thô như Jira trả trong `issue/{key}/worklog`: Server/DC chuỗi, Cloud tài liệu ADF (object); vắng = Jira không trả
   * comment. Fake giữ nguyên giá trị; luật đọc (chuẩn hoá, ADF → chữ) là của domain/adapter.
   */
  readonly comment?: unknown;
  /** (204) Giới hạn người xem như Jira trả (vd. `{ type: "role", value: "Developers" }`); vắng = không giới hạn. */
  readonly visibility?: unknown;
}

/** Một ticket giả và mọi worklog (mọi tác giả) trên đó (090 D-10). */
export interface FakeJiraIssueSeed {
  readonly key: string;
  readonly summary?: string;
  readonly worklogs: readonly FakeJiraWorklogSeed[];
}

/** Dữ liệu/kịch bản `listWorklogs` của một token (090 D-10); harness `POST /__test__/worklog-assistant/jira/worklogs` đặt. */
export type FakeJiraWorklogsScript =
  | { readonly issues: readonly FakeJiraIssueSeed[]; readonly jqlOffsetMinutes?: number }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason }
  | { readonly limit: JiraWorklogLimit };

/** Token chưa có dữ liệu worklog: rỗng. */
const NO_WORKLOGS: FakeJiraWorklogsScript = { issues: [] };

/** Ngày lịch (`YYYY-MM-DD`) của thời điểm ISO theo offset cố định `minutes`: "ngày Jira" theo múi giờ hồ sơ giả lập. */
function calendarDateAt(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * 60_000).toISOString().slice(0, 10);
}

/** Như adapter: so `author.key`; Jira không trả key thì so `author.name`. */
function authoredBy(w: JiraWorklog, me: JiraIdentity): boolean {
  return w.author.key !== null ? w.author.key === me.key : w.author.name !== null && w.author.name === me.name;
}

/** Cách đọc một worklog theo loại Jira, như adapter: Server `key`/`name` + comment chuỗi, Cloud `accountId` (102) + comment ADF (113). */
type SeedParser = (raw: FakeJiraWorklogSeed, issueKey: string, issueSummary: string | null) => JiraWorklog | null;

/**
 * Ngữ nghĩa giả lập JQL + `issue/{key}/worklog` (090 D-10), cùng hằng giới hạn và cùng luật kiểm dạng (domain) với adapter thật. (102) Fake
 * không mô phỏng phân trang `nextPageToken` của Cloud (khoá ở test adapter, AC-11).
 */
function readWorklogs(script: FakeJiraWorklogsScript, me: JiraIdentity, window: JqlWindow, parse: SeedParser): JiraWorklogRead {
  if ("status" in script) {
    const kind = script.status === 401 ? "unauthorized" : script.status === 403 ? "forbidden" : null;
    return kind ? { kind, requests: 1 } : { kind: "http", status: script.status, requests: 1 };
  }
  if ("redirect" in script) return { kind: "redirect", status: script.redirect, requests: 1 };
  if ("notJira" in script) return { kind: "not_jira", requests: 1 };
  if ("unreachable" in script) return { kind: "unreachable", reason: script.unreachable, requests: 1 };
  if ("limit" in script) return { kind: script.limit, requests: script.limit === "too_many_worklogs" ? 1 + JIRA_WORKLOG_MAX_PAGES : script.limit === "incomplete" ? 2 : 1 };
  const offset = script.jqlOffsetMinutes ?? VN_UTC_OFFSET_MINUTES;
  const candidates: JiraWorklog[][] = [];
  for (const issue of script.issues) {
    if (!isJiraIssueKey(issue.key)) return { kind: "not_jira", requests: 1 };
    const summary = jiraIssueSummaryOf(issue.summary);
    const worklogs: JiraWorklog[] = [];
    for (const raw of issue.worklogs) {
      const w = parse(raw, issue.key, summary);
      if (w === null) return { kind: "not_jira", requests: 1 };
      worklogs.push(w);
    }
    // Như JQL: hai điều kiện có thể khớp hai worklog khác nhau của cùng ticket (D-2).
    const mine = worklogs.some((w) => authoredBy(w, me));
    const inWindow = worklogs.some((w) => {
      const day = calendarDateAt(w.startedAt, offset);
      return day >= window.from && day <= window.to;
    });
    if (mine && inWindow) candidates.push(worklogs);
  }
  if (candidates.length > JIRA_WORKLOG_MAX_ISSUES) return { kind: "too_many_issues", requests: 1 };
  if (candidates.some((w) => w.length > JIRA_WORKLOG_PAGE_SIZE * JIRA_WORKLOG_MAX_PAGES)) return { kind: "too_many_worklogs", requests: 1 + JIRA_WORKLOG_MAX_PAGES };
  return { kind: "ok", issues: candidates.length, worklogs: candidates.flat(), requests: 1 + candidates.length };
}

/** (113 D-6) Cloud: comment ADF → chữ bằng đúng hàm của adapter (`withPlainTextComment` → `adfPlainTextOf`) rồi `cloudWorklogOf`. */
const cloudSeedOf: SeedParser = (raw, issueKey, issueSummary) => cloudWorklogOf(withPlainTextComment(raw), issueKey, issueSummary);

function parserOf(auth: JiraAuth): SeedParser {
  return typeof auth === "string" ? jiraWorklogOf : cloudSeedOf;
}

/** Một ticket "tồn tại" với một token (096 Harness 1); harness `POST /__test__/worklog-assistant/jira/issues` `{ token, issues }` thêm. */
export interface FakeJiraIssueRef {
  readonly key: string;
  readonly summary?: string;
}

/** Kịch bản `readIssue` cho một khoá của một token (096 Harness 1), thay cho kết quả mặc định. */
export type FakeJiraIssueReadScript =
  | { readonly key: string; readonly status: number }
  | { readonly key: string; readonly redirect: number }
  | { readonly key: string; readonly notJira: true }
  | { readonly key: string; readonly unreachable: JiraUnreachableReason };

function issueReadOf(s: FakeJiraIssueReadScript): Exclude<JiraIssueRead, { readonly kind: "ok" }> {
  if ("status" in s) return s.status === 404 ? { kind: "not_found" } : s.status === 403 ? { kind: "forbidden" } : s.status === 401 ? { kind: "unauthorized" } : { kind: "http", status: s.status };
  if ("redirect" in s) return { kind: "redirect", status: s.redirect };
  if ("notJira" in s) return { kind: "not_jira" };
  return { kind: "unreachable", reason: s.unreachable };
}

/** Một bước kịch bản `addWorklog` (096 Harness 3). Chỉ `ok` tạo worklog. */
export type FakeJiraWriteStep =
  | { readonly ok: true; readonly startedOverride?: string; readonly authorOverride?: { readonly key: string; readonly name: string } }
  | { readonly status: number; readonly errorMessages?: readonly string[]; readonly errors?: Readonly<Record<string, string>> }
  | { readonly unreachable: JiraUnreachableReason }
  | { readonly notJira: true }
  | { readonly redirect: number };

/** Kịch bản ghi của một token (096 Harness 3): hàng đợi `steps` (hết → thành công) và `perIssue` (ưu tiên, không lấy bước hàng đợi). */
export interface FakeJiraWritesScript {
  readonly steps: readonly FakeJiraWriteStep[];
  readonly perIssue?: Readonly<Record<string, FakeJiraWriteStep>>;
}

/** Một lần app gọi `addWorklog` (096 Harness 4): thân JSON như adapter gửi, query (luôn rỗng), key `myself` của token. Không token, không URL. */
export interface FakeJiraWriteRecord {
  readonly issueKey: string;
  readonly body: unknown;
  readonly query: string;
  readonly asKey: string | null;
}

/** Id worklog đầu tiên do `addWorklog` tạo sau `reset` (096 Harness 3): tự tăng chung mọi token. */
export const FAKE_FIRST_WRITTEN_WORKLOG_ID = 700001;

/** Như adapter: khoá ticket hay id worklog sai dạng là lỗi lập trình → ném. */
function assertEntryPath(key: string, worklogId: string): void {
  if (!isJiraIssueKey(key) || !isJiraWorklogId(worklogId)) throw new TypeError("khoá ticket hoặc id worklog sai dạng");
}

function writeFailureOfStep(step: Exclude<FakeJiraWriteStep, { readonly ok: true }>): Exclude<JiraWorklogWrite, { readonly kind: "created" }> {
  if ("status" in step) {
    const messages = jiraMessagesOf({ errorMessages: step.errorMessages, errors: step.errors }); // cùng luật làm sạch với adapter
    if (step.status === 400) return { kind: "rejected", status: 400, messages };
    if (step.status === 401) return { kind: "unauthorized" };
    if (step.status === 403) return { kind: "forbidden", messages };
    if (step.status === 404) return { kind: "not_found" };
    return { kind: "http", status: step.status, messages };
  }
  if ("redirect" in step) return { kind: "redirect", status: step.redirect };
  if ("notJira" in step) return { kind: "not_jira" };
  return { kind: "unreachable", reason: step.unreachable };
}

/** Một bước kịch bản `readWorklog` (204): `ok` đọc dữ liệu thật của fake; còn lại là lỗi của lần đọc đó. */
export type FakeJiraEntryReadStep = { readonly ok: true } | { readonly status: number } | { readonly redirect: number } | { readonly notJira: true } | { readonly unreachable: JiraUnreachableReason };

/**
 * Một bước kịch bản `updateWorklogStarted` (204). `ok`: sửa worklog; `keepStarted` = Jira trả 2xx mà không đổi ngày;
 * `timeSpentSeconds`/`comment` = Jira đổi luôn giờ hay mô tả. Bước lỗi có `applied: true` = Jira **đã** sửa rồi mới lỗi (vd. mất phản hồi).
 */
export type FakeJiraEditStep =
  | { readonly ok: true; readonly keepStarted?: true; readonly timeSpentSeconds?: number; readonly comment?: unknown }
  | (Exclude<FakeJiraWriteStep, { readonly ok: true }> & { readonly applied?: true });

/** Một bước kịch bản `deleteWorklog` (207). `ok`: xoá worklog. Bước lỗi có `applied: true` = Jira **đã** xoá rồi mới lỗi (vd. mất phản hồi). */
export type FakeJiraDeleteStep = { readonly ok: true } | (Exclude<FakeJiraWriteStep, { readonly ok: true }> & { readonly applied?: true });

/** Một lần app gọi `deleteWorklog` (207). Không token, không URL. */
export interface FakeJiraDeleteRecord {
  readonly issueKey: string;
  readonly worklogId: string;
  readonly asKey: string | null;
}

/** Kịch bản đọc/sửa (204) và xoá (207) một worklog của một token: ba hàng đợi, hết → `ok`. */
export interface FakeJiraEditsScript {
  readonly deletes?: readonly FakeJiraDeleteStep[];
  readonly reads?: readonly FakeJiraEntryReadStep[];
  readonly steps?: readonly FakeJiraEditStep[];
}

/** Một lần app gọi `updateWorklogStarted` (204): thân JSON như adapter gửi. Không token, không URL. */
export interface FakeJiraEditRecord {
  readonly issueKey: string;
  readonly worklogId: string;
  readonly body: unknown;
  readonly asKey: string | null;
}

/**
 * Cổng Jira giả (088 D-4): trả theo kịch bản cho mọi lần gọi tới khi đặt lại; đếm MỌI lần gọi; ghi URL lần cuối (chỉ unit đọc).
 * Đặt kịch bản không xoá bộ đếm; `reset` về mặc định (9.12.0), `calls = 0`, xoá URL lần cuối.
 * (089 D-9) `whoAmI` trả theo bảng token → kịch bản `myself` (token chưa có → `unauthorized`), đếm riêng `myselfCalls` (mọi token),
 * ghi địa chỉ + token của lần cuối (chỉ unit đọc). `reset` làm bảng rỗng, `myselfCalls = 0`.
 * (090 D-10) `listWorklogs`: "người đang dùng" của token là phản hồi `myself` dạng `user` của bảng trên (không có → `unauthorized`);
 * dữ liệu/kịch bản worklog theo token (mặc định rỗng); đếm `worklogReads` (mọi token, mọi kết quả); ghi địa chỉ + token + cửa sổ của lần
 * cuối (chỉ unit đọc). Không bao giờ gọi `myself` (không tăng `myselfCalls`). `reset` làm dữ liệu rỗng, `worklogReads = 0`.
 * (096 Harness) `readIssue`: kịch bản của khoá nếu có; không thì token không có `myself` dạng `user` → `unauthorized`; ticket "tồn tại" (tập
 * ticket thêm của token, hoặc ticket trong dữ liệu worklog của token) → `ok`; còn lại `not_found`. Đếm `issueReads`.
 * `addWorklog`: ghi lại mọi lần gọi; token lạ → `unauthorized`, ticket không tồn tại → `not_found` (không lấy bước); rồi `perIssue[KEY]`,
 * bước đầu hàng đợi, hay thành công. Thành công: id tự tăng từ 700001, worklog thêm vào dữ liệu worklog của token. Đếm `worklogWrites`.
 * `reset` xoá tập ticket thêm, mọi kịch bản, bản ghi, hai bộ đếm, id về 700001.
 * (102 mục "Harness") `JiraCloudAuth`: mọi bảng tra theo `apiToken`; khớp khi `myself` là `cloudUser` và `email` bằng đúng email đã gửi
 * (khác → như token lạ); "người đang dùng" = `accountId`; worklog đọc qua `author.accountId`; worklog tạo ra có tác giả `{ accountId }`;
 * bản ghi lần ghi giữ thân ba khoá thuần (không dựng ADF), `asKey` = `accountId`. PAT tới token `cloudUser` → `unauthorized`.
 * (204) `readWorklog`/`updateWorklogStarted` làm việc trên dữ liệu worklog của token (`setWorklogs` và worklog do `addWorklog` tạo): token lạ →
 * `unauthorized`, không có worklog → `not_found` (không lấy bước); rồi bước đầu hàng đợi, hay thành công. `edits()` trả số lần đọc và mọi lần sửa.
 * (207) `deleteWorklog` như vậy, với hàng đợi `deletes`; `deletes()` trả mọi lần xoá.
 */
export class FakeJiraGateway implements JiraGateway {
  private script: FakeJiraScript = DEFAULT_FAKE_JIRA_SCRIPT;
  private calls = 0;
  private last: JiraBaseUrl | null = null;
  private readonly myself = new Map<string, FakeJiraMyselfScript>();
  private myselfCalls = 0;
  private lastWho: { readonly baseUrl: JiraBaseUrl; readonly token: JiraAuth } | null = null;
  private readonly worklogData = new Map<string, FakeJiraWorklogsScript>();
  private worklogReads = 0;
  private nextWorklogId = 1;
  private lastRead: { readonly baseUrl: JiraBaseUrl; readonly token: JiraAuth; readonly window: JqlWindow } | null = null;
  private readonly extraIssues = new Map<string, Map<string, string | null>>();
  private readonly issueScripts = new Map<string, Map<string, FakeJiraIssueReadScript>>();
  private issueReads = 0;
  private readonly writeScripts = new Map<string, { steps: FakeJiraWriteStep[]; readonly perIssue: ReadonlyMap<string, FakeJiraWriteStep> }>();
  private readonly writeLog: FakeJiraWriteRecord[] = [];
  private worklogWrites = 0;
  private nextWrittenId = FAKE_FIRST_WRITTEN_WORKLOG_ID;
  private readonly editScripts = new Map<string, { readonly reads: FakeJiraEntryReadStep[]; readonly steps: FakeJiraEditStep[]; readonly deletes: FakeJiraDeleteStep[] }>();
  private readonly deleteLog: FakeJiraDeleteRecord[] = [];
  private readonly editLog: FakeJiraEditRecord[] = [];
  private entryReads = 0;

  setScript(script: FakeJiraScript): void {
    this.script = script;
  }

  /** Đặt (thay) phản hồi `myself` của một token. Không xoá bộ đếm. */
  setMyself(token: string, script: FakeJiraMyselfScript): void {
    this.myself.set(token, script);
  }

  /** Đặt (thay) dữ liệu/kịch bản worklog của một token; token khác giữ nguyên. Worklog thiếu `id` được đánh số tăng dần. Không xoá bộ đếm. */
  setWorklogs(token: string, script: FakeJiraWorklogsScript): void {
    if (!("issues" in script)) {
      this.worklogData.set(token, script);
      return;
    }
    const issues = script.issues.map((issue) => ({ ...issue, worklogs: issue.worklogs.map((w) => (w.id !== undefined ? w : { ...w, id: String(this.nextWorklogId++) })) }));
    this.worklogData.set(token, { ...script, issues });
  }

  /** 096: thêm ticket (cùng khoá thì thay summary) vào tập ticket của token, bỏ kịch bản đọc của các khoá đó. Không xoá bộ đếm. */
  addIssues(token: string, issues: readonly FakeJiraIssueRef[]): void {
    const set = this.extraIssues.get(token) ?? new Map<string, string | null>();
    this.extraIssues.set(token, set);
    for (const issue of issues) {
      set.set(issue.key, jiraIssueSummaryOf(issue.summary));
      this.issueScripts.get(token)?.delete(issue.key);
    }
  }

  /** 096: đặt (thay) kịch bản `readIssue` cho một khoá của token. */
  setIssueRead(token: string, script: FakeJiraIssueReadScript): void {
    const map = this.issueScripts.get(token) ?? new Map<string, FakeJiraIssueReadScript>();
    this.issueScripts.set(token, map);
    map.set(script.key, script);
  }

  /** 096: thay toàn bộ kịch bản ghi của token. Không xoá bộ đếm hay bản ghi. */
  setWrites(token: string, script: FakeJiraWritesScript): void {
    this.writeScripts.set(token, { steps: [...script.steps], perIssue: new Map(Object.entries(script.perIssue ?? {})) });
  }

  /** 096 (Harness 4): mọi lần gọi `addWorklog` từ lần `reset` gần nhất, theo thứ tự. */
  writes(): readonly FakeJiraWriteRecord[] {
    return [...this.writeLog];
  }

  /** 204, 207: thay toàn bộ kịch bản đọc/sửa/xoá một worklog của token. Không xoá bản ghi. */
  setEdits(token: string, script: FakeJiraEditsScript): void {
    this.editScripts.set(token, { reads: [...(script.reads ?? [])], steps: [...(script.steps ?? [])], deletes: [...(script.deletes ?? [])] });
  }

  /** 207: mọi lần `deleteWorklog` từ lần `reset` gần nhất. */
  deletes(): readonly FakeJiraDeleteRecord[] {
    return [...this.deleteLog];
  }

  /** 204: số lần `readWorklog` và mọi lần `updateWorklogStarted` từ lần `reset` gần nhất. Tách khỏi `stats()`: hình dạng đó đã khoá ở e2e. */
  edits(): { readonly reads: number; readonly edits: readonly FakeJiraEditRecord[] } {
    return { reads: this.entryReads, edits: [...this.editLog] };
  }

  reset(): void {
    this.editScripts.clear();
    this.editLog.length = 0;
    this.deleteLog.length = 0;
    this.entryReads = 0;
    this.extraIssues.clear();
    this.issueScripts.clear();
    this.issueReads = 0;
    this.writeScripts.clear();
    this.writeLog.length = 0;
    this.worklogWrites = 0;
    this.nextWrittenId = FAKE_FIRST_WRITTEN_WORKLOG_ID;
    this.script = DEFAULT_FAKE_JIRA_SCRIPT;
    this.calls = 0;
    this.last = null;
    this.myself.clear();
    this.myselfCalls = 0;
    this.lastWho = null;
    this.worklogData.clear();
    this.worklogReads = 0;
    this.nextWorklogId = 1;
    this.lastRead = null;
  }

  /** Cho `GET /__test__/worklog-assistant/jira`: không URL, không token. `calls` chỉ đếm `checkServer` (088). */
  stats(): { readonly calls: number; readonly myselfCalls: number; readonly worklogReads: number; readonly issueReads: number; readonly worklogWrites: number } {
    return { calls: this.calls, myselfCalls: this.myselfCalls, worklogReads: this.worklogReads, issueReads: this.issueReads, worklogWrites: this.worklogWrites };
  }

  /** Chỉ cho unit test: địa chỉ, token và cửa sổ JQL của lần `listWorklogs` cuối. */
  lastWorklogWindow(): { readonly baseUrl: JiraBaseUrl; readonly token: JiraAuth; readonly window: JqlWindow } | null {
    return this.lastRead;
  }

  /** Chỉ cho unit test: địa chỉ và token của lần `whoAmI` cuối. */
  lastWhoAmI(): { readonly baseUrl: JiraBaseUrl; readonly token: JiraAuth } | null {
    return this.lastWho;
  }

  /** Chỉ cho unit test: địa chỉ của lần gọi cuối. */
  lastBaseUrl(): JiraBaseUrl | null {
    return this.last;
  }

  async checkServer(baseUrl: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe> {
    this.calls++;
    this.last = baseUrl;
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    return probeOf(this.script);
  }

  async whoAmI(baseUrl: JiraBaseUrl, token: JiraAuth, opts: JiraCallOptions): Promise<JiraWhoAmI> {
    this.myselfCalls++;
    this.lastWho = { baseUrl, token };
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    return whoAmIOf(this.myselfOf(token) ?? UNKNOWN_TOKEN);
  }

  async listWorklogs(baseUrl: JiraBaseUrl, token: JiraAuth, window: JqlWindow, opts: JiraCallOptions): Promise<JiraWorklogRead> {
    this.worklogReads++;
    this.lastRead = { baseUrl, token, window };
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout", requests: 0 };
    const me = this.identityOf(token);
    if (me === null) return { kind: "unauthorized", requests: 1 }; // Jira: token lạ → 401 ngay ở search
    return readWorklogs(this.worklogData.get(this.keyOf(token)) ?? NO_WORKLOGS, me, window, parserOf(token));
  }

  /** Khoá bảng của một giá trị xác thực: PAT → chính chuỗi; (102) `JiraCloudAuth` → `apiToken`. */
  private keyOf(auth: JiraAuth): string {
    return typeof auth === "string" ? auth : auth.apiToken;
  }

  /**
   * Phản hồi `myself` hiệu lực của một giá trị xác thực (token lạ → `undefined`). (102) Jira xác thực theo loại: PAT tới token `cloudUser`,
   * `JiraCloudAuth` tới token `user`, hay email khác email của `cloudUser` → như 401. Kịch bản lỗi áp cho cả hai loại.
   */
  private myselfOf(auth: JiraAuth): FakeJiraMyselfScript | undefined {
    const script = this.myself.get(this.keyOf(auth));
    if (script === undefined) return undefined;
    if (typeof auth === "string") return "cloudUser" in script ? UNKNOWN_TOKEN : script;
    if ("user" in script) return UNKNOWN_TOKEN;
    if ("cloudUser" in script && script.cloudUser.email !== auth.email) return UNKNOWN_TOKEN;
    return script;
  }

  private identityOf(auth: JiraAuth): JiraIdentity | null {
    const myself = this.myselfOf(auth);
    if (myself === undefined) return null;
    if ("cloudUser" in myself) return cloudIdentityOf(myself.cloudUser);
    return "user" in myself ? jiraIdentityOf(myself.user) : null;
  }

  /** Ticket tồn tại với token: tập thêm hoặc dữ liệu worklog (kể cả `worklogs: []`). `undefined` = không tồn tại; summary đã kiểm dạng. */
  private issueOf(token: string, key: string): { readonly summary: string | null } | undefined {
    const extra = this.extraIssues.get(token);
    if (extra?.has(key)) return { summary: extra.get(key) ?? null };
    const data = this.worklogData.get(token);
    const seed = data && "issues" in data ? data.issues.find((i) => i.key === key) : undefined;
    return seed ? { summary: jiraIssueSummaryOf(seed.summary) } : undefined;
  }

  async readIssue(_baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, opts: JiraCallOptions): Promise<JiraIssueRead> {
    this.issueReads++;
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    const token = this.keyOf(auth);
    const script = this.issueScripts.get(token)?.get(key);
    if (script) return issueReadOf(script);
    if (this.identityOf(auth) === null) return { kind: "unauthorized" };
    const issue = this.issueOf(token, key);
    if (issue) return { kind: "ok", key, summary: issue.summary };
    // Jira đang không gọi được (kịch bản worklog `unreachable`) thì không thể trả lời "không có ticket".
    const data = this.worklogData.get(token);
    return data !== undefined && "unreachable" in data ? { kind: "unreachable", reason: data.unreachable } : { kind: "not_found" };
  }

  async addWorklog(_baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, request: WorklogWriteRequest, opts: JiraCallOptions): Promise<JiraWorklogWrite> {
    this.worklogWrites++;
    const token = this.keyOf(auth);
    const me = this.identityOf(auth);
    this.writeLog.push({ issueKey: key, body: JSON.parse(worklogWriteBodyOf(request)) as unknown, query: "", asKey: me?.key ?? null });
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    if (me === null) return { kind: "unauthorized" }; // Jira: token lạ → 401, không lấy bước
    const issue = this.issueOf(token, key);
    if (issue === undefined) return { kind: "not_found" }; // ticket không tồn tại → 404, không lấy bước
    const script = this.writeScripts.get(token);
    const step: FakeJiraWriteStep = script?.perIssue.get(key) ?? script?.steps.shift() ?? { ok: true };
    if (!("ok" in step)) return writeFailureOfStep(step);
    const cloud = typeof auth !== "string";
    // (102) Cloud: tác giả `{ accountId }` (`authorOverride.key` làm accountId khác); Server như 096.
    const author = cloud ? { accountId: step.authorOverride?.key ?? me.key } : (step.authorOverride ?? { key: me.key, name: me.name });
    const seed: FakeJiraWorklogSeed = {
      id: String(this.nextWrittenId++),
      author,
      started: step.startedOverride ?? request.started,
      timeSpentSeconds: request.timeSpentSeconds,
      // (113 D-6) Comment như Jira sẽ trả khi đọc lại: Server chuỗi đã gửi, Cloud tài liệu ADF dựng bằng đúng hàm của adapter.
      comment: cloud ? adfDocOf(request.comment) : request.comment,
    };
    const w = parserOf(auth)(seed, key, issue.summary); // cùng luật kiểm dạng của adapter: response sai → not_jira
    if (w === null) return { kind: "not_jira" };
    this.appendWorklog(token, key, seed);
    return { kind: "created", worklog: { id: w.id, startedAt: w.startedAt, author: { key: w.author.key, name: w.author.name }, timeSpentSeconds: w.timeSpentSeconds } };
  }

  async readWorklog(_baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogEntryRead> {
    assertEntryPath(key, worklogId);
    this.entryReads++;
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    if (this.identityOf(auth) === null) return { kind: "unauthorized" };
    const token = this.keyOf(auth);
    const seed = this.seedOf(token, key, worklogId);
    if (seed === undefined) return { kind: "not_found" };
    const step: FakeJiraEntryReadStep = this.editScripts.get(token)?.reads.shift() ?? { ok: true };
    if (!("ok" in step)) return issueReadOf({ key, ...step });
    const worklog = parserOf(auth)(seed, key, null);
    return worklog === null ? { kind: "not_jira" } : { kind: "ok", worklog, restricted: seed.visibility !== undefined, richComment: isRichAdf(seed.comment) };
  }

  async updateWorklogStarted(_baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, started: JiraWorklogStarted, opts: JiraCallOptions): Promise<JiraWorklogUpdate> {
    assertEntryPath(key, worklogId);
    const token = this.keyOf(auth);
    const me = this.identityOf(auth);
    this.editLog.push({ issueKey: key, worklogId, body: { started }, asKey: me?.key ?? null });
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    if (me === null) return { kind: "unauthorized" };
    const seed = this.seedOf(token, key, worklogId);
    if (seed === undefined) return { kind: "not_found" };
    const step: FakeJiraEditStep = this.editScripts.get(token)?.steps.shift() ?? { ok: true };
    if (!("ok" in step)) {
      if (step.applied) this.replaceSeed(token, key, { ...seed, started });
      return writeFailureOfStep(step);
    }
    const next: FakeJiraWorklogSeed = {
      ...seed,
      ...(step.keepStarted ? {} : { started }),
      ...(step.timeSpentSeconds !== undefined ? { timeSpentSeconds: step.timeSpentSeconds } : {}),
      ...("comment" in step ? { comment: step.comment } : {}),
    };
    this.replaceSeed(token, key, next);
    const worklog = parserOf(auth)(next, key, null);
    return worklog === null ? { kind: "not_jira" } : { kind: "updated", worklog };
  }

  async deleteWorklog(_baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogDelete> {
    assertEntryPath(key, worklogId);
    const token = this.keyOf(auth);
    const me = this.identityOf(auth);
    this.deleteLog.push({ issueKey: key, worklogId, asKey: me?.key ?? null });
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    if (me === null) return { kind: "unauthorized" };
    if (this.seedOf(token, key, worklogId) === undefined) return { kind: "not_found" };
    const step: FakeJiraDeleteStep = this.editScripts.get(token)?.deletes.shift() ?? { ok: true };
    if ("ok" in step || step.applied) this.removeSeed(token, key, worklogId);
    return "ok" in step ? { kind: "deleted" } : writeFailureOfStep(step);
  }

  private removeSeed(token: string, key: string, worklogId: string): void {
    const data = this.worklogData.get(token);
    if (data === undefined || !("issues" in data)) return;
    this.worklogData.set(token, { ...data, issues: data.issues.map((i) => (i.key === key ? { ...i, worklogs: i.worklogs.filter((w) => w.id !== worklogId) } : i)) });
  }

  private seedOf(token: string, key: string, worklogId: string): FakeJiraWorklogSeed | undefined {
    const data = this.worklogData.get(token);
    return data && "issues" in data ? data.issues.find((i) => i.key === key)?.worklogs.find((w) => w.id === worklogId) : undefined;
  }

  private replaceSeed(token: string, key: string, seed: FakeJiraWorklogSeed): void {
    const data = this.worklogData.get(token);
    if (data === undefined || !("issues" in data)) return;
    const issues = data.issues.map((i) => (i.key === key ? { ...i, worklogs: i.worklogs.map((w) => (w.id === seed.id ? seed : w)) } : i));
    this.worklogData.set(token, { ...data, issues });
  }

  /** Worklog vừa tạo xuất hiện trong `listWorklogs` của token (khối "Đã log", trang ngày). Kịch bản lỗi của `/jira/worklogs` giữ nguyên. */
  private appendWorklog(token: string, key: string, seed: FakeJiraWorklogSeed): void {
    const data = this.worklogData.get(token) ?? NO_WORKLOGS;
    if (!("issues" in data)) return;
    const found = data.issues.some((i) => i.key === key);
    const summary = this.extraIssues.get(token)?.get(key) ?? undefined;
    const issues = found
      ? data.issues.map((i) => (i.key === key ? { ...i, worklogs: [...i.worklogs, seed] } : i))
      : [...data.issues, { key, ...(summary !== undefined && summary !== null ? { summary } : {}), worklogs: [seed] }];
    this.worklogData.set(token, { ...data, issues });
  }
}
