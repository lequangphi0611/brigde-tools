import { describe, expect, it } from "vitest";
import { foldVietnamese, quoteStatesDate } from "./day-words.ts";
import type { VnDate } from "./vn-date.ts";

const SENT = "2026-12-29" as VnDate; // thứ Ba
const states = (quote: string, date: string, relativeIsClear = true) => quoteStatesDate(quote, date as VnDate, { sentOn: SENT, relativeIsClear });

describe("quoteStatesDate (202 D-1, AC-4)", () => {
  it.each([
    ["hôm nay", "2026-12-29"], ["Sáng nay", "2026-12-29"], ["hnay", "2026-12-29"],
    ["hôm qua", "2026-12-28"], ["hom qua", "2026-12-28"], ["hqua", "2026-12-28"], ["chiều qua", "2026-12-28"],
    ["thứ Hai", "2026-12-28"], ["thứ 6 tuần trước", "2026-12-25"], ["T6", "2026-12-25"], ["thứ tư", "2026-12-23"], ["chủ nhật", "2026-12-27"], ["CN", "2026-12-27"], ["thứ bảy", "2026-12-26"],
    ["28/12", "2026-12-28"], ["ngày 28", "2026-12-28"], ["28 tháng 12", "2026-12-28"], ["5/1/2026", "2026-01-05"], ["thứ 6 25/12", "2026-12-25"],
  ])("%j nói ngày %s", (quote, date) => expect(states(quote, date)).toBe(true));

  it.each([
    ["sáng", "2026-12-29"], ["chiều", "2026-12-29"], ["tối", "2026-12-29"], // buổi đứng một mình
    ["sửa form", "2026-12-29"], ["28", "2026-12-28"], ["đúng rồi", "2026-12-29"], ["này", "2026-12-29"], ["hôm trước", "2026-12-28"],
    ["hôm qua", "2026-12-29"], ["hôm nay", "2026-12-28"], ["thứ 6", "2026-12-24"], ["28/12", "2026-12-27"], ["28/12", "2026-11-28"], ["thứ 6 25/12", "2026-12-18"], // AI đổi ra sai ngày
  ])("%j không nói ngày %s", (quote, date) => expect(states(quote, date)).toBe(false));

  it("trước 04:00: hôm nay, hôm qua chưa đủ rõ; thứ và ngày tháng vẫn rõ", () => {
    expect([states("hôm nay", "2026-12-29", false), states("tối qua", "2026-12-28", false), states("thứ Hai", "2026-12-28", false), states("28/12", "2026-12-28", false)]).toEqual([false, false, true, true]);
  });

  it("foldVietnamese: bỏ dấu cả NFC lẫn NFD, đ → d, gộp khoảng trắng", () => {
    expect(foldVietnamese("  Hôm\n QUA đúng ")).toBe("hom qua dung");
    expect(foldVietnamese("hôm qua".normalize("NFD"))).toBe("hom qua");
  });
});
