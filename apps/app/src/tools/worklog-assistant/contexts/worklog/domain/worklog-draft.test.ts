import { describe, expect, it } from "vitest";
import type { VnDate } from "./vn-date.ts";
import {
  draftDateOf,
  draftMinutesOf,
  manualTicketSourceOf,
  parseDraftEntry,
  replaceDraftDay,
  ruleTicketsOf,
  ticketMentioned,
  ticketSourceOf,
  type AiOrigin,
  type DraftEntry,
  type DraftRuleSet,
} from "./worklog-draft.ts";

const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11");
const base = { logTicket: null, workRef: null, durationMinutes: null, description: "" };

const RULES: DraftRuleSet = {
  ruleSetId: 1,
  version: 1,
  instruction: "",
  rows: [
    {
      project: "Sao Mai",
      kind: "B",
      defaultLogTicket: "SM-1",
      workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
      signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] },
    },
  ],
};

describe("parseDraftEntry (095 AC-11)", () => {
  it("ticket: trim + chữ hoa, rỗng → null, sai dạng → invalid_ticket", () => {
    expect(parseDraftEntry({ ...base, logTicket: "  sm-2 " })).toEqual({ ok: true, value: { ...base, logTicket: "SM-2" } });
    expect(parseDraftEntry({ ...base, logTicket: "   " })).toEqual({ ok: true, value: base });
    expect(parseDraftEntry({ ...base, logTicket: "SM 2" })).toEqual({ ok: false, issues: [{ field: "logTicket", code: "invalid_ticket" }] });
  });

  it("workRef: NFC + trim, rỗng → null, > 300 → too_long, ký tự điều khiển → invalid_text", () => {
    expect(parseDraftEntry({ ...base, workRef: " sao-mai/web#12 " })).toMatchObject({ ok: true, value: { workRef: "sao-mai/web#12" } });
    expect(parseDraftEntry({ ...base, workRef: "" })).toMatchObject({ ok: true, value: { workRef: null } });
    expect(parseDraftEntry({ ...base, workRef: "x".repeat(300) })).toMatchObject({ ok: true });
    expect(parseDraftEntry({ ...base, workRef: "x".repeat(301) })).toEqual({ ok: false, issues: [{ field: "workRef", code: "too_long" }] });
    expect(parseDraftEntry({ ...base, workRef: "a\u0007b" })).toEqual({ ok: false, issues: [{ field: "workRef", code: "invalid_text" }] });
    expect(parseDraftEntry({ ...base, workRef: "a\nb" })).toEqual({ ok: false, issues: [{ field: "workRef", code: "invalid_text" }] });
    // NFD → NFC: "ệ" ghép đếm một ký tự.
    expect(parseDraftEntry({ ...base, workRef: "ệ" })).toMatchObject({ ok: true, value: { workRef: "ệ" } });
  });

  it("durationMinutes: 0, 1441, 1.5 → invalid_duration; 1, 1440, null hợp lệ", () => {
    for (const bad of [0, 1441, 1.5, -1]) expect(parseDraftEntry({ ...base, durationMinutes: bad })).toEqual({ ok: false, issues: [{ field: "durationMinutes", code: "invalid_duration" }] });
    for (const good of [1, 1440, null]) expect(parseDraftEntry({ ...base, durationMinutes: good })).toMatchObject({ ok: true, value: { durationMinutes: good } });
  });

  it("description: NFC + trim, giữ xuống dòng giữa, > 1000 → too_long, ký tự điều khiển ngoài \\n \\t → invalid_text", () => {
    expect(parseDraftEntry({ ...base, description: "  dòng 1\r\ndòng\t2  " })).toMatchObject({ ok: true, value: { description: "dòng 1\ndòng\t2" } });
    expect(parseDraftEntry({ ...base, description: "x".repeat(1000) })).toMatchObject({ ok: true });
    expect(parseDraftEntry({ ...base, description: "x".repeat(1001) })).toEqual({ ok: false, issues: [{ field: "description", code: "too_long" }] });
    expect(parseDraftEntry({ ...base, description: "a\u0000b" })).toEqual({ ok: false, issues: [{ field: "description", code: "invalid_text" }] });
  });

  it("nhiều trường sai: mỗi trường một mã", () => {
    const r = parseDraftEntry({ logTicket: "x", workRef: "y".repeat(301), durationMinutes: 0, description: "ok" });
    expect(r).toEqual({ ok: false, issues: [{ field: "logTicket", code: "invalid_ticket" }, { field: "workRef", code: "too_long" }, { field: "durationMinutes", code: "invalid_duration" }] });
  });
});

describe("draftDateOf", () => {
  it("đúng dạng và không sau hôm nay", () => {
    expect(draftDateOf("2026-12-11", TODAY)).toBe("2026-12-11");
    expect(draftDateOf("2026-12-12", TODAY)).toBeNull();
    expect(draftDateOf("2026-02-30", TODAY)).toBeNull();
    expect(draftDateOf("1999-12-31", TODAY)).toBeNull();
  });
});

describe("ticketSourceOf, manualTicketSourceOf (095 AC-11)", () => {
  const ruleTickets = ruleTicketsOf(RULES);
  const ctx = (userTexts: string[]) => ({ ruleTickets, userTexts });

  it("ticket của bộ rule: mặc định và theo loại việc", () => {
    expect([...ruleTickets].sort()).toEqual(["SM-1", "SM-2"]);
    expect(ruleTicketsOf(null).size).toBe(0);
    expect(ticketSourceOf("SM-1", ctx([]))).toBe("rules");
    expect(ticketSourceOf("SM-2", ctx([]))).toBe("rules");
  });

  it("user: khoá có trong tin, không phân biệt hoa thường, có ranh giới", () => {
    expect(ticketSourceOf("XY-9", ctx(["chiều review PR xy-9."]))).toBe("user");
    expect(ticketSourceOf("XY-9", ctx(["review XY-90"]))).toBe("outside");
    expect(ticketSourceOf("XY-9", ctx(["review AXY-9"]))).toBe("outside");
    expect(ticketSourceOf("XY-9", ctx(["review XY-9-1"]))).toBe("outside");
    expect(ticketSourceOf("XY-9", ctx(["(XY-9)"]))).toBe("user");
    expect(ticketMentioned("A.B-1", ["AxB-1"])).toBe(false);
  });

  it("outside và null", () => {
    expect(ticketSourceOf("QQ-5", ctx(["hôm qua họp khách 1h"]))).toBe("outside");
    expect(ticketSourceOf(null, ctx(["XY-9"]))).toBeNull();
  });

  it("sửa tay: ticket không đổi giữ nguồn cũ (kể cả outside); đổi/mới → rules hoặc user, không bao giờ outside", () => {
    expect(manualTicketSourceOf("QQ-5", { logTicket: "QQ-5", ticketSource: "outside" }, ruleTickets)).toBe("outside");
    expect(manualTicketSourceOf("SM-2", { logTicket: "SM-1", ticketSource: "rules" }, ruleTickets)).toBe("rules");
    expect(manualTicketSourceOf("QQ-6", { logTicket: "QQ-5", ticketSource: "outside" }, ruleTickets)).toBe("user");
    expect(manualTicketSourceOf("QQ-6", null, ruleTickets)).toBe("user");
    expect(manualTicketSourceOf(null, { logTicket: "QQ-5", ticketSource: "outside" }, ruleTickets)).toBeNull();
  });
});

describe("draftMinutesOf", () => {
  it("bỏ dòng thiếu giờ", () => {
    expect(draftMinutesOf([{ ...base, durationMinutes: 90 }, base, { ...base, durationMinutes: 45 }])).toBe(135);
    expect(draftMinutesOf([])).toBe(0);
  });
});

describe("replaceDraftDay (sửa tay, 095 AC-11)", () => {
  const ORIGIN: AiOrigin = {
    userText: "sáng sửa form",
    aiEntry: { date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form" },
    ruleSetId: 1,
    ruleVersion: 1,
    model: "m",
    at: "2026-12-11T03:00:00.000Z",
  };
  const e = (id: number, over: Partial<DraftEntry> = {}): DraftEntry => ({ id, date: TODAY, position: id, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form", ticketSource: "rules", aiOrigin: ORIGIN, dateGuessed: false, held: false, uncertain: false, ...over });
  const current = [e(1), e(2, { logTicket: "XY-9", durationMinutes: null, description: "Review PR", ticketSource: "user" })];
  const rt = ruleTicketsOf(RULES);
  const input = (id: number | null, over: Partial<{ logTicket: string | null; workRef: string | null; durationMinutes: number | null; description: string }> = {}) => ({
    id,
    logTicket: "SM-1",
    workRef: null,
    durationMinutes: 90,
    description: "Sửa form",
    ...over,
  });

  it("giống hệt → changed false", () => {
    const r = replaceDraftDay(TODAY, current, [input(1), input(2, { logTicket: "XY-9", durationMinutes: null, description: "Review PR" })], rt);
    expect(r).toMatchObject({ ok: true, changed: false });
  });

  it("sửa, thêm, xoá: aiOrigin giữ nguyên khi sửa tay, nguồn ticket theo luật sửa tay, vị trí theo thứ tự gửi", () => {
    const r = replaceDraftDay(TODAY, current, [input(2, { logTicket: "xy-9", durationMinutes: 90, description: "Review PR" }), input(null, { logTicket: "", durationMinutes: 45, description: "Họp daily" })], rt);
    expect(r).toEqual({
      ok: true,
      changed: true,
      entries: [
        { id: 2, date: TODAY, position: 0, logTicket: "XY-9", workRef: null, durationMinutes: 90, description: "Review PR", ticketSource: "user", aiOrigin: ORIGIN, dateGuessed: false, held: false, uncertain: false },
        { id: null, date: TODAY, position: 1, logTicket: null, workRef: null, durationMinutes: 45, description: "Họp daily", ticketSource: null, aiOrigin: null, dateGuessed: false, held: false, uncertain: false },
      ],
    });
  });

  it("202 AC-8: sửa tay giữ dấu ngày đoán, dòng mới có ngày rõ", () => {
    const r = replaceDraftDay(TODAY, [e(1, { dateGuessed: true })], [input(1, { durationMinutes: 30 }), input(null)], rt);
    expect(r.ok && r.entries.map((x) => x.dateGuessed)).toEqual([true, false]);
  });

  it("205 AC-9: sửa tay giữ dấu giữ lại, kể cả khi thân cố đổi; dòng mới nhận dấu gửi kèm (hoàn tác xoá), vắng → không giữ", () => {
    const r = replaceDraftDay(TODAY, [e(1, { held: true }), e(2)], [input(1, { durationMinutes: 30 }), { ...input(2), held: true }, { ...input(null), held: true }, input(null)], rt);
    expect(r.ok && r.entries.map((x) => x.held)).toEqual([true, false, true, false]);
    // 206 AC-9: sửa dòng không làm mất dấu chưa rõ; client không tự đặt được lên dòng đã có, chỉ mang theo khi Hoàn tác xoá.
    const u = replaceDraftDay(TODAY, [e(1, { uncertain: true }), e(2)], [input(1, { durationMinutes: 30 }), { ...input(2), uncertain: true }, { ...input(null), uncertain: true }, input(null)], rt);
    expect(u.ok && u.entries.map((x) => x.uncertain)).toEqual([true, false, true, false]);
  });

  it("đổi ticket sang ticket của bộ rule → rules", () => {
    const r = replaceDraftDay(TODAY, current, [input(1, { logTicket: "sm-2" })], rt);
    expect(r.ok && r.entries[0]).toMatchObject({ logTicket: "SM-2", ticketSource: "rules", aiOrigin: ORIGIN });
  });

  it("id lạ / của ngày khác → unknown_entry; lặp → duplicate_entry; dòng sai → mã theo đường dẫn; > 30 dòng → too_many_entries", () => {
    expect(replaceDraftDay(TODAY, current, [input(99)], rt)).toEqual({ ok: false, issues: [{ path: "entries.0.id", code: "unknown_entry" }] });
    expect(replaceDraftDay(TODAY, [e(5, { date: D("2026-12-10") })], [input(5)], rt)).toEqual({ ok: false, issues: [{ path: "entries.0.id", code: "unknown_entry" }] });
    expect(replaceDraftDay(TODAY, current, [input(1), input(1)], rt)).toEqual({ ok: false, issues: [{ path: "entries.1.id", code: "duplicate_entry" }] });
    expect(replaceDraftDay(TODAY, current, [input(1, { logTicket: "SM 2" })], rt)).toEqual({ ok: false, issues: [{ path: "entries.0.logTicket", code: "invalid_ticket" }] });
    const many = Array.from({ length: 31 }, () => input(null));
    expect(replaceDraftDay(TODAY, [], many, rt)).toEqual({ ok: false, issues: [{ path: "entries", code: "too_many_entries" }] });
    expect(replaceDraftDay(TODAY, [], many.slice(0, 30), rt)).toMatchObject({ ok: true });
  });
});
