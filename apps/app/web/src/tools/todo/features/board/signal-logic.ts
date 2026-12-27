import type { BoardDto, SignalDto } from "./api.ts";
import { todoCopy } from "./copy.ts";
import { dayLabel } from "./today-logic.ts";

/** Cờ Quan trọng, hạn (150a) và nhãn Đang làm (195) ở web. Thuần: "hôm nay" là `board.today.day` của server, không đọc đồng hồ trình duyệt. */

export const DUE_MIN = "2000-01-01";
export const DUE_MAX = "2099-12-31";

const DAY_MS = 86_400_000;
/** Số ngày từ `from` tới `to`, hai chuỗi ngày của server. */
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** "Thứ Sáu 04/12/2026". */
export const fullDay = (day: string): string => `${dayLabel(day)}/${day.slice(0, 4)}`;

export interface DueView {
  readonly text: string;
  readonly overdue: boolean;
  readonly today: boolean;
  /** Ngày đầy đủ của hạn đã quá; `null` = chữ đã đủ rõ. */
  readonly title: string | null;
}

export function dueView(today: string, due: string): DueView {
  const days = daysBetween(today, due);
  if (days < 0) return { text: todoCopy.overdue(-days), overdue: true, today: false, title: fullDay(due) };
  const rest = { overdue: false, today: days === 0, title: null };
  if (days === 0) return { text: todoCopy.dueToday, ...rest };
  if (days === 1) return { text: todoCopy.dueTomorrow, ...rest };
  return { text: todoCopy.dueOn(due.slice(0, 4) === today.slice(0, 4) ? dayLabel(due) : fullDay(due)), ...rest };
}

export type DueCheck = { readonly kind: "ok"; readonly due: string } | { readonly kind: "incomplete" } | { readonly kind: "year" };

export interface QuickDue {
  readonly when: "today" | "tomorrow";
  readonly due: string;
}

/** Hạn đặt bằng một lần bấm (192 AC-15), tính từ ngày hôm nay của server; bỏ hạn trùng với hạn đang có. */
export function quickDues(today: string, current: string | null): readonly QuickDue[] {
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const all: readonly QuickDue[] = [{ when: "today", due: today }, { when: "tomorrow", due: tomorrow }];
  return all.filter((d) => d.due !== current);
}

/** `value`, `badInput` của ô `type="date"`: mới nhập một phần thì `value` rỗng và `badInput`. Chỉ gọi lúc Lưu và để đọc lại ngày. */
export function checkDue(value: string, badInput: boolean): DueCheck {
  if (badInput || value === "") return { kind: "incomplete" };
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= DUE_MIN && value <= DUE_MAX ? { kind: "ok", due: value } : { kind: "year" };
}

/** Ngày viết lại bằng chữ dưới ô; `null` = chưa phải ngày lưu được. */
export function dueEcho(today: string, value: string): string | null {
  if (checkDue(value, false).kind !== "ok") return null;
  const past = daysBetween(value, today);
  return past > 0 ? todoCopy.duePast(fullDay(value), past) : fullDay(value);
}

export interface TaskSignal {
  readonly important: boolean;
  readonly due: string | null;
  readonly doing: boolean;
}

/** Còn gì để hiện hay để giữ phần tử tín hiệu không. */
export const hasSignal = ({ important, due, doing }: TaskSignal): boolean => important || due !== null || doing;

/** Khu Ngày mai không hiện nhãn Đang làm (195): "đang làm" nói về hiện tại. */
export function withoutDoing(signal: TaskSignal | null): TaskSignal | null {
  if (signal === null) return null;
  const rest = { ...signal, doing: false };
  return hasSignal(rest) ? rest : null;
}

export const signalMap = (board: BoardDto): ReadonlyMap<number, TaskSignal> =>
  new Map(board.signals.filter((s) => s.item.kind === "task").map((s) => [s.item.id, { important: s.important, due: s.due, doing: s.doing }]));

function patched(board: BoardDto, taskId: number, patch: Partial<Pick<SignalDto, "important" | "importantAt" | "due" | "doing">>): BoardDto {
  const old = board.signals.find((s) => s.item.kind === "task" && s.item.id === taskId);
  const next: SignalDto = { item: { kind: "task", id: taskId }, important: old?.important ?? false, importantAt: old?.importantAt ?? null, due: old?.due ?? null, doing: old?.doing ?? false, ...patch };
  const rest = board.signals.filter((s) => s !== old);
  return { ...board, signals: hasSignal(next) ? [...rest, next] : rest };
}

/** Đang có cờ thì giữ mốc; vừa đặt thì mốc chưa biết tới lượt đọc sau (151a). */
export const withImportant = (board: BoardDto, taskId: number, important: boolean): BoardDto => patched(board, taskId, important ? { important } : { important, importantAt: null });
export const withDue = (board: BoardDto, taskId: number, due: string | null): BoardDto => patched(board, taskId, { due });
export const withDoing = (board: BoardDto, taskId: number, doing: boolean): BoardDto => patched(board, taskId, { doing });

/** Một lệnh đánh dấu hay bỏ Quan trọng. */
export interface ImportantChoice {
  readonly taskId: number;
  readonly important: boolean;
}

/** Bảng đọc lại đã đúng điều vừa xin chưa (dùng khi mất câu trả lời). */
export const isImportantSet = (board: BoardDto, { taskId, important }: ImportantChoice): boolean => (signalMap(board).get(taskId)?.important ?? false) === important;

/** Một lệnh đánh dấu hay bỏ Đang làm (195). */
export interface DoingChoice {
  readonly taskId: number;
  readonly doing: boolean;
}

export const isDoingSet = (board: BoardDto, { taskId, doing }: DoingChoice): boolean => (signalMap(board).get(taskId)?.doing ?? false) === doing;
