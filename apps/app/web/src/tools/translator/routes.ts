import { createRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { AdminOnlyDenied, requireAdminPage, requireTool } from "../../shared/router/tool-guard.ts";
import { AddProjectPage } from "./features/add-project/index.ts";
import { BacklogPage, fetchSavedFilter, hasFilterInSearch, savedFilterSearch } from "./features/backlog/index.ts";
import { InboxPage } from "./features/inbox/index.ts";
import { IssueRoute } from "./features/issue-reader/index.ts";
import { guardTarget, OnboardingPage, readOnboarding, readOnboardingForAdmin } from "./features/onboarding/index.ts";
import { ProjectSwitchPage } from "./features/viewing-project/index.ts";
import { QueuePage } from "./features/queue/index.ts";
import { StatusPage } from "./features/status/index.ts";
import { newProjectAccess, readMemberOwners } from "./shared/member-owners.ts";
import { issueParam, searchTextParam } from "./shared/search-param.ts";
import { applyProjectLink } from "./shared/viewing-project.ts";

/**
 * Route của tool Issue Translator. Giữ nguyên URL `/` và `/issues/<encodeURIComponent(id)>`: toast (ADR-0005) và e2e đã khoá
 * phụ thuộc vào chúng. Tool sau dùng tiền tố `/<tool-id>/…`.
 */
/** Mọi route của tool gọi đầu `beforeLoad` (030): chưa được cấp quyền thì trang "chưa được cấp quyền", không chạy guard riêng. */
const requireTranslator = ({ context }: { readonly context: RouterContext }) => requireTool("translator", context);

/** Trang chỉ admin (061): sau `requireTranslator`, member được dùng translator vẫn thấy trang chưa được cấp quyền biến thể `admin`. */
const requireTranslatorAdmin = async ({ context }: { readonly context: RouterContext }) => {
  await requireTranslator({ context });
  await requireAdminPage("translator", context);
};

const inboxSearch = z.object({
  // Giá trị sai → bỏ (dùng mặc định): state = open|closed|all, q = từ khoá (≤ 200 ký tự).
  // `project` chỉ là link chuyển project (048): beforeLoad áp rồi bỏ khỏi URL; không áp được (404) thì ở lại để hiện "không tìm thấy".
  state: z.enum(["open", "closed", "all"]).optional().catch(undefined),
  project: z.coerce.number().int().positive().optional().catch(undefined),
  q: searchTextParam,
  // Tab Inbox (107): chỉ `all` có nghĩa trên URL; vắng = mặc định (Liên quan khi đã khớp); giá trị sai → bỏ.
  view: z.enum(["relevant", "all"]).optional().catch(undefined),
  // Panel issue đang mở (027, ADR-0025): tham số ẩn, URL hiển thị là /issues/<id>.
  issue: issueParam,
});
export const inboxRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: inboxSearch,
  // Chưa có project → /onboarding (022). Lỗi đọc trạng thái thì ở lại Inbox (fail open).
  beforeLoad: async ({ context, cause, search }) => {
    await requireTranslator({ context });
    if (cause === "stay") return; // chỉ đổi search (mở/đóng/chuyển panel): không hỏi lại server (027)
    if (guardTarget("/", await readOnboardingForAdmin(context.queryClient)) === "/onboarding") throw redirect({ to: "/onboarding" });
    const { project, ...rest } = search;
    if (project !== undefined && (await applyProjectLink(context.queryClient, project)) === "switched") throw redirect({ to: "/", search: rest, replace: true });
  },
  component: InboxPage,
});
const wizardSearch = z.object({
  // Bước của wizard thêm project (013b) và URL đã dán; giá trị sai → bỏ (về bước đầu / ô trống).
  step: z.enum(["env", "project", "rules", "confirm"]).optional().catch(undefined),
  url: z.string().max(2000).optional().catch(undefined),
});
export const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  validateSearch: wizardSearch,
  // Đã có project → về Inbox (guard hai chiều, luôn hỏi lại server).
  beforeLoad: async ({ context }) => {
    await requireTranslatorAdmin({ context });
    if (guardTarget("/onboarding", await readOnboarding(context.queryClient)) === "/") throw redirect({ to: "/" });
  },
  component: OnboardingPage,
});
/**
 * Guard `/projects/new` (118 UI-3): sau guard tool, admin (hoặc chưa biết phiên, như 061) vào như 013b; member đọc danh sách owner
 * admin cho phép (`GET /api/projects/member-owners`, không gọi `/api/onboarding` hay `/api/status`): rỗng → trang chỉ admin như 031,
 * có owner hoặc lỗi đọc → vào (server vẫn chặn bằng `owner_not_allowed`).
 */
const requireProjectAdder = async ({ context }: { readonly context: RouterContext }) => {
  await requireTranslator({ context });
  try {
    await requireAdminPage("translator", context);
    return;
  } catch (e) {
    if (!(e instanceof AdminOnlyDenied)) throw e;
    if (newProjectAccess(false, await readMemberOwners(context.queryClient)) === "admin_only") throw e;
  }
};
// Thêm project (013b): admin, và member khi admin đã cho phép ít nhất một owner (118); không guard onboarding, chưa có project vẫn mở được (wizard không có bước Môi trường).
export const projectsNewRoute = createRoute({ getParentRoute: () => rootRoute, path: "/projects/new", validateSearch: wizardSearch, beforeLoad: requireProjectAdder, component: AddProjectPage });
// Màn "Đổi project" (048): project đang xem cho mọi màn. Chưa có project → /onboarding như Inbox.
export const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects",
  beforeLoad: async ({ context }) => {
    await requireTranslator({ context });
    if (guardTarget("/projects", await readOnboardingForAdmin(context.queryClient)) === "/onboarding") throw redirect({ to: "/onboarding" });
  },
  component: ProjectSwitchPage,
});
export const issueRoute = createRoute({ getParentRoute: () => rootRoute, path: "/issues/$id", beforeLoad: requireTranslator, component: IssueRoute });
export const statusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status", beforeLoad: requireTranslatorAdmin, component: StatusPage });

export const queueRoute = createRoute({ getParentRoute: () => rootRoute, path: "/queue", validateSearch: z.object({ issue: issueParam }), beforeLoad: requireTranslatorAdmin, component: QueuePage });

const backlogSearch = z.object({
  // Giá trị sai → bỏ (dùng mặc định): state = open|closed|all. `project`: link chuyển project như Inbox (048).
  project: z.coerce.number().int().positive().optional().catch(undefined),
  state: z.enum(["open", "closed", "all"]).optional().catch(undefined),
  q: searchTextParam,
  // 134: Status (mảng tên, ≤ 50, mỗi tên 1–100 ký tự), chưa assign ai, "Việc có thể nhận". Giá trị sai → bỏ.
  status: z.array(z.string().min(1).max(100)).max(50).optional().catch(undefined),
  assignee: z.literal("none").optional().catch(undefined),
  view: z.literal("claimable").optional().catch(undefined),
  // 135: label (mảng tên, ≤ 50, mỗi tên 1–100 ký tự). Giá trị sai → bỏ.
  label: z.array(z.string().min(1).max(100)).max(50).optional().catch(undefined),
  issue: issueParam,
});
export const backlogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/backlog",
  validateSearch: backlogSearch,
  // Chưa có project → /onboarding (022). Lỗi đọc trạng thái thì ở lại (fail open).
  beforeLoad: async ({ context, cause, search }) => {
    await requireTranslator({ context });
    if (cause === "stay") return; // xem inboxRoute
    if (guardTarget("/backlog", await readOnboardingForAdmin(context.queryClient)) === "/onboarding") throw redirect({ to: "/onboarding" });
    const { project, ...rest } = search;
    if (project !== undefined && (await applyProjectLink(context.queryClient, project)) === "switched") throw redirect({ to: "/backlog", search: rest, replace: true });
    // 135: vào Backlog mà URL chưa mang bộ lọc → bật bộ lọc đã lưu của board đang xem (giữ từ khoá, panel). Lỗi đọc → ở lại (fail open).
    if (project === undefined && !hasFilterInSearch(search)) {
      const saved = await fetchSavedFilter();
      if (saved !== null) {
        const filterSearch = savedFilterSearch(saved);
        if (Object.keys(filterSearch).length > 0) throw redirect({ to: "/backlog", search: { ...rest, ...filterSearch }, replace: true });
      }
    }
  },
  component: BacklogPage,
});

export const translatorRoutes = [inboxRoute, onboardingRoute, backlogRoute, projectsRoute, projectsNewRoute, issueRoute, queueRoute, statusRoute] as const;
