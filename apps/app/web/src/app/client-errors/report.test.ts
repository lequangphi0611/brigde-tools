import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { PageLoadError } from "../../shared/router/lazy-pages.ts";
import { AdminOnlyDenied, ToolAccessDenied } from "../../shared/router/tool-guard.ts";
import { queryClient } from "../query-client.ts";
import { routeTree } from "../router.tsx";
import { ROUTE_USAGE } from "../usage/screen.ts";
import { appFrame, createReporter, fromCaught, fromRejection, fromWindowError, toolOfScreen, type ClientError, type ErrorSession } from "./report.ts";

const ORIGIN = "http://127.0.0.1:4317";
const FILE = `${ORIGIN}/assets/tool-todo-Ab3_x-9Z.js`;
const AT = "tool-todo-Ab3_x-9Z.js:12:345";

const withStack = (stack: string, name = "Error") => Object.assign(new Error("bi-mat"), { name, stack });
const chrome = (url: string) => withStack(`Error: bi-mat\n    at Array.map (<anonymous>)\n    at render (${url}:12:345)\n    at ${FILE}:1:1`);

describe("vị trí trong file JS của app", () => {
  it("stack Chrome, Firefox, Safari: khung đầu thuộc file đã build cùng origin", () => {
    expect(appFrame(chrome(FILE).stack, ORIGIN)).toEqual({ foreign: false, at: AT });
    expect(appFrame(`Error: x\n    at ${FILE}:12:345`, ORIGIN)).toEqual({ foreign: false, at: AT });
    expect(appFrame(`render@${FILE}:12:345\n@${FILE}:1:1`, ORIGIN)).toEqual({ foreign: false, at: AT });
    expect(appFrame(`[native code]\nglobal code@${FILE}:12:345`, ORIGIN)).toEqual({ foreign: false, at: AT });
  });

  it("Firefox, Safari: tên hàm có khoảng trắng, dấu hai chấm", () => {
    for (const name of ["foo/<", "async*foo", "promise callback*foo", "setTimeout handler*foo", "async foo", 'x["a b"]', 'x["a:b"]', "get total", "module code", ""]) {
      expect([name, appFrame(`${name}@${FILE}:12:345\nz@${ORIGIN}/assets/khac-Ab12Cd34.js:1:1`, ORIGIN)]).toEqual([name, { foreign: false, at: AT }]);
    }
    expect(appFrame(`get x@moz-extension://abc/content.js:1:1\nz@${FILE}:12:345`, ORIGIN)).toEqual({ foreign: true });
  });

  it("dòng dài bất thường thì bỏ, không làm đứng tab", () => {
    expect(appFrame(`Error: x\n    at ${"a".repeat(200_000)}\n    at f (${FILE}:12:345)`, ORIGIN)).toEqual({ foreign: false, at: AT });
  });

  it("bỏ qua khung không phải file đã build; thông điệp không bao giờ thành vị trí", () => {
    expect(appFrame(`Error: x\n    at ${ORIGIN}/khong-bam.js:1:1\n    at f (${FILE}:12:345)`, ORIGIN)).toEqual({ foreign: false, at: AT });
    expect(appFrame(`Error: xem ${FILE}:9:9\n    at <anonymous>:1:1`, ORIGIN)).toEqual({ foreign: false });
    expect(appFrame(`Error: xem ${FILE}:9:9`, ORIGIN)).toEqual({ foreign: false });
    expect(appFrame(`Error: a@b ${FILE}:9:9`, ORIGIN)).toEqual({ foreign: false });
    expect(appFrame(`${FILE}:12:345`, ORIGIN)).toEqual({ foreign: false, at: AT });
    expect(appFrame(undefined, ORIGIN)).toEqual({ foreign: false });
  });

  it("khung đầu ngoài app: extension, origin khác", () => {
    for (const url of ["chrome-extension://abc/content-Ab12Cd34.js", "https://cdn.example/assets/x-Ab12Cd34.js"]) {
      expect(appFrame(chrome(url).stack, ORIGIN)).toEqual({ foreign: true });
    }
  });
});

describe("window.error và unhandledrejection", () => {
  const event = { message: "Uncaught Error: bi-mat", filename: FILE, lineno: 12, colno: 345, error: undefined as unknown };

  it("lỗi của app được báo, kèm vị trí từ stack hoặc từ sự kiện", () => {
    expect(fromWindowError(event, ORIGIN)).toEqual({ code: "script_error", at: AT });
    expect(fromWindowError({ ...event, filename: `${ORIGIN}/`, error: chrome(FILE) }, ORIGIN)).toEqual({ code: "script_error", at: AT });
    expect(fromWindowError({ ...event, filename: "" }, ORIGIN)).toEqual({ code: "script_error" });
    expect(fromRejection(chrome(FILE), ORIGIN)).toEqual({ code: "promise_rejected", at: AT });
    expect(fromRejection("bi-mat", ORIGIN)).toEqual({ code: "promise_rejected" });
    expect(fromRejection(new PageLoadError(chrome(FILE)), ORIGIN)).toEqual({ code: "asset_failed", at: AT });
    expect(fromRejection(new PageLoadError(withStack(`TypeError: Failed to fetch dynamically imported module: ${FILE}`)), ORIGIN)).toEqual({ code: "asset_failed" });
  });

  it("không báo ResizeObserver, AbortError, lỗi ngoài app, Script error.", () => {
    const abort = withStack("", "AbortError");
    const foreign = chrome("moz-extension://abc/content.js");
    for (const skipped of [
      { ...event, message: "ResizeObserver loop limit exceeded" },
      { ...event, message: "ResizeObserver loop completed with undelivered notifications." },
      { ...event, error: abort },
      { ...event, filename: "chrome-extension://abc/content-Ab12Cd34.js" },
      { ...event, filename: "https://cdn.example/x.js" },
      { ...event, filename: "", error: foreign },
      { ...event, message: "Script error.", filename: "", lineno: 0, colno: 0 },
    ]) {
      expect([skipped.message, skipped.filename, fromWindowError(skipped, ORIGIN)]).toEqual([skipped.message, skipped.filename, null]);
    }
    expect(fromRejection(abort, ORIGIN)).toBeNull();
    expect(fromRejection(foreign, ORIGIN)).toBeNull();
  });
});

describe("lỗi boundary bắt được", () => {
  it("lỗi vẽ → render_failed, file trang không tải được → asset_failed", () => {
    expect(fromCaught(chrome(FILE), ORIGIN)).toEqual({ code: "render_failed", at: AT });
    expect(fromCaught(null, ORIGIN)).toEqual({ code: "render_failed" });
    expect(fromCaught(new PageLoadError(null), ORIGIN)?.code).toBe("asset_failed");
  });

  it("lỗi có chủ đích (không có quyền) không báo", () => {
    expect(fromCaught(new ToolAccessDenied("todo"), ORIGIN)).toBeNull();
    expect(fromCaught(new AdminOnlyDenied("todo"), ORIGIN)).toBeNull();
  });
});

describe("toolOfScreen", () => {
  const at = (routeId: string, status = "success") => toolOfScreen([{ routeId: "__root__", status: "success" }, { routeId, status }]);

  it("tool của màn đang mở; trang cấu hình tính cho tool đó; trang chung là app, khu Quản trị là admin", () => {
    expect(at("/")).toBe("translator");
    expect(at("/todo", "error")).toBe("todo");
    expect(at("/worklog-assistant/admin")).toBe("worklog-assistant");
    expect(at("/slack-catchup/admin")).toBe("slack-catchup");
    expect(at("/admin/invites")).toBe("admin");
    for (const id of ["/account", "/account/ai-key", "/login", "/invite/$token", "__root__", "/khong-co"]) expect([id, at(id)]).toEqual([id, "app"]);
    expect(at("/todo", "notFound")).toBe("app");
    expect(toolOfScreen([])).toBe("app");
  });

  it("match thật của router: đường lạ là app, kể cả dưới route có thật", async () => {
    const toolAt = async (path: string) => {
      const router = createRouter({ routeTree, context: { queryClient }, history: createMemoryHistory({ initialEntries: [path] }) });
      await router.load();
      return toolOfScreen(router.state.matches);
    };
    expect([await toolAt("/todo"), await toolAt("/todo/xyz"), await toolAt("/khong-co")]).toEqual(["todo", "app", "app"]);
  });

  it("mọi route đã khai đều ra một tool server nhận", () => {
    const known = ["app", "admin", "translator", "worklog-assistant", "todo", "slack-catchup"];
    for (const id of Object.keys(ROUTE_USAGE)) expect(known).toContain(at(id));
  });
});

describe("createReporter", () => {
  const signedIn = (username: string, mustChangePassword = false): ErrorSession => ({ state: "authenticated", user: { username, mustChangePassword } });
  function setup(limit?: number) {
    const state: { session: ErrorSession | undefined; tool: string } = { session: signedIn("an"), tool: "todo" };
    const sent: ClientError[] = [];
    const report = createReporter({ send: (e) => sent.push(e), session: () => state.session, tool: () => state.tool, ...(limit === undefined ? {} : { limit }) });
    return { state, sent, report };
  }

  it("mỗi (tool, code, at) một lần", () => {
    const { state, sent, report } = setup();
    report({ code: "script_error", at: AT });
    report({ code: "script_error", at: AT });
    report({ code: "script_error" });
    report({ code: "render_failed", at: AT });
    state.tool = "app";
    report({ code: "script_error", at: AT });
    expect(sent.map((e) => [e.tool, e.code, e.at])).toEqual([
      ["todo", "script_error", AT],
      ["todo", "script_error", undefined],
      ["todo", "render_failed", AT],
      ["app", "script_error", AT],
    ]);
  });

  it("chưa đăng nhập hay đang buộc đổi mật khẩu thì bỏ, không chiếm chỗ; đổi người thì báo lại", () => {
    const { state, sent, report } = setup();
    for (const session of [undefined, { state: "anonymous" }, signedIn("an", true)]) {
      state.session = session;
      report({ code: "script_error" });
    }
    expect(sent).toEqual([]);
    state.session = signedIn("an");
    report({ code: "script_error" });
    state.session = signedIn("binh");
    report({ code: "script_error" });
    expect(sent).toHaveLength(2);
  });

  it("tổng số báo cáo của một tab có trần, đổi người không mở lại", () => {
    const { state, sent, report } = setup(2);
    for (let i = 1; i <= 3; i++) report({ code: "script_error", at: `a-Ab12Cd34.js:${i}:1` });
    state.session = signedIn("binh");
    report({ code: "script_error" });
    expect(sent).toHaveLength(2);
  });
});
