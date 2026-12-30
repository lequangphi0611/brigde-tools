import { TranslationFailure, type Translator } from "@app/core-translate";
import { aiOutcomeOf } from "../../../../../shared/ai-outcome.ts";
import { measuredCall, type ExternalCalls, type ExternalOutcome } from "../../../../../shared/ports/external-calls.port.ts";

function outcomeOf(e: unknown, ownKey: boolean): ExternalOutcome {
  if (e instanceof TranslationFailure) return aiOutcomeOf(e.detail === undefined || e.reason !== "process_failed" ? e.reason : e.detail, ownKey);
  return e instanceof Error && e.name === "AbortError" ? "uncounted" : "failed";
}

/**
 * Engine dịch có đo thời gian (222). Đặt bên trong cache, nên trúng cache thì không tính là một lần gọi AI. Một lượt dịch tính một lần, dù nội dung dài
 * phải chia nhiều phần. `ownKey`: lượt này dùng key riêng của người yêu cầu.
 */
export function measuredTranslator(inner: Translator, calls: ExternalCalls, ownKey = false): Translator {
  return {
    translate: (request, options) => measuredCall(calls, "ai", "translator", () => inner.translate(request, options), { value: () => "ok", error: (e) => outcomeOf(e, ownKey) }),
  };
}
