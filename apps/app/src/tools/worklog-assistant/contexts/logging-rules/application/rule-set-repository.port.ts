import type { RuleSet, RuleSetContent, RuleSetVersion } from "../domain/rule-set.ts";

/**
 * Bộ rule và phiên bản bất biến của nó (093 D-5, ADR-0045). Đồng bộ (SQLite). Không phương thức nào sửa hay xoá phiên bản. Ghi nhiều bước
 * (tạo bộ + phiên bản đầu) thì người gọi bọc trong `UnitOfWork.run`. Nội dung đọc ra hỏng (JSON sai, sai schema, không qua kiểm của
 * domain) → ném lỗi lưu trữ, không đoán.
 */
export interface RuleSetRepository {
  /** Bộ rule của người này (093: tối đa một). Không có → `null`. */
  findByOwner(ownerUserId: number): RuleSet | null;
  /** Phiên bản lớn nhất của bộ. Chưa có phiên bản nào → `null`. */
  currentVersion(ruleSetId: number): RuleSetVersion | null;
  /** Đúng phiên bản `version` của bộ. Không có → `null`. */
  version(ruleSetId: number, version: number): RuleSetVersion | null;
  /** Tạo bộ mới cho người này, `createdAt = at` (ISO UTC từ `Clock`). Người đã có bộ → ném (index duy nhất). ID không bao giờ dùng lại. */
  create(ownerUserId: number, at: string): RuleSet;
  /** Thêm phiên bản `version` (đã quyết ở domain: hiện hành + 1) với nội dung đã chuẩn hoá, `savedAt = at`. Trùng (bộ, số) → ném. */
  appendVersion(ruleSetId: number, version: number, content: RuleSetContent, at: string): void;
}
