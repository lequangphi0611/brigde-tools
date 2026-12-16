import type { TranslationProviderId } from "./translation-provider.ts";
import type { JobErrorCode, JobKeySource } from "./translation-job.ts";

/** Kết quả lần gọi engine (model) gần nhất của một job dịch thật (009). `ok` hoặc mã lỗi của lần đó. */
export interface EngineRunRecord {
  readonly at: string;
  readonly outcome: "ok" | JobErrorCode;
  /** (072, D-5) Provider của engine đã chọn cho lần chạy đó; bản ghi trước 072 không có. */
  readonly provider?: TranslationProviderId;
  /**
   * (116) Nguồn key của lần chạy đó (`user` = key riêng của người yêu cầu); vắng khi bộ chọn không cho key nào (`key_unavailable`) và ở
   * bản ghi trước 116. Trang Tình trạng dùng để không coi lỗi key riêng của người yêu cầu là lỗi engine của app.
   */
  readonly keySource?: JobKeySource;
}
