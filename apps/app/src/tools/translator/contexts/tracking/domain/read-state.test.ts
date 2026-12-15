import { describe, expect, it } from "vitest";
import {
  coveredByUpTo,
  countsAsNewTranslation,
  isUnread,
  lastTranslatedAtOnReady,
  markRead,
  markReadFor,
  markAssignedFor,
  markUnreadFor,
  NO_READ_MARK,
  READ_STATE_READ,
  readStateFor,
  unreadAt,
} from "./read-state.ts";

const T1 = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-01T04:00:00.000Z";
const ready = (reasons: Array<"new_issue" | "new_comment" | "edited" | "requested">, at: string) => ({
  contents: reasons.map((reason) => ({ reason })),
  occurredAt: at,
});

describe("countsAsNewTranslation (AC-A17)", () => {
  it("mọi reason hiện có đều tính, kể cả requested", () => {
    for (const r of ["new_issue", "new_comment", "edited", "requested"] as const) expect(countsAsNewTranslation(r)).toBe(true);
    expect(isUnread(readStateFor({ lastTranslatedAt: lastTranslatedAtOnReady(null, ready(["requested"], T1)) }, NO_READ_MARK, null))).toBe(true);
  });
});

describe("markRead (AC-A12)", () => {
  const unread = { unreadSince: T1, lastTranslatedAt: T1, assignedAt: null };
  it("upTo >= lastTranslatedAt thì đã đọc", () => {
    expect(markRead(unread, T1)).toEqual({ changed: true, state: { unreadSince: null, lastTranslatedAt: T1, assignedAt: null } });
    expect(markRead(unread, T2).changed).toBe(true);
  });
  it("bản dịch mới hơn upTo thì giữ chưa đọc", () => {
    const newer = { unreadSince: T1, lastTranslatedAt: T2, assignedAt: null };
    expect(markRead(newer, T1)).toEqual({ changed: false, state: newer, reason: "newer_translation" });
    expect(markRead(newer, null).changed).toBe(false);
  });
  it("lastTranslatedAt null (đánh dấu chưa đọc tay) thì upTo null vẫn đọc được", () => {
    expect(markRead({ unreadSince: T1, lastTranslatedAt: null, assignedAt: null }, null).changed).toBe(true);
  });
  it("đã đọc rồi thì không đổi", () => {
    expect(markRead(READ_STATE_READ, null)).toMatchObject({ changed: false, reason: "already_read" });
  });
  it("so bằng thời điểm, không so chuỗi", () => {
    const s = { unreadSince: T1, lastTranslatedAt: "2026-12-01T10:00:00+07:00", assignedAt: null }; // = 03:00Z
    expect(markRead(s, T1).changed).toBe(true);
  });
});

describe("103 AC-1 read state theo người xem (readStateFor, markReadFor, markUnreadFor)", () => {
  const T3 = "2026-12-01T05:00:00.000Z";
  const issue = { lastTranslatedAt: T2 };
  const mark = (readUpTo: string | null, unreadSince: string | null = null) => ({ readUpTo, unreadSince, assignedAt: null });

  it("không dấu, không mốc → chưa đọc, at = lastTranslatedAt", () => {
    const s = readStateFor(issue, NO_READ_MARK, null);
    expect(s).toEqual({ unreadSince: T2, lastTranslatedAt: T2, assignedAt: null });
    expect(isUnread(s)).toBe(true);
    expect(unreadAt(s)).toBe(T2);
  });

  it("mốc đúng bằng bản dịch → đã đọc; mốc trước bản dịch → chưa đọc", () => {
    expect(isUnread(readStateFor(issue, NO_READ_MARK, T2))).toBe(false);
    expect(isUnread(readStateFor(issue, NO_READ_MARK, T1))).toBe(true);
    expect(isUnread(readStateFor(issue, NO_READ_MARK, T3))).toBe(false);
  });

  it("dấu readUpTo = T2 → đã đọc; readUpTo = T1 → chưa đọc", () => {
    expect(isUnread(readStateFor(issue, mark(T2), null))).toBe(false);
    expect(isUnread(readStateFor(issue, mark(T1), null))).toBe(true);
    expect(isUnread(readStateFor(issue, mark(T1), T2))).toBe(false);
  });

  it("dấu unreadSince → chưa đọc dù readUpTo ≥ bản dịch hoặc mốc sau bản dịch; at = lastTranslatedAt", () => {
    for (const s of [readStateFor(issue, mark(T2, T3), null), readStateFor(issue, mark(null, T3), T3), readStateFor(issue, mark(T3, T3), T3)]) {
      expect(isUnread(s)).toBe(true);
      expect(unreadAt(s)).toBe(T2);
    }
  });

  it("issue chưa từng dịch: dấu unreadSince → chưa đọc, at = unreadSince; không dấu → đã đọc", () => {
    const never = { lastTranslatedAt: null };
    const s = readStateFor(never, mark(null, T3), null);
    expect(isUnread(s)).toBe(true);
    expect(unreadAt(s)).toBe(T3);
    expect(readStateFor(never, NO_READ_MARK, null)).toEqual(READ_STATE_READ);
  });

  it("so bằng thời điểm, không so chuỗi", () => {
    expect(isUnread(readStateFor({ lastTranslatedAt: "2026-12-01T11:00:00+07:00" }, NO_READ_MARK, T1))).toBe(true); // 04:00Z > 03:00Z
    expect(isUnread(readStateFor({ lastTranslatedAt: "2026-12-01T10:00:00+07:00" }, NO_READ_MARK, T1))).toBe(false); // = 03:00Z
  });

  it("markReadFor: upTo trước bản dịch hoặc null → newer_translation; upTo = bản dịch → dấu { readUpTo: T2, unreadSince: null, assignedAt: null }", () => {
    const unread = readStateFor(issue, NO_READ_MARK, null);
    expect(markReadFor(unread, NO_READ_MARK, T1)).toEqual({ changed: false, state: unread, reason: "newer_translation" });
    expect(markReadFor(unread, NO_READ_MARK, null)).toMatchObject({ changed: false, reason: "newer_translation" });
    const done = markReadFor(unread, NO_READ_MARK, T2);
    expect(done).toEqual({ changed: true, mark: { readUpTo: T2, unreadSince: null, assignedAt: null }, state: { unreadSince: null, lastTranslatedAt: T2, assignedAt: null } });
    if (done.changed) expect(isUnread(readStateFor(issue, done.mark, null))).toBe(false);
  });

  it("markReadFor giữ readUpTo lớn hơn và xoá unreadSince tay", () => {
    const s = readStateFor(issue, mark(T3, T3), null);
    expect(markReadFor(s, mark(T3, T3), T3)).toMatchObject({ changed: true, mark: { readUpTo: T3, unreadSince: null, assignedAt: null } });
    const manual = readStateFor({ lastTranslatedAt: null }, mark(T1, T3), null);
    expect(markReadFor(manual, mark(T1, T3), null)).toMatchObject({ changed: true, mark: { readUpTo: T1, unreadSince: null, assignedAt: null } });
  });

  it("markReadFor trên issue đã đọc → already_read; markUnreadFor giữ unreadSince cũ, giữ readUpTo", () => {
    const read = readStateFor(issue, mark(T2), null);
    expect(markReadFor(read, mark(T2), T2)).toMatchObject({ changed: false, reason: "already_read" });
    expect(markUnreadFor(mark(T2), T3)).toEqual({ readUpTo: T2, unreadSince: T3, assignedAt: null });
    expect(markUnreadFor(mark(T2, T1), T3)).toEqual({ readUpTo: T2, unreadSince: T1, assignedAt: null });
  });

  it("coveredByUpTo khớp markReadFor(...).changed", () => {
    const marks = [NO_READ_MARK, mark(T1), mark(T2), mark(null, T3), mark(T2, T3)];
    for (const m of marks) {
      for (const start of [null, T1, T2]) {
        const s = readStateFor(issue, m, start);
        for (const upTo of [T1, T2, T3]) expect(coveredByUpTo(s, upTo)).toBe(markReadFor(s, m, upTo).changed);
      }
    }
  });

  it("lastTranslatedAtOnReady: có mục được tính → occurredAt; không có mục → giữ nguyên", () => {
    expect(lastTranslatedAtOnReady(null, ready(["new_comment"], T1))).toBe(T1);
    expect(lastTranslatedAtOnReady(T1, ready(["requested"], T2))).toBe(T2);
    expect(lastTranslatedAtOnReady(T1, ready([], T2))).toBe(T1);
  });

  it("lastTranslatedAtOnReady tăng ngặt: bản dịch mới có occurredAt ≤ mốc hiện có → mốc cũ + 1 ms (006b AC-A5 cùng thời điểm)", () => {
    const T1_1MS = "2026-12-01T03:00:00.001Z";
    expect(lastTranslatedAtOnReady(T1, ready(["requested"], T1))).toBe(T1_1MS);
    expect(lastTranslatedAtOnReady(T2, ready(["edited"], T1))).toBe("2026-12-01T04:00:00.001Z");
    expect(lastTranslatedAtOnReady(T1_1MS, ready(["new_comment"], T1))).toBe("2026-12-01T03:00:00.002Z");
    expect(lastTranslatedAtOnReady(T1, ready([], T1))).toBe(T1);
    // Đã đọc tới bản dịch trước (readUpTo = T1) thì bản dịch lại cùng thời điểm vẫn là chưa đọc; đọc tới mốc mới thì hết.
    const next = lastTranslatedAtOnReady(T1, ready(["requested"], T1));
    expect(isUnread(readStateFor({ lastTranslatedAt: next }, { readUpTo: T1, unreadSince: null, assignedAt: null }, null))).toBe(true);
    expect(isUnread(readStateFor({ lastTranslatedAt: next }, { readUpTo: next, unreadSince: null, assignedAt: null }, null))).toBe(false);
  });
});

describe("105 AC-4 dấu vừa được assign (assignedAt)", () => {
  const T0 = "2026-12-01T02:00:00.000Z";
  const T3 = "2026-12-01T05:00:00.000Z";
  const T4 = "2026-12-01T06:00:00.000Z";
  const issue = { lastTranslatedAt: T1 };
  const assigned = (readUpTo: string | null, assignedAt: string | null, unreadSince: string | null = null) => ({ readUpTo, unreadSince, assignedAt });

  it("assignedAt sau bản dịch đã đọc → chưa đọc, unreadAt = assignedAt; assignedAt trước bản dịch → unreadAt = bản dịch", () => {
    const s = readStateFor(issue, assigned(T1, T2), null);
    expect(isUnread(s)).toBe(true);
    expect(unreadAt(s)).toBe(T2);
    const old = readStateFor(issue, assigned(T1, T0), null);
    expect(isUnread(old)).toBe(true);
    expect(unreadAt(old)).toBe(T1);
  });

  it("issue chưa từng dịch: chưa đọc, unreadAt = assignedAt; mốc đọc sau assignedAt vẫn chưa đọc", () => {
    const s = readStateFor({ lastTranslatedAt: null }, assigned(null, T2), T3);
    expect(isUnread(s)).toBe(true);
    expect(unreadAt(s)).toBe(T2);
    expect(s.assignedAt).toBe(T2);
  });

  it("markReadFor xoá assignedAt; bản dịch mới hơn upTo → không đổi, assignedAt giữ", () => {
    const s = readStateFor(issue, assigned(T1, T2), null);
    expect(markReadFor(s, assigned(T1, T2), T1)).toMatchObject({ changed: true, mark: { readUpTo: T1, unreadSince: null, assignedAt: null } });
    const newer = readStateFor({ lastTranslatedAt: T3 }, assigned(T1, T2), null);
    const kept = markReadFor(newer, assigned(T1, T2), T1);
    expect(kept).toMatchObject({ changed: false, reason: "newer_translation" });
    expect(kept.state.assignedAt).toBe(T2);
  });

  it("coveredByUpTo: upTo ≥ assignedAt → true; lần assign tới sau upTo → false", () => {
    const s = readStateFor(issue, assigned(T1, T2), null);
    expect(coveredByUpTo(s, T3)).toBe(true);
    expect(coveredByUpTo(s, T2)).toBe(true);
    expect(coveredByUpTo(s, "2026-12-01T03:30:00.000Z")).toBe(false);
  });

  it("markUnreadFor giữ assignedAt; markAssignedFor ghi lần mới nhất", () => {
    expect(markUnreadFor(assigned(T1, T2), T3)).toEqual({ readUpTo: T1, unreadSince: T3, assignedAt: T2 });
    expect(markAssignedFor(assigned(T1, T2, T3), T4)).toEqual({ readUpTo: T1, unreadSince: T3, assignedAt: T4 });
    expect(markAssignedFor(NO_READ_MARK, T4)).toEqual({ readUpTo: null, unreadSince: null, assignedAt: T4 });
  });

  it("assignedAt null: unreadAt giữ lastTranslatedAt ?? unreadSince (103)", () => {
    expect(unreadAt(readStateFor(issue, NO_READ_MARK, null))).toBe(T1);
    expect(unreadAt(readStateFor({ lastTranslatedAt: null }, assigned(null, null, T3), null))).toBe(T3);
  });
});
