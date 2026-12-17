import { describe, expect, it } from "vitest";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { relatedIssueVisibility, type RelatedIssueVisibilityInput } from "./related-issue-visibility.ts";

const ALL: ProjectScope = { kind: "all" };
const ONLY_P1: ProjectScope = { kind: "only", projectIds: new Set(["p1"]) };
const board = (projectId: string, over: { onBoard?: boolean; projectActive?: boolean } = {}) => ({ projectId, onBoard: true, projectActive: true, ...over });
const v = (over: Partial<RelatedIssueVisibilityInput>) =>
  relatedIssueVisibility({ stored: true, boards: [board("p1")], scope: ONLY_P1, repo: "fake/repo", viewedRepo: "fake/repo", ...over });

describe("054a AC-12 relatedIssueVisibility", () => {
  it("issue của app trong phạm vi → in_app; phạm vi all luôn in_app khi có hàng issue (kể cả đã rời mọi board)", () => {
    expect(v({})).toBe("in_app");
    expect(v({ scope: ALL, boards: [board("p2")] })).toBe("in_app");
    expect(v({ scope: ALL, boards: [] })).toBe("in_app");
    expect(v({ scope: ALL, boards: [board("p1", { onBoard: false })] })).toBe("in_app");
  });

  it("member: issue trên board đang theo dõi ngoài phạm vi → hidden (kể cả khác repo hay cùng repo)", () => {
    expect(v({ boards: [board("p2")] })).toBe("hidden");
    expect(v({ boards: [board("p2")], repo: "fake/other" })).toBe("hidden");
  });

  it("member: board trong phạm vi đã bỏ / issue rời board đó → không còn trong phạm vi; còn board khác đang theo dõi → hidden", () => {
    expect(v({ boards: [board("p1", { projectActive: false }), board("p2")] })).toBe("hidden");
    expect(v({ boards: [board("p1", { onBoard: false }), board("p2")] })).toBe("hidden");
  });

  it("ngoài board (không có hàng issue, hoặc có nhưng không nằm trên board đang theo dõi nào): admin luôn off_board", () => {
    expect(v({ scope: ALL, stored: false, boards: [], repo: "fake/other" })).toBe("off_board");
    expect(v({ scope: ALL, stored: false, boards: [], viewedRepo: null })).toBe("off_board");
  });

  it("ngoài board với member: cùng repo (không phân biệt hoa thường) → off_board; khác repo hoặc chưa biết repo đang xem → hidden", () => {
    expect(v({ stored: false, boards: [] })).toBe("off_board");
    expect(v({ stored: false, boards: [], repo: "Fake/Repo" })).toBe("off_board");
    expect(v({ stored: false, boards: [], repo: "fake/other" })).toBe("hidden");
    expect(v({ stored: false, boards: [], viewedRepo: null })).toBe("hidden");
    expect(v({ boards: [board("p1", { onBoard: false })] })).toBe("off_board");
    expect(v({ boards: [board("p2", { projectActive: false })], repo: "fake/other" })).toBe("hidden");
  });
});
