import type { QueuePauseStore } from "./queue-pause-store.port.ts";

/** Tạm dừng hàng đợi dịch (006b): worker không lấy job mới; job đang dịch chạy nốt. Idempotent; chỉ log khi đổi trạng thái. */
export class PauseQueue {
  constructor(private readonly deps: { readonly store: QueuePauseStore; readonly log: (line: string) => void }) {}

  run(): void {
    if (this.deps.store.isPaused()) return;
    this.deps.store.setPaused(true);
    try {
      this.deps.log("[queue] PAUSE");
    } catch {
      // log lỗi không đổi kết quả
    }
  }
}

/** Bật lại hàng đợi dịch (006b). Người gọi nudge worker sau khi xong. Idempotent. */
export class ResumeQueue {
  constructor(private readonly deps: { readonly store: QueuePauseStore; readonly log: (line: string) => void }) {}

  run(): void {
    if (!this.deps.store.isPaused()) return;
    this.deps.store.setPaused(false);
    try {
      this.deps.log("[queue] RESUME");
    } catch {
      // log lỗi không đổi kết quả
    }
  }
}
