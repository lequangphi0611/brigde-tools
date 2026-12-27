import { describe, expect, it } from "vitest";
import { FILTERS_OPEN_KEY, readFiltersOpen, saveFiltersOpen } from "./filters-open.ts";

const memory = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const broken = {
  getItem: (): string => {
    throw new Error("SecurityError");
  },
  setItem: (): void => {
    throw new Error("QuotaExceededError");
  },
};

describe("192 AC-10: nhớ bộ lọc Backlog đang mở hay gập", () => {
  it("mặc định gập; lựa chọn được ghi và đọc lại", () => {
    const store = memory();
    expect(readFiltersOpen(store)).toBe(false);
    saveFiltersOpen(true, store);
    expect(readFiltersOpen(store)).toBe(true);
    saveFiltersOpen(false, store);
    expect(readFiltersOpen(store)).toBe(false);
  });

  it("giá trị lạ → gập", () => {
    expect(readFiltersOpen(memory({ [FILTERS_OPEN_KEY]: "{}" }))).toBe(false);
  });

  it("trình duyệt chặn lưu thì vẫn chạy, chỉ không nhớ", () => {
    expect(readFiltersOpen(broken)).toBe(false);
    expect(() => saveFiltersOpen(true, broken)).not.toThrow();
    expect(readFiltersOpen(undefined)).toBe(false);
  });
});
