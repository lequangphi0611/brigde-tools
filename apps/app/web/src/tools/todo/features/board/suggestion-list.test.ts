import { describe, expect, it } from "vitest";
import { arrangement, arrangementKey, focusAfterChoose, groupView, openByDefault, type Slots } from "./suggestion-list.ts";
import { refKey, type Candidate, type Suggestions } from "./suggestions.ts";

const make = (id: number): Candidate => ({ ref: { kind: "task", id }, title: `T${id}`, topic: { name: "s", color: 1 }, done: false, due: null, important: true, importantAt: null, parent: null });
const list = (...ids: number[]) => ids.map(make);
const refs = (...ids: number[]) => ids.map((id) => ({ kind: "task", id }));
const found = (soon: number[], important: number[] = []): Suggestions => ({ soon: list(...soon), important: list(...important) });
const none = { soon: false, important: false };
const shape = (view: ReturnType<typeof groupView>) => view.rows.map((r) => (r.kind === "item" ? r.candidate.ref.id : `gone ${refKey(r.ref)}`));

describe("151a AC-6 mặc định mở hay gập", () => {
  it.each([
    [0, false, true],
    [2, false, true],
    [3, false, false],
    [0, true, false],
  ])("%i mục trong Hôm nay, màn hẹp %s → mở %s", (count, narrow, open) => expect(openByDefault(count, narrow)).toBe(open));
});

describe("151a AC-7 khi nào sắp lại", () => {
  const key = arrangementKey("2026-12-01", refs(1, 2), true);

  it("khoá đổi theo ngày, mục Hôm nay và mở, gập; không theo thứ tự trong dải", () => {
    expect(arrangementKey("2026-12-01", refs(2, 1), true)).toBe(key);
    for (const other of [arrangementKey("2026-12-02", refs(1, 2), true), arrangementKey("2026-12-01", refs(1), true), arrangementKey("2026-12-01", refs(1, 2), false)]) {
      expect(other).not.toBe(key);
    }
  });

  it("sắp lại lấy ba việc đầu mỗi nhóm, nhóm đang 'Xem cả' thì lấy hết", () => {
    const slots = arrangement(found([1, 2, 3, 4], [5, 6, 7, 8]), { soon: true, important: false });
    expect(slots.soon.map((r) => r.id)).toEqual([1, 2, 3, 4]);
    expect(slots.important.map((r) => r.id)).toEqual([5, 6, 7]);
  });
});

describe("151a AC-3, AC-7 một nhóm trên màn", () => {
  const slots: Slots = arrangement(found([1, 2, 3]), none);

  it("việc không còn đủ điều kiện giữ chỗ; việc mới đủ điều kiện chưa vào", () => {
    const view = groupView(slots, found([9, 1, 3]), "soon", false);
    expect(shape(view)).toEqual([1, "gone task:2", 3]);
  });

  it("'a trên b' khi nhóm quá ba việc và chưa hiện hết", () => {
    expect(groupView(slots, found([1, 2, 3, 4, 5]), "soon", false)).toMatchObject({ shown: 3, total: 5, partial: true, expandable: true });
    expect(groupView(slots, found([1, 3, 4, 5]), "soon", false)).toMatchObject({ shown: 2, total: 4, partial: true });
    expect(groupView(slots, found([1, 3, 4]), "soon", false)).toMatchObject({ partial: false, expandable: false });
    expect(groupView(slots, found([1, 2, 3]), "soon", false)).toMatchObject({ partial: false, expandable: false });
    expect(groupView(arrangement(found([1, 2, 3, 4, 5]), { soon: true, important: false }), found([1, 2, 3, 4, 5]), "soon", true)).toMatchObject({ partial: false, expandable: true });
  });
});


describe("151a AC-7 việc đổi nhóm giữa hai lần sắp", () => {
  const dated = (id: number): Candidate => ({ ...make(id), due: "2026-12-01" });

  it.each([
    ["việc có cờ được đặt hạn", "important", "soon", dated(1)],
    ["việc có cờ và hạn bị bỏ hạn", "soon", "important", make(1)],
  ] as const)("%s: ở lại chỗ cũ với dữ liệu mới, không tính vào 'a trên b'", (_, from, to, changed) => {
    const before: Suggestions = { ...found([]), [from]: list(1, 2) };
    const after: Suggestions = { ...found([]), [from]: list(2), [to]: [changed] };
    const slots = arrangement(before, none);
    const view = groupView(slots, after, from, false);
    expect(view.rows[0]).toEqual({ kind: "item", candidate: changed });
    expect(view).toMatchObject({ shown: 1, total: 1 });
    expect(focusAfterChoose(slots, after, from, 0)?.id).toBe(1);
  });

  it("'Xem cả' sắp lại nhóm mới có việc đó thì chỗ cũ thành dòng giữ chỗ, không hiện hai lần", () => {
    const after = found([1], [2]);
    const slots: Slots = { soon: refs(1), important: refs(1, 2) };
    expect(shape(groupView(slots, after, "important", false))).toEqual(["gone task:1", 2]);
    expect(shape(groupView(slots, after, "soon", false))).toEqual([1]);
    expect(focusAfterChoose(slots, after, "important", 0)?.id).toBe(2);
  });
});

describe("151a AC-5 focus sau khi chọn", () => {
  const at = (slots: Suggestions, group: "soon" | "important", index: number) => focusAfterChoose(arrangement(slots, none), slots, group, index)?.id ?? null;

  it("việc kế trong nhóm, hết nhóm thì nhóm kia, hết gợi ý thì null", () => {
    expect(at(found([2], [4]), "soon", 0)).toBe(2);
    expect(at(found([], [4]), "soon", 0)).toBe(4);
    expect(at(found([1], [4]), "soon", 1)).toBe(4);
    expect(at(found([1]), "soon", 1)).toBe(1);
    expect(at(found([1]), "important", 0)).toBe(1);
    expect(at(found([]), "soon", 0)).toBeNull();
  });

  it("dòng giữ chỗ phía trên không làm lệch chỗ: vẫn là việc kế bên dưới", () => {
    const slots = arrangement(found([1, 2, 3], [4]), none);
    expect(focusAfterChoose(slots, found([3], [4]), "soon", 1)?.id).toBe(3);
  });
});
