import type { TrackingRepository } from "../../tracking/application/tracking-repository.port.ts";
import type { TranslationJobRepository } from "../../translation/application/translation-job-repository.port.ts";
import type { ToastContent, ToastContentReader } from "../application/toast-content-reader.port.ts";

/**
 * Adapter `ToastContentReader` bọc phương thức đọc của Tracking (`getIssue`, `listTitles`, `getProject`) và
 * Translation (`listTranslations`), cùng mẫu `TrackingIssueContentReader` (ADR-0012). Title Việt hiện hành:
 * bản dịch `stale` vẫn dùng.
 */
export class IssueToastContentReader implements ToastContentReader {
  constructor(
    private readonly tracking: Pick<TrackingRepository, "getIssue" | "listTitles" | "getProject">,
    private readonly translations: Pick<TranslationJobRepository, "listTranslations">,
  ) {}

  read(projectId: string, issueId: string): ToastContent | undefined {
    if (!this.tracking.getIssue(issueId)) return undefined;
    const title = this.tracking.listTitles([issueId])[0];
    const translated = title ? this.translations.listTranslations([title.id])[0] : undefined;
    return { titleVi: translated?.text ?? null, projectTitle: this.tracking.getProject(projectId)?.title ?? null };
  }
}
