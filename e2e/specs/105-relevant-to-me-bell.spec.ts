// @story: 105
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
/** Bản dịch "sau mốc" của tài khoản tạo lúc NOW (như 103). */
const NOW_1 = "2026-12-01T03:01:00Z";
const NOW_2 = "2026-12-01T03:02:00Z";
const T10 = { timeout: 10_000 };
const OBSERVE_MS = 7_000;

const ADMIN = "fake-user";
const ADMIN_2 = "quan-tri-2";
const ADMIN_2_PASSWORD = "mat-khau-quan-tri-2-a";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const MEMBER_LOGIN = "dn-github";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

const TITLE_A = "ログイン画面が崩れる";
const TITLE_M = "古い課題M";

/** Câu khoá (D-7). */
const MATCHED_TEXT = "Đang lọc theo";
const MATCHED_EMPTY_TEXT = "Không có issue liên quan chưa đọc.";
const UNMATCHED_TEXT = "Chưa khớp GitHub, đang hiện tất cả";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function comment(nodeId: string, body: string, createdAt: string, author: string | null): SeedComment {
  return { nodeId, author, body, createdAt, updatedAt: createdAt };
}
function issue(nodeId: string, number: number, title: string, updatedAt: string, over: Partial<SeedIssue> = {}): SeedIssue {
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
    ...over,
  };
}

/** Issue của AC-15: I_A assign "Fake-User"; I_B không gì; I_C có @fake-user; I_D có comment của fake-user; I_E mention trong inline code. */
const issueA = (over: Partial<SeedIssue> = {}) => issue("I_A", 12, TITLE_A, NOW, over);
const issueB = (over: Partial<SeedIssue> = {}) => issue("I_B", 13, "新しい課題B", "2026-12-01T02:50:00Z", over);
const issueC = () =>
  issue("I_C", 14, "課題C", "2026-12-01T02:40:00Z", {
    comments: [comment("C_C1", "@fake-user 確認お願いします", "2026-12-01T02:40:00Z", MEMBER)],
  });
const issueD = () =>
  issue("I_D", 15, "課題D", "2026-12-01T02:30:00Z", {
    comments: [comment("C_D1", "対応します。", "2026-12-01T02:30:00Z", ADMIN)],
  });
const issueE = () =>
  issue("I_E", 16, "課題E", "2026-12-01T02:20:00Z", {
    comments: [comment("C_E1", "`@fake-user` を参照", "2026-12-01T02:20:00Z", "tanaka")],
  });
/** Board của AC-15/16; `assigneesA` đổi assignee của I_A mà giữ nguyên `updatedAt` (mô phỏng A1 = `not_bumped`). */
const relevanceBoard = (assigneesA: string[] = ["Fake-User"]) => [
  issueA({ assignees: assigneesA }),
  issueB(),
  issueC(),
  issueD(),
  issueE(),
];

/** "Một board": BASELINE rỗng rồi phát hiện `issues` và dịch, tại giờ hiện tại của đồng hồ harness (như 006b/104). */
async function oneBoard(harness: Harness, issues: SeedIssue[]) {
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues(issues);
  await harness.runPoll();
  await harness.runTranslation();
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 031/103/104). */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}
/** Chạy `body` với một trang đã đăng nhập là `username` (context riêng) rồi đóng context. */
async function asUser(
  harness: Harness,
  browser: Browser,
  baseURL: string | undefined,
  username: string,
  body: (page: Page) => Promise<void>,
) {
  const ctx = await contextAs(harness, browser, baseURL!, username);
  try {
    await body(await ctx.newPage());
  } finally {
    await ctx.close();
  }
}

const bell = (page: Page) => page.getByTestId("bell");
const bellCount = (page: Page) => page.getByTestId("bell-count");
const bellPanel = (page: Page) => page.getByTestId("bell-panel");
const bellItems = (page: Page) => page.getByTestId("bell-item");
const bellItem = (page: Page, id: string): Locator => page.locator(`[data-testid="bell-item"][data-issue-id="${id}"]`);
const bellEmpty = (page: Page) => page.getByTestId("bell-empty");
const bellStatus = (page: Page) => page.getByTestId("bell-github-status");
const bellLogin = (page: Page) => page.getByTestId("bell-github-login");
const rows = (page: Page) => page.getByTestId("issue-row");
const rowOf = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const unreadMark = (page: Page, id: string) => rowOf(page, id).getByTestId("issue-row-unread");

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

/**
 * "Khớp": mở "/" để lần tra lười của chuông ghi kết quả `matched` (104 D-2), rồi chờ dòng trạng thái chuông báo đã khớp.
 * Phải xảy ra **trước** `runPoll` có đổi assignee (port D-3 chỉ đọc kết quả tra đã lưu).
 */
async function matchOnHome(page: Page, login: string) {
  await page.goto("/");
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellLogin(page)).toHaveText(login, T10);
  await closeBell(page);
}

/** Mở trang issue (tự đánh dấu đã đọc, 103) và chờ lệnh đọc `PUT /api/issues/:id/read` trả lời thành công. */
async function openIssueAndRead(page: Page, id: string) {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `/api/issues/${id}/read`),
    page.goto(`/issues/${id}`),
  ]);
  expect(res.ok()).toBe(true);
}

/** Chờ đủ cửa sổ quan sát trong trang (không dùng waitForTimeout; như 103). */
async function observe(page: Page, ms = OBSERVE_MS) {
  await page.evaluate((n) => new Promise<void>((resolve) => setTimeout(resolve, n)), ms);
}

/** Dữ liệu chung của AC-15/16: khớp fake-user, board năm issue, mở Inbox tab Tất cả (107) thấy chuông 3 (trước khi đánh dấu). */
async function matchedRelevanceBoard(page: Page, harness: Harness) {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await oneBoard(harness, relevanceBoard());

  await page.goto("/?view=all");
  await expect(bellCount(page)).toHaveText("3", T10);
}

test("AC-15 E2E: chuông đã khớp chỉ đếm liên quan, tab Tất cả không lọc", async ({ page, harness }) => {
  await matchedRelevanceBoard(page, harness);

  await openBell(page);
  await expect(bellItems(page)).toHaveCount(3, T10);
  for (const id of ["I_A", "I_C", "I_D"]) await expect(bellItem(page, id)).toBeVisible();
  for (const id of ["I_B", "I_E"]) await expect(bellItem(page, id)).toHaveCount(0);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellStatus(page)).toContainText(MATCHED_TEXT);
  await expect(bellLogin(page)).toHaveText(ADMIN);
  await closeBell(page);

  // Tab Tất cả không lọc: đủ 5 dòng, cả 5 chưa đọc.
  await expect(rows(page)).toHaveCount(5, T10);
  for (const id of ["I_A", "I_B", "I_C", "I_D", "I_E"]) await expect(unreadMark(page, id)).toBeVisible(T10);

  await openBell(page);
  await page.getByTestId("bell-mark-all-read").click();
  await expect(bellCount(page)).toHaveCount(0, T10);
  await expect(bellEmpty(page)).toBeVisible(T10);
  await expect(bellEmpty(page)).toContainText(MATCHED_EMPTY_TEXT);
  await closeBell(page);

  // "Đánh dấu tất cả" chỉ đụng issue đang đếm trên chuông.
  for (const id of ["I_B", "I_E"]) await expect(unreadMark(page, id)).toBeVisible(T10);
  for (const id of ["I_A", "I_C", "I_D"]) await expect(unreadMark(page, id)).toHaveCount(0, T10);
});

test("AC-16 E2E: bỏ assign thì rời chuông", async ({ page, harness }) => {
  await matchedRelevanceBoard(page, harness);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(3, T10);
  await expect(bellItem(page, "I_A")).toBeVisible();

  // I_A bỏ assign, `updatedAt` giữ nguyên; không tải lại trang.
  await harness.setClock(NOW_1);
  await harness.seedIssues(relevanceBoard([]));
  await harness.runPoll();

  await expect(bellCount(page)).toHaveText("2", T10);
  await openBell(page);
  await expect(bellItem(page, "I_A")).toHaveCount(0, T10);
  await expect(bellItems(page)).toHaveCount(2, T10);
  await closeBell(page);

  await expect(unreadMark(page, "I_A")).toBeVisible(T10);
});

test("AC-17 E2E: vừa được assign → chưa đọc dù không có bản dịch mới", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await harness.createAccount({ username: ADMIN_2, password: ADMIN_2_PASSWORD, role: "admin" });
  await harness.setGitHubUsers([ADMIN, ADMIN_2]);
  await matchOnHome(page, ADMIN);
  await asUser(harness, browser, baseURL, ADMIN_2, (a2) => matchOnHome(a2, ADMIN_2));

  await harness.setClock(NOW_1);
  await oneBoard(harness, [issueA(), issueB()]);

  await openIssueAndRead(page, "I_A");
  await openIssueAndRead(page, "I_B");
  await page.goto("/?view=all");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await expect(unreadMark(page, "I_A")).toHaveCount(0, T10);
  await expect(unreadMark(page, "I_B")).toHaveCount(0, T10);
  await expect(bellCount(page)).toHaveCount(0);

  // I_B được assign cho fake-user, `updatedAt` giữ nguyên; không tải lại trang.
  const toastsBefore = (await harness.toasts()).length;
  await harness.setClock(NOW_2);
  await harness.seedIssues([issueA(), issueB({ assignees: [ADMIN] })]);
  await harness.runPoll();

  await expect(bellCount(page)).toHaveText("1", T10);
  await expect(unreadMark(page, "I_B")).toBeVisible(T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(1, T10);
  await expect(bellItems(page).first()).toHaveAttribute("data-issue-id", "I_B");
  await closeBell(page);

  // Không có bản dịch mới, không toast.
  const translation = await harness.runTranslation();
  expect(translation.ok).toBe(0);
  expect((await harness.toasts()).length).toBe(toastsBefore);

  // I_B không liên quan tới quan-tri-2.
  await asUser(harness, browser, baseURL, ADMIN_2, async (a2) => {
    await a2.goto("/?view=all");
    await expect(rowOf(a2, "I_B")).toBeVisible(T10);
    await openBell(a2);
    await expect(bellStatus(a2)).toHaveAttribute("data-state", "matched", T10);
    await expect(bellItem(a2, "I_B")).toHaveCount(0);
    await expect(bellCount(a2)).toHaveCount(0);
  });

  // fake-user mở I_B (panel bên của Inbox): đã thấy lần assign.
  await rowOf(page, "I_B").locator("a").first().click();
  await expect(page.getByTestId("issue-panel")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveCount(0, T10);
  await expect(unreadMark(page, "I_B")).toHaveCount(0, T10);
});

test("AC-18 E2E: issue chỉ có mốc vừa được assign được tải im lặng", async ({ page, harness }) => {
  const issueM = (assignees: string[]) =>
    issue("I_M", 30, TITLE_M, "2026-12-01T02:00:00Z", { body: "古い説明M", assignees });

  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await harness.seedIssues([issueM([])]);
  await harness.runPoll(); // BASELINE: I_M chỉ có mốc
  await matchOnHome(page, ADMIN);

  // I_M được assign cho fake-user, `updatedAt` giữ nguyên.
  await harness.setClock(NOW_1);
  await harness.seedIssues([issueM([ADMIN])]);
  await harness.runPoll();

  await expect(bellCount(page)).toHaveText("1", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(1, T10);
  await expect(bellItem(page, "I_M")).toContainText(TITLE_M, T10);

  const translation = await harness.runTranslation();
  expect(translation.ok).toBe(0);

  await bellItem(page, "I_M").click();
  await expect(page).toHaveURL(/\/issues\/I_M$/, T10);
  await expect(page.getByTestId("issue-title-ja")).toContainText(TITLE_M, T10);
  await expect(page.getByTestId("issue-not-loaded")).toHaveCount(0);
  await expect(bellCount(page)).toHaveCount(0, T10);
});

test("AC-19 E2E: member đã khớp, chuông và Đánh dấu tất cả của riêng mình", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, ONLY_P1);
  await harness.setGitHubUsers([MEMBER_LOGIN]);

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    // DN đặt GitHub login trên /account (104).
    await m.goto("/account");
    await expect(m.getByTestId("account-page")).toBeVisible(T10);
    await expect(m.getByTestId("account-github-status")).toBeVisible(T10);
    await m.getByTestId("account-github-input").fill(MEMBER_LOGIN);
    await m.getByTestId("account-github-save").click();
    await expect(m.getByTestId("account-github-status")).toHaveAttribute("data-state", "matched", T10);

    // Dịch xong sau khi tạo DN.
    await harness.setClock(NOW_1);
    await oneBoard(harness, [issueA({ assignees: [MEMBER_LOGIN] }), issueB()]);

    // fake-user (chưa khớp): chuông không lọc.
    await page.goto("/");
    await expect(bellCount(page)).toHaveText("2", T10);
    await openBell(page);
    await expect(bellStatus(page)).toHaveAttribute("data-state", "unmatched", T10);
    await closeBell(page);

    await m.goto("/?view=all");
    await expect(rowOf(m, "I_B")).toBeVisible(T10);
    await expect(bellCount(m)).toHaveText("1", T10);
    await openBell(m);
    await expect(bellItems(m)).toHaveCount(1, T10);
    await expect(bellItems(m).first()).toHaveAttribute("data-issue-id", "I_A");
    await expect(bellStatus(m)).toHaveAttribute("data-state", "matched", T10);
    await expect(bellLogin(m)).toHaveText(MEMBER_LOGIN);

    await m.getByTestId("bell-mark-all-read").click();
    await expect(bellCount(m)).toHaveCount(0, T10);
    await expect(bellEmpty(m)).toContainText(MATCHED_EMPTY_TEXT, T10);
    await closeBell(m);
    await expect(unreadMark(m, "I_B")).toBeVisible(T10);
    await expect(unreadMark(m, "I_A")).toHaveCount(0, T10);
  } finally {
    await ctx.close();
  }

  // Chuông của fake-user không đổi.
  await page.reload();
  await expect(rowOf(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(2, T10);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "unmatched", T10);
});

test("AC-20 E2E: chưa khớp giữ hành vi cũ, assign không làm chưa đọc", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await oneBoard(harness, [issueA(), issueB()]);

  await page.goto("/");
  await expect(bellCount(page)).toHaveText("2", T10);
  await openBell(page);
  await page.getByTestId("bell-mark-all-read").click();
  await expect(bellCount(page)).toHaveCount(0, T10);
  await closeBell(page);
  await expect(unreadMark(page, "I_A")).toHaveCount(0, T10);
  await expect(unreadMark(page, "I_B")).toHaveCount(0, T10);

  // I_A được assign cho fake-user (chưa khớp), `updatedAt` giữ nguyên.
  await harness.setClock(NOW_1);
  await harness.seedIssues([issueA({ assignees: [ADMIN] }), issueB()]);
  await harness.runPoll();

  await observe(page);
  await expect(bellCount(page)).toHaveCount(0);
  await expect(rowOf(page, "I_A")).toBeVisible();
  await expect(unreadMark(page, "I_A")).toHaveCount(0);

  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "unmatched", T10);
  await expect(bellStatus(page)).toContainText(UNMATCHED_TEXT);
});

test("AC-21 E2E: comment của chính tôi đưa issue vào chuông", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await oneBoard(harness, [issueB()]);

  await matchOnHome(page, ADMIN);
  await page.goto("/?view=all");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveCount(0);
  await expect(unreadMark(page, "I_B")).toBeVisible(T10);
  await rowOf(page, "I_B").getByTestId("issue-row-mark-read").click();
  await expect(unreadMark(page, "I_B")).toHaveCount(0, T10);

  // Comment mới do chính fake-user viết trên I_B.
  await harness.setClock(NOW_2);
  await harness.seedIssues([
    issueB({ updatedAt: NOW_2, comments: [comment("C_B1", "確認しました。", NOW_2, ADMIN)] }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();

  await expect(bellCount(page)).toHaveText("1", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(1, T10);
  await expect(bellItems(page).first()).toHaveAttribute("data-issue-id", "I_B");
});
