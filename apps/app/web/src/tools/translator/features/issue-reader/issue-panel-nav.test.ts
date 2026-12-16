import { describe, expect, it } from "vitest";
import { closeStrategy, issuePanelNav, PANEL_HISTORY_FLAG, PANEL_OPENED_SEARCH, sameListSearch } from "./issue-panel-nav.ts";

const stateOf = (nav: { readonly state: never }, prev: object): Record<string, unknown> =>
  (nav.state as unknown as (p: object) => Record<string, unknown>)(prev);

describe("issuePanelNav (027, 112 AC-16)", () => {
  it("panel chưa mở: không replace, mask /issues/$id + unmaskOnReload, đặt cờ và search lúc mở (bỏ issue)", () => {
    const nav = issuePanelNav("/", { state: "all", q: "課題" }, "I_A");
    expect(nav).not.toHaveProperty("replace");
    expect(nav.to).toBe("/");
    expect(nav.search).toEqual({ state: "all", q: "課題", issue: "I_A" });
    expect(nav.mask).toEqual({ to: "/issues/$id", params: { id: "I_A" }, unmaskOnReload: true });
    expect(nav.unmaskOnReload).toBe(true);
    expect(stateOf(nav, { __TSR_key: "k" })).toEqual({ __TSR_key: "k", [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: { state: "all", q: "課題" } });
  });

  it("panel đang mở: replace, giữ cờ, giữ search lúc mở của mục hiện tại, mask như cũ", () => {
    const nav = issuePanelNav("/backlog", { state: "all", issue: "I_A" }, "I_D", { panelOpen: true });
    expect(nav.replace).toBe(true);
    expect(nav.search).toEqual({ state: "all", issue: "I_D" });
    expect(nav.mask).toEqual({ to: "/issues/$id", params: { id: "I_D" }, unmaskOnReload: true });
    expect(nav.unmaskOnReload).toBe(true);
    const prev = { [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: {} };
    expect(stateOf(nav, prev)).toEqual({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: {} });
  });

  it("panel đang mở từ mục không có cờ (URL gõ /?issue=X): không thêm cờ, đóng vẫn replace (không lùi ra khỏi app)", () => {
    const nav = issuePanelNav("/", { issue: "I_A" }, "I_D", { panelOpen: true });
    const prev = { __TSR_key: "k" };
    const next = stateOf(nav, prev);
    expect(next).toEqual({ __TSR_key: "k" });
    expect(next).not.toHaveProperty(PANEL_HISTORY_FLAG);
    expect(closeStrategy(next, nav.search)).toBe("replace");
  });

  it("panelOpen: false giống không truyền", () => {
    expect(issuePanelNav("/queue", {}, "I_A", { panelOpen: false })).not.toHaveProperty("replace");
  });
});

describe("sameListSearch", () => {
  it("bỏ issue, bỏ undefined, không kể thứ tự khoá", () => {
    expect(sameListSearch({ state: "all", q: "x" }, { q: "x", state: "all", issue: "I_A" })).toBe(true);
    expect(sameListSearch({}, { state: undefined, issue: "I_A" })).toBe(true);
    expect(sameListSearch({ project: 2 }, { project: 2 })).toBe(true);
  });
  it("khác giá trị hoặc khác khoá → khác", () => {
    expect(sameListSearch({}, { state: "all" })).toBe(false);
    expect(sameListSearch({ q: "a" }, { q: "b" })).toBe(false);
    expect(sameListSearch({ project: 2 }, { project: "2" })).toBe(false);
  });
});

describe("closeStrategy (112 AC-16)", () => {
  it("có cờ và search danh sách không đổi từ lúc mở → back", () => {
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: { state: "all" } }, { state: "all", issue: "I_D" })).toBe("back");
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: {} }, { issue: "I_A" })).toBe("back");
  });
  it("có cờ nhưng search đã đổi → replace", () => {
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: {} }, { state: "all", q: "閉じた", issue: "I_A" })).toBe("replace");
  });
  it("không có cờ → replace", () => {
    expect(closeStrategy({}, { issue: "I_A" })).toBe("replace");
    expect(closeStrategy({ [PANEL_OPENED_SEARCH]: {} }, { issue: "I_A" })).toBe("replace");
  });
  it("có cờ mà thiếu search lúc mở → back (như 027)", () => {
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true }, { state: "all", issue: "I_A" })).toBe("back");
  });
});
