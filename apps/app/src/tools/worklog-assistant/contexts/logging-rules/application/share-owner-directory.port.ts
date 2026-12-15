/**
 * Người share đủ điều kiện (100 D-5): port đọc của Logging Rules sang Identity & Access, adapter ở `composition-root.ts` (Logging Rules
 * không import Identity). Đồng bộ (SQLite). Gọi trong hay ngoài transaction đều được (chỉ đọc).
 */
export interface ShareOwnerDirectory {
  /**
   * `userId → username` của những người trong `userIds` **đủ điều kiện làm người share**: còn tài khoản, không bị khoá, có quyền tool
   * `worklog-assistant` (admin luôn có). Vắng trong map = không đủ điều kiện (bản share của họ bị ẩn, không copy được; tính lúc đọc).
   * `username` đọc mỗi lần (đổi tên đăng nhập có hiệu lực ở lần đọc sau).
   */
  eligibleOwners(userIds: readonly number[]): ReadonlyMap<number, string>;
}
