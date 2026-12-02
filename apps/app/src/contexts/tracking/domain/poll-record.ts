export type PollRecordStatus = "BASELINE" | "OK" | "PARTIAL" | "FAIL";

/**
 * Kết quả chu kỳ poll gần nhất (009). `reason` chỉ khi FAIL, dạng như dòng `[poll]`:
 * `github:<reason>` | `storage` | `internal`.
 */
export interface PollRecord {
  readonly finishedAt: string;
  readonly status: PollRecordStatus;
  readonly reason?: string;
}
