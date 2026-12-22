import { describe, expect, it, vi } from "vitest";
import { createVersionStore } from "./version-store.ts";

describe("createVersionStore (D-2, D-3, D-8)", () => {
  it("lần ghi đầu đặt mốc; lần sau chỉ đổi latest", () => {
    const store = createVersionStore();
    expect(store.snapshot()).toEqual({ baseline: null, latest: null });
    store.record("V1");
    expect(store.snapshot()).toEqual({ baseline: "V1", latest: "V1" });
    store.record("V2");
    expect(store.snapshot()).toEqual({ baseline: "V1", latest: "V2" });
    store.record("V1"); // rollback về bản của tab
    expect(store.snapshot()).toEqual({ baseline: "V1", latest: "V1" });
  });

  it("báo listener khi đổi, giữ nguyên ảnh chụp (cùng object) khi không đổi", () => {
    const store = createVersionStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.record("V1");
    expect(listener).toHaveBeenCalledTimes(1);
    const snap = store.snapshot();
    store.record("V1");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.snapshot()).toBe(snap);
    store.record("V2");
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    store.record("V3");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("mỗi store độc lập (một store cho mỗi lần tải trang)", () => {
    const a = createVersionStore();
    const b = createVersionStore();
    a.record("V1");
    expect(b.snapshot()).toEqual({ baseline: null, latest: null });
  });
});
