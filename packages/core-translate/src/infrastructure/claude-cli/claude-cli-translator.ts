import { assertValidTranslationRequest } from "../../application/translation-request.ts";
import { TranslationFailure } from "../../application/translation-failure.ts";
import type { TranslateOptions, TranslationRequest, TranslationResult, Translator } from "../../application/translator.port.ts";
import { ClaudeCliProvider, loadCliConfig, type AiCallFailure } from "@app/ai-core";
import { aiTranslationErrorOf, translateViaAiProvider, type AiTranslationMessages } from "../ai-translator.ts";

const CLI_MESSAGES: AiTranslationMessages = {
  timeout: "Claude CLI chạy quá thời gian cho phép",
  process_failed: "Claude CLI chạy thất bại",
  bad_output: "Claude CLI trả kết quả không hợp lệ",
  input_too_large: "Nội dung vượt giới hạn độ dài gửi tới Claude CLI",
  output_too_large: "Bản dịch vượt giới hạn output token của Claude CLI",
};

/**
 * Lỗi của một lần gọi AI → `AbortError` (khi `aborted`) hoặc `TranslationFailure`, với message của Claude CLI.
 * `credential_unsupported` và các lý do của provider gọi gateway (069) không xảy ra với CLI (không truyền credential);
 * vẫn map an toàn thành `process_failed`. Chỉ export cho test, không ở API công khai.
 */
export function translationErrorOf(e: AiCallFailure): Error {
  return aiTranslationErrorOf(e, CLI_MESSAGES);
}

/**
 * Adapter `Translator` gọi `claude -p` (ADR-0003, ADR-0006). Đọc cấu hình mỗi lần dịch, dựng `ClaudeCliProvider` rồi giao phần
 * trung tính cho đường dịch qua AI core (070, D-1, cùng đường với `AiTranslator`). Các lần gọi con chạy tuần tự.
 * Message lỗi không bao giờ chứa nội dung issue.
 */
export class ClaudeCliTranslator implements Translator {
  constructor(private readonly configPath: string) {}

  async translate(request: TranslationRequest, options?: TranslateOptions): Promise<TranslationResult> {
    assertValidTranslationRequest(request);
    const loaded = await loadCliConfig(this.configPath);
    if (!loaded.ok) throw new TranslationFailure("not_configured", loaded.problem, loaded.code, undefined, loaded.field);
    const config = loaded.config;
    const provider = new ClaudeCliProvider(config); // cấu hình đã đọc một lần, không đọc lại cho provider
    return translateViaAiProvider(request, options, { provider, maxInputChars: config.maxInputChars, messages: CLI_MESSAGES });
  }
}
