import { describe, expect, it } from "vitest";
import { formatClockTime, formatDateTime, formatVnDateTime, formatTime } from "./format-time.ts";

const local = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo - 1, d, h, mi);
const now = local(2026, 12, 1, 10, 0);

describe("formatTime", () => {
  it("hôm nay: HH:mm", () => expect(formatTime(local(2026, 12, 1, 8, 5).toISOString(), now)).toBe("08:05"));
  it("khác ngày cùng năm: dd/MM HH:mm", () => expect(formatTime(local(2026, 11, 28, 14, 20).toISOString(), now)).toBe("28/11 14:20"));
  it("khác năm: dd/MM/yyyy HH:mm", () => expect(formatTime(local(2025, 12, 31, 23, 30).toISOString(), now)).toBe("31/12/2025 23:30"));
  it("cùng ngày khác tháng không bị coi là hôm nay", () => expect(formatTime(local(2026, 11, 1, 9, 0).toISOString(), now)).toBe("01/11 09:00"));
  it("chuỗi không hợp lệ trả nguyên", () => expect(formatTime("???", now)).toBe("???"));
});

describe("formatClockTime, formatDateTime (108)", () => {
  it("chỉ HH:mm, bất kể ngày", () => {
    expect(formatClockTime(local(2025, 11, 29, 7, 5).toISOString())).toBe("07:05");
    expect(formatClockTime(local(2026, 12, 1, 23, 59).toISOString())).toBe("23:59");
  });
  it("dd/MM/yyyy HH:mm luôn có năm", () => {
    expect(formatDateTime(local(2026, 11, 29, 12, 0).toISOString())).toBe("29/11/2026 12:00");
    expect(formatDateTime(local(2026, 1, 5, 9, 3).toISOString())).toBe("05/01/2026 09:03");
  });
  it("chuỗi không hợp lệ trả nguyên", () => {
    expect(formatClockTime("???")).toBe("???");
    expect(formatDateTime("???")).toBe("???");
  });
});

describe("formatVnDateTime (174f)", () => {
  it("giờ Việt Nam bất kể múi giờ của máy, qua ngày qua năm; chuỗi hỏng trả nguyên", () => {
    expect(formatVnDateTime("2026-12-10T01:23:00.000Z")).toBe("10/12/2026 08:23");
    expect(formatVnDateTime("2026-12-31T20:05:00.000Z")).toBe("01/01/2027 03:05");
    expect(formatVnDateTime("???")).toBe("???");
  });
});
