import { describe, expect, it } from "vitest";
import type { MachineReading } from "../../../shared/ports/machine-probe.port.ts";
import { APP_STALL, MAX_STALL_MS, MEASURE_INTERVAL_MS, MeasureMachine, TRANSLATE_WAIT } from "./measure-machine.ts";

const READING: MachineReading = { cpuPercent: 20, ramUsedBytes: 1, ramTotalBytes: 2, appRamBytes: 1, diskFreeBytes: 1, diskTotalBytes: 2, dbBytes: 1, longestStallMs: 120 };

function setup(over: { reading?: () => MachineReading; wait?: () => number | null; afterBeat?: (reading: MachineReading | null) => void } = {}) {
  let read = over.reading ?? (() => READING);
  const seen: unknown[] = [];
  let timer: { fn: () => void; delayMs: number } | null = null;
  const measure = new MeasureMachine({
    record: { record: (t) => void seen.push(["record", t]), raise: (s, ms) => void seen.push(["raise", s, ms]), machine: () => void seen.push("machine"), flush: () => void seen.push("flush") },
    probe: { read: () => read() },
    ...(over.afterBeat ? { afterBeat: over.afterBeat } : {}),
    longestTranslateWait: over.wait ?? (() => 5_000),
    schedule: (fn, delayMs) => {
      timer = { fn, delayMs };
      return () => void (timer = null);
    },
  });
  return { measure, seen, timer: () => timer, setReading: (next: () => MachineReading) => void (read = next) };
}

describe("MeasureMachine (222)", () => {
  it("AC-6 mỗi 5 phút: đọc máy, ghi lần app đứng lâu nhất, hỏi job đang chờ lâu nhất, rồi ghi; tắt thì ghi nốt và thôi", () => {
    const { measure, seen, timer } = setup();
    measure.start();
    measure.start();
    expect([timer()!.delayMs, seen]).toEqual([MEASURE_INTERVAL_MS, []]);
    timer()!.fn();
    expect(seen).toEqual(["machine", ["record", { ...APP_STALL, ms: 120, outcome: "ok" }], ["raise", TRANSLATE_WAIT, 5_000], "flush"]);
    expect(timer()).not.toBeNull();
    const late = timer()!.fn;
    measure.stop();
    expect([timer(), seen.length, seen.at(-1)]).toEqual([null, 5, "flush"]);
    late();
    measure.start();
    expect([timer(), seen.length]).toEqual([null, 5]);
  });

  it("máy vừa ngủ dậy thì không tính là app đứng; không có job nào chờ thì không ghi gì cho hàng đợi", () => {
    const { measure, seen } = setup({ reading: () => ({ ...READING, longestStallMs: MAX_STALL_MS + 1 }), wait: () => null });
    measure.run();
    expect(seen).toEqual(["machine", "flush"]);
  });

  it("227 gọi việc sau nhịp khi đã ghi xong, kèm số vừa đọc; không đọc được máy thì null; việc đó ném cũng không sao", () => {
    const { measure, seen, setReading, timer } = setup({ wait: () => null, afterBeat: (reading) => { seen.push(["after", reading]); throw new Error("x"); } });
    measure.start();
    timer()!.fn();
    expect(seen.slice(-2)).toEqual(["flush", ["after", READING]]);
    setReading(() => { throw new Error("x"); });
    timer()!.fn();
    expect(seen.slice(-2)).toEqual(["flush", ["after", null]]);
    measure.stop();
  });

  it("đọc máy hay hỏi hàng đợi hỏng: phần kia vẫn chạy, nhịp sau vẫn được hẹn", () => {
    const boom = () => {
      throw new Error("x");
    };
    const { measure, seen, timer } = setup({ reading: boom, wait: boom });
    measure.start();
    timer()!.fn();
    expect(seen).toEqual(["flush"]);
    expect(timer()).not.toBeNull();
    measure.stop();
  });
});
