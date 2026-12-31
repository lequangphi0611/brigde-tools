import { describe, expect, it } from "vitest";
import { gbText, measuredText, numberText, percentText, queueWaitText, waitText } from "./format.ts";
import { GB } from "./test-data.ts";

describe("định dạng số của trang Tốc độ", () => {
  it("phẩy thập phân, tối đa 1 số lẻ, bỏ ,0; hàng nghìn dấu chấm", () => {
    expect([numberText(1.25), numberText(18), numberText(4_640), numberText(0)]).toEqual(["1,3", "18", "4.640", "0"]);
  });

  it("thời gian đo: giây, từ 60 giây thì phút và giây", () => {
    expect([measuredText(100), measuredText(6_200), measuredText(3_000), measuredText(59_940), measuredText(59_960), measuredText(75_000), measuredText(120_000)]).toEqual([
      "0,1 giây", "6,2 giây", "3 giây", "59,9 giây", "1 phút", "1 phút 15 giây", "2 phút",
    ]);
  });

  it("trên 0 mà làm tròn thành 0 giây thì ghi dưới 0,1 giây", () => {
    expect([measuredText(0), measuredText(1), measuredText(49), measuredText(50)]).toEqual(["0 giây", "dưới 0,1 giây", "dưới 0,1 giây", "0,1 giây"]);
  });

  it("hàng đợi vượt mà số phút hiện ra bằng ngưỡng thì ghi hơn", () => {
    const min = 60_000;
    expect([queueWaitText(15.5 * min, true, 15), queueWaitText(15 * min, false, 15), queueWaitText(16 * min, true, 15), queueWaitText(60.5 * min, true, 60)]).toEqual(["hơn 15 phút", "15 phút", "16 phút", "hơn 1 giờ"]);
  });

  it("thời gian chờ: dưới 1 phút, phút, giờ và phút", () => {
    expect([waitText(0), waitText(59_999), waitText(60_000), waitText(22.9 * 60_000), waitText(80 * 60_000), waitText(120 * 60_000)]).toEqual([
      "chưa tới 1 phút", "chưa tới 1 phút", "1 phút", "22 phút", "1 giờ 20 phút", "2 giờ",
    ]);
  });

  it("GB (1024^3): dưới 100 thì 1 số lẻ, từ 100 thì số nguyên", () => {
    expect([gbText(16 * GB), gbText(6.8 * GB), gbText(99.94 * GB), gbText(120.4 * GB), gbText(1_024 * GB)]).toEqual(["16 GB", "6,8 GB", "99,9 GB", "120 GB", "1.024 GB"]);
  });

  it("tỷ lệ vượt mà làm tròn bằng ngưỡng thì ghi hơn", () => {
    expect([percentText(5, true, 5), percentText(5, false, 5), percentText(5.1, true, 5), percentText(9, true, 5)]).toEqual(["hơn 5%", "5%", "5,1%", "9%"]);
  });
});
