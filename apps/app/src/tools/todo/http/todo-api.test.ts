import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiRouter, type ApiRouteEntry } from "../../../server/api-route.ts";
import { loadMigrations, runMigrations } from "../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { classifyStorageFailure } from "../../../shared/infrastructure/sqlite/storage-error.ts";
import { ChooseForToday } from "../contexts/task-board/application/choose-for-today.ts";
import { PlaceTodayItem } from "../contexts/task-board/application/place-today-item.ts";
import { AddSticky } from "../contexts/task-board/application/add-sticky.ts";
import { AddTask } from "../contexts/task-board/application/add-task.ts";
import { CountOpenToday } from "../contexts/task-board/application/count-open-today.ts";
import { EditSticky } from "../contexts/task-board/application/edit-sticky.ts";
import { RenameTask } from "../contexts/task-board/application/rename-task.ts";
import { SetStickyDeleted } from "../contexts/task-board/application/set-sticky-deleted.ts";
import { SetTaskDeleted } from "../contexts/task-board/application/set-task-deleted.ts";
import { GetBoard } from "../contexts/task-board/application/get-board.ts";
import { MoveSticky } from "../contexts/task-board/application/move-sticky.ts";
import { SetBoardLayout } from "../contexts/task-board/application/set-board-layout.ts";
import { OpenChildSticky } from "../contexts/task-board/application/open-child-sticky.ts";
import { PlaceSticky } from "../contexts/task-board/application/place-sticky.ts";
import { PlaceTask } from "../contexts/task-board/application/place-task.ts";
import { SetDue } from "../contexts/task-board/application/set-due.ts";
import { SetDoing } from "../contexts/task-board/application/set-doing.ts";
import { SetImportant } from "../contexts/task-board/application/set-important.ts";
import { SetTaskDone } from "../contexts/task-board/application/set-task-done.ts";
import type { TaskBoardRepository } from "../contexts/task-board/application/task-board-repository.port.ts";
import { SqliteTaskBoardRepository } from "../contexts/task-board/infrastructure/sqlite-task-board-repository.ts";
import { SqliteSignalRepository } from "../contexts/task-board/infrastructure/sqlite-signal-repository.ts";
import { SqliteTodayRepository } from "../contexts/task-board/infrastructure/sqlite-today-repository.ts";
import { MAX_TODO_BODY_BYTES, MAX_TODO_LAYOUT_BODY_BYTES, registerTodoApi } from "./todo-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const KEY = (n: number) => n.toString(16).padStart(32, "0");
const AT = "2026-12-22T01:00:00.000Z";
const SECRET = "Tên bí mật của công ty";

let db: Database;
let app: Hono;
let table: readonly ApiRouteEntry[];
let lines: string[];

function build(repository: TaskBoardRepository): void {
  const deps = { repository, todayRepository: new SqliteTodayRepository(db), signalRepository: new SqliteSignalRepository(db), unitOfWork: new SqliteUnitOfWork(db), clock: { now: () => new Date(AT) } };
  app = new Hono();
  const api = createApiRouter(app);
  registerTodoApi(
    api,
    {
      getBoard: new GetBoard(deps),
      countOpenToday: new CountOpenToday(deps),
      addSticky: new AddSticky(deps),
      addTask: new AddTask(deps),
      setTaskDone: new SetTaskDone(deps),
      renameTask: new RenameTask(deps),
      editSticky: new EditSticky(deps),
      setTaskDeleted: new SetTaskDeleted(deps),
      setStickyDeleted: new SetStickyDeleted(deps),
      placeTask: new PlaceTask(deps),
      placeSticky: new PlaceSticky(deps),
      chooseForToday: new ChooseForToday(deps),
      placeTodayItem: new PlaceTodayItem(deps),
      openChildSticky: new OpenChildSticky(deps),
      moveSticky: new MoveSticky(deps),
      setBoardLayout: new SetBoardLayout(deps),
      setImportant: new SetImportant(deps),
      setDue: new SetDue(deps),
      setDoing: new SetDoing(deps),
      log: (line) => void lines.push(line),
      classifyStorageError: classifyStorageFailure,
    },
    (c) => Number(c.req.header("x-user") ?? 1),
  );
  table = api.table;
}

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  lines = [];
  build(new SqliteTaskBoardRepository(db));
});
afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

const send = (method: string, path: string, body: unknown, user = 1, headers: Record<string, string> = JSON_HEADERS) =>
  app.request(`/api/todo${path}`, { method, headers: { ...headers, "x-user": String(user) }, body: typeof body === "string" ? body : JSON.stringify(body) });
const board = async (user = 1) => (await app.request("/api/todo/board", { headers: { "x-user": String(user) } })).json();
const seedSticky = async (user = 1) => ((await (await send("POST", "/stickies", { name: "S", color: 1, clientKey: KEY(user * 100) }, user)).json()) as { id: number }).id;
const reply = async (res: Response) => [res.status, await res.json()];

describe("145 AC-19 route /api/todo", () => {
  it("GET là read, mọi route ghi là self, tool todo", () => {
    expect(table.map((r) => [r.method, r.path, r.tool, r.access, r.maxBodyBytes])).toEqual([
      ["GET", "/api/todo/board", "todo", "read", undefined],
      ["GET", "/api/todo/today/open-count", "todo", "read", undefined],
      ["POST", "/api/todo/stickies", "todo", "self", MAX_TODO_BODY_BYTES],
      ["POST", "/api/todo/stickies/:id/tasks", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/tasks/:id/done", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PATCH", "/api/todo/tasks/:id", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PATCH", "/api/todo/stickies/:id", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/tasks/:id/deleted", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/stickies/:id/deleted", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/tasks/:id/place", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/stickies/:id/place", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/today/item", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/today/place", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/tasks/:id/child", "todo", "self", undefined],
      ["PUT", "/api/todo/stickies/:id/spot", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/layout", "todo", "self", MAX_TODO_LAYOUT_BODY_BYTES],
      ["PUT", "/api/todo/signals/important", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/signals/due", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/signals/doing", "todo", "self", MAX_TODO_BODY_BYTES],
    ]);
    expect(MAX_TODO_BODY_BYTES).toBe(4096);
  });

  it("tạo sticky, ghi việc, tick; thân trả đúng dạng và no-store", async () => {
    const created = await send("POST", "/stickies", { name: " Việc chung ", color: 3, clientKey: KEY(1) });
    expect(created.headers.get("cache-control")).toBe("no-store");
    expect(await reply(created)).toEqual([200, { id: 1, name: "Việc chung", color: 3, position: 1, parent: null, spot: null, doneCount: 0, tasks: [] }]);
    const task = await send("POST", "/stickies/1/tasks", { title: "Họp", clientKey: KEY(2) });
    expect(task.headers.get("cache-control")).toBe("no-store");
    expect(await reply(task)).toEqual([200, { id: 1, stickyId: 1, title: "Họp", clientKey: KEY(2), createdAt: AT, doneAt: null, position: 1 }]);
    expect(await reply(await send("PUT", "/tasks/1/done", { done: true }))).toEqual([200, { id: 1, stickyId: 1, title: "Họp", clientKey: KEY(2), createdAt: AT, doneAt: AT, position: 1 }]);
    const read = await app.request("/api/todo/board", { headers: { "x-user": "1" } });
    expect(read.headers.get("cache-control")).toBe("no-store");
    expect(await reply(read)).toEqual([200, { layout: "grid", stickies: [{ id: 1, name: "Việc chung", color: 3, position: 1, parent: null, spot: null, doneCount: 1, tasks: [{ id: 1, stickyId: 1, title: "Họp", clientKey: KEY(2), createdAt: AT, doneAt: AT, position: 1 }] }], today: { day: "2026-12-22", items: [], previous: null }, plan: { day: "2026-12-23", items: [] }, signals: [] }]);
  });

  it("mã lỗi của luật", async () => {
    const id = await seedSticky();
    expect(await reply(await send("POST", "/stickies", { name: "  ", color: 1, clientKey: KEY(1) }))).toEqual([400, { error: "invalid_name" }]);
    expect(await reply(await send("POST", "/stickies", { name: "a\nb", color: 1, clientKey: KEY(1) }))).toEqual([400, { error: "invalid_name" }]);
    expect(await reply(await send("POST", "/stickies", { name: "x", color: 9, clientKey: KEY(1) }))).toEqual([400, { error: "invalid_color" }]);
    expect(await reply(await send("POST", "/stickies", { name: "s", color: 1, clientKey: KEY(1) }))).toEqual([409, { error: "sticky_name_taken" }]);
    for (let i = 2; i <= 20; i++) await send("POST", "/stickies", { name: `S${i}`, color: 1, clientKey: KEY(1000 + i) });
    expect(await reply(await send("POST", "/stickies", { name: "S21", color: 1, clientKey: KEY(1) }))).toEqual([409, { error: "sticky_limit" }]);
    expect(await reply(await send("POST", `/stickies/${id}/tasks`, { title: "a".repeat(201), clientKey: KEY(1) }))).toEqual([400, { error: "invalid_title" }]);
    expect(await reply(await send("POST", `/stickies/${id}/tasks`, { title: "a\u0007", clientKey: KEY(1) }))).toEqual([400, { error: "invalid_title" }]);
    for (let i = 1; i <= 200; i++) await send("POST", `/stickies/${id}/tasks`, { title: "v", clientKey: KEY(2000 + i) });
    expect(await reply(await send("POST", `/stickies/${id}/tasks`, { title: "v", clientKey: KEY(1) }))).toEqual([409, { error: "task_limit" }]);
  });

  it("thiếu JSON → 415; thân hỏng, lạ, thừa trường, sai kiểu, quá 4 KiB → 400 invalid_input, không ghi", async () => {
    const id = await seedSticky();
    const routes: Array<[string, string, Record<string, unknown>]> = [
      ["POST", "/stickies", { name: "x", color: 1, clientKey: KEY(5) }],
      ["POST", `/stickies/${id}/tasks`, { title: "x", clientKey: KEY(6) }],
      ["PUT", "/tasks/1/done", { done: true }],
      ["PATCH", "/tasks/1", { title: "x" }],
      ["PATCH", `/stickies/${id}`, { name: "x", color: 1 }],
      ["PUT", "/tasks/1/deleted", { deleted: true }],
      ["PUT", `/stickies/${id}/deleted`, { deleted: true }],
    ];
    for (const [method, path, body] of routes) {
      expect((await send(method, path, body, 1, { "content-type": "text/plain" })).status).toBe(415);
      for (const bad of ["{", "[]", "null", {}, { ...body, userId: 2 }, { ...body, pad: "a".repeat(5000) }, `${JSON.stringify(body)}${" ".repeat(5000)}`]) {
        expect([path, ...(await reply(await send(method, path, bad)))]).toEqual([path, 400, { error: "invalid_input" }]);
      }
    }
    expect(await reply(await send("POST", "/stickies", { name: "x", color: "1", clientKey: KEY(5) }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await send("POST", "/stickies", { name: "x", color: 1, clientKey: "abc" }))).toEqual([400, { error: "invalid_input" }]);
    expect(await board()).toEqual({ layout: "grid", stickies: [{ id, name: "S", color: 1, position: 1, parent: null, spot: null, doneCount: 0, tasks: [] }], today: { day: "2026-12-22", items: [], previous: null }, plan: { day: "2026-12-23", items: [] }, signals: [] });
  });

  it("tên dài nhất hợp lệ, viết bằng escape JSON, vẫn lọt trần thân", async () => {
    const id = await seedSticky();
    const escaped = "\\ud83d\\ude00".repeat(200);
    const res = await send("POST", `/stickies/${id}/tasks`, `{"title":"${escaped}","clientKey":"${KEY(7)}"}`);
    expect(res.status).toBe(200);
  });

  it("AC-15: của người khác, không tồn tại và id sai dạng trả cùng một thân 404", async () => {
    const id = await seedSticky(1);
    await send("POST", `/stickies/${id}/tasks`, { title: "T", clientKey: KEY(2) });
    for (const other of [String(id), "999999", "0", "abc", "1e3"]) {
      expect(await reply(await send("POST", `/stickies/${other}/tasks`, { title: "chen", clientKey: KEY(3) }, 2))).toEqual([404, { error: "sticky_not_found" }]);
      expect(await reply(await send("PUT", `/tasks/${other}/done`, { done: true }, 2))).toEqual([404, { error: "task_not_found" }]);
    }
    expect(await board(2)).toEqual({ layout: "grid", stickies: [], today: { day: "2026-12-22", items: [], previous: null }, plan: { day: "2026-12-23", items: [] }, signals: [] });
    expect(await board(1)).toMatchObject({ stickies: [{ tasks: [{ title: "T", doneAt: null }] }] });
  });

  it("lỗi DB → 500 internal; log chỉ có mã, không tên sticky hay việc, kể cả console", async () => {
    const real = new SqliteTaskBoardRepository(db);
    const boom = (): never => {
      throw Object.assign(new Error(`constraint failed: ${SECRET}`), { errcode: 2067 });
    };
    const spies = (["log", "error", "warn", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    build(Object.assign(Object.create(real) as TaskBoardRepository, { createSticky: boom, createTask: boom, setTaskDoneAt: boom, renameTask: boom, updateSticky: boom, setTaskDeletedAt: boom, setStickyDeletedAt: boom, findStickyIncludingDeleted: () => ({ id: 1, name: SECRET, color: 1, parent: null, createdAt: AT, position: 1, deletedAt: null }), findTaskIncludingDeleted: () => ({ id: 1, stickyId: 1, title: SECRET, clientKey: KEY(1), createdAt: AT, doneAt: null, position: 1, deletedAt: null }), listTasksOfSticky: () => [], listStickies: () => [], findSticky: () => ({ id: 1, name: SECRET, color: 1, parent: null, createdAt: AT, position: 1, deletedAt: null }), findTask: () => ({ id: 1, stickyId: 1, title: SECRET, clientKey: KEY(1), createdAt: AT, doneAt: null, position: 1, deletedAt: null }) }));
    const failures = [
      await send("POST", "/stickies", { name: SECRET, color: 1, clientKey: KEY(1) }),
      await send("POST", "/stickies/1/tasks", { title: SECRET, clientKey: KEY(2) }),
      await send("PUT", "/tasks/1/done", { done: true }),
      await send("PATCH", "/tasks/1", { title: SECRET }),
      await send("PATCH", "/stickies/1", { name: SECRET, color: 1 }),
      await send("PUT", "/tasks/1/deleted", { deleted: true }),
      await send("PUT", "/stickies/1/deleted", { deleted: true }),
    ];
    build(Object.assign(Object.create(real) as TaskBoardRepository, { readBoard: boom }));
    failures.push(await app.request("/api/todo/board"));
    for (const res of failures) expect(await reply(res)).toEqual([500, { error: "internal" }]);
    expect(lines).toEqual(["[todo] FAIL op=add-sticky sqliteCode=2067", "[todo] FAIL op=add-task sqliteCode=2067", "[todo] FAIL op=set-done sqliteCode=2067", "[todo] FAIL op=rename-task sqliteCode=2067", "[todo] FAIL op=edit-sticky sqliteCode=2067", "[todo] FAIL op=task-deleted sqliteCode=2067", "[todo] FAIL op=sticky-deleted sqliteCode=2067", "[todo] FAIL op=board sqliteCode=2067"]);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe("146 route sửa, xoá, khôi phục", () => {
  const addTask = async (stickyId: number, n: number, title = `v${n}`) => ((await (await send("POST", `/stickies/${stickyId}/tasks`, { title, clientKey: KEY(n) })).json()) as { id: number }).id;

  it("AC-1, AC-3: đổi tên việc và đổi tên, màu sticky trả DTO mới", async () => {
    const s = await seedSticky();
    const t = await addTask(s, 2, "Nôp phiếu");
    const renamed = await send("PATCH", `/tasks/${t}`, { title: " Nộp phiếu " });
    expect(renamed.headers.get("cache-control")).toBe("no-store");
    const task = { id: t, stickyId: s, title: "Nộp phiếu", clientKey: KEY(2), createdAt: AT, doneAt: null, position: 1 };
    expect(await reply(renamed)).toEqual([200, task]);
    expect(await reply(await send("PATCH", `/stickies/${s}`, { name: "Mới", color: 3 }))).toEqual([200, { id: s, name: "Mới", color: 3, position: 1, parent: null, spot: null, doneCount: 0, tasks: [task] }]);
  });

  it("AC-2, AC-4: server kiểm lại luật tên, màu, trùng tên", async () => {
    const s = await seedSticky();
    const t = await addTask(s, 2);
    await send("POST", "/stickies", { name: "Dự án", color: 1, clientKey: KEY(3) });
    expect(await reply(await send("PATCH", `/tasks/${t}`, { title: "  " }))).toEqual([400, { error: "invalid_title" }]);
    expect(await reply(await send("PATCH", `/tasks/${t}`, { title: "a".repeat(201) }))).toEqual([400, { error: "invalid_title" }]);
    expect(await reply(await send("PATCH", `/stickies/${s}`, { name: "a".repeat(41), color: 1 }))).toEqual([400, { error: "invalid_name" }]);
    expect(await reply(await send("PATCH", `/stickies/${s}`, { name: "x", color: 0 }))).toEqual([400, { error: "invalid_color" }]);
    expect(await reply(await send("PATCH", `/stickies/${s}`, { name: " dự ÁN ", color: 1 }))).toEqual([409, { error: "sticky_name_taken" }]);
  });

  it("AC-10, AC-15: xoá, lặp lại, khôi phục; thứ đã xoá là 404; gửi lại clientKey là 409", async () => {
    const s = await seedSticky();
    const t = await addTask(s, 2);
    const ok = [200, { ok: true }];
    expect(await reply(await send("PUT", `/tasks/${t}/deleted`, { deleted: true }))).toEqual(ok);
    expect(await reply(await send("PUT", `/tasks/${t}/deleted`, { deleted: true }))).toEqual(ok);
    expect(await board()).toMatchObject({ stickies: [{ doneCount: 0, tasks: [] }] });
    expect(await reply(await send("PUT", `/tasks/${t}/done`, { done: true }))).toEqual([404, { error: "task_not_found" }]);
    expect(await reply(await send("PATCH", `/tasks/${t}`, { title: "x" }))).toEqual([404, { error: "task_not_found" }]);
    expect(await reply(await send("POST", `/stickies/${s}/tasks`, { title: "v2", clientKey: KEY(2) }))).toEqual([409, { error: "task_deleted" }]);

    expect(await reply(await send("PUT", `/stickies/${s}/deleted`, { deleted: true }))).toEqual(ok);
    expect(await reply(await send("PUT", `/stickies/${s}/deleted`, { deleted: true }))).toEqual(ok);
    expect(await board()).toEqual({ layout: "grid", stickies: [], today: { day: "2026-12-22", items: [], previous: null }, plan: { day: "2026-12-23", items: [] }, signals: [] });
    expect(await reply(await send("PATCH", `/stickies/${s}`, { name: "x", color: 1 }))).toEqual([404, { error: "sticky_not_found" }]);
    expect(await reply(await send("POST", `/stickies/${s}/tasks`, { title: "v", clientKey: KEY(9) }))).toEqual([404, { error: "sticky_not_found" }]);
    expect(await reply(await send("PUT", `/tasks/${t}/deleted`, { deleted: false }))).toEqual([409, { error: "sticky_deleted" }]);
    expect(await reply(await send("POST", "/stickies", { name: "S", color: 1, clientKey: KEY(100) }))).toEqual([409, { error: "sticky_deleted" }]);

    expect(await reply(await send("PUT", `/stickies/${s}/deleted`, { deleted: false }))).toEqual(ok);
    expect(await reply(await send("PUT", `/stickies/${s}/deleted`, { deleted: false }))).toEqual(ok);
    expect(await reply(await send("PUT", `/tasks/${t}/deleted`, { deleted: false }))).toEqual(ok);
    expect(await board()).toMatchObject({ stickies: [{ id: s, tasks: [{ id: t }] }] });
  });

  it("AC-7: khôi phục sticky khi tên đã có người giữ hoặc đã đủ 20", async () => {
    const s = await seedSticky();
    await send("PUT", `/stickies/${s}/deleted`, { deleted: true });
    const again = ((await (await send("POST", "/stickies", { name: "S", color: 1, clientKey: KEY(3) })).json()) as { id: number }).id;
    expect(await reply(await send("PUT", `/stickies/${s}/deleted`, { deleted: false }))).toEqual([409, { error: "sticky_name_taken" }]);
    await send("PUT", `/stickies/${again}/deleted`, { deleted: true });
    for (let i = 1; i <= 20; i++) await send("POST", "/stickies", { name: `S${i}`, color: 1, clientKey: KEY(1000 + i) });
    expect(await reply(await send("PUT", `/stickies/${s}/deleted`, { deleted: false }))).toEqual([409, { error: "sticky_limit" }]);
  });

  it("AC-15: của người khác, không tồn tại, id sai dạng trả cùng một thân 404, dữ liệu không đổi", async () => {
    const s = await seedSticky(1);
    const t = await addTask(s, 2, "T");
    const before = await board(1);
    for (const [sticky, task, user] of [[String(s), String(t), 2], ["999999", "999999", 1], ["abc", "1e3", 1]] as const) {
      const missingTask = [404, { error: "task_not_found" }];
      const missingSticky = [404, { error: "sticky_not_found" }];
      expect(await reply(await send("PATCH", `/tasks/${task}`, { title: "chen" }, user))).toEqual(missingTask);
      expect(await reply(await send("PATCH", `/stickies/${sticky}`, { name: "chen", color: 2 }, user))).toEqual(missingSticky);
      for (const deleted of [true, false]) {
        expect(await reply(await send("PUT", `/tasks/${task}/deleted`, { deleted }, user))).toEqual(missingTask);
        expect(await reply(await send("PUT", `/stickies/${sticky}/deleted`, { deleted }, user))).toEqual(missingSticky);
      }
    }
    expect(await board(1)).toEqual(before);
  });
});

describe("146 AC-24 route đặt chỗ", () => {
  const ok = [200, { ok: true }];
  const post = async (path: string, body: unknown, user = 1) => ((await (await send("POST", path, body, user)).json()) as { id: number }).id;
  let key = 500;
  const sticky = (name: string, user = 1) => post("/stickies", { name, color: 1, clientKey: KEY(++key) }, user);
  const task = (stickyId: number, title: string, user = 1) => post(`/stickies/${stickyId}/tasks`, { title, clientKey: KEY(++key) }, user);
  const titles = async () => ((await board()) as { stickies: Array<{ name: string; tasks: Array<{ title: string }> }> }).stickies.map((s) => [s.name, ...s.tasks.map((t) => t.title)]);

  it("đặt việc và sticky; mã lỗi theo luật; thân lạ → 400", async () => {
    const [s, t] = [await sticky("S"), await sticky("T")];
    const [a, b] = [await task(s, "A"), await task(s, "B")];
    expect(await reply(await send("PUT", `/tasks/${b}/place`, { stickyId: s, beforeId: a }))).toEqual(ok);
    expect(await reply(await send("PUT", `/tasks/${a}/place`, { stickyId: t, beforeId: null }))).toEqual(ok);
    expect(await reply(await send("PUT", `/stickies/${t}/place`, { beforeId: s }))).toEqual(ok);
    expect(await titles()).toEqual([["T", "A"], ["S", "B"]]);

    expect(await reply(await send("PUT", `/tasks/${a}/place`, { stickyId: s, beforeId: 999 }))).toEqual([409, { error: "place_changed" }]);
    expect(await reply(await send("PUT", `/stickies/${s}/place`, { beforeId: 999 }))).toEqual([409, { error: "place_changed" }]);
    expect(await reply(await send("PUT", `/tasks/${a}/place`, { stickyId: t, beforeId: a }))).toEqual([400, { error: "invalid_input" }]);
    expect(await reply(await send("PUT", `/stickies/${s}/place`, { beforeId: s }))).toEqual([400, { error: "invalid_input" }]);
    for (const body of [{}, { stickyId: s }, { stickyId: "1", beforeId: null }, { stickyId: s, beforeId: 1.5 }, { stickyId: 0, beforeId: null }, { stickyId: s, beforeId: null, userId: 2 }]) {
      expect(await reply(await send("PUT", `/tasks/${a}/place`, body))).toEqual([400, { error: "invalid_input" }]);
    }
    for (const body of [{}, { beforeId: "1" }, { beforeId: null, userId: 2 }]) {
      expect(await reply(await send("PUT", `/stickies/${s}/place`, body))).toEqual([400, { error: "invalid_input" }]);
    }

    const before = await board();
    expect(await reply(await send("PUT", `/tasks/${a}/place`, { stickyId: s, beforeId: null }, 2))).toEqual([404, { error: "task_not_found" }]);
    expect(await reply(await send("PUT", `/stickies/${s}/place`, { beforeId: null }, 2))).toEqual([404, { error: "sticky_not_found" }]);
    const other = await sticky("Của người kia", 2);
    expect(await reply(await send("PUT", `/tasks/${a}/place`, { stickyId: other, beforeId: null }))).toEqual([404, { error: "sticky_not_found" }]);
    expect(await board()).toEqual(before);
    expect(lines).toEqual([]);
  });

  it("đích đủ 200 việc chưa xong → 409 task_limit", async () => {
    const [s, t] = [await sticky("S"), await sticky("T")];
    const a = await task(s, "A");
    for (let i = 0; i < 200; i++) await task(t, `đầy ${i}`);
    expect(await reply(await send("PUT", `/tasks/${a}/place`, { stickyId: t, beforeId: null }))).toEqual([409, { error: "task_limit" }]);
  });
});

describe("147 route Hôm nay", () => {
  const DAY = "2026-12-22";
  const ref = (id: number) => ({ kind: "task", id });
  const item = (id: number, chosen = true, day = DAY, user = 1) => send("PUT", "/today/item", { day, item: ref(id), chosen }, user);
  const place = (id: number, before: number | null, day = DAY, user = 1) => send("PUT", "/today/place", { day, item: ref(id), before: before === null ? null : ref(before) }, user);
  const today = async (user = 1) => ((await board(user)) as { today: unknown }).today;
  const seedTasks = async (titles: string[]) => {
    const sticky = await seedSticky();
    for (const [i, title] of titles.entries()) await send("POST", `/stickies/${sticky}/tasks`, { title, clientKey: KEY(i + 1) });
  };

  it("đưa vào, đổi chỗ, bỏ ra; GET trả tham chiếu theo thứ tự; no-store", async () => {
    await seedTasks(["A", "B"]);
    const res = await item(1);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await reply(res)).toEqual([200, { ok: true }]);
    await item(2);
    expect(await reply(await place(2, 1))).toEqual([200, { ok: true }]);
    expect(await today()).toEqual({ day: DAY, items: [ref(2), ref(1)], previous: null });
    expect(await reply(await item(2, false))).toEqual([200, { ok: true }]);
    expect(await today()).toEqual({ day: DAY, items: [ref(1)], previous: null });
  });

  it("thiếu JSON → 415; thân lạ, thừa trường, ngày sai dạng, kind khác task, trước chính nó → 400, không ghi", async () => {
    await seedTasks(["A"]);
    const chooseBody = { day: DAY, item: ref(1), chosen: true };
    const placeBody = { day: DAY, item: ref(1), before: null };
    for (const [path, body] of [["/today/item", chooseBody], ["/today/place", placeBody]] as const) {
      expect((await send("PUT", path, body, 1, { "content-type": "text/plain" })).status).toBe(415);
      for (const bad of [
        "{",
        [],
        { ...body, userId: 2 },
        { ...body, day: "2026-12-32" },
        { ...body, day: "1/12" },
        { ...body, item: { kind: "issue", id: "I_1" } },
        { ...body, item: { kind: "task", id: "1" } },
        { ...body, item: { kind: "task", id: 1.5 } },
        { ...body, item: { ...ref(1), extra: true } },
      ]) {
        expect(await reply(await send("PUT", path, bad))).toEqual([400, { error: "invalid_input" }]);
      }
    }
    expect(await reply(await place(1, 1, "2026-12-21"))).toEqual([400, { error: "invalid_input" }]);
    expect(await today()).toEqual({ day: DAY, items: [], previous: null });
  });

  it("day_changed xét trước luật; 404 và 409 của mục; việc của người khác giống việc không tồn tại", async () => {
    await seedTasks(["A", "B"]);
    for (const res of [await item(999, true, "2026-12-21"), await item(999, false, "2026-12-24"), await place(1, null, "2026-12-21")]) {
      expect(await reply(res)).toEqual([409, { error: "day_changed" }]);
    }
    const foreign = await reply(await item(1, true, DAY, 2));
    expect(foreign).toEqual([404, { error: "task_not_found" }]);
    expect(foreign).toEqual(await reply(await item(999)));
    expect(await reply(await item(1, false, DAY, 2))).toEqual([200, { ok: true }]);
    expect(await reply(await place(1, null))).toEqual([404, { error: "today_item_not_found" }]);
    await item(1);
    expect(await reply(await place(1, 2))).toEqual([409, { error: "place_changed" }]);
  });

  it("194 AC-17: GET có plan; hai route nhận ngày kế hoạch, mọi ngày khác 409; kế hoạch chỉ của người gọi; không log tên việc", async () => {
    const PLAN = "2026-12-23";
    const plan = async (user = 1) => ((await board(user)) as { plan: unknown }).plan;
    await seedTasks([SECRET, "B"]);
    expect(await plan()).toEqual({ day: PLAN, items: [] });
    expect(await reply(await item(1, true, PLAN))).toEqual([200, { ok: true }]);
    await item(2, true, PLAN);
    expect(await reply(await place(2, 1, PLAN))).toEqual([200, { ok: true }]);
    expect(await plan()).toEqual({ day: PLAN, items: [ref(2), ref(1)] });
    expect(await today()).toEqual({ day: DAY, items: [], previous: null });
    for (const res of [await item(1, true, "2026-12-24"), await place(1, null, "2026-12-21")]) expect(await reply(res)).toEqual([409, { error: "day_changed" }]);
    expect(await reply(await item(1, true, PLAN, 2))).toEqual([404, { error: "task_not_found" }]);
    expect(await reply(await place(1, null, PLAN, 2))).toEqual([404, { error: "today_item_not_found" }]);
    expect(await plan(2)).toEqual({ day: PLAN, items: [] });
    expect(await reply(await item(2, false, PLAN))).toEqual([200, { ok: true }]);
    expect(await plan()).toEqual({ day: PLAN, items: [ref(1)] });
    expect(lines.join("\n")).not.toContain(SECRET);
  });

  it("quá 20 mục → 409 today_limit", async () => {
    await seedTasks(Array.from({ length: 21 }, (_, i) => `v${i}`));
    for (let i = 1; i <= 20; i++) expect((await item(i)).status).toBe(200);
    expect(await reply(await item(21))).toEqual([409, { error: "today_limit" }]);
  });

  it("lỗi bất ngờ chỉ log tên thao tác, không log tên việc", async () => {
    await seedTasks([SECRET]);
    db.raw.exec("DROP TABLE todo_today_item");
    expect(await reply(await item(1))).toEqual([500, { error: "internal" }]);
    expect(await reply(await place(1, null))).toEqual([500, { error: "internal" }]);
    expect(lines).toEqual(["[todo] FAIL op=today-item sqliteCode=1", "[todo] FAIL op=today-place sqliteCode=1"]);
  });
});

describe("157 route mở sticky con", () => {
  const addTask = async (stickyId: number, n: number, title = `v${n}`) => ((await (await send("POST", `/stickies/${stickyId}/tasks`, { title, clientKey: KEY(n) })).json()) as { id: number }).id;
  const open = (taskId: number | string, user = 1, init: RequestInit = {}) => app.request(`/api/todo/tasks/${taskId}/child`, { method: "PUT", ...init, headers: { "x-user": String(user), ...(init.headers as Record<string, string> | undefined) } });
  const openId = async (taskId: number) => ((await (await open(taskId)).json()) as { id: number }).id;

  it("AC-16: không thân hay `{}` được; gọi lại trả đúng sticky con đó; GET trả parent, không tên, màu", async () => {
    const s = await seedSticky();
    const t = await addTask(s, 2);
    const first = await open(t);
    const child = { id: 2, name: null, color: null, position: 2, parent: { kind: "task", id: t }, spot: null, doneCount: 0, tasks: [] };
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(await reply(first)).toEqual([200, child]);
    expect(await reply(await send("PUT", `/tasks/${t}/child`, {}))).toEqual([200, child]);
    expect(((await board()) as { stickies: Array<{ parent: unknown }> }).stickies.map((x) => x.parent)).toEqual([null, child.parent]);
  });

  it("AC-16: thân khác → 400; thân không phải JSON → 415; không mở gì", async () => {
    const t = await addTask(await seedSticky(), 2);
    for (const bad of ["{", "[]", "null", { a: 1 }, `{}${" ".repeat(2000)}`]) {
      expect([bad, ...(await reply(await send("PUT", `/tasks/${t}/child`, bad)))]).toEqual([bad, 400, { error: "invalid_input" }]);
    }
    expect((await send("PUT", `/tasks/${t}/child`, {}, 1, { "content-type": "text/plain" })).status).toBe(415);
    expect(((await board()) as { stickies: unknown[] }).stickies).toHaveLength(1);
  });

  it("AC-16: của người khác, không tồn tại, đã xoá, trong nhánh đã xoá → cùng một thân 404; việc đã xong → 409", async () => {
    const s = await seedSticky();
    const [a, b, c] = [await addTask(s, 2), await addTask(s, 3), await addTask(s, 4)];
    const inner = await addTask(await openId(a), 5);
    await send("PUT", `/tasks/${a}/deleted`, { deleted: true });
    await send("PUT", `/tasks/${b}/done`, { done: true });
    expect(await reply(await open(b))).toEqual([409, { error: "task_done" }]);
    for (const [id, user] of [[c, 2], [999999, 1], ["abc", 1], [a, 1], [inner, 1]] as const) {
      expect([id, ...(await reply(await open(id, user)))]).toEqual([id, 404, { error: "task_not_found" }]);
    }
    expect(await board(2)).toEqual({ layout: "grid", stickies: [], today: { day: "2026-12-22", items: [], previous: null }, plan: { day: "2026-12-23", items: [] }, signals: [] });
  });

  it("mã lỗi 409 của luật cây", async () => {
    const s = await seedSticky();
    const t = await addTask(s, 2);
    const child = await openId(t);
    const inner = await addTask(child, 3);
    expect(await reply(await send("PUT", `/tasks/${t}/done`, { done: true }))).toEqual([409, { error: "subtasks_open" }]);
    expect(await reply(await send("PUT", `/tasks/${t}/place`, { stickyId: child, beforeId: null }))).toEqual([409, { error: "own_branch" }]);
    expect(await reply(await send("PATCH", `/stickies/${child}`, { name: "x", color: 1 }))).toEqual([409, { error: "not_topic" }]);
    await send("PUT", `/stickies/${child}/deleted`, { deleted: true });
    const second = await openId(t);
    expect(await reply(await send("PUT", `/stickies/${child}/deleted`, { deleted: false }))).toEqual([409, { error: "child_sticky_exists" }]);
    await send("PUT", `/tasks/${t}/deleted`, { deleted: true });
    expect(await reply(await send("PUT", `/stickies/${child}/deleted`, { deleted: false }))).toEqual([409, { error: "parent_deleted" }]);
    expect(await reply(await send("PUT", `/stickies/${second}/deleted`, { deleted: true }))).toEqual([404, { error: "sticky_not_found" }]);
    expect(await reply(await send("PUT", `/tasks/${inner}/deleted`, { deleted: false }))).toEqual([409, { error: "sticky_deleted" }]);
    expect(lines).toEqual([]);
  });

  it("lỗi DB khi mở → 500; log không có tên việc", async () => {
    const t = await addTask(await seedSticky(), 2, SECRET);
    build(Object.assign(Object.create(new SqliteTaskBoardRepository(db)) as TaskBoardRepository, { createChildSticky: (): never => { throw Object.assign(new Error(SECRET), { errcode: 2067 }); } }));
    expect(await reply(await open(t))).toEqual([500, { error: "internal" }]);
    expect(lines).toEqual(["[todo] FAIL op=open-child sqliteCode=2067"]);
  });
});

describe("159 AC-11 route bảng tự do", () => {
  type Spot = { x: number; y: number };
  type Board = { layout: string; stickies: Array<{ id: number; position: number; spot: Spot | null }> };
  const read = async (user = 1) => (await board(user)) as Board;
  const spots = async (user = 1) => Object.fromEntries((await read(user)).stickies.map((x) => [x.id, x.spot]));
  let seq = 0;
  const sticky = async (user = 1, extra: object = {}) => ((await (await send("POST", "/stickies", { name: `S${++seq}`, color: 1, clientKey: KEY(5000 + seq), ...extra }, user)).json()) as { id: number }).id;
  const task = async (stickyId: number, user = 1) => ((await (await send("POST", `/stickies/${stickyId}/tasks`, { title: "v", clientKey: KEY(9000 + ++seq) }, user)).json()) as { id: number }).id;
  const child = async (taskId: number, body: object = {}) => ((await (await send("PUT", `/tasks/${taskId}/child`, body)).json()) as { id: number }).id;
  const layout = (body: unknown, user = 1) => send("PUT", "/layout", body, user);
  const move = (id: number | string, body: unknown, user = 1) => send("PUT", `/stickies/${id}/spot`, body, user);
  const at = (stickyId: number, x = 0, y = 0) => ({ stickyId, x, y });
  const BAD_NUMBERS = [-1, 1.5, 20001, "1", null];

  it("dời và đổi kiểu bảng: 200 { ok: true }, no-store; GET trả layout và spot", async () => {
    const id = await sticky();
    const free = await layout({ layout: "free", spots: [at(id, 0, 20000)] });
    expect(free.headers.get("cache-control")).toBe("no-store");
    expect(await reply(free)).toEqual([200, { ok: true }]);
    const moved = await move(id, { x: 20000, y: 0 });
    expect(moved.headers.get("cache-control")).toBe("no-store");
    expect(await reply(moved)).toEqual([200, { ok: true }]);
    expect(await read()).toMatchObject({ layout: "free", stickies: [{ id, spot: { x: 20000, y: 0 } }] });
    expect(await reply(await layout({ layout: "grid" }))).toEqual([200, { ok: true }]);
    expect(await read()).toMatchObject({ layout: "grid", stickies: [{ id, spot: { x: 20000, y: 0 } }] });
    expect(await reply(await layout({ layout: "free" }))).toEqual([200, { ok: true }]);
    expect((await read()).layout).toBe("free");
  });

  it("số lẻ, âm, quá trần, sai kiểu, thiếu hay thừa trường, thân hỏng → 400 invalid_input, không ghi", async () => {
    const id = await sticky();
    const t = await task(id);
    const bad = [...BAD_NUMBERS.flatMap((n) => [{ x: n, y: 0 }, { x: 0, y: n }]), { x: 0 }, {}, { x: 0, y: 0, userId: 2 }];
    const requests: Array<[string, string, unknown]> = [
      ...[...bad, "{", [], "null"].map((body): [string, string, unknown] => ["PUT", `/stickies/${id}/spot`, body]),
      ...bad.map((spot): [string, string, unknown] => ["PUT", "/layout", { layout: "free", spots: [{ stickyId: id, ...spot }] }]),
      ...["{", [], "null", {}, { layout: "tree" }, { layout: "grid", spots: [] }, { layout: "free", userId: 2 }, { layout: "free", spots: {} }, { layout: "free", spots: [at(0)] }, { layout: "free", spots: [at(id), at(id, 1, 1)] }].map(
        (body): [string, string, unknown] => ["PUT", "/layout", body],
      ),
      ...[...bad, null, [0, 0]].flatMap((spot): Array<[string, string, unknown]> => [
        ["POST", "/stickies", { name: "Mới", color: 1, clientKey: KEY(1), spot }],
        ["PUT", `/tasks/${t}/child`, { spot }],
      ]),
    ];
    const before = await read();
    for (const [method, path, body] of requests) expect([method, path, body, ...(await reply(await send(method, path, body)))]).toEqual([method, path, body, 400, { error: "invalid_input" }]);
    expect(await read()).toEqual(before);
    for (const path of [`/stickies/${id}/spot`, "/layout"]) expect((await send("PUT", path, { x: 0, y: 0 }, 1, { "content-type": "text/plain" })).status).toBe(415);
  });

  it("dời sticky của người khác, không tồn tại, đã xoá, trong nhánh đã xoá → cùng một thân 404", async () => {
    const [mine, gone] = [await sticky(), await sticky()];
    const t = await task(mine);
    const inBranch = await child(t);
    await layout({ layout: "free" });
    await send("PUT", `/stickies/${gone}/deleted`, { deleted: true });
    await send("PUT", `/tasks/${t}/deleted`, { deleted: true });
    const before = await spots();
    for (const [id, user] of [[mine, 2], [999999, 1], ["abc", 1], [gone, 1], [inBranch, 1]] as const) {
      expect([id, ...(await reply(await move(id, { x: 1, y: 1 }, user)))]).toEqual([id, 404, { error: "sticky_not_found" }]);
    }
    expect(await spots()).toEqual(before);
  });

  it("dời khi bảng là lưới, xếp cả bảng khi bảng đang tự do → 409 layout_changed, không ghi gì", async () => {
    const id = await sticky();
    expect(await reply(await move(id, { x: 1, y: 1 }))).toEqual([409, { error: "layout_changed" }]);
    expect(await spots()).toEqual({ [id]: null });
    await layout({ layout: "free", spots: [at(id, 5, 5)] });
    expect(await reply(await layout({ layout: "free", spots: [at(id, 9, 9)] }))).toEqual([409, { error: "layout_changed" }]);
    expect(await spots()).toEqual({ [id]: { x: 5, y: 5 } });
  });

  it("xếp cả bảng có sticky không tồn tại hay của người khác → 404, không ghi gì", async () => {
    const id = await sticky();
    const other = await sticky(2);
    for (const bad of [999999, other]) expect(await reply(await layout({ layout: "free", spots: [at(id), at(bad)] }))).toEqual([404, { error: "sticky_not_found" }]);
    expect(await read()).toMatchObject({ layout: "grid", stickies: [{ spot: null }] });
    expect(await read(2)).toMatchObject({ layout: "grid", stickies: [{ spot: null }] });
  });

  it("sticky của mình đã xoá hay trong nhánh đã xoá vẫn lưu toạ độ; sticky không nhắc tới được server cấp", async () => {
    const s = await sticky();
    const t = await task(s);
    const inBranch = await child(t);
    const gone = await sticky();
    const missing = await sticky();
    await send("PUT", `/stickies/${gone}/deleted`, { deleted: true });
    await send("PUT", `/tasks/${t}/deleted`, { deleted: true });
    expect(await reply(await layout({ layout: "free", spots: [at(s), at(inBranch, 400, 10), at(gone, 700, 20)] }))).toEqual([200, { ok: true }]);
    // Sticky không nhắc tới được cấp chỗ ngay trong lệnh này, không phải lúc hoàn tác.
    expect((await spots())[missing]).toEqual({ x: 0, y: 67 });
    await send("PUT", `/stickies/${gone}/deleted`, { deleted: false });
    await send("PUT", `/tasks/${t}/deleted`, { deleted: false });
    expect(await spots()).toEqual({ [s]: { x: 0, y: 0 }, [inBranch]: { x: 400, y: 10 }, [gone]: { x: 700, y: 20 }, [missing]: { x: 0, y: 67 } });
  });

  it("tạo sticky, mở sticky con: spot tuỳ chọn; thiếu thì server cấp; bảng là lưới thì bỏ qua", async () => {
    const s = await sticky(1, { spot: { x: 3, y: 3 } });
    const [a, b] = [await task(s), await task(s)];
    expect((await spots())[s]).toBeNull();
    await layout({ layout: "free", spots: [at(s)] });
    const t = await sticky();
    const sub = await child(a);
    const placed = await sticky(1, { spot: { x: 900, y: 4 } });
    const opened = await (await send("PUT", `/tasks/${b}/child`, { spot: { x: 12, y: 500 } })).json();
    expect(opened).toMatchObject({ spot: { x: 12, y: 500 } });
    expect(await spots()).toMatchObject({ [t]: { x: 0, y: 67 }, [sub]: { x: 296, y: 48 }, [placed]: { x: 900, y: 4 } });
  });

  it("thân xếp cả bảng tối đa 64 KB; các route ghi khác vẫn 4 KB", async () => {
    expect(MAX_TODO_LAYOUT_BODY_BYTES).toBe(65536);
    const id = await sticky();
    const padded = (body: object, bytes: number) => JSON.stringify(body).padEnd(bytes, " ");
    const whole = { layout: "free", spots: [at(id)] };
    expect(await reply(await layout(padded(whole, MAX_TODO_LAYOUT_BODY_BYTES + 1)))).toEqual([400, { error: "invalid_input" }]);
    expect((await read()).layout).toBe("grid");
    expect(await reply(await layout(padded(whole, MAX_TODO_LAYOUT_BODY_BYTES)))).toEqual([200, { ok: true }]);
    expect(await reply(await move(id, padded({ x: 1, y: 1 }, MAX_TODO_BODY_BYTES + 1)))).toEqual([400, { error: "invalid_input" }]);
  });

  it("đổi kiểu bảng của người này không đổi bảng của người khác", async () => {
    await sticky(1);
    const other = await sticky(2);
    await layout({ layout: "free" });
    expect(await read(2)).toMatchObject({ layout: "grid", stickies: [{ id: other, spot: null }] });
    await layout({ layout: "free" }, 2);
    await layout({ layout: "grid" });
    expect([(await read()).layout, (await read(2)).layout]).toEqual(["grid", "free"]);
  });
});

describe("150a AC-15 route tín hiệu ưu tiên", () => {
  const seed = async (user = 1) => {
    const sticky = await seedSticky(user);
    return ((await (await send("POST", `/stickies/${sticky}/tasks`, { title: SECRET, clientKey: KEY(user * 100 + 1) }, user)).json()) as { id: number }).id;
  };
  const item = (id: number) => ({ kind: "task", id });
  const important = (body: unknown, user = 1, headers?: Record<string, string>) => send("PUT", "/signals/important", body, user, headers);
  const due = (body: unknown, user = 1, headers?: Record<string, string>) => send("PUT", "/signals/due", body, user, headers);

  it("đặt cờ và hạn; GET bảng trả signals; bỏ cả hai thì không còn phần tử", async () => {
    const id = await seed();
    expect(await reply(await important({ item: item(id), important: true }))).toEqual([200, { ok: true }]);
    expect(await reply(await due({ item: item(id), due: "2026-12-04" }))).toEqual([200, { ok: true }]);
    const [signal] = (await board()).signals;
    expect(signal).toEqual({ item: item(id), important: true, importantAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/), due: "2026-12-04", doing: false });
    // 151a: đánh dấu lại không đổi mốc.
    await important({ item: item(id), important: true });
    expect((await board()).signals).toEqual([signal]);
    expect((await board(2)).signals).toEqual([]);
    await important({ item: item(id), important: false });
    expect((await board()).signals).toEqual([{ item: item(id), important: false, importantAt: null, due: "2026-12-04", doing: false }]);
    await due({ item: item(id), due: null });
    expect((await board()).signals).toEqual([]);
  });

  it("thiếu JSON → 415", async () => {
    const id = await seed();
    expect((await important({ item: item(id), important: true }, 1, {})).status).toBe(415);
    expect((await due({ item: item(id), due: null }, 1, {})).status).toBe(415);
  });

  it("thân lạ, thừa trường, kind khác task, ngày sai → 400", async () => {
    const id = await seed();
    const bad: Array<[typeof important, unknown]> = [
      [important, "{"],
      [important, {}],
      [important, { item: item(id), important: "true" }],
      [important, { item: item(id), important: true, userId: 2 }],
      [important, { item: { kind: "issue", id: "I_1" }, important: true }],
      [important, { item: { kind: "task", id: String(id) }, important: true }],
      [due, { item: item(id) }],
      [due, { item: item(id), due: "2026-02-30" }],
      [due, { item: item(id), due: "04/12/2026" }],
      [due, { item: item(id), due: "1999-12-31" }],
      [due, { item: item(id), due: "2100-01-01" }],
      [due, { item: item(id), due: "2026-12-04", day: "2026-12-01" }],
    ];
    for (const [call, body] of bad) expect(await reply(await call(body))).toEqual([400, { error: "invalid_input" }]);
  });

  it("việc của người khác hay không tồn tại → cùng một 404; việc đã xong → 409 task_done", async () => {
    const id = await seed();
    for (const [user, target] of [[2, id], [1, 999]] as const) {
      expect(await reply(await important({ item: item(target), important: true }, user))).toEqual([404, { error: "task_not_found" }]);
      expect(await reply(await due({ item: item(target), due: null }, user))).toEqual([404, { error: "task_not_found" }]);
    }
    await send("PUT", `/tasks/${id}/done`, { done: true });
    expect(await reply(await important({ item: item(id), important: true }))).toEqual([409, { error: "task_done" }]);
    expect(await reply(await due({ item: item(id), due: "2026-12-04" }))).toEqual([409, { error: "task_done" }]);
    expect(await reply(await important({ item: item(id), important: false }))).toEqual([200, { ok: true }]);
  });

  it("không dòng log nào chứa tên việc hay hạn", async () => {
    const id = await seed();
    await due({ item: item(id), due: "2026-12-04" });
    db.raw.exec("DROP TABLE todo_signal");
    expect((await due({ item: item(id), due: "2026-12-07" })).status).toBe(500);
    expect(lines.join("\n")).toContain("op=signal-due");
    expect(lines.join("\n")).not.toContain(SECRET);
    expect(lines.join("\n")).not.toMatch(/2026-12-0/);
  });
});

describe("195 AC-12 route Đang làm", () => {
  const seed = async (user = 1) => {
    const sticky = await seedSticky(user);
    return ((await (await send("POST", `/stickies/${sticky}/tasks`, { title: SECRET, clientKey: KEY(user * 100 + 1) }, user)).json()) as { id: number }).id;
  };
  const item = (id: number) => ({ kind: "task", id });
  const doing = (body: unknown, user = 1, headers?: Record<string, string>) => send("PUT", "/signals/doing", body, user, headers);

  it("đánh dấu rồi bỏ; việc chỉ có nhãn cũng có phần tử; gửi lại cùng giá trị vẫn thành công", async () => {
    const id = await seed();
    for (let i = 0; i < 2; i++) expect(await reply(await doing({ item: item(id), doing: true }))).toEqual([200, { ok: true }]);
    expect((await board()).signals).toEqual([{ item: item(id), important: false, importantAt: null, due: null, doing: true }]);
    expect((await board(2)).signals).toEqual([]);
    for (let i = 0; i < 2; i++) expect(await reply(await doing({ item: item(id), doing: false }))).toEqual([200, { ok: true }]);
    expect((await board()).signals).toEqual([]);
  });

  it("thân sai → 400; thiếu JSON → 415", async () => {
    const id = await seed();
    const bad: unknown[] = ["{", {}, { item: item(id) }, { item: item(id), doing: "true" }, { item: item(id), doing: true, userId: 2 }, { item: { kind: "issue", id: "I_1" }, doing: true }, { item: { kind: "task", id: String(id) }, doing: true }];
    for (const body of bad) expect(await reply(await doing(body))).toEqual([400, { error: "invalid_input" }]);
    expect((await doing({ item: item(id), doing: true }, 1, {})).status).toBe(415);
  });

  it("việc của người khác hay không tồn tại → 404; đổi ở việc đã xong → 409", async () => {
    const id = await seed();
    for (const [user, target] of [[2, id], [1, 999]] as const) expect(await reply(await doing({ item: item(target), doing: true }, user))).toEqual([404, { error: "task_not_found" }]);
    await send("PUT", `/tasks/${id}/done`, { done: true });
    expect(await reply(await doing({ item: item(id), doing: true }))).toEqual([409, { error: "task_done" }]);
    expect(await reply(await doing({ item: item(id), doing: false }))).toEqual([200, { ok: true }]);
  });

  it("không dòng log nào chứa tên việc", async () => {
    const id = await seed();
    db.raw.exec("DROP TABLE todo_signal");
    expect((await doing({ item: item(id), doing: true })).status).toBe(500);
    expect(lines.join("\n")).toContain("op=signal-doing");
    expect(lines.join("\n")).not.toContain(SECRET);
  });
});

describe("196 AC-8 GET /api/todo/today/open-count", () => {
  const count = (user = 1) => app.request("/api/todo/today/open-count", { headers: { "x-user": String(user) } });

  it("thân chỉ có openCount, no-store, chỉ tính việc của chính người gọi", async () => {
    const sticky = await seedSticky();
    const task = (await (await send("POST", `/stickies/${sticky}/tasks`, { title: SECRET, clientKey: KEY(7) })).json()) as { id: number };
    expect((await send("PUT", "/today/item", { day: "2026-12-22", item: { kind: "task", id: task.id }, chosen: true })).status).toBe(200);

    const res = await count();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await reply(res)).toEqual([200, { openCount: 1 }]);
    expect(await reply(await count(2))).toEqual([200, { openCount: 0 }]);
  });

  it("lỗi bất ngờ → 500 internal, log không có tên việc", async () => {
    const repository = new SqliteTaskBoardRepository(db);
    vi.spyOn(SqliteTodayRepository.prototype, "listItems").mockImplementation(() => {
      throw new Error(SECRET);
    });
    build(repository);
    expect(await reply(await count())).toEqual([500, { error: "internal" }]);
    expect(lines).toEqual(["[todo] FAIL op=open-count"]);
  });
});
