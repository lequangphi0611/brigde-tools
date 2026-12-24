import type { Sticky, StickyColor, TopicSticky } from "../domain/sticky.ts";
import type { TodoTask } from "../domain/todo-task.ts";

/**
 * Sticky và việc của từng người (145). Đồng bộ (SQLite). Mọi phương thức nhận `userId` và chỉ thấy, chỉ ghi hàng của người đó: thứ của
 * người khác như không tồn tại. Kiểm trước rồi ghi (khoá client, trùng tên, giới hạn) thì người gọi bọc trong `UnitOfWork.run`.
 * `id` không bao giờ dùng lại.
 *
 * Xoá mềm (146): mọi phương thức đọc và ghi MẶC ĐỊNH bỏ qua thứ đã xoá, kể cả việc nằm trong sticky đã xoá. Chỉ `…IncludingDeleted`,
 * `…ByClientKey`, `set…DeletedAt` và phần dời hàng của `placeTask`, `placeSticky` thấy chúng.
 */
export interface TaskBoardRepository {
  /** Theo `(position, id)`. */
  listStickies(userId: number): Sticky[];
  findSticky(userId: number, stickyId: number): Sticky | null;
  findStickyIncludingDeleted(userId: number, stickyId: number): Sticky | null;
  /** Thấy cả sticky đã xoá (`deletedAt` khác `null`). */
  findStickyByClientKey(userId: number, clientKey: string): Sticky | null;
  /** Đứng cuối bảng: `position` lớn hơn mọi sticky của người này, kể cả sticky đã xoá. */
  createSticky(userId: number, sticky: { readonly name: string; readonly color: StickyColor; readonly clientKey: string; readonly createdAt: string }): TopicSticky;
  updateSticky(userId: number, stickyId: number, sticky: { readonly name: string; readonly color: StickyColor }): void;
  setStickyDeletedAt(userId: number, stickyId: number, deletedAt: string | null): void;
  /** Mọi việc còn trên bảng của người này, theo `(position, id)`. */
  listTasks(userId: number): TodoTask[];
  listTasksOfSticky(userId: number, stickyId: number): TodoTask[];
  findTask(userId: number, taskId: number): TodoTask | null;
  /** Thấy cả việc đã xoá; `deletedAt` là của riêng việc, không tính sticky của nó. */
  findTaskIncludingDeleted(userId: number, taskId: number): TodoTask | null;
  /** Thấy cả việc đã xoá. */
  findTaskByClientKey(userId: number, clientKey: string): TodoTask | null;
  countOpenTasks(userId: number, stickyId: number): number;
  /** Đứng cuối sticky (hơn mọi việc của nó, kể cả đã xoá). `stickyId` không thuộc `userId` hay đã xoá → ném. */
  createTask(userId: number, stickyId: number, task: { readonly title: string; readonly clientKey: string; readonly createdAt: string }): TodoTask;
  renameTask(userId: number, taskId: number, title: string): void;
  setTaskDoneAt(userId: number, taskId: number, doneAt: string | null): void;
  setTaskDeletedAt(userId: number, taskId: number, deletedAt: string | null): void;
  /**
   * Đưa việc vào sticky `stickyId`, ngay trước việc `beforeId` (`null` = sau mọi việc). Dời MỌI hàng của sticky đích từ chỗ mốc, gồm cả
   * đã xong và đã xoá, để hoàn tác về đúng chỗ. Người gọi đã kiểm việc, sticky đích và mốc đều còn trên bảng, và bọc trong `UnitOfWork.run`.
   */
  placeTask(userId: number, taskId: number, stickyId: number, beforeId: number | null): void;
  /** Như `placeTask`, cho thứ tự sticky của người này. */
  placeSticky(userId: number, stickyId: number, beforeId: number | null): void;
}
