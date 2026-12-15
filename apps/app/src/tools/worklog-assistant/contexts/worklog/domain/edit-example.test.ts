import { describe, expect, it } from "vitest";
import {
  MAX_EDIT_EXAMPLES,
  PROMPT_EXAMPLES,
  PROMPT_MAX_EXAMPLE_CHARS,
  changedFieldsOf,
  editExampleOf,
  examplesForPrompt,
  promptEditExampleOf,
  ruleMappingsCompatible,
  type EditExample,
} from "./edit-example.ts";
import type { VnDate } from "./vn-date.ts";
import type { AiOrigin, DraftEntry, DraftRuleRow, DraftRuleSet } from "./worklog-draft.ts";

const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11");
const AT = "2026-12-11T03:00:00.000Z";

const SAO_MAI: DraftRuleRow = {
  project: "Sao Mai",
  kind: "A",
  defaultLogTicket: "SM-1",
  workTypeTickets: [
    { workType: "Họp", ticket: "SM-2" },
    { workType: "Review", ticket: "SM-3" },
  ],
  signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  referencePatterns: ["SM-{số}", "sao-mai/web#{số}"],
};
const CORE: DraftRuleRow = {
  project: "Core API",
  kind: "B",
  defaultLogTicket: null,
  workTypeTickets: [{ workType: "Dev", ticket: "CORE-1" }],
  signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] },
  referencePatterns: ["CORE-{số}"],
};
const ROWS = [SAO_MAI, CORE];
const ACTIVE: DraftRuleSet = { ruleSetId: 3, version: 2, rows: ROWS, instruction: "" };

const aiEntry = { date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 120, description: "Fix lỗi" };
const ORIGIN: AiOrigin = { userText: "sáng fix bug sao-mai/web#12 2 tiếng", aiEntry, ruleSetId: 3, ruleVersion: 1, model: "m", at: AT };
const draft = (over: Partial<DraftEntry> = {}): DraftEntry => ({
  id: 9,
  date: TODAY,
  position: 0,
  logTicket: "SM-1",
  workRef: "sao-mai/web#12",
  durationMinutes: 120,
  description: "Fix lỗi đăng nhập",
  ticketSource: "rules",
  aiOrigin: ORIGIN,
  ...over,
});

describe("changedFieldsOf (099 AC-8)", () => {
  it("theo thứ tự logTicket, workRef, durationMinutes, description; ngày không so", () => {
    const ai = { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a" };
    expect(changedFieldsOf({ aiEntry: ai, logged: { date: TODAY, logTicket: "SM-2", workRef: "x", durationMinutes: 30, description: "b" } })).toEqual([
      "logTicket",
      "workRef",
      "durationMinutes",
      "description",
    ]);
    expect(changedFieldsOf({ aiEntry: ai, logged: { date: D("2026-12-01"), ...ai } })).toEqual([]);
    expect(changedFieldsOf({ aiEntry: ai, logged: { date: TODAY, ...ai, description: "b" } })).toEqual(["description"]);
  });
});

describe("ruleMappingsCompatible (099 AC-8)", () => {
  const reorder = (r: DraftRuleRow): DraftRuleRow => ({ ...r, workTypeTickets: [...r.workTypeTickets].reverse(), referencePatterns: [...r.referencePatterns].reverse() });
  it("đổi thứ tự hàng / ticket / mẫu → true", () => {
    expect(ruleMappingsCompatible(ROWS, [reorder(CORE), reorder(SAO_MAI)])).toBe(true);
  });
  it("đổi signals, kind (instruction không thuộc rows) → true", () => {
    expect(ruleMappingsCompatible(ROWS, [{ ...SAO_MAI, kind: "B", signals: { jiraPrefixes: [], repos: [], keywords: ["khác"] } }, CORE])).toBe(true);
  });
  it("đổi/thêm/bỏ ticket mặc định, ticket loại việc, mẫu; đổi tên dự án → false", () => {
    const variants: DraftRuleRow[][] = [
      [{ ...SAO_MAI, defaultLogTicket: "SM-9" }, CORE],
      [{ ...SAO_MAI, defaultLogTicket: null }, CORE],
      [SAO_MAI, { ...CORE, defaultLogTicket: "CORE-2" }],
      [{ ...SAO_MAI, workTypeTickets: [{ workType: "Họp", ticket: "SM-9" }, SAO_MAI.workTypeTickets[1]!] }, CORE],
      [{ ...SAO_MAI, workTypeTickets: [{ workType: "Meeting", ticket: "SM-2" }, SAO_MAI.workTypeTickets[1]!] }, CORE],
      [{ ...SAO_MAI, workTypeTickets: [SAO_MAI.workTypeTickets[0]!] }, CORE],
      [{ ...SAO_MAI, workTypeTickets: [...SAO_MAI.workTypeTickets, { workType: "QA", ticket: "SM-4" }] }, CORE],
      [{ ...SAO_MAI, referencePatterns: ["SM-{số}"] }, CORE],
      [{ ...SAO_MAI, referencePatterns: [...SAO_MAI.referencePatterns, "SM#{số}"] }, CORE],
      [{ ...SAO_MAI, referencePatterns: ["SM-{số}", "sao-mai/app#{số}"] }, CORE],
      [{ ...SAO_MAI, project: "Sao Mai 2" }, CORE],
      [SAO_MAI],
    ];
    for (const v of variants) expect(ruleMappingsCompatible(ROWS, v)).toBe(false);
  });
});

describe("editExampleOf (099 AC-8)", () => {
  it("trả ví dụ: aiEntry = đề xuất đầu tiên, logged = giá trị lúc log, bộ/phiên bản của đề xuất đầu tiên", () => {
    expect(editExampleOf(draft(), ROWS, ACTIVE, AT)).toEqual({
      ruleSetId: 3,
      ruleVersion: 1,
      userText: "sáng fix bug sao-mai/web#12 2 tiếng",
      aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 120, description: "Fix lỗi" },
      logged: { date: TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 120, description: "Fix lỗi đăng nhập" },
      createdAt: AT,
    });
  });
  it("sửa bằng chat: dùng firstProposal (câu chat gốc, bản AI đầu tiên, bộ rule lúc đó)", () => {
    const origin: AiOrigin = {
      ...ORIGIN,
      userText: "họp thì log vào ticket họp",
      aiEntry: { ...aiEntry, logTicket: "SM-2", description: "Họp sprint", durationMinutes: 60 },
      ruleVersion: 2,
      firstProposal: { userText: "họp sprint 1 tiếng", aiEntry: { ...aiEntry, description: "Họp sprint", durationMinutes: 60 }, ruleSetId: 3, ruleVersion: 1 },
    };
    const ex = editExampleOf(draft({ aiOrigin: origin, logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" }), ROWS, ACTIVE, AT);
    expect(ex).toMatchObject({ userText: "họp sprint 1 tiếng", ruleVersion: 1, aiEntry: { logTicket: "SM-1" }, logged: { logTicket: "SM-2" } });
  });
  it("null khi không có gì để học hoặc bộ rule không hợp", () => {
    const unchanged = draft({ workRef: null, description: "Fix lỗi" });
    const cases: Array<[string, DraftEntry, readonly DraftRuleRow[] | null, DraftRuleSet | null]> = [
      ["aiOrigin null", draft({ aiOrigin: null }), ROWS, ACTIVE],
      ["ruleSetId null", draft({ aiOrigin: { ...ORIGIN, ruleSetId: null, ruleVersion: null } }), ROWS, ACTIVE],
      ["ruleSetId của firstProposal null", draft({ aiOrigin: { ...ORIGIN, firstProposal: { userText: "x", aiEntry, ruleSetId: null, ruleVersion: null } } }), ROWS, ACTIVE],
      ["bộ đang dùng null", draft(), ROWS, null],
      ["bộ đang dùng khác", draft(), ROWS, { ...ACTIVE, ruleSetId: 4 }],
      ["phiên bản đầu không đọc được", draft(), null, ACTIVE],
      ["không tương thích", draft(), [{ ...SAO_MAI, defaultLogTicket: "SM-9" }, CORE], ACTIVE],
      ["không trường nào đổi", unchanged, ROWS, ACTIVE],
      ["chỉ ngày đổi", { ...unchanged, date: D("2026-12-10") }, ROWS, ACTIVE],
    ];
    for (const [label, entry, first, active] of cases) expect(editExampleOf(entry, first, active, AT), label).toBeNull();
  });
});

const example = (id: number, over: Partial<EditExample> = {}): EditExample => ({
  id,
  ownerUserId: 7,
  ruleSetId: 3,
  ruleVersion: 1,
  userText: `câu ${id}`,
  aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `d${id}` },
  logged: { date: TODAY, logTicket: "SM-2", workRef: null, durationMinutes: 60, description: `d${id}` },
  createdAt: AT,
  ...over,
});

describe("examplesForPrompt + promptEditExampleOf (099 AC-10)", () => {
  it("hằng số", () => {
    expect([MAX_EDIT_EXAMPLES, PROMPT_EXAMPLES, PROMPT_MAX_EXAMPLE_CHARS]).toEqual([50, 10, 20_000]);
  });
  it("dạng prompt đúng ba khoá, không ngày/id/model/bộ rule", () => {
    expect(promptEditExampleOf(example(1))).toEqual({
      message: "câu 1",
      aiDraft: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "d1" },
      logged: { logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "d1" },
    });
  });
  it("chỉ ví dụ usable, tối đa 10 mới nhất, gửi cũ → mới", () => {
    const newestFirst = Array.from({ length: 14 }, (_, i) => example(14 - i));
    const out = examplesForPrompt(newestFirst, (ex) => ex.id !== 13);
    expect(out.map((e) => e.message)).toEqual(["câu 4", "câu 5", "câu 6", "câu 7", "câu 8", "câu 9", "câu 10", "câu 11", "câu 12", "câu 14"]);
    expect(out).toHaveLength(10);
    expect(examplesForPrompt([], () => true)).toEqual([]);
    expect(examplesForPrompt([example(1)], () => false)).toEqual([]);
  });
  it("vượt 20 000 ký tự bỏ ví dụ cũ nhất trước; một ví dụ một mình vẫn quá thì bỏ luôn", () => {
    const big = (id: number) => example(id, { userText: "x".repeat(6000) });
    const out = examplesForPrompt([big(4), big(3), big(2), big(1)], () => true);
    expect(out.map((e) => e.aiDraft.description)).toEqual(["d2", "d3", "d4"]);
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(PROMPT_MAX_EXAMPLE_CHARS);
    expect(examplesForPrompt([example(1, { userText: "x".repeat(PROMPT_MAX_EXAMPLE_CHARS) })], () => true)).toEqual([]);
  });
});
