import { versionNumbersOf } from "../contexts/worklog/domain/jira-server-check.ts";
import type { JiraBaseUrl, JiraCallOptions, JiraGateway, JiraServerProbe, JiraUnreachableReason } from "../shared/ports/jira-gateway.port.ts";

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

/**
 * Cổng Jira giả (088 D-4): trả theo kịch bản cho mọi lần gọi tới khi đặt lại; đếm MỌI lần gọi; ghi URL lần cuối (chỉ unit đọc).
 * Đặt kịch bản không xoá bộ đếm; `reset` về mặc định (9.12.0), `calls = 0`, xoá URL lần cuối.
 */
export class FakeJiraGateway implements JiraGateway {
  private script: FakeJiraScript = DEFAULT_FAKE_JIRA_SCRIPT;
  private calls = 0;
  private last: JiraBaseUrl | null = null;

  setScript(script: FakeJiraScript): void {
    this.script = script;
  }

  reset(): void {
    this.script = DEFAULT_FAKE_JIRA_SCRIPT;
    this.calls = 0;
    this.last = null;
  }

  /** Cho `GET /__test__/worklog-assistant/jira`: không URL. */
  stats(): { readonly calls: number } {
    return { calls: this.calls };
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
}
