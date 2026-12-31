/**
 * Ai được tự log (206 AC-14): port đọc của Worklog sang Identity & Access, adapter ở `composition-root.ts` (như `ShareOwnerDirectory` của Logging Rules,
 * 100). Đồng bộ (SQLite). Gọi trong hay ngoài transaction đều được (chỉ đọc).
 */
export interface AutoLogAccountDirectory {
  /** Còn tài khoản, không bị khoá và còn quyền dùng tool. Tính mỗi lần gọi. */
  isActive(userId: number): boolean;
}
