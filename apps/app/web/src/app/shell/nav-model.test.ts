import { describe, expect, it } from "vitest";
import type { ToolDefinition, ToolNavItem } from "../../shared/router/tool-definition.ts";
import { DEFAULT_PREFS, groupOpen, isToggleKey, navGroups, parsePrefs, railState, rollUp, toggleGroup } from "./nav-model.ts";

const Icon = () => null;
const item = (testId: string, section?: "setup" | "ops" | "admin"): ToolNavItem => ({ label: testId, icon: Icon, to: "/", testId, activeOn: ["/"], ...(section ? { section } : {}) });
const tool = (id: string, ...nav: ToolNavItem[]): ToolDefinition => ({ id, name: id.toUpperCase(), icon: Icon, nav });
const icons = { setup: Icon, ops: Icon, admin: Icon };

describe("navGroups", () => {
  const tools = [tool("a", item("a1"), item("a2", "admin"), item("a3", "ops")), tool("b", item("b1", "setup")), tool("c", item("c1"))];

  it("nhóm của tool, rồi Thiết lập, Vận hành, Quản trị; nhóm không còn mục thì bỏ", () => {
    const groups = navGroups(tools, (t) => t.nav, icons);
    expect(groups.map((g) => [g.id, g.kind, g.items.map((i) => i.testId)])).toEqual([
      ["a", "tool", ["a1"]],
      ["c", "tool", ["c1"]],
      ["setup", "setup", ["b1"]],
      ["ops", "ops", ["a3"]],
      ["admin", "admin", ["a2"]],
    ]);
  });

  it("chỉ tính mục người xem thấy", () => {
    expect(navGroups(tools, (t) => t.nav.filter((i) => i.section !== "admin" && i.section !== "ops"), icons).map((g) => g.id)).toEqual(["a", "c", "setup"]);
  });
});

describe("lựa chọn gập/mở", () => {
  it("mặc định chỉ Quản trị gập", () => {
    expect(groupOpen(DEFAULT_PREFS, "setup")).toBe(true);
    expect(groupOpen(DEFAULT_PREFS, "ops")).toBe(true);
    expect(groupOpen(DEFAULT_PREFS, "admin")).toBe(false);
  });

  it("đang ở trang của nhóm gập thì mở cho lượt xem này, không ghi vào lựa chọn", () => {
    expect(groupOpen(DEFAULT_PREFS, "admin", true)).toBe(true);
    expect(DEFAULT_PREFS.open).toEqual({});
  });

  it("bấm tiêu đề ghi trạng thái ngược với đang thấy", () => {
    expect(toggleGroup(DEFAULT_PREFS, "admin", false).open).toEqual({ admin: true });
    expect(toggleGroup(DEFAULT_PREFS, "admin", true).open).toEqual({ admin: false });
  });
});

describe("parsePrefs", () => {
  it("đọc lại lựa chọn đã lưu", () => {
    expect(parsePrefs('{"rail":true,"open":{"admin":true,"a":false}}')).toEqual({ rail: true, open: { admin: true, a: false } });
  });

  it.each([null, "", "không phải JSON", "null", "5", '"x"', "[]", '{"rail":"yes","open":5}', '{"open":null}'])("dữ liệu hỏng %j thì về mặc định", (raw) => {
    expect(parsePrefs(raw)).toEqual(DEFAULT_PREFS);
  });

  it("bỏ giá trị không phải boolean trong open", () => {
    expect(parsePrefs('{"open":{"a":1,"b":true}}')).toEqual({ rail: false, open: { b: true } });
  });
});

describe("rollUp", () => {
  const items = [item("x"), item("y"), item("z")];

  it("cộng số cảnh báo; cảnh báo lấn số 'mục mới'; dấu tạm dừng không cộng", () => {
    expect(rollUp(items, { x: { count: 2, description: "2 lỗi" }, y: { count: 5, tone: "info", description: "5 mới" }, z: { tone: "neutral", description: "Tạm dừng" } })).toEqual({
      count: 2,
      warning: true,
      description: "2 lỗi. 5 mới",
    });
  });

  it("chỉ có 'mục mới' thì là số thông tin", () => {
    expect(rollUp(items, { y: { count: 5, tone: "info", description: "5 mới" } })).toMatchObject({ count: 5, warning: false });
  });

  it("không có số nào thì null", () => {
    expect(rollUp(items, { z: { tone: "neutral", description: "Tạm dừng" }, x: null })).toBeNull();
  });
});

describe("railState", () => {
  const base = { narrow: false, beside: false, prefRail: false, forced: null };

  it("theo lựa chọn đã nhớ", () => {
    expect(railState(base)).toBe(false);
    expect(railState({ ...base, prefRail: true })).toBe(true);
  });

  it("panel nằm cạnh thì tạm thu, người dùng mở lại thì theo người dùng", () => {
    expect(railState({ ...base, beside: true })).toBe(true);
    expect(railState({ ...base, beside: true, forced: false })).toBe(false);
  });

  it("màn hẹp không có cột hình", () => {
    expect(railState({ ...base, narrow: true, prefRail: true, beside: true })).toBe(false);
  });
});

describe("isToggleKey", () => {
  const key = { key: "b", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, isComposing: false };

  it("Ctrl+B; macOS là Cmd+B (Ctrl+B ở macOS để cho ô nhập)", () => {
    expect(isToggleKey({ ...key, ctrlKey: true }, false)).toBe(true);
    expect(isToggleKey({ ...key, key: "B", ctrlKey: true }, false)).toBe(true);
    expect(isToggleKey({ ...key, metaKey: true }, true)).toBe(true);
    expect(isToggleKey({ ...key, ctrlKey: true }, true)).toBe(false);
    expect(isToggleKey({ ...key, metaKey: true }, false)).toBe(false);
  });

  it("không phải phím đơn, không kèm Shift/Alt, không lúc đang gõ IME", () => {
    expect(isToggleKey(key, false)).toBe(false);
    expect(isToggleKey({ ...key, ctrlKey: true, shiftKey: true }, false)).toBe(false);
    expect(isToggleKey({ ...key, ctrlKey: true, altKey: true }, false)).toBe(false);
    expect(isToggleKey({ ...key, ctrlKey: true, isComposing: true }, false)).toBe(false);
  });
});
