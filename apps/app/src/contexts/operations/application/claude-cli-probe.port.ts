import type { ClaudeCliCheck } from "../domain/environment-report.ts";

/**
 * Port (Operations): kiểm Claude CLI chạy được mà không gọi model (cấu hình + `--version`, ADR-0019).
 * Không bao giờ ném lỗi với ca dự kiến; không trả stderr, giá trị `env` hay đường dẫn trong kết quả.
 */
export interface ClaudeCliProbe {
  check(): Promise<ClaudeCliCheck>;
}
