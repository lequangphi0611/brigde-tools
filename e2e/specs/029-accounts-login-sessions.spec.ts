// @story: 029
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Browser, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const NOW_PLUS_15M = "2026-12-01T03:15:01Z";
const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const TITLE_A = "ログイン画面が崩れる";

const OLD_PASSWORD = "fake-password-123";
const NEW_PASSWORD = "mat-khau-moi-12";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

// Địa chỉ client giả không được rò sang test khác (kể cả test không khai harness ở spec khác).
test.afterEach(async ({ harness }) => {
  await harness.setClientAddress(null).catch(() => undefined);
});

function issue(nodeId: string, repo: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo,
    number,
    url: `https://ghes.example/${repo}/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
const issueA = () => issue("I_A", "acme/web", 12, TITLE_A);
const issueD = () => issue("I_D", "acme/web", 13, "別の課題D", { updatedAt: "2026-12-01T02:00:00Z" });
const issueY = () => issue("I_Y", "acme/web", 20, "二枚目の課題Y", { updatedAt: "2026-12-01T02:30:00Z" });

const rowIds = (page: Page) => page.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));

/** BASELINE rỗng rồi phát hiện issue I_A; có dịch hay không tuỳ `translate`. */
async function seedIssueA(harness: Harness, translate = false) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA()]);
  await harness.runPoll();
  if (translate) await harness.runTranslation();
}

/** Hai project như 048: A trên cả hai board, D chỉ fake/1, Y chỉ fake/2. */
async function twoProjects(harness: Harness) {
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [issueA(), issueD()] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueA(), issueY()] });
  await harness.runPoll();
}

/** Browser context thứ hai mang cookie phiên đã cho (tài khoản khác hoặc cùng tài khoản, máy khác). */
async function contextWithSession(browser: Browser, baseURL: string, session: { cookieName: string; token: string }) {
  const context = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return context;
}

async function login(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

async function changePassword(page: Page, current: string, next: string, confirm = next) {
  await page.getByTestId("account-current-password").fill(current);
  await page.getByTestId("account-new-password").fill(next);
  await page.getByTestId("account-new-password-confirm").fill(confirm);
  await page.getByTestId("account-password-submit").click();
}

const inboxHeading = (page: Page) => page.getByRole("heading", { name: "Inbox", exact: true });

test("AC-19 Chưa có admin: thiết lập admin lần đầu, điền sẵn login của gh", async ({ page, context, harness }) => {
  await harness.clearAccounts();
  await context.clearCookies();

  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/, T10);
  await expect(page.getByTestId("setup-page")).toBeVisible(T10);
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);
  await expect(page.getByTestId("setup-username")).toHaveValue("fake-user", T10);

  await page.getByTestId("setup-password").fill("mat-khau-admin-1");
  await page.getByTestId("setup-password-confirm").fill("mat-khau-admin-1");
  await page.getByTestId("setup-submit").click();

  await expect(page).toHaveURL(/\/$/, T10);
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect(page.getByTestId("sidebar-user")).toContainText("fake-user", T10);

  await page.reload();
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect(page.getByTestId("sidebar-user")).toContainText("fake-user", T10);
});

test("AC-20 Thiết lập khi gh lỗi và kiểm form", async ({ page, context, harness }) => {
  await harness.clearAccounts();
  await context.clearCookies();
  await harness.failGitHub(1, "not_authenticated");

  const setupPosts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/setup") setupPosts.push(req.url());
  });

  await page.goto("/setup");
  await expect(page.getByTestId("setup-username")).toBeVisible(T10);
  await expect(page.getByTestId("setup-username")).toHaveValue("");

  // Username trống.
  await page.getByTestId("setup-submit").click();
  await expect(page.getByTestId("setup-error")).toContainText("Nhập username GitHub", T10);
  await expect(page).toHaveURL(/\/setup$/);

  // Mật khẩu quá ngắn.
  await page.getByTestId("setup-username").fill("octo-cat");
  await page.getByTestId("setup-password").fill("ngan");
  await page.getByTestId("setup-password-confirm").fill("ngan");
  await page.getByTestId("setup-submit").click();
  await expect(page.getByTestId("setup-error")).toContainText("ít nhất 10 ký tự", T10);

  // Nhắc lại không khớp.
  await page.getByTestId("setup-password").fill("mat-khau-admin-1");
  await page.getByTestId("setup-password-confirm").fill("mat-khau-admin-2");
  await page.getByTestId("setup-submit").click();
  await expect(page.getByTestId("setup-error")).toContainText("không khớp", T10);
  expect(setupPosts).toHaveLength(0);

  // Sửa cho khớp.
  await page.getByTestId("setup-password-confirm").fill("mat-khau-admin-1");
  await page.getByTestId("setup-submit").click();
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(page.getByTestId("sidebar-user")).toContainText("octo-cat", T10);
  expect(setupPosts).toHaveLength(1);
});

test("AC-21 Mở thiết lập từ máy khác bị từ chối", async ({ page, context, harness }) => {
  await harness.clearAccounts();
  await context.clearCookies();
  await harness.setClientAddress("192.168.1.20");

  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/, T10);
  const denied = page.getByTestId("setup-remote-denied");
  await expect(denied).toBeVisible(T10);
  await expect(denied).toContainText("Chưa có tài khoản admin. Mở app trên chính máy đang chạy app để tạo admin.");
  await expect(page.getByTestId("setup-username")).toHaveCount(0);
});

test("AC-22 Đã có admin thì không vào được trang thiết lập", async ({ page, context }) => {
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(inboxHeading(page)).toBeVisible(T10);

  await context.clearCookies();
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/login/, T10);
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
});

test("AC-23 Chưa đăng nhập, đăng nhập rồi về đúng trang (như bấm toast)", async ({ page, context, harness }) => {
  await seedIssueA(harness, true);
  await context.clearCookies();

  await page.goto("/issues/I_A");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect.poll(() => new URL(page.url()).pathname, T10).toBe("/login");
  expect(new URL(page.url()).searchParams.get("redirect")).toBe("/issues/I_A");
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);
  await expect(page.getByTestId("issue-page")).toHaveCount(0);

  await login(page, "FAKE-USER", OLD_PASSWORD);
  await expect(page).toHaveURL(/\/issues\/I_A$/, T10);
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(page.getByTestId("issue-title-ja")).toContainText(TITLE_A, T10);

  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/, T10);
});

test("AC-24 Đăng nhập sai và bị chặn tạm thời", async ({ page, context, harness }) => {
  await harness.setClock(NOW);
  await context.clearCookies();
  await page.goto("/login");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);

  const wrong = "Sai username hoặc mật khẩu.";
  await login(page, "fake-user", "mat-khau-sai-0001");
  await expect(page.getByTestId("login-error")).toContainText(wrong, T10);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByTestId("login-password")).toHaveValue("");

  await login(page, "khong-ton-tai", OLD_PASSWORD);
  await expect(page.getByTestId("login-error")).toContainText(wrong, T10);

  // Đủ 5 lần sai cho fake-user (đã có 1), rồi đăng nhập đúng vẫn bị chặn.
  for (let i = 2; i <= 5; i++) {
    await login(page, "fake-user", `mat-khau-sai-000${i}`);
    await expect(page.getByTestId("login-error")).toContainText(wrong, T10);
    await expect(page.getByTestId("login-password")).toHaveValue("");
  }
  await login(page, "fake-user", OLD_PASSWORD);
  await expect(page.getByTestId("login-error")).toContainText("Sai quá nhiều lần. Thử lại sau 15 phút.", T10);
  await expect(page).toHaveURL(/\/login/);

  await harness.setClock(NOW_PLUS_15M);
  await login(page, "fake-user", OLD_PASSWORD);
  await expect(page).toHaveURL(/\/$/, T10);
});

test("AC-25 Đăng xuất", async ({ page, harness }) => {
  await seedIssueA(harness);
  await page.goto("/");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/login/, T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);

  const res = await page.request.get("/api/issues");
  expect(res.status()).toBe(401);
});

test("AC-26 Phiên mất hiệu lực khi trang đang mở", async ({ page, browser, baseURL, harness }) => {
  await seedIssueA(harness);
  await page.goto("/");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  expect(await rowIds(page)).toEqual(["I_A"]);

  // Nơi khác: đăng nhập fake-user rồi đổi mật khẩu → thu hồi mọi phiên cũ.
  const other = await browser.newContext({ baseURL: baseURL!, timezoneId: "Asia/Ho_Chi_Minh" });
  try {
    const otherPage = await other.newPage();
    await otherPage.goto("/login");
    await login(otherPage, "fake-user", OLD_PASSWORD);
    await expect(otherPage).toHaveURL(/\/$/, T10);
    await otherPage.getByTestId("sidebar-account").click();
    await expect(otherPage).toHaveURL(/\/account$/, T10);
    await changePassword(otherPage, OLD_PASSWORD, NEW_PASSWORD);
    await expect(otherPage.getByTestId("account-password-done")).toBeVisible(T10);
  } finally {
    await other.close();
  }

  // Lần làm mới kế tiếp (≤ 10 giây) của trang đang mở bị đẩy về /login.
  await expect.poll(() => new URL(page.url()).pathname, T15).toBe("/login");
  expect(new URL(page.url()).searchParams.get("redirect")).toBe("/");

  await login(page, "fake-user", NEW_PASSWORD);
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  expect(await rowIds(page)).toEqual(["I_A"]);
});

test("AC-27 Tự đổi mật khẩu", async ({ page, browser, baseURL, harness }) => {
  // Một context khác đã đăng nhập fake-user trước đó.
  const session = await harness.createSession("fake-user");
  const other = await contextWithSession(browser, baseURL!, session);
  try {
    const otherPage = await other.newPage();
    await otherPage.goto("/");
    await expect(inboxHeading(otherPage)).toBeVisible(T10);

    await page.goto("/");
    await expect(inboxHeading(page)).toBeVisible(T10);
    await page.getByTestId("sidebar-account").click();
    await expect(page).toHaveURL(/\/account$/, T10);
    await expect(page.getByTestId("account-page")).toBeVisible(T10);
    await expect(page.getByTestId("account-username")).toContainText("fake-user");

    // Mật khẩu hiện tại sai.
    await changePassword(page, "mat-khau-hien-tai-sai", NEW_PASSWORD);
    await expect(page.getByTestId("account-password-error")).toContainText("Mật khẩu hiện tại không đúng.", T10);

    // Mật khẩu mới quá ngắn.
    await changePassword(page, OLD_PASSWORD, "ngan");
    await expect(page.getByTestId("account-password-error")).toContainText("ít nhất 10 ký tự", T10);

    // Đổi thành công.
    await changePassword(page, OLD_PASSWORD, NEW_PASSWORD);
    await expect(page.getByTestId("account-password-done")).toBeVisible(T10);
    await expect(page.getByTestId("account-password-done")).toContainText("Đã đổi mật khẩu.");
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/, T10);
    await expect(inboxHeading(page)).toBeVisible(T10);

    // Phiên ở context khác bị thu hồi.
    await otherPage.goto("/");
    await expect(otherPage).toHaveURL(/\/login/, T10);

    // Mật khẩu cũ không còn dùng được, mật khẩu mới thì được.
    await login(otherPage, "fake-user", OLD_PASSWORD);
    await expect(otherPage.getByTestId("login-error")).toBeVisible(T10);
    await login(otherPage, "fake-user", NEW_PASSWORD);
    await expect(otherPage).toHaveURL(/\/$/, T10);
    await expect(inboxHeading(otherPage)).toBeVisible(T10);
  } finally {
    await other.close();
  }
});

test("AC-28 Project đang xem theo từng người dùng", async ({ page, browser, baseURL, harness }) => {
  await twoProjects(harness);
  await harness.createAccount({ username: "dong-nghiep", password: "mat-khau-dong-nghiep-1", role: "admin" });
  const session = await harness.createSession("dong-nghiep");
  const other = await contextWithSession(browser, baseURL!, session);
  try {
    await page.goto("/");
    await expect(page.getByTestId("sidebar-project-name")).toContainText(TITLE_1, T10);

    // fake-user đổi sang "Bảng thứ hai".
    await page.getByTestId("sidebar-project").click();
    await expect(page).toHaveURL(/\/projects$/, T10);
    await page
      .getByTestId("project-switch-page")
      .getByTestId("viewing-project-option")
      .filter({ hasText: TITLE_2 })
      .click();
    await expect(page).not.toHaveURL(/\/projects$/, T10);
    await expect(page.getByTestId("sidebar-project-name")).toContainText(TITLE_2, T10);

    // Đồng nghiệp vẫn ở project mặc định.
    const otherPage = await other.newPage();
    await otherPage.goto("/");
    await expect(otherPage.getByTestId("sidebar-project-name")).toContainText(TITLE_1, T10);
    await expect.poll(() => rowIds(otherPage), T10).toEqual(["I_A", "I_D"]);

    // fake-user tải lại vẫn thấy lựa chọn của mình.
    await page.goto("/");
    await expect(page.getByTestId("sidebar-project-name")).toContainText(TITLE_2, T10);
  } finally {
    await other.close();
  }
});
