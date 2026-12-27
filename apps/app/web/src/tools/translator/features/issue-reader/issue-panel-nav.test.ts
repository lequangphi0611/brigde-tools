import { describe, expect, it } from "vitest";
import { closeStrategy, issuePanelNav, PANEL_DEPTH, PANEL_HISTORY_FLAG, PANEL_OPENED_SEARCH, panelDepth, sameListSearch } from "./issue-panel-nav.ts";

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
    expect(closeStrategy(next, nav.search)).toEqual({ kind: "replace", backFirst: 0 });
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
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: { state: "all" } }, { state: "all", issue: "I_D" })).toEqual({ kind: "back", steps: 1 });
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: {} }, { issue: "I_A" })).toEqual({ kind: "back", steps: 1 });
  });
  it("có cờ nhưng search đã đổi → replace", () => {
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: {} }, { state: "all", q: "閉じた", issue: "I_A" })).toEqual({ kind: "replace", backFirst: 0 });
  });
  it("không có cờ → replace", () => {
    expect(closeStrategy({}, { issue: "I_A" })).toEqual({ kind: "replace", backFirst: 0 });
    expect(closeStrategy({ [PANEL_OPENED_SEARCH]: {} }, { issue: "I_A" })).toEqual({ kind: "replace", backFirst: 0 });
  });
  it("có cờ mà thiếu search lúc mở → back (như 027)", () => {
    expect(closeStrategy({ [PANEL_HISTORY_FLAG]: true }, { state: "all", issue: "I_A" })).toEqual({ kind: "back", steps: 1 });
  });
});

describe("054b AC-12: đi tiếp trong panel bằng khối quan hệ (push + độ sâu)", () => {
  const opened = { [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: { state: "all" } };

  it("panelOpen + push: không replace, mask /issues/$id + unmaskOnReload, giữ cờ và search lúc mở, độ sâu + 1 (vắng = 0)", () => {
    const nav = issuePanelNav("/", { state: "all", issue: "I_A" }, "I_B", { panelOpen: true, push: true });
    expect(nav).not.toHaveProperty("replace");
    expect(nav.to).toBe("/");
    expect(nav.search).toEqual({ state: "all", issue: "I_B" });
    expect(nav.mask).toEqual({ to: "/issues/$id", params: { id: "I_B" }, unmaskOnReload: true });
    expect(nav.unmaskOnReload).toBe(true);
    expect(stateOf(nav, { ...opened, __TSR_key: "k" })).toEqual({ ...opened, __TSR_key: "k", [PANEL_DEPTH]: 1 });
    expect(stateOf(nav, { ...opened, [PANEL_DEPTH]: 2 })).toEqual({ ...opened, [PANEL_DEPTH]: 3 });
  });

  it("panelOpen không push: giữ nguyên state kể cả độ sâu (như 112)", () => {
    const nav = issuePanelNav("/", { issue: "I_B" }, "I_C", { panelOpen: true });
    expect(nav.replace).toBe(true);
    expect(stateOf(nav, { ...opened, [PANEL_DEPTH]: 2 })).toEqual({ ...opened, [PANEL_DEPTH]: 2 });
  });

  it("push khi panel chưa mở bị bỏ qua: mở panel như 027, độ sâu 0 (bỏ độ sâu cũ còn trong state)", () => {
    const nav = issuePanelNav("/", {}, "I_A", { push: true });
    expect(nav).not.toHaveProperty("replace");
    const next = stateOf(nav, { [PANEL_DEPTH]: 4 });
    expect(next).toEqual({ [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: {} });
    expect(panelDepth(next)).toBe(0);
  });

  it("panelDepth: số nguyên dương trong state, còn lại 0", () => {
    expect(panelDepth({})).toBe(0);
    expect(panelDepth({ [PANEL_DEPTH]: 3 })).toBe(3);
    expect(panelDepth({ [PANEL_DEPTH]: -1 })).toBe(0);
    expect(panelDepth({ [PANEL_DEPTH]: 1.5 })).toBe(0);
    expect(panelDepth({ [PANEL_DEPTH]: "2" })).toBe(0);
  });

  it("closeStrategy: có cờ, search chưa đổi, độ sâu n → lùi n + 1 mục", () => {
    expect(closeStrategy({ ...opened, [PANEL_DEPTH]: 2 }, { state: "all", issue: "I_C" })).toEqual({ kind: "back", steps: 3 });
    expect(closeStrategy({ ...opened, [PANEL_DEPTH]: 1 }, { state: "all", issue: "I_B" })).toEqual({ kind: "back", steps: 2 });
  });

  it("closeStrategy: có cờ, search đã đổi, độ sâu n → lùi n mục rồi replace bỏ issue", () => {
    expect(closeStrategy({ ...opened, [PANEL_DEPTH]: 1 }, { issue: "I_A" })).toEqual({ kind: "replace", backFirst: 1 });
    expect(closeStrategy({ ...opened, [PANEL_DEPTH]: 3 }, { q: "x", issue: "I_A" })).toEqual({ kind: "replace", backFirst: 3 });
  });

  it("closeStrategy: không cờ → replace tại chỗ (kể cả khi có độ sâu); độ sâu 0 như 112", () => {
    expect(closeStrategy({ [PANEL_DEPTH]: 2 }, { issue: "I_A" })).toEqual({ kind: "replace", backFirst: 0 });
    expect(closeStrategy(opened, { state: "all", issue: "I_A" })).toEqual({ kind: "back", steps: 1 });
    expect(closeStrategy(opened, { issue: "I_A" })).toEqual({ kind: "replace", backFirst: 0 });
  });

  it("chuỗi mở → đi tiếp hai tầng → đóng: lùi đúng 3 mục", () => {
    const open = stateOf(issuePanelNav("/", {}, "I_B"), { __TSR_key: "k0" });
    const toA = stateOf(issuePanelNav("/", { issue: "I_B" }, "I_A", { panelOpen: true, push: true }), open);
    const toC = stateOf(issuePanelNav("/", { issue: "I_A" }, "I_C", { panelOpen: true, push: true }), toA);
    expect(closeStrategy(toC, { issue: "I_C" })).toEqual({ kind: "back", steps: 3 });
  });

  it("không để router cuộn danh sách về đầu, dù mở mới, đổi issue hay đi tiếp trong panel (192)", () => {
    expect(issuePanelNav("/", {}, "I_A").resetScroll).toBe(false);
    expect(issuePanelNav("/", {}, "I_A", { panelOpen: true }).resetScroll).toBe(false);
    expect(issuePanelNav("/", {}, "I_A", { panelOpen: true, push: true }).resetScroll).toBe(false);
  });
});
