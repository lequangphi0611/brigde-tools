import { describe, expect, it } from "vitest";
import { markRead, markUnread, onTranslationReady, countsAsNewTranslation, READ_STATE_READ, isUnread } from "./read-state.ts";

const T1 = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-01T04:00:00.000Z";
const ready = (reasons: Array<"new_issue" | "new_comment" | "edited" | "requested">, at: string) => ({
  contents: reasons.map((reason) => ({ reason })),
  occurredAt: at,
});

describe("onTranslationReady (AC-A17)", () => {
  it("đã đọc -> chưa đọc, lần hai giữ unreadSince và đổi lastTranslatedAt", () => {
    const s1 = onTranslationReady(READ_STATE_READ, ready(["edited"], T1));
    expect(s1).toEqual({ unreadSince: T1, lastTranslatedAt: T1 });
    expect(onTranslationReady(s1, ready(["new_comment"], T2))).toEqual({ unreadSince: T1, lastTranslatedAt: T2 });
  });
  it("mọi reason hiện có đều tính, kể cả requested", () => {
    for (const r of ["new_issue", "new_comment", "edited", "requested"] as const) expect(countsAsNewTranslation(r)).toBe(true);
    expect(isUnread(onTranslationReady(READ_STATE_READ, ready(["requested"], T1)))).toBe(true);
  });
  it("event không có mục nào thì giữ nguyên", () => {
    expect(onTranslationReady(READ_STATE_READ, ready([], T1))).toBe(READ_STATE_READ);
  });
});

describe("markRead (AC-A12)", () => {
  const unread = { unreadSince: T1, lastTranslatedAt: T1 };
  it("upTo >= lastTranslatedAt thì đã đọc", () => {
    expect(markRead(unread, T1)).toEqual({ changed: true, state: { unreadSince: null, lastTranslatedAt: T1 } });
    expect(markRead(unread, T2).changed).toBe(true);
  });
  it("bản dịch mới hơn upTo thì giữ chưa đọc", () => {
    const newer = { unreadSince: T1, lastTranslatedAt: T2 };
    expect(markRead(newer, T1)).toEqual({ changed: false, state: newer, reason: "newer_translation" });
    expect(markRead(newer, null).changed).toBe(false);
  });
  it("lastTranslatedAt null (đánh dấu chưa đọc tay) thì upTo null vẫn đọc được", () => {
    expect(markRead({ unreadSince: T1, lastTranslatedAt: null }, null).changed).toBe(true);
  });
  it("đã đọc rồi thì không đổi", () => {
    expect(markRead(READ_STATE_READ, null)).toMatchObject({ changed: false, reason: "already_read" });
  });
  it("so bằng thời điểm, không so chuỗi", () => {
    const s = { unreadSince: T1, lastTranslatedAt: "2026-12-01T10:00:00+07:00" }; // = 03:00Z
    expect(markRead(s, T1).changed).toBe(true);
  });
});

describe("markUnread", () => {
  it("đặt unreadSince = now nếu chưa có, giữ cái cũ nếu đã có", () => {
    expect(markUnread(READ_STATE_READ, T2)).toEqual({ unreadSince: T2, lastTranslatedAt: null });
    expect(markUnread({ unreadSince: T1, lastTranslatedAt: T1 }, T2).unreadSince).toBe(T1);
  });
});
