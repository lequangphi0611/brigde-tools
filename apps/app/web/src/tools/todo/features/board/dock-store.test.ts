import { describe, expect, it } from "vitest";
import { createDockStore } from "./dock-store.ts";

describe("dock store (146)", () => {
  it("lỗi của bảng: câu mới thay câu cũ, đóng thì mất", () => {
    const dock = createDockStore();
    dock.report("một");
    dock.report("hai");
    expect(dock.snapshot().boardError).toBe("hai");
    dock.report(null);
    expect(dock.snapshot().boardError).toBeNull();
  });

  it("bỏ hết khi đổi người: đời mới, lượt gửi cũ nhận ra", () => {
    const dock = createDockStore();
    dock.report("x");
    const epoch = dock.epoch();
    dock.reset();
    expect(dock.snapshot().boardError).toBeNull();
    expect(dock.epoch()).not.toBe(epoch);
  });
});
