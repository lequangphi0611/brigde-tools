import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { CleanupRun, ContentCleanupStore } from "../application/content-cleanup-store.port.ts";
import { isCleanupDays, type CleanupRule } from "../domain/content-cleanup.ts";

export const CONTENT_CLEANUP_RULE_KEY = "tracking.contentCleanup";
export const CONTENT_CLEANUP_RUN_KEY = "tracking.contentCleanupRun";

const isInstant = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** Lượt dọn lưu trước 231 không có số của bộ đệm. */
const countOf = (v: unknown): number => (typeof v === "number" ? v : 0);

/** Adapter `ContentCleanupStore` trên `SettingStore`. Luật có số ngày ngoài khoảng cho phép cũng coi là hỏng: thà không dọn. Luật lưu trước 231 thì chưa gồm bộ đệm. */
export class SettingContentCleanupStore implements ContentCleanupStore {
  constructor(private readonly settings: SettingStore) {}

  rule(): CleanupRule | null {
    const v = this.read<CleanupRule>(CONTENT_CLEANUP_RULE_KEY);
    return v !== null && typeof v.afterDays === "number" && isCleanupDays(v.afterDays) && isInstant(v.enabledAt) && typeof v.enabledBy === "number" ? { ...v, includesCache: v.includesCache === true } : null;
  }

  saveRule(rule: CleanupRule | null): void {
    if (rule === null) this.settings.delete(CONTENT_CLEANUP_RULE_KEY);
    else this.settings.set(CONTENT_CLEANUP_RULE_KEY, JSON.stringify(rule));
  }

  lastRun(): CleanupRun | null {
    const v = this.read<CleanupRun>(CONTENT_CLEANUP_RUN_KEY);
    return v !== null && isInstant(v.startedAt) && isInstant(v.finishedAt) && [v.cleaned, v.bytes, v.unconfirmed].every((n) => typeof n === "number") && (v.githubFailed === null || typeof v.githubFailed === "string") ? { ...v, cacheEntries: countOf(v.cacheEntries), cacheBytes: countOf(v.cacheBytes) } : null;
  }

  saveRun(run: CleanupRun): void {
    this.settings.set(CONTENT_CLEANUP_RUN_KEY, JSON.stringify(run));
  }

  private read<T>(key: string): T | null {
    const raw = this.settings.get(key);
    if (raw === null) return null;
    try {
      const value = JSON.parse(raw) as unknown;
      return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as T) : null;
    } catch {
      return null;
    }
  }
}
