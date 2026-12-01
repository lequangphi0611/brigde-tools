import { readFileSync } from "node:fs";
import { checkCliConfig } from "@app/core-translate";

/** Giá trị khi không đọc được cấu hình Claude CLI (bằng mặc định của schema). */
export const DEFAULT_CLI_CONCURRENCY = 2;

/**
 * Đọc `concurrency` đồng bộ từ file cấu hình Claude CLI, mỗi lần gọi (sửa file không cần restart).
 * `TranslationWorker.pump()` gọi đồng bộ nên không dùng `loadCliConfig` (async). Không có file / không phải JSON /
 * sai schema / cờ cấm → 2; job vẫn lỗi `not_configured` khi chạy (006 AC-14).
 */
export function cliConcurrency(configPath: string): () => number {
  return () => {
    try {
      const result = checkCliConfig(JSON.parse(readFileSync(configPath, "utf8")));
      return result.ok ? result.config.concurrency : DEFAULT_CLI_CONCURRENCY;
    } catch {
      return DEFAULT_CLI_CONCURRENCY;
    }
  };
}
