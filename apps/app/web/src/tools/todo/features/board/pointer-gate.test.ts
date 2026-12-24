import { describe, expect, it, vi } from "vitest";
import { createPointerGate } from "./pointer-gate.ts";

function setup() {
  const target = new EventTarget();
  const scheduled: Array<() => void> = [];
  const gate = createPointerGate(target, (run) => void scheduled.push(run));
  const emit = (type: string) => void target.dispatchEvent(new Event(type));
  const tick = () => scheduled.splice(0).forEach((run) => run());
  return { gate, emit, tick };
}

describe("hoãn việc làm đổi chỗ trên màn tới sau cú bấm (158 AC-6)", () => {
  it("con trỏ không đang nhấn thì chạy ngay", () => {
    const { gate } = setup();
    const act = vi.fn();
    gate.after(act);
    expect(act).toHaveBeenCalledTimes(1);
  });

  it.each(["pointerup", "pointercancel", "contextmenu", "dragend"])("đang nhấn thì chờ %s, rồi thêm một nhịp cho click", (end) => {
    const { gate, emit, tick } = setup();
    const act = vi.fn();
    emit("pointerdown");
    gate.after(act);
    gate.after(act);
    expect(act).not.toHaveBeenCalled();
    emit(end);
    expect(act).not.toHaveBeenCalled();
    tick();
    expect(act).toHaveBeenCalledTimes(1);
  });

  it("nhấn lại trước khi tới nhịp đó thì chờ tiếp", () => {
    const { gate, emit, tick } = setup();
    const act = vi.fn();
    emit("pointerdown");
    gate.after(act);
    emit("pointerup");
    emit("pointerdown");
    tick();
    expect(act).not.toHaveBeenCalled();
    emit("pointerup");
    tick();
    expect(act).toHaveBeenCalledTimes(1);
  });
});
