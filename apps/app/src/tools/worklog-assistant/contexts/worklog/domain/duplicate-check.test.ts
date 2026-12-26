import { describe, expect, it } from "vitest";
import { DUPLICATE_DURATION_TOLERANCE_MINUTES, duplicatesOf, isSameTicketAndDay, MAX_DUPLICATES_PER_LINE, normalizeDescription, withDuplicateWarning, type ExistingWorklog } from "./duplicate-check.ts";
import { LOG_WARNINGS } from "./log-check.ts";
import type { VnDate } from "./vn-date.ts";

const DAY = "2026-12-11" as VnDate;
/** ISO UTC của `HH:mm` giờ VN ngày `date`. */
const at = (hhmm: string, date = DAY) => new Date(`${date}T${hhmm}:00.000+07:00`).toISOString();
const wl = (id: string, hhmm: string, minutes: number, over: Partial<ExistingWorklog> = {}): ExistingWorklog => ({ id, issueKey: "SM-1", startedAt: at(hhmm), timeSpentSeconds: minutes * 60, ...over });
const line = (durationMinutes: number | null, description = "Sửa form sao-mai/web#12", over: { logTicket?: string | null; date?: VnDate } = {}) => ({
  date: over.date ?? DAY,
  logTicket: over.logTicket === undefined ? "SM-1" : over.logTicket,
  durationMinutes,
  description,
});
const NONE = new Map<string, string>();

describe("097 duplicatesOf (D-1, AC-5)", () => {
  it("biên 15 phút trùng, 16 phút không (cả hai phía)", () => {
    expect(DUPLICATE_DURATION_TOLERANCE_MINUTES).toBe(15);
    const ws = [wl("1", "09:00", 90)];
    expect(duplicatesOf(line(75), ws, NONE)).toEqual([{ worklogId: "1", startTime: "09:00", timeSpentSeconds: 5400, source: "jira", match: ["duration"] }]);
    expect(duplicatesOf(line(105), ws, NONE)).toHaveLength(1);
    expect(duplicatesOf(line(74), ws, NONE)).toEqual([]);
    expect(duplicatesOf(line(106), ws, NONE)).toEqual([]);
  });

  it("ticket không phân biệt hoa thường; ticket khác không trùng", () => {
    expect(duplicatesOf(line(90, "x", { logTicket: "sm-1" }), [wl("1", "09:00", 90)], NONE)).toHaveLength(1);
    expect(duplicatesOf(line(90), [wl("1", "09:00", 90, { issueKey: "sm-1" })], NONE)).toHaveLength(1);
    expect(duplicatesOf(line(90), [wl("1", "09:00", 90, { issueKey: "SM-2" })], NONE)).toEqual([]);
  });

  it("khác ngày VN không trùng, kể cả quanh nửa đêm (23:30 hôm trước, 00:30 hôm sau)", () => {
    const before = wl("1", "23:30", 90, { startedAt: at("23:30", "2026-12-10" as VnDate) });
    const after = wl("2", "00:30", 90, { startedAt: at("00:30", "2026-12-12" as VnDate) });
    expect(duplicatesOf(line(90), [before, after], NONE)).toEqual([]);
    const lateSameDay = wl("3", "23:30", 90);
    const earlySameDay = wl("4", "00:30", 90);
    expect(duplicatesOf(line(90), [lateSameDay, earlySameDay], NONE).map((d) => [d.worklogId, d.startTime])).toEqual([
      ["4", "00:30"],
      ["3", "23:30"],
    ]);
    expect(isSameTicketAndDay(line(90), before)).toBe(false);
  });

  it("durationMinutes null → chỉ xét description", () => {
    const ws = [wl("1", "09:00", 90)];
    expect(duplicatesOf(line(null), ws, NONE)).toEqual([]);
    expect(duplicatesOf(line(null), ws, new Map([["1", "Sửa form sao-mai/web#12"]]))).toEqual([{ worklogId: "1", startTime: "09:00", timeSpentSeconds: 5400, source: "tool", match: ["description"] }]);
  });

  it("description chỉ xét khi id có trong bản ghi tool; chuẩn hoá NFC/trim/khoảng trắng/hoa thường; rỗng không khớp", () => {
    const ws = [wl("1", "09:00", 90)];
    // Không trong bản ghi tool: description giống mà giờ lệch → không.
    expect(duplicatesOf(line(30), ws, NONE)).toEqual([]);
    const comments = new Map([["1", "Sửa form sao-mai/web#12"]]);
    expect(duplicatesOf(line(30, "  sửa FORM   Sao-Mai/web#12 "), ws, comments)).toEqual([{ worklogId: "1", startTime: "09:00", timeSpentSeconds: 5400, source: "tool", match: ["description"] }]);
    // NFD vs NFC ("ử" tổ hợp).
    expect(duplicatesOf(line(30, "Sửa form sao-mai/web#12".normalize("NFD")), ws, comments)).toHaveLength(1);
    expect(duplicatesOf(line(30, "Viết test sao-mai/web#15"), ws, comments)).toEqual([]);
    expect(duplicatesOf(line(30, "   "), ws, new Map([["1", " "]]))).toEqual([]);
    expect(duplicatesOf(line(30, ""), ws, new Map([["1", ""]]))).toEqual([]);
    expect(normalizeDescription("  A\t\nb  C ")).toBe("a b c");
  });

  it("source tool/jira; match đủ hai khi thoả cả hai, theo thứ tự duration rồi description", () => {
    const ws = [wl("1", "09:00", 120), wl("2", "10:00", 120)];
    const r = duplicatesOf(line(120, "Sửa form sao-mai/web#12"), ws, new Map([["1", "sửa form sao-mai/web#12"]]));
    expect(r).toEqual([
      { worklogId: "1", startTime: "09:00", timeSpentSeconds: 7200, source: "tool", match: ["duration", "description"] },
      { worklogId: "2", startTime: "10:00", timeSpentSeconds: 7200, source: "jira", match: ["duration"] },
    ]);
  });

  it("tối đa 3 mục, sắp startedAt rồi id (số)", () => {
    expect(MAX_DUPLICATES_PER_LINE).toBe(3);
    const ws = [wl("12", "10:00", 60), wl("9", "10:00", 60), wl("100", "08:00", 60), wl("5", "11:00", 60), wl("7", "09:00", 60)];
    expect(duplicatesOf(line(60), ws, NONE).map((d) => d.worklogId)).toEqual(["100", "7", "9"]);
  });

  it("dòng không ticket → rỗng; một worklog khớp nhiều dòng", () => {
    const ws = [wl("1", "09:00", 90)];
    expect(duplicatesOf(line(90, "x", { logTicket: null }), ws, NONE)).toEqual([]);
    expect(duplicatesOf(line(90, "a"), ws, NONE)).toHaveLength(1);
    expect(duplicatesOf(line(80, "b"), ws, NONE)).toHaveLength(1);
  });

  it("cảnh báo possible_duplicate đứng sau outside_rules, ticket_from_ai_outside; không có mục → không thêm", () => {
    expect(LOG_WARNINGS).toEqual(["outside_rules", "ticket_from_ai_outside", "possible_duplicate", "time_overlap"]);
    const d = duplicatesOf(line(90), [wl("1", "09:00", 90)], NONE);
    expect(withDuplicateWarning(["outside_rules", "ticket_from_ai_outside"], d)).toEqual(["outside_rules", "ticket_from_ai_outside", "possible_duplicate"]);
    expect(withDuplicateWarning(["outside_rules"], [])).toEqual(["outside_rules"]);
    expect(withDuplicateWarning([], d)).toEqual(["possible_duplicate"]);
  });
});
