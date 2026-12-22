import { describe, expect, it } from "vitest";
import {
  type WhatsNewReader,
  compareNewestFirst,
  isEntryVisibleTo,
  sortNewestFirst,
  unseenBatchesFor,
  visibleBatchesFor,
  visibleEntries,
  whatsNewDateOf,
  whatsNewStartDate,
} from "./visibility.ts";
import type { WhatsNewBatch, WhatsNewEntry } from "./whats-new.ts";

const e = (tool: string, audience: "everyone" | "admin" = "everyone", text = `Mục của ${tool} cho ${audience}.`): WhatsNewEntry => ({
  tool,
  audience,
  kind: "feature",
  text,
});
const batch = (id: string, entries: readonly WhatsNewEntry[], publish = true): WhatsNewBatch => ({ id, date: id.slice(0, 10), publish, stories: ["130"], entries });

const ALL_TOOLS = ["app", "translator", "worklog-assistant"];
const admin: WhatsNewReader = { userId: 1, isAdmin: true, tools: ALL_TOOLS };
const memberT: WhatsNewReader = { userId: 2, isAdmin: false, tools: ["app", "translator"] };
const memberNone: WhatsNewReader = { userId: 3, isAdmin: false, tools: ["app"] };
const NONE = new Set<string>();

describe("whatsNewStartDate (125, D-3, AC-13): ngày lịch giờ VN UTC+7 của created_at", () => {
  it.each([
    ["2026-12-29T16:59:59.999Z", "2026-12-29"],
    ["2026-12-29T17:00:00.000Z", "2026-12-30"],
    ["2026-12-31T20:00:00.000Z", "2027-01-01"],
    ["2028-02-28T17:00:00.000Z", "2028-02-29"],
    ["2026-12-29T18:00:00.000Z", "2026-12-30"],
    ["2026-12-01T03:00:00.000Z", "2026-12-01"],
    ["2026-12-01T03:00:00Z", "2026-12-01"],
  ])("%s → %s", (createdAt, expected) => {
    expect(whatsNewStartDate(createdAt)).toBe(expected);
  });

  it("chuỗi không đọc được → null (không ném)", () => {
    expect(whatsNewStartDate("")).toBeNull();
    expect(whatsNewStartDate("hôm qua")).toBeNull();
  });
});

describe("whatsNewDateOf (124, D-1, AC-3): ngày lịch giờ VN của một thời điểm ISO, dùng chung với whatsNewStartDate", () => {
  it.each([
    ["2026-12-29T18:00:00Z", "2026-12-30"],
    ["2026-12-29T16:59:59Z", "2026-12-29"],
    ["2026-12-29T17:00:00.000Z", "2026-12-30"],
    ["2026-12-22T03:00:00Z", "2026-12-22"],
  ])("%s → %s", (iso, expected) => {
    expect(whatsNewDateOf(iso)).toBe(expected);
    expect(whatsNewStartDate(iso)).toBe(expected);
  });

  it("chuỗi không đọc được → null", () => {
    expect(whatsNewDateOf("không phải giờ")).toBeNull();
  });
});

describe("isEntryVisibleTo / visibleEntries (125, D-4, AC-13)", () => {
  it("('app', everyone) thấy với mọi người đọc; ('app', admin) chỉ admin", () => {
    for (const r of [admin, memberT, memberNone]) expect(isEntryVisibleTo(e("app"), r)).toBe(true);
    expect(isEntryVisibleTo(e("app", "admin"), admin)).toBe(true);
    expect(isEntryVisibleTo(e("app", "admin"), memberT)).toBe(false);
  });

  it("tool không thuộc reader.tools không thấy (kể cả admin nếu tools không có)", () => {
    expect(isEntryVisibleTo(e("worklog-assistant"), memberT)).toBe(false);
    expect(isEntryVisibleTo(e("translator"), memberNone)).toBe(false);
    expect(isEntryVisibleTo(e("translator", "admin"), { userId: 9, isAdmin: true, tools: ["app"] })).toBe(false);
  });

  it("giữ thứ tự mục trong file", () => {
    const entries = [e("translator", "everyone", "Một một một một."), e("app"), e("worklog-assistant"), e("translator", "everyone", "Hai hai hai hai.")];
    expect(visibleEntries(entries, memberT)).toEqual([entries[0], entries[1], entries[3]]);
    expect(visibleEntries(entries, admin)).toEqual(entries);
  });
});

describe("compareNewestFirst / sortNewestFirst (125, D-4)", () => {
  it("date giảm dần, cùng date id giảm dần; không đổi mảng gốc", () => {
    const input = [batch("2026-12-10-a", [e("app")]), batch("2026-12-20-a", [e("app")]), batch("2026-12-20-b", [e("app")])];
    const sorted = sortNewestFirst(input);
    expect(sorted.map((b) => b.id)).toEqual(["2026-12-20-b", "2026-12-20-a", "2026-12-10-a"]);
    expect(input.map((b) => b.id)).toEqual(["2026-12-10-a", "2026-12-20-a", "2026-12-20-b"]);
    expect(compareNewestFirst({ id: "x", date: "2026-12-01" }, { id: "x", date: "2026-12-01" })).toBe(0);
  });
});

describe("visibleBatchesFor / unseenBatchesFor (125, D-4, D-7, AC-13)", () => {
  it("chỉ trả id, date, entries đã lọc; mới nhất trên", () => {
    const b1 = batch("2026-12-10-a", [e("app"), e("worklog-assistant")]);
    const b2 = batch("2026-12-20-a", [e("translator")]);
    expect(visibleBatchesFor([b1, b2], memberT, "2026-12-01")).toEqual([
      { id: "2026-12-20-a", date: "2026-12-20", entries: [e("translator")] },
      { id: "2026-12-10-a", date: "2026-12-10", entries: [e("app")] },
    ]);
  });

  it("đợt date = mốc hiện; date = mốc trừ 1 ngày không hiện; không so với hôm nay (đợt tương lai vẫn hiện)", () => {
    const batches = [batch("2026-12-29-old", [e("app")]), batch("2026-12-30-same", [e("app")]), batch("2099-01-01-future", [e("app")])];
    expect(unseenBatchesFor(batches, memberNone, "2026-12-30", NONE).map((b) => b.id)).toEqual(["2099-01-01-future", "2026-12-30-same"]);
  });

  it("đợt còn 0 mục sau lọc không trả", () => {
    const batches = [batch("2026-12-20-w", [e("worklog-assistant")]), batch("2026-12-20-adm", [e("app", "admin")])];
    expect(unseenBatchesFor(batches, memberT, "2026-12-01", NONE)).toEqual([]);
    expect(unseenBatchesFor(batches, admin, "2026-12-01", NONE).map((b) => b.id)).toEqual(["2026-12-20-w", "2026-12-20-adm"]);
  });

  it("đợt publish false không trả (kể cả khi lọt vào danh sách)", () => {
    expect(visibleBatchesFor([batch("2026-12-15-skip", [e("app")], false)], admin, "2026-12-01")).toEqual([]);
  });

  it("đợt đã đánh dấu không trả ở unseen nhưng vẫn có ở visible (đánh dấu lại idempotent)", () => {
    const batches = [batch("2026-12-20-a", [e("app")]), batch("2026-12-21-b", [e("app")])];
    const seen = new Set(["2026-12-21-b", "2026-12-25-khong-co"]);
    expect(unseenBatchesFor(batches, memberNone, "2026-12-01", seen).map((b) => b.id)).toEqual(["2026-12-20-a"]);
    expect(visibleBatchesFor(batches, memberNone, "2026-12-01").map((b) => b.id)).toEqual(["2026-12-21-b", "2026-12-20-a"]);
  });

  it("mốc null (không đọc được created_at) → không có đợt nào", () => {
    expect(visibleBatchesFor([batch("2026-12-20-a", [e("app")])], admin, null)).toEqual([]);
  });
});
