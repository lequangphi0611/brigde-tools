// @story: 220
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

/**
 * Web báo lượt mở màn hình (220 phần f, AC-9 – AC-12). Số đếm đọc ở `harness.usage()`; request `POST /api/usage` của trang chỉ
 * được quan sát (`page.on("request")`), test không tự gọi.
 *
 * Khẳng định "không thêm lượt mở" luôn đứng trước một hành động đối chứng mở màn của một tool **chưa được đếm**, rồi kiểm tổng
 * chính xác: tín hiệu thừa (gửi trước đối chứng) làm lệch tổng, còn chưa có tính năng thì đối chứng không tới.
 *
 * Giờ trong trình duyệt: `page.clock.install()` + `fastForward`. Rời/quay lại tab: ghi đè `visibilityState`, `hidden`, `hasFocus`
 * rồi phát `visibilitychange`, `blur`/`focus` (mẫu e2e 129).
 */

const T10 = { timeout: 10_000 };
const NOW = "2026-12-01T03:00:00Z";
const MEMBER = "thanh-vien-220";
const PASSWORD = "mat-khau-thanh-vien-220";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

// ---------------------------------------------------------------------------
// Số đếm và request
// ---------------------------------------------------------------------------

/** Tổng lượt mở theo tool (bỏ tool 0 lượt: hàng chỉ có lượt thao tác). */
async function opens(harness: Harness): Promise<Record<string, number>> {
  const total: Record<string, number> = {};
  for (const row of (await harness.usage()).days) {
    if (row.opens > 0) total[row.tool] = (total[row.tool] ?? 0) + row.opens;
  }
  return total;
}

async function expectOpens(harness: Harness, expected: Record<string, number>) {
  await expect.poll(() => opens(harness), { message: "lượt mở theo tool", ...T10 }).toEqual(expected);
}

/** Gắn trước lần tải trang đầu tiên: id tool của mọi `POST /api/usage` trang gửi, theo thứ tự. */
function trackSignals(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/usage") sent.push((r.postDataJSON() as { tool: string }).tool);
  });
  return sent;
}

// ---------------------------------------------------------------------------
// Tab và cửa sổ
// ---------------------------------------------------------------------------

/** Đổi trạng thái tab (ẩn/hiện) như trình duyệt: chuyển tab đi thì mất focus, quay lại thì có focus. */
async function setTabHidden(page: Page, hidden: boolean) {
  await page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    Object.defineProperty(document, "hasFocus", { configurable: true, value: () => !h });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event(h ? "blur" : "focus"));
  }, hidden);
}

/** Màn hình phụ: chọn cửa sổ khác / chọn lại, tab vẫn hiện (không có `visibilitychange`). */
async function setWindowFocused(page: Page, focused: boolean) {
  await page.evaluate((f) => {
    Object.defineProperty(document, "hasFocus", { configurable: true, value: () => f });
    window.dispatchEvent(new Event(f ? "focus" : "blur"));
  }, focused);
}

/** Rời tab `duration` (giờ trình duyệt) rồi quay lại. */
async function awayFor(page: Page, duration: string) {
  await setTabHidden(page, true);
  await page.clock.fastForward(duration);
  await setTabHidden(page, false);
}

/** Chọn cửa sổ khác `duration` rồi chọn lại cửa sổ app. */
async function unfocusedFor(page: Page, duration: string) {
  await setWindowFocused(page, false);
  await page.clock.fastForward(duration);
  await setWindowFocused(page, true);
}

// ---------------------------------------------------------------------------
// Dữ liệu và tài khoản
// ---------------------------------------------------------------------------

function issue(nodeId: string, number: number, title: string, updatedAt: string): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt,
    comments: [],
  };
}

const ISSUES = [
  issue("I_A", 12, "ログイン画面が崩れる", NOW),
  issue("I_D", 13, "帳票の出力でエラーになる", "2026-12-01T02:00:00Z"),
];

async function seedInbox(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(ISSUES);
  await harness.runPoll();
  await harness.runTranslation();
}

type Grants = Array<{ tool: string; projects?: string[] }>;

/** Thay phiên admin mặc định bằng phiên của một member chỉ có các tool `tools`. */
async function signInMember(harness: Harness, page: Page, baseURL: string, tools: Grants) {
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, tools);
  const session = await harness.createSession(MEMBER);
  await page.context().clearCookies();
  await page.context().addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---------------------------------------------------------------------------
// AC-9
// ---------------------------------------------------------------------------

test("AC-9 Web báo khi mở màn hình của tool", async ({ page, harness }) => {
  const sent = trackSignals(page);
  await page.goto("/todo");
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  await expectOpens(harness, { todo: 1 });

  await page.getByTestId("nav-backlog").click();
  await expect(page.getByTestId("backlog-page")).toBeVisible(T10);
  await expectOpens(harness, { todo: 1, translator: 1 });
  expect(sent).toEqual(["todo", "translator"]);
});

test("AC-9 Web báo khi mở màn hình của tool: worklog-assistant và slack-catchup cũng báo", async ({ page, harness }) => {
  await page.goto("/worklog-assistant/day");
  await expectOpens(harness, { "worklog-assistant": 1 });

  await page.getByTestId("nav-worklog-calendar").click();
  await expectOpens(harness, { "worklog-assistant": 2 });

  await page.getByTestId("nav-catchup-memos").click();
  await expect(page.getByTestId("catchup-memos-page")).toBeVisible(T10);
  await expectOpens(harness, { "worklog-assistant": 2, "slack-catchup": 1 });
});

test("AC-9 Web báo khi mở màn hình của tool: trang Tình trạng và Hàng đợi vẫn báo", async ({ page, harness }) => {
  await page.goto("/status");
  await expect(page.getByTestId("status-page")).toBeVisible(T10);
  await expectOpens(harness, { translator: 1 });

  await page.getByTestId("nav-queue").click();
  await expect(page.getByTestId("queue-page")).toBeVisible(T10);
  await expectOpens(harness, { translator: 2 });
});

test("AC-9 Một lần mở có chuyển hướng chỉ tính một: member vào / được đưa tới tool đầu tiên của họ", async ({ page, harness, baseURL }) => {
  await signInMember(harness, page, baseURL!, [{ tool: "worklog-assistant" }, { tool: "todo" }]);
  const sent = trackSignals(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expectOpens(harness, { "worklog-assistant": 1 });

  await page.getByTestId("nav-todo-board").click();
  await expectOpens(harness, { "worklog-assistant": 1, todo: 1 });
  expect(sent).toEqual(["worklog-assistant", "todo"]);
});

test("AC-9 Một lần mở có chuyển hướng chỉ tính một: link chuyển project của Backlog", async ({ page, harness }) => {
  const P1 = { owner: "fake", number: 1 };
  const P2 = { owner: "fake", number: 2 };
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: "Fake Project", issues: [] });
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [] });
  await harness.runPoll();

  const sent = trackSignals(page);
  await page.goto("/backlog?project=2");
  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(page.getByTestId("backlog-page")).toBeVisible(T10);
  await expectOpens(harness, { translator: 1 });

  await page.getByTestId("nav-todo-board").click();
  await expectOpens(harness, { translator: 1, todo: 1 });
  expect(sent).toEqual(["translator", "todo"]);
});

test("AC-9 Một lần mở có chuyển hướng chỉ tính một: đăng nhập không tính, trang đích tính một", async ({ page, harness }) => {
  await harness.createAccount({ username: MEMBER, password: PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "worklog-assistant" }, { tool: "todo" }]);
  await page.context().clearCookies();
  const sent = trackSignals(page);
  await page.goto("/todo");
  await page.getByTestId("login-username").fill(MEMBER);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  await expectOpens(harness, { todo: 1 });

  await page.getByTestId("nav-worklog-day").click();
  await expectOpens(harness, { todo: 1, "worklog-assistant": 1 });
  expect(sent).toEqual(["todo", "worklog-assistant"]);
});

test("AC-9 Mở một issue trong khung đọc cạnh danh sách thêm một lượt, đóng khung không thêm", async ({ page, harness }) => {
  await seedInbox(harness);
  const sent = trackSignals(page);
  await page.goto("/");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await expectOpens(harness, { translator: 1 });

  const panel = page.getByTestId("issue-panel");
  const rowLink = (id: string) => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"] a`).first();
  await rowLink("I_A").click();
  await expect(panel).toBeVisible(T10);
  await expectOpens(harness, { translator: 2 });

  await page.getByTestId("issue-panel-close").click();
  await expect(panel).toHaveCount(0);
  await rowLink("I_D").click();
  await expect(panel).toBeVisible(T10);
  await expectOpens(harness, { translator: 3 });

  await page.getByTestId("issue-panel-close").click();
  await expect(panel).toHaveCount(0);
  await page.getByTestId("nav-todo-board").click();
  await expectOpens(harness, { translator: 3, todo: 1 });
  expect(sent).toEqual(["translator", "translator", "translator", "todo"]);
});

test("AC-9 Đổi bộ lọc hay gõ ô tìm không thêm lượt mở", async ({ page, harness }) => {
  await seedInbox(harness);
  const sent = trackSignals(page);
  await page.goto("/");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await expectOpens(harness, { translator: 1 });

  await page.getByTestId("inbox-state-closed").click();
  await expect(page).toHaveURL(/state=closed/);
  await page.getByTestId("inbox-state-all").click();
  await expect(page).toHaveURL(/state=all/);
  await page.getByTestId("inbox-search-input").fill("帳票");
  await expect(page).toHaveURL(/q=/, T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);

  await page.getByTestId("nav-todo-board").click();
  await expectOpens(harness, { translator: 1, todo: 1 });
  expect(sent).toEqual(["translator", "todo"]);
});

test("AC-9 Mở trang Tài khoản hay khu Quản trị không thêm lượt mở", async ({ page, harness }) => {
  const sent = trackSignals(page);
  await page.goto("/todo");
  await expectOpens(harness, { todo: 1 });

  await page.getByTestId("sidebar-account").click();
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  for (const [nav, testId] of [
    ["nav-admin-invites", "admin-invites-page"],
    ["nav-admin-members", "admin-members-page"],
    ["nav-admin-ai-settings", "admin-ai-settings-page"],
    ["nav-admin-projects", "admin-projects-page"],
    ["nav-worklog-jira-settings", "worklog-jira-settings-page"],
    ["nav-catchup-settings", "catchup-settings-page"],
  ] as const) {
    await page.getByTestId(nav).click();
    await expect(page.getByTestId(testId)).toBeVisible(T10);
  }

  await page.getByTestId("nav-inbox").click();
  await expectOpens(harness, { todo: 1, translator: 1 });
  expect(sent).toEqual(["todo", "translator"]);
});

test("AC-9 Trang bị chặn vì thiếu quyền không thêm lượt mở", async ({ page, harness, baseURL }) => {
  await signInMember(harness, page, baseURL!, [{ tool: "translator", projects: ["org:fake/1"] }, { tool: "todo" }]);
  const sent = trackSignals(page);
  await page.goto("/status");
  await expect(page.getByTestId("no-access-page")).toBeVisible(T10);

  await page.getByTestId("nav-todo-board").click();
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  await expectOpens(harness, { todo: 1 });
  expect(sent).toEqual(["todo"]);
});

// ---------------------------------------------------------------------------
// AC-10
// ---------------------------------------------------------------------------

test("AC-10 Tab ẩn không tính", async ({ page, harness }) => {
  // Trang ẩn ngay từ lúc tải (mở trong tab nền).
  await page.addInitScript(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    Object.defineProperty(document, "hasFocus", { configurable: true, value: () => false });
  });
  const sent = trackSignals(page);
  await page.goto("/todo");
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  await expect(page.getByTestId("todo-sticky-name")).toBeVisible(T10);
  expect(sent, "chưa gửi gì khi tab còn ẩn").toEqual([]);
  expect(await opens(harness)).toEqual({});

  await setTabHidden(page, false);
  await expectOpens(harness, { todo: 1 });

  await page.getByTestId("nav-catchup-memos").click();
  await expectOpens(harness, { todo: 1, "slack-catchup": 1 });
  expect(sent).toEqual(["todo", "slack-catchup"]);
});

// ---------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------

test("AC-11 Quay lại sau khi để lâu", async ({ page, harness }) => {
  await page.clock.install();
  const sent = trackSignals(page);
  await page.goto("/todo");
  await expectOpens(harness, { todo: 1 });

  // Đang xem lâu rồi mới rời một lúc ngắn: 5 phút tính từ lúc rời, không từ lần báo trước.
  await page.clock.fastForward("10:00");
  await awayFor(page, "01:00");
  // Hai lần rời ngắn không cộng dồn.
  await awayFor(page, "04:50");
  // Từ 5 phút trở lên: thêm đúng một lượt, dù `visibilitychange` và `focus` cùng báo quay lại.
  await awayFor(page, "05:00");
  await expectOpens(harness, { todo: 2 });

  await page.getByTestId("nav-catchup-memos").click();
  await expectOpens(harness, { todo: 2, "slack-catchup": 1 });
  expect(sent).toEqual(["todo", "todo", "slack-catchup"]);
});

test("AC-11 Tab luôn hiện ở màn hình phụ thì tính là quay lại khi cửa sổ được chọn lại", async ({ page, harness }) => {
  await page.clock.install();
  const sent = trackSignals(page);
  await page.goto("/todo");
  await expectOpens(harness, { todo: 1 });

  await page.clock.fastForward("10:00");
  await unfocusedFor(page, "04:50");
  await unfocusedFor(page, "05:00");
  await expectOpens(harness, { todo: 2 });

  await page.getByTestId("nav-catchup-memos").click();
  await expectOpens(harness, { todo: 2, "slack-catchup": 1 });
  expect(sent).toEqual(["todo", "todo", "slack-catchup"]);
});

test("AC-11 Quay lại sau khi để lâu ở trang Tài khoản thì không báo", async ({ page, harness }) => {
  await page.clock.install();
  const sent = trackSignals(page);
  await page.goto("/todo");
  await expectOpens(harness, { todo: 1 });

  await page.getByTestId("sidebar-account").click();
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  await awayFor(page, "06:00");

  await page.getByTestId("nav-catchup-memos").click();
  await expectOpens(harness, { todo: 1, "slack-catchup": 1 });
  expect(sent).toEqual(["todo", "slack-catchup"]);
});

// ---------------------------------------------------------------------------
// AC-12
// ---------------------------------------------------------------------------

for (const failure of ["server trả 500", "mạng hỏng"] as const) {
  test(`AC-12 Báo hỏng thì im lặng: ${failure}`, async ({ page, harness: _harness }) => {
    await page.clock.install();
    await page.route("**/api/usage", (route) =>
      failure === "mạng hỏng"
        ? route.abort("failed")
        : route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) }),
    );
    const sent = trackSignals(page);
    await page.goto("/todo");
    await expect.poll(() => sent, T10).toEqual(["todo"]);

    // Màn vẫn dùng được: thêm một sticky (bảng trống hiện sẵn form).
    await page.getByTestId("todo-sticky-name").fill("リリース準備");
    await page.getByTestId("todo-sticky-name").press("Enter");
    await expect(page.getByTestId("todo-board").getByText("リリース準備")).toBeVisible(T10);

    // Tua nhiều nhịp để mọi hẹn giờ gửi lại (nếu có) kịp chạy, rồi mở màn khác: chỉ thêm đúng một request của màn mới.
    for (let i = 0; i < 3; i++) await page.clock.fastForward("01:00");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(sent).toEqual(["todo"]);

    await page.getByTestId("nav-catchup-memos").click();
    await expect(page.getByTestId("catchup-memos-page")).toBeVisible(T10);
    await expect.poll(() => sent, T10).toEqual(["todo", "slack-catchup"]);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}
