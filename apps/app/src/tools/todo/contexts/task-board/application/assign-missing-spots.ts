import { spotsForMissing } from "../domain/spot.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

/**
 * Giữ invariant "bảng tự do thì mọi sticky còn trên bảng có toạ độ" (159, ADR-0064): cấp chỗ cho sticky còn thiếu. Idempotent; bảng
 * lưới hay không thiếu cái nào thì không ghi gì. Gọi ở CUỐI transaction của mọi lệnh làm sticky vào bảng; người gọi đã bọc `UnitOfWork.run`.
 */
export function assignMissingSpots(repository: TaskBoardRepository, userId: number): void {
  if (repository.getLayout(userId) !== "free") return;
  const { stickies, tasks } = repository.readBoard(userId);
  for (const { stickyId, spot } of spotsForMissing(stickies, new Map(tasks.map((t) => [t.id, t.stickyId])))) repository.setStickySpot(userId, stickyId, spot);
}
