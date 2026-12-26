import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiRouter } from "../../../server/api-route.ts";
import type { AddSticky } from "../contexts/task-board/application/add-sticky.ts";
import type { AddTask } from "../contexts/task-board/application/add-task.ts";
import type { ChooseForToday } from "../contexts/task-board/application/choose-for-today.ts";
import type { CountOpenToday } from "../contexts/task-board/application/count-open-today.ts";
import type { PlaceTodayItem } from "../contexts/task-board/application/place-today-item.ts";
import type { BoardSticky } from "../contexts/task-board/application/board-views.ts";
import type { EditSticky } from "../contexts/task-board/application/edit-sticky.ts";
import type { GetBoard } from "../contexts/task-board/application/get-board.ts";
import type { MoveSticky } from "../contexts/task-board/application/move-sticky.ts";
import type { SetBoardLayout } from "../contexts/task-board/application/set-board-layout.ts";
import type { OpenChildSticky } from "../contexts/task-board/application/open-child-sticky.ts";
import type { PlaceSticky } from "../contexts/task-board/application/place-sticky.ts";
import type { PlaceTask } from "../contexts/task-board/application/place-task.ts";
import type { RenameTask } from "../contexts/task-board/application/rename-task.ts";
import type { SetStickyDeleted } from "../contexts/task-board/application/set-sticky-deleted.ts";
import type { SetTaskDeleted } from "../contexts/task-board/application/set-task-deleted.ts";
import type { SetDoing } from "../contexts/task-board/application/set-doing.ts";
import type { SetDue } from "../contexts/task-board/application/set-due.ts";
import type { SetImportant } from "../contexts/task-board/application/set-important.ts";
import type { SetTaskDone } from "../contexts/task-board/application/set-task-done.ts";
import type { PrioritySignal } from "../contexts/task-board/domain/priority-signal.ts";
import type { TodoTask } from "../contexts/task-board/domain/todo-task.ts";

/** Id của tool trong metadata route, danh mục tool và tiền tố URL (145, ADR-0028). */
export const TODO_TOOL = "todo";
/** Chủ đề đẩy (ADR-0037) của bảng việc; route `self` 2xx của tool tự phát tới các kết nối của chính người gọi. */
export const TODO_BOARD_TOPIC = "todo.board";
/** Trần byte thân mọi route ghi trừ xếp cả bảng: tên 200 ký tự viết bằng escape JSON vẫn lọt. */
export const MAX_TODO_BODY_BYTES = 4 * 1024;
/** Riêng `PUT /layout` (159): thân mang chỗ của cả bảng, mà sticky con không có trần số lượng. */
export const MAX_TODO_LAYOUT_BODY_BYTES = 64 * 1024;

export interface TodoApiDeps {
  readonly getBoard: GetBoard;
  readonly countOpenToday: CountOpenToday;
  readonly addSticky: AddSticky;
  readonly addTask: AddTask;
  readonly setTaskDone: SetTaskDone;
  readonly renameTask: RenameTask;
  readonly editSticky: EditSticky;
  readonly setTaskDeleted: SetTaskDeleted;
  readonly setStickyDeleted: SetStickyDeleted;
  readonly placeTask: PlaceTask;
  readonly placeSticky: PlaceSticky;
  readonly chooseForToday: ChooseForToday;
  readonly placeTodayItem: PlaceTodayItem;
  readonly openChildSticky: OpenChildSticky;
  readonly moveSticky: MoveSticky;
  readonly setBoardLayout: SetBoardLayout;
  readonly setImportant: SetImportant;
  readonly setDue: SetDue;
  readonly setDoing: SetDoing;
  readonly log: (line: string) => void;
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
}

/** Thân strict: trường thừa (`userId`…) → `invalid_input`. Luật của tên, màu và toạ độ do domain kiểm. */
const spotSchema = z.object({ x: z.number(), y: z.number() }).strict();
const stickyBodySchema = z.object({ name: z.string(), color: z.number(), clientKey: z.string(), spot: spotSchema.optional() }).strict();
const taskBodySchema = z.object({ title: z.string(), clientKey: z.string() }).strict();
const doneBodySchema = z.object({ done: z.boolean() }).strict();
const renameBodySchema = z.object({ title: z.string() }).strict();
const editStickyBodySchema = z.object({ name: z.string(), color: z.number() }).strict();
const deletedBodySchema = z.object({ deleted: z.boolean() }).strict();
/** Route mở sticky con: không thân, `{}` hoặc `{ spot }`. */
const openChildBodySchema = z.object({ spot: spotSchema.optional() }).strict();
const rowId = z.number().int().positive().safe();
const placeTaskBodySchema = z.object({ stickyId: rowId, beforeId: rowId.nullable() }).strict();
const placeStickyBodySchema = z.object({ beforeId: rowId.nullable() }).strict();
const layoutBodySchema = z.union([
  z.object({ layout: z.literal("grid") }).strict(),
  z.object({ layout: z.literal("free"), spots: z.array(z.object({ stickyId: rowId, x: z.number(), y: z.number() }).strict()).optional() }).strict(),
]);

const itemRef = z.object({ kind: z.literal("task"), id: rowId }).strict();
/** `day` sai dạng do use case trả `invalid_input`. */
const todayItemBodySchema = z.object({ day: z.string(), item: itemRef, chosen: z.boolean() }).strict();
const todayPlaceBodySchema = z.object({ day: z.string(), item: itemRef, before: itemRef.nullable() }).strict();

/** Ngày của `due` do use case kiểm (`invalid_input`). */
const importantBodySchema = z.object({ item: itemRef, important: z.boolean() }).strict();
const dueBodySchema = z.object({ item: itemRef, due: z.string().nullable() }).strict();
const doingBodySchema = z.object({ item: itemRef, doing: z.boolean() }).strict();

const ERROR_STATUS = {
  invalid_input: 400,
  invalid_name: 400,
  invalid_color: 400,
  invalid_title: 400,
  sticky_not_found: 404,
  task_not_found: 404,
  today_item_not_found: 404,
  sticky_name_taken: 409,
  sticky_limit: 409,
  task_limit: 409,
  sticky_deleted: 409,
  task_deleted: 409,
  place_changed: 409,
  day_changed: 409,
  today_limit: 409,
  not_topic: 409,
  task_done: 409,
  subtasks_open: 409,
  own_branch: 409,
  parent_deleted: 409,
  child_sticky_exists: 409,
  layout_changed: 409,
} as const;

const taskDtoOf = ({ id, stickyId, title, clientKey, createdAt, doneAt, position }: TodoTask) => ({ id, stickyId, title, clientKey, createdAt, doneAt, position });
/** Sticky con (157): `name`, `color` là `null`, web suy từ việc gốc. */
const stickyDtoOf = ({ id, name, color, position, parent, spot, doneCount, tasks }: BoardSticky) => ({ id, name, color, position, parent, spot, doneCount, tasks: tasks.map(taskDtoOf) });

/** 150a, 151a: `important` luôn bằng `importantAt !== null`. */
const signalDtoOf = ({ ref, importantAt, due, doingAt }: PrioritySignal) => ({ item: ref, important: importantAt !== null, importantAt, due, doing: doingAt !== null });

/** `:id` không phải số nguyên dương → `0`, không trùng hàng nào: trả cùng 404 với id không tồn tại. */
const idOf = (c: Context): number => {
  const raw = c.req.param("id") ?? "";
  return /^[1-9][0-9]{0,14}$/.test(raw) ? Number(raw) : 0;
};

/**
 * Route của Todo (145). `actorOf(c)`: userId của người dùng hiện tại; không route nào nhận userId từ request.
 * Tên sticky và tên việc không vào log: lỗi bất ngờ chỉ log tên thao tác + mã SQLite (không chuyển cho handler lỗi mặc định, vốn in cả lỗi).
 */
export function registerTodoApi(api: ApiRouter, deps: TodoApiDeps, actorOf: (c: Context) => number): void {
  const base = `/api/${TODO_TOOL}`;
  const tool = TODO_TOOL;
  const write = { tool, access: "self", maxBodyBytes: MAX_TODO_BODY_BYTES } as const;

  const handle = (op: string, run: (c: Context) => Response | Promise<Response>) => async (c: Context): Promise<Response> => {
    c.header("Cache-Control", "no-store");
    try {
      return await run(c);
    } catch (e) {
      const code = deps.classifyStorageError(e)?.sqliteCode;
      deps.log(`[todo] FAIL op=${op}${code === undefined ? "" : ` sqliteCode=${code}`}`);
      return c.json({ error: "internal" }, 500);
    }
  };
  const fail = (c: Context, error: keyof typeof ERROR_STATUS): Response => c.json({ error }, ERROR_STATUS[error]);

  api.route("GET", `${base}/board`, { tool, access: "read" }, handle("board", (c) => {
    const { layout, stickies, today, plan, signals } = deps.getBoard.get(actorOf(c));
    return c.json({ layout, stickies: stickies.map(stickyDtoOf), today, plan, signals: signals.map(signalDtoOf) });
  }));

  /** 196: số ở sidebar; chỉ một trường, không tên việc. */
  api.route("GET", `${base}/today/open-count`, { tool, access: "read" }, handle("open-count", (c) => c.json({ openCount: deps.countOpenToday.count(actorOf(c)) })));

  api.route("POST", `${base}/stickies`, write, handle("add-sticky", async (c) => {
    const body = stickyBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.addSticky.add(actorOf(c), body.data);
    return out.ok ? c.json(stickyDtoOf(out.sticky)) : fail(c, out.error);
  }));

  api.route("POST", `${base}/stickies/:id/tasks`, write, handle("add-task", async (c) => {
    const body = taskBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.addTask.add(actorOf(c), idOf(c), body.data);
    return out.ok ? c.json(taskDtoOf(out.task)) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/tasks/:id/done`, write, handle("set-done", async (c) => {
    const body = doneBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.setTaskDone.set(actorOf(c), idOf(c), body.data.done);
    return out.ok ? c.json(taskDtoOf(out.task)) : fail(c, out.error);
  }));

  api.route("PATCH", `${base}/tasks/:id`, write, handle("rename-task", async (c) => {
    const body = renameBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.renameTask.rename(actorOf(c), idOf(c), body.data.title);
    return out.ok ? c.json(taskDtoOf(out.task)) : fail(c, out.error);
  }));

  api.route("PATCH", `${base}/stickies/:id`, write, handle("edit-sticky", async (c) => {
    const body = editStickyBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.editSticky.edit(actorOf(c), idOf(c), body.data);
    return out.ok ? c.json(stickyDtoOf(out.sticky)) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/tasks/:id/deleted`, write, handle("task-deleted", async (c) => {
    const body = deletedBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.setTaskDeleted.set(actorOf(c), idOf(c), body.data.deleted);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/stickies/:id/deleted`, write, handle("sticky-deleted", async (c) => {
    const body = deletedBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.setStickyDeleted.set(actorOf(c), idOf(c), body.data.deleted);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/tasks/:id/place`, write, handle("place-task", async (c) => {
    const body = placeTaskBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.placeTask.place(actorOf(c), idOf(c), body.data.stickyId, body.data.beforeId);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/stickies/:id/place`, write, handle("place-sticky", async (c) => {
    const body = placeStickyBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.placeSticky.place(actorOf(c), idOf(c), body.data.beforeId);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/today/item`, write, handle("today-item", async (c) => {
    const body = todayItemBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const { day, item, chosen } = body.data;
    const out = deps.chooseForToday.choose(actorOf(c), { day, ref: item, chosen });
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/today/place`, write, handle("today-place", async (c) => {
    const body = todayPlaceBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const { day, item, before } = body.data;
    const out = deps.placeTodayItem.place(actorOf(c), { day, ref: item, before });
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/tasks/:id/child`, { tool, access: "self", bodyOptional: true }, handle("open-child", async (c) => {
    const body = openChildBodySchema.safeParse((await c.req.text()) === "" ? {} : await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.openChildSticky.open(actorOf(c), idOf(c), body.data.spot);
    return out.ok ? c.json(stickyDtoOf(out.sticky)) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/stickies/:id/spot`, write, handle("move-sticky", async (c) => {
    const body = spotSchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.moveSticky.move(actorOf(c), idOf(c), body.data);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/layout`, { ...write, maxBodyBytes: MAX_TODO_LAYOUT_BODY_BYTES }, handle("board-layout", async (c) => {
    const body = layoutBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const data = body.data;
    const command = data.layout === "grid" ? data : { layout: data.layout, spots: data.spots?.map(({ stickyId, x, y }) => ({ stickyId, spot: { x, y } })) };
    const out = deps.setBoardLayout.set(actorOf(c), command);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/signals/important`, write, handle("signal-important", async (c) => {
    const body = importantBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.setImportant.set(actorOf(c), body.data.item, body.data.important);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/signals/due`, write, handle("signal-due", async (c) => {
    const body = dueBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.setDue.set(actorOf(c), body.data.item, body.data.due);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));

  api.route("PUT", `${base}/signals/doing`, write, handle("signal-doing", async (c) => {
    const body = doingBodySchema.safeParse(await jsonBodyOf(c));
    if (!body.success) return fail(c, "invalid_input");
    const out = deps.setDoing.set(actorOf(c), body.data.item, body.data.doing);
    return out.ok ? c.json({ ok: true }) : fail(c, out.error);
  }));
}
