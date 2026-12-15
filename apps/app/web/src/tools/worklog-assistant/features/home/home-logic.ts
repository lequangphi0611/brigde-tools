import { copyFlavorOf, type JiraFlavor } from "../../shared/jira-flavor.ts";
import type { WorklogSetupDto } from "./api.ts";
import { copy } from "./home-copy.ts";

export type HomeState = "loading" | "error" | "unset" | "ready";

/** Trạng thái trang tool (`data-state` của `worklog-home`): có dữ liệu thì theo `jira.configured` (giữ dữ liệu khi tải lại nền lỗi). */
export function homeState(data: WorklogSetupDto | undefined, isError: boolean): HomeState {
  if (data === undefined) return isError ? "error" : "loading";
  return data.jira.configured ? "ready" : "unset";
}

/** Thân Notice "Đã có địa chỉ Jira" theo Loại Jira (102): Cloud nói "email và API token"; loại đang tải hay lỗi → câu Server (089). */
export const readyBodyOf = (flavor: JiraFlavor | undefined): string => (copyFlavorOf(flavor) === "cloud" ? copy.readyBodyCloud : copy.readyBody);
