import type { Context, Hono } from "hono";

/** `read`: chỉ đọc (người được share dạng xem dùng được); `write`: thay đổi dữ liệu. ADR-0017. */
export type ApiAccess = "read" | "write";
export type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";

/** Metadata quyền của một route `/api/*`. Middleware authz (khi có auth) đọc bảng này, không suy từ URL. */
export interface ApiRouteMeta {
  readonly tool: string;
  readonly access: ApiAccess;
  /** Route công khai (029, D-5): không qua cổng phiên. Chỉ route nền tảng `tool: "app"` được khai. */
  readonly public?: true;
}

export interface ApiRouteEntry extends ApiRouteMeta {
  readonly method: ApiMethod;
  readonly path: string;
}

type Handler = (c: Context) => Response | Promise<Response>;

/**
 * Cổng chạy trước handler của mọi route `/api/*` (029, D-5): trả `Response` để chặn, `null` để cho qua.
 * `public` = route khai `public: true` (không bị chặn bởi cổng phiên).
 */
export type ApiGuard = (c: Context, route: { readonly method: string; readonly public: boolean }) => Response | null | Promise<Response | null>;

export interface ApiRouter {
  route(method: ApiMethod, path: string, meta: ApiRouteMeta, handler: Handler): void;
  /** Bảng route đã khai báo, theo thứ tự đăng ký. */
  readonly table: readonly ApiRouteEntry[];
}

/**
 * Nơi duy nhất đăng ký route `/api/*` (ADR-0017). Bắt buộc khai báo `{ tool, access }`; `GET` luôn là `read`,
 * `read` luôn là `GET` (GET không bao giờ thay đổi dữ liệu). Route `write` bắt buộc `Content-Type: application/json` (415). Sai thì ném lúc dựng app, không đợi tới lúc chạy.
 */
export function createApiRouter(app: Hono, options: { guard?: ApiGuard } = {}): ApiRouter {
  const { guard } = options;
  const table: ApiRouteEntry[] = [];
  return {
    table,
    route(method, path, meta, handler) {
      if (!path.startsWith("/api/")) throw new Error(`api route phải bắt đầu bằng /api/: ${path}`);
      if ((method === "GET") !== (meta.access === "read")) throw new Error(`${method} ${path}: GET phải là read và ngược lại`);
      if (meta.public && meta.tool !== "app") throw new Error(`${method} ${path}: chỉ route tool "app" được khai public`);
      table.push({ method, path, ...meta });
      const isPublic = meta.public === true;
      app.on(method, path, async (c) => {
        if (guard) {
          const denied = await guard(c, { method, public: isPublic });
          if (denied) return denied;
        }
        if (meta.access === "write") {
          // Route ghi chỉ nhận JSON: form HTML không gửi được kiểu này mà không preflight CORS (chặn CSRF rẻ, 011; cùng cookie SameSite=Lax, 029).
          const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
          if (type !== "application/json") return c.json({ error: "unsupported_media_type" }, 415);
        }
        return handler(c);
      });
    },
  };
}
