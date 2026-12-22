import type { Context } from "hono";
import { z } from "zod";
import type { DeleteAppAiKey, GetAiSettings, SaveAiBaseUrl, SaveAppAiKey } from "../../contexts/ai-secrets/application/ai-secrets.ts";
import type { GetAiProvider, SelectAiProvider } from "../../contexts/ai-secrets/application/ai-provider.ts";
import type { CheckAiConnection } from "../../contexts/ai-secrets/application/check-ai-connection.ts";
import type { GetSharedKeyScope, SetSharedKeyScope } from "../../contexts/ai-secrets/application/shared-key-scope.ts";
import { jsonBodyOf, type ApiRouter } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";

/** Phần của `Deps` mà route Cài đặt AI dùng (067, D-6). */
export interface AiSettingsApiDeps {
  readonly getSettings: GetAiSettings;
  readonly saveBaseUrl: SaveAiBaseUrl;
  readonly saveAppKey: SaveAppAiKey;
  readonly deleteAppKey: DeleteAppAiKey;
  /** (068) Kiểm thử kết nối / gợi ý model: `POST …/check`. */
  readonly checkConnection: CheckAiConnection;
  /** (071) Provider AI của app: `GET|PUT …/provider`. */
  readonly getProvider: GetAiProvider;
  readonly selectProvider: SelectAiProvider;
  /** (115) Phạm vi key chung theo tính năng: `GET|PUT …/shared-key-scope`. */
  readonly getSharedKeyScope: GetSharedKeyScope;
  readonly setSharedKeyScope: SetSharedKeyScope;
}

/** (115, D-4) Trần thân `PUT …/shared-key-scope` (thân đúng `{ feature, shared }`, vài chục byte). */
export const SHARED_KEY_SCOPE_MAX_BODY_BYTES = 1024;

const baseUrlSchema = z.object({ baseUrl: z.string() }).strict();
const appKeySchema = z.object({ token: z.string().optional(), model: z.string(), authHeader: z.enum(["bearer", "x-api-key"]).optional() }).strict();
const providerSchema = z.object({ provider: z.enum(["claude-cli", "anthropic-api"]) }).strict();
const checkSchema = z.object({ token: z.string().optional(), authHeader: z.enum(["bearer", "x-api-key"]).optional() }).strict();
const sharedKeyScopeSchema = z.object({ feature: z.string(), shared: z.boolean() }).strict();

/**
 * Route Cài đặt AI của khu Quản trị (067; 071: provider AI của app; 115: phạm vi key chung). Tool hệ thống `admin`. Chỉ trả dạng che; không response nào lặp lại giá trị đã gửi;
 * JSON lỗi được bắt bằng `.catch` (không bao giờ tới `console.error`); mọi response có `Cache-Control: no-store`.
 * Không log ở đây: use case ghi dòng `[ai-secrets]` (chỉ mã, `by=<userId>`).
 */
export function registerAiSettingsApi(api: ApiRouter, deps: AiSettingsApiDeps): void {
  const base = "/api/admin/ai-settings";
  const noStore = (c: Context): void => c.header("Cache-Control", "no-store");
  const settings = (c: Context) => c.json(deps.getSettings.read());

  api.route("GET", base, { tool: "admin", access: "read" }, (c: Context) => {
    noStore(c);
    return settings(c);
  });

  api.route("PUT", `${base}/base-url`, { tool: "admin", access: "write" }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = baseUrlSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.saveBaseUrl.save(parsed.data.baseUrl, user.userId);
    if (!result.ok) {
      if (result.error === "invalid_base_url") return c.json({ error: "invalid_base_url", reason: result.reason }, 400);
      return c.json({ error: "secret_store_unavailable" }, 500);
    }
    return settings(c);
  });

  api.route("PUT", `${base}/app-key`, { tool: "admin", access: "write" }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = appKeySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { token, model, authHeader } = parsed.data;
    const result = deps.saveAppKey.save({ model, ...(token !== undefined ? { token } : {}), ...(authHeader !== undefined ? { authHeader } : {}) }, user.userId);
    if (!result.ok) {
      if (result.error === "secret_store_unavailable") return c.json({ error: "secret_store_unavailable" }, 500);
      return c.json({ error: result.error }, 400);
    }
    return settings(c);
  });

  // (068, D-2) Kiểm thử kết nối / gợi ý model. `write` vì gọi hệ ngoài và nhận token trong body; không lưu gì.
  // Base URL luôn là base URL đã lưu. Kết quả kiểm thử (kể cả lỗi gateway) là 200 + `result`; 400 chỉ cho body sai.
  api.route("POST", `${base}/check`, { tool: "admin", access: "write" }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = checkSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { token, authHeader } = parsed.data;
    const result = await deps.checkConnection.check(
      { ...(token !== undefined ? { token } : {}), ...(authHeader !== undefined ? { authHeader } : {}) },
      user.userId,
      { signal: c.req.raw.signal },
    );
    if (!result.ok) return c.json({ error: result.error }, 400);
    return c.json(result.check);
  });

  api.route("DELETE", `${base}/app-key`, { tool: "admin", access: "write" }, (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    // (071, D-5) Đang dùng `anthropic-api` thì không xoá: chuyển về Claude CLI trước.
    if (!deps.deleteAppKey.delete(user.userId).ok) return c.json({ error: "provider_in_use" }, 409);
    return settings(c);
  });

  // (071, D-3) Provider AI của app: route riêng (dạng `GET /api/admin/ai-settings` giữ nguyên, e2e 067). PUT 2xx phát
  // `admin.aiSettings` qua `afterWrite` như mọi route ghi của tool `admin`.
  api.route("GET", `${base}/provider`, { tool: "admin", access: "read" }, (c: Context) => {
    noStore(c);
    return c.json(deps.getProvider.read());
  });

  api.route("PUT", `${base}/provider`, { tool: "admin", access: "write" }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = providerSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.selectProvider.select(parsed.data.provider, user.userId);
    if (!result.ok) return c.json({ error: result.error, reason: result.reason }, 409);
    return c.json(result.view);
  });

  // (115, D-4) Phạm vi key chung theo tính năng: route riêng (dạng `GET /api/admin/ai-settings` giữ nguyên, e2e 067/073). Thân có trần;
  // mã ngoài danh mục → 400 `unknown_feature`, không ghi. PUT 2xx phát `admin.aiSettings` qua `afterWrite` như mọi route ghi của `admin`.
  api.route("GET", `${base}/shared-key-scope`, { tool: "admin", access: "read" }, (c: Context) => {
    noStore(c);
    return c.json(deps.getSharedKeyScope.read());
  });

  api.route("PUT", `${base}/shared-key-scope`, { tool: "admin", access: "write", maxBodyBytes: SHARED_KEY_SCOPE_MAX_BODY_BYTES }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = sharedKeyScopeSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.setSharedKeyScope.set(parsed.data.feature, parsed.data.shared, user.userId);
    if (!result.ok) return c.json({ error: result.error }, 400);
    return c.json(result.scope);
  });
}
