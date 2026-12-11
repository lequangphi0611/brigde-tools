import type { Context } from "hono";
import { z } from "zod";
import type { ApiRouter } from "../../../server/api-route.ts";
import type { CheckJiraServer } from "../contexts/worklog/application/check-jira-server.ts";
import type { GetJiraSetup, SetJiraBaseUrl } from "../contexts/worklog/application/jira-setup.ts";

/** Id của tool trong metadata route, danh mục tool và tiền tố URL (088 D-1, ADR-0028). */
export const WORKLOG_ASSISTANT_TOOL = "worklog-assistant";

/** Phần của `Deps` mà route `/api/worklog-assistant/*` dùng (088 D-2). */
export interface WorklogAssistantApiDeps {
  readonly getJiraSetup: GetJiraSetup;
  readonly setJiraBaseUrl: SetJiraBaseUrl;
  readonly checkJiraServer: CheckJiraServer;
}

const baseUrlSchema = z.object({ baseUrl: z.string() }).strict();
const checkSchema = z.object({ baseUrl: z.string().optional() }).strict();

/**
 * Route của Worklog Assistant (088 D-2). `actorOf(c)`: userId của người dùng hiện tại (cổng phiên đã gắn), cho dòng `[jira] URL_SET`.
 * Kết quả Kiểm tra (kể cả lỗi Jira) luôn `200 { result }`; 400 chỉ cho body sai / địa chỉ sai; 409 khi chưa lưu địa chỉ mà body không có.
 * Không log ở đây: use case ghi dòng `[jira]` (chỉ mã).
 */
export function registerWorklogAssistantApi(api: ApiRouter, deps: WorklogAssistantApiDeps, actorOf: (c: Context) => number): void {
  const base = `/api/${WORKLOG_ASSISTANT_TOOL}`;
  const tool = WORKLOG_ASSISTANT_TOOL;

  // Member được cấp tool chỉ biết đã/chưa đặt địa chỉ (Câu hỏi 4).
  api.route("GET", `${base}/setup`, { tool, access: "read" }, (c: Context) => c.json(deps.getJiraSetup.forMember()));

  api.route("GET", `${base}/admin/jira`, { tool, access: "read", adminOnly: true }, (c: Context) => c.json(deps.getJiraSetup.forAdmin()));

  api.route("PUT", `${base}/admin/jira`, { tool, access: "write" }, async (c: Context) => {
    const parsed = baseUrlSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.setJiraBaseUrl.set(parsed.data.baseUrl, actorOf(c));
    if (!result.ok) return c.json({ error: result.error, reason: result.reason }, 400);
    return c.json({ baseUrl: result.baseUrl, insecure: result.insecure });
  });

  // Kiểm tra không lưu gì (D-2). `write` vì gọi hệ ngoài; signal của request huỷ lời gọi Jira khi trình duyệt đóng kết nối.
  api.route("POST", `${base}/admin/jira/check`, { tool, access: "write" }, async (c: Context) => {
    const parsed = checkSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { baseUrl } = parsed.data;
    const outcome = await deps.checkJiraServer.check(baseUrl !== undefined ? { baseUrl } : {}, { signal: c.req.raw.signal });
    if (outcome.ok) return c.json({ result: outcome.result });
    if (outcome.error === "jira_url_not_set") return c.json({ error: outcome.error }, 409);
    return c.json({ error: outcome.error, reason: outcome.reason }, 400);
  });
}
