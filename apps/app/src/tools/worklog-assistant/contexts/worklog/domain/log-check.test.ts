import { describe, expect, it } from "vitest";
import { checkDraftLine, LOG_WARNINGS, projectsOfLine, type IssueCheck } from "./log-check.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftRuleRow, DraftRuleSet, TicketSource } from "./worklog-draft.ts";

const TODAY = "2026-12-11" as VnDate;
const row = (over: Partial<DraftRuleRow> & Pick<DraftRuleRow, "project" | "kind">): DraftRuleRow => ({
  defaultLogTicket: null,
  workTypeTickets: [],
  signals: { jiraPrefixes: [], repos: [], keywords: [] },
  referencePatterns: [],
  ...over,
});
const SAO_MAI = row({ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [{ workType: "họp", ticket: "SM-2" }], signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] }, referencePatterns: ["sao-mai/{tên}#{số}"] });
const CORE = row({ project: "Core", kind: "A", signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}", "gh/{tên}#{số}"] });
const rules = (...rows: DraftRuleRow[]): DraftRuleSet => ({ ruleSetId: 1, version: 1, rows, instruction: "" });
const RULES = rules(SAO_MAI, CORE);

const line = (logTicket: string | null, durationMinutes: number | null, description: string, over: { date?: string; ticketSource?: TicketSource | null } = {}) => ({
  date: (over.date ?? TODAY) as VnDate,
  logTicket,
  durationMinutes,
  description,
  ticketSource: over.ticketSource === undefined ? (logTicket === null ? null : "rules") : over.ticketSource,
});
const check = (l: ReturnType<typeof line>, ruleSet: DraftRuleSet | null = RULES, issueChecks?: ReadonlyMap<string, IssueCheck>) =>
  checkDraftLine(l, { today: TODAY, ruleSet, ...(issueChecks ? { issueChecks } : {}) });

describe("projectsOfLine (096 D-3, AC-11)", () => {
  it("ticket mặc định / theo loại việc → dự án (đánh dấu loại việc), không phân biệt hoa thường", () => {
    expect(projectsOfLine("SM-1", RULES).map((p) => [p.row.project, p.via])).toEqual([["Sao Mai", "default_ticket"]]);
    expect(projectsOfLine("sm-2", RULES).map((p) => [p.row.project, p.via])).toEqual([["Sao Mai", "work_type_ticket"]]);
  });

  it("tiền tố trong jiraPrefixes chỉ tính với dự án kiểu A", () => {
    expect(projectsOfLine("CORE-77", RULES).map((p) => [p.row.project, p.via])).toEqual([["Core", "jira_prefix"]]);
    expect(projectsOfLine("SM-99", RULES)).toEqual([]); // Sao Mai kiểu B: tiền tố không đủ
  });

  it("khớp ticket ở bước 1 thì không xét tiền tố", () => {
    const both = rules(row({ project: "X", kind: "A", defaultLogTicket: "CORE-1", referencePatterns: ["x-{số}"] }), CORE);
    expect(projectsOfLine("CORE-1", both).map((p) => p.row.project)).toEqual(["X"]);
  });

  it("nhiều dự án cùng ticket → mọi ứng viên theo thứ tự bộ rule", () => {
    const two = rules(SAO_MAI, row({ project: "Khác", kind: "B", defaultLogTicket: "SM-1", referencePatterns: ["khac-{số}"] }));
    expect(projectsOfLine("SM-1", two).map((p) => p.row.project)).toEqual(["Sao Mai", "Khác"]);
  });

  it("không ticket, không bộ rule hoặc không khớp → rỗng", () => {
    expect(projectsOfLine(null, RULES)).toEqual([]);
    expect(projectsOfLine("SM-1", null)).toEqual([]);
    expect(projectsOfLine("QQ-5", RULES)).toEqual([]);
  });
});

describe("checkDraftLine (096 D-4, AC-11)", () => {
  it("dòng hợp lệ có tham chiếu → không chặn, không cảnh báo", () => {
    expect(check(line("SM-1", 60, "Sửa form sao-mai/web#12"))).toEqual({ blocks: [], warnings: [] });
  });

  it("thứ tự mã chặn cố định", () => {
    const l = line(null, null, "  ", { date: "2026-12-12" });
    expect(check(l, RULES, new Map()).blocks).toEqual(["future_date", "ticket_missing", "duration_missing", "description_missing"]);
    const all = check(line("SM-1", null, "Sửa form", { date: "2026-12-12" }), RULES, new Map([["SM-1", "not_found" as const]]));
    expect(all.blocks).toEqual(["future_date", "duration_missing", "reference_missing", "ticket_not_found"]);
    expect(check(line("SM-1", 30, "sao-mai/web#1"), RULES, new Map([["SM-1", "forbidden" as const]])).blocks).toEqual(["ticket_forbidden"]);
  });

  it("thiếu tham chiếu → reference_missing; ticket theo loại việc được miễn", () => {
    expect(check(line("SM-1", 30, "Sửa form")).blocks).toEqual(["reference_missing"]);
    expect(check(line("SM-2", 30, "Họp khách"))).toEqual({ blocks: [], warnings: [] });
  });

  it("kiểu A: chính ticket log khớp mẫu thì qua; không thì description phải có tham chiếu", () => {
    expect(check(line("CORE-77", 30, "Review")).blocks).toEqual([]);
    const strict = rules(row({ project: "Core", kind: "A", signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["gh/{tên}#{số}"] }));
    expect(check(line("CORE-77", 30, "Review"), strict).blocks).toEqual(["reference_missing"]);
    expect(check(line("CORE-77", 30, "Review gh/api#4"), strict).blocks).toEqual([]);
  });

  it("kiểu B: ticket khớp mẫu của dự án không thay cho tham chiếu trong description", () => {
    const b = rules(row({ project: "B", kind: "B", defaultLogTicket: "BB-1", referencePatterns: ["BB-{số}"] }));
    expect(check(line("BB-1", 30, "Làm việc"), b).blocks).toEqual(["reference_missing"]);
    expect(check(line("BB-1", 30, "Làm BB-9"), b).blocks).toEqual([]);
  });

  it("nhiều ứng viên: qua nếu qua với một", () => {
    const two = rules(SAO_MAI, row({ project: "Khác", kind: "B", defaultLogTicket: "SM-1", referencePatterns: ["khac-{số}"] }));
    expect(check(line("SM-1", 30, "việc khac-3"), two).blocks).toEqual([]);
    expect(check(line("SM-1", 30, "việc"), two).blocks).toEqual(["reference_missing"]);
  });

  it("ngoài bộ rule (hoặc chưa có bộ rule): chỉ cảnh báo outside_rules, không kiểm tham chiếu", () => {
    expect(check(line("QQ-5", 45, "Việc ngoài", { ticketSource: "user" }))).toEqual({ blocks: [], warnings: ["outside_rules"] });
    expect(check(line("AB-1", 60, "Việc A", { ticketSource: "user" }), null)).toEqual({ blocks: [], warnings: ["outside_rules"] });
  });

  it("ticketSource outside thêm cảnh báo ticket_from_ai_outside (sau outside_rules)", () => {
    expect(check(line("QQ-5", 45, "Việc", { ticketSource: "outside" })).warnings).toEqual(["outside_rules", "ticket_from_ai_outside"]);
  });

  it("097: LOG_WARNINGS theo thứ tự outside_rules, ticket_from_ai_outside, possible_duplicate; checkDraftLine không tự thêm possible_duplicate", () => {
    expect(LOG_WARNINGS).toEqual(["outside_rules", "ticket_from_ai_outside", "possible_duplicate"]);
    expect(check(line("QQ-5", 45, "Việc", { ticketSource: "outside" })).warnings).not.toContain("possible_duplicate");
  });

  it("dòng không ticket không có cảnh báo outside_rules (đã bị chặn ticket_missing)", () => {
    expect(check(line(null, 30, "Review"))).toEqual({ blocks: ["ticket_missing"], warnings: [] });
  });

  it("workRef không ảnh hưởng (chỉ description là comment Jira)", () => {
    const l = { ...line("SM-1", 30, "Sửa form"), workRef: "sao-mai/web#12" };
    expect(check(l).blocks).toEqual(["reference_missing"]);
  });

  it("ticket đọc được (không có trong issueChecks) không thêm mã chặn", () => {
    expect(check(line("SM-1", 30, "sao-mai/web#1"), RULES, new Map([["SM-2", "not_found" as const]])).blocks).toEqual([]);
  });
});
