import type { ViewerId } from "../../../../../shared/viewer.ts";

/**
 * Port (105, D-3): người xem có GitHub login đã khớp (104: trạng thái `matched` của login hiệu lực hiện tại, bất kể tuổi kết quả)
 * với khoá thuộc tập. Khai báo ở Tracking; adapter ở composition root bọc truy vấn đọc của Identity & Access (cùng DB, đồng bộ).
 * Không gọi GitHub, không tra lười (lúc poll không ai chờ).
 */
export interface GitHubLoginOwners {
  /** `loginKeys`: khoá login chữ thường. Trả người xem `user:<id>`, không trùng. */
  matchedViewersOf(loginKeys: readonly string[]): readonly ViewerId[];
  /** 230: như trên, cộng người xem mà login chưa tra được hay tra lỗi; chỉ loại login mà GitHub nói là không có. Dùng khi nhầm thì thà coi là của họ. */
  possibleViewersOf(loginKeys: readonly string[]): readonly ViewerId[];
}
