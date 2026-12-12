import { describe, expect, it } from "vitest";
import { parseLogTicket, parseProjectMappings, RULE_SET_LIMITS, type ProjectMappingInput, type RuleSetIssue } from "./project-mapping.ts";

function input(p: Partial<Omit<ProjectMappingInput, "signals">> & { jiraPrefixes?: string[]; repos?: string[]; keywords?: string[] } = {}): ProjectMappingInput {
  return {
    project: p.project ?? "Core API",
    kind: p.kind ?? "A",
    defaultLogTicket: p.defaultLogTicket ?? null,
    workTypeTickets: p.workTypeTickets ?? [],
    signals: { jiraPrefixes: p.jiraPrefixes ?? [], repos: p.repos ?? [], keywords: p.keywords ?? [] },
    referencePatterns: p.referencePatterns ?? ["X-{số}"],
  };
}
const range = <T>(n: number, f: (k: number) => T): T[] => Array.from({ length: n }, (_, k) => f(k));
const issuesOf = (rows: ProjectMappingInput[]): readonly RuleSetIssue[] => {
  const r = parseProjectMappings(rows);
  return r.ok ? [] : r.issues;
};
const rowsOf = (rows: ProjectMappingInput[]) => {
  const r = parseProjectMappings(rows);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.rows;
};

/** RULES_INPUT của spec 093. */
const RULES_INPUT: ProjectMappingInput[] = [
  {
    project: "  Sao Mai  ",
    kind: "B",
    defaultLogTicket: "smlog-1",
    workTypeTickets: [{ workType: "họp", ticket: "smlog-2" }],
    signals: { jiraPrefixes: ["sm"], repos: ["sao-mai/web"], keywords: ["sao mai", "", "sao mai"] },
    referencePatterns: ["https://ghes.e2e.test/sao-mai/{ten}/issues/{so}", "sao-mai/{tên}#{số}"],
  },
  { project: "Core API", kind: "A", defaultLogTicket: "", workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] },
];

describe("093 parseLogTicket (D-1)", () => {
  it("trim + chữ hoa rồi đúng luật khoá Jira", () => {
    expect(parseLogTicket(" smlog-1 ")).toBe("SMLOG-1");
    expect(parseLogTicket("A1_b-99")).toBe("A1_B-99");
    expect(parseLogTicket("SM 2")).toBeNull();
    expect(parseLogTicket("ABC-0")).toBeNull();
    expect(parseLogTicket("")).toBeNull();
  });
});

describe("093 parseProjectMappings: chuẩn hoá (D-2, AC-9)", () => {
  it("RULES_INPUT → RULES_V1 (trim, chữ hoa ticket/tiền tố, bỏ rỗng, gộp trùng giữ lần đầu, bí danh mẫu, \"\" = null), giữ thứ tự", () => {
    expect(rowsOf(RULES_INPUT)).toEqual([
      {
        project: "Sao Mai",
        kind: "B",
        defaultLogTicket: "SMLOG-1",
        workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }],
        signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
        referencePatterns: ["https://ghes.e2e.test/sao-mai/{tên}/issues/{số}", "sao-mai/{tên}#{số}"],
      },
      { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] },
    ]);
  });

  it("NFD được lưu NFC và so trùng đúng", () => {
    const nfd = "Sao Mai Ấn".normalize("NFD");
    expect(nfd).not.toBe("Sao Mai Ấn");
    expect(rowsOf([input({ project: nfd })])[0]?.project).toBe("Sao Mai Ấn".normalize("NFC"));
    expect(issuesOf([input({ project: "sao mai ấn" }), input({ project: nfd })])).toEqual([{ path: "rows.1.project", code: "duplicate_project" }]);
  });

  it("gộp trùng sau chuẩn hoá: tiền tố khác hoa thường, mẫu bí danh, giữ lần đầu và thứ tự; repo, từ khoá so phân biệt hoa thường", () => {
    const [row] = rowsOf([
      input({
        jiraPrefixes: ["b", "A", " a ", "B"],
        repos: ["org/x", "org/X", "org/x"],
        keywords: ["họp", "Họp", " họp "],
        referencePatterns: ["CORE-{so}", "org/{ten}#{so}", "https://ghes.e2e.test/a.b/{tên}/issues/{số}?x=(1)*", "CORE-{số}"],
      }),
    ]);
    expect(row?.signals).toEqual({ jiraPrefixes: ["B", "A"], repos: ["org/x", "org/X"], keywords: ["họp", "Họp"] });
    expect(row?.referencePatterns).toEqual(["CORE-{số}", "org/{tên}#{số}", "https://ghes.e2e.test/a.b/{tên}/issues/{số}?x=(1)*"]);
  });

  it("bộ rỗng hợp lệ", () => {
    expect(parseProjectMappings([])).toEqual({ ok: true, rows: [] });
  });

  it("cùng tiền tố/repo/từ khoá ở hai dự án: cho phép", () => {
    expect(issuesOf([input({ project: "A", jiraPrefixes: ["X"], repos: ["o/r"] }), input({ project: "B", jiraPrefixes: ["X"], repos: ["o/r"] })])).toEqual([]);
  });
});

describe("093 parseProjectMappings: lỗi (D-2, AC-9)", () => {
  it("AC-4: bốn lỗi theo thứ tự đường dẫn", () => {
    const rows: ProjectMappingInput[] = [
      { ...RULES_INPUT[0]!, defaultLogTicket: "", workTypeTickets: [{ workType: "họp", ticket: "SM 2" }, { workType: "Họp", ticket: "SMLOG-3" }] },
      RULES_INPUT[1]!,
      input({ project: "sao mai", referencePatterns: ["X-{số}"] }),
    ];
    expect(issuesOf(rows)).toEqual([
      { path: "rows.0.defaultLogTicket", code: "log_ticket_required" },
      { path: "rows.0.workTypeTickets.0.ticket", code: "invalid_ticket" },
      { path: "rows.0.workTypeTickets.1.workType", code: "duplicate_work_type" },
      { path: "rows.2.project", code: "duplicate_project" },
    ]);
  });

  it("B thiếu ticket mặc định → log_ticket_required (null, \"\", khoảng trắng); A thiếu thì hợp lệ; B có ticket sai → invalid_ticket", () => {
    for (const t of [null, "", "   "]) expect(issuesOf([input({ kind: "B", defaultLogTicket: t })])).toEqual([{ path: "rows.0.defaultLogTicket", code: "log_ticket_required" }]);
    expect(issuesOf([input({ kind: "A", defaultLogTicket: null })])).toEqual([]);
    expect(issuesOf([input({ kind: "B", defaultLogTicket: "SM 1" })])).toEqual([{ path: "rows.0.defaultLogTicket", code: "invalid_ticket" }]);
  });

  it("AC-5: mọi lỗi mẫu của một dòng trả đủ một lần, chỉ số theo dòng gửi lên", () => {
    expect(issuesOf([input({ referencePatterns: ["CORE-123", "CORE-{số} x", "CORE-{id}", "CORE-{số", "{tên}{số}", "{số}"] })])).toEqual([
      { path: "rows.0.referencePatterns.0", code: "pattern_no_placeholder" },
      { path: "rows.0.referencePatterns.1", code: "pattern_whitespace" },
      { path: "rows.0.referencePatterns.2", code: "pattern_unknown_placeholder" },
      { path: "rows.0.referencePatterns.3", code: "pattern_unknown_placeholder" },
      { path: "rows.0.referencePatterns.4", code: "pattern_adjacent_placeholders" },
      { path: "rows.0.referencePatterns.5", code: "pattern_no_literal" },
    ]);
  });

  it("0 mẫu (rỗng, chỉ dòng trống) → patterns_required ở cả danh sách", () => {
    expect(issuesOf([input({ referencePatterns: [] })])).toEqual([{ path: "rows.0.referencePatterns", code: "patterns_required" }]);
    expect(issuesOf([input({ referencePatterns: ["", "  "] })])).toEqual([{ path: "rows.0.referencePatterns", code: "patterns_required" }]);
  });

  it("chỉ số đường dẫn theo danh sách gửi lên (trước khi bỏ rỗng/gộp trùng)", () => {
    expect(issuesOf([input({ jiraPrefixes: ["", "AB", "AB", "1AB"], repos: ["", "a b"], referencePatterns: ["", "X-{số}", "CORE-1"] })])).toEqual([
      { path: "rows.0.signals.jiraPrefixes.3", code: "invalid_prefix" },
      { path: "rows.0.signals.repos.1", code: "has_whitespace" },
      { path: "rows.0.referencePatterns.2", code: "pattern_no_placeholder" },
    ]);
  });

  it("đủ mã của từng trường", () => {
    expect(issuesOf([input({ project: "" })])).toEqual([{ path: "rows.0.project", code: "required" }]);
    expect(issuesOf([input({ project: "Sao\u0007Mai" })])).toEqual([{ path: "rows.0.project", code: "invalid_text" }]);
    expect(issuesOf([input({ defaultLogTicket: "ABC-1\u0000" })])).toEqual([{ path: "rows.0.defaultLogTicket", code: "invalid_text" }]);
    expect(issuesOf([input({ workTypeTickets: [{ workType: "", ticket: "" }] })])).toEqual([
      { path: "rows.0.workTypeTickets.0.workType", code: "required" },
      { path: "rows.0.workTypeTickets.0.ticket", code: "required" },
    ]);
    expect(issuesOf([input({ workTypeTickets: [{ workType: "d\u001Fev", ticket: "abc" }] })])).toEqual([
      { path: "rows.0.workTypeTickets.0.workType", code: "invalid_text" },
      { path: "rows.0.workTypeTickets.0.ticket", code: "invalid_ticket" },
    ]);
    expect(issuesOf([input({ jiraPrefixes: ["A-B", "_A", "A".repeat(51), "A\u0007"] })])).toEqual([
      { path: "rows.0.signals.jiraPrefixes.0", code: "invalid_prefix" },
      { path: "rows.0.signals.jiraPrefixes.1", code: "invalid_prefix" },
      { path: "rows.0.signals.jiraPrefixes.2", code: "invalid_prefix" },
      { path: "rows.0.signals.jiraPrefixes.3", code: "invalid_text" },
    ]);
    expect(issuesOf([input({ keywords: ["k".repeat(101), "a\tb"] })])).toEqual([
      { path: "rows.0.signals.keywords.0", code: "too_long" },
      { path: "rows.0.signals.keywords.1", code: "invalid_text" },
    ]);
  });

  it("nhiều lỗi ở nhiều dòng theo thứ tự đường dẫn: rows trước, rồi từng dòng theo thứ tự trường", () => {
    const rows = [
      ...range(50, (i) => input({ project: `P${i}` })),
      input({ project: "", kind: "B", workTypeTickets: [{ workType: "x", ticket: "bad" }], jiraPrefixes: ["1"], repos: ["a b"], keywords: ["\u0007"], referencePatterns: ["X"] }),
    ];
    expect(issuesOf(rows)).toEqual([
      { path: "rows", code: "too_many" },
      { path: "rows.50.project", code: "required" },
      { path: "rows.50.defaultLogTicket", code: "log_ticket_required" },
      { path: "rows.50.workTypeTickets.0.ticket", code: "invalid_ticket" },
      { path: "rows.50.signals.jiraPrefixes.0", code: "invalid_prefix" },
      { path: "rows.50.signals.repos.0", code: "has_whitespace" },
      { path: "rows.50.signals.keywords.0", code: "invalid_text" },
      { path: "rows.50.referencePatterns.0", code: "pattern_no_placeholder" },
    ]);
  });

  it("tối đa 100 lỗi", () => {
    const issues = issuesOf(range(51, () => input({ project: "", referencePatterns: [] })));
    expect(issues).toHaveLength(RULE_SET_LIMITS.issues);
    expect(issues[0]).toEqual({ path: "rows", code: "too_many" });
    expect(issues[1]).toEqual({ path: "rows.0.project", code: "required" });
    expect(issues[99]).toEqual({ path: "rows.49.project", code: "required" });
  });
});

describe("093 parseProjectMappings: biên (AC-9)", () => {
  it("50/51 dòng", () => {
    expect(issuesOf(range(50, (i) => input({ project: `P${i}` })))).toEqual([]);
    expect(issuesOf(range(51, (i) => input({ project: `P${i}` })))).toEqual([{ path: "rows", code: "too_many" }]);
  });

  it("20/21 phần tử: loại việc, tiền tố, repo, từ khoá (đếm sau khi bỏ rỗng và gộp trùng)", () => {
    const wt = (n: number) => range(n, (k) => ({ workType: `loại ${k}`, ticket: `WT-${k + 1}` }));
    expect(issuesOf([input({ workTypeTickets: wt(20) })])).toEqual([]);
    expect(issuesOf([input({ workTypeTickets: wt(21) })])).toEqual([{ path: "rows.0.workTypeTickets", code: "too_many" }]);
    const items = (n: number, f: (k: number) => string) => range(n, f);
    expect(issuesOf([input({ jiraPrefixes: items(20, (k) => `P${k}`), repos: items(20, (k) => `o/r${k}`), keywords: items(20, (k) => `k${k}`) })])).toEqual([]);
    expect(issuesOf([input({ jiraPrefixes: [...items(20, (k) => `P${k}`), "", "p0"] })])).toEqual([]);
    expect(issuesOf([input({ jiraPrefixes: items(21, (k) => `P${k}`) })])).toEqual([{ path: "rows.0.signals.jiraPrefixes", code: "too_many" }]);
    expect(issuesOf([input({ repos: items(21, (k) => `o/r${k}`) })])).toEqual([{ path: "rows.0.signals.repos", code: "too_many" }]);
    expect(issuesOf([input({ keywords: items(21, (k) => `k${k}`) })])).toEqual([{ path: "rows.0.signals.keywords", code: "too_many" }]);
  });

  it("10/11 mẫu", () => {
    expect(issuesOf([input({ referencePatterns: range(10, (k) => `R${k}-{số}`) })])).toEqual([]);
    expect(issuesOf([input({ referencePatterns: range(11, (k) => `R${k}-{số}`) })])).toEqual([{ path: "rows.0.referencePatterns", code: "too_many" }]);
  });

  it("độ dài 100/101 (dự án, loại việc, từ khoá), 200/201 (repo)", () => {
    expect(issuesOf([input({ project: "ấ".repeat(100) })])).toEqual([]);
    expect(issuesOf([input({ project: "a".repeat(101) })])).toEqual([{ path: "rows.0.project", code: "too_long" }]);
    expect(issuesOf([input({ workTypeTickets: [{ workType: "w".repeat(100), ticket: "A-1" }] })])).toEqual([]);
    expect(issuesOf([input({ workTypeTickets: [{ workType: "w".repeat(101), ticket: "A-1" }] })])).toEqual([{ path: "rows.0.workTypeTickets.0.workType", code: "too_long" }]);
    expect(issuesOf([input({ keywords: ["k".repeat(100)] })])).toEqual([]);
    expect(issuesOf([input({ repos: ["r".repeat(200)] })])).toEqual([]);
    expect(issuesOf([input({ repos: ["r".repeat(201)] })])).toEqual([{ path: "rows.0.signals.repos.0", code: "too_long" }]);
  });

  it("300/301 (mẫu)", () => {
    const at300 = `X-{số}${"a".repeat(294)}`;
    expect(issuesOf([input({ referencePatterns: [at300] })])).toEqual([]);
    expect(issuesOf([input({ referencePatterns: [`${at300}a`] })])).toEqual([{ path: "rows.0.referencePatterns.0", code: "too_long" }]);
  });

  it("payload tối đa của e2e AC-6 (50 dòng × 20 loại việc, 20 mục mỗi dấu hiệu, 10 mẫu) giữ nguyên dạng", () => {
    const full = range(50, (i) =>
      input({
        project: `Dự án ${i + 1}`,
        kind: "B",
        defaultLogTicket: `LOG-${i + 1}`,
        workTypeTickets: range(20, (k) => ({ workType: `loại ${k + 1}`, ticket: `WT-${k + 1}` })),
        jiraPrefixes: range(20, (k) => `P${k + 1}`),
        repos: range(20, (k) => `org/repo-${k + 1}`),
        keywords: range(20, (k) => `từ khoá ${k + 1}`),
        referencePatterns: range(10, (k) => `R${k + 1}-{số}`),
      }),
    );
    expect(rowsOf(full)).toEqual(full);
  });
});
