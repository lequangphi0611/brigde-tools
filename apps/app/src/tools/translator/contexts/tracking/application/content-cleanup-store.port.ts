import type { GitHubFailureReason } from "../../../shared/ports/github-gateway.port.ts";
import type { CleanupRule } from "../domain/content-cleanup.ts";

/** Một lượt dọn đã kết thúc (230). Chỉ số đếm. */
export interface CleanupRun {
  readonly startedAt: string;
  readonly finishedAt: string;
  /** Số issue đã dọn, và cỡ chữ (byte) đã xoá của nội dung và bản dịch. */
  readonly cleaned: number;
  readonly bytes: number;
  /** Số issue app không còn quét mà GitHub không xác nhận là còn đóng: đã mở lại, vừa có thay đổi, hay không đọc được nữa. Được giữ nguyên. */
  readonly unconfirmed: number;
  /** Không hỏi được GitHub: các issue cần hỏi chưa được xét. */
  readonly githubFailed: GitHubFailureReason | null;
}

/** Port: luật dọn và lượt dọn gần nhất (230). Đồng bộ, đọc lại mỗi lần. Dữ liệu lưu bị hỏng thì coi như chưa có, tức là tắt. */
export interface ContentCleanupStore {
  /** `null` = tắt (mặc định). */
  rule(): CleanupRule | null;
  saveRule(rule: CleanupRule | null): void;
  lastRun(): CleanupRun | null;
  saveRun(run: CleanupRun): void;
}
