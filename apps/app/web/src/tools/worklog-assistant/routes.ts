import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import { lazyPages } from "../../shared/router/lazy-pages.ts";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { requireAdminPage, requireTool } from "../../shared/router/tool-guard.ts";

const page = lazyPages(() => import("./pages.ts"));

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
  component: page("WorklogHomePage"),
});

export const worklogJiraSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/admin",
  beforeLoad: requireWorklogAdmin,
  component: page("JiraSettingsPage"),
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
  component: page("WorklogDayRoute"),
});

/**
 * `?month=` / `?week=` của trang Lịch worklog (091 D-7): tuỳ chọn, giữ nguyên văn như `?date=` của 090 (server quyết đúng/sai, URL không bị
 * viết lại); trang đổi sang chuỗi khi gửi (`calendarQueryOf`).
 */
export const worklogCalendarSearch = z.object({
  month: z.union([z.string(), z.number(), z.boolean()]).optional().catch(undefined),
  week: z.union([z.string(), z.number(), z.boolean()]).optional().catch(undefined),
});

export const worklogCalendarRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/calendar",
  validateSearch: worklogCalendarSearch,
  beforeLoad: requireWorklog,
  component: page("WorklogCalendarPage"),
});

/**
 * `?set=` của trang bộ rule (094 D-7): tuỳ chọn, id bộ đang xem, giữ nguyên văn như `?date=` của 090 (bộ phân tích mặc định đọc `?set=5`
 * thành số; trang quyết đúng/sai bằng `setParamOf`, sai thì "không tìm thấy bộ", URL không bị viết lại). Điều hướng truyền id dạng số để URL
 * là `?set=5`.
 */
export const worklogRulesSearch = z.object({
  set: z.union([z.string(), z.number(), z.boolean()]).optional().catch(undefined),
});

/** Bộ rule log work (093, 094): không mục nav riêng (mục "Kết nối Jira" sáng ở trang này, vào bằng link trên trang đó). */
export const worklogRulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/rules",
  validateSearch: worklogRulesSearch,
  beforeLoad: requireWorklog,
  component: page("WorklogRulesPage"),
});

/**
 * Bộ rule được share (100): `?set=` (id bộ được share đang xem) giữ nguyên văn như `?set` của trang bộ rule (`setParamOf`). Không mục nav
 * riêng (088): mục "Kết nối Jira" sáng ở trang này, vào bằng link "Bộ rule được share" ở thanh trên trang bộ rule.
 */
export const worklogSharedRulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/shared-rules",
  validateSearch: worklogRulesSearch,
  beforeLoad: requireWorklog,
  component: page("SharedRulesPage"),
});

/**
 * Soạn log bằng chat (095 D-12): `?date=` của bảng ngày giữ nguyên văn như 090 (server quyết đúng/sai), vắng = hôm nay của server. Không mục
 * nav riêng: vào từ link "Soạn bằng chat" trên trang ngày, mục "Worklog theo ngày" sáng ở trang này.
 */
export const worklogChatRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/chat",
  validateSearch: worklogDaySearch,
  beforeLoad: requireWorklog,
  component: page("WorklogChatPage"),
});

export const worklogAssistantRoutes = [worklogHomeRoute, worklogDayRoute, worklogCalendarRoute, worklogJiraSettingsRoute, worklogRulesRoute, worklogSharedRulesRoute, worklogChatRoute];
