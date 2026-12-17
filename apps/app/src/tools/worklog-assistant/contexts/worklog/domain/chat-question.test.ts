import { describe, expect, it } from "vitest";
import {
  ANSWER_COPY,
  belongsToProject,
  filterTextOf,
  fixedReplyOf,
  formatDuration,
  jiraUnavailableReplyOf,
  matchProject,
  MAX_ANSWER_TEXT_LENGTH,
  paramErrorReplyOf,
  parseQuestionRequest,
  projectErrorReplyOf,
  questionRangeOf,
  questionTicketOf,
  rangeLabelOf,
  ruleReplyOf,
  shortDaysReplyOf,
  UNSUPPORTED_QUESTION,
  vnWeekdayLabelOf,
  worklogsReplyOf,
  type AnswerWorklog,
} from "./chat-question.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftRuleRow, DraftRuleSet } from "./worklog-draft.ts";

const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11"); // thứ Sáu
const SAO_MAI: DraftRuleRow = {
  project: "Sao Mai",
  kind: "B",
  defaultLogTicket: "SM-1",
  workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
  signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] },
  referencePatterns: ["sao-mai/web#{số}"],
};
const HAI_AU: DraftRuleRow = { project: "Hải Âu", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["HA"], repos: [], keywords: [] }, referencePatterns: ["HA-{số}"] };
const RULES: DraftRuleSet = { ruleSetId: 1, version: 1, rows: [SAO_MAI, HAI_AU], instruction: "Description bắt đầu bằng động từ." };

const wl = (date: string, hm: string, key: string, seconds: number, summary: string | null = `tiêu đề ${key}`, description: string | null = null): AnswerWorklog => ({
  date: D(date),
  startedAt: new Date(`${date}T${hm}:00+07:00`).toISOString(),
  startTime: hm,
  issueKey: key,
  issueSummary: summary,
  seconds,
  issueUrl: `https://jira.test/browse/${key}`,
  description,
});
const W = [wl("2026-12-11", "09:00", "SM-7", 7_200), wl("2026-12-08", "13:30", "XY-9", 10_800), wl("2026-12-07", "09:00", "SM-1", 25_200), wl("2026-12-09", "08:15", "HA-3", 5_400)];
const SNAP = "2026-12-11T03:00:00.000Z";

describe("101 parseQuestionRequest (AC-8)", () => {
  it("hợp lệ: trim; rỗng hoặc quá 100 ký tự → null; khoá thừa bỏ qua", () => {
    expect(parseQuestionRequest({ type: "worklogs", from: " 2026-12-07 ", to: "2026-12-13", ticket: "  ", project: "x".repeat(101), extra: 1 })).toEqual({
      type: "worklogs",
      from: "2026-12-07",
      to: "2026-12-13",
      ticket: null,
      project: null,
    });
    expect(parseQuestionRequest({ type: "rule", from: null, to: null, ticket: null, project: "x".repeat(100) }).project).toBe("x".repeat(100));
  });

  it("vắng, null, sai hình dạng, type lạ → unsupported", () => {
    for (const bad of [undefined, null, "x", [], { type: "nope", from: null, to: null, ticket: null, project: null }, { type: "worklogs" }, { type: "worklogs", from: 1, to: null, ticket: null, project: null }]) {
      expect(parseQuestionRequest(bad), JSON.stringify(bad)).toEqual(UNSUPPORTED_QUESTION);
    }
  });
});

describe("101 questionRangeOf (AC-9)", () => {
  it("cả hai null: worklogs → hôm nay; short_days → T2 tuần này tới hôm nay", () => {
    expect(questionRangeOf("worklogs", null, null, TODAY)).toEqual({ ok: true, range: { from: TODAY, to: TODAY } });
    expect(questionRangeOf("short_days", null, null, TODAY)).toEqual({ ok: true, range: { from: "2026-12-07", to: TODAY } });
    expect(questionRangeOf("short_days", null, null, D("2026-12-07"))).toEqual({ ok: true, range: { from: "2026-12-07", to: "2026-12-07" } });
  });

  it("một bên null → một ngày", () => {
    expect(questionRangeOf("worklogs", "2026-12-08", null, TODAY)).toEqual({ ok: true, range: { from: "2026-12-08", to: "2026-12-08" } });
    expect(questionRangeOf("worklogs", null, "2026-12-09", TODAY)).toEqual({ ok: true, range: { from: "2026-12-09", to: "2026-12-09" } });
  });

  it("sai dạng, trước 2000-01-01, from > to → range_invalid; from > hôm nay → range_future", () => {
    for (const [f, t] of [["12/07", "2026-12-10"], ["2026-02-30", null], ["1999-12-31", "2000-01-02"], ["2026-12-10", "2026-12-09"]] as const) {
      expect(questionRangeOf("worklogs", f, t, TODAY), `${f} ${t}`).toEqual({ ok: false, status: "range_invalid" });
    }
    expect(questionRangeOf("worklogs", "2026-12-14", "2026-12-18", TODAY)).toEqual({ ok: false, status: "range_future" });
  });

  it("to > hôm nay bị cắt; > 31 ngày sau khi cắt → range_too_long; đúng 31 ngày hợp lệ", () => {
    expect(questionRangeOf("worklogs", "2026-12-07", "2026-12-13", TODAY)).toEqual({ ok: true, range: { from: "2026-12-07", to: TODAY } });
    expect(questionRangeOf("worklogs", "2026-11-11", "2026-12-11", TODAY)).toEqual({ ok: true, range: { from: "2026-11-11", to: TODAY } });
    expect(questionRangeOf("worklogs", "2026-11-10", "2026-12-11", TODAY)).toEqual({ ok: false, status: "range_too_long" });
    expect(questionRangeOf("worklogs", "2026-11-11", "2027-01-31", TODAY)).toEqual({ ok: true, range: { from: "2026-11-11", to: TODAY } });
    expect(questionRangeOf("worklogs", "2026-10-01", "2026-12-11", TODAY)).toEqual({ ok: false, status: "range_too_long" });
  });
});

describe("101 ticket, dự án (AC-9)", () => {
  it("ticket chuẩn hoá chữ hoa; sai dạng → invalid", () => {
    expect(questionTicketOf(" sm-7 ")).toEqual({ ok: true, ticket: "SM-7" });
    expect(questionTicketOf(null)).toEqual({ ok: true, ticket: null });
    expect(questionTicketOf("SM 7")).toEqual({ ok: false });
  });

  it("matchProject: nguyên tên trước (hoa thường, NFC), chứa khi đúng một dòng, hai dòng chứa → không khớp", () => {
    expect(matchProject(RULES.rows, "sao mai")).toBe(SAO_MAI);
    expect(matchProject(RULES.rows, "Hải Âu".normalize("NFD"))).toBe(HAI_AU);
    expect(matchProject(RULES.rows, "  mai ")).toBe(SAO_MAI);
    const rows = [SAO_MAI, { ...HAI_AU, project: "Sao Mai Mobile" }];
    expect(matchProject(rows, "Sao Mai")).toBe(SAO_MAI);
    expect(matchProject(rows, "mai")).toBeNull();
    expect(matchProject(RULES.rows, "Biển Xanh")).toBeNull();
  });

  it("belongsToProject: theo ticket của dòng hoặc tiền tố, không phân biệt hoa thường", () => {
    expect(belongsToProject("SM-7", SAO_MAI)).toBe(true);
    expect(belongsToProject("sm-2", SAO_MAI)).toBe(true);
    expect(belongsToProject("SMX-1", SAO_MAI)).toBe(false);
    expect(belongsToProject("XY-9", SAO_MAI)).toBe(false);
    expect(belongsToProject("AB-1", { ...SAO_MAI, defaultLogTicket: "ab-1", signals: { ...SAO_MAI.signals, jiraPrefixes: [] } })).toBe(true);
    expect(belongsToProject("HA-3", { ...HAI_AU, signals: { ...HAI_AU.signals, jiraPrefixes: ["ha"] } })).toBe(true);
  });
});

describe("101 định dạng (AC-9)", () => {
  it("formatDuration cùng luật formatWorklogDuration của web", () => {
    expect([0, 59, 2_700, 7_200, 5_400, 48_600, -5, Number.NaN].map(formatDuration)).toEqual(["0h", "0h", "45m", "2h", "1h 30m", "13h 30m", "0h", "0h"]);
  });

  it("nhãn khoảng: một ngày, khoảng, hôm nay, T2…CN", () => {
    expect(rangeLabelOf({ from: D("2026-12-10"), to: D("2026-12-10") }, TODAY)).toBe("Ngày 10/12 (T5)");
    expect(rangeLabelOf({ from: TODAY, to: TODAY }, TODAY)).toBe("Ngày 11/12 (T6, hôm nay)");
    expect(rangeLabelOf({ from: D("2026-12-07"), to: TODAY }, TODAY)).toBe("Từ 07/12 (T2) tới 11/12 (T6, hôm nay)");
    expect(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"].map((d) => vnWeekdayLabelOf(D(d)))).toEqual(["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
  });

  it("bộ lọc: rỗng, ticket, dự án (bỏ nhóm rỗng, cả hai rỗng bỏ ngoặc)", () => {
    expect(filterTextOf({ kind: "none" })).toBe("");
    expect(filterTextOf({ kind: "ticket", ticket: "SM-7" })).toBe(" trên ticket SM-7");
    expect(filterTextOf({ kind: "project", row: SAO_MAI })).toBe(" thuộc dự án Sao Mai (theo bộ rule: ticket SM-1, SM-2; tiền tố SM)");
    expect(filterTextOf({ kind: "project", row: HAI_AU })).toBe(" thuộc dự án Hải Âu (theo bộ rule: tiền tố HA)");
    expect(filterTextOf({ kind: "project", row: { ...HAI_AU, signals: { ...HAI_AU.signals, jiraPrefixes: [] } } })).toBe(" thuộc dự án Hải Âu");
  });
});

describe("101 worklogs (AC-9)", () => {
  const range = { from: D("2026-12-07"), to: TODAY };

  it("có worklog: sắp theo ngày rồi giờ bắt đầu, tổng, bảng; không chứa chữ AI", () => {
    const r = worklogsReplyOf({ range, worklogs: [...W, wl("2026-12-07", "08:00", "SM-2", 600)], filter: { kind: "none" }, snapshotAt: SNAP, today: TODAY });
    expect(r.text).toBe("Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 13h 40m trên Jira, 5 worklog.");
    expect(r.answer).toMatchObject({ type: "worklogs", status: "answered", link: null, range });
    expect(r.answer.logged?.rows.map((x) => x.issueKey)).toEqual(["SM-2", "SM-1", "XY-9", "HA-3", "SM-7"]);
    expect(r.answer.logged).toMatchObject({ snapshotAt: SNAP, totalSeconds: 49_200, count: 5, shown: 5 });
    expect(r.answer.logged?.rows[0]).toEqual({ date: "2026-12-07", startTime: "08:00", issueKey: "SM-2", issueSummary: "tiêu đề SM-2", seconds: 600, issueUrl: "https://jira.test/browse/SM-2", description: null });
  });

  it("(113 D-3, AC-10) dòng bảng mang description; chữ câu trả lời không chứa description", () => {
    const ws = [wl("2026-12-11", "09:00", "SM-1", 7_200, "Form đăng nhập", "Sửa form đăng nhập sao-mai/web#12"), wl("2026-12-11", "13:00", "SM-1", 5_400, "Form đăng nhập", "Review PR\nvà họp"), wl("2026-12-11", "15:00", "OPS-7", 3_600)];
    const r = worklogsReplyOf({ range: { from: TODAY, to: TODAY }, worklogs: ws, filter: { kind: "none" }, snapshotAt: SNAP, today: TODAY });
    expect(r.answer.logged?.rows.map((x) => x.description)).toEqual(["Sửa form đăng nhập sao-mai/web#12", "Review PR\nvà họp", null]);
    expect(r.text).not.toMatch(/Sửa form|Review PR|và họp/);
  });

  it("lọc ticket và dự án", () => {
    const t = worklogsReplyOf({ range: { from: D("2026-12-01"), to: TODAY }, worklogs: W, filter: { kind: "ticket", ticket: "SM-7" }, snapshotAt: SNAP, today: TODAY });
    expect(t.text).toBe("Từ 01/12 (T3) tới 11/12 (T6, hôm nay): bạn đã log 2h trên Jira, 1 worklog trên ticket SM-7.");
    const p = worklogsReplyOf({ range, worklogs: W, filter: { kind: "project", row: SAO_MAI }, snapshotAt: SNAP, today: TODAY });
    expect(p.text).toBe("Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 9h trên Jira, 2 worklog thuộc dự án Sao Mai (theo bộ rule: ticket SM-1, SM-2; tiền tố SM).");
    expect(p.answer.logged?.rows.map((x) => x.issueKey)).toEqual(["SM-1", "SM-7"]);
  });

  it("không có worklog → logged null, câu chưa log", () => {
    const r = worklogsReplyOf({ range: { from: D("2026-12-10"), to: D("2026-12-10") }, worklogs: [], filter: { kind: "none" }, snapshotAt: SNAP, today: TODAY });
    expect(r.text).toBe("Ngày 10/12 (T5): bạn chưa log worklog nào trên Jira.");
    expect(r.answer.logged).toBeNull();
    expect(worklogsReplyOf({ range, worklogs: W, filter: { kind: "ticket", ticket: "AB-1" }, snapshotAt: SNAP, today: TODAY }).text).toBe(
      "Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn chưa log worklog nào trên Jira trên ticket AB-1.",
    );
  });

  it("> 50 worklog: 50 dòng, tổng và số tính đủ, dòng ghi chú", () => {
    const many = Array.from({ length: 73 }, (_, i) => wl("2026-12-08", `${String(8 + Math.floor(i / 10)).padStart(2, "0")}:${String((i % 10) * 5).padStart(2, "0")}`, `AB-${i + 1}`, 60 * (i + 1)));
    const r = worklogsReplyOf({ range, worklogs: many, filter: { kind: "none" }, snapshotAt: SNAP, today: TODAY });
    expect(r.answer.logged).toMatchObject({ count: 73, shown: 50, totalSeconds: 60 * ((73 * 74) / 2) });
    expect(r.answer.logged?.rows).toHaveLength(50);
    expect(r.answer.logged?.rows[0]?.issueKey).toBe("AB-1");
    expect(r.text.split("\n")).toEqual(["Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 45h 1m trên Jira, 73 worklog.", "Bảng chỉ hiện 50 worklog đầu trên 73; tổng đã tính đủ."]);
  });
});

describe("101 short_days (AC-9)", () => {
  const totals = [
    { date: D("2026-12-07"), totalSeconds: 25_200 },
    { date: D("2026-12-08"), totalSeconds: 10_800 },
    { date: D("2026-12-09"), totalSeconds: 5_400 },
    { date: D("2026-12-11"), totalSeconds: 7_200 },
  ];

  it("ngưỡng 7h (đúng 7h không thiếu), ngày nghỉ, hôm nay, T7/CN không tính; ngày vắng = 0", () => {
    const r = shortDaysReplyOf({ range: { from: D("2026-12-05"), to: TODAY }, totals, daysOff: [D("2026-12-09")], today: TODAY });
    expect(r.text).toBe(
      ["Từ 05/12 (T7) tới 11/12 (T6, hôm nay): có 2 ngày thiếu giờ.", "- 08/12 (T3): đã log 3h, thiếu 4h", "- 10/12 (T5): đã log 0h, thiếu 7h", ANSWER_COPY.shortDaysNote].join("\n"),
    );
    expect(r.answer).toEqual({ type: "short_days", status: "answered", link: "calendar", range: { from: "2026-12-05", to: TODAY }, logged: null });
  });

  it("không ngày nào thiếu", () => {
    const r = shortDaysReplyOf({ range: { from: D("2026-12-07"), to: D("2026-12-07") }, totals, daysOff: [], today: TODAY });
    expect(r.text).toBe(["Ngày 07/12 (T2): không có ngày nào thiếu giờ.", ANSWER_COPY.shortDaysNote].join("\n"));
  });
});

describe("101 rule (AC-9)", () => {
  it("không bộ rule", () => {
    const r = ruleReplyOf(null, "Sao Mai", TODAY);
    expect(r).toEqual({ answer: { type: "rule", status: "no_rule_set", link: "rules", range: null, logged: null }, text: "Bạn chưa có bộ rule log work đang dùng." });
  });

  it("danh sách (k > 0 và k = 0)", () => {
    expect(ruleReplyOf(RULES, null, TODAY).text).toBe(
      ["Bộ rule đang dùng (phiên bản 1) có 2 dự án:", "- Sao Mai (kiểu B): log vào SM-1", "- Hải Âu (kiểu A): chưa đặt ticket mặc định", "Hỏi tên một dự án để xem chi tiết."].join("\n"),
    );
    expect(ruleReplyOf({ ...RULES, version: 3, rows: [] }, null, TODAY).text).toBe("Bộ rule đang dùng (phiên bản 3) chưa có dự án nào.");
  });

  it("chi tiết: đủ bốn dòng, nhóm rỗng bỏ, instruction cắt 1000 + '…'", () => {
    const r = ruleReplyOf(RULES, "sao mai", TODAY);
    expect(r.answer).toEqual({ type: "rule", status: "answered", link: "rules", range: null, logged: null });
    expect(r.text).toBe(
      [
        "Dự án Sao Mai (kiểu B), bộ rule phiên bản 1:",
        "- Ticket log mặc định: SM-1",
        "- Ticket theo loại việc: họp → SM-2",
        "- Mẫu tham chiếu: sao-mai/web#{số}",
        "- Nhận diện: tiền tố SM",
        "Instruction của bộ rule (áp cho mọi dự án):",
        "Description bắt đầu bằng động từ.",
      ].join("\n"),
    );
    const bare: DraftRuleRow = { project: "Rỗng", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: [] };
    expect(ruleReplyOf({ ...RULES, rows: [bare], instruction: "" }, "Rỗng", TODAY).text).toBe(
      ["Dự án Rỗng (kiểu A), bộ rule phiên bản 1:", "- Ticket log mặc định: chưa đặt", "- Ticket theo loại việc: không có", "- Mẫu tham chiếu: không có", "- Nhận diện: không có"].join("\n"),
    );
    const full: DraftRuleRow = { ...SAO_MAI, workTypeTickets: [{ workType: "họp", ticket: "SM-2" }, { workType: "review", ticket: "SM-3" }], referencePatterns: ["a#{số}", "b#{số}"], signals: { jiraPrefixes: ["SM", "SMM"], repos: ["sao-mai/web"], keywords: ["sao mai"] } };
    const long = ruleReplyOf({ ...RULES, rows: [full], instruction: "é".repeat(1500) }, "Sao Mai", TODAY).text.split("\n");
    expect(long.slice(2, 5)).toEqual(["- Ticket theo loại việc: họp → SM-2; review → SM-3", "- Mẫu tham chiếu: a#{số}; b#{số}", "- Nhận diện: tiền tố SM, SMM; repo sao-mai/web; từ khoá sao mai"]);
    expect(long.at(-1)).toBe(`${"é".repeat(1000)}…`);
  });

  it("không khớp liệt kê tên dự án, không nhắc chữ AI rút ra", () => {
    const r = ruleReplyOf(RULES, "Biển Xanh", TODAY);
    expect(r.answer).toMatchObject({ status: "project_not_found", link: "rules" });
    expect(r.text).toBe("Bộ rule đang dùng không có dự án khớp tên bạn hỏi. Các dự án: Sao Mai, Hải Âu.");
    expect(r.text).not.toContain("Biển Xanh");
  });
});

describe("101 câu cố định, lỗi tham số, Jira (AC-9)", () => {
  const range = { from: D("2026-12-07"), to: TODAY };

  it("other_person, unsupported", () => {
    expect(fixedReplyOf("other_person", TODAY)).toEqual({ answer: { type: "other_person", status: "answered", link: null, range: null, logged: null }, text: ANSWER_COPY.otherPerson });
    expect(fixedReplyOf("unsupported", TODAY).text).toBe(
      "Mình chưa trả lời được câu này. Mình trả lời được: worklog bạn đã log trên Jira theo ngày, tuần, tháng, ticket hoặc dự án (kèm tổng giờ); ngày thiếu giờ; dự án nào log vào ticket nào, mẫu tham chiếu và instruction của bộ rule.",
    );
  });

  it("lỗi khoảng, ticket: mẫu câu, không link, không bảng", () => {
    expect(paramErrorReplyOf("worklogs", "range_invalid", TODAY).text).toBe('Mình chưa rõ khoảng ngày bạn hỏi. Nói rõ ngày, vd "tuần này" hoặc "từ 01/12 tới 05/12".');
    expect(paramErrorReplyOf("worklogs", "range_future", TODAY).text).toBe("Khoảng ngày bạn hỏi chưa tới nên chưa có worklog.");
    expect(paramErrorReplyOf("short_days", "range_too_long", TODAY).text).toBe("Mỗi câu hỏi xem được tối đa 31 ngày. Hỏi theo tháng hoặc khoảng ngắn hơn.");
    const t = paramErrorReplyOf("worklogs", "ticket_invalid", TODAY, range);
    expect(t).toEqual({ answer: { type: "worklogs", status: "ticket_invalid", link: null, range, logged: null }, text: "Mã ticket trong câu hỏi không đúng dạng khoá Jira (vd ABC-123)." });
  });

  it("lọc dự án: chưa có bộ rule, không khớp", () => {
    expect(projectErrorReplyOf("worklogs", null, TODAY, range)).toEqual({
      answer: { type: "worklogs", status: "no_rule_set", link: "rules", range, logged: null },
      text: "Bạn chưa có bộ rule đang dùng nên chưa lọc theo dự án được.",
    });
    expect(projectErrorReplyOf("worklogs", RULES, TODAY, range).answer.status).toBe("project_not_found");
  });

  it("Jira không đọc được: câu + reason + link theo từng lý do", () => {
    const want = [
      ["not_connected", "Bạn chưa kết nối Jira nên chưa đọc được worklog.", "jira_connection"],
      ["needs_reentry", "Token Jira của bạn cần nhập lại nên chưa đọc được worklog.", "jira_connection"],
      ["jira_url_not_set", "Admin chưa đặt địa chỉ Jira nên chưa đọc được worklog. Báo admin.", null],
      ["jira_read_failed", "Không đọc được worklog từ Jira lúc này. Hỏi lại sau ít phút.", null],
    ] as const;
    for (const [reason, text, link] of want) {
      expect(jiraUnavailableReplyOf("worklogs", reason, range, TODAY)).toEqual({ answer: { type: "worklogs", status: "jira_unavailable", reason, link, range, logged: null }, text });
    }
  });

  it("chữ không quá 4000 code point", () => {
    const huge: DraftRuleRow = { ...SAO_MAI, referencePatterns: Array.from({ length: 200 }, (_, i) => `pattern-rat-dai-${i}-${"x".repeat(30)}`) };
    const text = ruleReplyOf({ ...RULES, rows: [huge] }, "Sao Mai", TODAY).text;
    expect([...text].length).toBeLessThanOrEqual(MAX_ANSWER_TEXT_LENGTH);
    expect(text.endsWith("…")).toBe(true);
  });
});
