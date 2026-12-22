import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { EngineRunRecordStore } from "../application/engine-run-record-store.port.ts";
import type { EngineRunRecord } from "../domain/engine-run-record.ts";
import type { JobKeySource } from "../domain/translation-job.ts";
import type { TranslationProviderId } from "../domain/translation-provider.ts";

const KEY = "translation.lastEngineRun";
/** (116) Gồm ba mã lỗi key của job (`key_rejected`, `rate_limited`, `key_unavailable`): worker ghi mã đã phân loại. */
const OUTCOMES: ReadonlySet<string> = new Set([
  "ok",
  "not_configured",
  "input_too_large",
  "output_too_large",
  "timeout",
  "process_failed",
  "bad_output",
  "internal",
  "key_rejected",
  "rate_limited",
  "key_unavailable",
]);
const PROVIDERS: ReadonlySet<string> = new Set<TranslationProviderId>(["claude-cli", "anthropic-api"]);
const KEY_SOURCES: ReadonlySet<string> = new Set<JobKeySource>(["app", "user", "cli"]);

/** Adapter `EngineRunRecordStore` trên `SettingStore` (khoá `translation.lastEngineRun`, JSON `{ at, outcome, provider?, keySource? }`). */
export class SettingEngineRunRecordStore implements EngineRunRecordStore {
  constructor(private readonly settings: SettingStore) {}

  last(): EngineRunRecord | null {
    const raw = this.settings.get(KEY);
    if (raw === null) return null;
    try {
      const v = JSON.parse(raw) as Record<string, unknown>;
      if (typeof v.at !== "string" || typeof v.outcome !== "string" || !OUTCOMES.has(v.outcome)) return null;
      // (072) Bản ghi cũ không có `provider`, hoặc giá trị lạ → vắng (không lỗi).
      const provider = typeof v.provider === "string" && PROVIDERS.has(v.provider) ? (v.provider as TranslationProviderId) : undefined;
      // (116) Bản ghi trước 116 không có `keySource`, hoặc giá trị lạ → vắng.
      const keySource = typeof v.keySource === "string" && KEY_SOURCES.has(v.keySource) ? (v.keySource as JobKeySource) : undefined;
      return {
        at: v.at,
        outcome: v.outcome as EngineRunRecord["outcome"],
        ...(provider !== undefined ? { provider } : {}),
        ...(keySource !== undefined ? { keySource } : {}),
      };
    } catch {
      return null;
    }
  }

  record(record: EngineRunRecord): void {
    this.settings.set(KEY, JSON.stringify(record));
  }
}
