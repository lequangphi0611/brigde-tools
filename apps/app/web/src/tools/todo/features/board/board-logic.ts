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

/** Việc chưa xong theo `id`, rồi việc đã xong, xong gần nhất trước (bằng giờ thì `id` lớn trước): khớp thứ tự của server. */
function orderTasks(tasks: readonly TaskDto[]): TaskDto[] {
  return [...tasks].sort((a, b) => {
    if (a.doneAt === null || b.doneAt === null) {
      if (a.doneAt === null && b.doneAt === null) return a.id - b.id;
      return a.doneAt === null ? -1 : 1;
    }
    return b.doneAt.localeCompare(a.doneAt) || b.id - a.id;
  });
}

export function withSticky(board: BoardDto, sticky: StickyDto): BoardDto {
  return { stickies: [...board.stickies.filter((s) => s.id !== sticky.id), sticky].sort((a, b) => a.id - b.id) };
}

/** Thêm việc vừa lưu. Bảng đã có việc đó thì giữ nguyên: bản đang có cũng từ server và có thể mới hơn (vừa được tick). */
export function withNewTask(board: BoardDto, stickyId: number, task: TaskDto): BoardDto {
  return { stickies: board.stickies.map((s) => (s.id === stickyId && !s.tasks.some((t) => t.id === task.id) ? { ...s, tasks: orderTasks([...s.tasks, task]) } : s)) };
}

export function withTask(board: BoardDto, task: TaskDto): BoardDto {
  return { stickies: board.stickies.map((s) => (s.tasks.some((t) => t.id === task.id) ? { ...s, tasks: orderTasks(s.tasks.map((t) => (t.id === task.id ? task : t))) } : s)) };
}

export const clientKeysOf = (board: BoardDto): ReadonlySet<string> => new Set(board.stickies.flatMap((s) => s.tasks.map((t) => t.clientKey)));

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
  /** Đếm cả dòng đang lưu và chưa lưu. */
  readonly openCount: number;
  readonly unsavedCount: number;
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
  const row = (task: TaskDto): TaskRowView => ({ clientKey: task.clientKey, title: task.title, taskId: task.id, reason: null, state: task.doneAt === null ? "open" : "done" });
  const saved = new Set(sticky.tasks.map((t) => t.clientKey));
  const waiting = pending
    .filter((p) => p.stickyId === sticky.id && !saved.has(p.clientKey))
    .map((p): TaskRowView => ({ clientKey: p.clientKey, title: p.title, taskId: null, reason: p.reason, state: p.status === "unsaved" ? "unsaved" : "saving" }));
  const open = [...tasks.filter((t) => t.doneAt === null).map(row), ...waiting];
  return { open, done: tasks.filter((t) => t.doneAt !== null).map(row), openCount: open.length, unsavedCount: waiting.filter((w) => w.state === "unsaved").length };
}
