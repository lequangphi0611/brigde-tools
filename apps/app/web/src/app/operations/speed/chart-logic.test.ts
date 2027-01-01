import { describe, expect, it } from "vitest";
import { appChart, queueChart, serviceChart } from "./chart-logic.ts";
import { appDays, at, overview, queue, queueDays, service, serviceDays } from "./test-data.ts";

const thresholds = overview().thresholds;

describe("biểu đồ của hệ ngoài", () => {
  const days = serviceDays({
    1: { calls: 40, failed: 2, percent: 0 },
    2: { calls: 24, failed: 24, percent: 100, over: true },
    3: { calls: 100, failed: 0, percent: 0 },
    4: { calls: 100, failed: 4, percent: 4, worstHour: at("09:00", "2026-12-28") },
    5: { calls: 2_000, failed: 30, percent: 75, worstHour: at("09:00", "2026-12-29"), over: true },
    6: { calls: 1_000, failed: 50, percent: 5, worstHour: at("16:00"), over: true },
  });
  const chart = serviceChart(service({ days }), thresholds)!;

  it("câu đọc của từng ngày", () => {
    expect(chart.columns.map((c) => c.sr)).toEqual([
      "24/12: không có số đo.",
      "25/12: hỏng 2 lần, chưa đủ 3 lần để tính tỷ lệ.",
      "26/12: 100%, tính cả ngày, vượt ngưỡng.",
      "27/12: 0%.",
      "28/12: 4%, tệ nhất lúc 9 giờ.",
      "29/12: 75%, tệ nhất lúc 9 giờ, vượt ngưỡng.",
      "Hôm nay: hơn 5%, tệ nhất lúc 16 giờ, vượt ngưỡng.",
    ]);
  });

  it("chữ dưới cột, chiều cao theo 3 lần ngưỡng, màu theo over", () => {
    expect(chart.columns.map((c) => c.value)).toEqual(["–", "2 lần", "100%", "0%", "4%", "75%", "hơn 5%"]);
    expect(chart.columns.map((c) => c.height)).toEqual([null, 0, 1, 0, 4 / 15, 1, 1 / 3]);
    expect(chart.columns.map((c) => c.over)).toEqual([false, false, true, false, false, true, true]);
    expect(chart.columns.at(-1)!.label).toBe("Hôm nay");
    expect(chart.captions).toEqual(["Tỷ lệ gọi hỏng ở giờ tệ nhất mỗi ngày, ngưỡng 5%.", "Ngày hỏng dưới 3 lần thì ghi số lần."]);
  });

  it("7 ngày không có số thì không có biểu đồ", () => expect(serviceChart(service(), thresholds)).toBeNull());
});

describe("biểu đồ của hàng đợi và app", () => {
  it("hàng đợi: phút của lần chờ lâu nhất", () => {
    const chart = queueChart(queue({ days: queueDays({ 5: { longestWaitMs: 30_000 }, 6: { longestWaitMs: 22 * 60_000, over: true } }) }), thresholds)!;
    expect(chart.columns.slice(-2).map((c) => [c.value, c.sr, c.height])).toEqual([
      ["<1 phút", "29/12: chưa tới 1 phút.", 0.5 / 45],
      ["22 phút", "Hôm nay: 22 phút, vượt ngưỡng.", 22 / 45],
    ]);
    expect(chart.captions).toEqual(["Số phút của lần chờ lâu nhất mỗi ngày, ngưỡng 15 phút."]);
    expect(queueChart(queue(), thresholds)).toBeNull();
  });

  it("hàng đợi vượt mà số phút bằng ngưỡng: hơn, rút gọn dưới cột", () => {
    const today = queueChart(queue({ days: queueDays({ 6: { longestWaitMs: 15.5 * 60_000, over: true } }) }), thresholds)!.columns[6]!;
    expect([today.value, today.sr]).toEqual([">15 phút", "Hôm nay: hơn 15 phút, vượt ngưỡng."]);
  });

  it("chỉ hôm nay trên đường thì Hôm nay đứng đầu câu, viết hoa", () => {
    expect(appChart(appDays({ 6: { requests: 20, slow: 9, percent: 45 } }), thresholds)!.captions[1]).toBe("Hôm nay cao hơn đường nhưng chưa đủ 10 request chậm, nên không tính là vượt.");
  });

  it("app: ngày trên đường mà chưa đủ 10 request chậm thì nói rõ", () => {
    const days = appDays({ 2: { requests: 120, slow: 9, percent: 7.5 }, 6: { requests: 20, slow: 9, percent: 45 } });
    const chart = appChart(days, thresholds)!;
    expect(chart.columns[2]!.sr).toBe("26/12: 7,5%, 9 request chậm, chưa đủ 10 request chậm nên không tính là vượt.");
    expect(chart.columns[0]!.sr).toBe("24/12: 1,2%, 12 request chậm.");
    expect(chart.captions).toEqual(["Tỷ lệ request chậm mỗi ngày, ngưỡng 5%.", "26/12 và hôm nay cao hơn đường nhưng chưa đủ 10 request chậm, nên không tính là vượt."]);
    expect(appChart(appDays({ 6: { slow: 60, percent: 6, over: true } }), thresholds)!.columns[6]!.sr).toBe("Hôm nay: 6%, 60 request chậm, vượt ngưỡng.");
  });
});
