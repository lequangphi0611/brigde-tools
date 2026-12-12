import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

/**
 * Mức truy cập route (ADR-0017, 030 D-2). `read`: chỉ đọc, luôn `GET`. `self`: thiết lập riêng của chính người gọi
 * (phiên, mật khẩu của mình, lựa chọn theo người xem), không bao giờ `GET`, bắt buộc JSON như `write`. `write`: thay đổi
 * dữ liệu dùng chung, chỉ admin.
 */
export type ApiAccess = "read" | "self" | "write";
/** 094: thêm `PATCH` (đổi tên bộ rule `PATCH /api/worklog-assistant/rule-sets/:id`); như `POST`/`PUT`, bắt buộc JSON (415). */
export type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Metadata quyền của một route `/api/*`. Middleware authz (khi có auth) đọc bảng này, không suy từ URL. */
export interface ApiRouteMeta {
  readonly tool: string;
  readonly access: ApiAccess;
  /** Route công khai (029, D-5): không qua cổng phiên. Chỉ route nền tảng `tool: "app"` được khai. */
  readonly public?: true;
  /** Route đọc chỉ admin (030, D-2). Chỉ hợp lệ với `read`: `write` vốn chỉ admin, `self` không nhận. */
  readonly adminOnly?: true;
  /**
   * (091 D-6) Route `PUT`/`DELETE` nhận request KHÔNG có thân mà không cần `Content-Type` (vd `PUT /api/worklog-assistant/days-off/:date`).
   * Có thân thì vẫn phải `application/json` (415). Vẫn chặn CSRF: form HTML không gửi được `PUT`/`DELETE`, và `fetch` khác origin với hai
   * phương thức này luôn preflight CORS (server không trả header CORS). Không đi với `POST`/`GET`.
   */
  readonly bodyOptional?: true;
}

export interface ApiRouteEntry extends ApiRouteMeta {
  readonly method: ApiMethod;
  readonly path: string;
}

type Handler = (c: Context) => Response | Promise<Response>;

/** Metadata của route đang được gọi, đưa cho cổng (029 D-5, 030 D-3). `public` = route khai `public: true`. */
export interface ApiGuardRoute {
  readonly method: string;
  /** Đường khai báo của route (có thể có `:param`), không phải đường request. */
  readonly path: string;
  readonly public: boolean;
  readonly tool: string;
  readonly access: ApiAccess;
  readonly adminOnly: boolean;
}

/** Cổng chạy trước handler của mọi route `/api/*`: trả `Response` để chặn, `null` để cho qua. */
export type ApiGuard = (c: Context, route: ApiGuardRoute) => Response | null | Promise<Response | null>;

/**
 * Móc chạy SAU handler của route `write`/`self` khi response là 2xx (052, D-3): nguồn "route ghi thành công" của tín hiệu
 * thay đổi. Không chạy cho `GET`, response 4xx/5xx hay handler ném lỗi. Lỗi của móc bị nuốt (không làm hỏng response đã thành công).
 */
export type ApiAfterWrite = (c: Context, route: ApiGuardRoute) => void;

export interface ApiRouter {
  route(method: ApiMethod, path: string, meta: ApiRouteMeta, handler: Handler): void;
  /** Bảng route đã khai báo, theo thứ tự đăng ký. */
  readonly table: readonly ApiRouteEntry[];
}

/** Trần thân của route `bodyOptional` (thân hợp lệ chỉ là rỗng hoặc `{}`). */
export const BODY_OPTIONAL_MAX_BYTES = 1024;

/**
 * Nơi duy nhất đăng ký route `/api/*` (ADR-0017). Bắt buộc khai báo `{ tool, access }`; `GET` luôn là `read`,
 * `read` luôn là `GET` (GET không bao giờ thay đổi dữ liệu). Route `write` và `self` bắt buộc `Content-Type: application/json` (415), trừ
 * request không thân tới route khai `bodyOptional` (091). Sai thì ném lúc dựng app, không đợi tới lúc chạy.
 */
export function createApiRouter(app: Hono, options: { guard?: ApiGuard; knownTools?: readonly string[]; afterWrite?: ApiAfterWrite } = {}): ApiRouter {
  const { guard, knownTools, afterWrite } = options;
  const table: ApiRouteEntry[] = [];
  return {
    table,
    route(method, path, meta, handler) {
      if (!path.startsWith("/api/")) throw new Error(`api route phải bắt đầu bằng /api/: ${path}`);
      if ((method === "GET") !== (meta.access === "read")) throw new Error(`${method} ${path}: GET phải là read và ngược lại`);
      if (meta.public && meta.tool !== "app") throw new Error(`${method} ${path}: chỉ route tool "app" được khai public`);
      if (meta.public && meta.access === "self") throw new Error(`${method} ${path}: route self không thể public (không có người dùng)`);
      if (meta.adminOnly && meta.access !== "read") throw new Error(`${method} ${path}: adminOnly chỉ đi với read`);
      if (meta.bodyOptional && method !== "PUT" && method !== "DELETE") throw new Error(`${method} ${path}: bodyOptional chỉ đi với PUT/DELETE`);
      if (knownTools && !knownTools.includes(meta.tool)) throw new Error(`${method} ${path}: tool "${meta.tool}" không có trong danh mục`);
      table.push({ method, path, ...meta });
      const guardRoute: ApiGuardRoute = { method, path, public: meta.public === true, tool: meta.tool, access: meta.access, adminOnly: meta.adminOnly === true };
      const run = async (c: Context): Promise<Response> => {
        if (guard) {
          const denied = await guard(c, guardRoute);
          if (denied) return denied;
        }
        if (meta.access === "write" || meta.access === "self") {
          // Route ghi chỉ nhận JSON: form HTML không gửi được kiểu này mà không preflight CORS (chặn CSRF rẻ, 011; cùng cookie SameSite=Lax, 029).
          const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
          // bodyOptional: request không thân được qua (thân đã đọc được cache lại cho handler).
          if (type !== "application/json" && !(meta.bodyOptional && (await c.req.text()) === "")) return c.json({ error: "unsupported_media_type" }, 415);
        }
        const res = await handler(c);
        if (afterWrite && meta.access !== "read" && res.status >= 200 && res.status < 300) {
          try {
            afterWrite(c, guardRoute);
          } catch {
            // tín hiệu thay đổi không được làm hỏng route đã ghi thành công
          }
        }
        return res;
      };
      // bodyOptional: thân hợp lệ chỉ là rỗng hoặc `{}`, nên đọc có trần nhỏ (bodyLimit bọc cả luồng chunked; quá trần → 400 invalid_input).
      const limited = meta.bodyOptional ? bodyLimit({ maxSize: BODY_OPTIONAL_MAX_BYTES, onError: (c) => c.json({ error: "invalid_input" }, 400) }) : undefined;
      app.on(method, path, async (c) => {
        if (!limited) return run(c);
        let out: Response | undefined;
        const early = await limited(c, async () => {
          out = await run(c);
        });
        return early ?? out ?? c.res;
      });
    },
  };
}
