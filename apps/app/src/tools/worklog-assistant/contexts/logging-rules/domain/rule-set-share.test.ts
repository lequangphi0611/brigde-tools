import { describe, expect, it } from "vitest";
import { parseProjectMappings, type ProjectMapping } from "./project-mapping.ts";
import { copiedContentOf, shareDecision, sharedRuleSetOf, sharedRuleSetSummaryOf, shareOutdated, type RuleSetShare } from "./rule-set-share.ts";
import { ruleSetContentJson, type RuleSetContent } from "./rule-set.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:30:00.000Z";
const rows = (() => {
  const r = parseProjectMappings([
    { project: "Sao Mai", kind: "B", defaultLogTicket: "SMLOG-1", workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }], signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] }, referencePatterns: ["sao-mai/{tên}#{số}"] },
    { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] },
  ]);
  if (!r.ok) throw new Error("rows");
  return r.rows;
})();
const CONTENT: RuleSetContent = { rows, instruction: "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp" };
const SHARE: RuleSetShare = { ruleSetId: 7, version: 2, name: "Bộ rule 1", sharedAt: T0 };

describe("100 rule-set-share (D-3, D-4, AC-9)", () => {
  it("shareDecision: bộ chưa có phiên bản → conflict null; version khác hiện hành → conflict kèm hiện hành", () => {
    expect(shareDecision(null, 1, "Bộ phụ", null)).toEqual({ kind: "conflict", current: null });
    const current = { version: 3, savedAt: T1 };
    expect(shareDecision(current, 2, "Bộ rule 1", SHARE)).toEqual({ kind: "conflict", current });
    expect(shareDecision(current, 4, "Bộ rule 1", null)).toEqual({ kind: "conflict", current });
  });

  it("shareDecision: cùng phiên bản và tên đã share → unchanged (sharedAt giữ); chưa share, phiên bản mới hơn hoặc tên khác → upsert", () => {
    const v2 = { version: 2, savedAt: T0 };
    expect(shareDecision(v2, 2, "Bộ rule 1", SHARE)).toEqual({ kind: "unchanged", share: SHARE });
    expect(shareDecision(v2, 2, "Bộ rule 1", null)).toEqual({ kind: "upsert", version: 2, name: "Bộ rule 1" });
    expect(shareDecision(v2, 2, "Sao Mai", SHARE)).toEqual({ kind: "upsert", version: 2, name: "Sao Mai" });
    expect(shareDecision({ version: 3, savedAt: T1 }, 3, "Bộ rule 1", SHARE)).toEqual({ kind: "upsert", version: 3, name: "Bộ rule 1" });
  });

  it("shareOutdated: đúng khi phiên bản hiện hành mới hơn hoặc tên khác", () => {
    expect(shareOutdated(SHARE, { version: 2, savedAt: T0 }, "Bộ rule 1")).toBe(false);
    expect(shareOutdated(SHARE, { version: 3, savedAt: T1 }, "Bộ rule 1")).toBe(true);
    expect(shareOutdated(SHARE, { version: 2, savedAt: T0 }, "Sao Mai")).toBe(true);
    expect(shareOutdated(SHARE, { version: 3, savedAt: T1 }, "Sao Mai")).toBe(true);
    expect(shareOutdated(SHARE, null, "Bộ rule 1")).toBe(false);
  });

  it("sharedRuleSetOf / sharedRuleSetSummaryOf: đúng các khoá cho người xem, không có chủ hay savedAt", () => {
    const view = sharedRuleSetOf(SHARE, "mai", CONTENT);
    expect(view).toEqual({ id: 7, name: "Bộ rule 1", ownerName: "mai", version: 2, sharedAt: T0, projectCount: 2, rows, instruction: CONTENT.instruction });
    expect(Object.keys(view).sort()).toEqual(["id", "instruction", "name", "ownerName", "projectCount", "rows", "sharedAt", "version"]);
    expect(Object.keys(sharedRuleSetSummaryOf(SHARE, "mai", CONTENT)).sort()).toEqual(["id", "name", "ownerName", "projectCount", "sharedAt", "version"]);
  });

  it("copiedContentOf: nội dung hợp lệ → chuẩn hoá lại, JSON chuẩn bằng hệt phiên bản ghim", () => {
    const copied = copiedContentOf(CONTENT);
    expect(copied).not.toBeNull();
    expect(ruleSetContentJson(copied!)).toBe(ruleSetContentJson(CONTENT));
    expect(ruleSetContentJson(copiedContentOf({ rows: [], instruction: "" })!)).toBe('{"rows":[]}');
  });

  it("copiedContentOf: nội dung không qua luật hiện hành (kiểu B thiếu ticket, quá 50 dự án, instruction quá dài) → null", () => {
    const bad = { ...rows[0]!, defaultLogTicket: null } as ProjectMapping;
    expect(copiedContentOf({ rows: [bad], instruction: "" })).toBeNull();
    const many = Array.from({ length: 51 }, (_, i) => ({ ...rows[1]!, project: `P${i}` }) as ProjectMapping);
    expect(copiedContentOf({ rows: many, instruction: "" })).toBeNull();
    expect(copiedContentOf({ rows, instruction: "x".repeat(4001) })).toBeNull();
  });
});
