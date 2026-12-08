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

/** Kết quả chu kỳ poll gần nhất của một project (013a), lưu trên hàng `tracked_project`. `reason` như `PollRecord.reason`. */
export interface ProjectPollRecord {
  readonly finishedAt: string;
  readonly status: PollRecordStatus;
  readonly reason?: string;
}

const SEVERITY: Record<PollRecordStatus, number> = { OK: 0, BASELINE: 1, PARTIAL: 2, FAIL: 3 };

/**
 * Bản ghi gộp của một vòng (013a Q-7): trạng thái nặng nhất FAIL > PARTIAL > BASELINE > OK; `reason` của project
 * FAIL có số hiệu nhỏ nhất (đầu vào đã theo thứ tự `seq`). Một project thì bằng chính bản ghi đó.
 */
export function aggregatePollRecord(finishedAt: string, records: readonly Pick<ProjectPollRecord, "status" | "reason">[]): PollRecord {
  let worst: Pick<ProjectPollRecord, "status" | "reason"> | undefined;
  for (const r of records) if (worst === undefined || SEVERITY[r.status] > SEVERITY[worst.status]) worst = r;
  if (!worst) return { finishedAt, status: "OK" };
  return worst.status === "FAIL" && worst.reason !== undefined ? { finishedAt, status: "FAIL", reason: worst.reason } : { finishedAt, status: worst.status };
}
