// @story: 104
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const NOW_5M = "2026-12-01T03:05:00Z";
const NOW_11M = "2026-12-01T03:11:00Z";
const T10 = { timeout: 10_000 };

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const WORKLOG_MEMBER = "chi-worklog";
const WORKLOG_MEMBER_PASSWORD = "mat-khau-chi-worklog-1";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];
const WORKLOG_ONLY = [{ tool: "worklog-assistant" }];

const UNMATCHED_TEXT = "Chưa khớp GitHub, đang hiện tất cả";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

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
const issueA = () => issue("I_A", 12, "ログイン画面が崩れる", NOW);
const issueB = () => issue("I_B", 13, "新しい課題B", "2026-12-01T02:30:00Z");

/** "Một board": BASELINE rỗng rồi phát hiện I_A, I_B và dịch lúc NOW (cả hai chưa đọc với fake-user, như 006b). */
async function oneBoard(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([issueA(), issueB()]);
  await harness.runPoll();
  await harness.runTranslation();
}

/** "Member DN": member `dong-nghiep` có translator trên org:fake/1. */
async function createMemberDN(harness: Harness) {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, ONLY_P1);
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 031/103). */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

const bell = (page: Page) => page.getByTestId("bell");
const bellCount = (page: Page) => page.getByTestId("bell-count");
const bellPanel = (page: Page) => page.getByTestId("bell-panel");
const bellItems = (page: Page) => page.getByTestId("bell-item");
const bellStatus = (page: Page) => page.getByTestId("bell-github-status");
const bellLogin = (page: Page) => page.getByTestId("bell-github-login");

const section = (page: Page) => page.getByTestId("account-github");
const ghLogin = (page: Page) => page.getByTestId("account-github-login");
const ghSource = (page: Page) => page.getByTestId("account-github-source");
const ghStatus = (page: Page) => page.getByTestId("account-github-status");
const ghInput = (page: Page) => page.getByTestId("account-github-input");
const ghSave = (page: Page) => page.getByTestId("account-github-save");

/** Mở panel chuông (nếu đang đóng) và chờ dữ liệu tải xong. */
async function openBell(page: Page) {
  await expect(bell(page)).toBeVisible(T10);
  if (await bellPanel(page).isHidden()) await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  await expect(page.getByTestId("bell-loading")).toHaveCount(0, T10);
}
async function closeBell(page: Page) {
  if (await bellPanel(page).isVisible()) await bell(page).press("Escape");
  await expect(bellPanel(page)).toBeHidden();
}

const isGitHubLoginGet = (url: string, method: string) =>
  method === "GET" && new URL(url).pathname === "/api/account/github-login";
const isUnreadGet = (url: string, method: string) => method === "GET" && new URL(url).pathname === "/api/unread";

/** Mở "/account" và chờ mục GitHub login tải xong (có trạng thái). */
async function openAccount(page: Page) {
  await page.goto("/account");
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  await expect(ghStatus(page)).toBeVisible(T10);
}

/**
 * Tải lại "/account" và chờ cả hai lần đọc làm được tra lười (D-2) trả lời: `GET /api/account/github-login` (mục trên trang)
 * và `GET /api/unread` (chuông ở sidebar). Sau đó số lần tra của GitHub giả đã ổn định, không cần chờ thêm.
 */
async function reloadAccountSettled(page: Page) {
  await Promise.all([
    page.waitForResponse((r) => isGitHubLoginGet(r.url(), r.request().method())),
    page.waitForResponse((r) => isUnreadGet(r.url(), r.request().method())),
    page.reload(),
  ]);
  await expect(ghStatus(page)).toBeVisible(T10);
}

/** Tải lại "/" (chờ `GET /api/unread` trả lời) rồi mở chuông. */
async function reloadHomeAndOpenBell(page: Page) {
  await Promise.all([page.waitForResponse((r) => isUnreadGet(r.url(), r.request().method())), page.reload()]);
  await openBell(page);
}

/** Admin (trang `page`) sửa username của một thành viên trên màn Thành viên (033). */
async function adminRenameMember(page: Page, from: string, to: string) {
  await page.goto("/admin/members");
  const row: Locator = page
    .getByTestId("member-row")
    .filter({ has: page.getByTestId("member-username").filter({ hasText: new RegExp(`^${from}$`) }) });
  await expect(row).toBeVisible(T10);
  await row.getByTestId("member-actions").click();
  await expect(row.getByTestId("member-actions-menu")).toBeVisible(T10);
  await row.getByTestId("member-edit-username").click();
  await row.getByTestId("member-username-input").fill(to);
  await row.getByTestId("member-username-save").click();
  await expect(
    page.getByTestId("member-row").getByTestId("member-username").filter({ hasText: new RegExp(`^${to}$`) }),
  ).toBeVisible(T10);
}

test("AC-10 E2E: mặc định harness chưa khớp, chuông không lọc", async ({ page, harness }) => {
  await oneBoard(harness);

  await page.goto("/");
  await expect(bellCount(page)).toHaveText("2", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(2, T10);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "unmatched", T10);
  await expect(bellStatus(page)).toContainText(UNMATCHED_TEXT);
  await expect(bellLogin(page)).toHaveCount(0);

  // 084 AC-4: Tab đầu tiên trong panel vẫn tới "Đánh dấu tất cả đã đọc" (dòng trạng thái nằm sau nút theo DOM).
  await closeBell(page);
  await bell(page).focus();
  await page.keyboard.press("Enter");
  await expect(bellPanel(page)).toBeVisible();
  await expect(bellStatus(page)).toBeVisible(T10);
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("bell-mark-all-read")).toBeFocused();

  await page.getByTestId("bell-github-link").click();
  await expect(page).toHaveURL(/\/account$/, T10);
  await expect(bellPanel(page)).toBeHidden();
  await expect(section(page)).toBeVisible(T10);
  await expect(ghLogin(page)).toContainText(ADMIN, T10);
  await expect(ghSource(page)).toHaveAttribute("data-source", "username");
  await expect(ghStatus(page)).toHaveAttribute("data-state", "not_found", T10);
});

test("AC-11 E2E: khớp sau khi GitHub có login, có cache", async ({ page, harness }) => {
  await oneBoard(harness);
  await harness.setGitHubUsers(["Fake-User"]);

  await openAccount(page);
  await expect(ghStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(ghStatus(page)).toContainText("Fake-User");

  await page.goto("/");
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellLogin(page)).toHaveText("Fake-User");
  // Từ 105, đã khớp thì chuông chỉ tính issue liên quan: board này không có issue nào liên quan tới Fake-User.
  await expect(bellCount(page)).toHaveCount(0);
  await expect(page.getByTestId("bell-empty")).toContainText("Không có issue liên quan chưa đọc.", T10);

  // Kết quả tra được dùng lại (cache 24 giờ): ba lần tải lại "/" không tra lại GitHub.
  for (let i = 0; i < 3; i++) {
    await reloadHomeAndOpenBell(page);
    await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
    await expect(bellLogin(page)).toHaveText("Fake-User");
  }
  expect(await harness.gitHubUserLookups()).toBe(1);
});

test("AC-12 E2E: tự sửa login, dùng username, lỗi nhập, người khác không đổi", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await createMemberDN(harness);
  await harness.setGitHubUsers(["dn-github"]);

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    await openAccount(m);
    await expect(ghLogin(m)).toContainText(MEMBER);

    await ghInput(m).fill(" @dn-github ");
    await ghSave(m).click();
    await expect(ghStatus(m)).toHaveAttribute("data-state", "matched", T10);
    await expect(ghLogin(m)).toContainText("dn-github", T10);
    await expect(ghSource(m)).toHaveAttribute("data-source", "custom", T10);

    // Chuông của tab đang mở cập nhật sau khi lưu, không tải lại trang.
    await openBell(m);
    await expect(bellStatus(m)).toHaveAttribute("data-state", "matched", T10);
    await expect(bellLogin(m)).toHaveText("dn-github", T10);
    await closeBell(m);

    await ghInput(m).fill("a b");
    await ghSave(m).click();
    await expect(m.getByTestId("account-github-error")).toBeVisible(T10);
    await expect(m.getByTestId("account-github-error")).toHaveAttribute("data-kind", "syntax");

    await openAccount(m);
    await expect(ghLogin(m)).toContainText("dn-github", T10);
    await expect(ghSource(m)).toHaveAttribute("data-source", "custom");

    await m.getByTestId("account-github-use-username").click();
    await expect(ghLogin(m)).toContainText(MEMBER, T10);
    await expect(ghSource(m)).toHaveAttribute("data-source", "username", T10);
    await expect(ghStatus(m)).toHaveAttribute("data-state", "not_found", T10);
  } finally {
    await ctx.close();
  }

  // Người khác (fake-user, context mặc định) không đổi.
  await openAccount(page);
  await expect(ghLogin(page)).toContainText(ADMIN, T10);
  await expect(ghSource(page)).toHaveAttribute("data-source", "username");
});

test("AC-13 E2E: lỗi tra không chặn, không ăn lỗi của poller, thử lại sau 10 phút", async ({ page, harness }) => {
  await oneBoard(harness);
  await harness.failGitHubUserLookup(1, "network");

  await openAccount(page);
  await expect(ghStatus(page)).toHaveAttribute("data-state", "unchecked", T10);
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "unmatched", T10);
  await closeBell(page);

  // Còn trong 10 phút sau lần tra lỗi: không tra lại dù GitHub giả đã biết login.
  await harness.setGitHubUsers(["fake-user"]);
  await harness.setClock(NOW_5M);
  const before = await harness.gitHubUserLookups();
  await reloadAccountSettled(page);
  await expect(ghStatus(page)).toHaveAttribute("data-state", "unchecked", T10);
  expect(await harness.gitHubUserLookups()).toBe(before);

  await harness.setClock(NOW_11M);
  await reloadAccountSettled(page);
  await expect(ghStatus(page)).toHaveAttribute("data-state", "matched", T10);

  // Lỗi cài cho poller vẫn còn nguyên sau khi trang và chuông đã tra login.
  await harness.failGitHub(1, "network");
  await page.goto("/");
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  const report = await harness.runPoll();
  expect(report).toMatchObject({ status: "FAIL", cause: { type: "github", reason: "network" } });
});

test("AC-14 E2E: admin đổi username, login theo username đổi theo", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await createMemberDN(harness);
  await harness.setGitHubUsers(["dn-moi"]);
  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();

    await adminRenameMember(page, MEMBER, "dn-moi");

    await openAccount(m);
    await expect(ghLogin(m)).toContainText("dn-moi", T10);
    await expect(ghSource(m)).toHaveAttribute("data-source", "username");
    await expect(ghStatus(m)).toHaveAttribute("data-state", "matched", T10);

    await ghInput(m).fill("dn-github");
    await ghSave(m).click();
    await expect(ghSource(m)).toHaveAttribute("data-source", "custom", T10);
    await expect(ghLogin(m)).toContainText("dn-github", T10);

    await adminRenameMember(page, "dn-moi", "dn-ba");

    await openAccount(m);
    await expect(ghLogin(m)).toContainText("dn-github", T10);
    await expect(ghSource(m)).toHaveAttribute("data-source", "custom");
  } finally {
    await ctx.close();
  }
});

test("AC-15 E2E: không có translator thì không có mục GitHub login", async ({ browser, baseURL, harness }) => {
  await harness.createAccount({ username: WORKLOG_MEMBER, password: WORKLOG_MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(WORKLOG_MEMBER, WORKLOG_ONLY);

  const ctx = await contextAs(harness, browser, baseURL!, WORKLOG_MEMBER);
  try {
    const w = await ctx.newPage();
    await w.goto("/account");
    await expect(w.getByTestId("account-page")).toBeVisible(T10);
    await expect(w.getByTestId("account-username")).toContainText(WORKLOG_MEMBER, T10);
    await expect(section(w)).toHaveCount(0);
    await expect(bell(w)).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});
