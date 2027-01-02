import { describe, expect, it } from "vitest";
import { boardPausedLine, isScanOff, scanDayTime, scanStatusText, scanTimeOnDay } from "./board-scan.ts";

const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min).toISOString();
const PAUSED_AT = at(2026, 9, 12, 14, 20);
const now = new Date(2026, 8, 12, 14, 30);

describe("giờ của board tạm dừng", () => {
  it("luôn có ngày, kể cả cùng ngày", () => {
    expect(scanDayTime(PAUSED_AT, now)).toBe("12/09 14:20");
    expect(scanTimeOnDay(PAUSED_AT, now)).toBe("14:20 ngày 12/09");
  });

  it("khác năm thì thêm năm", () => {
    const later = new Date(2027, 0, 2);
    expect(scanDayTime(PAUSED_AT, later)).toBe("12/09/2026 14:20");
    expect(scanTimeOnDay(PAUSED_AT, later)).toBe("14:20 ngày 12/09/2026");
  });
});

describe("board đang không được quét", () => {
  it("chỉ khi có scan và khác on", () => {
    expect(isScanOff(undefined)).toBe(false);
    expect(isScanOff({ state: "on", pausedAt: null })).toBe(false);
    expect(isScanOff({ state: "paused", pausedAt: PAUSED_AT })).toBe(true);
    expect(isScanOff({ state: "catching_up", pausedAt: PAUSED_AT })).toBe(true);
  });
});

describe("dòng ở Inbox, Backlog", () => {
  const paused = { state: "paused", pausedAt: PAUSED_AT } as const;
  const text = "Board này tạm dừng quét từ 12/09 14:20. Nội dung trong danh sách dừng ở lúc đó. Cần issue nào thì mở ra, bấm “Tải nội dung mới”.";

  it("member được nhắc nhờ admin, không có link", () => {
    expect(boardPausedLine(paused, false, now)).toEqual({ state: "paused", badge: { tone: "neutral", text: "Tạm dừng quét" }, text: `${text} Cần cả board mới lại thì nhờ admin.`, link: false });
  });

  it("admin có link sang trang Project", () => {
    expect(boardPausedLine(paused, true, now)).toMatchObject({ text, link: true });
  });

  it("chờ quét lại: một câu, không link", () => {
    expect(boardPausedLine({ state: "catching_up", pausedAt: PAUSED_AT }, true, now)).toEqual({
      state: "catching_up",
      badge: { tone: "warning", text: "Chờ quét lại" },
      text: "Board này sắp được quét lại. Tới lúc đó, nội dung vẫn là của 12/09 14:20.",
      link: false,
    });
  });

  it("đang quét thì không có dòng", () => {
    expect(boardPausedLine({ state: "on", pausedAt: null }, true, now)).toBeNull();
    expect(boardPausedLine(undefined, true, now)).toBeNull();
  });
});

describe("trang Tình trạng", () => {
  it("nói tạm dừng hay chờ quét lại thay kết quả quét cũ", () => {
    expect(scanStatusText({ state: "paused", pausedAt: PAUSED_AT }, now)).toBe("Tạm dừng quét từ 12/09 14:20");
    expect(scanStatusText({ state: "catching_up", pausedAt: PAUSED_AT }, now)).toBe("Chờ quét lại. Nội dung là của 12/09 14:20");
    expect(scanStatusText({ state: "on", pausedAt: null }, now)).toBeNull();
  });
});
