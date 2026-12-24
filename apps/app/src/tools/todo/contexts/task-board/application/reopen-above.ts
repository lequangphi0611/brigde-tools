import type { TaskBoardRepository } from "./task-board-repository.port.ts";

/**
 * Mở lại lan lên (157): một việc chưa xong vừa xuất hiện dưới sticky `stickyId` (còn trên bảng) thì các việc gốc phía trên về chưa xong,
 * dừng ở việc đầu tiên đang chưa xong. Không xét giới hạn 200. Người gọi đã bọc trong `UnitOfWork.run`.
 */
export function reopenAbove(repository: TaskBoardRepository, userId: number, stickyId: number): void {
  for (const parent of repository.listAncestorTasks(userId, stickyId)) {
    if (parent.doneAt === null) return;
    repository.setTaskDoneAt(userId, parent.id, null);
  }
}
