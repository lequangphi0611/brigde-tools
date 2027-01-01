import { describe, expect, it } from "vitest";
import { catchingSeqs, dialogView, putResultOf, scanChanges, stillReported, unreported } from "./board-scan-logic.ts";
import { scanCopy } from "./board-scan-copy.ts";

const PAUSED_AT = new Date(2026, 8, 12, 14, 20).toISOString();
const now = new Date(2026, 8, 20, 17, 20);
const on = { state: "on", pausedAt: null } as const;
const paused = { state: "paused", pausedAt: PAUSED_AT } as const;
const catching = { state: "catching_up", pausedAt: PAUSED_AT } as const;

describe("trả lời của PUT scan", () => {
  it("200 đúng hình thì lấy scan mới", () => {
    expect(putResultOf(200, { seq: 2, scan: paused })).toEqual({ kind: "ok", scan: paused });
  });

  it("404 project_not_found và mọi lỗi khác", () => {
    expect(putResultOf(404, { error: "project_not_found" })).toEqual({ kind: "failed", code: "project_not_found" });
    expect(putResultOf(500, { error: "internal" })).toEqual({ kind: "failed", code: "unknown" });
    expect(putResultOf(200, {})).toEqual({ kind: "failed", code: "unknown" });
    expect(putResultOf(null, undefined)).toEqual({ kind: "failed", code: "unknown" });
  });
});

describe("hộp xác nhận", () => {
  it("tạm dừng: ba gạch đầu dòng và câu cuối", () => {
    const view = dialogView("pause", "Portal cũ", on, now);
    expect(view.title).toBe("Tạm dừng quét board Portal cũ?");
    expect(view.lines).toHaveLength(3);
    expect(view.footer).toBe("Quét lại lúc nào cũng được.");
    expect([view.submit, view.submitting]).toEqual(["Tạm dừng quét", "Đang tạm dừng…"]);
    expect(view.error("unknown")).toBe("Không tạm dừng được, app vẫn đang quét board này. Hãy thử lại.");
    expect(view.error("project_not_found")).toBe("Board này không còn trong app. Hãy tải lại trang.");
  });

  it("tạm dừng lúc đang chờ quét lại: câu lỗi không nói app vẫn đang quét", () => {
    expect(dialogView("pause", "Portal cũ", catching, now).error("unknown")).toBe("Không tạm dừng được. Hãy thử lại.");
  });

  it("quét lại: nói từ lúc nào, không có câu cuối", () => {
    const view = dialogView("resume", "Portal cũ", paused, now);
    expect(view.title).toBe("Quét lại board Portal cũ?");
    expect(view.lines[0]).toBe("App lấy mọi thay đổi từ 14:20 ngày 12/09 tới giờ và dịch bù các issue đang mở.");
    expect(view.footer).toBeNull();
    expect([view.submit, view.submitting]).toEqual(["Quét lại", "Đang bật…"]);
    expect(view.error("unknown")).toBe("Không bật quét lại được, board vẫn đang tạm dừng. Hãy thử lại.");
  });
});

describe("theo dõi quét bù", () => {
  const rows = [
    { seq: 1, scan: on },
    { seq: 2, scan: catching },
    { seq: 3, scan: paused },
  ];

  it("các board còn chờ quét bù", () => {
    expect(catchingSeqs(rows)).toEqual([2]);
    expect(catchingSeqs([{ seq: 4 }])).toEqual([]);
  });

  it("báo board thôi chờ: đã quét, tạm dừng lại, hay đã gỡ", () => {
    expect(scanChanges([1, 2, 3, 9], rows)).toEqual([
      { seq: 1, state: "on" },
      { seq: 3, state: "paused" },
      { seq: 9, state: "removed" },
    ]);
  });
});

it("board đã báo thì thôi hỏi, kể cả khi trang đọc lại lỗi nên còn ghi đang chờ; rời khối rồi thì quên", () => {
  expect(unreported([2, 3], [2])).toEqual([3]);
  expect(unreported([2], [2])).toEqual([]);
  const reported = [2];
  expect(stillReported(reported, [2, 3])).toBe(reported);
  expect(stillReported(reported, [3])).toEqual([]);
});

it("câu quét bù xong nêu đủ tên khi nhiều board xong cùng nhịp", () => {
  expect(scanCopy.caughtUp(["B2"])).toBe("App đã quét lại board B2. Bản dịch bù sẽ về dần.");
  expect(scanCopy.caughtUp(["B2", "B3"])).toBe("App đã quét lại 2 board: B2, B3. Bản dịch bù sẽ về dần.");
});
