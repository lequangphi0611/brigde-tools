import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { JiraBaseUrl } from "../../../shared/ports/jira-gateway.port.ts";
import { parseJiraBaseUrl, type JiraUrlRejection } from "../domain/jira-base-url.ts";
import { jiraLine } from "./jira-line.ts";

/** Khoá `SettingStore` của địa chỉ Jira (088 D-5): một giá trị của app, lưu rõ (không phải bí mật), không vào log. */
export const JIRA_BASE_URL_SETTING_KEY = "worklog.jiraBaseUrl";

/** Địa chỉ Jira đang lưu; giá trị hỏng (không qua `parseJiraBaseUrl`) đọc như chưa đặt. */
export function readJiraBaseUrl(settings: SettingStore): { readonly url: JiraBaseUrl; readonly insecure: boolean } | null {
  const raw = settings.get(JIRA_BASE_URL_SETTING_KEY);
  if (raw === null) return null;
  const parsed = parseJiraBaseUrl(raw);
  return parsed.ok ? { url: parsed.url, insecure: parsed.insecure } : null;
}

/** Body `GET /api/worklog-assistant/setup` (088 D-2): member chỉ biết đã/chưa đặt. */
export interface JiraSetupView {
  readonly jira: { readonly configured: boolean };
}

/** Body `GET|PUT /api/worklog-assistant/admin/jira` (088 D-2). */
export interface JiraAdminView {
  readonly baseUrl: string | null;
  readonly insecure: boolean;
}

/** Đọc trạng thái địa chỉ Jira (088 D-5). Không log. */
export class GetJiraSetup {
  constructor(private readonly deps: { readonly settings: SettingStore }) {}

  forMember(): JiraSetupView {
    return { jira: { configured: readJiraBaseUrl(this.deps.settings) !== null } };
  }

  forAdmin(): JiraAdminView {
    const saved = readJiraBaseUrl(this.deps.settings);
    return saved ? { baseUrl: saved.url, insecure: saved.insecure } : { baseUrl: null, insecure: false };
  }
}

export type SetJiraBaseUrlResult =
  | { readonly ok: true; readonly baseUrl: string; readonly insecure: boolean }
  | { readonly ok: false; readonly error: "invalid_jira_url"; readonly reason: JiraUrlRejection };

/** Đặt (ghi đè) địa chỉ Jira (088 D-5): kiểm + chuẩn hoá, lưu, ghi một dòng `[jira] URL_SET`. Sai → không lưu, không log. */
export class SetJiraBaseUrl {
  constructor(private readonly deps: { readonly settings: SettingStore; readonly log: (line: string) => void }) {}

  set(raw: string, by: number): SetJiraBaseUrlResult {
    const parsed = parseJiraBaseUrl(raw);
    if (!parsed.ok) return { ok: false, error: "invalid_jira_url", reason: parsed.reason };
    this.deps.settings.set(JIRA_BASE_URL_SETTING_KEY, parsed.url);
    this.deps.log(jiraLine.urlSet(by, parsed.insecure ? "http" : "https"));
    return { ok: true, baseUrl: parsed.url, insecure: parsed.insecure };
  }
}
