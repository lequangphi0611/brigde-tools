import { describe, expect, it } from "vitest";
import { notifySignIn, notifySignOut } from "../../../../shared/api/session-signals.ts";
import { entryKeyOf, forgetReading, noteReadingUnread, readingSpotOf, recallReading, rememberReading, spotState, type ReadingSpot } from "./reading-return.ts";

const spot: ReadingSpot = { list: "/backlog", search: { state: "all" }, issueId: "I_1", y: 400, rowTop: 250 };

describe("chỗ đang đọc khi mở trang đầy đủ (192)", () => {
  it("khoá của mục lịch sử là khoá của router", () => {
    expect(entryKeyOf({ __TSR_key: "a", key: "b" })).toBe("a");
    expect(entryKeyOf({ key: "b" })).toBe("b");
    expect(entryKeyOf({})).toBeNull();
    expect(entryKeyOf(undefined)).toBeNull();
  });

  it("chỉ trả lại cho đúng mục và đúng issue, quên rồi thì thôi", () => {
    rememberReading("k1", { spot, panelTop: 30, keptUnread: false });
    expect(recallReading("k1", "I_1")).toEqual({ spot, panelTop: 30, keptUnread: false });
    expect(recallReading("k1", "I_2")).toBeNull();
    expect(recallReading("k2", "I_1")).toBeNull();
    expect(recallReading(null, "I_1")).toBeNull();
    forgetReading("k1");
    expect(recallReading("k1", "I_1")).toBeNull();
  });

  it("lựa chọn chưa đọc mới nhất đè lựa chọn lúc rời, chỉ của issue đó", () => {
    rememberReading("k3", { spot, panelTop: 0, keptUnread: true });
    noteReadingUnread("I_2", false);
    expect(recallReading("k3", "I_1")?.keptUnread).toBe(true);
    noteReadingUnread("I_1", false);
    expect(recallReading("k3", "I_1")?.keptUnread).toBe(false);
    forgetReading("k3");
  });

  it("đăng xuất, hay đăng nhập sau khi phiên hết hạn, thì quên hết", () => {
    for (const signal of [notifySignOut, () => notifySignIn("an")]) {
      rememberReading("k4", { spot, panelTop: 0, keptUnread: false });
      signal();
      expect(recallReading("k4", "I_1")).toBeNull();
    }
  });

  it("đọc chỗ đang đọc từ state của trang đầy đủ", () => {
    expect(readingSpotOf(spotState(spot))).toEqual(spot);
    expect(readingSpotOf({})).toBeNull();
    expect(readingSpotOf(undefined)).toBeNull();
    expect(readingSpotOf({ issuePanelReturn: { list: "/x" } })).toBeNull();
  });
});
