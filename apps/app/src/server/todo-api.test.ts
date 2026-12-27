import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { SetUserAccess } from "../contexts/identity-access/application/set-user-access.ts";
import { SqliteUserAccessRepository } from "../contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "../contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { SqliteUnitOfWork } from "../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { createApp } from "./app.ts";
import { GRANTABLE_TOOLS } from "./tool-catalog.ts";

const LOOPBACK = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const JSON_HEADERS = { "content-type": "application/json" };
const KEY = "0123456789abcdef0123456789abcdef";

let deps: Deps;
let app: ReturnType<typeof createApp>;

async function member(username: string, todo: boolean): Promise<string> {
  const h = deps.harness!.identity.routes;
  const created = await h.request("/accounts", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ username, password: "mat-khau-thanh-vien-1", role: "member" }) });
  const { id } = (await created.json()) as { id: number };
  const access = new SetUserAccess({
    accounts: new SqliteUserAccountRepository(deps.storage),
    access: new SqliteUserAccessRepository(deps.storage),
    unitOfWork: new SqliteUnitOfWork(deps.storage),
    clock: deps.harness!.clock,
    catalog: GRANTABLE_TOOLS,
  });
  access.set(id, todo ? [{ tool: "todo" }] : []);
  const session = (await (await h.request("/sessions", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ username }) })).json()) as { token: string };
  return `${deps.identity.cookieName}=${session.token}`;
}

const call = (cookie: string, method: string, path: string, body?: unknown) =>
  app.request(path, { method, headers: { cookie, ...(body === undefined ? {} : JSON_HEADERS) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, LOOPBACK);

beforeEach(() => {
  deps = buildDeps("fake");
  app = createApp(deps);
});

describe("145 AC-15, AC-16 Todo trong app đã lắp", () => {
  it("member chưa được cấp: mọi route todo → 403", async () => {
    const an = await member("an", false);
    for (const [method, path, body] of [
      ["GET", "/api/todo/board", undefined],
      ["GET", "/api/todo/today/open-count", undefined],
      ["POST", "/api/todo/stickies", { name: "x", color: 1, clientKey: KEY }],
      ["POST", "/api/todo/stickies/1/tasks", { title: "x", clientKey: KEY }],
      ["PUT", "/api/todo/tasks/1/done", { done: true }],
      ["PATCH", "/api/todo/tasks/1", { title: "x" }],
      ["PATCH", "/api/todo/stickies/1", { name: "x", color: 1 }],
      ["PUT", "/api/todo/tasks/1/deleted", { deleted: true }],
      ["PUT", "/api/todo/stickies/1/deleted", { deleted: true }],
      ["PUT", "/api/todo/tasks/1/place", { stickyId: 1, beforeId: null }],
      ["PUT", "/api/todo/stickies/1/place", { beforeId: null }],
      ["PUT", "/api/todo/signals/important", { item: { kind: "task", id: 1 }, important: true }],
      ["PUT", "/api/todo/signals/due", { item: { kind: "task", id: 1 }, due: null }],
      ["PUT", "/api/todo/signals/doing", { item: { kind: "task", id: 1 }, doing: true }],
      ["PUT", "/api/todo/today/item", { day: "2026-12-01", item: { kind: "task", id: 1 }, chosen: true }],
      ["PUT", "/api/todo/today/place", { day: "2026-12-01", item: { kind: "task", id: 1 }, before: null }],
      ["PUT", "/api/todo/tasks/1/child", {}],
    ] as const) {
      const res = await call(an, method, path, body);
      expect([path, res.status, await res.json()]).toEqual([path, 403, { error: "forbidden" }]);
    }
  });

  it("hai member được cấp: mỗi người một bảng, không ghi được vào bảng của nhau", async () => {
    const mai = await member("mai", true);
    const an = await member("an", true);
    expect((await call(mai, "POST", "/api/todo/stickies", { name: "S", color: 1, clientKey: KEY })).status).toBe(200);
    expect(await (await call(an, "GET", "/api/todo/board")).json()).toEqual({ layout: "grid", stickies: [], today: { day: "2026-12-01", items: [], previous: null }, plan: { day: "2026-12-02", items: [] }, signals: [] });
    expect((await call(an, "POST", "/api/todo/stickies/1/tasks", { title: "chen", clientKey: KEY })).status).toBe(404);
    expect(await (await call(mai, "GET", "/api/todo/board")).json()).toEqual({ layout: "grid", stickies: [{ id: 1, name: "S", color: 1, position: 1, parent: null, spot: null, doneCount: 0, tasks: [] }], today: { day: "2026-12-01", items: [], previous: null }, plan: { day: "2026-12-02", items: [] }, signals: [] });
  });
});

describe("196 AC-8 số việc còn lại của Hôm nay trong app đã lắp", () => {
  it("chưa đăng nhập → 401; member được cấp đọc số của chính mình", async () => {
    const anonymous = await app.request("/api/todo/today/open-count", {}, LOOPBACK);
    expect([anonymous.status, await anonymous.json()]).toEqual([401, { error: "unauthenticated" }]);
    const mai = await member("mai", true);
    const res = await call(mai, "GET", "/api/todo/today/open-count");
    expect([res.status, await res.json()]).toEqual([200, { openCount: 0 }]);
  });
});
