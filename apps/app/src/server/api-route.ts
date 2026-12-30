import type { Context, Hono } from "hono";

/**
 * Mức truy cập route (ADR-0017, 030 D-2). `read`: chỉ đọc, luôn `GET`. `self`: thiết lập riêng của chính người gọi
 * (phiên, mật khẩu của mình, lựa chọn theo người xem), không bao giờ `GET`, bắt buộc JSON như `write`. `scoped` (116, ADR-0053):
 * ghi dữ liệu dùng chung trong phạm vi project được cấp của tool; như `write` (không `GET`, bắt JSON) nhưng member có tool qua cổng,
 * handler bắt buộc kiểm phạm vi (ngoài phạm vi = không tồn tại). Chỉ tool cấp được có `scope: "project"` (`scopedTools`). `write`:
 * thay đổi dữ liệu dùng chung, chỉ admin.
 */
export type ApiAccess = "read" | "self" | "scoped" | "write";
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
  /**
   * (073 review) Trần byte của thân request route `write`/`self`: router đọc thân có trần TRƯỚC handler (`Content-Length` khai quá trần →
   * từ chối không đọc; không khai, vd chunked → đọc dần và huỷ luồng khi vượt trần). Quá trần → `400 { error: "invalid_input" }` +
   * `Cache-Control: no-store`, handler không chạy. Handler đọc thân đã đệm bằng `jsonBodyOf`. Route `bodyOptional` luôn có trần
   * `BODY_OPTIONAL_MAX_BYTES`, không khai thêm.
   */
  readonly maxBodyBytes?: number;
  /**
   * (220, ADR-0086) Route ghi không tính là lượt thao tác của tool: web tự gọi chứ không do người dùng bấm, chỉ kiểm tra để hiện hộp thoại,
   * hoặc là cấu hình của admin. Không đi với `read` (`GET` không bao giờ tính).
   */
  readonly notUserAction?: true;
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
  /** Có khi route khai `notUserAction` (220). */
  readonly notUserAction?: true;
}

/** Cổng chạy trước handler của mọi route `/api/*`: trả `Response` để chặn, `null` để cho qua. */
export type ApiGuard = (c: Context, route: ApiGuardRoute) => Response | null | Promise<Response | null>;

/**
 * Móc chạy SAU handler của route `write`/`self` khi response là 2xx (052, D-3): nguồn "route ghi thành công" của tín hiệu
 * thay đổi. Không chạy cho `GET`, response 4xx/5xx hay handler ném lỗi. Lỗi của móc bị nuốt (không làm hỏng response đã thành công).
 */
export type ApiAfterWrite = (c: Context, route: ApiGuardRoute) => void;

/**
 * Móc bao quanh cả cổng lẫn handler của mọi route (221, ADR-0086): thấy `GET`, response lỗi, request bị chặn ở cổng và lỗi bị ném. `run` chạy
 * route; móc phải trả đúng response đó và ném lại đúng lỗi đó.
 */
export type ApiAround = (c: Context, route: ApiGuardRoute, run: () => Promise<Response>) => Promise<Response>;

/** Gộp nhiều móc bao quanh route (222): móc đứng trước bao ngoài móc đứng sau. */
export function aroundAll(...hooks: readonly ApiAround[]): ApiAround {
  return (c, route, run) => hooks.reduceRight<() => Promise<Response>>((inner, hook) => () => hook(c, route, inner), run)();
}

/** Gộp nhiều móc sau route ghi (220): chạy lần lượt, móc này lỗi không làm mất móc kia. */
export function afterWrites(...hooks: readonly ApiAfterWrite[]): ApiAfterWrite {
  return (c, route) => {
    for (const hook of hooks) {
      try {
        hook(c, route);
      } catch {
        // móc sau ghi không được làm hỏng route đã ghi thành công, cũng không chặn móc khác
      }
    }
  };
}

export interface ApiRouter {
  route(method: ApiMethod, path: string, meta: ApiRouteMeta, handler: Handler): void;
  /** Bảng route đã khai báo, theo thứ tự đăng ký. */
  readonly table: readonly ApiRouteEntry[];
}

/** Trần thân của route `bodyOptional`: thân rỗng, hoặc JSON nhỏ (vd `{}`, `{ confirmed }`, `{ spot }` của `PUT …/tasks/:id/child`). */
export const BODY_OPTIONAL_MAX_BYTES = 1024;

/**
 * Thân JSON của request (đã được router đọc có trần nếu route khai `maxBodyBytes`/`bodyOptional`). Không đọc được hay JSON hỏng →
 * `undefined` (route trả `400 invalid_input`). Không ném, không log: thân có thể chứa bí mật.
 */
export async function jsonBodyOf(c: Context): Promise<unknown> {
  try {
    return (await c.req.json()) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Đọc thân request với trần byte rồi đệm lại cho handler (`c.req.raw` thay bằng request mang thân đã đọc). `Content-Length` khai quá
 * trần → `false` ngay, không đọc; không khai (chunked) thì đọc dần và huỷ luồng khi vượt trần. Không có thân → `true`.
 */
async function bufferBodyWithin(c: Context, maxBytes: number): Promise<boolean> {
  const raw = c.req.raw;
  const declared = raw.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) return false;
  if (raw.body === null) return true;
  if (raw.bodyUsed) {
    const cached = await c.req.text().catch(() => undefined);
    return cached !== undefined && new TextEncoder().encode(cached).byteLength <= maxBytes;
  }
  const reader = raw.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return false;
      }
      chunks.push(value);
    }
  } catch {
    return false;
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  c.req.raw = new Request(raw, { body: bytes });
  return true;
}

/**
 * Nơi duy nhất đăng ký route `/api/*` (ADR-0017). Bắt buộc khai báo `{ tool, access }`; `GET` luôn là `read`,
 * `read` luôn là `GET` (GET không thay đổi dữ liệu nghiệp vụ; ngoại lệ duy nhất là cache tra lười GitHub login, 104, ADR-0049). Route `write` và `self` bắt buộc `Content-Type: application/json` (415), trừ
 * request không thân tới route khai `bodyOptional` (091). Sai thì ném lúc dựng app, không đợi tới lúc chạy.
 */
export function createApiRouter(
  app: Hono,
  options: {
    guard?: ApiGuard;
    knownTools?: readonly string[];
    afterWrite?: ApiAfterWrite;
    around?: ApiAround;
    /** (116) Tool được khai route `scoped` (tool cấp được có `scope: "project"`); không khai → không route `scoped` nào hợp lệ. */
    scopedTools?: readonly string[];
  } = {},
): ApiRouter {
  const { guard, knownTools, afterWrite, around, scopedTools = [] } = options;
  const table: ApiRouteEntry[] = [];
  return {
    table,
    route(method, path, meta, handler) {
      if (!path.startsWith("/api/")) throw new Error(`api route phải bắt đầu bằng /api/: ${path}`);
      if ((method === "GET") !== (meta.access === "read")) throw new Error(`${method} ${path}: GET phải là read và ngược lại`);
      if (meta.public && meta.tool !== "app") throw new Error(`${method} ${path}: chỉ route tool "app" được khai public`);
      if (meta.public && meta.access === "self") throw new Error(`${method} ${path}: route self không thể public (không có người dùng)`);
      if (meta.adminOnly && meta.access !== "read") throw new Error(`${method} ${path}: adminOnly chỉ đi với read`);
      if (meta.access === "scoped" && meta.public) throw new Error(`${method} ${path}: route scoped không thể public (không có người dùng)`);
      if (meta.access === "scoped" && !scopedTools.includes(meta.tool)) throw new Error(`${method} ${path}: tool "${meta.tool}" không khai được route scoped (chỉ tool có phạm vi project)`);
      if (meta.bodyOptional && method !== "PUT" && method !== "DELETE") throw new Error(`${method} ${path}: bodyOptional chỉ đi với PUT/DELETE`);
      if (meta.notUserAction && meta.access === "read") throw new Error(`${method} ${path}: notUserAction không đi với read`);
      if (meta.maxBodyBytes !== undefined) {
        if (meta.access === "read") throw new Error(`${method} ${path}: maxBodyBytes chỉ đi với write/self/scoped`);
        if (meta.bodyOptional) throw new Error(`${method} ${path}: route bodyOptional đã có trần BODY_OPTIONAL_MAX_BYTES, không khai maxBodyBytes`);
        if (!Number.isSafeInteger(meta.maxBodyBytes) || meta.maxBodyBytes <= 0) throw new Error(`${method} ${path}: maxBodyBytes phải là số nguyên dương`);
      }
      if (knownTools && !knownTools.includes(meta.tool)) throw new Error(`${method} ${path}: tool "${meta.tool}" không có trong danh mục`);
      table.push({ method, path, ...meta });
      const guardRoute: ApiGuardRoute = { method, path, public: meta.public === true, tool: meta.tool, access: meta.access, adminOnly: meta.adminOnly === true, ...(meta.notUserAction ? { notUserAction: true as const } : {}) };
      // bodyOptional: thân rỗng hoặc JSON nhỏ, nên luôn đọc có trần nhỏ.
      const maxBytes = meta.bodyOptional ? BODY_OPTIONAL_MAX_BYTES : meta.maxBodyBytes;
      const serve = async (c: Context): Promise<Response> => {
        if (guard) {
          const denied = await guard(c, guardRoute);
          if (denied) return denied;
        }
        // Route ghi chỉ nhận JSON: form HTML không gửi được kiểu này mà không preflight CORS (chặn CSRF rẻ, 011; cùng cookie SameSite=Lax, 029).
        const writes = meta.access !== "read";
        const json = writes && (c.req.header("content-type") ?? "").split(";")[0]!.trim().toLowerCase() === "application/json";
        if (writes && !json && !meta.bodyOptional) return c.json({ error: "unsupported_media_type" }, 415);
        // Thân đọc có trần trước handler (bọc cả luồng chunked); quá trần → 400 invalid_input, handler không chạy.
        if (maxBytes !== undefined && !(await bufferBodyWithin(c, maxBytes))) {
          c.header("Cache-Control", "no-store");
          return c.json({ error: "invalid_input" }, 400);
        }
        // bodyOptional: request không thân được qua dù thiếu Content-Type (thân đã đệm được cache lại cho handler).
        if (writes && !json && (await c.req.text()) !== "") return c.json({ error: "unsupported_media_type" }, 415);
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
      app.on(method, path, around ? (c: Context) => around(c, guardRoute, () => serve(c)) : serve);
    },
  };
}
