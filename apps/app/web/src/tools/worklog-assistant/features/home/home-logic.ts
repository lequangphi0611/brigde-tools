import type { WorklogSetupDto } from "./api.ts";

export type HomeState = "loading" | "error" | "unset" | "ready";

/** Trạng thái trang tool (`data-state` của `worklog-home`): có dữ liệu thì theo `jira.configured` (giữ dữ liệu khi tải lại nền lỗi). */
export function homeState(data: WorklogSetupDto | undefined, isError: boolean): HomeState {
  if (data === undefined) return isError ? "error" : "loading";
  return data.jira.configured ? "ready" : "unset";
}
