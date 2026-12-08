import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { EngineRunRecordStore } from "../application/engine-run-record-store.port.ts";
import type { EngineRunRecord } from "../domain/engine-run-record.ts";

const KEY = "translation.lastEngineRun";
const OUTCOMES: ReadonlySet<string> = new Set(["ok", "not_configured", "input_too_large", "timeout", "process_failed", "bad_output", "internal"]);

/** Adapter `EngineRunRecordStore` trên `SettingStore` (khoá `translation.lastEngineRun`, JSON). */
export class SettingEngineRunRecordStore implements EngineRunRecordStore {
  constructor(private readonly settings: SettingStore) {}

  last(): EngineRunRecord | null {
    const raw = this.settings.get(KEY);
    if (raw === null) return null;
    try {
      const v = JSON.parse(raw) as Record<string, unknown>;
      if (typeof v.at !== "string" || typeof v.outcome !== "string" || !OUTCOMES.has(v.outcome)) return null;
      return { at: v.at, outcome: v.outcome as EngineRunRecord["outcome"] };
    } catch {
      return null;
    }
  }

  record(record: EngineRunRecord): void {
    this.settings.set(KEY, JSON.stringify(record));
  }
}
