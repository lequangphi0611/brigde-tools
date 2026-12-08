import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { PollRecordStore } from "../application/poll-record-store.port.ts";
import type { PollRecord, PollRecordStatus } from "../domain/poll-record.ts";

const LAST_KEY = "tracking.lastPoll";
const LAST_SUCCESS_KEY = "tracking.lastPollSuccessAt";
const STATUSES: readonly PollRecordStatus[] = ["BASELINE", "OK", "PARTIAL", "FAIL"];

/** Adapter `PollRecordStore` trên `SettingStore` (không cần migration). */
export class SettingPollRecordStore implements PollRecordStore {
  constructor(private readonly settings: SettingStore) {}

  last(): PollRecord | null {
    const raw = this.settings.get(LAST_KEY);
    if (raw === null) return null;
    try {
      const v = JSON.parse(raw) as Record<string, unknown>;
      if (typeof v.finishedAt !== "string" || !STATUSES.includes(v.status as PollRecordStatus)) return null;
      const status = v.status as PollRecordStatus;
      return typeof v.reason === "string" ? { finishedAt: v.finishedAt, status, reason: v.reason } : { finishedAt: v.finishedAt, status };
    } catch {
      return null;
    }
  }

  lastSuccessAt(): string | null {
    return this.settings.get(LAST_SUCCESS_KEY);
  }

  record(record: PollRecord, success: boolean): void {
    this.settings.set(LAST_KEY, JSON.stringify(record));
    if (success) this.settings.set(LAST_SUCCESS_KEY, record.finishedAt);
  }
}
