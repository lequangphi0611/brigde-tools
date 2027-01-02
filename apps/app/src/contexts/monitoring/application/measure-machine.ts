import type { MachineProbe, MachineReading } from "../../../shared/ports/machine-probe.port.ts";
import type { SpeedSeries } from "../domain/speed.ts";
import type { RecordSpeed } from "./record-speed.ts";

/** Nhịp đọc máy và ghi số đo. App bị tắt cứng thì mất nhiều nhất chừng này số liệu. */
export const MEASURE_INTERVAL_MS = 5 * 60_000;
/** App không thể tự đứng lâu đến thế (chờ khoá DB tối đa 5 giây): máy đã ngủ. */
export const MAX_STALL_MS = 60_000;

/** Lần app đứng lâu nhất của mỗi nhịp. */
export const APP_STALL: SpeedSeries = { kind: "wait", tool: "app", name: "stall" };
/** Job dịch chờ tới lượt. */
export const TRANSLATE_WAIT: SpeedSeries = { kind: "wait", tool: "translator", name: "translate" };

export interface MeasureMachineDeps {
  readonly record: Pick<RecordSpeed, "record" | "raise" | "machine" | "flush">;
  readonly probe: MachineProbe;
  /** Job dịch đang chờ lâu nhất đã chờ bao lâu (ms); `null` khi không có, hoặc hàng đợi đang tạm dừng. */
  readonly longestTranslateWait: () => number | null;
  /** (227) Gọi cuối mỗi nhịp, sau khi đã ghi, kèm số vừa đọc: DB hỏng thì số đó không có ở đâu khác. `null` khi không đọc được máy. */
  readonly afterBeat?: (reading: MachineReading | null) => void;
  /** Hẹn giờ; trả hàm huỷ. Mặc định `setTimeout` (unref). */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
}

const defaultSchedule: NonNullable<MeasureMachineDeps["schedule"]> = (fn, delayMs) => {
  const handle = setTimeout(fn, delayMs);
  handle.unref();
  return () => clearTimeout(handle);
};

/** Nhịp đo (222): đọc máy, hỏi hàng đợi dịch, rồi ghi mọi số đo đang gộp trong RAM. Chỉ chạy ở app thật. Không bao giờ ném. */
export class MeasureMachine {
  private cancel: (() => void) | null = null;
  private stopped = false;

  constructor(private readonly deps: MeasureMachineDeps) {}

  start(): void {
    if (this.cancel === null && !this.stopped) this.arm();
  }

  /** App đang tắt: ghi nốt rồi thôi. Gọi trước khi đóng DB. */
  stop(): void {
    this.stopped = true;
    this.cancel?.();
    this.cancel = null;
    this.deps.record.flush();
  }

  /** Một nhịp. Phần nào hỏng thì bỏ phần đó. */
  run(): void {
    const { record, probe, longestTranslateWait, afterBeat } = this.deps;
    let reading: MachineReading | null = null;
    quietly(() => {
      reading = probe.read();
      record.machine(reading);
      if (reading.longestStallMs <= MAX_STALL_MS) record.record({ ...APP_STALL, ms: reading.longestStallMs, outcome: "ok" });
    });
    quietly(() => {
      const waited = longestTranslateWait();
      if (waited !== null) record.raise(TRANSLATE_WAIT, waited);
    });
    record.flush();
    quietly(() => afterBeat?.(reading));
  }

  private arm(): void {
    this.cancel = (this.deps.schedule ?? defaultSchedule)(() => {
      if (this.stopped) return;
      try {
        this.run();
      } finally {
        this.arm();
      }
    }, MEASURE_INTERVAL_MS);
  }
}

function quietly(step: () => void): void {
  try {
    step();
  } catch {
    // số đo thiếu một nhịp không đáng làm hỏng app
  }
}
