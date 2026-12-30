import type { ExternalOutcome } from "./ports/external-calls.port.ts";

/** Chưa gọi tới AI, hoặc người dùng đã bỏ. */
const NOT_CALLED: ReadonlySet<string> = new Set(["aborted", "credential_unsupported", "not_configured", "input_too_large"]);
/** AI từ chối key. */
const KEY_REFUSED: ReadonlySet<string> = new Set(["key_rejected", "access_denied"]);

/**
 * Lý do hỏng của một lần gọi AI (AI core hoặc phần dịch) là kết quả gì (222). Key riêng của người dùng bị từ chối thì AI vẫn chạy tốt; key chung của
 * app bị từ chối thì với mọi người AI đang hỏng. Lý do lạ tính là hỏng.
 */
export function aiOutcomeOf(reason: string, ownKey: boolean): ExternalOutcome {
  if (NOT_CALLED.has(reason)) return "uncounted";
  if (reason === "rate_limited") return "limited";
  if (reason === "output_too_large" || (ownKey && KEY_REFUSED.has(reason))) return "ok";
  return "failed";
}
