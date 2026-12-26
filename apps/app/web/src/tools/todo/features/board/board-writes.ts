import { patchSticky, patchTask, postSticky, putDoing, putDue, putImportant, putStickyDeleted, putStickyPlace, putTaskChild, putTaskDeleted, putTaskPlace, putTodayItem, putTodayPlace, type BoardDto, type LayoutCommand, type Spot, type StickyDto, type StickySpot, type WriteResult } from "./api.ts";
import { childFailed, closedHolder } from "./board-changes.ts";
import { boardTree, closedStickies, type Branch } from "./board-tree.ts";
import { cutName, isPlaced, isStickyPlaced, NOTICE_NAME_MAX, withoutSticky, withoutTask, withOpenedChild, withPlacedSticky, withPlacedTask, withStickyEdit, withTitle, type StickyPlacement, type TaskPlacement } from "./board-logic.ts";
import { cachedBoard, announce, arrangeStore, dockStore, IDLE_ARRANGE, patchCached, reloadBoard, rereadBoard, spotQueue, taskGone, tickQueue, type ArrangeCommand } from "./board-stores.ts";
import { todoCopy } from "./copy.ts";
import type { Deleted, DockMessage, HiddenRoot } from "./dock-store.ts";
import { fullDay, isDoingSet, isImportantSet, withDoing, withDue, withImportant, type DoingChoice, type ImportantChoice } from "./signal-logic.ts";
import type { LayoutOutcome } from "./spot-sender.ts";
import type { TickTarget } from "./tick-sender.ts";
import { dayLabel, isTodayChosen, isTodayPlaced, listOf, withPlacedToday, withTodayChoice, type TodayChoice, type TodayPlacement } from "./today-logic.ts";

/**
 * Các lệnh sửa, xoá, hoàn tác của bảng việc (146). Không hiện gì trước khi server trả lời; xong thì vá cache rồi tải lại. Đổi người giữa chừng thì bỏ
 * kết quả (`dropped`). Kết quả lỗi hay chưa rõ luôn tải lại bảng trước khi người dùng thao tác tiếp.
 */

/** Trả `true` khi phiên chủ bảng đã đổi kể từ lúc gọi. */
function session(): () => boolean {
  const epoch = dockStore.epoch();
  return () => dockStore.epoch() !== epoch;
}

/**
 * Bắt đầu một lệnh đóng, chuyển, hoàn tác (158): bỏ câu lỗi cũ, kể cả câu "Hiện lại" đang ghi lỗi, để lần này thành công thì khay nói được
 * và không còn ghi lỗi cũ.
 */
function clearOldErrors(): void {
  dockStore.clearErrors();
  if (childFailed(dockStore.snapshot().notice, tickQueue.snapshot().errors)) dockStore.dropChild();
}

/** Tick. Còn việc con chưa xong (theo trạng thái server đã xác nhận) thì không gửi gì, chỉ nói còn mấy việc (157). */
export function tickTask(target: TickTarget, done: boolean, openChildren: number, closes = false): void {
  if (done && openChildren > 0) return dockStore.inform(todoCopy.tickLocked(target.title, openChildren));
  // `closes`: việc gốc, tick xong thì sticky con ẩn (158).
  if (done && closes) clearOldErrors();
  tickQueue.set(target, done);
}

/** "Xong việc gốc" (158): cùng lệnh với ô tick, nhưng bấm lại thì bỏ câu lỗi cũ của chính việc này trước. */
export function finishRoot(target: TickTarget, openChildren: number): void {
  tickQueue.forget(target.taskId);
  tickTask({ ...target, origin: "finish" }, true, openChildren, true);
}

/** Bấm tiến độ lúc sticky con đang ẩn (158): nói vì sao, kèm "Hiện lại". Không đổi gì trên bảng. */
export function whyHidden(root: HiddenRoot): void {
  tickQueue.forget(root.taskId);
  dockStore.child(root, todoCopy.whyHidden(cutName(root.title, NOTICE_NAME_MAX)));
}

export type RenameOutcome = "saved" | "failed" | "gone" | "dropped";

export async function renameTask(taskId: number, title: string): Promise<RenameOutcome> {
  const changed = session();
  const res = await patchTask(taskId, title);
  if (changed()) return "dropped";
  if (res.kind === "ok") {
    await patchCached((board) => withTitle(board, taskId, res.data.title));
    reloadBoard();
    return "saved";
  }
  if (res.kind === "http" && res.status === 404) {
    await taskGone(taskId);
    tickQueue.forget(taskId);
    reloadBoard();
    return "gone";
  }
  reloadBoard();
  return "failed";
}

/** `gone`: sticky đã bị xoá ở nơi khác, đã gỡ khỏi bảng; form đi theo sticky. */
export type EditStickyOutcome = { readonly kind: "saved" } | { readonly kind: "gone" } | { readonly kind: "failed"; readonly code: string } | { readonly kind: "dropped" };

export async function editSticky(stickyId: number, body: { readonly name: string; readonly color: number }): Promise<EditStickyOutcome> {
  const changed = session();
  const res = await patchSticky(stickyId, body);
  if (changed()) return { kind: "dropped" };
  if (res.kind === "ok") {
    await patchCached((board) => withStickyEdit(board, stickyId, res.data.name, res.data.color));
    reloadBoard();
    return { kind: "saved" };
  }
  if (res.kind === "http" && res.status === 404) {
    dockStore.report(todoCopy.stickyGone);
    await patchCached((board) => withoutSticky(board, stickyId));
    reloadBoard();
    return { kind: "gone" };
  }
  reloadBoard();
  return { kind: "failed", code: res.kind === "http" ? res.code : "" };
}

const hasTask = (board: BoardDto, taskId: number): boolean => board.stickies.some((s) => s.tasks.some((t) => t.id === taskId));
const hasSticky = (board: BoardDto, stickyId: number): boolean => board.stickies.some((s) => s.id === stickyId);
const onBoard = (board: BoardDto, item: Deleted): boolean => (item.kind === "task" ? hasTask(board, item.id) : hasSticky(board, item.id));

/** Khoá của lệnh xoá đang gửi: bấm lần nữa thì bỏ qua. */
const deleting = new Set<string>();

/**
 * Xoá mềm. Trả `true` khi thứ đó không còn trên bảng nữa. Mất câu trả lời mà đọc lại bảng không còn thấy thì coi là đã xoá, vẫn cho
 * hoàn tác.
 */
async function remove(
  item: Deleted,
  send: () => Promise<WriteResult<unknown>>,
  failed: string,
  drop: () => Promise<void>,
  branch?: Branch,
): Promise<boolean> {
  const key = `${item.kind}:${item.id}`;
  if (deleting.has(key)) return false;
  deleting.add(key);
  try {
    const changed = session();
    dockStore.report(null);
    dockStore.removing(item, branch);
    const res = await send();
    if (changed()) return false;
    if (res.kind === "http" && res.status === 404) {
      // Đã bị xoá ở nơi khác: việc thì báo cho biết, sticky thì chỉ cần biến mất; không có mục hoàn tác cho lần xoá không phải của mình.
      if (item.kind === "task") await taskGone(item.id);
      else await drop();
      if (item.kind === "task") tickQueue.forget(item.id);
      reloadBoard();
      return true;
    }
    let done = res.kind === "ok";
    if (res.kind === "unclear") {
      const board = await rereadBoard();
      if (changed()) return false;
      done = board !== null && !onBoard(board, item);
    }
    if (done) {
      await drop();
      if (changed()) return false;
      if (item.kind === "task") tickQueue.forget(item.id);
      dockStore.deleted(item);
    } else {
      dockStore.kept(item);
      dockStore.report(failed);
    }
    reloadBoard();
    return done;
  } finally {
    deleting.delete(key);
  }
}

/** `branch`: nhánh đi cùng (157), để khay nói số việc và để không báo lỗi cho lần tick của việc trong đó. */
export const deleteTask = ({ taskId, title, branch, inChild }: { readonly taskId: number; readonly title: string; readonly branch?: Branch; readonly inChild?: boolean }): Promise<boolean> =>
  remove(
    { kind: "task", id: taskId, title, ...(branch?.open ? { openBelow: branch.open } : {}), ...(inChild ? { inChild } : {}) },
    () => putTaskDeleted(taskId, true),
    todoCopy.deleteTaskFailed(title),
    () => patchCached((board) => withoutTask(board, taskId)),
    branch,
  );

/** `openCount`: việc chưa xong của sticky; việc trong các nhánh bên dưới cộng thêm vào. */
export const deleteSticky = ({
  stickyId,
  name,
  openCount,
  branch,
  inChild,
}: {
  readonly stickyId: number;
  readonly name: string;
  readonly openCount: number;
  readonly branch?: Branch;
  readonly inChild?: boolean;
}): Promise<boolean> =>
  remove(
    { kind: "sticky", id: stickyId, name, openCount: openCount + (branch?.open ?? 0), ...(inChild ? { inChild } : {}) },
    () => putStickyDeleted(stickyId, true),
    todoCopy.deleteStickyFailed(name),
    () => patchCached((board) => withoutSticky(board, stickyId)),
    branch,
  );

function undoMessage(item: Deleted, code: string): string {
  if (code === "sticky_deleted") return todoCopy.undoStickyGone;
  if (code === "sticky_limit") return todoCopy.undoStickyLimit;
  if (code === "sticky_name_taken" && item.kind === "sticky") return todoCopy.undoNameTaken(item.name);
  if (code === "parent_deleted") return todoCopy.undoParentGone;
  if (code === "child_sticky_exists" && item.kind === "sticky") return todoCopy.undoChildExists(item.name);
  return todoCopy.undoFailed;
}

/**
 * Câu cho thứ vừa lấy lại mà rơi vào sticky con đang ẩn (158), đọc từ bảng sau khi lấy; `null` = nó đang thấy được (kể cả sticky đã đóng còn
 * hiện vì đang giữ chữ).
 */
function restoredHiddenMessage(board: BoardDto, item: Deleted): DockMessage | null {
  const holder = closedHolder(boardTree(board), item);
  if (holder === null || holder.from === null || document.querySelector(`[data-sticky-id="${holder.id}"]`) !== null) return null;
  const root = { taskId: holder.from.taskId, stickyId: holder.from.stickyId, title: holder.name };
  const full = item.kind === "task" ? item.title : holder.name;
  const cut = cutName(full, NOTICE_NAME_MAX);
  return { kind: "child", root, full, text: item.kind === "task" ? todoCopy.restoredInHidden(cut) : todoCopy.restoredHidden(cut) };
}

/** Đời phiên của lượt hoàn tác đang gửi: đăng xuất hay đổi người là người sau bấm được ngay. */
let undoing: number | null = null;

/** Lấy lại lần xoá mới nhất. Không được thì mục ở lại, kèm câu nói rõ cách gỡ. */
export async function undoDelete(): Promise<void> {
  const item = dockStore.snapshot().undo.at(-1);
  const epoch = dockStore.epoch();
  if (item === undefined || undoing === epoch) return;
  undoing = epoch;
  try {
    clearOldErrors();
    const changed = session();
    const reopens = dockStore.reopens();
    const res = await (item.kind === "task" ? putTaskDeleted(item.id, false) : putStickyDeleted(item.id, false));
    if (changed()) return;
    let done = res.kind === "ok";
    if (res.kind === "unclear") {
      const board = await rereadBoard();
      if (changed()) return;
      done = board !== null && onBoard(board, item);
    }
    if (done) {
      const text = item.kind === "task" ? todoCopy.restoredTask(item.title) : todoCopy.restoredSticky(item.name);
      let message: DockMessage = { kind: "restored", text };
      if (item.inChild) {
        const board = await rereadBoard();
        if (changed()) return;
        if (board !== null) message = restoredHiddenMessage(board, item) ?? message;
      }
      // Lấy lại làm việc gốc tự mở lại (158): câu đó thắng "Đã lấy lại…".
      dockStore.restored(item, dockStore.reopens() === reopens ? message : null);
      // Khay chỉ nói về mục cuối: mục này đã bị đẩy xuống thì không gán lỗi của nó cho mục khác.
    } else if (dockStore.snapshot().undo.at(-1) === item) dockStore.undoFailed(undoMessage(item, res.kind === "http" ? res.code : ""));
    reloadBoard();
  } finally {
    if (undoing === epoch) undoing = null;
  }
}

/**
 * Gửi một lệnh đặt chỗ (146). Đang có lệnh thì bỏ qua. Trả `true` khi thứ đó đã ở đúng chỗ. Lỗi thì bỏ lệnh (màn tự về thứ tự trước lần
 * bấm, kể cả khi không tải lại được); mất câu trả lời thì đọc lại bảng, thấy đã đúng chỗ là xong.
 */
async function place(
  command: ArrangeCommand,
  announcement: string,
  io: {
    readonly send: () => Promise<WriteResult<unknown>>;
    readonly apply: (board: BoardDto) => BoardDto;
    readonly placed: (board: BoardDto) => boolean;
    /** Lý do đọc ra từ chính bảng đọc lại (đã sang ngày khác); `""` = không có. */
    readonly stale?: (board: BoardDto) => string;
    /** Báo lý do theo mã trả lời (`""` = lỗi không rõ). */
    readonly refused: (code: string) => Promise<void>;
  },
): Promise<boolean> {
  if (arrangeStore.get().pending !== null) return false;
  const changed = session();
  dockStore.clearError();
  arrangeStore.set({ pending: command, announcement });
  const res = await io.send();
  if (changed()) return false;
  let done = res.kind === "ok";
  let code = res.kind === "http" ? res.code : "";
  if (done) await patchCached(io.apply);
  if (res.kind === "unclear") {
    const board = await rereadBoard();
    if (changed()) return false;
    if (board !== null) code = io.stale?.(board) ?? "";
    if (board !== null && code === "" && io.placed(board)) {
      done = true;
      await patchCached(io.apply);
    }
  }
  if (!done) await io.refused(code);
  // Vá cache và báo lý do đều có chờ: đổi người trong lúc đó thì không ghi gì vào store của người mới.
  if (changed()) return false;
  arrangeStore.set(done ? { pending: null, announcement } : IDLE_ARRANGE);
  reloadBoard();
  return done;
}

/** `gone`: việc đã bị xoá ở nơi khác, đã gỡ khỏi bảng. */
type PlaceOutcome = "done" | "gone" | "failed";

async function placeTask(command: TaskPlacement & { readonly move: boolean }, announcement: string, messages: { readonly failed: string; readonly full: string }): Promise<PlaceOutcome> {
  const { taskId, stickyId, beforeId } = command;
  let gone = false;
  const done = await place({ ...command, kind: "task" }, announcement, {
    send: () => putTaskPlace(taskId, { stickyId, beforeId }),
    apply: (board) => withPlacedTask(board, command),
    placed: (board) => isPlaced(board, command),
    async refused(code) {
      if (code === "task_not_found") {
        gone = true;
        await taskGone(taskId);
        tickQueue.forget(taskId);
      } else if (code === "place_changed" || code === "own_branch" || code === "sticky_not_found") dockStore.report(todoCopy.placeChanged);
      else dockStore.report(code === "task_limit" ? messages.full : messages.failed);
    },
  });
  return done ? "done" : gone ? "gone" : "failed";
}

/** "Lên", "Xuống": đổi chỗ trong cùng sticky, màn đổi ngay. Trả `true` khi việc không còn trên bảng (dòng biến mất). */
export async function reorderTask(command: TaskPlacement, announcement: string): Promise<boolean> {
  const { taskId, stickyId, beforeId } = command;
  return (await placeTask({ taskId, stickyId, beforeId, move: false }, announcement, { failed: todoCopy.arrangeFailed, full: todoCopy.arrangeFailed })) === "gone";
}

/** "Chuyển sang…": xuống cuối sticky đích. Trả `true` khi việc rời sticky nguồn (chuyển xong, hoặc đã bị xoá ở nơi khác). */
export async function moveTask(command: { readonly taskId: number; readonly stickyId: number; readonly title: string; readonly stickyName: string }): Promise<boolean> {
  const { taskId, stickyId, title, stickyName } = command;
  const changed = session();
  if (arrangeStore.get().pending === null) clearOldErrors();
  const reopens = dockStore.reopens();
  const outcome = await placeTask({ taskId, stickyId, beforeId: null, move: true }, "", {
    failed: todoCopy.moveFailed(title),
    full: todoCopy.targetFull(stickyName),
  });
  if (changed()) return false;
  // Chuyển làm việc gốc tự mở lại (158): câu đó thắng "Đã chuyển…".
  if (outcome === "done" && dockStore.reopens() === reopens) dockStore.inform(todoCopy.moved(title, stickyName));
  return outcome !== "failed";
}

/** "Lên trước", "Xuống sau": màn đổi ngay. */
export async function reorderSticky(command: StickyPlacement, announcement: string): Promise<void> {
  const { stickyId, beforeId } = command;
  await place({ kind: "sticky", stickyId, beforeId }, announcement, {
    send: () => putStickyPlace(stickyId, beforeId),
    apply: (board) => withPlacedSticky(board, command),
    placed: (board) => isStickyPlaced(board, command),
    async refused(code) {
      if (code === "sticky_not_found") {
        dockStore.report(todoCopy.stickyGone);
        await patchCached((board) => withoutSticky(board, stickyId));
      } else dockStore.report(code === "place_changed" ? todoCopy.placeChanged : todoCopy.arrangeFailed);
    },
  });
}

const staleDay = (day: string) => (board: BoardDto): string => (listOf(board, day) === null ? "day_changed" : "");

/**
 * Câu lỗi nói đúng chỗ người dùng vừa bấm: "Hôm nay", hay thứ và ngày của kế hoạch (194). Gọi lúc phát lệnh: sau đó bảng có thể đã sang
 * ngày, mà nút đã bấm thì vẫn ghi ngày cũ.
 */
function todayMessages(day: string): { readonly failed: string; readonly limit: string } {
  if (cachedBoard()?.plan.day !== day) return { failed: todoCopy.todayFailed, limit: todoCopy.todayLimit };
  const label = dayLabel(day);
  return { failed: todoCopy.planFailed(label), limit: todoCopy.planLimit(label) };
}

function todayRefused(code: string, messages: ReturnType<typeof todayMessages>): void {
  if (code === "day_changed") dockStore.report(todoCopy.newDay);
  else if (code === "today_limit") dockStore.report(messages.limit);
  else if (code === "today_item_not_found" || code === "place_changed") dockStore.report(todoCopy.placeChanged);
  else dockStore.report(messages.failed);
}

/** Đưa vào hoặc bỏ khỏi Hôm nay (147) hay Kế hoạch ngày mai (194), theo `day`: màn đổi ngay, lỗi thì về như cũ. `false` = chưa làm được (hoặc đang có lệnh khác). */
export function chooseForToday({ day, taskId, chosen }: TodayChoice, announcement = ""): Promise<boolean> {
  const command = { day, taskId, chosen };
  const messages = todayMessages(day);
  return place({ ...command, kind: "today-item" }, announcement, {
    send: () => putTodayItem({ day, item: { kind: "task", id: taskId }, chosen }),
    apply: (board) => withTodayChoice(board, command),
    placed: (board) => isTodayChosen(board, command),
    stale: staleDay(day),
    async refused(code) {
      if (code !== "task_not_found") return todayRefused(code, messages);
      await taskGone(taskId);
      tickQueue.forget(taskId);
    },
  });
}

/** "Lên", "Xuống" trong dải (147) và khu Ngày mai (194). */
export function placeTodayItem({ day, taskId, beforeId }: TodayPlacement, announcement: string): Promise<boolean> {
  const command = { day, taskId, beforeId };
  const messages = todayMessages(day);
  return place({ ...command, kind: "today-place" }, announcement, {
    send: () => putTodayPlace({ day, item: { kind: "task", id: taskId }, before: beforeId === null ? null : { kind: "task", id: beforeId } }),
    apply: (board) => withPlacedToday(board, command),
    placed: (board) => isTodayPlaced(board, command),
    stale: staleDay(day),
    async refused(code) {
      todayRefused(code, messages);
    },
  });
}

/**
 * Mở sticky con (157). Không vẽ trước (chưa có id và chỗ đứng): gửi rồi đọc lại bảng. Trả id sticky con khi bảng đã có nó, để đưa con trỏ tới;
 * `gone` = việc đã bị xoá ở nơi khác, đã gỡ khỏi bảng; `null` = không mở được (đã báo lý do), hoặc đang có lệnh khác. Mất câu trả lời mà
 * đọc lại thấy sticky con thì là mở xong.
 */
export async function openChild(taskId: number, title: string, spot?: Spot): Promise<number | "gone" | null> {
  if (arrangeStore.get().pending !== null) return null;
  const changed = session();
  dockStore.clearError();
  arrangeStore.set({ pending: { kind: "child", taskId }, announcement: "" });
  // Lệnh sang tự do chưa xong: gửi trước nó thì server còn thấy lưới và bỏ `spot` (159). Nó lỗi thì mở không kèm chỗ.
  const pending = spot === undefined ? null : spotQueue.pendingLayout();
  const unsaved = pending !== null && !(await pending);
  if (changed()) return null;
  const res = await putTaskChild(taskId, unsaved ? undefined : spot);
  if (changed()) return null;
  const read = res.kind === "http" ? null : await rereadBoard();
  if (changed()) return null;
  const child = read?.stickies.find((s) => s.parent?.id === taskId) ?? (res.kind === "ok" ? res.data : undefined);
  let outcome: number | "gone" | null = child?.id ?? null;
  // Bảng cũ: việc đã đóng ở nơi khác thì server trả sticky con đang có (158). Báo như `task_done`; không vá vào cache còn cũ (sticky con sẽ
  // hiện rồi ẩn ngay, câu "đã ẩn" đè mất lý do) và không nhớ chỗ đặt con trỏ.
  if (child !== undefined && read !== null && closedStickies(boardTree(read)).has(child.id)) {
    outcome = null;
    dockStore.report(todoCopy.openChildDone);
  } else if (child !== undefined) await patchCached((board) => withOpenedChild(board, child, read?.stickies ?? []));
  else {
    const code = res.kind === "http" ? res.code : "";
    if (code === "task_not_found") {
      outcome = "gone";
      await taskGone(taskId);
      tickQueue.forget(taskId);
    } else dockStore.report(code === "task_done" ? todoCopy.openChildDone : todoCopy.openChildFailed(title));
  }
  if (changed()) return null;
  arrangeStore.set(IDLE_ARRANGE);
  reloadBoard();
  return outcome;
}

/** Tạo sticky (145). Có `spot` mà lệnh sang tự do chưa xong thì chờ nó, như `openChild`; nó lỗi thì tạo không kèm chỗ (159). */
export async function createSticky(body: Parameters<typeof postSticky>[0]): Promise<WriteResult<StickyDto>> {
  const pending = body.spot === undefined ? null : spotQueue.pendingLayout();
  if (pending === null) return postSticky(body);
  const changed = session();
  const saved = await pending;
  // Đổi người trong lúc chờ: không tạo gì cho người sau.
  if (changed()) return { kind: "unclear" };
  const { spot, ...rest } = body;
  return postSticky(saved ? body : rest);
}

/** "Hiện lại" (158): bỏ tick việc gốc, sau khi bỏ câu lỗi cũ. */
export function showRoot(target: TickTarget): void {
  tickQueue.forget(target.taskId);
  clearOldErrors();
  tickTask({ ...target, origin: "show" }, false, 0);
}

/** Dời một sticky trên bảng tự do (159): hiện ngay, gửi qua hàng lệnh riêng nên không bị lệnh khác đang gửi chặn. */
export function moveSticky(stickyId: number, name: string, spot: Spot, announcement = ""): void {
  dockStore.clearError();
  if (announcement !== "") announce(announcement);
  spotQueue.move({ stickyId, name, spot });
}

/**
 * Đổi kiểu bảng (159). Kiểu mới hiện ngay; lỗi thì về như cũ. `failed`: câu báo khi lỗi (bảng đổi ở nơi khác thì dùng câu chung); `done`: câu báo
 * khi server đã lưu.
 */
export async function switchLayout(command: LayoutCommand, { failed, done }: { readonly failed: string; readonly done?: string }): Promise<LayoutOutcome> {
  dockStore.clearError();
  const outcome = await spotQueue.setLayout(command);
  if (outcome === "ok") {
    if (done !== undefined) dockStore.inform(done);
  } else if (outcome !== "dropped") dockStore.report(outcome === "changed" ? todoCopy.placeChanged : failed);
  return outcome;
}

/** Lần kéo từ lưới (159). `saved`: cách xếp nó thay; có thì sau khi server lưu khay cho lấy lại. */
export async function arrangeFromGrid(spots: readonly StickySpot[], saved: readonly StickySpot[], failed: string): Promise<void> {
  dockStore.clearErrors();
  dockStore.dropReplaced();
  const token = dockStore.layoutToken();
  if ((await switchLayout({ layout: "free", spots }, { failed })) === "ok" && saved.length > 0) dockStore.replaced(todoCopy.layoutReplaced, saved, token);
}

/** Đời phiên của lượt lấy lại đang gửi: bấm lần nữa thì bỏ qua. */
let restoring: number | null = null;

/**
 * "Lấy lại cách xếp cũ": về lưới rồi sang tự do với chỗ đã giữ, hai lệnh vào hàng cùng lúc nên lệnh sau chỉ chạy khi lệnh trước xong, và bảng
 * không nháy về lưới ở giữa. `true` = câu kèm nút đã mất (xong, hay bảng đổi ở nơi khác).
 */
export async function restoreLayout(): Promise<boolean> {
  const notice = dockStore.snapshot().notice;
  const epoch = dockStore.epoch();
  if (notice?.kind !== "replaced" || restoring === epoch) return false;
  restoring = epoch;
  const token = dockStore.layoutToken();
  const { spots } = notice;
  dockStore.clearError();
  let gridDone = notice.gridDone;
  /** Người dùng chưa đổi kiểu bảng trong lúc chờ thì câu thành lỗi, nút còn đó. */
  const failed = (): false => {
    if (token === dockStore.layoutToken()) dockStore.replacedFailed(todoCopy.restoreFailed, spots, gridDone);
    return false;
  };
  try {
    const grid = gridDone ? null : spotQueue.setLayout({ layout: "grid" });
    const free = spotQueue.setLayout({ layout: "free", spots });
    if (grid !== null) {
      const outcome = await grid;
      if (outcome === "dropped") return false;
      if (outcome !== "ok") return failed();
      gridDone = true;
    }
    const outcome = await free;
    if (outcome === "dropped") return false;
    if (outcome === "failed") return failed();
    if (outcome === "changed") {
      dockStore.report(todoCopy.placeChanged);
      return true;
    }
    if (token === dockStore.layoutToken()) dockStore.dropReplaced();
    announce(todoCopy.layoutRestored);
    return true;
  } finally {
    if (restoring === epoch) restoring = null;
  }
}

/** Cờ hay nhãn của một việc: chữ hiện ngay, lỗi thì tự về như cũ kể cả khi không tải lại được bảng. */
function mark(
  command: Extract<ArrangeCommand, { kind: "important" | "doing" }>,
  announcement: string,
  title: string,
  io: Pick<Parameters<typeof place>[2], "send" | "apply" | "placed">,
): Promise<boolean> {
  const { taskId } = command;
  return place(command, announcement, {
    ...io,
    async refused(code) {
      if (code !== "task_not_found") return dockStore.report(code === "task_done" ? todoCopy.markTaskDone : todoCopy.markFailed(title));
      await taskGone(taskId);
      tickQueue.forget(taskId);
    },
  });
}

/** Đánh dấu hoặc bỏ Quan trọng (150a). */
export function chooseImportant({ taskId, important }: ImportantChoice, title: string): Promise<boolean> {
  const command = { taskId, important };
  return mark({ ...command, kind: "important" }, important ? todoCopy.marked(title) : todoCopy.unmarked(title), title, {
    send: () => putImportant(taskId, important),
    apply: (board) => withImportant(board, taskId, important),
    placed: (board) => isImportantSet(board, command),
  });
}

/** Đánh dấu hoặc bỏ Đang làm (195). */
export function chooseDoing({ taskId, doing }: DoingChoice, title: string): Promise<boolean> {
  const command = { taskId, doing };
  return mark({ ...command, kind: "doing" }, doing ? todoCopy.markedDoing(title) : todoCopy.unmarkedDoing(title), title, {
    send: () => putDoing(taskId, doing),
    apply: (board) => withDoing(board, taskId, doing),
    placed: (board) => isDoingSet(board, command),
  });
}

/** `gone`: việc không còn trên bảng, đã gỡ; `done`: việc đã xong ở nơi khác. */
export type DueOutcome = "saved" | "failed" | "done" | "gone" | "dropped";

/**
 * Đặt, đổi hoặc bỏ (`null`) hạn (150a), theo mẫu `renameTask`: chờ server rồi ô mới đóng. Mất câu trả lời thì coi là chưa lưu; bấm lại
 * cho đúng kết quả vì server nhận lại cùng giá trị.
 */
export async function saveDue(taskId: number, title: string, due: string | null): Promise<DueOutcome> {
  const changed = session();
  dockStore.clearError();
  const res = await putDue(taskId, due);
  if (changed()) return "dropped";
  if (res.kind === "ok") {
    await patchCached((board) => withDue(board, taskId, due));
    announce(due === null ? todoCopy.dueCleared(title) : todoCopy.dueSaved(title, fullDay(due)));
    reloadBoard();
    return "saved";
  }
  if (res.kind === "http" && res.status === 404) {
    await taskGone(taskId);
    tickQueue.forget(taskId);
    reloadBoard();
    return "gone";
  }
  reloadBoard();
  return res.kind === "http" && res.code === "task_done" ? "done" : "failed";
}
