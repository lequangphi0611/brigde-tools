import { CLAUDE_CLI_PROMPT_VERSION, type EngineVersion } from "@app/core-translate";

/** Tiền tố `configuredModel` của provider `anthropic-api` trong khoá cache (071, D-6; ADR-0042). */
export const API_CONFIGURED_MODEL_PREFIX = "anthropic-api:";

/**
 * `EngineVersion` của job dịch qua `anthropic-api` (071, D-6; ADR-0042): cùng prompt với CLI (`AiTranslator`), provider + model
 * của key mã hoá vào `configuredModel` để cache tách theo provider và theo model, không đổi kiểu của `core-translate` hay bảng
 * `translation`. Phía CLI giữ `claudeCliEngineVersion` nguyên văn (dòng cache cũ vẫn trúng). Base URL không vào khoá.
 */
export function apiEngineVersion(model: string): EngineVersion {
  return { promptVersion: CLAUDE_CLI_PROMPT_VERSION, configuredModel: `${API_CONFIGURED_MODEL_PREFIX}${model}` };
}
