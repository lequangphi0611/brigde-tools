import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { JiraBaseUrl, JiraGateway, JiraServerProbe } from "../../../shared/ports/jira-gateway.port.ts";
import { parseJiraBaseUrl, type JiraUrlRejection } from "../domain/jira-base-url.ts";
import { jiraServerCheckOf, type JiraServerCheck } from "../domain/jira-server-check.ts";
import { jiraLine } from "./jira-line.ts";
import { readJiraBaseUrl } from "./jira-setup.ts";

/** Thời gian chờ cố định của một lần Kiểm tra (088 D-4; UI ghi "Tối đa 10 giây."). */
export const JIRA_CHECK_TIMEOUT_MS = 10_000;

export type CheckJiraServerResult =
  | { readonly ok: true; readonly result: JiraServerCheck }
  | { readonly ok: false; readonly error: "invalid_jira_url"; readonly reason: JiraUrlRejection }
  | { readonly ok: false; readonly error: "jira_url_not_set" };

/**
 * Kiểm tra máy chủ Jira (088 D-2, D-5): địa chỉ trong `baseUrl` (đã kiểm) hoặc, khi vắng, địa chỉ đã lưu → `JiraGateway.checkServer`.
 * Không lưu gì, không đổi địa chỉ đã lưu. Mỗi lần gọi cổng ghi đúng một dòng `[jira] SERVER_CHECK` (chỉ mã).
 */
export class CheckJiraServer {
  constructor(private readonly deps: { readonly settings: SettingStore; readonly gateway: JiraGateway; readonly log: (line: string) => void }) {}

  async check(input: { readonly baseUrl?: string }, opts: { readonly signal?: AbortSignal } = {}): Promise<CheckJiraServerResult> {
    let url: JiraBaseUrl;
    if (input.baseUrl !== undefined) {
      const parsed = parseJiraBaseUrl(input.baseUrl);
      if (!parsed.ok) return { ok: false, error: "invalid_jira_url", reason: parsed.reason };
      url = parsed.url;
    } else {
      const saved = readJiraBaseUrl(this.deps.settings);
      if (!saved) return { ok: false, error: "jira_url_not_set" };
      url = saved.url;
    }
    const result = jiraServerCheckOf(await this.call(url, opts.signal));
    this.deps.log(jiraLine.serverCheck(result));
    return { ok: true, result };
  }

  private async call(url: JiraBaseUrl, signal: AbortSignal | undefined): Promise<JiraServerProbe> {
    try {
      return await this.deps.gateway.checkServer(url, { timeoutMs: JIRA_CHECK_TIMEOUT_MS, ...(signal ? { signal } : {}) });
    } catch {
      return { kind: "unreachable", reason: "network" }; // port không ném cho ca dự kiến; không để lỗi (có thể chứa URL) đi tiếp
    }
  }
}
