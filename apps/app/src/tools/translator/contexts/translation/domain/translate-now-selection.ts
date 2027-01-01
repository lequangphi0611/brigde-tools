import type { ContentTranslation, TranslationJob } from "./translation-job.ts";

/**
 * Nội dung cần dịch ngay của một issue (011): có chữ, chưa có bản dịch hiện hành (không có hoặc `sourceHash` khác `hash`),
 * và không nằm trong job `queued`/`running` của issue. Nội dung trong job `failed`, hay job chờ đang bị giữ (018), thì tính. Giữ thứ tự đầu vào.
 */
export function translateNowSelection(
  contents: ReadonlyArray<{ readonly contentId: string; readonly hash: string; readonly text: string }>,
  translations: readonly ContentTranslation[],
  jobs: readonly TranslationJob[],
): string[] {
  const current = new Map(translations.map((t) => [t.contentId, t.sourceHash]));
  const inFlight = new Set(jobs.filter((j) => j.status === "running" || (j.status === "queued" && !j.held)).flatMap((j) => j.items.map((i) => i.contentId)));
  return contents
    .filter((c) => c.text.trim() !== "" && current.get(c.contentId) !== c.hash && !inFlight.has(c.contentId))
    .map((c) => c.contentId);
}
