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
import { EditSticky } from "../contexts/task-board/application/edit-sticky.ts";
import { RenameTask } from "../contexts/task-board/application/rename-task.ts";
import { SetStickyDeleted } from "../contexts/task-board/application/set-sticky-deleted.ts";
import { SetTaskDeleted } from "../contexts/task-board/application/set-task-deleted.ts";
import { GetBoard } from "../contexts/task-board/application/get-board.ts";
import { PlaceSticky } from "../contexts/task-board/application/place-sticky.ts";
import { PlaceTask } from "../contexts/task-board/application/place-task.ts";
import { SetTaskDone } from "../contexts/task-board/application/set-task-done.ts";
import type { TaskBoardRepository } from "../contexts/task-board/application/task-board-repository.port.ts";
import { SqliteTaskBoardRepository } from "../contexts/task-board/infrastructure/sqlite-task-board-repository.ts";
import { SqliteTodayRepository } from "../contexts/task-board/infrastructure/sqlite-today-repository.ts";
import { MAX_TODO_BODY_BYTES, registerTodoApi } from "./todo-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const KEY = (n: number) => n.toString(16).padStart(32, "0");
const AT = "2026-12-22T01:00:00.000Z";
const SECRET = "Tên bí mật của công ty";

let db: Database;
let app: Hono;
let table: readonly ApiRouteEntry[];
let lines: string[];

function build(repository: TaskBoardRepository): void {
  const deps = { repository, todayRepository: new SqliteTodayRepository(db), unitOfWork: new SqliteUnitOfWork(db), clock: { now: () => new Date(AT) } };
  app = new Hono();
  const api = createApiRouter(app);
  registerTodoApi(
    api,
    {
      getBoard: new GetBoard(deps),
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
      ["POST", "/api/todo/stickies", "todo", "self", MAX_TODO_BODY_BYTES],
      ["POST", "/api/todo/stickies/:id/tasks", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/tasks/:id/done", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PATCH", "/api/todo/tasks/:id", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PATCH", "/api/todo/stickies/:id", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/tasks/:id/deleted", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/stickies/:id/deleted", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/tasks/:id/place", "todo", "self", MAX_TODO_BODY_BYTES],
      ["PUT", "/api/todo/stickies/:id/place", "todo", "self", MAX_TODO_BODY_BYTES],
    ]);
    expect(MAX_TODO_BODY_BYTES).toBe(4096);
  });

  it("tạo sticky, ghi việc, tick; thân trả đúng dạng và no-store", async () => {
    const created = await send("POST", "/stickies", { name: " Việc chung ", color: 3, clientKey: KEY(1) });
    expect(created.headers.get("cache-control")).toBe("no-store");
    expect(await reply(created)).toEqual([200, { id: 1, name: "Việc chung", color: 3, position: 1, doneCount: 0, tasks: [] }]);
    const task = await send("POST", "/stickies/1/tasks", { title: "Họp", clientKey: KEY(2) });
    expect(task.headers.get("cache-control")).toBe("no-store");
    expect(await reply(task)).toEqual([200, { id: 1, stickyId: 1, title: "Họp", clientKey: KEY(2), createdAt: AT, doneAt: null, position: 1 }]);
    expect(await reply(await send("PUT", "/tasks/1/done", { done: true }))).toEqual([200, { id: 1, stickyId: 1, title: "Họp", clientKey: KEY(2), createdAt: AT, doneAt: AT, position: 1 }]);
    const read = await app.request("/api/todo/board", { headers: { "x-user": "1" } });
    expect(read.headers.get("cache-control")).toBe("no-store");
    expect(await reply(read)).toEqual([200, { stickies: [{ id: 1, name: "Việc chung", color: 3, position: 1, doneCount: 1, tasks: [{ id: 1, stickyId: 1, title: "Họp", clientKey: KEY(2), createdAt: AT, doneAt: AT, position: 1 }] }] }]);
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
    expect(await board()).toEqual({ stickies: [{ id, name: "S", color: 1, position: 1, doneCount: 0, tasks: [] }] });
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
    expect(await board(2)).toEqual({ stickies: [] });
    expect(await board(1)).toMatchObject({ stickies: [{ tasks: [{ title: "T", doneAt: null }] }] });
  });

  it("lỗi DB → 500 internal; log chỉ có mã, không tên sticky hay việc, kể cả console", async () => {
    const real = new SqliteTaskBoardRepository(db);
    const boom = (): never => {
      throw Object.assign(new Error(`constraint failed: ${SECRET}`), { errcode: 2067 });
    };
    const spies = (["log", "error", "warn", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    build(Object.assign(Object.create(real) as TaskBoardRepository, { createSticky: boom, createTask: boom, setTaskDoneAt: boom, renameTask: boom, updateSticky: boom, setTaskDeletedAt: boom, setStickyDeletedAt: boom, findStickyIncludingDeleted: () => ({ id: 1, name: SECRET, color: 1, createdAt: AT, position: 1, deletedAt: null }), findTaskIncludingDeleted: () => ({ id: 1, stickyId: 1, title: SECRET, clientKey: KEY(1), createdAt: AT, doneAt: null, position: 1, deletedAt: null }), listTasksOfSticky: () => [], listStickies: () => [], findSticky: () => ({ id: 1, name: SECRET, color: 1, createdAt: AT, position: 1, deletedAt: null }), findTask: () => ({ id: 1, stickyId: 1, title: SECRET, clientKey: KEY(1), createdAt: AT, doneAt: null, position: 1, deletedAt: null }) }));
    const failures = [
      await send("POST", "/stickies", { name: SECRET, color: 1, clientKey: KEY(1) }),
      await send("POST", "/stickies/1/tasks", { title: SECRET, clientKey: KEY(2) }),
      await send("PUT", "/tasks/1/done", { done: true }),
      await send("PATCH", "/tasks/1", { title: SECRET }),
      await send("PATCH", "/stickies/1", { name: SECRET, color: 1 }),
      await send("PUT", "/tasks/1/deleted", { deleted: true }),
      await send("PUT", "/stickies/1/deleted", { deleted: true }),
    ];
    build(Object.assign(Object.create(real) as TaskBoardRepository, { listTasks: boom }));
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
    expect(await reply(await send("PATCH", `/stickies/${s}`, { name: "Mới", color: 3 }))).toEqual([200, { id: s, name: "Mới", color: 3, position: 1, doneCount: 0, tasks: [task] }]);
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
    expect(await board()).toEqual({ stickies: [] });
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
