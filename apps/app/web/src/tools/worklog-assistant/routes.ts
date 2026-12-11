import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { requireAdminPage, requireTool } from "../../shared/router/tool-guard.ts";
import { WorklogDayPage } from "./features/day/index.ts";
import { WorklogHomePage } from "./features/home/index.ts";
import { JiraSettingsPage } from "./features/jira-settings/index.ts";

/** Mọi route của tool gọi `requireTool` đầu `beforeLoad` (030): chưa được cấp quyền thì trang "chưa được cấp quyền", URL giữ nguyên. */
const requireWorklog = ({ context }: { readonly context: RouterContext }) => requireTool("worklog-assistant", context);

/** Trang chỉ admin (061): sau `requireWorklog`, member được dùng tool vẫn thấy trang chưa được cấp quyền biến thể `admin`. */
const requireWorklogAdmin = async ({ context }: { readonly context: RouterContext }) => {
  await requireWorklog({ context });
  await requireAdminPage("worklog-assistant", context);
};

export const worklogHomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant",
  beforeLoad: requireWorklog,
  component: WorklogHomePage,
});

export const worklogJiraSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/admin",
  beforeLoad: requireWorklogAdmin,
  component: JiraSettingsPage,
});

/**
 * `?date=` của trang ngày (090 D-7): tuỳ chọn, giữ nguyên văn (server quyết đúng/sai, trình duyệt không tự kiểm lịch). Bộ phân tích search
 * mặc định đọc chuỗi như `20261210` thành số: giữ nguyên kiểu (đổi kiểu làm router viết lại URL), trang đổi sang chuỗi khi gửi
 * (`dayParamOf`), nên server trả `invalid_date` thay vì lặng lẽ về hôm nay.
 */
export const worklogDaySearch = z.object({
  date: z.union([z.string(), z.number(), z.boolean()]).optional().catch(undefined),
});

export const worklogDayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/day",
  validateSearch: worklogDaySearch,
  beforeLoad: requireWorklog,
  component: WorklogDayPage,
});

export const worklogAssistantRoutes = [worklogHomeRoute, worklogDayRoute, worklogJiraSettingsRoute];
