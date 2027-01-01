import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { CleanupRule } from "../domain/content-cleanup.ts";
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
 * đúng. Nâng số ngày hay tắt thì không cần. Không xoá gì ở đây. Người gọi đã kiểm `isCleanupDays`.
 */
export class SetContentCleanup {
  constructor(private readonly deps: { readonly finder: FindCleanableIssues; readonly store: ContentCleanupStore; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  disable(): SetContentCleanupResult {
    const { store, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      if (store.rule() === null) return { kind: "ok", rule: null, changed: false };
      store.saveRule(null);
      return { kind: "ok", rule: null, changed: true };
    });
  }

  enable(afterDays: number, previewId: string | null, userId: number): SetContentCleanupResult {
    const { finder, store, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): SetContentCleanupResult => {
      const current = store.rule();
      if (current?.afterDays === afterDays) return { kind: "ok", rule: current, changed: false };
      const now = clock.now();
      if (current === null || afterDays < current.afterDays) {
        if (previewId === null) return { kind: "preview_required" };
        if (previewId !== cleanupPreviewId(afterDays, finder.find(afterDays, now).issues)) return { kind: "preview_outdated" };
      }
      const rule = { afterDays, enabledAt: now.toISOString(), enabledBy: userId };
      store.saveRule(rule);
      return { kind: "ok", rule, changed: true };
    });
  }
}
