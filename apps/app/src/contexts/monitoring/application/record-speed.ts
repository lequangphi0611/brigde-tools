import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { MachineReading } from "../../../shared/ports/machine-probe.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf, type VnDate } from "../../../shared/vn-date.ts";
import { machineDayOf, mergeMachineDay, type MachineDay } from "../domain/machine.ts";
import { addTiming, hourOf, MAX_BELIEVABLE_MS, NO_TIMINGS, oldestKeptSpeedDay, oldestKeptSpeedHour, raiseMax, type SpeedHour, type SpeedSeries, type SpeedTotals, type Timing } from "../domain/speed.ts";
import { speedDroppedLine, speedFailedLine } from "./speed-line.ts";
import type { SpeedRepository } from "./speed-repository.port.ts";

/** Số chuỗi tối đa chờ ghi trong RAM (một chuỗi = một route, hệ ngoài hay hàng chờ trong một giờ). Đủ cho nhiều giờ DB hỏng. */
export const MAX_PENDING_SPEED = 2_000;

export interface RecordSpeedDeps {
  readonly speed: SpeedRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Mã SQLite của lỗi, nếu là lỗi lưu trữ. */
  readonly sqliteCodeOf: (e: unknown) => number | undefined;
}

/**
 * Gộp số đo tốc độ và máy trong RAM (222, ADR-0086); `flush` mới ghi, do `MeasureMachine` gọi theo nhịp. `record`, `raise`, `machine` không I/O và
 * **không bao giờ ném**, nên gọi được ở mọi nơi kể cả trong transaction. Ghi hỏng thì giữ lại tới nhịp sau; một chuỗi lần hỏng chỉ in một dòng log.
 */
export class RecordSpeed {
  private pending = new Map<string, SpeedHour>();
  private machineDays = new Map<VnDate, MachineDay>();
  private prunedOn: VnDate | null = null;
  private failing = false;
  private dropped = 0;

  constructor(private readonly deps: RecordSpeedDeps) {}

  record(timing: Timing): void {
    const ms = Math.round(timing.ms);
    if (!(ms >= 0) || (timing.kind !== "wait" && ms > MAX_BELIEVABLE_MS)) return;
    this.change(timing, (t) => addTiming(t, ms, timing.outcome));
  }

  /** Việc còn đang chờ: nâng số chờ lâu nhất của giờ, không tính thêm lần nào. */
  raise(series: SpeedSeries, waitedMs: number): void {
    const ms = Math.round(waitedMs);
    if (ms > 0) this.change(series, (t) => raiseMax(t, ms));
  }

  machine(reading: MachineReading): void {
    const now = this.deps.clock.now();
    const read = machineDayOf(vnDateOf(now), now.toISOString(), reading);
    const earlier = this.machineDays.get(read.day);
    this.machineDays.set(read.day, earlier ? mergeMachineDay(earlier, read) : read);
  }

  /** Ghi mọi số đang chờ trong một transaction. Hỏng thì giữ lại. Chỉ gọi khi không ở trong transaction nào. */
  flush(): void {
    if (this.pending.size === 0 && this.machineDays.size === 0) return;
    const { speed, unitOfWork, clock, sqliteCodeOf } = this.deps;
    try {
      const today = vnDateOf(clock.now());
      unitOfWork.run(() => {
        if (this.prunedOn !== today) speed.deleteBefore(oldestKeptSpeedHour(today), oldestKeptSpeedDay(today));
        for (const hour of this.pending.values()) speed.add(hour);
        for (const day of this.machineDays.values()) speed.addMachine(day);
      });
      this.prunedOn = today;
      this.pending.clear();
      this.machineDays.clear();
      this.failing = false;
      if (this.dropped > 0) this.safeLog(speedDroppedLine(this.dropped));
      this.dropped = 0;
    } catch (e) {
      if (!this.failing) this.safeLog(speedFailedLine(sqliteCodeOf(e)));
      this.failing = true;
    }
  }

  /** Bỏ mọi số đang chờ và lần dọn gần nhất, như khi app vừa chạy lại (harness `/reset`). */
  restart(): void {
    this.pending.clear();
    this.machineDays.clear();
    this.prunedOn = null;
    this.failing = false;
    this.dropped = 0;
  }

  private change({ kind, tool, name }: SpeedSeries, next: (totals: SpeedTotals) => SpeedTotals): void {
    try {
      const hour = hourOf(this.deps.clock.now());
      const key = JSON.stringify([hour, kind, tool, name]);
      const current = this.pending.get(key);
      if (current === undefined && this.pending.size >= MAX_PENDING_SPEED) this.dropped++;
      else this.pending.set(key, { hour, kind, tool, name, ...next(current ?? NO_TIMINGS) });
    } catch {
      // đo tốc độ không được làm hỏng việc đang chạy
    }
  }

  private safeLog(line: string): void {
    try {
      this.deps.log(line);
    } catch {
      // log lỗi không được làm hỏng việc ghi
    }
  }
}
