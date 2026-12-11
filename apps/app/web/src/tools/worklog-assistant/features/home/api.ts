import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `GET /api/worklog-assistant/setup` (088 D-2; khớp server, web không import server). Không có địa chỉ Jira. */
export interface WorklogSetupDto {
  readonly jira: { readonly configured: boolean };
}

export const worklogSetupQueryKey = ["worklog-assistant", "setup"] as const;

export const fetchWorklogSetup = (signal?: AbortSignal): Promise<FetchResult<WorklogSetupDto>> =>
  getJson("/api/worklog-assistant/setup", signal, (j) => ({ jira: { configured: (j as WorklogSetupDto).jira?.configured === true } }));
