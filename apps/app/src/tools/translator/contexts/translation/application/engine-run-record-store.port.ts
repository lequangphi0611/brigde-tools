import type { EngineRunRecord } from "../domain/engine-run-record.ts";

/** Port: bản ghi lần gọi engine cuối, bền qua khởi động lại. Đồng bộ; ghi ngoài transaction, lỗi ghi do caller nuốt. */
export interface EngineRunRecordStore {
  /** Chưa có (hoặc dữ liệu hỏng) → null. */
  last(): EngineRunRecord | null;
  record(record: EngineRunRecord): void;
}
