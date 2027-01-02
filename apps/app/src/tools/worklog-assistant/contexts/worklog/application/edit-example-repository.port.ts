import type { EditExample, EditExampleContent } from "../domain/edit-example.ts";

/**
 * Ví dụ sửa (099 D-4). Đồng bộ (SQLite). Mọi câu SQL lọc theo chủ: người gọi luôn là người dùng hiện tại (hoặc chủ của lô log).
 * JSON hỏng → `StorageError("corrupt")`. Không theo hạn 7 ngày của chat; xoá mềm bộ rule không xoá ví dụ.
 */
export interface EditExampleRepository {
  /**
   * Thêm một ví dụ cho `ownerUserId` rồi **cắt** về `MAX_EDIT_EXAMPLES` ví dụ mới nhất của người đó (theo `createdAt`, rồi `id`) trong
   * cùng lời gọi (gọi trong transaction của bên gọi). `loggedEntryId`: id `worklog_logged_entry` (chỉ tham chiếu; `null` cho ví dụ gieo).
   * Trả id của ví dụ (kể cả khi chính nó vừa bị cắt).
   */
  add(ownerUserId: number, example: EditExampleContent, loggedEntryId: number | null): number;
  /** Ví dụ của người này thuộc bộ `ruleSetId`, mới → cũ (`createdAt` giảm dần, rồi `id` giảm dần). */
  listForRuleSet(ownerUserId: number, ruleSetId: number): EditExample[];
  /**
   * Như `listForRuleSet` nhưng **bỏ qua** ví dụ không đọc được (JSON hỏng), không ném `StorageError("corrupt")`: một bản ghi hỏng không
   * che các ví dụ còn lại trên trang rule (xem, xoá). Lỗi khác vẫn ném.
   */
  listReadableForRuleSet(ownerUserId: number, ruleSetId: number): EditExample[];
  /** Xoá ví dụ `id` của chính người này; không có hoặc của người khác → `false`, không đổi gì. */
  delete(ownerUserId: number, id: number): boolean;
  /** (207) Xoá ví dụ sinh ra từ một dòng đã log của người này, khi lần log đó được hoàn tác. Không có thì thôi. */
  deleteOfLogged(ownerUserId: number, loggedEntryId: number): void;
  /** Chỉ test: số ví dụ của người này (mọi bộ). */
  countOf(ownerUserId: number): number;
}
