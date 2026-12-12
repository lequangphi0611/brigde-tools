import type { Context } from "hono";
import { z } from "zod";
import type { DeleteUserAiKey, GetUserAiKey, SaveUserAiKey } from "../../contexts/ai-secrets/application/ai-secrets.ts";
import type { CheckUserAiConnection } from "../../contexts/ai-secrets/application/check-ai-connection.ts";
import type { ApiRouter } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";
import { readJsonWithin } from "../json-body.ts";

/** Phần của `Deps` mà route Key AI cá nhân dùng (073, D-4). Chỉ use case nhận `userId` của người gọi: không có cách chọn chủ key. */
export interface AccountAiKeyApiDeps {
  readonly getKey: GetUserAiKey;
  readonly saveKey: SaveUserAiKey;
  readonly deleteKey: DeleteUserAiKey;
  readonly checkKey: CheckUserAiConnection;
}

/**
 * Trần byte của thân JSON mọi route ghi `/api/account/ai-key*`. Thân hợp lệ lớn nhất ~5,6 KB (token 512 ký tự ASCII escape
 * `\uXXXX` 6 byte + model 200 code point ngoài BMP escape 12 byte + tên trường); trần gấp gần ba để chừa khoảng trắng dán kèm.
 * Quá trần → `400 invalid_input` trước khi parse.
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
 */
export function registerAccountAiKeyApi(api: ApiRouter, deps: AccountAiKeyApiDeps): void {
  const base = "/api/account/ai-key";
  const noStore = (c: Context): void => c.header("Cache-Control", "no-store");
  const body = (c: Context): Promise<unknown> => readJsonWithin(c, ACCOUNT_AI_KEY_MAX_BODY_BYTES);

  api.route("GET", base, { tool: "app", access: "read" }, (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    return c.json(deps.getKey.read(user.userId));
  });

  api.route("PUT", base, { tool: "app", access: "self" }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = keySchema.safeParse(await body(c));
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
  api.route("DELETE", base, { tool: "app", access: "self" }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    if (!deleteSchema.safeParse(await body(c)).success) return c.json({ error: "invalid_input" }, 400);
    deps.deleteKey.delete(user.userId);
    return c.json(deps.getKey.read(user.userId));
  });

  // Kiểm thử / lấy danh sách model bằng key đã lưu (`{}`) hoặc token đang gõ. Base URL luôn là base URL đã lưu của app.
  // Kết quả kiểm thử (kể cả lỗi gateway, mã chặn) là 200 + `result` (dạng 068); 400 chỉ cho body sai hoặc token sai dạng.
  api.route("POST", `${base}/check`, { tool: "app", access: "self" }, async (c: Context) => {
    noStore(c);
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = checkSchema.safeParse(await body(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { token, authHeader } = parsed.data;
    const result = await deps.checkKey.check(user.userId, { ...(token !== undefined ? { token } : {}), ...(authHeader !== undefined ? { authHeader } : {}) }, { signal: c.req.raw.signal });
    if (!result.ok) return c.json({ error: result.error }, 400);
    return c.json(result.check);
  });
}
