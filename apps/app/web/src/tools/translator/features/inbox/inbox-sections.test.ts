import { afterEach, describe, expect, it } from "vitest";
import { dayGroupLabel, flattenSections, groupInboxRows, inboxRowTime, inboxSectionHeadingIds, inboxSectionLabel, localDayKey, type InboxSection } from "./inbox-sections.ts";

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});
const VN = "Asia/Ho_Chi_Minh";
const NOW = new Date("2026-12-01T03:00:00Z"); // 10:00 01/12 giờ VN

interface Row {
  readonly id: string;
  readonly ghUpdatedAt: string;
  readonly matchedByNumber: boolean;
}
const r = (id: string, ghUpdatedAt: string, matchedByNumber = false): Row => ({ id, ghUpdatedAt, matchedByNumber });
const ids = (s: InboxSection<Row>) => s.rows.map((x) => x.id);
/** Tóm tắt mục để so: kind, ngày, nhãn, id dòng, partial. */
const view = (sections: readonly InboxSection<Row>[]) =>
  sections.map((s) => (s.kind === "day" ? { kind: s.kind, day: s.dayKey, label: s.label, rows: ids(s), partial: s.partial } : { kind: s.kind, rows: ids(s) }));

// Dữ liệu AC-1 (giờ VN trong ngoặc).
const ac1 = [
  r("A", "2026-12-01T02:00:00Z"), // 09:00 01/12
  r("B", "2026-11-30T17:30:00Z"), // 00:30 01/12 (UTC: 30/11)
  r("C", "2026-11-30T05:00:00Z"), // 12:00 30/11
  r("D", "2026-11-29T05:00:00Z"), // 12:00 29/11
  r("E", "2026-11-29T01:00:00Z"), // 08:00 29/11
];

describe("108 localDayKey (D-2): ngày lịch theo múi giờ của máy", () => {
  it("theo múi giờ tiến trình (trình duyệt)", () => {
    process.env.TZ = VN;
    expect(localDayKey("2026-11-30T17:30:00Z")).toBe("2026-12-01");
    process.env.TZ = "UTC";
    expect(localDayKey("2026-11-30T17:30:00Z")).toBe("2026-11-30");
  });
  it("AC-4 ranh giới ngày giờ VN", () => {
    process.env.TZ = VN;
    expect(localDayKey("2026-11-30T16:59:59.999Z")).toBe("2026-11-30");
    expect(localDayKey("2026-11-30T17:00:00Z")).toBe("2026-12-01");
  });
  it("AC-4 ISO không hợp lệ → invalid", () => {
    expect(localDayKey("???")).toBe("invalid");
    expect(localDayKey("")).toBe("invalid");
  });
});

describe("108 AC-3 dayGroupLabel: Hôm nay / Hôm qua / dd/mm / dd/mm/yyyy", () => {
  it("now = 2026-01-02T03:00Z ở Asia/Ho_Chi_Minh", () => {
    process.env.TZ = VN;
    const now = new Date("2026-01-02T03:00:00Z");
    expect(dayGroupLabel("2026-01-02", now)).toBe("Hôm nay");
    expect(dayGroupLabel("2026-01-01", now)).toBe("Hôm qua");
    expect(dayGroupLabel("2025-12-31", now)).toBe("31/12/2025");
    expect(dayGroupLabel("2025-12-20", now)).toBe("20/12/2025");
  });
  it("cùng năm: dd/mm hai chữ số", () => {
    process.env.TZ = VN;
    expect(dayGroupLabel("2026-01-01", new Date("2026-03-01T03:00:00Z"))).toBe("01/01");
    expect(dayGroupLabel("2026-11-29", NOW)).toBe("29/11");
    expect(dayGroupLabel("2026-01-05", NOW)).toBe("05/01");
  });
  it("lùi một ngày lịch: 01/03 → 28/02 (năm thường), 01/03/2028 → 29/02 (nhuận), 01/01 → 31/12 năm trước", () => {
    process.env.TZ = VN;
    expect(dayGroupLabel("2026-02-28", new Date("2026-03-01T03:00:00Z"))).toBe("Hôm qua");
    expect(dayGroupLabel("2026-02-27", new Date("2026-03-01T03:00:00Z"))).toBe("27/02");
    expect(dayGroupLabel("2028-02-29", new Date("2028-03-01T03:00:00Z"))).toBe("Hôm qua");
    expect(dayGroupLabel("2025-12-31", new Date("2026-01-01T03:00:00Z"))).toBe("Hôm qua");
    expect(dayGroupLabel("2025-12-30", new Date("2026-01-01T03:00:00Z"))).toBe("30/12/2025");
  });
});

describe("108 AC-4 ranh ngày, ngày tương lai, không rõ ngày, giờ mùa hè", () => {
  it("ranh 17:00Z giờ VN", () => {
    process.env.TZ = VN;
    expect(dayGroupLabel(localDayKey("2026-11-30T16:59:59.999Z"), NOW)).toBe("Hôm qua");
    expect(dayGroupLabel(localDayKey("2026-11-30T17:00:00Z"), NOW)).toBe("Hôm nay");
  });
  it("ngày sau hôm nay (đồng hồ máy chậm hơn GitHub) → dd/mm, không phải Hôm nay", () => {
    process.env.TZ = VN;
    expect(dayGroupLabel(localDayKey("2026-12-02T01:00:00Z"), NOW)).toBe("02/12");
  });
  it("ISO không hợp lệ → Không rõ ngày", () => {
    expect(dayGroupLabel(localDayKey("???"), NOW)).toBe("Không rõ ngày");
  });
  it("America/New_York: Hôm qua là ngày lịch trước đó cả ngày đổi giờ (01/11/2026, 08/03/2026)", () => {
    process.env.TZ = "America/New_York";
    // 23:30 ngày 01/11 (EST, sau khi lùi giờ): 24 giờ trước vẫn là 01/11 nhưng "Hôm qua" phải là 31/10.
    const endOfFallBack = new Date("2026-11-02T04:30:00Z");
    expect(localDayKey(endOfFallBack.toISOString())).toBe("2026-11-01");
    expect(dayGroupLabel("2026-11-01", endOfFallBack)).toBe("Hôm nay");
    expect(dayGroupLabel("2026-10-31", endOfFallBack)).toBe("Hôm qua");
    // 00:30 ngày 09/03 (EDT, sau khi tiến giờ): 24 giờ trước là 07/03 nhưng "Hôm qua" phải là 08/03.
    const afterSpringForward = new Date("2026-03-09T04:30:00Z");
    expect(localDayKey(afterSpringForward.toISOString())).toBe("2026-03-09");
    expect(dayGroupLabel("2026-03-08", afterSpringForward)).toBe("Hôm qua");
    expect(dayGroupLabel("2026-03-07", afterSpringForward)).toBe("07/03");
  });
});

describe("108 groupInboxRows (D-1)", () => {
  it("AC-1 các đoạn liền nhau theo ngày VN, giữ thứ tự, không nhóm rỗng", () => {
    process.env.TZ = VN;
    const sections = groupInboxRows(ac1, NOW, { nextOmittedUpdatedAt: null });
    expect(view(sections)).toEqual([
      { kind: "day", day: "2026-12-01", label: "Hôm nay", rows: ["A", "B"], partial: false },
      { kind: "day", day: "2026-11-30", label: "Hôm qua", rows: ["C"], partial: false },
      { kind: "day", day: "2026-11-29", label: "29/11", rows: ["D", "E"], partial: false },
    ]);
    expect(flattenSections(sections).map((x) => x.id)).toEqual(["A", "B", "C", "D", "E"]);
  });
  it("AC-2 cùng dữ liệu ở UTC: B sang Hôm qua", () => {
    process.env.TZ = "UTC";
    expect(view(groupInboxRows(ac1, NOW, { nextOmittedUpdatedAt: null }))).toEqual([
      { kind: "day", day: "2026-12-01", label: "Hôm nay", rows: ["A"], partial: false },
      { kind: "day", day: "2026-11-30", label: "Hôm qua", rows: ["B", "C"], partial: false },
      { kind: "day", day: "2026-11-29", label: "29/11", rows: ["D", "E"], partial: false },
    ]);
  });
  it("AC-8 không có dòng → không có mục", () => {
    expect(groupInboxRows([], NOW, { nextOmittedUpdatedAt: null })).toEqual([]);
    expect(groupInboxRows([], NOW, { nextOmittedUpdatedAt: "2026-11-29T05:00:00Z" })).toEqual([]);
  });
  it("AC-6 nhóm ngày cuối thiếu khi dòng bị cắt đầu tiên cùng ngày; cắt đúng ranh ngày thì không", () => {
    process.env.TZ = VN;
    const rows = [r("X1", "2026-11-30T05:00:00Z"), r("X2", "2026-11-29T05:00:00Z"), r("X3", "2026-11-29T04:00:00Z")];
    expect(view(groupInboxRows(rows, NOW, { nextOmittedUpdatedAt: "2026-11-29T03:00:00Z" }))).toEqual([
      { kind: "day", day: "2026-11-30", label: "Hôm qua", rows: ["X1"], partial: false },
      { kind: "day", day: "2026-11-29", label: "29/11", rows: ["X2", "X3"], partial: true },
    ]);
    // Dòng bị cắt ở 28/11 (giờ VN) → nhóm 29/11 đủ.
    expect(view(groupInboxRows(rows, NOW, { nextOmittedUpdatedAt: "2026-11-28T16:59:00Z" })).map((s) => s.kind === "day" && s.partial)).toEqual([false, false]);
    // Cắt đúng ranh: 100 dòng 30/11, dòng 101 ở 29/11.
    expect(view(groupInboxRows([r("Y1", "2026-11-30T05:00:00Z")], NOW, { nextOmittedUpdatedAt: "2026-11-29T05:00:00Z" }))).toEqual([
      { kind: "day", day: "2026-11-30", label: "Hôm qua", rows: ["Y1"], partial: false },
    ]);
  });
  it("AC-6 ranh ngày theo giờ máy: cùng mốc cắt, ở UTC thì khác ngày", () => {
    const rows = [r("X1", "2026-11-30T18:00:00Z")]; // VN 01/12, UTC 30/11
    const omitted = "2026-11-30T16:00:00Z"; // VN 30/11, UTC 30/11
    process.env.TZ = VN;
    expect(view(groupInboxRows(rows, NOW, { nextOmittedUpdatedAt: omitted }))[0]).toMatchObject({ day: "2026-12-01", partial: false });
    process.env.TZ = "UTC";
    expect(view(groupInboxRows(rows, NOW, { nextOmittedUpdatedAt: omitted }))[0]).toMatchObject({ day: "2026-11-30", partial: true });
  });
  it("AC-7 dòng khớp số thành mục number_match đứng đầu, phần còn lại nhóm theo ngày", () => {
    process.env.TZ = VN;
    const rows = [r("A", "2026-11-30T05:00:00Z", true), r("K", "2026-11-30T04:00:00Z", true), r("M", "2026-12-01T02:00:00Z")];
    const sections = groupInboxRows(rows, NOW, { nextOmittedUpdatedAt: null });
    expect(view(sections)).toEqual([
      { kind: "number_match", rows: ["A", "K"] },
      { kind: "day", day: "2026-12-01", label: "Hôm nay", rows: ["M"], partial: false },
    ]);
    expect(flattenSections(sections).map((x) => x.id)).toEqual(["A", "K", "M"]);
    // "#12": không cờ → không có mục number_match.
    expect(view(groupInboxRows(rows.slice(0, 2).map((x) => ({ ...x, matchedByNumber: false })), NOW, { nextOmittedUpdatedAt: null }))).toEqual([
      { kind: "day", day: "2026-11-30", label: "Hôm qua", rows: ["A", "K"], partial: false },
    ]);
  });
  it("chỉ có dòng khớp số: một mục number_match, partial không gắn vào đâu", () => {
    process.env.TZ = VN;
    expect(view(groupInboxRows([r("A", "2026-11-30T05:00:00Z", true)], NOW, { nextOmittedUpdatedAt: "2026-11-30T04:00:00Z" }))).toEqual([
      { kind: "number_match", rows: ["A"] },
    ]);
  });
  it("partial gắn vào nhóm ngày cuối, không phải mục number_match", () => {
    process.env.TZ = VN;
    const rows = [r("A", "2026-11-29T05:00:00Z", true), r("M", "2026-11-29T04:00:00Z")];
    expect(view(groupInboxRows(rows, NOW, { nextOmittedUpdatedAt: "2026-11-29T03:00:00Z" }))).toEqual([
      { kind: "number_match", rows: ["A"] },
      { kind: "day", day: "2026-11-29", label: "29/11", rows: ["M"], partial: true },
    ]);
  });
  it("không sắp lại: hai đoạn cùng ngày không liền nhau thành hai nhóm, giữ thứ tự server", () => {
    process.env.TZ = VN;
    const rows = [r("P", "2026-11-29T05:00:00Z"), r("Q", "2026-11-30T05:00:00Z"), r("S", "2026-11-29T04:00:00Z")];
    const sections = groupInboxRows(rows, NOW, { nextOmittedUpdatedAt: null });
    expect(view(sections).map((s) => s.rows)).toEqual([["P"], ["Q"], ["S"]]);
    expect(inboxSectionHeadingIds(sections)).toEqual(["inbox-group-2026-11-29", "inbox-group-2026-11-30", "inbox-group-2026-11-29-2"]);
  });
  it("ISO không hợp lệ: nhóm Không rõ ngày", () => {
    process.env.TZ = VN;
    expect(view(groupInboxRows([r("A", "2026-12-01T02:00:00Z"), r("Z", "???")], NOW, { nextOmittedUpdatedAt: null }))).toEqual([
      { kind: "day", day: "2026-12-01", label: "Hôm nay", rows: ["A"], partial: false },
      { kind: "day", day: "invalid", label: "Không rõ ngày", rows: ["Z"], partial: false },
    ]);
  });
});

describe("108 inboxSectionHeadingIds", () => {
  it("id h2: inbox-group-<dayKey> / inbox-group-number-match", () => {
    process.env.TZ = VN;
    const sections = groupInboxRows([r("A", "2026-11-30T05:00:00Z", true), ...ac1], NOW, { nextOmittedUpdatedAt: null });
    expect(inboxSectionHeadingIds(sections)).toEqual(["inbox-group-number-match", "inbox-group-2026-12-01", "inbox-group-2026-11-30", "inbox-group-2026-11-29"]);
  });
});

describe("108 inboxRowTime (D-6)", () => {
  it("AC-11 nhóm ngày: HH:mm, title dd/mm/yyyy HH:mm", () => {
    process.env.TZ = VN;
    expect(inboxRowTime("day", "2026-11-29T05:00:00Z", NOW)).toEqual({ text: "12:00", title: "29/11/2026 12:00" });
    expect(inboxRowTime("day", "2026-12-01T02:05:00Z", NOW)).toEqual({ text: "09:05", title: "01/12/2026 09:05" });
  });
  it("AC-7 nhóm khớp số: formatTime đầy đủ, không title", () => {
    process.env.TZ = VN;
    expect(inboxRowTime("number_match", "2026-11-30T05:00:00Z", NOW)).toEqual({ text: "30/11 12:00", title: null });
    expect(inboxRowTime("number_match", "2026-12-01T02:00:00Z", NOW)).toEqual({ text: "09:00", title: null });
  });
  it("ISO không hợp lệ: trả nguyên, không title", () => {
    expect(inboxRowTime("day", "???", NOW)).toEqual({ text: "???", title: null });
  });
});

describe("111 AC-6 khối Đã ghim", () => {
  it("pinned không rỗng → mục đầu kind pinned (nhãn Đã ghim, giữ thứ tự), rồi các mục day; pinned rỗng/vắng → như 108", () => {
    process.env.TZ = VN;
    const pinned = [r("P1", "2026-11-20T05:00:00Z"), r("P2", "2026-11-19T05:00:00Z")];
    const sections = groupInboxRows(ac1, NOW, { nextOmittedUpdatedAt: null, pinned });
    expect(view(sections)[0]).toEqual({ kind: "pinned", rows: ["P1", "P2"] });
    expect(sections.slice(1).every((s) => s.kind === "day")).toBe(true);
    expect(inboxSectionLabel(sections[0]!)).toBe("Đã ghim");
    expect(inboxSectionLabel(sections[0]!)).not.toContain("Inbox");
    expect(view(groupInboxRows(ac1, NOW, { nextOmittedUpdatedAt: null, pinned: [] }))).toEqual(view(groupInboxRows(ac1, NOW, { nextOmittedUpdatedAt: null })));
  });

  it("id tiêu đề inbox-group-pinned; flattenSections bắt đầu bằng dòng ghim; giờ trong khối như nhóm khớp số", () => {
    process.env.TZ = VN;
    const sections = groupInboxRows([r("A", "2026-12-01T02:00:00Z")], NOW, { nextOmittedUpdatedAt: null, pinned: [r("P1", "2026-11-20T05:00:00Z")] });
    expect(inboxSectionHeadingIds(sections)).toEqual(["inbox-group-pinned", "inbox-group-2026-12-01"]);
    expect(flattenSections(sections).map((x) => x.id)).toEqual(["P1", "A"]);
    for (const iso of ["2026-12-01T02:00:00Z", "2026-11-20T05:00:00Z", "2025-11-20T05:00:00Z"]) {
      expect(inboxRowTime("pinned", iso, NOW)).toEqual(inboxRowTime("number_match", iso, NOW));
    }
  });
});
