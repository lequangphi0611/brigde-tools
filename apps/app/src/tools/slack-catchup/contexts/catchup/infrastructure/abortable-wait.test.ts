import { describe, expect, it } from "vitest";
import { abortableWait } from "./abortable-wait.ts";

describe("chờ huỷ được", () => {
  it("chờ đủ thời gian; huỷ trước hay giữa chừng thì xong ngay, không ném", async () => {
    const before = performance.now();
    await abortableWait(20, new AbortController().signal);
    expect(performance.now() - before).toBeGreaterThan(10);

    const started = performance.now();
    await abortableWait(60_000, AbortSignal.abort());
    const controller = new AbortController();
    const waiting = abortableWait(60_000, controller.signal);
    controller.abort();
    await waiting;
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});
