import { describe, expect, it } from "vitest";
import { parseProjectMappings, type ProjectMapping } from "./project-mapping.ts";
import { ruleSetContentJson, ruleSetSaveDecision, sameRuleSetContent, snapshotOf, type RuleSetVersion } from "./rule-set.ts";

const rows = (keywords: string[]): readonly ProjectMapping[] => {
  const r = parseProjectMappings([{ project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords } }]);
  if (!r.ok) throw new Error("rows");
  return r.rows;
};
const V1: RuleSetVersion = { ruleSetId: 3, version: 1, savedAt: "2026-12-11T03:00:00.000Z", content: { rows: rows(["core"]), instruction: "" } };

describe("093 rule-set (D-4)", () => {
  it("JSON chuẩn: khoá theo thứ tự cố định; bằng nhau theo nội dung, kể cả thứ tự", () => {
    expect(ruleSetContentJson({ rows: [], instruction: "" })).toBe('{"rows":[]}');
    expect(JSON.parse(ruleSetContentJson(V1.content))).toEqual({
      rows: [{ project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: ["core"] }, referencePatterns: [] }],
    });
    expect(sameRuleSetContent(V1.content, { rows: rows([" core ", "core"]), instruction: "" })).toBe(true);
    expect(sameRuleSetContent({ rows: rows(["a", "b"]), instruction: "" }, { rows: rows(["b", "a"]), instruction: "" })).toBe(false);
    expect(sameRuleSetContent({ rows: [], instruction: "" }, V1.content)).toBe(false);
  });

  it("chưa có phiên bản + baseVersion null → phiên bản 1; có + đúng gốc → kế tiếp; nội dung giống hệt → unchanged", () => {
    expect(ruleSetSaveDecision(null, null, { rows: [], instruction: "" })).toEqual({ kind: "append", version: 1 });
    expect(ruleSetSaveDecision(V1, 1, { rows: rows(["x"]), instruction: "" })).toEqual({ kind: "append", version: 2 });
    expect(ruleSetSaveDecision(V1, 1, { rows: rows(["core"]), instruction: "" })).toEqual({ kind: "unchanged", current: V1 });
  });

  it("gốc lệch (lớn hơn, nhỏ hơn, null khi đã có, số khi chưa có) → conflict kèm phiên bản hiện hành", () => {
    const v3: RuleSetVersion = { ...V1, version: 3 };
    const current = { version: 3, savedAt: V1.savedAt };
    expect(ruleSetSaveDecision(v3, 4, V1.content)).toEqual({ kind: "conflict", current });
    expect(ruleSetSaveDecision(v3, 2, V1.content)).toEqual({ kind: "conflict", current });
    expect(ruleSetSaveDecision(v3, null, V1.content)).toEqual({ kind: "conflict", current });
    expect(ruleSetSaveDecision(null, 1, V1.content)).toEqual({ kind: "conflict", current: null });
  });

  it("snapshotOf", () => {
    expect(snapshotOf(V1)).toEqual({ ruleSetId: 3, version: 1, savedAt: V1.savedAt, rows: V1.content.rows, instruction: "" });
    expect(snapshotOf({ ...V1, content: { ...V1.content, instruction: "x" } }).instruction).toBe("x");
  });
});

describe("094 nội dung có instruction (D-2, AC-7)", () => {
  const v093 = '{"rows":[{"project":"Core API","kind":"A","defaultLogTicket":null,"workTypeTickets":[],"signals":{"jiraPrefixes":["CORE"],"repos":[],"keywords":["core"]},"referencePatterns":[]}]}';

  it("JSON chuẩn bỏ khoá instruction khi rỗng: chuỗi của phiên bản 093 ghi lại bằng hệt; instruction khác rỗng đứng sau rows", () => {
    expect(ruleSetContentJson(V1.content)).toBe(v093);
    expect(ruleSetContentJson({ rows: [], instruction: "a\nb" })).toBe('{"rows":[],"instruction":"a\\nb"}');
    expect(Object.keys(JSON.parse(ruleSetContentJson({ ...V1.content, instruction: "x" })) as object)).toEqual(["rows", "instruction"]);
  });

  it("192 AC-29: mẫu của phiên bản cũ chỉ để dựng lại chuỗi đã lưu; bộ mới luôn ghi [] (bản app cũ vẫn đọc được)", () => {
    expect(ruleSetContentJson(V1.content, [["CORE-{số}"]])).toBe(v093.replace('"referencePatterns":[]', '"referencePatterns":["CORE-{số}"]'));
  });

  it("sameRuleSetContent phân biệt hai nội dung chỉ khác instruction; quyết định lưu coi đó là phiên bản mới", () => {
    const withInstr = { ...V1.content, instruction: "Comment: [{ticket}]" };
    expect(sameRuleSetContent(V1.content, withInstr)).toBe(false);
    expect(sameRuleSetContent(withInstr, { ...withInstr })).toBe(true);
    expect(ruleSetSaveDecision(V1, 1, withInstr)).toEqual({ kind: "append", version: 2 });
  });
});
