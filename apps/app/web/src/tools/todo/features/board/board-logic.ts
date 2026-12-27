import type { BoardDto, StickyDto, TaskDto } from "./api.ts";
import { withoutBranches, type Progress } from "./board-tree.ts";
import { todoCopy } from "./copy.ts";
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

/** Sticky đã có trùng tên (không phân biệt hoa thường), để câu lỗi nêu đúng tên đang có. Sticky con (tên `null`) không tính. */
export const stickyNamed = <T extends { readonly name: string | null }>(board: readonly T[], name: string): T | undefined =>
  board.find((s) => s.name !== null && normalize(s.name).toLowerCase() === normalize(name).toLowerCase());

/** Màu ít được dùng nhất; bằng nhau thì số nhỏ trước. */
export function leastUsedColor(stickies: ReadonlyArray<{ readonly color: number | null }>): number {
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
  return { ...board, stickies: [...board.stickies.filter((s) => s.id !== sticky.id), sticky].sort(byPosition) };
}

/**
 * Thêm sticky con vừa mở. Từ bản đọc lại chỉ lấy chỗ đứng của các sticky (`read`): việc của chúng giữ bản đang có, vì bản đọc lại có thể
 * được trả lời trước một lần ghi đã xong.
 */
export function withOpenedChild(board: BoardDto, child: StickyDto, read: readonly StickyDto[]): BoardDto {
  if (board.stickies.some((s) => s.id === child.id)) return board;
  const positions = new Map(read.map((s) => [s.id, s.position]));
  return { ...board, stickies: [...board.stickies.map((s) => ({ ...s, position: positions.get(s.id) ?? s.position })), child].sort(byPosition) };
}

const isDone = (task: TaskDto): number => (task.doneAt === null ? 0 : 1);

/**
 * Thêm việc vừa lưu vào sticky mà server nói nó đang ở. Bảng đã có việc đó (ở bất kỳ sticky nào) thì giữ nguyên: bản đang có cũng từ
 * server và có thể mới hơn (vừa được tick).
 */
export function withNewTask(board: BoardDto, task: TaskDto): BoardDto {
  if (board.stickies.some((s) => s.tasks.some((t) => t.id === task.id))) return board;
  return {
    ...board,
    stickies: board.stickies.map((s) =>
      s.id === task.stickyId ? { ...s, doneCount: s.doneCount + isDone(task), tasks: orderTasks([...s.tasks, task]) } : s,
    ),
  };
}

/** Vá trạng thái xong từ câu trả lời tick. Chỉ `doneAt`: tên, vị trí, sticky trong câu trả lời có thể cũ hơn bảng đang có. */
export function withTask(board: BoardDto, task: TaskDto): BoardDto {
  return {
    ...board,
    stickies: board.stickies.map((s) => {
      const old = s.tasks.find((t) => t.id === task.id);
      if (old === undefined) return s;
      return { ...s, doneCount: s.doneCount + isDone(task) - isDone(old), tasks: orderTasks(s.tasks.map((t) => (t === old ? { ...t, doneAt: task.doneAt } : t))) };
    }),
  };
}

/** Chỉ vá tên việc: câu trả lời sửa tên có thể mang `doneAt` cũ hơn bảng đang có. */
export function withTitle(board: BoardDto, taskId: number, title: string): BoardDto {
  return { ...board, stickies: board.stickies.map((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, title } : t)) })) };
}

/** Chỉ vá tên và màu: danh sách việc trong câu trả lời sửa sticky có thể cũ hơn bảng đang có. */
export function withStickyEdit(board: BoardDto, stickyId: number, name: string | null, color: number | null): BoardDto {
  return { ...board, stickies: board.stickies.map((s) => (s.id === stickyId ? { ...s, name, color } : s)) };
}

/** Gỡ việc cùng cả nhánh của nó. */
export function withoutTask(board: BoardDto, taskId: number): BoardDto {
  return withoutBranches({
    ...board,
    stickies: board.stickies.map((s) => {
      const old = s.tasks.find((t) => t.id === taskId);
      return old === undefined ? s : { ...s, doneCount: s.doneCount - isDone(old), tasks: s.tasks.filter((t) => t !== old) };
    }),
  });
}

export function withoutSticky(board: BoardDto, stickyId: number): BoardDto {
  return withoutBranches({ ...board, stickies: board.stickies.filter((s) => s.id !== stickyId) });
}

/** Dòng nhận focus sau khi xoá `deletedKey`: dòng kế có ⋯, không có thì dòng trước; `null` = về ô ghi nhanh. */
export function focusAfterDelete(rows: ReadonlyArray<{ readonly clientKey: string; readonly taskId: number | null }>, deletedKey: string): string | null {
  const at = rows.findIndex((r) => r.clientKey === deletedKey);
  const saved = (r: { readonly taskId: number | null }): boolean => r.taskId !== null;
  return (rows.slice(at + 1).find(saved) ?? rows.slice(0, Math.max(at, 0)).reverse().find(saved))?.clientKey ?? null;
}

/** Một lệnh đặt chỗ việc: vào sticky `stickyId`, ngay trước việc `beforeId`, `null` = cuối. */
export interface TaskPlacement {
  readonly taskId: number;
  readonly stickyId: number;
  readonly beforeId: number | null;
}

/**
 * Bảng sau khi đặt chỗ, cùng luật với server: tính lại `position` (không chỉ đảo mảng, vì các hàm xếp đọc `position`). Làm lại trên
 * bảng đã đặt cho cùng thứ tự. Thiếu việc, sticky đích hay mốc thì trả nguyên bảng.
 */
export function withPlacedTask(board: BoardDto, { taskId, stickyId, beforeId }: TaskPlacement): BoardDto {
  const task = board.stickies.flatMap((s) => s.tasks).find((t) => t.id === taskId);
  const target = board.stickies.find((s) => s.id === stickyId);
  if (task === undefined || target === undefined) return board;
  const rest = target.tasks.filter((t) => t.id !== taskId);
  const anchor = rest.find((t) => t.id === beforeId);
  if (beforeId !== null && anchor === undefined) return board;
  const position = anchor === undefined ? Math.max(0, ...rest.map((t) => t.position)) + 1 : anchor.position;
  const shifted = anchor === undefined ? rest : rest.map((t) => (t.position >= position ? { ...t, position: t.position + 1 } : t));
  const tasks = orderTasks([...shifted, { ...task, stickyId, position }]);
  const movedIn = !target.tasks.some((t) => t.id === taskId);
  return {
    ...board,
    stickies: board.stickies.map((s) => {
      if (s.id === stickyId) return { ...s, tasks, doneCount: s.doneCount + (movedIn ? isDone(task) : 0) };
      if (!s.tasks.some((t) => t.id === taskId)) return s;
      return { ...s, tasks: s.tasks.filter((t) => t.id !== taskId), doneCount: s.doneCount - isDone(task) };
    }),
  };
}

/** Bảng đọc lại đã đúng chỗ vừa xin chưa (dùng khi mất câu trả lời). */
export function isPlaced(board: BoardDto, { taskId, stickyId, beforeId }: TaskPlacement): boolean {
  const ids = [...(board.stickies.find((s) => s.id === stickyId)?.tasks ?? [])].sort(byPosition).map((t) => t.id);
  const at = ids.indexOf(taskId);
  if (at < 0) return false;
  return beforeId === null ? at === ids.length - 1 : ids[at + 1] === beforeId;
}

/** Một lệnh đặt chỗ sticky: ngay trước sticky `beforeId`, `null` = cuối. */
export interface StickyPlacement {
  readonly stickyId: number;
  readonly beforeId: number | null;
}

/** Cùng luật với server như `withPlacedTask`; thiếu sticky hay mốc thì trả nguyên bảng. */
export function withPlacedSticky(board: BoardDto, { stickyId, beforeId }: StickyPlacement): BoardDto {
  const sticky = board.stickies.find((s) => s.id === stickyId);
  const rest = board.stickies.filter((s) => s.id !== stickyId);
  const anchor = rest.find((s) => s.id === beforeId);
  if (sticky === undefined || (beforeId !== null && anchor === undefined)) return board;
  const position = anchor === undefined ? Math.max(0, ...rest.map((s) => s.position)) + 1 : anchor.position;
  const shifted = anchor === undefined ? rest : rest.map((s) => (s.position >= position ? { ...s, position: s.position + 1 } : s));
  return { ...board, stickies: [...shifted, { ...sticky, position }].sort(byPosition) };
}

export function isStickyPlaced(board: BoardDto, { stickyId, beforeId }: StickyPlacement): boolean {
  const ids = [...board.stickies].sort(byPosition).map((s) => s.id);
  const at = ids.indexOf(stickyId);
  if (at < 0) return false;
  return beforeId === null ? at === ids.length - 1 : ids[at + 1] === beforeId;
}

export interface ArrangeTargets {
  /** Chỗ đang đứng trong các việc chưa xong đã lưu (từ 0) và số việc đó. */
  readonly index: number;
  readonly count: number;
  /** Mốc của "Lên" và "Xuống"; `null` = không đi được. */
  readonly up: { readonly beforeId: number } | null;
  readonly down: { readonly beforeId: number | null } | null;
}

/**
 * Nút "Xong việc gốc" (158): sticky con có việc, mọi việc đã xong theo server, việc gốc chưa xong, và không còn gì chưa lưu: dòng đang lưu
 * hay chưa lưu (`waitingCount`), lần tick đang gửi (`ticking`), chữ ở ô ghi nhanh, ô sửa tên hay câu hỏi dán (`writing`).
 */
export function canFinish(card: { readonly rootDone: boolean; readonly progress: Progress; readonly waitingCount: number; readonly ticking: boolean; readonly writing: boolean }): boolean {
  const { rootDone, progress, waitingCount, ticking, writing } = card;
  return !rootDone && progress.total > 0 && progress.done === progress.total && waitingCount === 0 && !ticking && !writing;
}

/** `ids`: các việc chưa xong đã lưu (hay các sticky) theo thứ tự đang hiện. Lệnh nói đích ("trước M", "cuối") nên gửi lại không dời hai lần. */
export function arrangeTargets(ids: readonly number[], taskId: number): ArrangeTargets | null {
  const index = ids.indexOf(taskId);
  if (index < 0) return null;
  const previous = ids[index - 1];
  return {
    index,
    count: ids.length,
    up: previous === undefined ? null : { beforeId: previous },
    down: index === ids.length - 1 ? null : { beforeId: ids[index + 2] ?? null },
  };
}

/** Mốc của "Lên đầu" (162): trước cái đầu tiên đang hiện; `null` = đang đứng đầu, như "Lên". */
export function topTarget(ids: readonly number[], id: number): { readonly beforeId: number } | null {
  const [first] = ids;
  return first === undefined || first === id || !ids.includes(id) ? null : { beforeId: first };
}

/** Sticky nhận focus khi `goneId` mất khỏi bảng: cái kế còn lại, không có thì cái trước; `null` = bảng không còn cái nào. */
export function neighbourOf(before: readonly number[], after: readonly number[], goneId: number): number | null {
  const at = before.indexOf(goneId);
  if (at < 0) return null;
  const left = (id: number): boolean => after.includes(id);
  return before.slice(at + 1).find(left) ?? before.slice(0, at).reverse().find(left) ?? null;
}

/** Dòng chờ mà sticky của nó không còn trên bảng (bị xoá ở tab khác): hiện riêng để chữ không mất. */
export function orphanTasks(board: BoardDto, pending: readonly PendingTask[]): PendingTask[] {
  const stickies = new Set(board.stickies.map((s) => s.id));
  return pending.filter((p) => !stickies.has(p.stickyId));
}

export const clientKeysOf = (board: BoardDto): ReadonlySet<string> => new Set(board.stickies.flatMap((s) => s.tasks.map((t) => t.clientKey)));

/** Khoá của menu ⋯ đang mở: cả bảng mỗi lúc một menu. */
export const menuKeys = {
  /** Kèm sticky: việc vừa chuyển đi không mang theo menu đang mở. */
  task: (stickyId: number, clientKey: string): string => `task:${stickyId}:${clientKey}`,
  sticky: (stickyId: number): string => `sticky:${stickyId}`,
  /** Kèm ngày: sang ngày mới thì menu của dải cũ không tự mở lại. */
  today: (day: string, taskId: number): string => `today:${day}:${taskId}`,
  /** Mục của khu Ngày mai (194), cũng kèm ngày. */
  plan: (day: string, taskId: number): string => `plan:${day}:${taskId}`,
};

/** Sticky chứa menu đang mở; `null` = không mở, hoặc là menu của dải Hôm nay hay khu Ngày mai. */
export function menuStickyId(key: string | null): number | null {
  const [kind, id] = key?.split(":") ?? [];
  return kind === "sticky" || kind === "task" ? Number(id) : null;
}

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

/** Mốc xong tạm của việc vừa tick: đứng đầu phần "Đã xong", `rank` lớn hơn đứng trên. */
const justDone = (rank: number): string => `9999-12-31T23:59:59.${String(rank).padStart(6, "0")}Z`;

/** Các dòng của một sticky: dữ liệu server, ý định tick chưa trả lời, và hàng chờ ghi nhanh (sau việc chưa xong đã lưu). */
export function stickyView(
  sticky: Pick<StickyDto, "id" | "tasks" | "doneCount">,
  pending: readonly PendingTask[],
  intents: ReadonlyMap<number, boolean>,
  /** Id các việc vừa tick, tick sau cùng ở cuối; còn giữ khi còn lần gửi chưa xong. */
  recent: readonly number[] = [],
): StickyView {
  const tasks = orderTasks(
    sticky.tasks.map((task) => {
      const intent = intents.get(task.id);
      const done = intent ?? task.doneAt !== null;
      const rank = done ? recent.indexOf(task.id) : -1;
      // Mốc tạm theo thứ tự tick, kể cả việc đã lưu xong: giờ của server không được xen vào giữa các việc còn đang gửi.
      if (rank >= 0) return { ...task, doneAt: justDone(rank) };
      return intent === undefined ? task : { ...task, doneAt: intent ? (task.doneAt ?? justDone(0)) : null };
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

/** Dòng "Thử lại tất cả" gửi lại, theo thứ tự đang hiện. Dòng đã lưu rồi bị xoá chỉ bỏ được, không gửi lại. */
export const retryableKeys = (view: Pick<StickyView, "open">): string[] =>
  view.open.filter((r) => r.state === "unsaved" && r.reason !== "task_deleted").map((r) => r.clientKey);

/** Số việc đã xong hiện khi gập và khi mở; 20 là số server trả cho mỗi sticky. */
const DONE_COLLAPSED = 3;
const DONE_EXPANDED = 20;

export interface DoneSection {
  readonly rows: readonly TaskRowView[];
  readonly canToggle: boolean;
  /** Số việc xong cũ hơn không hiện được, chỉ nói khi đã mở. */
  readonly older: number;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * `keep`: khoá các dòng không bao giờ bị gập: đang sửa (gỡ dòng là mất chữ đang gõ), và việc gốc có sticky con đang hiện ("Từ: …" phải dẫn
 * tới được). `keepExpanded`: chỉ giữ khi đã mở "Đã xong": mọi việc gốc, để còn đường lấy lại sticky con đã ẩn (158).
 */
export function doneSection(view: Pick<StickyView, "done" | "doneCount">, expanded: boolean, keep: ReadonlySet<string> = NONE, keepExpanded: ReadonlySet<string> = NONE): DoneSection {
  const limit = expanded ? DONE_EXPANDED : DONE_COLLAPSED;
  const rows = view.done.filter((row, index) => index < limit || keep.has(row.clientKey) || (expanded && keepExpanded.has(row.clientKey)));
  return { rows, canToggle: view.doneCount > DONE_COLLAPSED, older: expanded ? Math.max(view.doneCount - rows.length, 0) : 0 };
}

/**
 * Dòng đang sửa mà bảng không còn trả về (việc xong cũ bị cắt khỏi 20 việc gần nhất, hay bị xoá ở nơi khác): giữ bằng bản chụp lúc mở ô,
 * để chữ đang gõ không mất im lặng. Bị xoá thật thì lúc lưu server trả 404 và người dùng được báo.
 */
export function holdEditing(view: StickyView, editing: ReadonlyMap<string, TaskRowView>): StickyView {
  const shown = new Set([...view.open, ...view.done].map((r) => r.clientKey));
  const missing = [...editing.values()].filter((r) => !shown.has(r.clientKey));
  if (missing.length === 0) return view;
  return {
    ...view,
    open: [...view.open, ...missing.filter((r) => r.state !== "done")],
    done: [...view.done, ...missing.filter((r) => r.state === "done")],
  };
}

/**
 * Đóng ô sửa mà không gửi: chữ bằng tên lúc mở (tab khác có thể vừa đổi, gửi tên cũ sẽ ghi đè) hoặc tên đang có. Đã gửi một lần
 * thì luôn gửi: sau kết quả lỗi hay chưa rõ, server có thể đang giữ tên khác.
 */
export const skipRename = (text: string, opened: string, current: string, sent: boolean): boolean => !sent && (text === opened || text === current);

/** Số ký tự giữ lại của mỗi tên trong "Chuyển sang…". */
const TARGET_NAME_MAX = 40;

/** Số ký tự giữ lại của tên trong các câu của 158 ở khay và cạnh nút; tên đủ ở `title`. */
export const NOTICE_NAME_MAX = 60;

export const cutName = (name: string, max: number): string => ([...name].length > max ? `${[...name].slice(0, max).join("")}…` : name);

/** Chữ của một đích trong "Chuyển sang…": sticky con kèm sticky chứa việc gốc, để phân biệt tên trùng (157). */
export function targetLabel(sticky: { readonly name: string; readonly from: { readonly stickyName: string } | null }): string {
  const cut = (name: string): string => cutName(name, TARGET_NAME_MAX);
  return sticky.from === null ? cut(sticky.name) : todoCopy.targetFrom(cut(sticky.name), cut(sticky.from.stickyName));
}
