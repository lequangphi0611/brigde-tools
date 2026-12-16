// @story: 109
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
/** Bản dịch "sau mốc" của tài khoản tạo lúc NOW (như 103/105). */
const NOW_1 = "2026-12-01T03:01:00Z";
const NOW_2 = "2026-12-01T03:02:00Z";
const T10 = { timeout: 10_000 };

const ADMIN = "fake-user";
const ADMIN_2 = "quan-tri-2";
const ADMIN_2_PASSWORD = "mat-khau-quan-tri-2-a";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const MEMBER_LOGIN = "dn-github";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Câu khoá (D-4, D-6). */
const LABEL_ASSIGNED = "Được assign";
const LABEL_MENTIONED = "Mention bạn";
const LABEL_COMMENTED = "Bạn đã comment";
const MATCHED_EMPTY_HINT = "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.";
const DEFAULT_EMPTY_HINT = "Issue có bản dịch mới sẽ hiện ở đây.";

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

/**
 * Issue chung của spec 109: I_A assign "Fake-User"; I_B không gì; I_C có comment của người khác "@fake-user";
 * I_D có comment do fake-user viết; I_F assign "fake-user" **và** có comment của người khác "@fake-user".
 */
const issueA = (over: Partial<SeedIssue> = {}) => issue("I_A", 12, "ログイン画面が崩れる", NOW, { assignees: ["Fake-User"], ...over });
const issueB = (over: Partial<SeedIssue> = {}) => issue("I_B", 13, "新しい課題B", "2026-12-01T02:50:00Z", over);
const issueC = () =>
  issue("I_C", 14, "課題C", "2026-12-01T02:40:00Z", {
    comments: [comment("C_C1", "@fake-user 確認お願いします", "2026-12-01T02:40:00Z", MEMBER)],
  });
const issueD = () =>
  issue("I_D", 15, "課題D", "2026-12-01T02:30:00Z", {
    comments: [comment("C_D1", "対応します。", "2026-12-01T02:30:00Z", ADMIN)],
  });
/** `assignees` đổi người được assign của I_F mà giữ nguyên `updatedAt` (không đẩy `Issue.updatedAt`). */
const issueF = (assignees: string[] = [ADMIN]) =>
  issue("I_F", 16, "課題F", "2026-12-01T02:20:00Z", {
    assignees,
    comments: [comment("C_F1", "@fake-user レビューお願いします", "2026-12-01T02:20:00Z", MEMBER)],
  });
const reasonBoard = (assigneesF: string[] = [ADMIN]) => [issueA(), issueB(), issueC(), issueD(), issueF(assigneesF)];

/** "Một board": BASELINE rỗng rồi phát hiện `issues` và dịch, tại giờ hiện tại của đồng hồ harness (như 105). */
async function oneBoard(harness: Harness, issues: SeedIssue[]) {
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues(issues);
  await harness.runPoll();
  await harness.runTranslation();
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 103/105). */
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
const bellItem = (page: Page, id: string): Locator => page.locator(`[data-testid="bell-item"][data-issue-id="${id}"]`);
const bellReasons = (page: Page) => page.getByTestId("bell-item-reason");
const reasonOf = (page: Page, id: string): Locator => bellItem(page, id).getByTestId("bell-item-reason");
const bellEmpty = (page: Page) => page.getByTestId("bell-empty");
const bellEmptyHint = (page: Page) => page.getByTestId("bell-empty-hint");
const bellStatus = (page: Page) => page.getByTestId("bell-github-status");
const bellLogin = (page: Page) => page.getByTestId("bell-github-login");
const markAllRead = (page: Page) => page.getByTestId("bell-mark-all-read");
const rowOf = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);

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

/** "Khớp": mở "/" để lần tra lười của chuông ghi `matched` (104 D-2), chờ dòng trạng thái báo đã khớp (như 105). */
async function matchOnHome(page: Page, login: string) {
  await page.goto("/");
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellLogin(page)).toHaveText(login, T10);
  await closeBell(page);
}

/** Mở trang issue (tự đánh dấu đã đọc, 103) và chờ `PUT /api/issues/:id/read` thành công (như 105). */
async function openIssueAndRead(page: Page, id: string) {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `/api/issues/${id}/read`),
    page.goto(`/issues/${id}`),
  ]);
  expect(res.ok()).toBe(true);
}

/** Mục chuông `id` có đúng một nhãn lý do, mã `code`, chữ `text`. */
async function expectReason(page: Page, id: string, code: string, text: string) {
  await expect(reasonOf(page, id)).toHaveCount(1, T10);
  await expect(reasonOf(page, id)).toHaveAttribute("data-reason", code, T10);
  await expect(reasonOf(page, id)).toHaveText(text, T10);
}

/** Đặt dấu trong `window`; còn dấu nghĩa là trang chưa tải lại. */
async function markNoReload(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __noReload109?: boolean }).__noReload109 = true;
  });
}
async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload109?: boolean }).__noReload109 === true)).toBe(true);
}

/** Dữ liệu chung của AC-7/AC-8: khớp fake-user, board I_A, I_B, I_C, I_D, I_F; mở "/" và panel chuông có 4 mục. */
async function matchedReasonBoard(page: Page, harness: Harness) {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await oneBoard(harness, reasonBoard());

  await page.goto("/");
  await expect(bellCount(page)).toHaveText("4", T10);
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellItems(page)).toHaveCount(4, T10);
}

test("AC-7 E2E: mỗi mục chuông có lý do chính", async ({ page, harness }) => {
  await matchedReasonBoard(page, harness);

  for (const id of ["I_A", "I_C", "I_D", "I_F"]) await expect(bellItem(page, id)).toBeVisible();
  await expect(bellItem(page, "I_B")).toHaveCount(0);

  await expectReason(page, "I_A", "assigned", LABEL_ASSIGNED);
  await expectReason(page, "I_C", "mentioned", LABEL_MENTIONED);
  await expectReason(page, "I_D", "commented", LABEL_COMMENTED);
  // Nhiều lý do (assigned + mentioned) → chỉ lý do chính.
  await expectReason(page, "I_F", "assigned", LABEL_ASSIGNED);
  await expect(bellReasons(page)).toHaveCount(4);

  // Nhãn là chữ, không tiêu điểm (D-5).
  for (const id of ["I_A", "I_C", "I_D", "I_F"]) await expect(reasonOf(page, id)).not.toHaveAttribute("tabindex");

  // Mở chuông bằng bàn phím: Tab đầu tiên vẫn tới "Đánh dấu tất cả" (084 AC-4).
  await closeBell(page);
  await bell(page).focus();
  await page.keyboard.press("Enter");
  await expect(bellPanel(page)).toBeVisible();
  await expect(bellItems(page)).toHaveCount(4, T10);
  await expect(bellReasons(page)).toHaveCount(4, T10);
  await page.keyboard.press("Tab");
  await expect(markAllRead(page)).toBeFocused();
});

test("AC-8 E2E: lý do đổi theo dữ liệu, không tải lại trang", async ({ page, harness }) => {
  await matchedReasonBoard(page, harness);
  await expectReason(page, "I_F", "assigned", LABEL_ASSIGNED);
  await expectReason(page, "I_A", "assigned", LABEL_ASSIGNED);
  await markNoReload(page);

  // I_F bỏ assign, `updatedAt` giữ nguyên; panel chuông vẫn mở.
  await harness.setClock(NOW_1);
  await harness.seedIssues(reasonBoard([]));
  await harness.runPoll();

  await expect(bellPanel(page)).toBeVisible();
  await expect(reasonOf(page, "I_F")).toHaveAttribute("data-reason", "mentioned", T10);
  await expect(bellItem(page, "I_F")).toBeVisible();
  await expectReason(page, "I_F", "mentioned", LABEL_MENTIONED);
  await expectReason(page, "I_A", "assigned", LABEL_ASSIGNED);
  await expect(bellItems(page)).toHaveCount(4);
  await expectNoReload(page);
});

test("AC-9 E2E: vừa được assign hiện \"Được assign\"", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await matchOnHome(page, ADMIN);

  await harness.setClock(NOW_1);
  await oneBoard(harness, [issueA(), issueB()]);
  await openIssueAndRead(page, "I_A");
  await openIssueAndRead(page, "I_B");
  await page.goto("/?view=all");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveCount(0, T10);
  await markNoReload(page);

  // I_B được assign cho fake-user, `updatedAt` giữ nguyên.
  await harness.setClock(NOW_2);
  await harness.seedIssues([issueA(), issueB({ assignees: [ADMIN] })]);
  await harness.runPoll();

  await expect(bellCount(page)).toHaveText("1", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(1, T10);
  await expect(bellItem(page, "I_B")).toBeVisible();
  await expectReason(page, "I_B", "assigned", LABEL_ASSIGNED);
  await expectNoReload(page);
});

test("AC-10 E2E: chưa khớp không có lý do; member đã khớp có lý do của riêng mình", async ({ page, browser, baseURL, harness }) => {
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

    await m.goto("/?view=all");
    await expect(rowOf(m, "I_B")).toBeVisible(T10);
    await expect(bellCount(m)).toHaveText("1", T10);
    await openBell(m);
    await expect(bellStatus(m)).toHaveAttribute("data-state", "matched", T10);
    await expect(bellItems(m)).toHaveCount(1, T10);
    await expect(bellItem(m, "I_A")).toBeVisible();
    await expectReason(m, "I_A", "assigned", LABEL_ASSIGNED);
    await expect(bellReasons(m)).toHaveCount(1);
  } finally {
    await ctx.close();
  }

  // fake-user (chưa khớp): chuông không lọc, không có nhãn lý do.
  await page.goto("/");
  await expect(rowOf(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(2, T10);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "unmatched", T10);
  await expect(bellReasons(page)).toHaveCount(0);
});

test("AC-11 E2E: câu phụ khi chuông rỗng", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await harness.createAccount({ username: ADMIN_2, password: ADMIN_2_PASSWORD, role: "admin" });
  await harness.setGitHubUsers([ADMIN]);
  await matchOnHome(page, ADMIN);

  // Dịch xong sau khi tạo quan-tri-2.
  await harness.setClock(NOW_1);
  await oneBoard(harness, [issueA(), issueB()]);

  // fake-user (đã khớp): chuông có I_A, đánh dấu tất cả → rỗng, câu phụ của người đã khớp.
  await page.goto("/");
  await expect(bellCount(page)).toHaveText("1", T10);
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellItems(page)).toHaveCount(1, T10);
  await markAllRead(page).click();
  await expect(bellCount(page)).toHaveCount(0, T10);
  await expect(bellEmpty(page)).toBeVisible(T10);
  await expect(bellEmptyHint(page)).toHaveText(MATCHED_EMPTY_HINT, T10);

  // quan-tri-2 (chưa khớp), context khác: chuông rỗng giữ câu phụ cũ.
  const ctx = await contextAs(harness, browser, baseURL!, ADMIN_2);
  try {
    const a2 = await ctx.newPage();
    await a2.goto("/");
    await expect(bellCount(a2)).toHaveText("2", T10);
    await openBell(a2);
    await expect(bellStatus(a2)).toHaveAttribute("data-state", "unmatched", T10);
    await expect(bellItems(a2)).toHaveCount(2, T10);
    await markAllRead(a2).click();
    await expect(bellCount(a2)).toHaveCount(0, T10);
    await expect(bellEmpty(a2)).toBeVisible(T10);
    await expect(bellEmptyHint(a2)).toHaveText(DEFAULT_EMPTY_HINT, T10);
  } finally {
    await ctx.close();
  }
});
