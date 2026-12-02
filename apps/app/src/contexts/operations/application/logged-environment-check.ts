import type { EnvironmentReport } from "../domain/environment-report.ts";
import { formatCheckLine } from "./check-line.ts";

export interface LoggedCheckOptions {
  /** Hỏi lúc kiểm xong (không phải lúc gọi): trả false thì không in `[check]` (vd. app đã bắt đầu tắt). Mặc định in. */
  readonly shouldLog?: () => boolean;
}

/**
 * Kiểm môi trường kèm in `[check]` ở MỘT chỗ (009). Lời gọi chồng (kiểm khi khởi động + `POST /api/status/checks`) dùng
 * chung một lần chạy nên chỉ in một dòng cho mỗi lần kiểm. Không bao giờ reject nếu `run` không reject.
 */
export function createLoggedEnvironmentCheck(options: {
  readonly run: () => Promise<EnvironmentReport>;
  readonly log: (line: string) => void;
}): (options?: LoggedCheckOptions) => Promise<EnvironmentReport> {
  let pending: Promise<EnvironmentReport> | null = null;
  return (callOptions) => {
    if (pending) return pending;
    const p: Promise<EnvironmentReport> = options
      .run()
      .then((report) => {
        try {
          if (callOptions?.shouldLog && !callOptions.shouldLog()) return report;
          options.log(formatCheckLine(report));
        } catch {
          // log lỗi không làm hỏng kết quả kiểm
        }
        return report;
      })
      .finally(() => {
        if (pending === p) pending = null;
      });
    pending = p;
    return p;
  };
}
