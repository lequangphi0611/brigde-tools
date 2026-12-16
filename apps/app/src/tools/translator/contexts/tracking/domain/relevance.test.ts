import { describe, expect, it } from "vitest";
import {
  autoInterestSourceAt,
  interestOf,
  interestOn,
  primaryReason,
  RELEVANCE_REASONS,
  relevanceFor,
  type ManualInterest,
  type RelevanceContent,
} from "./relevance.ts";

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

describe("109 AC-1 lý do và thứ tự ưu tiên", () => {
  const otherMentionsMe = content({ author: "dong-nghiep", mentions: [KEY] });

  it("assigned; assigned + mention của người khác → lý do chính assigned", () => {
    expect(relevanceFor({ assignees: ["Fake-User"], contents: [] }, KEY).reasons).toEqual(["assigned"]);
    const r = relevanceFor({ assignees: ["fake-user"], contents: [otherMentionsMe] }, KEY);
    expect(r).toEqual({ relevant: true, reasons: ["assigned", "mentioned"] });
    expect(primaryReason(r.reasons)).toBe("assigned");
  });

  it("tự mention trong comment của mình → mentioned, commented; lý do chính mentioned", () => {
    const r = relevanceFor({ assignees: [], contents: [content({ author: "FAKE-USER", mentions: [KEY] })] }, KEY);
    expect(r.reasons).toEqual(["mentioned", "commented"]);
    expect(primaryReason(r.reasons)).toBe("mentioned");
  });

  it("cả ba nguồn → assigned, mentioned, commented", () => {
    expect(relevanceFor({ assignees: ["fake-user"], contents: [otherMentionsMe, content({ author: KEY })] }, KEY).reasons).toEqual([
      "assigned",
      "mentioned",
      "commented",
    ]);
  });

  it("không nguồn nào (tác giả issue, mention trong title, @acme/team) → không liên quan, primaryReason null", () => {
    const r = relevanceFor(
      {
        assignees: [],
        contents: [
          content({ kind: "body", author: KEY, ghCreatedAt: null, mentions: [] }),
          content({ kind: "title", author: null, ghCreatedAt: null, mentions: [KEY] }),
          content({ mentions: ["acme/team"] }),
        ],
      },
      KEY,
    );
    expect(r).toEqual({ relevant: false, reasons: [] });
    expect(primaryReason(r.reasons)).toBeNull();
  });

  it("primaryReason theo thứ tự ưu tiên, không theo thứ tự đầu vào", () => {
    expect(primaryReason(["interested", "commented"])).toBe("commented");
    expect(primaryReason(["interested"])).toBe("interested");
    expect(primaryReason([])).toBeNull();
  });

  it("manualInterest null hoặc vắng cho cùng kết quả (như 105)", () => {
    const input = { assignees: ["fake-user"], contents: [otherMentionsMe, content({ author: KEY })] };
    expect(relevanceFor({ ...input, manualInterest: null }, KEY)).toEqual(relevanceFor(input, KEY));
  });
});

describe("109 AC-2 Quan tâm tay (chỗ sẵn cho 106)", () => {
  const T0 = "2026-12-01T03:30:00.000Z"; // T1 < T0 < T2
  const T3 = "2026-12-01T05:00:00.000Z";
  const mentionT1 = content({ author: "dong-nghiep", mentions: [KEY], ghCreatedAt: T1, ghUpdatedAt: T1 });
  const mineT2 = content({ author: KEY, ghCreatedAt: T2, ghUpdatedAt: T2 });
  const both = [mentionT1, mineT2];

  it("Bỏ quan tâm sau mọi nguồn → không liên quan", () => {
    expect(relevanceFor({ assignees: [], contents: both, manualInterest: { state: "off", at: T3 } }, KEY)).toEqual({ relevant: false, reasons: [] });
  });

  it("Bỏ quan tâm giữa hai nguồn → chỉ nguồn mới hơn", () => {
    expect(relevanceFor({ assignees: [], contents: both, manualInterest: { state: "off", at: T0 } }, KEY)).toEqual({ relevant: true, reasons: ["commented"] });
  });

  it("Bỏ quan tâm không gỡ assigned", () => {
    expect(relevanceFor({ assignees: ["fake-user"], contents: both, manualInterest: { state: "off", at: T3 } }, KEY).reasons).toEqual(["assigned"]);
  });

  it("Quan tâm tay không nguồn → interested; có nguồn → giữ mọi nguồn, interested cuối", () => {
    expect(relevanceFor({ assignees: [], contents: [], manualInterest: { state: "on", at: T3 } }, KEY)).toEqual({ relevant: true, reasons: ["interested"] });
    expect(relevanceFor({ assignees: [], contents: both, manualInterest: { state: "on", at: T0 } }, KEY).reasons).toEqual([
      "mentioned",
      "commented",
      "interested",
    ]);
  });

  it("bảng ca: relevant = reasons không rỗng = assigned ∨ interestOf({ autoSourceAt, manual })", () => {
    const BEFORE = "2026-12-01T02:00:00.000Z";
    const manuals: (ManualInterest | null)[] = [null];
    for (const state of ["on", "off"] as const) for (const at of [BEFORE, T0, T1, T2, T3]) manuals.push({ state, at });
    let cases = 0;
    for (const assigned of [false, true])
      for (const withMention of [false, true])
        for (const withMine of [false, true])
          for (const manualInterest of manuals) {
            const contents = [...(withMention ? [mentionT1] : []), ...(withMine ? [mineT2] : [])];
            const input = { assignees: assigned ? ["Fake-User"] : [], contents, manualInterest };
            const r = relevanceFor(input, KEY);
            const expected = assigned || interestOf({ autoSourceAt: autoInterestSourceAt(contents, KEY), manual: manualInterest });
            expect(r.relevant, JSON.stringify(input)).toBe(expected);
            expect(r.reasons.length > 0, JSON.stringify(input)).toBe(expected);
            expect(r.reasons).toEqual(RELEVANCE_REASONS.filter((x) => r.reasons.includes(x)));
            cases++;
          }
    expect(cases).toBe(2 * 2 * 2 * 11);
  });
});

describe("106 AC-1 Quan tâm có bản ghi tay, trạng thái nút", () => {
  // T1 < T2 < T3 < T4 (T1, T2 dùng chung ở trên).
  const T3 = "2026-12-01T05:00:00.000Z";
  const T4 = "2026-12-01T06:00:00.000Z";
  const M = content({ author: "dong-nghiep", mentions: [KEY], ghCreatedAt: T1, ghUpdatedAt: T1 });
  const C = content({ author: KEY, ghCreatedAt: T3, ghUpdatedAt: T3 });
  const on = (at: string): ManualInterest => ({ state: "on", at });
  const off = (at: string): ManualInterest => ({ state: "off", at });

  const cases: Array<[string, { assignees?: string[]; contents: RelevanceContent[]; manualInterest: ManualInterest | null }, string[], boolean]> = [
    ["không nguồn, null", { contents: [], manualInterest: null }, [], false],
    ["không nguồn, on T2", { contents: [], manualInterest: on(T2) }, ["interested"], true],
    ["M, off T2", { contents: [M], manualInterest: off(T2) }, [], false],
    ["M, off T1 (bằng nhau: bản ghi tay thắng)", { contents: [M], manualInterest: off(T1) }, [], false],
    ["M và C, off T2", { contents: [M, C], manualInterest: off(T2) }, ["commented"], true],
    ["M, on T2", { contents: [M], manualInterest: on(T2) }, ["mentioned", "interested"], true],
    ["M, off T4, đang assign", { assignees: ["fake-user"], contents: [M], manualInterest: off(T4) }, ["assigned"], false],
    ["M, null (như 105)", { contents: [M], manualInterest: null }, ["mentioned"], true],
    ["đang assign, null", { assignees: ["Fake-User"], contents: [], manualInterest: null }, ["assigned"], false],
  ];

  for (const [name, input, reasons, buttonOn] of cases) {
    it(`${name} → reasons ${JSON.stringify(reasons)}, nút ${buttonOn ? "on" : "off"}`, () => {
      const r = relevanceFor({ assignees: input.assignees ?? [], contents: input.contents, manualInterest: input.manualInterest }, KEY);
      expect(r.reasons).toEqual(reasons);
      expect(r.relevant).toBe(reasons.length > 0);
      expect(interestOn(r.reasons)).toBe(buttonOn);
      expect(interestOn(r.reasons)).toBe(interestOf({ autoSourceAt: autoInterestSourceAt(input.contents, KEY), manual: input.manualInterest }));
    });
  }

  it("bảng ca: nút on ⇔ interestOf({ autoSourceAt, manual }), bất kể assign", () => {
    const manuals: (ManualInterest | null)[] = [null];
    for (const state of ["on", "off"] as const) for (const at of [T1, T2, T3, T4]) manuals.push({ state, at });
    for (const assigned of [false, true])
      for (const contents of [[], [M], [C], [M, C]])
        for (const manualInterest of manuals) {
          const r = relevanceFor({ assignees: assigned ? ["fake-user"] : [], contents, manualInterest }, KEY);
          const expected = interestOf({ autoSourceAt: autoInterestSourceAt(contents, KEY), manual: manualInterest });
          expect(interestOn(r.reasons), JSON.stringify({ assigned, contents, manualInterest })).toBe(expected);
        }
  });
});
