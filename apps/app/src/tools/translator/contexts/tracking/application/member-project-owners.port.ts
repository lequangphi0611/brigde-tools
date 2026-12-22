/**
 * Port (118, ADR-0055 QĐ 1): danh sách owner cho phép member tự thêm board. Đồng bộ (adapter trên `SettingStore`), đọc lại mỗi lần
 * (không cache: đổi có hiệu lực ở lần gọi kế tiếp).
 */
export interface MemberProjectOwners {
  /** Danh sách đã lưu, theo thứ tự lưu. Chưa lưu hoặc dữ liệu hỏng → `[]` (member không thêm được board nào). */
  list(): readonly string[];
  /** Thay toàn bộ danh sách (người gọi đã chuẩn hoá bằng `normalizeMemberProjectOwners`). */
  replace(owners: readonly string[]): void;
}
