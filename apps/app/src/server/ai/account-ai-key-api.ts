import type { Context } from "hono";
import { z } from "zod";
import type { DeleteUserAiKey, GetAiKeyInUse, GetUserAiKey, SaveUserAiKey } from "../../contexts/ai-secrets/application/ai-secrets.ts";
import type { CheckUserAiConnection } from "../../contexts/ai-secrets/application/check-ai-connection.ts";
import { jsonBodyOf, type ApiRouter } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";

/** Phần của `Deps` mà route Key AI cá nhân dùng (073, D-4). Chỉ use case nhận `userId` của người gọi: không có cách chọn chủ key. */
export interface AccountAiKeyApiDeps {
  readonly getKey: GetUserAiKey;
  readonly saveKey: SaveUserAiKey;
  readonly deleteKey: DeleteUserAiKey;
  readonly checkKey: CheckUserAiConnection;
  /** (114, D-3) Key đang dùng của chính người gọi (luật key chung): chỉ nguồn key hoặc lý do. */
  readonly getKeyInUse: GetAiKeyInUse;
}

/**
 * Trần byte của thân JSON mọi route ghi `/api/account/ai-key*`. Thân hợp lệ lớn nhất ~5,6 KB (token 512 ký tự ASCII escape
 * `\uXXXX` 6 byte + model 200 code point ngoài BMP escape 12 byte + tên trường); trần gấp gần ba để chừa khoảng trắng dán kèm.
 * Router đọc thân có trần (`maxBodyBytes`); quá trần → `400 invalid_input` trước khi parse.
 */
export const ACCOUNT_AI_KEY_MAX_BODY_BYTES = 16 * 1024;

const authHeaderSchema = z.enum(["bearer", "x-api-key"]);
/** `strict`: trường thừa (`owner`, `userId`…) → `invalid_input`; chủ key luôn lấy từ phiên. */
const keySchema = z.object({ token: z.string().optional(), model: z.string(), authHeader: authHeaderSchema.optional() }).strict();
const checkSchema = z.object({ token: z.string().optional(), authHeader: authHeaderSchema.optional() }).strict();
const deleteSchema = z.object({}).strict();

/**
 * Route Key AI cá nhân của trang `/account/ai-key` (073, D-4). Tool nền tảng `app`: mọi người dùng đã đăng nhập (kể cả member chưa
 * được cấp tool nào, kể cả admin cho key của chính mình); chưa đăng nhập → 401 (cổng phiên). Chỉ trả dạng che + trạng thái base URL
 * của app; không response nào lặp lại token, base URL, host, dấu vân. Thân JSON đọc có trần byte; JSON lỗi → 400 (không bao giờ tới
 * `console.error`); mọi response do handler trả có `Cache-Control: no-store`. Không log ở đây: use case ghi dòng `[ai-secrets]`.
 * (114, D-3) `GET …/in-use`: key đang dùng của các tool AI cho chính người gọi (`{ source: user | app }` | `{ source: none, reason }`),
 * route riêng để body `AccountAiKeyView` giữ đúng dạng 073; không dạng che, model hay base URL của key app. (115, D-3) Thêm
 * `excludedFeatures` (mã tính năng) chỉ khi `source = app` và admin tắt key chung cho ít nhất một tính năng.
 */
export function registerAccountAiKeyApi(api: ApiRouter, deps: AccountAiKeyApiDeps): void {
  const base = "/api/account/ai-key";
  const noStore = (c: Context): void => c.header("Cache-Control", "no-store");
  const write = { tool: "app", access: "self", maxBodyBytes: ACCOUNT_AI_KEY_MAX_BODY_BYTES } as const;

  api.route("GET", base, { tool: "app", access: "read" }, (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    return c.json(deps.getKey.read(user.userId));
  });

  api.route("PUT", base, write, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = keySchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { token, model, authHeader } = parsed.data;
    const result = deps.saveKey.save(user.userId, { model, ...(token !== undefined ? { token } : {}), ...(authHeader !== undefined ? { authHeader } : {}) });
    if (!result.ok) {
      if (result.error === "secret_store_unavailable") return c.json({ error: "secret_store_unavailable" }, 500);
      return c.json({ error: result.error }, 400);
    }
    return c.json(deps.getKey.read(user.userId));
  });

  // Idempotent: luôn 200 kèm view (không 204). Không chặn `provider_in_use` (chỉ key của app, 071).
  api.route("DELETE", base, write, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    if (!deleteSchema.safeParse(await jsonBodyOf(c)).success) return c.json({ error: "invalid_input" }, 400);
    deps.deleteKey.delete(user.userId);
    return c.json(deps.getKey.read(user.userId));
  });

  // Kiểm thử / lấy danh sách model bằng key đã lưu (`{}`) hoặc token đang gõ. Base URL luôn là base URL đã lưu của app.
  // Kết quả kiểm thử (kể cả lỗi gateway, mã chặn) là 200 + `result` (dạng 068); 400 chỉ cho body sai hoặc token sai dạng.
  api.route("POST", `${base}/check`, write, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = checkSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { token, authHeader } = parsed.data;
    const result = await deps.checkKey.check(user.userId, { ...(token !== undefined ? { token } : {}), ...(authHeader !== undefined ? { authHeader } : {}) }, { signal: c.req.raw.signal });
    if (!result.ok) return c.json({ error: result.error }, 400);
    return c.json(result.check);
  });

  api.route("GET", `${base}/in-use`, { tool: "app", access: "read" }, (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    return c.json(deps.getKeyInUse.read(user.userId));
  });
}
