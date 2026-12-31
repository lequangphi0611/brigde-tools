/**
 * Màn nào tính là lượt mở (220, AC-9). Khoá theo id route, không theo tiền tố đường dẫn: route mới phải được khai ở đây (tool hoặc
 * `null` = không báo), `screen.test.ts` đỏ khi thiếu.
 */
export type UsageTool = "translator" | "worklog-assistant" | "todo" | "slack-catchup";

export const ROUTE_USAGE: Readonly<Record<string, UsageTool | null>> = {
  "/setup": null,
  "/login": null,
  "/change-password": null,
  "/account": null,
  "/account/ai-key": null,
  "/invite/$token": null,
  "/messages": null,
  "/admin": null,
  "/admin/invites": null,
  "/admin/members": null,
  "/admin/ai-settings": null,
  "/admin/projects": null,
  "/admin/messages": null,
  "/admin/attention": null,
  "/admin/usage": null,
  "/admin/errors": null,
  "/admin/errors/$userId": null,
  "/admin/speed": null,
  "/": "translator",
  "/onboarding": "translator",
  "/backlog": "translator",
  "/projects": "translator",
  "/projects/new": "translator",
  "/issues/$id": "translator",
  "/queue": "translator",
  "/status": "translator",
  "/worklog-assistant": "worklog-assistant",
  "/worklog-assistant/day": "worklog-assistant",
  "/worklog-assistant/calendar": "worklog-assistant",
  // Cấu hình Jira, Slack: việc quản trị, dù route mang id tool.
  "/worklog-assistant/admin": null,
  "/worklog-assistant/rules": "worklog-assistant",
  "/worklog-assistant/shared-rules": "worklog-assistant",
  "/worklog-assistant/chat": "worklog-assistant",
  "/todo": "todo",
  "/slack-catchup": "slack-catchup",
  "/slack-catchup/memos/$id": "slack-catchup",
  "/slack-catchup/channels": "slack-catchup",
  "/slack-catchup/connections": "slack-catchup",
  "/slack-catchup/admin": null,
};

/** Màn của tool đang hiện: đường dẫn và issue đang mở trong khung đọc là thứ phân biệt hai lượt mở. */
export interface Screen {
  readonly tool: UsageTool;
  readonly path: string;
  readonly issue?: string;
}

export interface ScreenMatch {
  readonly routeId: string;
  readonly pathname: string;
  readonly status: string;
  readonly search: unknown;
}

/** Router khớp route không phân biệt hoa thường và mã hoá lại param, nên `/TODO` hay `/issues/I_x==` khác chuỗi với match của nó. */
function samePath(a: string, b: string): boolean {
  const plain = (path: string): string => {
    try {
      return decodeURIComponent(path).toLowerCase();
    } catch {
      return path.toLowerCase();
    }
  };
  return plain(a) === plain(b);
}

/**
 * Màn đã hiện xong từ các match đã resolved; `null` = không báo: route không thuộc tool, không có quyền hay lỗi (match không
 * `success`), đường lạ (route lá không tiêu hết đường dẫn).
 */
export function screenOf(pathname: string, matches: readonly ScreenMatch[]): Screen | null {
  const leaf = matches.at(-1);
  if (leaf === undefined || !samePath(leaf.pathname, pathname) || matches.some((m) => m.status !== "success")) return null;
  const tool = ROUTE_USAGE[leaf.routeId];
  if (!tool) return null;
  const issue = (leaf.search as { issue?: unknown }).issue;
  return { tool, path: pathname, ...(typeof issue === "string" ? { issue } : {}) };
}

export interface PageState {
  readonly session: { readonly state: string; readonly user?: { readonly mustChangePassword?: boolean } | null } | undefined;
  /** File của trang tải hỏng: đang hiện "Không tải được trang". */
  readonly loadFailed: boolean;
  readonly pathname: string;
  readonly matches: readonly ScreenMatch[];
}

/** Màn được báo: như `screenOf`, và chỉ khi đã đăng nhập, không bị buộc đổi mật khẩu, trang tải được. */
export function reportedScreen({ session, loadFailed, pathname, matches }: PageState): Screen | null {
  if (session?.state !== "authenticated" || session.user?.mustChangePassword || loadFailed) return null;
  return screenOf(pathname, matches);
}

/** Chuyển từ `prev` sang `next` có phải mở màn mới: đổi đường dẫn, hoặc khung đọc đổi sang một issue. Đóng khung, đổi bộ lọc thì không. */
export function isNewOpen(prev: Screen | null, next: Screen): boolean {
  return prev === null || prev.path !== next.path || (next.issue !== undefined && next.issue !== prev.issue);
}
