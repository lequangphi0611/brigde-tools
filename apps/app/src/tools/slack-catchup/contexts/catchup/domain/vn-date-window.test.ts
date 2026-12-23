import { describe, expect, it } from "vitest";
import { vnDateWindow, vnDayNumber } from "./vn-date-window.ts";

describe("cửa sổ đọc theo giờ VN (145 AC-9)", () => {
  it("00:00 giờ VN ngày from tới 00:00 ngày sau to, lùi lookback ngày", () => {
    const r = vnDateWindow("2026-11-03", "2026-11-09", 30);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(new Date(r.window.rangeStart * 1000).toISOString()).toBe("2026-11-02T17:00:00.000Z");
    expect(new Date(r.window.rangeEnd * 1000).toISOString()).toBe("2026-11-09T17:00:00.000Z");
    expect(new Date(r.window.readStart * 1000).toISOString()).toBe("2026-10-03T17:00:00.000Z");
    expect(r.window.lookbackDays).toBe(30);
  });

  it("một ngày, lookback 0", () => {
    const r = vnDateWindow("2026-02-28", "2026-02-28", 0);
    expect(r.ok && r.window.rangeEnd - r.window.rangeStart).toBe(86_400);
    expect(r.ok && r.window.readStart === r.window.rangeStart).toBe(true);
  });

  it("ngày sai dạng hoặc không có thật", () => {
    for (const d of ["2026-2-28", "2026-02-30", "2026-13-01", "abc", ""]) {
      expect(vnDateWindow(d, "2026-03-01", 0)).toEqual({ ok: false, reason: "bad_date" });
    }
    expect(vnDayNumber("2024-02-29")).not.toBeNull();
  });

  it("from sau to, khoảng quá 60 ngày, lookback ngoài 0–90", () => {
    expect(vnDateWindow("2026-03-02", "2026-03-01", 0)).toEqual({ ok: false, reason: "from_after_to" });
    expect(vnDateWindow("2026-01-01", "2026-03-02", 0)).toEqual({ ok: false, reason: "range_too_long" });
    expect(vnDateWindow("2026-01-01", "2026-01-01", 91)).toEqual({ ok: false, reason: "bad_lookback" });
    expect(vnDateWindow("2026-01-01", "2026-01-01", -1)).toEqual({ ok: false, reason: "bad_lookback" });
    expect(vnDateWindow("2026-01-01", "2026-01-01", 1.5)).toEqual({ ok: false, reason: "bad_lookback" });
  });

  it("đúng 60 ngày và lookback 90 thì được", () => {
    expect(vnDateWindow("2026-01-01", "2026-03-01", 90).ok).toBe(true);
  });
});
