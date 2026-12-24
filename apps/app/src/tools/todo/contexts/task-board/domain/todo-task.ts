import { normalizeName } from "./name-text.ts";
import { byPosition } from "./position.ts";

export const MAX_TASK_TITLE_LENGTH = 200;
/** Số việc CHƯA xong tối đa mỗi sticky; việc đã xong không tính. */
export const MAX_OPEN_TASKS = 200;
/** Số việc ĐÃ xong gần nhất mỗi sticky mà bảng trả về (146); tổng thật ở `doneCount`. */
export const MAX_BOARD_DONE_TASKS = 20;

/** Việc gõ tay, thuộc đúng một sticky. `doneAt` là lần đầu báo xong (ISO UTC), chưa xong = `null`. */
export interface TodoTask {
  readonly id: number;
  readonly stickyId: number;
  readonly title: string;
  readonly clientKey: string;
  readonly createdAt: string;
  readonly doneAt: string | null;
  /** Chỗ đứng trong sticky (146), xếp theo `(position, id)`. */
  readonly position: number;
  /** Lúc xoá (ISO UTC), còn trên bảng = `null` (146). */
  readonly deletedAt: string | null;
}

export function parseTaskTitle(raw: string): { readonly ok: true; readonly title: string } | { readonly ok: false } {
  const title = normalizeName(raw, MAX_TASK_TITLE_LENGTH);
  return title === null ? { ok: false } : { ok: true, title };
}

export const openTaskLimitReached = (openCount: number): boolean => openCount >= MAX_OPEN_TASKS;

/** 157: sticky con còn việc chưa xong thì việc gốc chưa tick được; sticky con trống thì tick được. */
export const subtasksOpen = (openChildTasks: number): boolean => openChildTasks > 0;

/** Quyết `doneAt` mới: lặp lại "xong" giữ lần đầu; bỏ tick về `null`. `changed: false` thì không cần ghi. */
export function doneDecision(current: string | null, done: boolean, now: string): { readonly changed: boolean; readonly doneAt: string | null } {
  if (done) return current === null ? { changed: true, doneAt: now } : { changed: false, doneAt: current };
  return { changed: current !== null, doneAt: null };
}

/** Thứ tự trong một sticky: việc chưa xong theo `(position, id)`, rồi việc đã xong, xong gần nhất trước (bằng giờ thì `id` lớn trước). */
export function orderTasks(tasks: readonly TodoTask[]): TodoTask[] {
  return [...tasks].sort((a, b) => {
    if (a.doneAt === null || b.doneAt === null) {
      if (a.doneAt === null && b.doneAt === null) return byPosition(a, b);
      return a.doneAt === null ? -1 : 1;
    }
    return b.doneAt.localeCompare(a.doneAt) || b.id - a.id;
  });
}
