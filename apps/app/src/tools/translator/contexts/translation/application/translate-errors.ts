import type { ErrorReport } from "../../../../../shared/ports/error-reporter.port.ts";
import type { JobErrorCode } from "../domain/translation-job.ts";
import type { TranslateOutcome } from "./translate-line.ts";

/** AI hoặc gateway không trả lời dùng được. Mã khác là cấu hình, giới hạn, hoặc lỗi của app. */
const AI_FAILURES: ReadonlySet<JobErrorCode> = new Set<JobErrorCode>(["timeout", "process_failed", "bad_output", "key_rejected", "rate_limited"]);

/**
 * Lỗi của một lần xử lý job dịch (221); `null` = không cần báo. Hẹn thử lại thì chưa báo, vì phần lớn tự qua. Chờ key thì báo ngay: loại chờ này không
 * có trần số lần nên có thể không bao giờ thành "hỏng". Key riêng của người yêu cầu bị từ chối hay hết hạn mức là việc của họ, không phải AI hỏng.
 */
export function translateErrorOf(o: TranslateOutcome): ErrorReport | null {
  const base = { tool: "translator", source: "translate" } as const;
  if (o.kind === "storage" || o.kind === "internal") return { ...base, kind: "system", code: "translate_failed", detail: o.kind, userId: null };
  if (o.kind !== "fail" && o.kind !== "wait") return null;
  const userId = o.requester ?? null;
  const ownKey = userId !== null && (o.reason === "key_unavailable" || (o.keySource === "user" && (o.reason === "key_rejected" || o.reason === "rate_limited")));
  if (ownKey) return { ...base, kind: "input", code: "translate_failed", detail: o.reason, userId };
  if (AI_FAILURES.has(o.reason)) return { ...base, kind: "external", code: "ai_failed", detail: o.reason, userId };
  return { ...base, kind: "system", code: "translate_failed", detail: o.reason, userId };
}
