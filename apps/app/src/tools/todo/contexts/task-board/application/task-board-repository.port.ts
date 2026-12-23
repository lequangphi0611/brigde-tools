import type { Sticky, StickyColor } from "../domain/sticky.ts";
import type { TodoTask } from "../domain/todo-task.ts";

/**
 * Sticky và việc của từng người (145). Đồng bộ (SQLite). Mọi phương thức nhận `userId` và chỉ thấy, chỉ ghi hàng của người đó: thứ của
 * người khác như không tồn tại. Kiểm trước rồi ghi (khoá client, trùng tên, giới hạn) thì người gọi bọc trong `UnitOfWork.run`.
 * `id` không bao giờ dùng lại.
 */
export interface TaskBoardRepository {
  /** Theo thứ tự tạo (`id`). */
  listStickies(userId: number): Sticky[];
  findSticky(userId: number, stickyId: number): Sticky | null;
  findStickyByClientKey(userId: number, clientKey: string): Sticky | null;
  createSticky(userId: number, sticky: { readonly name: string; readonly color: StickyColor; readonly clientKey: string; readonly createdAt: string }): Sticky;
  /** Mọi việc của người này, theo `id`. */
  listTasks(userId: number): TodoTask[];
  listTasksOfSticky(userId: number, stickyId: number): TodoTask[];
  findTask(userId: number, taskId: number): TodoTask | null;
  findTaskByClientKey(userId: number, clientKey: string): TodoTask | null;
  countOpenTasks(userId: number, stickyId: number): number;
  /** `stickyId` không thuộc `userId` → ném. */
  createTask(userId: number, stickyId: number, task: { readonly title: string; readonly clientKey: string; readonly createdAt: string }): TodoTask;
  setTaskDoneAt(userId: number, taskId: number, doneAt: string | null): void;
}
