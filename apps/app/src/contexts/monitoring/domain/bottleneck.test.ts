import { describe, expect, it } from "vitest";
import { DEFAULT_SPEED_THRESHOLDS as T, isFailedOver, isSlowOver, isWaitOver, medianOf, parseSpeedThresholds, percentOf, windowNow, worstWindow } from "./bottleneck.ts";
import { NO_TIMINGS, type SpeedTotals } from "./speed.ts";

const calls = (count: number, failed: number, limited = 0): SpeedTotals => ({ ...NO_TIMINGS, count, failed, limited });
/** `slower`: số lần chậm hơn 1, 2, 3, 5, 10 giây. */
const requests = (count: number, ...slower: number[]): SpeedTotals => ({ ...NO_TIMINGS, count, slower: [...slower, 0, 0, 0, 0, 0].slice(0, 5) });
const at = (from: string, count: number, failed: number) => ({ from, totals: calls(count, failed) });

describe("ngưỡng nghẽn (226)", () => {
  it("AC-1 app: quá 5% mới vượt, đúng 5% thì chưa; cần từ 10 request chậm; mốc chậm khác thì đếm khác", () => {
    expect([requests(1_000, 90, 60), requests(1_000, 90, 50), requests(1_000, 90, 51), requests(20, 9, 9), requests(20, 10, 10), NO_TIMINGS].map((t) => isSlowOver(t, T))).toEqual([true, false, true, false, true, false]);
    const t = requests(1_000, 90, 60, 55, 40, 0);
    expect([1_000, 2_000, 3_000, 5_000, 10_000].map((slowMs) => isSlowOver(t, { ...T, slowMs }))).toEqual([true, true, true, false, false]);
  });

  it("AC-3 hệ ngoài: quá 5% và từ 3 lần hỏng; bị bảo gọi chậm lại không phải là hỏng", () => {
    expect([calls(100, 9), calls(100, 5), calls(4, 2), calls(3, 3), calls(20, 0, 20), calls(100, 5, 50)].map((t) => isFailedOver(t, T))).toEqual([true, false, false, true, false, false]);
    expect(isFailedOver(calls(100, 9), { ...T, failedPercent: 10 })).toBe(false);
  });

  it("AC-3 lúc này: riêng giờ đang chạy khi nó đã vượt, không thì cộng giờ trước", () => {
    expect(windowNow(at("16", 300, 0), at("17", 12, 12), T)).toEqual(at("17", 12, 12));
    expect(windowNow(at("16", 90, 8), at("17", 10, 1), T)).toEqual(at("16", 100, 9));
    expect(windowNow(at("16", 90, 8), at("17", 0, 0), T)).toEqual(at("16", 90, 8));
  });

  it("227 lúc này: hết hạn mức giữa giờ (chỉ bị bảo gọi chậm lại) cũng không bị giờ trước chạy tốt che; cần từ 3 lần và từ nửa số lần gọi", () => {
    const now = (count: number, limited: number) => windowNow(at("16", 40, 0), { from: "17", totals: calls(count, 0, limited) }, T).from;
    expect([now(3, 3), now(6, 3), now(7, 3), now(2, 2)]).toEqual(["17", "17", "16", "16"]);
  });

  it("AC-4 khoảng tệ nhất: tỷ lệ cao nhất trong các giờ đủ 3 lần hỏng; cả ngày cũng là một khoảng, cũng phải đủ 3 lần", () => {
    expect(worstWindow([at("09", 40, 30), at("10", 2, 2), at("11", 1_958, 100)], calls(2_000, 132))?.from).toBe("09");
    expect(worstWindow([at("09", 1, 1), at("10", 1, 1), at("11", 1, 1)], calls(3, 3))).toEqual({ from: null, totals: calls(3, 3) });
    expect(worstWindow([at("09", 100, 3), at("10", 26, 26)], calls(126, 29))?.from).toBe("10");
    expect(worstWindow([at("09", 100, 3), at("10", 2, 2), at("11", 2, 2)], calls(104, 7))).toEqual({ from: null, totals: calls(104, 7) });
    expect(worstWindow([at("09", 1, 1), at("10", 1, 1)], calls(2, 2))).toBeNull();
    expect(worstWindow([], NO_TIMINGS)).toBeNull();
  });

  it("AC-6 hàng đợi: chờ quá mốc mới vượt", () => {
    expect([null, 0, 15 * 60_000, 15 * 60_000 + 1].map((ms) => isWaitOver(ms, T))).toEqual([false, false, false, true]);
  });

  it("AC-8 chỉ nhận đủ bốn ngưỡng trong khoảng", () => {
    const good = { slowMs: 5_000, slowPercent: 1, failedPercent: 50, waitMinutes: 240 };
    expect(parseSpeedThresholds(good)).toEqual(good);
    const { waitMinutes: _, ...missing } = good;
    for (const bad of [null, [], "x", missing, { ...good, x: 1 }, { ...good, slowMs: 4_000 }, { ...good, slowMs: "2000" }, { ...good, slowPercent: 0 }, { ...good, slowPercent: 51 }, { ...good, failedPercent: 2.5 }, { ...good, failedPercent: 51 }, { ...good, waitMinutes: 4 }, { ...good, waitMinutes: 241 }]) {
      expect(parseSpeedThresholds(bad)).toBeNull();
    }
  });

  it("phần trăm một chữ số lẻ; trung vị", () => {
    expect([percentOf(1, 3), percentOf(0, 5), percentOf(0, 0)]).toEqual([33.3, 0, null]);
    expect([medianOf([]), medianOf([30]), medianOf([99, 20, 30]), medianOf([20, 30, 99, 40])]).toEqual([null, 30, 30, 35]);
  });
});
