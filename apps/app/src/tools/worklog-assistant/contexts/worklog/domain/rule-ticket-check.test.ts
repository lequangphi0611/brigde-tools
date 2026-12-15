import { describe, expect, it } from "vitest";
import type { JiraIssueRead } from "../../../shared/ports/jira-gateway.port.ts";
import { RULE_TICKET_CHECK_MAX, ruleTicketCheckPlan, ruleTicketStatusOf } from "./rule-ticket-check.ts";
import type { DraftRuleRow, DraftRuleSet } from "./worklog-draft.ts";

const row = (p: Partial<DraftRuleRow> & { project: string }): DraftRuleRow => ({
  kind: "B",
  defaultLogTicket: null,
  workTypeTickets: [],
  signals: { jiraPrefixes: [], repos: [], keywords: [] },
  referencePatterns: [],
  ...p,
});
const set = (rows: DraftRuleRow[]): DraftRuleSet => ({ ruleSetId: 1, version: 1, instruction: "", rows });

/** RULES_T của spec 093b (dạng Worklog). */
const RULES_T = set([
  row({
    project: "Sao Mai",
    defaultLogTicket: "SMLOG-1",
    workTypeTickets: [
      { workType: "họp", ticket: "SMLOG-2" },
      { workType: "review", ticket: "SMLOG-1" },
    ],
    signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] },
    referencePatterns: ["sao-mai/{tên}#{số}"],
  }),
  row({ project: "Core API", kind: "A", workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] }),
  row({ project: "Nội bộ", defaultLogTicket: "ADM-7", referencePatterns: ["ADM-{số}"] }),
]);

const T = (n: number) => `T-${n}`;
const bigRow = (project: string, first: number, workTypes: number) =>
  row({ project, defaultLogTicket: T(first), workTypeTickets: Array.from({ length: workTypes }, (_, j) => ({ workType: `việc ${j + 1}`, ticket: T(first + 1 + j) })) });

describe("093b ruleTicketCheckPlan (D-2, AC-17)", () => {
  it("RULES_T → toRead [SMLOG-1, SMLOG-2, ADM-7] theo thứ tự bảng, trùng chỉ một lần, skipped []", () => {
    expect(ruleTicketCheckPlan(RULES_T)).toEqual({ keys: ["SMLOG-1", "SMLOG-2", "ADM-7"], toRead: ["SMLOG-1", "SMLOG-2", "ADM-7"], skipped: [], invalid: [] });
  });

  it("mẫu tham chiếu (kể cả dạng khoá Jira), tiền tố, repo, từ khoá không bao giờ vào toRead", () => {
    const only = set([
      row({
        project: "Core API",
        kind: "A",
        signals: { jiraPrefixes: ["CORE", "ADM"], repos: ["core/api"], keywords: ["CORE-1", "ADM-7"] },
        referencePatterns: ["CORE-{số}", "ADM-12", "core/api#{số}"],
      }),
    ]);
    expect(ruleTicketCheckPlan(only)).toEqual({ keys: [], toRead: [], skipped: [], invalid: [] });
    expect(ruleTicketCheckPlan(set([]))).toEqual({ keys: [], toRead: [], skipped: [], invalid: [] });
  });

  it("53 khoá → 50 đầu theo thứ tự bảng, 3 cuối vào skipped", () => {
    const plan = ruleTicketCheckPlan(set([bigRow("Dự án A", 1, 20), bigRow("Dự án B", 22, 20), bigRow("Dự án C", 43, 10)]));
    expect(RULE_TICKET_CHECK_MAX).toBe(50);
    expect(plan.keys).toEqual(Array.from({ length: 53 }, (_, i) => T(i + 1)));
    expect(plan.toRead).toEqual(Array.from({ length: 50 }, (_, i) => T(i + 1)));
    expect(plan.skipped).toEqual(["T-51", "T-52", "T-53"]);
    expect(plan.invalid).toEqual([]);
  });

  it("khoá chữ thường được chuẩn hoá chữ hoa (ruleTicketsOf); khoá sai dạng không đọc, không tính vào trần", () => {
    const plan = ruleTicketCheckPlan(set([row({ project: "X", defaultLogTicket: "ab-1", workTypeTickets: [{ workType: "a", ticket: "NOT A KEY" }, { workType: "b", ticket: "AB-0" }] })]));
    expect(plan).toEqual({ keys: ["AB-1", "NOT A KEY", "AB-0"], toRead: ["AB-1"], skipped: [], invalid: ["NOT A KEY", "AB-0"] });
  });
});

describe("093b ruleTicketStatusOf (D-2, AC-17)", () => {
  it("ok → ok, not_found → not_found, forbidden → forbidden, mọi kind khác → stop", () => {
    const cases: Array<[JiraIssueRead, string]> = [
      [{ kind: "ok", key: "A-1", summary: "x" }, "ok"],
      [{ kind: "not_found" }, "not_found"],
      [{ kind: "forbidden" }, "forbidden"],
      [{ kind: "unauthorized" }, "stop"],
      [{ kind: "redirect", status: 302 }, "stop"],
      [{ kind: "http", status: 502 }, "stop"],
      [{ kind: "not_jira" }, "stop"],
      [{ kind: "unreachable", reason: "timeout" }, "stop"],
    ];
    for (const [read, status] of cases) expect(ruleTicketStatusOf(read), read.kind).toBe(status);
  });
});
