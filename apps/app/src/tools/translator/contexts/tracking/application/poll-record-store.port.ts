import type { PollRecord } from "../domain/poll-record.ts";

/**
 * Port: bản ghi chu kỳ poll cuối, bền qua khởi động lại. Đồng bộ (adapter `setting`).
 * `record` ghi `lastPoll`; `lastSuccessAt` chỉ đổi khi `success = true` (chu kỳ không FAIL).
 */
export interface PollRecordStore {
  /** Chưa có (hoặc dữ liệu hỏng) → null. */
  last(): PollRecord | null;
  lastSuccessAt(): string | null;
  record(record: PollRecord, success: boolean): void;
}
