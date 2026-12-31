import { AsyncLocalStorage } from "node:async_hooks";
import type { Context } from "hono";
import { z } from "zod";
import type { RecordErrors } from "../../contexts/monitoring/application/record-errors.ts";
import { errorCodeOf } from "../../contexts/monitoring/domain/app-error.ts";
import type { ErrorReport, ErrorReporter } from "../../shared/ports/error-reporter.port.ts";
import { jsonBodyOf, type ApiAround, type ApiRouter } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";
import { KNOWN_TOOLS } from "../tool-catalog.ts";
import { apiErrorOf, type ApiErrorInfo } from "./api-error.ts";
import { USAGE_PATH } from "./usage-api.ts";

/** Đường của route web báo trang hỏng; `route-signals.ts` dùng chung hằng này để không phát tín hiệu đẩy. */
export const CLIENT_ERROR_PATH = "/api/client-errors";
export const CLIENT_ERROR_MAX_BODY_BYTES = 512;
/** Mã trang hỏng web được báo. */
export const CLIENT_ERROR_CODES = ["render_failed", "script_error", "promise_rejected", "asset_failed"] as const;
/** `<tên>-<mã băm 8 ký tự>.js:<dòng>:<cột>`, đúng dạng tên file Vite build ra (`apps/app/web/vite.config.ts`). */
const CLIENT_ERROR_AT = /^[A-Za-z0-9_.-]{1,80}-[A-Za-z0-9_-]{8}\.js:\d{1,7}:\d{1,7}$/;

/** Route đứng ngoài thống kê lỗi (221) và tốc độ (222): luồng đẩy là kết nối dài; hai route số đo tự hỏng thì đã có dòng log riêng. */
export const UNWATCHED_ROUTES: ReadonlySet<string> = new Set(["/api/events", USAGE_PATH, CLIENT_ERROR_PATH]);

/** Request đang được xử lý. Việc chạy nền do request khởi động vẫn thấy request đó sau khi đã trả lời (`open` = false). */
interface RequestScope {
  readonly source: string;
  readonly userId: () => number | null;
  open: boolean;
  /** Lỗi đã tự báo trong request này (`loại mã`), để không ghi lại. */
  readonly seen: Set<string>;
  /** Mã của các lỗi đó, bỏ lý do (`jira_failed`): response báo cùng mã là cùng một lỗi. */
  readonly codes: Set<string>;
}

/** Phần của `Deps` mà việc ghi lỗi cần (221). */
export interface ErrorApiDeps {
  /** Móc bao quanh mọi route. */
  readonly around: ApiAround;
  readonly reporter: ErrorReporter;
  /** Chạy một việc nền như một request: lỗi tự báo bên trong thuộc về người và chỗ này, mỗi lỗi như nhau một lần. */
  readonly within: <T>(at: { readonly source: string; readonly userId: number | null }, run: () => Promise<T>) => Promise<T>;
}

/**
 * Theo dõi lỗi của route (221): `around` đọc response lỗi và lỗi bị ném, `reporter` cho nơi khác tự báo. Báo mà không khai người hay chỗ thì lấy
 * của request đang xử lý, và một request chỉ tính mỗi lỗi như vậy một lần (đọc năm ticket, Jira hỏng cả năm lần, vẫn là một lỗi người dùng gặp).
 */
export function createErrorWatch(deps: { record: Pick<RecordErrors, "record">; sqliteCodeOf: (e: unknown) => number | undefined }): ErrorApiDeps {
  const scopes = new AsyncLocalStorage<RequestScope>();

  const report = (e: ErrorReport): void => {
    const scope = e.source === undefined || e.userId === undefined ? scopes.getStore() : undefined;
    const error = { userId: e.userId !== undefined ? e.userId : (scope?.userId() ?? null), tool: e.tool, kind: e.kind, code: errorCodeOf(e.code, e.detail), source: e.source ?? scope?.source ?? "background" };
    if (scope?.open) {
      scope.codes.add(e.code);
      const key = `${error.kind} ${error.code}`;
      if (scope.seen.has(key)) return;
      scope.seen.add(key);
    }
    deps.record.record(error);
  };

  const around: ApiAround = async (c, route, run) => {
    if (UNWATCHED_ROUTES.has(route.path)) return run();
    const scope: RequestScope = { source: `${route.method} ${route.path}`, userId: () => currentUserOf(c)?.userId ?? null, open: true, seen: new Set(), codes: new Set() };
    const own = (e: Pick<ErrorReport, "kind" | "code" | "detail">): void => deps.record.record({ userId: scope.userId(), tool: route.tool, kind: e.kind, code: errorCodeOf(e.code, e.detail), source: scope.source });
    try {
      const res = await scopes.run(scope, run);
      if (res.status >= 400) {
        const info = apiErrorOf(route.method, res.status, await bodyOf(res));
        if (info !== null && (info.kind === "system" || (!alreadyReported(info, scope) && !(info.kind === "input" && scope.userId() === null) && !clientGone(c)))) own(info);
      }
      return res;
    } catch (e) {
      const sqlite = deps.sqliteCodeOf(e);
      own({ kind: "system", code: "unhandled", detail: sqlite === undefined ? undefined : `sqlite_${sqlite}` });
      throw e;
    } finally {
      scope.open = false;
    }
  };

  const within: ErrorApiDeps["within"] = async (at, run) => {
    const scope: RequestScope = { source: at.source, userId: () => at.userId, open: true, seen: new Set(), codes: new Set() };
    try {
      return await scopes.run(scope, run);
    } finally {
      scope.open = false;
    }
  };

  return { around, reporter: { report }, within };
}

/** Response `external` là lỗi đã báo khi đúng hệ ngoài đó đã được báo. Response từ chối người dùng thì mọi lỗi đã báo đều là nguyên nhân của nó. */
const alreadyReported = (info: ApiErrorInfo, scope: RequestScope): boolean => (info.kind === "input" ? scope.codes.size > 0 : scope.codes.has(info.code));

/**
 * Người dùng đã bỏ request? Trên server thật thì hỏi socket: đọc `c.req.raw.signal` khi thân chưa ai đọc làm node-server dựng Request thật và
 * kẹt việc xả thân, khiến request kế tiếp trên cùng kết nối bị đứt. `app.request` (test) không có socket.
 */
function clientGone(c: Context): boolean {
  const outgoing = (c.env as { readonly outgoing?: { readonly destroyed: boolean } } | undefined)?.outgoing;
  return outgoing === undefined ? c.req.raw.signal.aborted : outgoing.destroyed;
}

/** Thân JSON của response lỗi, đọc từ bản sao để response gửi đi còn nguyên. Không phải JSON hay đọc hỏng → `undefined`. */
async function bodyOf(res: Response): Promise<unknown> {
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) return undefined;
  try {
    return (await res.clone().json()) as unknown;
  } catch {
    return undefined;
  }
}

/** `strict` và không trường nào nhận chữ tự do: web không gửi được thông điệp lỗi, địa chỉ trang hay nội dung. */
const clientErrorSchema = z
  .object({ tool: z.string().refine((t) => KNOWN_TOOLS.includes(t)), code: z.enum(CLIENT_ERROR_CODES), at: z.string().regex(CLIENT_ERROR_AT).optional() })
  .strict();

/** `POST /api/client-errors { tool, code, at? }` (221): web báo một trang vừa hỏng ở máy người dùng. Người và giờ lấy từ phiên và đồng hồ server. */
export function registerErrorApi(api: ApiRouter, deps: ErrorApiDeps): void {
  api.route("POST", CLIENT_ERROR_PATH, { tool: "app", access: "self", maxBodyBytes: CLIENT_ERROR_MAX_BODY_BYTES }, async (c: Context) => {
    c.header("Cache-Control", "no-store");
    const user = currentUserOf(c);
    if (!user) return c.json({ error: "unauthenticated" }, 401);
    const parsed = clientErrorSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { tool, code, at } = parsed.data;
    deps.reporter.report({ kind: "web", tool, code, source: at ?? "web", userId: user.userId });
    return c.json({ ok: true });
  });
}
