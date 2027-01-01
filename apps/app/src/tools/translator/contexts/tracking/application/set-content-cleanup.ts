import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { cacheCutoff, type CleanupRule } from "../domain/content-cleanup.ts";
import type { CachedTranslations } from "./cached-translations.port.ts";
import type { ContentCleanupStore } from "./content-cleanup-store.port.ts";
import { cleanupPreviewId, type FindCleanableIssues } from "./find-cleanable-issues.ts";

export type SetContentCleanupResult =
  /** `changed: false`: luật đã đúng như vậy, không ghi gì. */
  | { readonly kind: "ok"; readonly rule: CleanupRule | null; readonly changed: boolean }
  /** Việc này làm nhiều issue hơn bị dọn mà chưa kèm bản xem trước. */
  | { readonly kind: "preview_required" }
  /** Danh sách đã khác lúc xem trước. */
  | { readonly kind: "preview_outdated" };

/**
 * Bật, chỉnh hay tắt dọn nội dung issue đã đóng (230, ADR-0089). Bật, hay hạ số ngày, thì phải kèm `previewId` của danh sách vừa xem và danh sách đó phải còn
 * đúng. Nâng số ngày hay tắt thì không cần. (231) Luật bật từ trước khi có phần bộ đệm thì
 * chưa dọn bộ đệm, tới khi admin gửi `previewId` của một lần xem trước mới (giữ nguyên số ngày cũng được). Không xoá gì ở đây. Người gọi đã kiểm `isCleanupDays`.
 */
export class SetContentCleanup {
  constructor(private readonly deps: { readonly finder: FindCleanableIssues; readonly cache: Pick<CachedTranslations, "sizeOfOlder">; readonly store: ContentCleanupStore; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  disable(): SetContentCleanupResult {
    const { store, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      if (store.rule() === null) return { kind: "ok", rule: null, changed: false };
      store.saveRule(null);
      return { kind: "ok", rule: null, changed: true };
    });
  }

  enable(afterDays: number, previewId: string | null, userId: number): SetContentCleanupResult {
    const { finder, cache, store, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): SetContentCleanupResult => {
      const current = store.rule();
      const addsCache = previewId !== null && current?.includesCache !== true;
      if (current?.afterDays === afterDays && !addsCache) return { kind: "ok", rule: current, changed: false };
      const now = clock.now();
      const deletesMore = current === null || afterDays < current.afterDays;
      if (deletesMore && previewId === null) return { kind: "preview_required" };
      if ((deletesMore || addsCache) && previewId !== cleanupPreviewId(afterDays, finder.find(afterDays, now).issues, cache.sizeOfOlder(cacheCutoff(afterDays, now)))) return { kind: "preview_outdated" };
      const rule = { afterDays, enabledAt: now.toISOString(), enabledBy: userId, includesCache: deletesMore || addsCache || current.includesCache };
      store.saveRule(rule);
      return { kind: "ok", rule, changed: true };
    });
  }
}
