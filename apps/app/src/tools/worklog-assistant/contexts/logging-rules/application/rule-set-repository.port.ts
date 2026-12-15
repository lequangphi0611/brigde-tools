import type { RuleSetShare } from "../domain/rule-set-share.ts";
import type { RuleSet, RuleSetContent, RuleSetVersion, RuleSetVersionStamp } from "../domain/rule-set.ts";

/**
 * Bộ rule và phiên bản bất biến của nó (093 D-5, 094 D-5, ADR-0045). Đồng bộ (SQLite). Không phương thức nào sửa hay xoá phiên bản; xoá bộ là
 * xoá mềm. Ghi nhiều bước (tạo bộ + phiên bản đầu, đổi bộ đang dùng, kiểm trùng tên rồi ghi) thì người gọi bọc trong `UnitOfWork.run`. Nội
 * dung đọc ra hỏng (JSON sai, sai schema, không ở dạng chuẩn) → ném lỗi lưu trữ, không đoán.
 */
export interface RuleSetRepository {
  /** Các bộ còn sống (chưa xoá) của người này, theo `createdAt` rồi `id` tăng dần. Không có → `[]`. */
  listLiveByOwner(ownerUserId: number): RuleSet[];
  /** Bộ theo ID, kể cả bộ đã xoá (để đọc tham chiếu phiên bản cũ). Không có → `null`. Người gọi tự kiểm chủ sở hữu và `deletedAt`. */
  findById(ruleSetId: number): RuleSet | null;
  /** Bộ đang dùng của người này. Không có (người chưa có bộ còn sống nào) → `null`. */
  findActive(ownerUserId: number): RuleSet | null;
  /** Phiên bản lớn nhất của bộ. Chưa có phiên bản nào → `null`. */
  currentVersion(ruleSetId: number): RuleSetVersion | null;
  /** Số và giờ lưu của phiên bản lớn nhất, không đọc nội dung (cho danh sách bộ). Chưa có phiên bản → `null`. */
  currentStamp(ruleSetId: number): RuleSetVersionStamp | null;
  /** Đúng phiên bản `version` của bộ (kể cả bộ đã xoá). Không có → `null`. */
  version(ruleSetId: number, version: number): RuleSetVersion | null;
  /**
   * Tạo bộ mới (chưa có phiên bản) cho người này, tên đã chuẩn hoá, `createdAt = at` (ISO UTC từ `Clock`). `active` true khi người đã có bộ
   * đang dùng → ném (index duy nhất từng phần). ID không bao giờ dùng lại.
   */
  create(ownerUserId: number, name: string, active: boolean, at: string): RuleSet;
  /** Đổi tên bộ (tên đã chuẩn hoá, người gọi đã kiểm trùng). Không tạo phiên bản. */
  rename(ruleSetId: number, name: string): void;
  /** Đặt bộ `ruleSetId` (còn sống, của người này) thành bộ đang dùng: bỏ `active` của bộ cũ rồi đặt bộ mới. Gọi trong transaction. */
  setActive(ownerUserId: number, ruleSetId: number): void;
  /** Xoá mềm: `deletedAt = at`, `active = false`. Không đụng phiên bản nào. */
  markDeleted(ruleSetId: number, at: string): void;
  /** Thêm phiên bản `version` (đã quyết ở domain: hiện hành + 1) với nội dung đã chuẩn hoá, `savedAt = at`. Trùng (bộ, số) → ném. */
  appendVersion(ruleSetId: number, version: number, content: RuleSetContent, at: string): void;
  /** (100) Bản share của bộ (kể cả bộ đã xoá, nếu còn hàng). Không có → `null`. */
  findShare(ruleSetId: number): RuleSetShare | null;
  /** (100) Ghi hoặc thay bản share của bộ (mỗi bộ tối đa một). Phiên bản phải tồn tại (khoá ngoại). */
  upsertShare(share: RuleSetShare): void;
  /** (100) Xoá bản share của bộ; không có → không làm gì. Xoá mềm bộ gọi trong cùng `UnitOfWork.run` với `markDeleted`. */
  deleteShare(ruleSetId: number): void;
  /** (100) Mọi bản share của bộ còn sống, kèm chủ bộ, theo `sharedAt` rồi `ruleSetId` giảm dần. Không có → `[]`. */
  listShares(): OwnedRuleSetShare[];
}

/** Bản share kèm chủ bộ (đọc từ `logging_rule_set`); chỉ dùng trong application, không bao giờ ra response. */
export interface OwnedRuleSetShare extends RuleSetShare {
  readonly ownerUserId: number;
}
