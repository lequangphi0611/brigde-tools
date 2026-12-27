import type { BoardDto, TaskDto, TodayListDto, TodayRefDto } from "./api.ts";
import { arrangeTargets, topTarget } from "./board-logic.ts";
import { boardTree, openOf, progressOf, type ShownSticky } from "./board-tree.ts";
import { todoCopy } from "./copy.ts";

/** Luật của dải "Hôm nay" (147). Thuần: mọi thứ suy ra từ bảng và các lần tick chưa trả lời, không giữ trạng thái riêng. */

/** Số việc chưa xong nên giữ; quá thì dải nhắc. */
const REMINDER_ABOVE = 3;
/** Dải đủ chừng này mục (kể cả đã xong) thì danh sách việc hôm trước gập còn dòng tiêu đề. */
const PREVIOUS_FOLDS_AT = 3;

const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"] as const;

const DAY_MS = 86_400_000;

/** Mốc UTC của chuỗi ngày server: thứ và ngày không phụ thuộc múi giờ trình duyệt. */
const utcOf = (day: string): number => Date.parse(`${day}T00:00:00Z`);

/** "Thứ Ba 01/12". */
export function dayLabel(day: string): string {
  const [, month, date] = day.split("-");
  return `${WEEKDAYS[new Date(utcOf(day)).getUTCDay()]!} ${date}/${month}`;
}

export function previousTitle(today: string, previous: string, count: number): string {
  const yesterday = utcOf(today) - utcOf(previous) === DAY_MS;
  return yesterday ? todoCopy.yesterdayLeft(count) : todoCopy.dayLeft(dayLabel(previous), count);
}

export interface TodayRowView {
  readonly taskId: number;
  readonly stickyId: number;
  readonly title: string;
  readonly stickyName: string;
  readonly color: number;
  readonly done: boolean;
  /** Số việc con chưa xong (157): khác 0 thì việc chưa tick được. */
  readonly openChildren: number;
  /** Số thứ tự trong các việc chưa xong; `null` = đã xong. */
  readonly rank: number | null;
}

export interface TodayView {
  readonly day: string;
  /** Việc chưa xong theo thứ tự đã lưu, rồi việc đã xong. */
  readonly items: readonly TodayRowView[];
  /** Số việc chưa xong khi quá ba; `null` = không nhắc. */
  readonly reminder: number | null;
  /** Việc hôm trước còn chọn lại được; `null` = không vẽ. */
  readonly previous: {
    readonly day: string;
    readonly rows: readonly TodayRowView[];
    /** Dải đã đủ mục: chỉ còn dòng tiêu đề, bấm mới mở danh sách. */
    readonly foldable: boolean;
  } | null;
}

/** Đổi tham chiếu thành dòng để vẽ (chưa đánh số). Tham chiếu không còn thấy trên bảng thì bỏ qua. */
function rowReader(board: BoardDto, intents: ReadonlyMap<number, boolean>): (refs: readonly TodayRefDto[]) => TodayRowView[] {
  const tree = boardTree(board);
  const tasks = new Map<number, { readonly task: TaskDto; readonly sticky: ShownSticky }>(
    tree.stickies.flatMap((sticky) => sticky.tasks.map((task) => [task.id, { task, sticky }] as const)),
  );
  return (refs) =>
    refs.flatMap(({ id }) => {
      const found = tasks.get(id);
      if (found === undefined) return [];
      const { task, sticky } = found;
      const child = tree.childOf.get(id);
      const openChildren = openOf(child === undefined ? null : progressOf(child));
      return [{ taskId: id, stickyId: sticky.id, title: task.title, stickyName: sticky.name, color: sticky.color, done: intents.get(id) ?? task.doneAt !== null, openChildren, rank: null }];
    });
}

/** Việc chưa xong, đánh số 1, 2… */
const rankedOpen = (rows: readonly TodayRowView[]): TodayRowView[] => rows.filter((r) => !r.done).map((r, i) => ({ ...r, rank: i + 1 }));

export function todayView(board: BoardDto, intents: ReadonlyMap<number, boolean>): TodayView {
  const rowsOf = rowReader(board, intents);
  const { day, items: refs, previous } = board.today;
  const chosen = rowsOf(refs);
  const open = rankedOpen(chosen);
  // Đã ở hôm nay, hay đã có trong kế hoạch ngày mai (194), thì không mời chọn lại.
  const taken = new Set([...chosen.map((r) => r.taskId), ...board.plan.items.map((i) => i.id)]);
  const left = previous === null ? [] : rowsOf(previous.items).filter((r) => !r.done && !taken.has(r.taskId));
  return {
    day,
    items: [...open, ...chosen.filter((r) => r.done)],
    reminder: open.length > REMINDER_ABOVE ? open.length : null,
    previous: previous === null || left.length === 0 ? null : { day: previous.day, rows: left, foldable: chosen.length >= PREVIOUS_FOLDS_AT },
  };
}

/** Số việc còn lại của Hôm nay (196): đúng số việc được đánh số trong dải, nên số ở menu và dải không lệch nhau. */
export const openTodayCount = (board: BoardDto, intents: ReadonlyMap<number, boolean>): number => todayView(board, intents).items.filter((i) => !i.done).length;

/**
 * Nguồn của số ở menu (196): trang đang mở, hay còn tick, lệnh sắp xếp đang gửi, thì suy từ bảng (server chưa biết hết); còn lại hỏi
 * route đếm.
 */
export const countSource = ({ pageOpen, ticking, arranging }: { readonly pageOpen: boolean; readonly ticking: boolean; readonly arranging: boolean }): "board" | "server" =>
  pageOpen || ticking || arranging ? "board" : "server";

export interface PlanView {
  /** Ngày kế hoạch; lệnh của khu gửi đúng ngày này. */
  readonly day: string;
  /** Ngày kế hoạch là ngày lịch kế tiếp (tiêu đề "Ngày mai"); thứ Sáu, thứ Bảy thì không. */
  readonly tomorrow: boolean;
  /** Chỉ việc chưa xong (kể cả lần tick đang gửi), theo thứ tự đã lưu; rỗng thì không vẽ khu. */
  readonly items: readonly TodayRowView[];
  /** Số việc khi quá ba; `null` = không nhắc. */
  readonly reminder: number | null;
}

/** Khu "Ngày mai" (194). */
export function planView(board: BoardDto, intents: ReadonlyMap<number, boolean>): PlanView {
  const { day, items: refs } = board.plan;
  const items = rankedOpen(rowReader(board, intents)(refs));
  return { day, tomorrow: utcOf(day) - utcOf(board.today.day) === DAY_MS, items, reminder: items.length > REMINDER_ABOVE ? items.length : null };
}

/** Tiêu đề khu: "Ngày mai" kèm thứ và ngày; thứ Sáu, thứ Bảy thì chính thứ và ngày là tiêu đề. */
export function planTitleOf({ day, tomorrow }: PlanView): { readonly title: string; readonly date: string | null } {
  return tomorrow ? { title: todoCopy.planTitle, date: dayLabel(day) } : { title: dayLabel(day), date: null };
}

export interface TaskPlanView {
  readonly chosen: boolean;
  /** Số thứ tự của việc trong khu: số đang có, hoặc số sẽ nhận khi đưa vào. */
  readonly position: number;
  /** Đưa vào kế hoạch thì việc vẫn ở Hôm nay (197): nút có dòng nhắc. */
  readonly keepsToday: boolean;
}

/** Phần kế hoạch của một việc; `null` = không có nút (việc đã xong). */
export function taskPlanOf(view: PlanView, today: TodayView, taskId: number, done: boolean): TaskPlanView | null {
  if (done) return null;
  const item = view.items.find((i) => i.taskId === taskId);
  const chosen = item !== undefined;
  return { chosen, position: item?.rank ?? view.items.length + 1, keepsToday: !chosen && today.items.some((i) => i.taskId === taskId) };
}

export interface TaskTodayView {
  readonly chosen: boolean;
  readonly rank: number | null;
  /** Số thứ tự của việc trong các việc chưa xong: số đang có, hoặc số sẽ nhận khi đưa vào. */
  readonly position: number;
}

/** Phần Hôm nay của một việc trong sticky; `null` = không có nút (việc đã xong và không nằm trong Hôm nay). */
export function taskTodayOf(view: TodayView, taskId: number, done: boolean): TaskTodayView | null {
  const item = view.items.find((i) => i.taskId === taskId);
  if (item === undefined && done) return null;
  const openCount = view.items.filter((i) => !i.done).length;
  return { chosen: item !== undefined, rank: item?.rank ?? null, position: item?.rank ?? openCount + 1 };
}

/** Mục nhận focus khi `taskId` được bỏ khỏi danh sách: mục kế, không còn thì mục trên; `null` = hết mục. */
export function neighbourAfterRemove(ids: readonly number[], taskId: number): number | null {
  const at = ids.indexOf(taskId);
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

/** Đặt trước mục của `beforeId` (`null` = cuối); `rank`: số thứ tự sẽ nhận. */
export interface OrderMove {
  readonly beforeId: number | null;
  readonly rank: number;
}

export interface OrderMoves {
  readonly count: number;
  /** `null` = đang ở đầu (cuối). */
  readonly top: OrderMove | null;
  readonly up: OrderMove | null;
  readonly down: OrderMove | null;
}

/** "Lên đầu", "Lên", "Xuống" trong dải và khu: mốc là việc chưa xong kề bên; `null` = việc không xếp được (đã xong). */
export function orderMoves(openIds: readonly number[], taskId: number): OrderMoves | null {
  const targets = arrangeTargets(openIds, taskId);
  if (targets === null) return null;
  const first = topTarget(openIds, taskId);
  const { index, count, up, down } = targets;
  return {
    count,
    top: first === null ? null : { beforeId: first.beforeId, rank: 1 },
    up: up === null ? null : { beforeId: up.beforeId, rank: index },
    down: down === null ? null : { beforeId: down.beforeId, rank: index + 2 },
  };
}

/** Chỗ nhận focus sau "Chọn lại": nút của dòng còn lại trong danh sách, hay ⋯ của mục vừa vào dải. */
export interface RechooseFocus {
  readonly kind: "rechoose" | "item";
  readonly taskId: number;
}

/** `opened`: người dùng đã tự mở danh sách, nên dải đủ mục cũng không gập nó lại. */
export function focusAfterRechoose(view: TodayView, taskId: number, opened: boolean): RechooseFocus {
  const rows = view.previous?.rows ?? [];
  const at = rows.findIndex((r) => r.taskId === taskId);
  const next = rows[at + 1] ?? rows[at - 1];
  return next === undefined || (!opened && view.items.length + 1 >= PREVIOUS_FOLDS_AT) ? { kind: "item", taskId } : { kind: "rechoose", taskId: next.taskId };
}

/** Đưa vào hoặc bỏ ra, của ngày `day`. */
export interface TodayChoice {
  readonly day: string;
  readonly taskId: number;
  readonly chosen: boolean;
}

/** Đặt ngay trước mục của việc `beforeId`, `null` = cuối. */
export interface TodayPlacement {
  readonly day: string;
  readonly taskId: number;
  readonly beforeId: number | null;
}

/** Danh sách của ngày `day`: Hôm nay hoặc Kế hoạch ngày mai (194); `null` = bảng không còn ngày đó. */
export const listOf = (board: BoardDto, day: string): TodayListDto | null => (board.today.day === day ? board.today : board.plan.day === day ? board.plan : null);

const withItems = (board: BoardDto, day: string, items: readonly TodayRefDto[]): BoardDto =>
  board.today.day === day ? { ...board, today: { ...board.today, items } } : { ...board, plan: { ...board.plan, items } };
const itemIds = (list: TodayListDto): number[] => list.items.map((i) => i.id);

/** Bảng không còn ngày của lệnh thì trả nguyên: lệnh của ngày cũ không được đổi danh sách của ngày mới. */
export function withTodayChoice(board: BoardDto, { day, taskId, chosen }: TodayChoice): BoardDto {
  const list = listOf(board, day);
  if (list === null || itemIds(list).includes(taskId) === chosen) return board;
  return withItems(board, day, chosen ? [...list.items, { kind: "task", id: taskId }] : list.items.filter((i) => i.id !== taskId));
}

export function withPlacedToday(board: BoardDto, { day, taskId, beforeId }: TodayPlacement): BoardDto {
  const list = listOf(board, day);
  if (list === null) return board;
  const item = list.items.find((i) => i.id === taskId);
  const rest = list.items.filter((i) => i.id !== taskId);
  const at = beforeId === null ? rest.length : rest.findIndex((i) => i.id === beforeId);
  if (item === undefined || at < 0) return board;
  return withItems(board, day, [...rest.slice(0, at), item, ...rest.slice(at)]);
}

/** Bảng đọc lại đã đúng điều vừa xin chưa (dùng khi mất câu trả lời). */
export function isTodayChosen(board: BoardDto, { day, taskId, chosen }: TodayChoice): boolean {
  const list = listOf(board, day);
  return list !== null && itemIds(list).includes(taskId) === chosen;
}

export function isTodayPlaced(board: BoardDto, { day, taskId, beforeId }: TodayPlacement): boolean {
  const list = listOf(board, day);
  if (list === null) return false;
  const ids = itemIds(list);
  const at = ids.indexOf(taskId);
  if (at < 0) return false;
  return beforeId === null ? at === ids.length - 1 : ids[at + 1] === beforeId;
}
