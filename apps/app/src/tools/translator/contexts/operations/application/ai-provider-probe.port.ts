import type { AiProviderCheck, AiProviderName } from "../domain/environment-report.ts";

/**
 * Port (Operations, 072 D-1): kiểm cách gọi model đang chọn. Adapter ở composition root (đọc provider của Kho bí mật AI; với
 * `anthropic-api` gọi `GET /v1/models` bằng credential đã lưu qua `CheckAiConnection`, `by=system`). Operations không import
 * Kho bí mật AI.
 */
export interface AiProviderProbe {
  /** Provider đang chọn lúc này. Đồng bộ, không gọi mạng; dùng khi `check()` quá giờ hay ném. */
  selected(): AiProviderName;
  /**
   * `claude-cli` → trả ngay, không gọi mạng; `anthropic-api` → gọi thử LiteLLM, kết quả chỉ mang mã (không model, URL, token,
   * dấu vân, `cause`). Không ném với ca dự kiến.
   */
  check(): Promise<AiProviderCheck>;
}
