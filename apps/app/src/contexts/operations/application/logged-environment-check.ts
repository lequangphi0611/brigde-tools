import type { EnvironmentReport } from "../domain/environment-report.ts";
import { formatCheckLine } from "./check-line.ts";

/**
 * Kiểm môi trường kèm in `[check]` ở MỘT chỗ (009). Lời gọi chồng (kiểm khi khởi động + `POST /api/status/checks`) dùng
 * chung một lần chạy nên chỉ in một dòng cho mỗi lần kiểm. Không bao giờ reject nếu `run` không reject.
 */
export function createLoggedEnvironmentCheck(options: {
  readonly run: () => Promise<EnvironmentReport>;
  readonly log: (line: string) => void;
}): () => Promise<EnvironmentReport> {
  let pending: Promise<EnvironmentReport> | null = null;
  return () => {
    if (pending) return pending;
    const p: Promise<EnvironmentReport> = options
      .run()
      .then((report) => {
        try {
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
