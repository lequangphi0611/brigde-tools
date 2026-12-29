import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiRouter } from "../../../server/api-route.ts";
import { catchupLine } from "../contexts/catchup/application/catchup-line.ts";
import type { SourceSettings } from "../contexts/catchup/application/source-settings.ts";

/** Id của tool trong metadata route, danh mục tool và tiền tố URL (173, ADR-0028). */
export const SLACK_CATCHUP_TOOL = "slack-catchup";
/** Trần byte thân mọi route ghi. */
export const MAX_CATCHUP_BODY_BYTES = 2 * 1024;

export interface SlackCatchupApiDeps {
  readonly sourceSettings: SourceSettings;
  readonly log: (line: string) => void;
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
}

const domainBodySchema = z.object({ domain: z.string() }).strict();
const workspaceBodySchema = z.object({ name: z.string(), host: z.string() }).strict();
const removeWorkspaceBodySchema = z.object({ confirmed: z.boolean().optional() }).strict();
const gatewayBodySchema = z.object({ fingerprint: z.string() }).strict();

const ERROR_STATUS = {
  invalid_input: 400,
  invalid_domain: 400,
  invalid_workspace_name: 400,
  invalid_workspace_host: 400,
  workspace_not_found: 404,
  domain_not_set: 409,
  workspaces_exist: 409,
  host_outside_domain: 409,
  workspace_exists: 409,
  workspace_name_taken: 409,
  workspace_limit: 409,
  workspace_in_use: 409,
  no_gateway: 409,
  gateway_changed: 409,
} as const;
type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: keyof typeof ERROR_STATUS };

/** Tham số id trên đường dẫn không phải số nguyên dương → `0`, không trùng hàng nào: cùng 404 với id không tồn tại. */
export const idParamOf = (c: Context, param: string): number => {
  const raw = c.req.param(param) ?? "";
  return /^[1-9][0-9]{0,14}$/.test(raw) ? Number(raw) : 0;
};

/**
 * Route cấu hình của Slack Catchup (173; gỡ workspace trọn luồng 178): chỉ admin (tool trong `ADMIN_ONLY_TOOLS`; route đọc vẫn khai `adminOnly` để khi tool được cấp cho
 * member thì cấu hình không lộ). Route ghi 2xx trả cả cấu hình. Lỗi bất ngờ chỉ log tên thao tác + mã SQLite.
 */
export function registerSlackCatchupApi(api: ApiRouter, deps: SlackCatchupApiDeps, actorOf: (c: Context) => number): void {
  const base = `/api/${SLACK_CATCHUP_TOOL}/admin`;
  const tool = SLACK_CATCHUP_TOOL;
  const write = { tool, access: "write", maxBodyBytes: MAX_CATCHUP_BODY_BYTES, notUserAction: true } as const;
  const { sourceSettings } = deps;

  const handle = (op: string, run: (c: Context) => Outcome | Promise<Outcome>) => async (c: Context): Promise<Response> => {
    c.header("Cache-Control", "no-store");
    try {
      const outcome = await run(c);
      if (!outcome.ok) return c.json({ error: outcome.error }, ERROR_STATUS[outcome.error]);
      return c.json(sourceSettings.view());
    } catch (e) {
      deps.log(catchupLine.fail(op, deps.classifyStorageError(e)?.sqliteCode));
      return c.json({ error: "internal" }, 500);
    }
  };
  const withBody = <T>(schema: z.ZodType<T>, run: (body: T, by: number) => Outcome) => async (c: Context): Promise<Outcome> => {
    const parsed = schema.safeParse(await jsonBodyOf(c));
    return parsed.success ? run(parsed.data, actorOf(c)) : { ok: false, error: "invalid_input" };
  };

  api.route("GET", `${base}/settings`, { tool, access: "read", adminOnly: true }, handle("settings", () => ({ ok: true })));
  api.route("PUT", `${base}/domain`, write, handle("set_domain", withBody(domainBodySchema, (b, by) => sourceSettings.setDomain(b.domain, by))));
  api.route("POST", `${base}/workspaces`, write, handle("add_workspace", withBody(workspaceBodySchema, (b, by) => sourceSettings.addWorkspace(b, by))));
  api.route("DELETE", `${base}/workspaces/:id`, { tool, access: "write", bodyOptional: true, notUserAction: true }, handle("remove_workspace", async (c) => {
    // Không thân = chưa xác nhận.
    const body = removeWorkspaceBodySchema.safeParse((await c.req.text()) === "" ? {} : await jsonBodyOf(c));
    if (!body.success) return { ok: false, error: "invalid_input" };
    return sourceSettings.removeWorkspace(idParamOf(c, "id"), actorOf(c), { confirmed: body.data.confirmed === true });
  }));
  api.route("PUT", `${base}/gateway-confirmation`, write, handle("confirm_gateway", withBody(gatewayBodySchema, (b, by) => sourceSettings.confirmGateway(b.fingerprint, by))));
}
