import { describe, expect, it } from "vitest";
import type { ProjectMappingDto } from "../../shared/project-mapping-dto.ts";
import { patternsForTicket } from "./line-project.ts";

const row = (project: string, over: Partial<ProjectMappingDto> = {}): ProjectMappingDto => ({
  project,
  kind: "B",
  defaultLogTicket: null,
  workTypeTickets: [],
  signals: { jiraPrefixes: [], repos: [], keywords: [] },
  referencePatterns: [`${project}#{số}`],
  ...over,
});
const prefixes = (...jiraPrefixes: string[]) => ({ jiraPrefixes, repos: [], keywords: [] });
const ROWS = [
  row("web", { defaultLogTicket: "WEB-12", workTypeTickets: [{ workType: "họp", ticket: "WEB-30" }], signals: prefixes("WEB") }),
  row("core", { kind: "A", signals: prefixes("core") }),
];

describe("patternsForTicket (191 B1, khớp projectsOfLine của server)", () => {
  it("khớp ticket mặc định và ticket theo loại việc, không phân biệt hoa thường", () => {
    expect(patternsForTicket(" web-12 ", ROWS)).toEqual({ project: "web", patterns: ["web#{số}"] });
    expect(patternsForTicket("WEB-30", ROWS)?.project).toBe("web");
  });

  it("tiền tố Jira chỉ tính cho dự án kiểu A", () => {
    expect(patternsForTicket("CORE-7", ROWS)?.project).toBe("core");
    expect(patternsForTicket("WEB-99", ROWS)).toBeNull();
  });

  it("ticket khớp trực tiếp thắng tiền tố", () => {
    const rows = [row("a", { kind: "A", signals: prefixes("X") }), row("b", { defaultLogTicket: "X-1" })];
    expect(patternsForTicket("X-1", rows)?.project).toBe("b");
  });

  it("không đoán khi không khớp, khớp nhiều dự án, dự án không có mẫu hay chưa đọc được bộ rule", () => {
    expect(patternsForTicket("XY-9", ROWS)).toBeNull();
    expect(patternsForTicket("", ROWS)).toBeNull();
    expect(patternsForTicket("X-1", [row("a", { defaultLogTicket: "X-1" }), row("b", { defaultLogTicket: "X-1" })])).toBeNull();
    expect(patternsForTicket("X-1", [row("a", { defaultLogTicket: "X-1", referencePatterns: [] })])).toBeNull();
    expect(patternsForTicket("WEB-12", null)).toBeNull();
  });
});
