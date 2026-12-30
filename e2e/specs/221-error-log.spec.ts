// @story: 221
import { test, expect, type ErrorEventRow, type Harness } from "../support/harness";
import type { Page } from "@playwright/test";

/**
 * Web tự báo khi trang hỏng (221 phần f, AC-11, AC-12). Lỗi đọc ở `harness.errors()`; request `POST /api/client-errors` của
 * trang chỉ được quan sát (`page.on("request")`), test không tự gọi.
 *
 * Khẳng định "không báo" luôn đứng trước một lỗi đối chứng phải được báo, rồi kiểm danh sách chính xác: báo thừa (gửi trước
 * đối chứng) làm lệch danh sách, còn chưa có tính năng thì đối chứng không tới.
 *
 * Lỗi không ai bắt được ném từ một file JS giả cùng origin, tên đúng dạng file đã build (`PROBE`), phục vụ bằng `page.route`.
 */

const T5 = { timeout: 5_000 };
const T10 = { timeout: 10_000 };
const MEMBER = "thanh-vien-221";
const PASSWORD = "mat-khau-thanh-vien-221";
const SECRET = "bi-mat-221-パスワード";
const DEFAULT_ERROR_TEXT = "Something went wrong!";
const PROBE = "/assets/probe-Ab12Cd34.js";
const AT = /^[A-Za-z0-9_.-]{1,80}-[A-Za-z0-9_-]{8}\.js:\d+:\d+$/;
const PROBE_AT = /^probe-Ab12Cd34\.js:\d+:\d+$/;

// ---------------------------------------------------------------------------
// Request, lỗi đã ghi
// ---------------------------------------------------------------------------

type Report = { tool: string; code: string; at?: string };

/** Gắn trước lần tải trang đầu tiên: thân nguyên văn của mọi `POST /api/client-errors` trang gửi, theo thứ tự. */
function trackReports(page: Page) {
  const raw: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/client-errors") raw.push(r.postData() ?? "");
  });
  const bodies = () => raw.map((t) => JSON.parse(t) as Report);
  return { raw, bodies, signals: () => bodies().map((b) => `${b.tool} ${b.code}`) };
}

/** Lỗi trang web server đã ghi, cũ trước. */
async function webErrors(harness: Harness): Promise<ErrorEventRow[]> {
  return (await harness.errors()).events.filter((e) => e.kind === "web").reverse();
}

/** `tool mã số-lần`, xếp theo chữ để không phụ thuộc thứ tự các dòng cùng giờ. */
async function expectWebErrors(harness: Harness, expected: string[]) {
  await expect
    .poll(async () => (await webErrors(harness)).map((e) => `${e.tool} ${e.code} ${e.count}`).sort(), { message: "lỗi trang web đã ghi", ...T5 })
    .toEqual([...expected].sort());
}

/** Thân chỉ có `tool`, `code`, `at`: không thông điệp, stack hay địa chỉ. */
function expectCleanBodies(raw: string[]) {
  for (const text of raw) {
    const body = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(body).filter((k) => !["tool", "code", "at"].includes(k)), `trường thừa trong ${text}`).toEqual([]);
    if (body.at !== undefined) expect(body.at).toMatch(AT);
    expect(text).not.toContain("bi-mat-221");
    expect(text).not.toMatch(/https?:|127\.0\.0\.1|chrome-extension|\/assets\//);
  }
}

// ---------------------------------------------------------------------------
// Làm trang hỏng
// ---------------------------------------------------------------------------

const PROBE_SOURCE = `
window.__probe = {
  throwLater(message) { setTimeout(() => { throw new Error(message); }, 0); },
  rejectLater(message) { setTimeout(() => { Promise.reject(new Error(message)); }, 0); },
  // Không qua setTimeout: dùng khi test cài đồng hồ giả.
  throwSoon(message) { queueMicrotask(() => { throw new Error(message); }); },
  rejectSoon(message) { queueMicrotask(() => { Promise.reject(new Error(message)); }); },
};
`;

type ProbeAction = "throwLater" | "rejectLater" | "throwSoon" | "rejectSoon";

/** Ném một lỗi không ai bắt từ file JS của "app"; nạp file một lần cho mỗi tài liệu. */
async function probe(page: Page, action: ProbeAction, message = SECRET) {
  if (!(await page.evaluate(() => "__probe" in window))) {
    await page.route(`**${PROBE}`, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: PROBE_SOURCE }));
    await page.addScriptTag({ url: PROBE });
  }
  await page.evaluate(([a, m]) => (window as unknown as { __probe: Record<string, (m: string) => void> }).__probe[a!]!(m!), [action, message]);
}

/** Bảng việc trả 200 nhưng một sticky là `null`: qua được lớp kiểm dạng, màn Todo ném lúc vẽ. */
async function breakTodoBoard(page: Page) {
  const bad = { layout: "grid", stickies: [null], today: { day: "2026-12-01", items: [], previous: null }, plan: { day: "2026-12-02", items: [] }, signals: [] };
  await page.route("**/api/todo/board", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(bad) }));
}

/** Màn lỗi mặc định đang có, menu còn nguyên. */
async function expectBrokenScreen(page: Page) {
  await expect(page.getByText(DEFAULT_ERROR_TEXT)).toBeVisible(T10);
  await expect(page.getByTestId("app-sidebar")).toBeVisible();
  await expect(page.getByTestId("nav-todo-board")).toBeVisible();
  await expect(page.getByTestId("todo-page")).toHaveCount(0);
}

/** Thay phiên admin mặc định bằng phiên của một member chỉ có Todo và Worklog Assistant. */
async function signInMember(harness: Harness, page: Page, baseURL: string) {
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "todo" }, { tool: "worklog-assistant" }]);
  const session = await harness.createSession(MEMBER);
  await page.context().clearCookies();
  await page.context().addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------

test("AC-11 Web tự báo khi trang hỏng: màn Todo không vẽ được", async ({ page, harness, baseURL }) => {
  await signInMember(harness, page, baseURL!);
  const reports = trackReports(page);
  const scripts: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/assets/") && path.endsWith(".js")) scripts.push(path.slice("/assets/".length));
  });

  // Màn lành trước: lấy id của member (từ số đếm lượt dùng), và không có gì bị báo.
  await page.goto("/todo");
  await expect(page.getByTestId("todo-sticky-name")).toBeVisible(T10);
  await expect.poll(async () => (await harness.usage()).days.length, T10).toBeGreaterThan(0);
  const userId = (await harness.usage()).days[0]!.userId;

  await breakTodoBoard(page);
  await page.reload();
  await expectBrokenScreen(page);
  await expectWebErrors(harness, ["todo render_failed 1"]);

  const [error] = await webErrors(harness);
  expect(error).toMatchObject({ userId, tool: "todo", kind: "web", code: "render_failed", count: 1 });
  expect(error!.source).toMatch(AT);
  expect(scripts, "source chỉ vào một file JS trang đã tải").toContain(error!.source.split(":")[0]);
  await expectBrokenScreen(page);

  // Đối chứng cho "đúng một": lỗi sau đó chỉ thêm đúng dòng của nó.
  await probe(page, "throwLater");
  await expectWebErrors(harness, ["todo render_failed 1", "todo script_error 1"]);
  expect(reports.signals()).toEqual(["todo render_failed", "todo script_error"]);
  expectCleanBodies(reports.raw);
});

test("AC-11 Web tự báo khi trang hỏng: không tải được file của trang", async ({ page, harness }) => {
  const reports = trackReports(page);
  await page.goto("/todo");
  await expect(page.getByTestId("todo-sticky-name")).toBeVisible(T10);
  await page.route("**/assets/tool-worklog-assistant-*.js", (route) =>
    route.fulfill({ status: 404, contentType: "text/plain", headers: { "cache-control": "no-store" }, body: "not found" }),
  );

  await page.getByTestId("nav-worklog-calendar").click();
  await expect(page.getByTestId("page-load-failed")).toBeVisible(T10);
  await expect(page.getByRole("alert").filter({ hasText: "Không tải được trang" })).toBeVisible();
  await expect(page.getByTestId("app-sidebar")).toBeVisible();
  await expectWebErrors(harness, ["worklog-assistant asset_failed 1"]);

  await probe(page, "throwLater");
  await expectWebErrors(harness, ["worklog-assistant asset_failed 1", "worklog-assistant script_error 1"]);
  expect(reports.signals()).toEqual(["worklog-assistant asset_failed", "worklog-assistant script_error"]);
  expectCleanBodies(reports.raw);
});

test("AC-11 Web tự báo khi trang hỏng: lỗi JS và promise lỗi không ai bắt", async ({ page, harness }) => {
  const reports = trackReports(page);
  await page.goto("/todo");
  await expect(page.getByTestId("todo-sticky-name")).toBeVisible(T10);

  await probe(page, "throwLater");
  await expectWebErrors(harness, ["todo script_error 1"]);
  await probe(page, "rejectLater");
  await expectWebErrors(harness, ["todo script_error 1", "todo promise_rejected 1"]);

  for (const error of await webErrors(harness)) {
    expect(error.userId).not.toBeNull();
    expect(error.source).toMatch(PROBE_AT);
  }
  expect(reports.signals()).toEqual(["todo script_error", "todo promise_rejected"]);
  expectCleanBodies(reports.raw);
  // Màn đang dùng không đổi.
  await expect(page.getByTestId("todo-sticky-name")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("AC-11 Web tự báo khi trang hỏng: ResizeObserver, AbortError và file ngoài app không báo", async ({ page, harness }) => {
  const reports = trackReports(page);
  await page.goto("/todo");
  await expect(page.getByTestId("todo-sticky-name")).toBeVisible(T10);

  await page.evaluate(async (secret) => {
    for (const message of ["ResizeObserver loop completed with undelivered notifications.", "ResizeObserver loop limit exceeded"]) {
      window.dispatchEvent(new ErrorEvent("error", { message, filename: location.href }));
    }
    setTimeout(() => {
      throw new DOMException(secret, "AbortError");
    }, 0);
    void Promise.reject(new DOMException(secret, "AbortError"));
    const controller = new AbortController();
    controller.abort();
    void fetch("/api/health", { signal: controller.signal });
    const foreign = new Error(secret);
    foreign.stack = `Error: ${secret}\n    at run (chrome-extension://abcdefgh/content-Ab12Cd34.js:1:1)`;
    window.dispatchEvent(new ErrorEvent("error", { message: secret, filename: "chrome-extension://abcdefgh/content-Ab12Cd34.js", lineno: 1, colno: 1, error: foreign }));
    const rejected = Promise.resolve();
    window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { promise: rejected, reason: foreign }));
    await new Promise((resolve) => setTimeout(resolve, 100));
  }, SECRET);

  // Đối chứng: lỗi của app vẫn được báo, và là báo cáo duy nhất.
  await probe(page, "throwLater");
  await expectWebErrors(harness, ["todo script_error 1"]);
  expect(reports.signals()).toEqual(["todo script_error"]);
  expect(reports.bodies()[0]!.at).toMatch(PROBE_AT);
  expectCleanBodies(reports.raw);
});

test("AC-11 Web tự báo khi trang hỏng: tool là tool của màn đang mở", async ({ page, harness }) => {
  const reports = trackReports(page);
  await page.goto("/account");
  await expect(page.getByTestId("account-page")).toBeVisible(T10);

  const expected: string[] = [];
  const failOn = async (tool: string) => {
    await probe(page, "throwLater");
    expected.push(`${tool} script_error 1`);
    await expectWebErrors(harness, expected);
  };
  await failOn("app");
  for (const [nav, testId, tool] of [
    ["nav-admin-invites", "admin-invites-page", "admin"],
    ["nav-worklog-jira-settings", "worklog-jira-settings-page", "worklog-assistant"],
    ["nav-catchup-settings", "catchup-settings-page", "slack-catchup"],
  ] as const) {
    await page.getByTestId(nav).click();
    await expect(page.getByTestId(testId)).toBeVisible(T10);
    await failOn(tool);
  }
  expect(reports.signals()).toEqual(["app script_error", "admin script_error", "worklog-assistant script_error", "slack-catchup script_error"]);
  expectCleanBodies(reports.raw);
});

test("AC-11 Web tự báo khi trang hỏng: chưa đăng nhập thì không gửi", async ({ page, harness }) => {
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "todo" }]);
  await page.context().clearCookies();
  const reports = trackReports(page);
  await page.goto("/login");
  await expect(page.getByTestId("login-username")).toBeVisible(T10);
  await probe(page, "throwLater");
  await probe(page, "rejectLater");

  // Đối chứng: cùng tài liệu, đăng nhập rồi lỗi thì chỉ báo lỗi sau đăng nhập.
  await page.getByTestId("login-username").fill(MEMBER);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("todo-sticky-name")).toBeVisible(T10);
  await probe(page, "throwLater");
  await expectWebErrors(harness, ["todo script_error 1"]);
  expect(reports.signals()).toEqual(["todo script_error"]);
});

// ---------------------------------------------------------------------------
// AC-12
// ---------------------------------------------------------------------------

for (const failure of ["server trả 500", "mạng hỏng"] as const) {
  test(`AC-12 Báo hỏng thì im lặng: ${failure}`, async ({ page, harness: _harness }) => {
    await page.clock.install();
    await page.route("**/api/client-errors", (route) =>
      failure === "mạng hỏng"
        ? route.abort("failed")
        : route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) }),
    );
    await breakTodoBoard(page);
    const reports = trackReports(page);
    await page.goto("/todo");
    await expectBrokenScreen(page);
    await expect.poll(() => reports.signals(), T5).toEqual(["todo render_failed"]);
    await expect(page.getByRole("alert")).toHaveCount(0);

    // Cùng màn hỏng lại nhiều lần, và tua đồng hồ để mọi hẹn giờ gửi lại (nếu có) kịp chạy.
    for (let i = 0; i < 3; i++) {
      await page.getByTestId("nav-catchup-memos").click();
      await expect(page.getByTestId("catchup-memos-page")).toBeVisible(T10);
      await page.getByTestId("nav-todo-board").click();
      await expectBrokenScreen(page);
      await page.clock.fastForward("01:00:00");
    }
    await expect(page.getByRole("alert")).toHaveCount(0);

    // Lỗi khác vẫn gửi; chính nó lặp liên tục cũng chỉ gửi một.
    for (let i = 0; i < 5; i++) await probe(page, "throwSoon");
    await expect.poll(() => reports.signals(), T5).toEqual(["todo render_failed", "todo script_error"]);
    await page.clock.fastForward("01:00:00");
    for (let i = 0; i < 5; i++) await probe(page, "throwSoon");

    // Đối chứng cuối: báo cáo kế tiếp đến ngay sau hai cái trước, không có bản gửi lại nào chen vào.
    await probe(page, "rejectSoon");
    await expect.poll(() => reports.signals(), T5).toEqual(["todo render_failed", "todo script_error", "todo promise_rejected"]);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expectBrokenScreen(page);
  });
}
