import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Dòng log `[tracking] CLOSED_SINCE_STARTED count=<n>` (229): chỉ số. */
export function formatClosedSinceStartedLine(count: number): string {
  return `[tracking] CLOSED_SINCE_STARTED count=${count}`;
}

/**
 * Bắt đầu tính "Đóng từ lúc" (229) cho issue đã đóng mà chưa có mốc, gồm cả issue đã rời board nên poll không bao giờ thấy lại: lấy lúc
 * chạy, không đoán giờ đóng thật, để 230 không dọn nhầm. Composition root chạy một lần lúc khởi động, trước poller. Idempotent: mốc đã
 * có thì giữ; in một dòng khi có issue được đặt.
 */
export class StartClosedSince {
  constructor(
    private readonly deps: {
      readonly repository: Pick<TrackingRepository, "startClosedSince">;
      readonly unitOfWork: UnitOfWork;
      readonly clock: Clock;
      readonly log: (line: string) => void;
    },
  ) {}

  /** Trả số issue vừa được đặt mốc. */
  run(): number {
    const { repository, unitOfWork, clock, log } = this.deps;
    const count = unitOfWork.run(() => repository.startClosedSince(clock.now().toISOString()));
    if (count > 0) log(formatClosedSinceStartedLine(count));
    return count;
  }
}
