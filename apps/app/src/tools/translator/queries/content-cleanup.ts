import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { CachedTranslations, CachedTranslationsSize } from "../contexts/tracking/application/cached-translations.port.ts";
import type { CleanupRun, ContentCleanupStore } from "../contexts/tracking/application/content-cleanup-store.port.ts";
import { cleanupPreviewId, type FindCleanableIssues } from "../contexts/tracking/application/find-cleanable-issues.ts";
import type { IssueTranslations } from "../contexts/tracking/application/issue-translations.port.ts";
import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { cacheCutoff, CLEANUP_DAYS, type CleanupHold } from "../contexts/tracking/domain/content-cleanup.ts";
import { titleContentId } from "../contexts/tracking/domain/content.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { AccountNames } from "../shared/ports/account-names.port.ts";

/** Việc dọn nội dung issue đã đóng đang đặt thế nào (230). */
export interface ContentCleanupView {
  /** `null` = tắt. `enabledBy`: tên admin, `null` khi tài khoản không còn. `includesCache: false`: bật trước 231, bộ đệm chưa được dọn tới khi xem trước lại. */
  readonly rule: { readonly afterDays: number; readonly enabledAt: string; readonly enabledBy: string | null; readonly includesCache: boolean } | null;
  readonly days: { readonly min: number; readonly max: number; readonly suggested: number };
  readonly running: boolean;
  /** Số issue hiện chỉ còn title vì đã dọn. */
  readonly cleanedIssues: number;
  readonly lastRun: CleanupRun | null;
}

export interface CleanupPreviewIssue {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly url: string | null;
  readonly title: string;
  /** Title tiếng Việt đang có; `null` khi chưa dịch. */
  readonly titleTranslation: string | null;
  readonly closedSince: string;
  /** Cỡ chữ của nội dung, comment và bản dịch sẽ xoá. */
  readonly bytes: number;
  /** App không còn quét issue này: lúc dọn sẽ hỏi lại GitHub, có thể không dọn. */
  readonly askGitHub: boolean;
}

export interface CleanupPreview {
  readonly afterDays: number;
  /** Gửi lại khi bật để chứng tỏ admin đã xem đúng danh sách này. */
  readonly previewId: string;
  /** Đủ mọi issue, đóng lâu nhất trước. */
  readonly issues: readonly CleanupPreviewIssue[];
  readonly bytes: number;
  /** (231) Bản dịch cũ trong bộ đệm cũng sẽ xoá; không nằm trong `bytes`. Không có danh sách: bộ đệm không biết đoạn nào của issue nào. */
  readonly cache: CachedTranslationsSize;
  readonly kept: Readonly<Record<CleanupHold, number>>;
}

/** Read model (ADR-0013, 230): trạng thái việc dọn và danh sách sẽ dọn. Chỉ đọc, mỗi phương thức một `UnitOfWork`. */
export class ContentCleanupQuery {
  constructor(
    private readonly deps: {
      readonly tracking: TrackingRepository;
      readonly jobs: TranslationJobRepository;
      readonly translations: IssueTranslations;
      readonly finder: FindCleanableIssues;
      readonly cache: Pick<CachedTranslations, "sizeOfOlder">;
      readonly store: ContentCleanupStore;
      readonly isRunning: () => boolean;
      readonly accountNames: AccountNames;
      readonly unitOfWork: UnitOfWork;
      readonly clock: Clock;
    },
  ) {}

  get(): ContentCleanupView {
    const { tracking, store, accountNames, unitOfWork, isRunning } = this.deps;
    return unitOfWork.run(() => {
      const rule = store.rule();
      return {
        rule: rule && { ...rule, enabledBy: accountNames.usernamesOf([rule.enabledBy]).get(rule.enabledBy) ?? null },
        days: CLEANUP_DAYS,
        running: isRunning(),
        cleanedIssues: tracking.countCleaned(),
        lastRun: store.lastRun(),
      };
    });
  }

  preview(afterDays: number): CleanupPreview {
    const { tracking, jobs, translations, finder, cache, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => {
      const now = clock.now();
      const found = finder.find(afterDays, now);
      const cached = cache.sizeOfOlder(cacheCutoff(afterDays, now));
      const ids = found.issues.map((i) => i.issue.id);
      const titleIds = ids.map(titleContentId);
      const contentBytes = tracking.cleanableBytesOf(ids);
      const translationBytes = translations.bytesOf(ids, titleIds);
      const cards = tracking.listIssueCards(ids);
      const titles = new Map(tracking.listTitles(ids).map((t) => [t.issueId, t.text]));
      const translated = new Map(jobs.listTranslations(titleIds).map((t) => [t.contentId, t.text]));
      const issues = found.issues.map(({ issue, askGitHub }): CleanupPreviewIssue => ({
        id: issue.id,
        repo: issue.repo,
        number: issue.number,
        url: issue.url,
        title: titles.get(issue.id) ?? cards.get(issue.id)?.title ?? "",
        titleTranslation: translated.get(titleContentId(issue.id)) ?? null,
        closedSince: issue.closedSince!,
        bytes: (contentBytes.get(issue.id) ?? 0) + (translationBytes.get(issue.id) ?? 0),
        askGitHub,
      }));
      return { afterDays, previewId: cleanupPreviewId(afterDays, found.issues, cached), issues, bytes: issues.reduce((sum, i) => sum + i.bytes, 0), cache: cached, kept: found.kept };
    });
  }
}
