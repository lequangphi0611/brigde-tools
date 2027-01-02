import type { ContentTranslation, JobErrorCode, TranslationJob } from "./translation-job.ts";

export type ContentJobState = "queued" | "running" | "retrying" | "failed";

export interface ContentTranslationView {
  readonly text: string;
  /** Bản dịch dựng từ text gốc cũ (`sourceHash` khác `hash` hiện tại). */
  readonly stale: boolean;
  readonly translatedAt: string;
}

export interface ContentJobView {
  readonly state: ContentJobState;
  readonly lastError: JobErrorCode | null;
  readonly nextAttemptAt: string | null;
}

export interface ContentTranslationStatus {
  readonly translation: ContentTranslationView | null;
  readonly job: ContentJobView | null;
}

/**
 * Trạng thái dịch của một nội dung (008), suy ra từ dữ liệu có sẵn, không lưu. Hai chiều độc lập: bản dịch
 * (không có / hiện hành / cũ) và job. Ưu tiên job: running > retrying (queued có lastError) > queued > failed > null.
 * Job không chứa `contentId` thì bị bỏ qua; job chờ đang bị giữ (018) cũng vậy.
 */
export function contentTranslationStatus(
  content: { readonly contentId: string; readonly hash: string },
  translation: ContentTranslation | undefined,
  jobs: readonly TranslationJob[],
): ContentTranslationStatus {
  const view: ContentTranslationView | null = translation
    ? { text: translation.text, stale: translation.sourceHash !== content.hash, translatedAt: translation.translatedAt }
    : null;
  const own = jobs.filter((j) => j.items.some((i) => i.contentId === content.contentId));
  const running = own.find((j) => j.status === "running");
  if (running) return { translation: view, job: { state: "running", lastError: running.lastError, nextAttemptAt: null } };
  const queued = own.find((j) => j.status === "queued" && !j.held);
  if (queued) {
    return queued.lastError !== null
      ? { translation: view, job: { state: "retrying", lastError: queued.lastError, nextAttemptAt: queued.nextAttemptAt } }
      : { translation: view, job: { state: "queued", lastError: null, nextAttemptAt: queued.nextAttemptAt } };
  }
  const failed = own.find((j) => j.status === "failed");
  if (failed) return { translation: view, job: { state: "failed", lastError: failed.lastError, nextAttemptAt: null } };
  return { translation: view, job: null };
}
