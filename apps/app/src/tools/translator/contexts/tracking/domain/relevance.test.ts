import { describe, expect, it } from "vitest";
import { autoInterestSourceAt, interestOf, relevanceFor, type RelevanceContent } from "./relevance.ts";

const T1 = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-01T04:00:00.000Z";
const content = (over: Partial<RelevanceContent>): RelevanceContent => ({
  kind: "comment",
  author: "tanaka",
  mentions: [],
  ghCreatedAt: T1,
  ghUpdatedAt: T1,
  ...over,
});
const KEY = "fake-user";

describe("105 AC-2 relevanceFor, interestOf", () => {
  it("assigned (không phân biệt hoa thường)", () => {
    expect(relevanceFor({ assignees: ["Fake-User"], contents: [] }, KEY)).toEqual({ relevant: true, reasons: ["assigned"] });
  });

  it("mention trong comment hoặc body → mentioned", () => {
    expect(relevanceFor({ assignees: [], contents: [content({ mentions: [KEY] })] }, KEY)).toEqual({ relevant: true, reasons: ["mentioned"] });
    expect(relevanceFor({ assignees: [], contents: [content({ kind: "body", author: null, ghCreatedAt: null, mentions: [KEY] })] }, KEY)).toEqual({
      relevant: true,
      reasons: ["mentioned"],
    });
  });

  it("comment của tôi → commented; cả ba theo thứ tự cố định", () => {
    expect(relevanceFor({ assignees: [], contents: [content({ author: "FAKE-USER" })] }, KEY)).toEqual({ relevant: true, reasons: ["commented"] });
    expect(
      relevanceFor({ assignees: ["fake-user"], contents: [content({ author: "fake-user" }), content({ kind: "body", author: null, mentions: [KEY] })] }, KEY),
    ).toEqual({ relevant: true, reasons: ["assigned", "mentioned", "commented"] });
  });

  it("title, tác giả issue, mention team, không gì → không liên quan", () => {
    const none = { relevant: false, reasons: [] };
    expect(relevanceFor({ assignees: [], contents: [content({ kind: "title", author: null, ghCreatedAt: null, mentions: [KEY] })] }, KEY)).toEqual(none);
    expect(relevanceFor({ assignees: [], contents: [content({ kind: "body", author: "fake-user", ghCreatedAt: null })] }, KEY)).toEqual(none);
    expect(relevanceFor({ assignees: [], contents: [content({ mentions: [] })] }, KEY)).toEqual(none);
    expect(relevanceFor({ assignees: ["dn-github"], contents: [] }, KEY)).toEqual(none);
  });

  it("interestOf: nguồn tự bật → true, không có → false; bản ghi tay (106) mới nhất thắng", () => {
    expect(interestOf({ autoSourceAt: T1, manual: null })).toBe(true);
    expect(interestOf({ autoSourceAt: null, manual: null })).toBe(false);
    expect(interestOf({ autoSourceAt: T1, manual: { state: "off", at: T2 } })).toBe(false);
    expect(interestOf({ autoSourceAt: T2, manual: { state: "off", at: T1 } })).toBe(true);
    expect(interestOf({ autoSourceAt: null, manual: { state: "on", at: T1 } })).toBe(true);
  });

  it("autoInterestSourceAt: mention dùng ghUpdatedAt, comment của tôi dùng ghCreatedAt, lấy mới nhất", () => {
    const contents = [content({ mentions: [KEY], ghUpdatedAt: T1 }), content({ author: KEY, ghCreatedAt: T2, ghUpdatedAt: T2 })];
    expect(autoInterestSourceAt(contents, KEY)).toBe(T2);
    expect(autoInterestSourceAt([], KEY)).toBeNull();
  });
});
