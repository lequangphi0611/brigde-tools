import type { BoardLayout, Spot } from "../domain/spot.ts";
import type { ChildSticky, Sticky, StickyColor, TopicSticky } from "../domain/sticky.ts";
import type { TodoTask } from "../domain/todo-task.ts";

/**
 * Sticky và việc của từng người (145). Đồng bộ (SQLite). Mọi phương thức nhận `userId` và chỉ thấy, chỉ ghi hàng của người đó: thứ của
 * người khác như không tồn tại. Kiểm trước rồi ghi (khoá client, trùng tên, giới hạn) thì người gọi bọc trong `UnitOfWork.run`.
 * `id` không bao giờ dùng lại.
 * Kiểu bảng và toạ độ (159): `setStickySpot` cũng ghi được sticky đã xoá.
 *
 * Xoá mềm (146): mọi phương thức đọc và ghi MẶC ĐỊNH chỉ thấy thứ còn trên bảng. Chỉ `…IncludingDeleted`, `…ByClientKey`,
 * `set…DeletedAt`, `listAncestorTasks` và phần dời hàng của `placeTask`, `placeSticky` thấy thứ khác. Ngoại lệ: `listTasksOfSticky`,
 * `countOpenTasks`.
 *
 * Còn trên bảng (157, ADR-0063) đi theo cây, xem `domain/tree.ts`.
 */
export interface TaskBoardRepository {
  /** Mọi thứ còn trên bảng của người này, đọc một lần: sticky (cả chủ đề lẫn sticky con) và việc, đều theo `(position, id)`. */
  readBoard(userId: number): { readonly stickies: Sticky[]; readonly tasks: TodoTask[] };
  findSticky(userId: number, stickyId: number): Sticky | null;
  /** Chưa ghi gì → `grid`. */
  getLayout(userId: number): BoardLayout;
  setLayout(userId: number, layout: BoardLayout): void;
  /** Mọi sticky của người này, kể cả đã xoá. Người gọi đã kiểm toạ độ. */
  setStickySpot(userId: number, stickyId: number, spot: Spot): void;
  /** Sticky chủ đề chưa xoá, theo `(position, id)`. */
  listTopicStickies(userId: number): TopicSticky[];
  /** Sticky con chưa xoá của việc (không xét việc còn trên bảng hay không); mỗi việc có tối đa một. */
  childStickyOf(userId: number, taskId: number): ChildSticky | null;
  /** Đứng cuối bảng. Việc không còn trên bảng → ném; việc đã có sticky con chưa xoá → ném (unique). */
  createChildSticky(userId: number, taskId: number, createdAt: string): ChildSticky;
  /** Các việc gốc phía trên sticky, gần trước, kể cả đã xoá; sticky chủ đề → rỗng. Gặp vòng → ném. */
  listAncestorTasks(userId: number, stickyId: number): TodoTask[];
  findStickyIncludingDeleted(userId: number, stickyId: number): Sticky | null;
  /** Thấy cả sticky đã xoá (`deletedAt` khác `null`). */
  findStickyByClientKey(userId: number, clientKey: string): Sticky | null;
  /** Đứng cuối bảng: `position` lớn hơn mọi sticky của người này, kể cả sticky đã xoá. */
  createSticky(userId: number, sticky: { readonly name: string; readonly color: StickyColor; readonly clientKey: string; readonly createdAt: string }): TopicSticky;
  /** Chỉ sticky chủ đề còn trên bảng. */
  updateSticky(userId: number, stickyId: number, sticky: { readonly name: string; readonly color: StickyColor }): void;
  setStickyDeletedAt(userId: number, stickyId: number, deletedAt: string | null): void;
  /** Việc chưa xoá của sticky. Người gọi đã kiểm sticky còn trên bảng. */
  listTasksOfSticky(userId: number, stickyId: number): TodoTask[];
  findTask(userId: number, taskId: number): TodoTask | null;
  /** Thấy cả việc đã xoá; `deletedAt` là của riêng việc, không tính sticky của nó. */
  findTaskIncludingDeleted(userId: number, taskId: number): TodoTask | null;
  /** Thấy cả việc đã xoá. */
  findTaskByClientKey(userId: number, clientKey: string): TodoTask | null;
  /** Người gọi đã kiểm sticky còn trên bảng. */
  countOpenTasks(userId: number, stickyId: number): number;
  /** Đứng cuối sticky (hơn mọi việc của nó, kể cả đã xoá). `stickyId` không thuộc `userId` hay không còn trên bảng → ném. */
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
