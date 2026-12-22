/**
 * Port: thời điểm tạo tài khoản (125, D-3) để tính Mốc Có gì mới. Composition root cài bằng kho tài khoản của Identity & Access
 * (context Có gì mới không import Identity). Đồng bộ (SQLite).
 */
export interface AccountCreatedAtReader {
  /** `created_at` (ISO UTC) của tài khoản; không có tài khoản → `null` (người đó không có đợt nào). */
  createdAtOf(userId: number): string | null;
}
