import { describe, expect, it } from "vitest";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { isIssueInScope, scopedBoardOf, seesReadState } from "./issue-scope.ts";

const only = (...ids: string[]): ProjectScope => ({ kind: "only", projectIds: new Set(ids) });
const all: ProjectScope = { kind: "all" };
const b = (projectId: string, onBoard = true, projectActive = true) => ({ projectId, onBoard, projectActive });

describe("031 AC-1 isIssueInScope", () => {
  it("all: luôn true", () => {
    expect(isIssueInScope([], all)).toBe(true);
    expect(isIssueInScope([b("org:fake/2", false)], all)).toBe(true);
    expect(isIssueInScope([b("org:fake/2", true, false)], all)).toBe(true);
  });
  it("only: onBoard + đang theo dõi + trong phạm vi", () => {
    const s = only("org:fake/2");
    expect(isIssueInScope([b("org:fake/2")], s)).toBe(true);
    expect(isIssueInScope([b("org:fake/2", false)], s)).toBe(false);
    expect(isIssueInScope([b("org:fake/2", true, false)], s)).toBe(false);
    expect(isIssueInScope([b("org:fake/1")], s)).toBe(false);
    expect(isIssueInScope([b("org:fake/1"), b("org:fake/2")], s)).toBe(true);
    expect(isIssueInScope([], s)).toBe(false);
  });
});

describe("031 scopedBoardOf / seesReadState", () => {
  it("scopedBoardOf: board đầu tiên (theo seq) thoả điều kiện", () => {
    const s = only("org:fake/2", "org:fake/3");
    expect(scopedBoardOf([b("org:fake/1"), b("org:fake/3"), b("org:fake/2")], s)?.projectId).toBe("org:fake/3");
    expect(scopedBoardOf([b("org:fake/2", false), b("org:fake/3", true, false), b("org:fake/1")], s)).toBeUndefined();
    expect(scopedBoardOf([], s)).toBeUndefined();
  });
  it("seesReadState: chỉ all", () => {
    expect(seesReadState(all)).toBe(true);
    expect(seesReadState(only("org:fake/2"))).toBe(false);
  });
});
