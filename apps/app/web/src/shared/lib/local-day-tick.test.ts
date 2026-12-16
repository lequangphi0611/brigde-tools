import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCAL_MIDNIGHT_SLACK_MS, msUntilNextLocalMidnight, startLocalDayTicks } from "./local-day-tick.ts";

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  vi.useRealTimers();
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe("108 AC-5 msUntilNextLocalMidnight", () => {
  it("giờ VN: 23:58 → 2 phút; 00:00 đúng → 24 giờ; 10:00 → 14 giờ", () => {
    process.env.TZ = "Asia/Ho_Chi_Minh";
    expect(msUntilNextLocalMidnight(new Date("2026-12-01T16:58:00Z"))).toBe(2 * 60_000);
    expect(msUntilNextLocalMidnight(new Date("2026-12-01T17:00:00Z"))).toBe(24 * 3_600_000);
    expect(msUntilNextLocalMidnight(new Date("2026-12-01T03:00:00Z"))).toBe(14 * 3_600_000);
  });
  it("cuối tháng, cuối năm", () => {
    process.env.TZ = "Asia/Ho_Chi_Minh";
    expect(msUntilNextLocalMidnight(new Date("2026-12-31T16:59:00Z"))).toBe(60_000);
    expect(msUntilNextLocalMidnight(new Date("2026-11-30T16:00:00Z"))).toBe(3_600_000);
  });
  it("ngày đổi giờ (America/New_York): ngày 25 giờ và 23 giờ", () => {
    process.env.TZ = "America/New_York";
    expect(msUntilNextLocalMidnight(new Date("2026-11-01T04:00:00Z"))).toBe(25 * 3_600_000); // 00:00 EDT 01/11 → 00:00 EST 02/11
    expect(msUntilNextLocalMidnight(new Date("2026-03-08T05:00:00Z"))).toBe(23 * 3_600_000); // 00:00 EST 08/03 → 00:00 EDT 09/03
  });
});

describe("108 AC-5 startLocalDayTicks", () => {
  it("báo đúng sau nửa đêm địa phương, rồi hẹn tiếp nửa đêm sau; dừng thì thôi báo", () => {
    process.env.TZ = "Asia/Ho_Chi_Minh";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T16:58:00Z")); // 23:58
    const onTick = vi.fn();
    const stop = startLocalDayTicks(onTick);

    vi.advanceTimersByTime(2 * 60_000 - 1);
    expect(onTick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1 + LOCAL_MIDNIGHT_SLACK_MS);
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(new Date().getDate()).toBe(2);

    vi.advanceTimersByTime(24 * 3_600_000);
    expect(onTick).toHaveBeenCalledTimes(2);

    stop();
    vi.advanceTimersByTime(48 * 3_600_000);
    expect(onTick).toHaveBeenCalledTimes(2);
  });
  it("timer chạy sớm (đồng hồ lệch) vẫn chưa qua ngày thì không báo, hẹn lại tới nửa đêm", () => {
    process.env.TZ = "Asia/Ho_Chi_Minh";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T16:58:00Z"));
    const onTick = vi.fn();
    const stop = startLocalDayTicks(onTick);
    // Đồng hồ hệ thống bị kéo lùi 1 phút ngay trước khi timer chạy: lúc chạy vẫn là 23:59 → chưa báo.
    vi.advanceTimersByTime(60_000);
    vi.setSystemTime(new Date("2026-12-01T16:58:00Z"));
    vi.advanceTimersByTime(60_000 + LOCAL_MIDNIGHT_SLACK_MS);
    expect(onTick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000 + LOCAL_MIDNIGHT_SLACK_MS);
    expect(onTick).toHaveBeenCalledTimes(1);
    stop();
  });
  it("render trước nửa đêm, effect chạy sau nửa đêm: báo ngay để nhãn không lệch cả ngày (review nit)", () => {
    process.env.TZ = "Asia/Ho_Chi_Minh";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T17:00:00.010Z")); // 00:00:00.010 ngày 02/12
    const onTick = vi.fn();
    const stop = startLocalDayTicks(onTick, new Date("2026-12-01T16:59:59.990Z")); // render lúc 23:59:59.990
    vi.advanceTimersByTime(0);
    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3_600_000);
    expect(onTick).toHaveBeenCalledTimes(1);
    stop();
  });
});
