import type { Context } from "hono";
import type { GetErrorOverview, GetPersonErrors } from "../../contexts/monitoring/application/error-overview.ts";
import type { ApiRouter } from "../api-route.ts";

/** Phần của `Deps` mà trang Lỗi dùng (225). */
export interface ErrorOverviewApiDeps {
  readonly overview: Pick<GetErrorOverview, "execute">;
  readonly person: Pick<GetPersonErrors, "execute">;
}

/** Route của trang Lỗi và trang lỗi của một người (225): số liệu theo người nên chỉ admin, không cache, không log. */
export function registerErrorOverviewApi(api: ApiRouter, deps: ErrorOverviewApiDeps): void {
  api.route("GET", "/api/admin/errors", { tool: "admin", access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json(deps.overview.execute());
  });

  api.route("GET", "/api/admin/errors/people/:userId", { tool: "admin", access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    const raw = c.req.param("userId") ?? "";
    const view = /^[1-9]\d{0,14}$/.test(raw) ? deps.person.execute(Number(raw)) : null;
    return view === null ? c.json({ error: "member_not_found" }, 404) : c.json(view);
  });
}
