import { describe, expect, it } from "vitest";
import type { AssigneeSet } from "../domain/assignee-change.ts";
import type { ManualInterest, RelevanceContent } from "../domain/relevance.ts";
import { keepRelevant, relevanceReasonsOf } from "./relevant-issues.ts";

const item = (id: string, assignees: string[] | null = null) => ({ issue: { id, assignees } });
const mention = (login: string): RelevanceContent => ({ kind: "body", author: null, mentions: [login], ghCreatedAt: null, ghUpdatedAt: "2026-12-15T00:00:00Z" });

const V1 = "user:1";

function repo(sets: Record<string, AssigneeSet>, contents: Record<string, RelevanceContent[]>, manual: Record<string, Record<string, ManualInterest>> = {}) {
  const contentCalls: string[][] = [];
  const manualCalls: string[] = [];
  return {
    contentCalls,
    manualCalls,
    getManualInterests: (viewer: string, ids: readonly string[]) => {
      manualCalls.push(viewer);
      const own = manual[viewer] ?? {};
      return new Map(ids.flatMap((id) => (own[id] ? [[id, own[id]] as const] : [])));
    },
    getAssigneeSets: (ids: readonly string[]) => new Map(ids.flatMap((id) => (sets[id] ? [[id, sets[id]] as const] : []))),
    listRelevanceContents: (ids: readonly string[]) => {
      contentCalls.push([...ids]);
      return new Map(ids.flatMap((id) => (contents[id] ? [[id, contents[id]] as const] : [])));
    },
  };
}

describe("105 keepRelevant", () => {
  it("chưa khớp: giữ nguyên, không đọc gì", () => {
    const r = repo({}, {});
    expect(keepRelevant(r, V1, [item("A")], null).map((u) => u.issue.id)).toEqual(["A"]);
    expect(r.contentCalls).toEqual([]);
  });

  it("chỉ đọc siêu dữ liệu content của issue chưa liên quan theo assign; kết quả theo thứ tự đầu vào", () => {
    const r = repo({ A: { logins: ["Me"], total: 1 }, B: { logins: ["x"], total: 1 } }, { B: [mention("me")], C: [mention("x")], D: [mention("me")] });
    const kept = keepRelevant(r, V1, [item("A"), item("B"), item("C", ["ME"]), item("D"), item("E")], "me");
    expect(kept.map((u) => u.issue.id)).toEqual(["A", "B", "C", "D"]);
    expect(r.contentCalls).toEqual([["B", "D", "E"]]);
  });

  it("mọi issue liên quan theo assign: không đọc content", () => {
    const r = repo({ A: { logins: ["me"], total: 1 } }, {});
    expect(keepRelevant(r, V1, [item("A"), item("B", ["Me"])], "ME").map((u) => u.issue.id)).toEqual(["A", "B"]);
    expect(r.contentCalls).toEqual([]);
  });
});

describe("109 relevanceReasonsOf", () => {
  it("chưa khớp: null, không đọc gì", () => {
    const r = repo({}, {});
    expect(relevanceReasonsOf(r, V1, [{ id: "A", assignees: null }], null)).toBeNull();
    expect(r.contentCalls).toEqual([]);
  });

  it("đã khớp: lý do theo thứ tự ưu tiên; đọc content của mọi issue trong một lời gọi (cả issue đang assign)", () => {
    const r = repo({ A: { logins: ["Me"], total: 1 } }, { A: [mention("me")], B: [mention("me")], C: [mention("x")] });
    const reasons = relevanceReasonsOf(r, V1, [{ id: "A", assignees: null }, { id: "B", assignees: null }, { id: "C", assignees: ["ME"] }, { id: "D", assignees: null }], "Me");
    expect(Object.fromEntries(reasons ?? [])).toEqual({ A: ["assigned", "mentioned"], B: ["mentioned"], C: ["assigned"], D: [] });
    expect(r.contentCalls).toEqual([["A", "B", "C", "D"]]);
  });

  it("đã khớp, không có issue: map rỗng, không đọc content", () => {
    const r = repo({}, {});
    expect(relevanceReasonsOf(r, V1, [], "me")).toEqual(new Map());
    expect(r.contentCalls).toEqual([]);
  });
});

describe("106 AC-5 keepRelevant, relevanceReasonsOf với bản ghi Quan tâm tay của người xem", () => {
  const AT = "2026-12-15T00:00:00Z";
  const LATER = "2026-12-15T01:00:00Z";
  const manual = { [V1]: { B: { state: "on", at: AT }, C: { state: "off", at: LATER }, D: { state: "off", at: AT } } } as const;
  const contents = { C: [mention("me")], D: [{ ...mention("me"), ghUpdatedAt: LATER }] };

  it("on → liên quan không cần đọc content; off sau nguồn → gỡ; nguồn mới hơn hẳn off → giữ", () => {
    const r = repo({ A: { logins: ["me"], total: 1 } }, contents, manual);
    expect(keepRelevant(r, V1, [item("A"), item("B"), item("C"), item("D"), item("E")], "me").map((u) => u.issue.id)).toEqual(["A", "B", "D"]);
    expect(r.contentCalls).toEqual([["C", "D", "E"]]);
    expect(r.manualCalls).toEqual([V1]);
  });

  it("bản ghi của người khác không ảnh hưởng", () => {
    const r = repo({}, contents, manual);
    expect(keepRelevant(r, "user:2", [item("B"), item("C"), item("D")], "me").map((u) => u.issue.id)).toEqual(["C", "D"]);
  });

  it("chưa khớp: không đọc bản ghi tay", () => {
    const r = repo({}, {}, manual);
    expect(keepRelevant(r, V1, [item("B")], null).map((u) => u.issue.id)).toEqual(["B"]);
    expect(relevanceReasonsOf(r, V1, [{ id: "B", assignees: null }], null)).toBeNull();
    expect(r.manualCalls).toEqual([]);
  });

  it("lý do theo bản ghi tay", () => {
    const r = repo({ A: { logins: ["me"], total: 1 } }, contents, manual);
    const reasons = relevanceReasonsOf(r, V1, ["A", "B", "C", "D"].map((id) => ({ id, assignees: null })), "me");
    expect(Object.fromEntries(reasons ?? [])).toEqual({ A: ["assigned"], B: ["interested"], C: [], D: ["mentioned"] });
  });
});
