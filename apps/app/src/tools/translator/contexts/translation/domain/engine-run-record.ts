import type { JobErrorCode } from "./translation-job.ts";

/** Kết quả lần gọi engine (Claude) gần nhất của một job dịch thật (009). `ok` hoặc mã lỗi của lần đó. */
export interface EngineRunRecord {
  readonly at: string;
  readonly outcome: "ok" | JobErrorCode;
}
