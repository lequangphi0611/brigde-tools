import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { QueuePauseStore } from "../application/queue-pause-store.port.ts";

const KEY = "translation.queuePaused";

/** Adapter `QueuePauseStore` trên `SettingStore`: khoá `translation.queuePaused` = "1" khi tạm dừng, không có khoá khi chạy. */
export class SettingQueuePauseStore implements QueuePauseStore {
  constructor(private readonly settings: SettingStore) {}

  isPaused(): boolean {
    return this.settings.get(KEY) === "1";
  }

  setPaused(paused: boolean): void {
    if (paused) this.settings.set(KEY, "1");
    else this.settings.delete(KEY);
  }
}
