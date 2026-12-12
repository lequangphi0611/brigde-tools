import { describe, expect, it } from "vitest";
import { parseProjectMappings, type ProjectMapping } from "./project-mapping.ts";
import { ruleSetContentJson, ruleSetSaveDecision, sameRuleSetContent, snapshotOf, type RuleSetVersion } from "./rule-set.ts";

const rows = (patterns: string[]): readonly ProjectMapping[] => {
  const r = parseProjectMappings([{ project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: patterns }]);
  if (!r.ok) throw new Error("rows");
  return r.rows;
};
const V1: RuleSetVersion = { ruleSetId: 3, version: 1, savedAt: "2026-12-11T03:00:00.000Z", content: { rows: rows(["CORE-{số}"]) } };

describe("093 rule-set (D-4)", () => {
  it("JSON chuẩn: khoá theo thứ tự cố định; bằng nhau theo nội dung, kể cả thứ tự", () => {
    expect(ruleSetContentJson({ rows: [] })).toBe('{"rows":[]}');
    expect(JSON.parse(ruleSetContentJson(V1.content))).toEqual({
      rows: [{ project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] }],
    });
    expect(sameRuleSetContent(V1.content, { rows: rows(["CORE-{so}"]) })).toBe(true);
    expect(sameRuleSetContent({ rows: rows(["A-{số}", "B-{số}"]) }, { rows: rows(["B-{số}", "A-{số}"]) })).toBe(false);
    expect(sameRuleSetContent({ rows: [] }, V1.content)).toBe(false);
  });

  it("chưa có phiên bản + baseVersion null → phiên bản 1; có + đúng gốc → kế tiếp; nội dung giống hệt → unchanged", () => {
    expect(ruleSetSaveDecision(null, null, { rows: [] })).toEqual({ kind: "append", version: 1 });
    expect(ruleSetSaveDecision(V1, 1, { rows: rows(["X-{số}"]) })).toEqual({ kind: "append", version: 2 });
    expect(ruleSetSaveDecision(V1, 1, { rows: rows(["CORE-{số}"]) })).toEqual({ kind: "unchanged", current: V1 });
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
    expect(snapshotOf(V1)).toEqual({ ruleSetId: 3, version: 1, savedAt: V1.savedAt, rows: V1.content.rows });
  });
});
