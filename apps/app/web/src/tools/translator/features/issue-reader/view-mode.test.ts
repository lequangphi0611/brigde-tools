import { describe, expect, it } from "vitest";
import { loadViewMode, saveViewMode, VIEW_MODE_KEY, type StorageLike } from "./view-mode.ts";

const memory = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
const broken = (): StorageLike => ({
  getItem: () => {
    throw new Error("denied");
  },
  setItem: () => {
    throw new Error("denied");
  },
});

describe("view mode storage", () => {
  it("mặc định parallel, nhớ vi", () => {
    const s = memory();
    expect(loadViewMode(() => s)).toBe("parallel");
    saveViewMode("vi", () => s);
    expect(s.data.get(VIEW_MODE_KEY)).toBe("vi");
    expect(loadViewMode(() => s)).toBe("vi");
  });
  it("giá trị lạ là parallel", () => {
    const s = memory();
    s.data.set(VIEW_MODE_KEY, "weird");
    expect(loadViewMode(() => s)).toBe("parallel");
  });
  it("storage lỗi không ném", () => {
    expect(loadViewMode(() => broken())).toBe("parallel");
    expect(() => saveViewMode("vi", () => broken())).not.toThrow();
    expect(loadViewMode(() => {
      throw new Error("no storage");
    })).toBe("parallel");
  });
});
