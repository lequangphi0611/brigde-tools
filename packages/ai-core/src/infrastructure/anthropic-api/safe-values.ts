/** Bộ lọc giá trị được phép in ra (064, D-5): mọi thứ từ hệ ngoài (model, type, errorCode, stop_reason) đi qua đây. */

const CLAUDE_ID = /^(anthropic\/)?claude-[a-z0-9][a-z0-9.-]{0,62}(@[a-z0-9.-]{1,32})?$/;
const ERROR_CODE = /^[a-z0-9_]{1,64}$/;

/** Danh sách `ErrorType` của SDK 1.19.0 (`resources/shared.d.ts`). */
const ERROR_TYPES = [
  "invalid_request_error",
  "authentication_error",
  "billing_error",
  "permission_error",
  "not_found_error",
  "rate_limit_error",
  "timeout_error",
  "api_error",
  "overloaded_error",
  "memory_precondition_failed_error",
  "memory_path_conflict_error",
  "conflict_error",
] as const;

const STOP_REASONS = ["end_turn", "max_tokens", "stop_sequence", "tool_use", "pause_turn", "refusal", "model_context_window_exceeded"] as const;

const SEMVER = /^\d+\.\d+\.\d+(?:[-+.][A-Za-z0-9.]{1,24})?$/;

export function isClaudeId(id: unknown): id is string {
  return typeof id === "string" && CLAUDE_ID.test(id);
}

/** Tên model được in: id Claude thì giữ nguyên, khác thì `custom`. */
export function safeModel(id: unknown): string {
  return isClaudeId(id) ? id : "custom";
}

/** `type` lỗi: giá trị trong `ErrorType`, khác -> `other`, vắng -> `null`. */
export function safeErrorType(type: unknown): string | null {
  if (type === null || type === undefined) return null;
  return typeof type === "string" && (ERROR_TYPES as readonly string[]).includes(type) ? type : "other";
}

/** `errorCode`: khớp mẫu thì giữ, khác -> `other`, vắng -> `null`. */
export function safeErrorCode(code: unknown): string | null {
  if (code === null || code === undefined) return null;
  return typeof code === "string" && ERROR_CODE.test(code) ? code : "other";
}

export function safeStopReason(reason: unknown): string {
  return typeof reason === "string" && (STOP_REASONS as readonly string[]).includes(reason) ? reason : "other";
}

export function safeLiteLlmVersion(header: string | null | undefined): string {
  const v = header?.trim();
  return v !== undefined && SEMVER.test(v) ? v : "unknown";
}
