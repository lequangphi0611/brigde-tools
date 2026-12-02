import type { Context, Hono } from "hono";

/** `read`: chỉ đọc (người được share dạng xem dùng được); `write`: thay đổi dữ liệu. ADR-0017. */
export type ApiAccess = "read" | "write";
export type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";

/** Metadata quyền của một route `/api/*`. Middleware authz (khi có auth) đọc bảng này, không suy từ URL. */
export interface ApiRouteMeta {
  readonly tool: string;
  readonly access: ApiAccess;
}

export interface ApiRouteEntry extends ApiRouteMeta {
  readonly method: ApiMethod;
  readonly path: string;
}

type Handler = (c: Context) => Response | Promise<Response>;

export interface ApiRouter {
  route(method: ApiMethod, path: string, meta: ApiRouteMeta, handler: Handler): void;
  /** Bảng route đã khai báo, theo thứ tự đăng ký. */
  readonly table: readonly ApiRouteEntry[];
}

/**
 * Nơi duy nhất đăng ký route `/api/*` (ADR-0017). Bắt buộc khai báo `{ tool, access }`; `GET` luôn là `read`,
 * `read` luôn là `GET` (GET không bao giờ thay đổi dữ liệu). Route `write` bắt buộc `Content-Type: application/json` (415). Sai thì ném lúc dựng app, không đợi tới lúc chạy.
 */
export function createApiRouter(app: Hono): ApiRouter {
  const table: ApiRouteEntry[] = [];
  return {
    table,
    route(method, path, meta, handler) {
      if (!path.startsWith("/api/")) throw new Error(`api route phải bắt đầu bằng /api/: ${path}`);
      if ((method === "GET") !== (meta.access === "read")) throw new Error(`${method} ${path}: GET phải là read và ngược lại`);
      table.push({ method, path, ...meta });
      if (meta.access === "write") {
        // Route ghi chỉ nhận JSON: form HTML không gửi được kiểu này mà không preflight CORS (chặn CSRF rẻ, 011; chống đầy đủ khi có auth).
        app.on(method, path, (c) => {
          const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
          return type === "application/json" ? handler(c) : c.json({ error: "unsupported_media_type" }, 415);
        });
        return;
      }
      app.on(method, path, handler);
    },
  };
}
