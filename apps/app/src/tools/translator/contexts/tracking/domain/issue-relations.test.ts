import { describe, expect, it } from "vitest";
import { sameRelations, type IssueRelations, type RelatedIssueRef } from "./issue-relations.ts";

const ref = (nodeId: string, over: Partial<RelatedIssueRef> = {}): RelatedIssueRef => ({
  nodeId,
  repo: "fake/repo",
  number: 1,
  url: "https://ghes/fake/repo/issues/1",
  title: "課題",
  state: "OPEN",
  ...over,
});
const rel = (over: Partial<IssueRelations> = {}): IssueRelations => ({ parent: ref("P"), subIssues: { total: 3, nodes: [ref("A"), null, ref("B")] }, ...over });

describe("054a AC-10 sameRelations", () => {
  it("chưa lưu → khác; giống hệt (kể cả null) → giống", () => {
    expect(sameRelations(undefined, rel())).toBe(false);
    expect(sameRelations(rel(), rel())).toBe(true);
    expect(sameRelations(rel({ parent: null, subIssues: { total: 0, nodes: [] } }), rel({ parent: null, subIssues: { total: 0, nodes: [] } }))).toBe(true);
  });

  it("đổi bất kỳ trường nào → khác: thứ tự, title con, state con, null ↔ con, cha (có/không, trường), total, độ dài", () => {
    const cases: IssueRelations[] = [
      rel({ subIssues: { total: 3, nodes: [ref("B"), null, ref("A")] } }),
      rel({ subIssues: { total: 3, nodes: [ref("A", { title: "新" }), null, ref("B")] } }),
      rel({ subIssues: { total: 3, nodes: [ref("A", { state: "CLOSED" }), null, ref("B")] } }),
      rel({ subIssues: { total: 3, nodes: [ref("A"), ref("C"), ref("B")] } }),
      rel({ subIssues: { total: 3, nodes: [ref("A", { repo: "fake/other" }), null, ref("B")] } }),
      rel({ subIssues: { total: 3, nodes: [ref("A", { number: 2 }), null, ref("B")] } }),
      rel({ subIssues: { total: 3, nodes: [ref("A", { url: "u2" }), null, ref("B")] } }),
      rel({ parent: null }),
      rel({ parent: ref("Q") }),
      rel({ parent: ref("P", { title: "親" }) }),
      rel({ subIssues: { total: 4, nodes: [ref("A"), null, ref("B")] } }),
      rel({ subIssues: { total: 3, nodes: [ref("A"), null] } }),
    ];
    for (const next of cases) expect(sameRelations(rel(), next), JSON.stringify(next)).toBe(false);
    expect(sameRelations(rel({ parent: null }), rel())).toBe(false);
  });
});
