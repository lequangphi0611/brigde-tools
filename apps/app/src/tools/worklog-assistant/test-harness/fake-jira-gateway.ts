import { jiraIdentityOf } from "../contexts/worklog/domain/jira-identity.ts";
import { versionNumbersOf } from "../contexts/worklog/domain/jira-server-check.ts";
import type { JiraBaseUrl, JiraCallOptions, JiraGateway, JiraPat, JiraServerProbe, JiraUnreachableReason, JiraWhoAmI } from "../shared/ports/jira-gateway.port.ts";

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

/**
 * Cổng Jira giả (088 D-4): trả theo kịch bản cho mọi lần gọi tới khi đặt lại; đếm MỌI lần gọi; ghi URL lần cuối (chỉ unit đọc).
 * Đặt kịch bản không xoá bộ đếm; `reset` về mặc định (9.12.0), `calls = 0`, xoá URL lần cuối.
 * (089 D-9) `whoAmI` trả theo bảng token → kịch bản `myself` (token chưa có → `unauthorized`), đếm riêng `myselfCalls` (mọi token),
 * ghi địa chỉ + token của lần cuối (chỉ unit đọc). `reset` làm bảng rỗng, `myselfCalls = 0`.
 */
export class FakeJiraGateway implements JiraGateway {
  private script: FakeJiraScript = DEFAULT_FAKE_JIRA_SCRIPT;
  private calls = 0;
  private last: JiraBaseUrl | null = null;
  private readonly myself = new Map<string, FakeJiraMyselfScript>();
  private myselfCalls = 0;
  private lastWho: { readonly baseUrl: JiraBaseUrl; readonly token: JiraPat } | null = null;

  setScript(script: FakeJiraScript): void {
    this.script = script;
  }

  /** Đặt (thay) phản hồi `myself` của một token. Không xoá bộ đếm. */
  setMyself(token: string, script: FakeJiraMyselfScript): void {
    this.myself.set(token, script);
  }

  reset(): void {
    this.script = DEFAULT_FAKE_JIRA_SCRIPT;
    this.calls = 0;
    this.last = null;
    this.myself.clear();
    this.myselfCalls = 0;
    this.lastWho = null;
  }

  /** Cho `GET /__test__/worklog-assistant/jira`: không URL, không token. `calls` chỉ đếm `checkServer` (088). */
  stats(): { readonly calls: number; readonly myselfCalls: number } {
    return { calls: this.calls, myselfCalls: this.myselfCalls };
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
}
