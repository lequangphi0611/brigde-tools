import { describe, expect, it } from "vitest";
import type { PersonDto, ToolUseDto, UsageOverviewDto } from "./api.ts";
import {
  addDays,
  askRecipients,
  barsOf,
  cellView,
  daysBetween,
  emptyText,
  hasAdmin,
  isNotEnough,
  notEnoughText,
  parseThreshold,
  personNote,
  summaryText,
  undecidedRows,
} from "./usage-logic.ts";

const uses = (...at: ReadonlyArray<readonly [index: number, n: number]>): number[] => {
  const row = new Array<number>(30).fill(0);
  for (const [i, n] of at) row[i] = n;
  return row;
};
const use = (over: Partial<ToolUseDto>): ToolUseDto => ({ tool: "todo", state: "active", lastUsedDaysAgo: null, grantedDaysAgo: null, uses: uses(), ...over });
const person = (over: Partial<PersonDto>): PersonDto => ({ userId: 1, username: "an", isAdmin: false, group: "undecided", lastUsedDaysAgo: null, tools: [], ...over });
const overview = (over: Partial<UsageOverviewDto>): UsageOverviewDto => ({
  today: "2026-12-01",
  countedSince: "2026-10-02",
  thresholds: { startDays: 7, idleDays: 30 },
  regularDays: 10,
  tools: [],
  people: [],
  ...over,
});

describe("ngày theo chuỗi của server", () => {
  it("cộng và đếm ngày qua tháng, năm", () => {
    expect(addDays("2026-12-20", 30)).toBe("2027-01-19");
    expect(daysBetween("2026-12-20", "2026-12-30")).toBe(10);
  });
});

describe("câu đầu trang và khối Chưa đủ số liệu", () => {
  const people = [person({ group: "active" }), person({ group: "idle" })];

  it("đủ số liệu thì nói theo mốc lâu không dùng", () => {
    const o = overview({ people, thresholds: { startDays: 7, idleDays: 60 } });
    expect(isNotEnough(o)).toBe(false);
    expect(summaryText(o)).toBe("1 trong 2 người có dùng trong 60 ngày qua");
    expect(notEnoughText(o)).toBeNull();
  });

  it("đếm ít ngày hơn mốc thì nói từ ngày bắt đầu đếm và ngày xem lại được", () => {
    const o = overview({ people, countedSince: "2026-11-21" });
    expect(summaryText(o)).toBe("1 trong 2 người có dùng từ 21/11 tới nay");
    expect(notEnoughText(o)).toBe(
      "App đếm lượt dùng từ 21/11/2026, tới nay được 10 ngày. Từ 21/12/2026 mới biết được ai lâu không dùng. Trong lúc chờ, người chưa có lượt dùng nào nằm ở mục Chưa xếp.",
    );
    expect(emptyText("idle", o)).toBe("Chưa biết được. Xem lại từ 21/12/2026.");
    expect(emptyText("not_started", o)).toBe("Không có ai được cấp tool quá 7 ngày mà chưa dùng.");
  });

  it("đúng bằng mốc là đủ", () => {
    expect(isNotEnough(overview({ countedSince: "2026-11-01" }))).toBe(false);
    expect(isNotEnough(overview({ countedSince: "2026-11-02" }))).toBe(true);
  });

  it("ngày bắt đầu đếm ở tương lai thì coi như đếm được 0 ngày", () => {
    expect(notEnoughText(overview({ countedSince: "2026-12-03" }))).toContain("tới nay được 0 ngày.");
  });

  it("chưa có số nào", () => {
    const o = overview({ people, countedSince: null });
    expect(summaryText(o)).toBe("Chưa ai trong 2 người có lượt dùng");
    expect(notEnoughText(o)).toContain("App chưa đếm được lượt dùng nào.");
    expect(notEnoughText(o)).toContain("Sau đó 30 ngày");
    expect(emptyText("idle", o)).toBe("Chưa biết được, vì app chưa đếm được lượt dùng nào.");
    expect(emptyText("not_started", o)).toBe("Chưa biết được, vì app chưa đếm được lượt dùng nào.");
    expect(emptyText("active", o)).toBe("Chưa ai có lượt dùng.");
  });
});

describe("cellView", () => {
  const since = "2026-10-02";

  it("đang dùng, lâu không dùng có số: lần cuối kèm số ngày có dùng; 0 ngày thì bỏ", () => {
    expect(cellView(use({ lastUsedDaysAgo: 0, uses: uses([28, 2], [29, 1]) }), since)).toEqual({ state: "active", title: "Hôm nay, dùng 2 ngày", sub: null });
    expect(cellView(use({ state: "idle", lastUsedDaysAgo: 45 }), since)).toEqual({ state: "idle", title: "45 ngày trước", sub: null });
  });

  it("không có số nào thì nói từ ngày bắt đầu đếm", () => {
    expect(cellView(use({ state: "idle" }), since)).toEqual({ state: "idle", title: "Không dùng từ 02/10", sub: "Ngày app bắt đầu đếm" });
    expect(cellView(use({ state: "unknown" }), since)).toEqual({ state: "unknown", title: "Chưa đủ số liệu", sub: "Không dùng từ 02/10" });
    expect(cellView(use({ state: "unknown" }), null).sub).toBeNull();
  });

  it("chưa bắt đầu, mới được cấp, chưa dùng, chưa cấp", () => {
    expect(cellView(use({ state: "not_started", grantedDaysAgo: 20 }), since)).toEqual({ state: "not_started", title: "Chưa bắt đầu", sub: "Được cấp 20 ngày trước" });
    expect(cellView(use({ state: "new", grantedDaysAgo: 1 }), since)).toEqual({ state: "new", title: "Mới được cấp", sub: "Được cấp hôm qua" });
    expect(cellView(use({ state: "unused" }), since)).toEqual({ state: "unused", title: "Chưa dùng", sub: null });
    expect(cellView(undefined, since)).toEqual({ state: "none", title: "Chưa cấp", sub: null });
  });
});

describe("barsOf", () => {
  it("cả 30 ngày bằng 0 thì không vẽ", () => {
    expect(barsOf(uses())).toBeNull();
  });

  it("cao theo lượt cao nhất của ô đó, thấp nhất 3, cách nhau 5", () => {
    expect(barsOf(uses([0, 34], [10, 17], [29, 1]))).toEqual([
      { x: 0, height: 17 },
      { x: 50, height: 8.5 },
      { x: 145, height: 3 },
    ]);
  });
});

describe("personNote", () => {
  it("admin, và chính người đang xem", () => {
    expect(personNote(person({ isAdmin: true, username: "sep" }), "an")).toBe("Admin");
    expect(personNote(person({ isAdmin: true, username: "sep" }), "sep")).toBe("Admin, là bạn");
  });

  it("đang dùng hay lâu không dùng mà không ô nào giải thích được: tool đã thu hồi", () => {
    const tools = [use({ state: "not_started" })];
    expect(personNote(person({ group: "active", lastUsedDaysAgo: 1, tools }), "x")).toBe("Dùng tool đã thu hồi, hôm qua");
    expect(personNote(person({ group: "idle", lastUsedDaysAgo: 40, tools }), "x")).toBe("Dùng tool đã thu hồi, 40 ngày trước");
    expect(personNote(person({ group: "idle", lastUsedDaysAgo: 40, tools: [use({ state: "idle" })] }), "x")).toBeNull();
    expect(personNote(person({ group: "active", lastUsedDaysAgo: 0, tools: [use({ state: "active" })] }), "x")).toBeNull();
    expect(personNote(person({ group: "not_started", tools }), "x")).toBeNull();
  });
});

describe("personNote, tool cấp lại", () => {
  it("lần dùng cuối nằm ở một ô đang cấp thì không phải tool đã thu hồi", () => {
    // Todo dùng 100 ngày trước, cấp lại 3 ngày trước; Worklog chưa dùng.
    const tools = [use({ state: "new", lastUsedDaysAgo: 100, grantedDaysAgo: 3 }), use({ tool: "worklog-assistant", state: "not_started" })];
    expect(personNote(person({ group: "idle", lastUsedDaysAgo: 100, tools }), "x")).toBeNull();
  });
});

describe("undecidedRows", () => {
  it("mỗi người một lý do, xét: không có tool, có unknown, mọi tool mới, còn lại là admin", () => {
    const rows = undecidedRows(
      [
        person({ username: "moi", tools: [use({ state: "new", grantedDaysAgo: 2 }), use({ state: "new", grantedDaysAgo: 5 })] }),
        person({ username: "trong" }),
        person({ username: "mo", tools: [use({ state: "new" }), use({ state: "unknown" })] }),
        person({ username: "sep", isAdmin: true, tools: [use({ state: "unused" })] }),
        person({ username: "khac", group: "active" }),
      ],
      overview({}),
    );
    expect(rows.map((r) => [r.reason, r.title, r.names])).toEqual([
      ["unknown", "Chưa đủ số liệu", ["mo"]],
      ["new", "Mới được cấp", ["moi (5 ngày trước)"]],
      ["no_tool", "Chưa được cấp tool", ["trong"]],
      ["admin", "Admin chưa dùng", ["sep"]],
    ]);
  });

  it("lý do chưa đủ số liệu khi chưa đếm được gì", () => {
    const [row] = undecidedRows([person({ tools: [use({ state: "unknown" })] })], overview({ countedSince: null }));
    expect(row?.explain).toBe("App chưa đếm được lượt dùng nào.");
  });
});

describe("danh sách", () => {
  const list = [person({ userId: 2, username: "binh" }), person({ userId: 1, username: "sep", isAdmin: true })];

  it("người nhận tin hỏi thăm loại chính người đang xem", () => {
    expect(askRecipients(list, "sep")).toEqual([{ userId: 2, username: "binh" }]);
  });

  it("cột tool chỉ admin chỉ cần khi danh sách có admin", () => {
    expect(hasAdmin(list)).toBe(true);
    expect(hasAdmin([list[0]!])).toBe(false);
  });
});

describe("parseThreshold", () => {
  const range = { min: 7, max: 180 };
  it("chỉ nhận số nguyên trong khoảng", () => {
    expect(parseThreshold(" 30 ", range)).toBe(30);
    expect(parseThreshold("7", range)).toBe(7);
    expect(parseThreshold("180", range)).toBe(180);
    for (const bad of ["6", "181", "", "1,5", "30.0", "abc", "-7", "1e2"]) expect(parseThreshold(bad, range)).toBeNull();
  });
});
