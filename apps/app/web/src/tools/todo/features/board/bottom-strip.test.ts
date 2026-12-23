import { describe, expect, it } from "vitest";
import { NO_STRIP, sameStrip, stripState, type StripMetrics } from "./bottom-strip.ts";

/** Khung nhìn 100..300; mặc định: tràn, mọi thứ còn ở dưới. */
const metrics = (over: Partial<StripMetrics> = {}): StripMetrics => ({
  viewTop: 100,
  viewBottom: 300,
  contentHeight: 900,
  roomHeight: 228,
  contentBottom: 800,
  heading: { top: 600, bottom: 630 },
  lastOpenBottom: 590,
  ...over,
});
const labels = (over: Partial<StripMetrics> = {}) => {
  const { done, more } = stripState(metrics(over));
  return [done, more];
};

describe("stripState (146 AC-28)", () => {
  it("còn việc chưa xong ở dưới, tiêu đề cũng ở dưới: cả hai", () => {
    expect(labels()).toEqual(["down", true]);
  });

  it("mọi việc chưa xong đã hiện, tiêu đề còn ở dưới: chỉ Đã xong", () => {
    expect(labels({ lastOpenBottom: 290, heading: { top: 295, bottom: 325 } })).toEqual(["down", false]);
  });

  it("thấy tiêu đề, còn việc đã xong ở dưới: chỉ Còn việc", () => {
    expect(labels({ heading: { top: 120, bottom: 150 }, lastOpenBottom: 110 })).toEqual([null, true]);
  });

  it("tiêu đề khuất phía trên, chưa tới cuối: cả hai", () => {
    expect(labels({ heading: { top: 20, bottom: 50 }, lastOpenBottom: 10 })).toEqual(["up", true]);
  });

  it("tới cuối, tiêu đề khuất phía trên: chỉ Đã xong", () => {
    expect(labels({ heading: { top: 20, bottom: 50 }, lastOpenBottom: 10, contentBottom: 292 })).toEqual(["up", false]);
  });

  it("tới cuối, thấy tiêu đề: trống", () => {
    expect(labels({ heading: { top: 120, bottom: 150 }, lastOpenBottom: 110, contentBottom: 292 })).toEqual([null, false]);
  });

  it("tiêu đề phải hiện trọn mới tính là thấy; dòng cuối còn bị cắt thì vẫn còn việc; sai số 1px", () => {
    expect(labels({ heading: { top: 280, bottom: 302 }, lastOpenBottom: 270 })).toEqual(["down", false]);
    expect(labels({ heading: { top: 280, bottom: 301 }, lastOpenBottom: 270 })).toEqual([null, true]);
    expect(labels({ heading: { top: 98, bottom: 128 }, lastOpenBottom: 90 })).toEqual(["up", true]);
    expect(labels({ heading: null, contentBottom: 301 })).toEqual([null, false]);
    expect(labels({ heading: null, contentBottom: 302 })).toEqual([null, true]);
  });

  it("chưa có việc đã xong thì chỉ có Còn việc", () => {
    expect(labels({ heading: null })).toEqual([null, true]);
  });

  it("xét tràn theo chỗ có được khi không có dải: dải không tự làm sticky tràn rồi bật tắt", () => {
    expect(stripState(metrics({ contentHeight: 229 })).overflow).toBe(false);
    expect(stripState(metrics({ contentHeight: 230 })).overflow).toBe(true);
  });

  it("vùng cuộn kẹt ở đệm 8px: có dải và không có dải cho cùng kết quả", () => {
    // Đầu sticky và khung dán chiếm gần hết: chỗ còn lại 8px, vùng cuộn không co thấp hơn đệm của nó; dải (nếu có) bị cắt mất.
    const stuck = { viewTop: 100, viewBottom: 108, roomHeight: 8, contentHeight: 29, contentBottom: 121, heading: null, lastOpenBottom: null };
    expect(stripState(metrics(stuck)).overflow).toBe(true);
    // Đủ chỗ thì không tràn, dù vùng cuộn đang bị dải lấy mất 28px (cao 8px).
    expect(stripState(metrics({ ...stuck, roomHeight: 36 })).overflow).toBe(false);
  });

  it("không tràn thì không có chữ nào", () => {
    expect(stripState(metrics({ contentHeight: 200 }))).toBe(NO_STRIP);
  });

  it("so hai trạng thái", () => {
    expect(sameStrip(stripState(metrics()), stripState(metrics()))).toBe(true);
    expect(sameStrip(NO_STRIP, stripState(metrics()))).toBe(false);
  });
});
