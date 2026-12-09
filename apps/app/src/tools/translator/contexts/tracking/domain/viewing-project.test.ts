import { describe, expect, it } from "vitest";
import { resolveViewingProject, viewableProjects } from "./viewing-project.ts";

const P1 = { id: "org:a/1", seq: 1 };
const P2 = { id: "org:a/2", seq: 2 };

describe("048 AC-1 resolveViewingProject", () => {
  it("chọn P2 trong [P1, P2] → P2", () => expect(resolveViewingProject(P2.id, [P1, P2])).toBe(P2));
  it("chưa chọn → seq nhỏ nhất, không phụ thuộc thứ tự mảng", () => {
    expect(resolveViewingProject(null, [P2, P1])).toBe(P1);
    expect(resolveViewingProject(null, [P1, P2])).toBe(P1);
  });
  it("lựa chọn không nằm trong viewable → seq nhỏ nhất", () => expect(resolveViewingProject("org:a/3", [P2, P1])).toBe(P1));
  it("viewable rỗng → null kể cả có lựa chọn", () => {
    expect(resolveViewingProject(P1.id, [])).toBeNull();
    expect(resolveViewingProject(null, [])).toBeNull();
  });
  it("chỉ còn P2, chưa chọn → P2", () => expect(resolveViewingProject(null, [P2])).toBe(P2));
});

describe("031 AC-1 viewableProjects", () => {
  const active = [P1, P2];
  const only = (...ids: string[]) => ({ kind: "only" as const, projectIds: new Set(ids) });
  it("all → cả hai", () => expect(viewableProjects(active, { kind: "all" })).toEqual([P1, P2]));
  it("only {P2} → [P2]", () => expect(viewableProjects(active, only(P2.id))).toEqual([P2]));
  it("only {} và only {ngoài} → []", () => {
    expect(viewableProjects(active, only())).toEqual([]);
    expect(viewableProjects(active, only("org:fake/9"))).toEqual([]);
  });
});
