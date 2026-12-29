import { describe, expect, it } from "vitest";
import { chatCutoffOf, chatTableOf, parseChatText, shortDescriptionOf } from "./chat-thread.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftEntry } from "./worklog-draft.ts";

const D = (s: string) => s as VnDate;
const e = (id: number, date: string, durationMinutes: number | null, description = "d"): DraftEntry => ({
  id,
  date: D(date),
  position: 0,
  logTicket: "SM-1",
  workRef: null,
  durationMinutes,
  description,
  ticketSource: "rules",
  aiOrigin: null,
  dateGuessed: false,
});

describe("chat-thread domain (095 D-6, D-8)", () => {
  it("parseChatText: NFC + trim, rỗng → empty_message, > 2000 code point → message_too_long", () => {
    expect(parseChatText("  sửa form  ")).toEqual({ ok: true, text: "sửa form" });
    expect(parseChatText("   ")).toEqual({ ok: false, error: "empty_message" });
    expect(parseChatText("a".repeat(2000))).toMatchObject({ ok: true });
    expect(parseChatText("a".repeat(2001))).toEqual({ ok: false, error: "message_too_long" });
    expect(parseChatText("😀".repeat(2000))).toMatchObject({ ok: true });
  });

  it("chatCutoffOf: 7 ngày trước", () => {
    expect(chatCutoffOf(new Date("2026-12-18T03:00:01Z"))).toBe("2026-12-11T03:00:01.000Z");
  });

  it("shortDescriptionOf: ≤ 80 + …", () => {
    expect(shortDescriptionOf("x".repeat(80))).toBe("x".repeat(80));
    expect(shortDescriptionOf("x".repeat(81))).toBe(`${"x".repeat(80)}…`);
  });

  it("chatTableOf: dòng bị chạm + Tổng mỗi ngày; loggedSeconds chỉ cho boardDate", () => {
    const table = chatTableOf({
      snapshotAt: "2026-12-11T03:00:00.000Z",
      touched: [
        { change: "added", entry: e(3, "2026-12-10", 60, "y".repeat(90)), newlyGuessed: false },
        { change: "deleted", entry: e(1, "2026-12-11", 30), newlyGuessed: false },
      ],
      days: [
        { date: D("2026-12-10"), entries: [e(3, "2026-12-10", 60)] },
        { date: D("2026-12-11"), entries: [e(2, "2026-12-11", null), e(4, "2026-12-11", 45)] },
      ],
      boardDate: D("2026-12-11"),
      boardLoggedSeconds: 7200,
    });
    expect(table.rows.map((r) => [r.entryId, r.change, r.description.length])).toEqual([
      [3, "added", 81],
      [1, "deleted", 1],
    ]);
    expect(table.totals).toEqual([
      { date: "2026-12-10", draftMinutes: 60, loggedSeconds: null },
      { date: "2026-12-11", draftMinutes: 45, loggedSeconds: 7200 },
    ]);
  });
});
