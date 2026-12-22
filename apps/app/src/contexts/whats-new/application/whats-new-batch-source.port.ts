import type { WhatsNewBatch } from "../domain/whats-new.ts";

/** Vấn đề của một file đợt: `file` = tên file (tương đối thư mục đợt); `file: "."` = thư mục đợt không đọc được. */
export interface WhatsNewSourceProblem {
  readonly file: string;
  /**
   * Mỗi vấn đề dạng `<đường dẫn trường>: <mô tả>` (gốc = `(gốc)`), hoặc một mã trơn không có `": "`: `invalid_json` (JSON hỏng),
   * mã khác = không đọc được file.
   */
  readonly problems: readonly string[];
}

export interface WhatsNewSourceResult {
  /** Đợt hợp lệ (cả `publish: false`). */
  readonly batches: readonly WhatsNewBatch[];
  readonly problems: readonly WhatsNewSourceProblem[];
}

/**
 * Port: đọc thư mục Đợt phát hành (125, D-1). Đồng bộ (đọc file cục bộ lúc khởi động). Adapter = `readWhatsNewBatchDir` của 122
 * (nhánh thật: `WHATS_NEW_BATCH_DIR`; nhánh fake: thư mục đợt giả của process). Không nên ném; nếu ném, catalog coi như thư mục
 * không đọc được.
 */
export interface WhatsNewBatchSource {
  read(): WhatsNewSourceResult;
}
