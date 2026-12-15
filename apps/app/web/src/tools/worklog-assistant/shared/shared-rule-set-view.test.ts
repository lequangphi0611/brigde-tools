import { describe, expect, it } from "vitest";
import type { ProjectMappingDto } from "./project-mapping-dto.ts";
import { parseSharedRuleSet, parseSharedRuleSetSummary } from "./shared-rule-set-dto.ts";
import { sharedRowView, viewCopy } from "./shared-rule-set-view.ts";

const SAO_MAI: ProjectMappingDto = {
  project: "Sao Mai",
  kind: "B",
  defaultLogTicket: "SMLOG-1",
  workTypeTickets: [
    { workType: "họp", ticket: "SMLOG-2" },
    { workType: "review", ticket: "SMLOG-3" },
  ],
  signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web", "sao-mai/api"], keywords: [] },
  referencePatterns: ["sao-mai/{tên}#{số}"],
};

describe("100 sharedRowView", () => {
  it("tiêu đề, kiểu, ticket, loại việc nối ', ', dấu hiệu theo nhóm (bỏ nhóm rỗng), mẫu", () => {
    expect(sharedRowView(SAO_MAI, 0)).toEqual({
      title: "Dự án 1 · Sao Mai",
      kind: "B — log vào ticket cố định của dự án",
      defaultTicket: "SMLOG-1",
      workTypes: "họp: SMLOG-2, review: SMLOG-3",
      signals: ["Tiền tố Jira: SM", "Repo: sao-mai/web, sao-mai/api"],
      patterns: ["sao-mai/{tên}#{số}"],
    });
  });

  it("ô trống → null / []; kiểu A", () => {
    const core: ProjectMappingDto = { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: ["core"] }, referencePatterns: ["CORE-{số}"] };
    expect(sharedRowView(core, 1)).toEqual({ title: "Dự án 2 · Core API", kind: "A — log trên chính ticket đang làm", defaultTicket: null, workTypes: null, signals: ["Từ khoá: core"], patterns: ["CORE-{số}"] });
  });

  it("copy cố định", () => {
    expect(viewCopy.owner("mai")).toBe("Người share: mai");
    expect(viewCopy.projects(2)).toBe("Bảng dự án (2 dự án)");
    expect(viewCopy.version(3)).toBe("Phiên bản 3");
  });
});

describe("100 parseSharedRuleSet", () => {
  const summary = { id: 5, name: "Bộ rule 1", ownerName: "mai", version: 2, sharedAt: "2026-12-11T03:00:00.000Z", projectCount: 1 };
  it("đúng dạng → DTO; thiếu/sai khoá → null", () => {
    expect(parseSharedRuleSetSummary(summary)).toEqual(summary);
    expect(parseSharedRuleSet({ ...summary, rows: [SAO_MAI], instruction: "x" })).toEqual({ ...summary, rows: [SAO_MAI], instruction: "x" });
    expect(parseSharedRuleSetSummary({ ...summary, version: 0 })).toBeNull();
    expect(parseSharedRuleSetSummary({ ...summary, sharedAt: "x" })).toBeNull();
    expect(parseSharedRuleSet({ ...summary, rows: [{ ...SAO_MAI, kind: "C" }], instruction: "" })).toBeNull();
    expect(parseSharedRuleSet({ ...summary, rows: [] })).toBeNull();
  });
});
