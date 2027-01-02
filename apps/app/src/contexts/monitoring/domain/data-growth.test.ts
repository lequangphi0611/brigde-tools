import { describe, expect, it } from "vitest";
import { addVnDays, type VnDate } from "../../../shared/vn-date.ts";
import { DISK_LOOK_BYTES } from "./attention.ts";
import { growthOf, isTight, monthsLeft, type SizeOfDay } from "./data-growth.ts";

const MB = 1024 ** 2;
const GB = 1024 ** 3;
const START = "2026-12-01" as VnDate;
const day = (n: number): VnDate => addVnDays(START, n);
/** `n` ngày liền, ngày thứ i có `mb(i)` MB. */
const days = (n: number, mb: (i: number) => number): SizeOfDay[] => Array.from({ length: n }, (_, i) => ({ day: day(i), bytes: mb(i) * MB }));

describe("growthOf (228 AC-2)", () => {
  it("quy ra 30 ngày từ khoảng cách hai đầu", () => {
    expect(growthOf(days(30, (i) => 10 + i))).toEqual({ from: day(1), to: day(28), bytes: 27 * MB, perMonthBytes: 30 * MB });
  });

  it("một ngày nhảy vọt ở đầu hay cuối không kéo lệch tốc độ", () => {
    for (const odd of [0, 1, 2, 27, 28, 29]) {
      const growth = growthOf(days(30, (i) => 10 + i + (i === odd ? 60 : 0)))!;
      expect(Math.abs(growth.perMonthBytes - 30 * MB)).toBeLessThan(1.5 * MB);
    }
  });

  it("cần trải 14 ngày và có từ 6 ngày", () => {
    expect(growthOf(days(13, (i) => i))).toBeNull();
    expect(growthOf(days(14, (i) => 10 + i))).toMatchObject({ perMonthBytes: 30 * MB });
    const sparse = [0, 1, 2, 27, 28, 29];
    const at = (list: readonly number[]) => list.map((i) => ({ day: day(i), bytes: (10 + i) * MB }));
    expect(growthOf(at(sparse))).toMatchObject({ perMonthBytes: 30 * MB });
    expect(growthOf(at(sparse.slice(1)))).toBeNull();
    expect(growthOf([])).toBeNull();
  });

  it("đo một ngày rồi app tắt lâu: hai ngày đem so quá gần nhau thì chưa nói", () => {
    expect(growthOf([0, 12, 13, 14, 15, 16].map((i) => ({ day: day(i), bytes: (300 + 2 * i) * MB })))).toBeNull();
    expect(growthOf([0, 1, 11, 12, 13, 16].map((i) => ({ day: day(i), bytes: (300 + i) * MB })))).toMatchObject({ from: day(1), to: day(13) });
  });

  it("DB nhỏ đi thì số âm, đứng yên thì 0", () => {
    expect(growthOf(days(30, (i) => 100 - i))!.perMonthBytes).toBe(-30 * MB);
    expect(growthOf(days(30, () => 50))!.perMonthBytes).toBe(0);
  });
});

describe("monthsLeft, isTight (228 AC-3)", () => {
  it("trừ 5 GB và tính cả bản sao lưu cũng to ra", () => {
    expect(monthsLeft(35 * GB, 250 * MB, 11)).toBe(10);
    expect(monthsLeft(35 * GB, 30 * MB, 11)).toBe(85);
    expect(monthsLeft(35 * GB, 250 * MB, 0)).toBe(122);
  });

  it("đã dưới 5 GB thì 0, dù chưa biết tốc độ", () => {
    expect(monthsLeft(DISK_LOOK_BYTES - 1, null, 11)).toBe(0);
    expect(monthsLeft(DISK_LOOK_BYTES, null, 11)).toBeNull();
  });

  it("không đọc được ổ đĩa, chưa biết tốc độ, hoặc không tăng thì không có số", () => {
    expect([monthsLeft(null, 30 * MB, 1), monthsLeft(35 * GB, null, 1), monthsLeft(35 * GB, 0, 1), monthsLeft(35 * GB, -MB, 1)]).toEqual([null, null, null, null]);
  });

  it("cần lo khi dưới 12 tháng", () => {
    expect([null, 0, 11, 12].map(isTight)).toEqual([false, true, true, false]);
  });
});
