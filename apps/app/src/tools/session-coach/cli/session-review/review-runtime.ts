import type { CoachAi } from "../../contexts/coaching/application/coach-ai.port.ts";

/**
 * Hợp đồng giữa lệnh `session-review` (203) và chỗ lắp adapter. Chỉ kiểu: composition root cài thật (`sessionReviewRuntime`), test cài giả. Lệnh không
 * biết kho bí mật, SQLite hay provider.
 */
export type ReviewAiProblem =
  | "data_dir_invalid"
  | "db_missing"
  | "db_corrupt"
  | "schema_outdated"
  | "schema_too_new"
  | "open_failed"
  | "app_config_invalid"
  | "key_not_set"
  | "key_needs_reentry"
  | "base_url_not_set"
  | "base_url_needs_reentry"
  | "cli_config_missing"
  | "cli_config_invalid";

/** Nơi nhận nội dung. `mark` đổi khi dữ liệu có thể tới nơi khác (đổi cách gọi, địa chỉ, model, tài khoản); không chứa địa chỉ hay key. */
export interface ReviewRecipient {
  readonly mark: string;
  readonly provider: "claude-cli" | "anthropic-api";
  /** CLI được cấu hình gửi tới một địa chỉ khác Anthropic. Với API thì luôn là gateway của app. */
  readonly gateway: boolean;
  /** Mã băm từng phần của nơi nhận, để nói được cái gì đã đổi mà không lưu giá trị. */
  readonly parts: { readonly way: string; readonly address: string; readonly model: string; readonly account: string };
  /** Trần ký tự một lần gọi; `null` khi nơi nhận không đặt. */
  readonly maxChars: number | null;
}

export type RecipientResult = { readonly ok: true; readonly recipient: ReviewRecipient } | { readonly ok: false; readonly reason: ReviewAiProblem };

export interface SessionReviewRuntime {
  /** AI đang cấu hình của app, đọc lại mỗi lần. Không gọi mạng, không ghi gì. `dataDir`: `null` là chỗ mặc định. */
  recipient(dataDir: string | null): Promise<RecipientResult>;
  ai(dataDir: string | null): CoachAi;
}
