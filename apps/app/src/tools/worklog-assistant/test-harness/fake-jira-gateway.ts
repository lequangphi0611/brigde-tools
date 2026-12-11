import { jiraIdentityOf } from "../contexts/worklog/domain/jira-identity.ts";
import { isJiraIssueKey } from "../contexts/worklog/domain/jira-issue-key.ts";
import { versionNumbersOf } from "../contexts/worklog/domain/jira-server-check.ts";
import { jiraIssueSummaryOf, jiraWorklogOf } from "../contexts/worklog/domain/jira-worklog.ts";
import { VN_UTC_OFFSET_MINUTES } from "../contexts/worklog/domain/vn-date.ts";
import {
  JIRA_WORKLOG_MAX_ISSUES,
  JIRA_WORKLOG_MAX_PAGES,
  JIRA_WORKLOG_PAGE_SIZE,
  type JiraBaseUrl,
  type JiraCallOptions,
  type JiraGateway,
  type JiraIdentity,
  type JiraPat,
  type JiraServerProbe,
  type JiraUnreachableReason,
  type JiraWhoAmI,
  type JiraWorklog,
  type JiraWorklogLimit,
  type JiraWorklogRead,
  type JqlWindow,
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
    return { kind: "ok", version, versionNumbers: [...(versionNumbers ?? versionNumbersOf(version))], deploymentType: deploymentType ?? null };
  }
  if ("status" in s) return s.status === 401 || s.status === 403 ? { kind: "auth_required", status: s.status } : { kind: "http", status: s.status };
  if ("redirect" in s) return { kind: "redirect", status: s.redirect };
  if ("notJira" in s) return { kind: "not_jira" };
  return { kind: "unreachable", reason: s.unreachable };
}

/** Phản hồi `myself` cho một token (089 D-9); harness `POST /__test__/worklog-assistant/jira/myself` đặt. */
export type FakeJiraMyselfScript =
  | { readonly user: { readonly key: string; readonly name: string; readonly displayName?: string } }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

/** Token chưa có trong bảng: Jira trả 401. */
const UNKNOWN_TOKEN: FakeJiraMyselfScript = { status: 401 };

function whoAmIOf(s: FakeJiraMyselfScript): JiraWhoAmI {
  if ("user" in s) {
    const identity = jiraIdentityOf(s.user); // cùng luật kiểm của adapter thật: sai dạng → not_jira
    return identity ? { kind: "ok", identity } : { kind: "not_jira" };
  }
  if ("status" in s) return s.status === 401 ? { kind: "unauthorized" } : s.status === 403 ? { kind: "forbidden" } : { kind: "http", status: s.status };
  if ("redirect" in s) return { kind: "redirect", status: s.redirect };
  if ("notJira" in s) return { kind: "not_jira" };
  return { kind: "unreachable", reason: s.unreachable };
}

/** Một worklog giả (090 D-10): `id` chuỗi chữ số (vắng → fake tự đánh số tăng dần), `started` dạng Jira. */
export interface FakeJiraWorklogSeed {
  readonly id?: string;
  readonly author: { readonly key?: string; readonly name?: string };
  readonly started: string;
  readonly timeSpentSeconds: number;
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

/** Ngữ nghĩa giả lập JQL + `issue/{key}/worklog` (090 D-10), cùng hằng giới hạn và cùng luật kiểm dạng (domain) với adapter thật. */
function readWorklogs(script: FakeJiraWorklogsScript, me: JiraIdentity, window: JqlWindow): JiraWorklogRead {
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
      const w = jiraWorklogOf(raw, issue.key, summary);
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

/**
 * Cổng Jira giả (088 D-4): trả theo kịch bản cho mọi lần gọi tới khi đặt lại; đếm MỌI lần gọi; ghi URL lần cuối (chỉ unit đọc).
 * Đặt kịch bản không xoá bộ đếm; `reset` về mặc định (9.12.0), `calls = 0`, xoá URL lần cuối.
 * (089 D-9) `whoAmI` trả theo bảng token → kịch bản `myself` (token chưa có → `unauthorized`), đếm riêng `myselfCalls` (mọi token),
 * ghi địa chỉ + token của lần cuối (chỉ unit đọc). `reset` làm bảng rỗng, `myselfCalls = 0`.
 * (090 D-10) `listWorklogs`: "người đang dùng" của token là phản hồi `myself` dạng `user` của bảng trên (không có → `unauthorized`);
 * dữ liệu/kịch bản worklog theo token (mặc định rỗng); đếm `worklogReads` (mọi token, mọi kết quả); ghi địa chỉ + token + cửa sổ của lần
 * cuối (chỉ unit đọc). Không bao giờ gọi `myself` (không tăng `myselfCalls`). `reset` làm dữ liệu rỗng, `worklogReads = 0`.
 */
export class FakeJiraGateway implements JiraGateway {
  private script: FakeJiraScript = DEFAULT_FAKE_JIRA_SCRIPT;
  private calls = 0;
  private last: JiraBaseUrl | null = null;
  private readonly myself = new Map<string, FakeJiraMyselfScript>();
  private myselfCalls = 0;
  private lastWho: { readonly baseUrl: JiraBaseUrl; readonly token: JiraPat } | null = null;
  private readonly worklogData = new Map<string, FakeJiraWorklogsScript>();
  private worklogReads = 0;
  private nextWorklogId = 1;
  private lastRead: { readonly baseUrl: JiraBaseUrl; readonly token: JiraPat; readonly window: JqlWindow } | null = null;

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

  reset(): void {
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
  stats(): { readonly calls: number; readonly myselfCalls: number; readonly worklogReads: number } {
    return { calls: this.calls, myselfCalls: this.myselfCalls, worklogReads: this.worklogReads };
  }

  /** Chỉ cho unit test: địa chỉ, token và cửa sổ JQL của lần `listWorklogs` cuối. */
  lastWorklogWindow(): { readonly baseUrl: JiraBaseUrl; readonly token: JiraPat; readonly window: JqlWindow } | null {
    return this.lastRead;
  }

  /** Chỉ cho unit test: địa chỉ và token của lần `whoAmI` cuối. */
  lastWhoAmI(): { readonly baseUrl: JiraBaseUrl; readonly token: JiraPat } | null {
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

  async whoAmI(baseUrl: JiraBaseUrl, token: JiraPat, opts: JiraCallOptions): Promise<JiraWhoAmI> {
    this.myselfCalls++;
    this.lastWho = { baseUrl, token };
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout" };
    return whoAmIOf(this.myself.get(token) ?? UNKNOWN_TOKEN);
  }

  async listWorklogs(baseUrl: JiraBaseUrl, token: JiraPat, window: JqlWindow, opts: JiraCallOptions): Promise<JiraWorklogRead> {
    this.worklogReads++;
    this.lastRead = { baseUrl, token, window };
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "timeout", requests: 0 };
    const myself = this.myself.get(token);
    const me = myself && "user" in myself ? jiraIdentityOf(myself.user) : null;
    if (me === null) return { kind: "unauthorized", requests: 1 }; // Jira: token lạ → 401 ngay ở search
    return readWorklogs(this.worklogData.get(token) ?? NO_WORKLOGS, me, window);
  }
}
