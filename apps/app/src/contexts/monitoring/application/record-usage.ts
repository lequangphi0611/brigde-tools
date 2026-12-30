import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf, type VnDate } from "../../../shared/vn-date.ts";
import { ActiveUsers, oldestKeptDay, type Use } from "../domain/usage.ts";
import { usageFailedLine } from "./usage-line.ts";
import type { UsageRepository } from "./usage-repository.port.ts";

export interface RecordUsageDeps {
  readonly usage: UsageRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Mã SQLite của lỗi, nếu là lỗi lưu trữ. */
  readonly sqliteCodeOf: (e: unknown) => number | undefined;
}

/**
 * Ghi một lượt dùng (220, ADR-0086): cộng số của ngày VN, nâng số cùng lúc cao nhất, và ở lượt đầu tiên của mỗi ngày thì xoá số quá
 * hạn giữ. **Không bao giờ ném**: ghi hỏng thì bỏ lượt đó. Một chuỗi lần hỏng liên tiếp chỉ in một dòng log. Mở transaction riêng nên
 * chỉ gọi khi không ở trong transaction nào.
 */
export class RecordUsage {
  private readonly active = new ActiveUsers();
  private prunedOn: VnDate | null = null;
  private failing = false;

  constructor(private readonly deps: RecordUsageDeps) {}

  execute(use: Use): void {
    const { usage, unitOfWork, clock, log, sqliteCodeOf } = this.deps;
    try {
      const now = clock.now();
      const day = vnDateOf(now);
      const users = this.active.use(use.userId, now);
      unitOfWork.run(() => {
        if (this.prunedOn !== day) usage.deleteBefore(oldestKeptDay(day));
        usage.addUse(day, use);
        usage.raisePeak({ day, users, at: now.toISOString() });
      });
      this.prunedOn = day;
      this.failing = false;
    } catch (e) {
      if (!this.failing) log(usageFailedLine(sqliteCodeOf(e)));
      this.failing = true;
    }
  }

  /** Quên ai đang dùng và lần dọn gần nhất, như khi app vừa chạy lại (harness `/reset`). */
  restart(): void {
    this.active.clear();
    this.prunedOn = null;
    this.failing = false;
  }
}
