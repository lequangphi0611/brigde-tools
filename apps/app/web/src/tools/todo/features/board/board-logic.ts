import type { BoardDto, StickyDto, TaskDto } from "./api.ts";
import type { PendingTask, UnsavedReason } from "./quick-add-queue.ts";

/** Luật của bảng việc ở web (bản sao của domain Task Board để báo sớm và vá cache; server vẫn kiểm lại). Thuần. */
export const MAX_STICKIES = 20;
export const MAX_OPEN_TASKS = 200;
const MAX_TITLE = 200;
const MAX_NAME = 40;
const COLOR_COUNT = 6;

/**
 * Chữ một dòng như server nhận (`domain/name-text.ts` từ chối ký tự điều khiển và surrogate lẻ): tab, xuống dòng… dán vào thành một
 * dấu cách, surrogate lẻ bị bỏ, rồi mới NFC, bỏ khoảng trắng hai đầu và đếm.
 */
const normalize = (raw: string): string =>
  raw
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/\p{Cs}/gu, "")
    .normalize("NFC")
    .trim();

export type TextCheck =
  | { readonly kind: "empty" }
  | { readonly kind: "too_long"; readonly length: number }
  | { readonly kind: "ok"; readonly text: string };

function check(raw: string, max: number): TextCheck {
  const text = normalize(raw);
  const length = [...text].length;
  if (length === 0) return { kind: "empty" };
  return length > max ? { kind: "too_long", length } : { kind: "ok", text };
}

export const checkTaskTitle = (raw: string): TextCheck => check(raw, MAX_TITLE);
export const checkStickyName = (raw: string): TextCheck => check(raw, MAX_NAME);

/** Sticky đã có trùng tên (không phân biệt hoa thường), để câu lỗi nêu đúng tên đang có. */
export const stickyNamed = (board: readonly StickyDto[], name: string): StickyDto | undefined =>
  board.find((s) => normalize(s.name).toLowerCase() === normalize(name).toLowerCase());

/** Màu ít được dùng nhất; bằng nhau thì số nhỏ trước. */
export function leastUsedColor(stickies: ReadonlyArray<{ readonly color: number }>): number {
  const uses = Array.from({ length: COLOR_COUNT }, (_, i) => stickies.filter((s) => s.color === i + 1).length);
  return uses.indexOf(Math.min(...uses)) + 1;
}

const byPosition = (a: { readonly position: number; readonly id: number }, b: { readonly position: number; readonly id: number }): number =>
  a.position - b.position || a.id - b.id;

/** Việc chưa xong theo `(position, id)`, rồi việc đã xong, xong gần nhất trước (bằng giờ thì `id` lớn trước): khớp thứ tự của server. */
function orderTasks(tasks: readonly TaskDto[]): TaskDto[] {
  return [...tasks].sort((a, b) => {
    if (a.doneAt === null || b.doneAt === null) {
      if (a.doneAt === null && b.doneAt === null) return byPosition(a, b);
      return a.doneAt === null ? -1 : 1;
    }
    return b.doneAt.localeCompare(a.doneAt) || b.id - a.id;
  });
}

export function withSticky(board: BoardDto, sticky: StickyDto): BoardDto {
  return { stickies: [...board.stickies.filter((s) => s.id !== sticky.id), sticky].sort(byPosition) };
}

const isDone = (task: TaskDto): number => (task.doneAt === null ? 0 : 1);

/**
 * Thêm việc vừa lưu vào sticky mà server nói nó đang ở. Bảng đã có việc đó (ở bất kỳ sticky nào) thì giữ nguyên: bản đang có cũng từ
 * server và có thể mới hơn (vừa được tick).
 */
export function withNewTask(board: BoardDto, task: TaskDto): BoardDto {
  if (board.stickies.some((s) => s.tasks.some((t) => t.id === task.id))) return board;
  return {
    stickies: board.stickies.map((s) =>
      s.id === task.stickyId ? { ...s, doneCount: s.doneCount + isDone(task), tasks: orderTasks([...s.tasks, task]) } : s,
    ),
  };
}

export function withTask(board: BoardDto, task: TaskDto): BoardDto {
  return {
    stickies: board.stickies.map((s) => {
      const old = s.tasks.find((t) => t.id === task.id);
      if (old === undefined) return s;
      return { ...s, doneCount: s.doneCount + isDone(task) - isDone(old), tasks: orderTasks(s.tasks.map((t) => (t === old ? task : t))) };
    }),
  };
}

/** Chỉ vá tên việc: câu trả lời sửa tên có thể mang `doneAt` cũ hơn bảng đang có. */
export function withTitle(board: BoardDto, taskId: number, title: string): BoardDto {
  return { stickies: board.stickies.map((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, title } : t)) })) };
}

/** Chỉ vá tên và màu: danh sách việc trong câu trả lời sửa sticky có thể cũ hơn bảng đang có. */
export function withStickyEdit(board: BoardDto, stickyId: number, name: string, color: number): BoardDto {
  return { stickies: board.stickies.map((s) => (s.id === stickyId ? { ...s, name, color } : s)) };
}

export function withoutTask(board: BoardDto, taskId: number): BoardDto {
  return {
    stickies: board.stickies.map((s) => {
      const old = s.tasks.find((t) => t.id === taskId);
      return old === undefined ? s : { ...s, doneCount: s.doneCount - isDone(old), tasks: s.tasks.filter((t) => t !== old) };
    }),
  };
}

export function withoutSticky(board: BoardDto, stickyId: number): BoardDto {
  return { stickies: board.stickies.filter((s) => s.id !== stickyId) };
}

/** Dòng nhận focus sau khi xoá `deletedKey`: dòng kế có ⋯, không có thì dòng trước; `null` = về ô ghi nhanh. */
export function focusAfterDelete(rows: ReadonlyArray<{ readonly clientKey: string; readonly taskId: number | null }>, deletedKey: string): string | null {
  const at = rows.findIndex((r) => r.clientKey === deletedKey);
  const saved = (r: { readonly taskId: number | null }): boolean => r.taskId !== null;
  return (rows.slice(at + 1).find(saved) ?? rows.slice(0, Math.max(at, 0)).reverse().find(saved))?.clientKey ?? null;
}

/** Dòng chờ mà sticky của nó không còn trên bảng (bị xoá ở tab khác): hiện riêng để chữ không mất. */
export function orphanTasks(board: BoardDto, pending: readonly PendingTask[]): PendingTask[] {
  const stickies = new Set(board.stickies.map((s) => s.id));
  return pending.filter((p) => !stickies.has(p.stickyId));
}

export const clientKeysOf = (board: BoardDto): ReadonlySet<string> => new Set(board.stickies.flatMap((s) => s.tasks.map((t) => t.clientKey)));

/** Khoá của hàng nút ⋯ đang mở: cả bảng mỗi lúc một hàng. */
export const menuKeys = {
  task: (clientKey: string): string => `task:${clientKey}`,
  sticky: (stickyId: number): string => `sticky:${stickyId}`,
};

export interface TaskRowView {
  readonly clientKey: string;
  readonly title: string;
  readonly state: "open" | "done" | "saving" | "unsaved";
  /** `null` với việc chưa có trên server. */
  readonly taskId: number | null;
  readonly reason: UnsavedReason | null;
}

export interface StickyView {
  readonly open: readonly TaskRowView[];
  readonly done: readonly TaskRowView[];
  /** Tổng việc đã xong, kể cả việc không có trong `done`; đã tính các lần tick chưa trả lời. */
  readonly doneCount: number;
  /** Đếm cả dòng đang lưu và chưa lưu. */
  readonly openCount: number;
  readonly unsavedCount: number;
  /** Dòng đang lưu và chưa lưu: còn dòng nào thì chưa xoá được sticky. */
  readonly waitingCount: number;
}

/** Mốc xong tạm của việc vừa tick, chưa có câu trả lời: đứng đầu phần "Đã xong". */
const JUST_DONE = "9999-12-31T23:59:59.999Z";

/** Các dòng của một sticky: dữ liệu server, ý định tick chưa trả lời, và hàng chờ ghi nhanh (sau việc chưa xong đã lưu). */
export function stickyView(sticky: StickyDto, pending: readonly PendingTask[], intents: ReadonlyMap<number, boolean>): StickyView {
  const tasks = orderTasks(
    sticky.tasks.map((task) => {
      const intent = intents.get(task.id);
      return intent === undefined ? task : { ...task, doneAt: intent ? (task.doneAt ?? JUST_DONE) : null };
    }),
  );
  const doneCount = sticky.tasks.reduce((count, task) => {
    const intent = intents.get(task.id);
    return intent === undefined || intent === (task.doneAt !== null) ? count : count + (intent ? 1 : -1);
  }, sticky.doneCount);
  const row = (task: TaskDto): TaskRowView => ({ clientKey: task.clientKey, title: task.title, taskId: task.id, reason: null, state: task.doneAt === null ? "open" : "done" });
  const saved = new Set(sticky.tasks.map((t) => t.clientKey));
  const waiting = pending
    .filter((p) => p.stickyId === sticky.id && !saved.has(p.clientKey))
    .map((p): TaskRowView => ({ clientKey: p.clientKey, title: p.title, taskId: null, reason: p.reason, state: p.status === "unsaved" ? "unsaved" : "saving" }));
  const open = [...tasks.filter((t) => t.doneAt === null).map(row), ...waiting];
  return { open, done: tasks.filter((t) => t.doneAt !== null).map(row), doneCount, openCount: open.length, unsavedCount: waiting.filter((w) => w.state === "unsaved").length, waitingCount: waiting.length };
}

/** Số việc đã xong hiện khi gập và khi mở; 20 là số server trả cho mỗi sticky. */
const DONE_COLLAPSED = 3;
const DONE_EXPANDED = 20;

export interface DoneSection {
  readonly rows: readonly TaskRowView[];
  readonly canToggle: boolean;
  /** Số việc xong cũ hơn không hiện được, chỉ nói khi đã mở. */
  readonly older: number;
}

export function doneSection(view: Pick<StickyView, "done" | "doneCount">, expanded: boolean): DoneSection {
  const rows = view.done.slice(0, expanded ? DONE_EXPANDED : DONE_COLLAPSED);
  return { rows, canToggle: view.doneCount > DONE_COLLAPSED, older: expanded ? Math.max(view.doneCount - rows.length, 0) : 0 };
}
