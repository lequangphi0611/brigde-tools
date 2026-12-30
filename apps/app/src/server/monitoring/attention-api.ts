import type { Context } from "hono";
import type { AttentionBoard } from "../../contexts/monitoring/application/attention.ts";
import type { ApiRouter } from "../api-route.ts";

/** Phần của `Deps` mà trang Cần xử lý dùng (227). */
export interface AttentionApiDeps {
  readonly board: Pick<AttentionBoard, "open" | "counts">;
}

/** Route của trang Cần xử lý và số ở menu (227): có tên người nên chỉ admin, không cache, không log. */
export function registerAttentionApi(api: ApiRouter, { board }: AttentionApiDeps): void {
  api.route("GET", "/api/admin/attention", { tool: "admin", access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json(board.open());
  });

  api.route("GET", "/api/admin/attention/count", { tool: "admin", access: "read" }, (c: Context) => {
    c.header("Cache-Control", "no-store");
    return c.json(board.counts());
  });
}
