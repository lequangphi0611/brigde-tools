import { describe, expect, it } from "vitest";
import type { IssueRelations, RelatedIssueRef } from "../../contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import type { ProjectIssueStamp } from "../../shared/ports/github-gateway.port.ts";
import {
  compareRelationScans,
  countNative,
  countTasklist,
  countTracked,
  fieldState,
  formatCostLine,
  formatSchemaLine,
  formatSubProbeLine,
  formatSubProbeResult,
  parseTasklistRefs,
  subProbeOutcome,
} from "./sub-issues.ts";

const HOST = "ghes.example.test";
const stamp = (nodeId: string, repo = "acme/web", number = 1, updatedAt = "2026-11-01T00:00:00Z"): ProjectIssueStamp => ({ nodeId, updatedAt, state: "OPEN", repo, number, url: "u", title: "t", status: null, assignees: null, relations: null });
const ref = (nodeId: string, repo = "acme/web", number = 1): RelatedIssueRef => ({ nodeId, repo, number });
const scanOf = (issues: ProjectIssueStamp[], relations: Record<string, IssueRelations>, errorPages = 0) => ({ issues, relations: new Map(Object.entries(relations)), errorPages });

describe("053 parseTasklistRefs (AC-5)", () => {
  const own = { repo: "acme/web", number: 1 };
  it("lấy #số, owner/repo#số, URL cùng host trên dòng task; bỏ host khác, dòng thường, chính nó, thiếu khoảng trắng; trùng tính một", () => {
    const body = [
      "- [ ] #12",
      "* [x] other/repo#3",
      `  + [X] https://${HOST}/a/b/issues/7 タイトル`,
      "- [ ] https://github.com/a/b/issues/8",
      "- [ ] #5 và #12",
      "#9 không phải dòng task",
      "- [ ] #1",
      "- [ ]#4",
      "1. [ ] ACME/Web#6",
      "- [ ] &#38; a#10 x/y#",
    ].join("\r\n");
    const { refs, tasklistBlock } = parseTasklistRefs(body, own, HOST);
    expect(refs).toEqual([
      { repo: "acme/web", number: 12, via: "hash", checked: false },
      { repo: "other/repo", number: 3, via: "repoHash", checked: true },
      { repo: "a/b", number: 7, via: "url", checked: true },
      { repo: "acme/web", number: 5, via: "hash", checked: false },
      { repo: "ACME/Web", number: 6, via: "repoHash", checked: false },
    ]);
    expect(tasklistBlock).toBe(false);
  });

  it("URL comment của issue vẫn là tham chiếu; khối ```[tasklist] được đếm", () => {
    const body = "```[tasklist]\n### Việc\n- [ ] https://ghes.example.test/acme/web/issues/3#issuecomment-1\n```";
    const { refs, tasklistBlock } = parseTasklistRefs(body, own, HOST);
    expect(refs).toEqual([{ repo: "acme/web", number: 3, via: "url", checked: false }]);
    expect(tasklistBlock).toBe(true);
    expect(parseTasklistRefs("", own, HOST)).toEqual({ refs: [], tasklistBlock: false });
  });
});

describe("053 đếm quan hệ (hàm thuần)", () => {
  it("countNative: trên/ngoài board, null, khác repo, cha ngoài board, lồng, bị cắt, summaryMismatch", () => {
    const issues = [stamp("A", "acme/web", 1), stamp("B", "acme/web", 2), stamp("C", "acme/web", 3)];
    const s = scanOf(
      issues,
      {
        A: { parent: ref("C"), subIssues: { total: 60, nodes: [ref("B"), ref("X", "acme/other", 9), null] }, subIssuesSummary: { total: 59, completed: 0 } },
        B: { parent: ref("A"), subIssues: { total: 0, nodes: [] }, subIssuesSummary: { total: 0, completed: 0 } },
        C: { parent: ref("P_off"), subIssues: { total: 1, nodes: [ref("A")] }, subIssuesSummary: { total: 1, completed: 1 } },
      },
      2,
    );
    expect(countNative(s, { parent: true, summary: true })).toEqual({
      issues: 3,
      parents: 2,
      total: 61,
      listed: 4,
      onBoard: 2,
      offBoard: 1,
      noAccess: 1,
      otherRepo: 1,
      max: 60,
      truncated: 1,
      errPages: 2,
      withParent: 3,
      parentOffBoard: 1,
      nested: 2,
      summaryMismatch: 1,
    });
    expect(countNative(s, { parent: false, summary: false })).toMatchObject({ withParent: null, parentOffBoard: null, nested: null, summaryMismatch: null });
  });

  it("countTracked: trackedIn null khi không có field", () => {
    const s = scanOf([stamp("A"), stamp("B")], { A: { trackedIssues: { total: 2, nodes: [ref("B"), ref("Z", "x/y", 4)] }, trackedInTotal: 0 }, B: { trackedIssues: { total: 0, nodes: [] }, trackedInTotal: 1 } });
    expect(countTracked(s, { trackedIn: true })).toMatchObject({ parents: 1, total: 2, onBoard: 1, offBoard: 1, otherRepo: 1, trackedIn: 1, max: 2 });
    expect(countTracked(s, { trackedIn: false }).trackedIn).toBeNull();
  });

  it("countTasklist: trên/ngoài board theo repo#số, khác repo, dạng viết, checked, alsoNative (null khi không có native)", () => {
    const issues = [stamp("A", "acme/web", 1), stamp("B", "acme/web", 2), stamp("C", "acme/api", 5)];
    const bodies = scanOf(issues, { A: { body: "- [ ] #2\n- [x] acme/api#5\n- [ ] #99" }, B: { body: "```[tasklist]\n```" }, C: { body: `- [ ] https://${HOST}/acme/web/issues/1` } }, 0);
    const native = scanOf(issues, { A: { subIssues: { total: 1, nodes: [ref("B", "acme/web", 2)] } } });
    expect(countTasklist(bodies, HOST, native)).toEqual({
      issues: 3,
      parents: 2,
      refs: 4,
      refOnBoard: 3,
      refOffBoard: 1,
      refOtherRepo: 2,
      viaHash: 2,
      viaRepoHash: 1,
      viaUrl: 1,
      checked: 1,
      maxRefs: 3,
      tasklistBlocks: 1,
      alsoNative: 1,
    });
    expect(countTasklist(bodies, HOST, null).alsoNative).toBeNull();
  });

  it("formatSchemaLine / fieldState / formatCostLine", () => {
    const schema = { issueFields: new Map([["subIssues", false], ["trackedIssues", true]]), mutationFields: new Map<string, boolean>() };
    expect(fieldState(schema.issueFields, "trackedIssues")).toBe("deprecated");
    expect(formatSchemaLine(schema)).toBe("github-check SUBISSUES SCHEMA subIssues=yes parent=no subIssuesSummary=no trackedIssues=deprecated trackedInIssues=no addSubIssue=no");
    expect(formatCostLine({ rel: "tracked", runs: 1, scanMs: 10, scanMsRel: 15, ratio: "1.50", pages: 1, pagesRel: 1 })).toBe("github-check SUBISSUES COST OK rel=tracked runs=1 scanMs=10 scanMsRel=15 ratio=1.50 pages=1 pagesRel=1");
  });
});

describe("053 bước tay: so hai lần quét (AC-13 phần thuần)", () => {
  it("cha đổi tập con, con đổi parent, đẩy mốc / không đẩy / thay đổi xen vào; thứ tự con không tính", () => {
    const t1 = "2026-11-01T00:00:00Z";
    const t2 = "2026-11-02T00:00:00Z";
    const before = scanOf([stamp("A", "r/r", 1, t1), stamp("B", "r/r", 2, t1), stamp("C", "r/r", 3, t1), stamp("D", "r/r", 4, t1)], {
      A: { parent: null, subIssues: { total: 0, nodes: [] } },
      B: { parent: null, subIssues: { total: 2, nodes: [ref("X"), ref("Y")] } },
      C: { parent: null, subIssues: { total: 0, nodes: [] } },
      D: { parent: null, subIssues: { total: 0, nodes: [] } },
    });
    const after = scanOf([stamp("A", "r/r", 1, t2), stamp("B", "r/r", 2, t1), stamp("C", "r/r", 3, t1), stamp("D", "r/r", 4, t2), stamp("E", "r/r", 5, t2)], {
      A: { parent: null, subIssues: { total: 1, nodes: [ref("C")] } },
      B: { parent: null, subIssues: { total: 2, nodes: [ref("Y"), ref("X")] } },
      C: { parent: ref("A"), subIssues: { total: 0, nodes: [] } },
      D: { parent: null, subIssues: { total: 0, nodes: [] } },
    });
    const c = compareRelationScans(before, after);
    expect(c).toEqual({ issues: 5, parentChanged: 1, bumped: 1, notBumped: 0, childChanged: 1, childBumped: 0, childNotBumped: 1, bumpedOther: 1 });
    expect(formatSubProbeLine("add", c)).toBe("github-check SUBPROBE step=add issues=5 parentChanged=1 bumped=1 notBumped=0 childChanged=1 childBumped=0 childNotBumped=1 bumpedOther=1");
    expect(formatSubProbeResult(c, compareRelationScans(after, after))).toBe("github-check SUBPROBE RESULT add=bumped remove=no_change childAdd=not_bumped childRemove=no_change");
    expect([subProbeOutcome(0, 0, 0), subProbeOutcome(2, 1, 1), subProbeOutcome(1, 0, 1), subProbeOutcome(1, 1, 0)]).toEqual(["no_change", "mixed", "not_bumped", "bumped"]);
  });
});
