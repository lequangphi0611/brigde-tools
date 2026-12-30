import { describe, expect, it } from "vitest";
import { BACKUP_STALE_MS, backupLevel, DISK_LOOK_BYTES, DISK_NOW_BYTES, diskLevel, isIgnoredAppError, isNoticeDue, isSevereOutage, type OutageFacts } from "./attention.ts";

const vn = (time: string, day = "2026-12-30"): string => new Date(`${day}T${time}:00+07:00`).toISOString();

describe("isSevereOutage (227 AC-2)", () => {
  /** Hai người gặp, 16:20 tới 16:50, đúng nửa số lần gọi hỏng. */
  const base: OutageFacts = { from: vn("16:20"), to: vn("16:50"), people: 2, unattributed: 0, now: { calls: 20, failed: 10, limited: 0 }, over: true };
  const severe = (over: Partial<OutageFacts>): boolean => isSevereOutage({ ...base, ...over });

  it("đủ 30 phút giữa lần hỏng đầu và cuối", () => {
    expect([severe({}), severe({ to: vn("16:49") })]).toEqual([true, false]);
  });

  it("một người gặp thì chưa; việc nền gặp thì có, dù không có tên ai", () => {
    expect([severe({ people: 1 }), severe({ people: 0, unattributed: 1 }), severe({ people: 1, unattributed: 1 })]).toEqual([false, true, true]);
  });

  it("từ nửa số lần gọi không được, tính cả bị bảo gọi chậm lại; không gọi lần nào thì không kết luận", () => {
    const now = (calls: number, failed: number, limited = 0) => severe({ now: { calls, failed, limited }, over: false });
    expect([now(20, 9), now(20, 9, 1), now(3, 0, 3), now(2, 2), now(0, 0), now(200, 2)]).toEqual([false, true, true, true, false, false]);
  });

  it("phần lớn lần gọi vẫn được: chỉ nặng khi vượt ngưỡng và từ 5 người gặp", () => {
    const now = { calls: 100, failed: 9, limited: 0 };
    expect([severe({ now, people: 11 }), severe({ now, people: 5 }), severe({ now, people: 4 }), severe({ now, people: 11, over: false })]).toEqual([true, true, false, false]);
  });
});

describe("diskLevel, backupLevel (227 AC-3)", () => {
  it("ổ đĩa: đúng 5 GB chưa nêu, đúng 2 GB chưa nặng, chưa đọc được thì không nói", () => {
    expect([DISK_LOOK_BYTES, DISK_LOOK_BYTES - 1, DISK_NOW_BYTES, DISK_NOW_BYTES - 1, 0, null].map(diskLevel)).toEqual([null, "look", "look", "now", "now", null]);
  });

  it("sao lưu: còn bản tốt chưa quá 26 giờ thì chưa nặng; chưa có bản nào, bản ở tương lai, hay dữ liệu gốc hỏng thì nặng", () => {
    const now = new Date(vn("09:00"));
    const level = (ageMs: number | null, reason = "busy") => backupLevel({ reason, lastGoodAt: ageMs === null ? null : new Date(now.getTime() - ageMs).toISOString() }, now);
    expect([level(BACKUP_STALE_MS), level(BACKUP_STALE_MS + 1), level(null), level(-1), level(0, "corrupt")]).toEqual(["look", "now", "now", "now", "now"]);
  });
});

it("isIgnoredAppError (227 AC-5)", () => {
  const ignored = (code: string, source = "GET /x") => isIgnoredAppError({ code, source });
  expect(["backup_failed:low_disk", "asset_failed", "toast_failed:unsupported_platform"].map((c) => ignored(c))).toEqual([true, true, true]);
  expect([ignored("promise_rejected", "web"), ignored("promise_rejected", "index-AbCd1234.js:1:2")]).toEqual([true, false]);
  expect(["render_failed", "toast_failed:timeout", "unexpected"].map((c) => ignored(c))).toEqual([false, false, false]);
});

describe("isNoticeDue (227 AC-7)", () => {
  const due = (last: string | null, now: string) => isNoticeDue(last, new Date(now));

  it("chưa báo lần nào thì báo; trong ngày thì thôi, dù đã quá 8 giờ", () => {
    expect([due(null, vn("09:00")), due(vn("00:10"), vn("23:59"))]).toEqual([true, false]);
  });

  it("sang ngày mới còn phải đủ 8 giờ", () => {
    const last = vn("23:50", "2026-12-29");
    expect([due(last, vn("00:05")), due(last, vn("07:49")), due(last, vn("07:50"))]).toEqual([false, false, true]);
  });

  it("dấu ở tương lai (đồng hồ máy được chỉnh lùi) hoặc hỏng thì coi như chưa báo", () => {
    expect([due(vn("10:00"), vn("09:00")), due("hỏng", vn("09:00"))]).toEqual([true, true]);
  });
});
