import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { JIRA_FLAVORS, type JiraBaseUrl, type JiraFlavor } from "../../../shared/ports/jira-gateway.port.ts";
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

/** Khoá `SettingStore` của Loại Jira (102 D-2): `server` | `cloud`, lưu rõ (không phải bí mật). */
export const JIRA_FLAVOR_SETTING_KEY = "worklog.jiraFlavor";

const isJiraFlavor = (v: unknown): v is JiraFlavor => typeof v === "string" && (JIRA_FLAVORS as readonly string[]).includes(v);

/** Loại Jira đang lưu (102 D-2): vắng hoặc hỏng ⇒ `server` (mọi cài đặt có từ trước giữ hành vi Server/DC). Không log. */
export function readJiraFlavor(settings: SettingStore): JiraFlavor {
  const raw = settings.get(JIRA_FLAVOR_SETTING_KEY);
  return isJiraFlavor(raw) ? raw : "server";
}

/** Địa chỉ Jira đang lưu cùng Loại Jira, đọc một lần (102): `null` khi chưa đặt địa chỉ. Gọi trong một `UnitOfWork.run` để hai giá trị nhất quán. */
export function readCurrentJira(
  settings: SettingStore,
): { readonly url: JiraBaseUrl; readonly insecure: boolean; readonly flavor: JiraFlavor } | null {
  const saved = readJiraBaseUrl(settings);
  return saved === null ? null : { ...saved, flavor: readJiraFlavor(settings) };
}

/** Body `GET /api/worklog-assistant/jira-flavor` (102 D-2). */
export interface JiraFlavorView {
  readonly flavor: JiraFlavor;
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

  /** (102 D-2) Loại Jira đang lưu, cho mọi người được cấp tool; không cần địa chỉ đã đặt, không gọi Jira. */
  flavor(): JiraFlavorView {
    return { flavor: readJiraFlavor(this.deps.settings) };
  }
}

export type SetJiraBaseUrlResult =
  | { readonly ok: true; readonly baseUrl: string; readonly insecure: boolean }
  | { readonly ok: false; readonly error: "invalid_jira_url"; readonly reason: JiraUrlRejection };

/**
 * Đặt (ghi đè) địa chỉ Jira (088 D-5) và, khi có, Loại Jira (102 D-2): kiểm + chuẩn hoá, lưu cả hai trong **một** `UnitOfWork.run`, ghi một
 * dòng `[jira] URL_SET`; loại đổi thật sự (so với loại đang đọc được) thêm một dòng `[jira] FLAVOR_SET`. `flavor` vắng = giữ loại đang lưu.
 * Địa chỉ sai → không lưu gì, không log.
 */
export class SetJiraBaseUrl {
  constructor(private readonly deps: { readonly settings: SettingStore; readonly log: (line: string) => void; readonly unitOfWork: UnitOfWork }) {}

  set(raw: string, by: number, flavor?: JiraFlavor): SetJiraBaseUrlResult {
    const parsed = parseJiraBaseUrl(raw);
    if (!parsed.ok) return { ok: false, error: "invalid_jira_url", reason: parsed.reason };
    const { settings } = this.deps;
    const flavorChanged = this.deps.unitOfWork.run(() => {
      settings.set(JIRA_BASE_URL_SETTING_KEY, parsed.url);
      if (flavor === undefined) return false;
      const before = readJiraFlavor(settings);
      settings.set(JIRA_FLAVOR_SETTING_KEY, flavor);
      return before !== flavor;
    });
    this.deps.log(jiraLine.urlSet(by, parsed.insecure ? "http" : "https"));
    if (flavorChanged && flavor !== undefined) this.deps.log(jiraLine.flavorSet(by, flavor));
    return { ok: true, baseUrl: parsed.url, insecure: parsed.insecure };
  }
}
