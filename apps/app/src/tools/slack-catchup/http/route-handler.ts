import type { Context } from "hono";
import { catchupLine } from "../contexts/catchup/application/catchup-line.ts";

export interface RouteHandlerDeps {
  readonly log: (line: string) => void;
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
}

/** Bọc handler của route theo người dùng (174, 175): mọi response `no-store`; lỗi bất ngờ → 500 `internal`, chỉ log tên thao tác + mã SQLite. */
export const catchupRouteHandler =
  (deps: RouteHandlerDeps) =>
  (op: string, run: (c: Context) => Response | Promise<Response>) =>
  async (c: Context): Promise<Response> => {
    c.header("Cache-Control", "no-store");
    try {
      return await run(c);
    } catch (e) {
      deps.log(catchupLine.fail(op, deps.classifyStorageError(e)?.sqliteCode));
      return c.json({ error: "internal" }, 500);
    }
  };
