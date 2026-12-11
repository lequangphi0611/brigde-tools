import { Hono } from "hono";
import { z } from "zod";
import { JIRA_UNREACHABLE_REASONS } from "../shared/ports/jira-gateway.port.ts";
import type { FakeJiraGateway } from "./fake-jira-gateway.ts";

/** Đồ giả của Worklog Assistant mà harness điều khiển (088). */
export interface WorklogAssistantHarnessDeps {
  readonly jira: FakeJiraGateway;
}

export interface WorklogAssistantHarness {
  /** Mount ở `/__test__/worklog-assistant`. */
  readonly routes: Hono;
  /**
   * Phần của `/__test__/reset`: kịch bản về mặc định, `calls = 0`, bảng `myself` rỗng, `myselfCalls = 0` (089). Địa chỉ Jira đã lưu,
   * liên kết và PAT (`worklog_jira_link`, `worklog_jira_pat`) bị xoá cùng mọi bảng (`clearAllTables`).
   */
  reset(): void;
}

const jiraScriptSchema = z.union([
  z
    .object({
      serverInfo: z.object({ version: z.string().min(1), versionNumbers: z.array(z.number().int().min(0)).optional(), deploymentType: z.string().optional() }).strict(),
    })
    .strict(),
  z.object({ status: z.number().int().min(400).max(599) }).strict(),
  z.object({ redirect: z.number().int().min(300).max(399) }).strict(),
  z.object({ notJira: z.literal(true) }).strict(),
  z.object({ unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
]);

const TOKEN = z.string().min(1).max(512);
/** Kịch bản `myself` cho một token (089 D-9): strict, đúng một dạng. */
const myselfSchema = z.union([
  z
    .object({
      token: TOKEN,
      user: z.object({ key: z.string().min(1).max(255), name: z.string().min(1).max(255), displayName: z.string().max(255).optional() }).strict(),
    })
    .strict(),
  z.object({ token: TOKEN, status: z.number().int().min(400).max(599) }).strict(),
  z.object({ token: TOKEN, redirect: z.number().int().min(300).max(399) }).strict(),
  z.object({ token: TOKEN, notJira: z.literal(true) }).strict(),
  z.object({ token: TOKEN, unreachable: z.enum(JIRA_UNREACHABLE_REASONS) }).strict(),
]);

/**
 * Route `/__test__` của Worklog Assistant (088 D-4; hợp đồng ở `docs/architecture/testing-harness.md`). Chỉ lắp ở nhánh fake.
 * - `POST /jira`: đặt kịch bản `FakeJiraGateway` (strict; sai → `400 { error: "invalid_body" }`, kịch bản cũ giữ). Không xoá bộ đếm,
 *   không phát tín hiệu đẩy.
 * - `GET /jira`: `{ calls, myselfCalls }` (không URL, không token); `calls` chỉ đếm `checkServer`.
 * - (089 D-9) `POST /jira/myself`: đặt (thay) phản hồi `myself` cho một token (strict; sai → `400 { error: "invalid_body" }`, bảng giữ
 *   nguyên). Token chưa có trong bảng → `unauthorized`. Không xoá bộ đếm, không phát tín hiệu đẩy.
 */
export function worklogAssistantHarness(deps: WorklogAssistantHarnessDeps): WorklogAssistantHarness {
  const routes = new Hono();
  routes.post("/jira", async (c) => {
    const body = jiraScriptSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const d = body.data;
    if ("serverInfo" in d) {
      const { version, versionNumbers, deploymentType } = d.serverInfo;
      deps.jira.setScript({ serverInfo: { version, ...(versionNumbers !== undefined ? { versionNumbers } : {}), ...(deploymentType !== undefined ? { deploymentType } : {}) } });
    } else deps.jira.setScript(d);
    return c.json({ ok: true });
  });
  routes.post("/jira/myself", async (c) => {
    const body = myselfSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { token, ...script } = body.data;
    if ("user" in script) {
      const { key, name, displayName } = script.user;
      deps.jira.setMyself(token, { user: { key, name, ...(displayName !== undefined ? { displayName } : {}) } });
    } else deps.jira.setMyself(token, script);
    return c.json({ ok: true });
  });
  routes.get("/jira", (c) => c.json(deps.jira.stats()));
  return { routes, reset: () => deps.jira.reset() };
}
