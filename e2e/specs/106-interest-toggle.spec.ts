// @story: 106
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
/** Bản dịch "sau mốc" của tài khoản tạo lúc NOW (như 103/105/109). */
const NOW_1 = "2026-12-01T03:01:00Z";
/** Nội dung mới sau lần Bỏ quan tâm lúc NOW (AC-11). */
const LATER = "2026-12-01T03:05:00Z";
const T10 = { timeout: 10_000 };
const OBSERVE_MS = 7_000;

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const MEMBER_LOGIN = "dn-github";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Câu khoá (D-5, mục UI). */
const INTEREST_NAME = "Quan tâm";
const ASSIGNED_NOTE = "Issue đang assign cho bạn nên vẫn được báo trên chuông.";
const INTEREST_ERROR = "Không đổi được Quan tâm, hãy thử lại.";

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
 * Issue chung của spec 106: I_A assign "fake-user"; I_B không assignee, không comment; I_C có comment của người khác "@fake-user".
 * I_C có `updatedAt` mới hơn I_B nên đứng trên I_B trong Inbox (AC-14: `k` từ I_B sang I_C, `j` về I_B).
 */
const C_C1 = comment("C_C1", "@fake-user 確認お願いします", "2026-12-01T01:00:00Z", MEMBER);
const issueA = (over: Partial<SeedIssue> = {}) => issue("I_A", 12, "ログイン画面が崩れる", NOW, { assignees: [ADMIN], ...over });
const issueB = (over: Partial<SeedIssue> = {}) => issue("I_B", 13, "新しい課題B", "2026-12-01T02:40:00Z", over);
const issueC = (over: Partial<SeedIssue> = {}) => issue("I_C", 14, "課題C", "2026-12-01T02:50:00Z", { comments: [C_C1], ...over });

/** "Một board": BASELINE rỗng rồi phát hiện `issues` và dịch, tại giờ hiện tại của đồng hồ harness (như 105/109). */
async function oneBoard(harness: Harness, issues: SeedIssue[]) {
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues(issues);
  await harness.runPoll();
  await harness.runTranslation();
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 103/105/109). */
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
const bellStatus = (page: Page) => page.getByTestId("bell-github-status");
const bellLogin = (page: Page) => page.getByTestId("bell-github-login");
const rowOf = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const unreadMark = (page: Page, id: string) => rowOf(page, id).getByTestId("issue-row-unread");
const panel = (page: Page): Locator => page.getByTestId("issue-panel");

/** Nút Quan tâm, ghi chú đang assign, dòng lỗi: trong trang issue đầy đủ (`Page`) hoặc trong panel (`Locator`). */
const interest = (scope: Page | Locator) => scope.getByTestId("issue-interest");
const assignedNote = (scope: Page | Locator) => scope.getByTestId("issue-interest-assigned");
const interestError = (scope: Page | Locator) => scope.getByTestId("issue-interest-error");

/** Nút Quan tâm đang ở trạng thái `state` (theo server): `data-state` và `aria-pressed` khớp nhau, tên vẫn là "Quan tâm". */
async function expectInterest(scope: Page | Locator, state: "on" | "off") {
  await expect(interest(scope)).toHaveAttribute("data-state", state, T10);
  await expect(interest(scope)).toHaveAttribute("aria-pressed", state === "on" ? "true" : "false", T10);
  await expect(interest(scope)).toHaveAccessibleName(INTEREST_NAME);
}

/** Bấm nút Quan tâm rồi chờ trạng thái mới từ server (trong 10 giây). */
async function toggleInterest(scope: Page | Locator, to: "on" | "off") {
  await interest(scope).click();
  await expectInterest(scope, to);
}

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

/** "Khớp": mở "/" để lần tra lười của chuông ghi `matched` (104 D-2), chờ dòng trạng thái báo đã khớp (như 105/109). */
async function matchOnHome(page: Page, login: string) {
  await page.goto("/");
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellLogin(page)).toHaveText(login, T10);
  await closeBell(page);
}

/** Mở trang issue (tự đánh dấu đã đọc, 103) và chờ `PUT /api/issues/:id/read` thành công (như 105/109). */
async function openIssueAndRead(page: Page, id: string) {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `/api/issues/${id}/read`),
    page.goto(`/issues/${id}`),
  ]);
  expect(res.ok()).toBe(true);
}

/** Bấm "Đánh dấu chưa đọc" trên trang issue và chờ nút đổi sang "Đánh dấu đã đọc" (lệnh đã xong). */
async function markUnreadOnPage(page: Page) {
  await page.getByTestId("issue-mark-unread").click();
  await expect(page.getByTestId("issue-mark-read")).toBeVisible(T10);
}

/** Chờ đủ cửa sổ quan sát trong trang (không dùng waitForTimeout; như 103/105). */
async function observe(page: Page, ms = OBSERVE_MS) {
  await page.evaluate((n) => new Promise<void>((resolve) => setTimeout(resolve, n)), ms);
}

/** Đặt dấu trong `window`; còn dấu nghĩa là trang chưa tải lại. */
async function markNoReload(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __noReload106?: boolean }).__noReload106 = true;
  });
}
async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload106?: boolean }).__noReload106 === true)).toBe(true);
}

/** Khớp fake-user và dựng một board `issues` lúc NOW (giờ bản ghi tay khi bấm nút). */
async function matchedBoard(page: Page, harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.setGitHubUsers([ADMIN]);
  await oneBoard(harness, issues);
  await matchOnHome(page, ADMIN);
}

/** Tạo member DN (chỉ project org:fake/1) lúc đồng hồ hiện tại. */
async function createMember(harness: Harness) {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, ONLY_P1);
}

/** AC-10 (cũng là Given của AC-11): I_C tự bật Quan tâm vì mention; Bỏ quan tâm rồi đánh dấu chưa đọc → không lên chuông. */
async function unInterestMentionedIssue(page: Page, harness: Harness) {
  await matchedBoard(page, harness, [issueC()]);

  await openIssueAndRead(page, "I_C");
  await expectInterest(page, "on");

  await toggleInterest(page, "off");
  await markUnreadOnPage(page);
  await expectInterest(page, "off");

  await observe(page);
  await expect(bellCount(page)).toHaveCount(0);
}

test("AC-9 E2E: Quan tâm tay đưa issue vào chuông, Bỏ quan tâm gỡ ra", async ({ page, harness }) => {
  await matchedBoard(page, harness, [issueA(), issueB(), issueC()]);

  await openIssueAndRead(page, "I_B");
  await expectInterest(page, "off");

  await toggleInterest(page, "on");

  await markNoReload(page);
  await markUnreadOnPage(page);
  await expect(bellCount(page)).toHaveText("3", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(3, T10);
  await expect(bellItem(page, "I_B")).toBeVisible();
  await expect(bellItem(page, "I_B").getByTestId("bell-item-reason")).toHaveAttribute("data-reason", "interested", T10);
  await closeBell(page);
  await expectNoReload(page);

  await toggleInterest(page, "off");
  await expect(bellCount(page)).toHaveText("2", T10);
  await openBell(page);
  await expect(bellItem(page, "I_B")).toHaveCount(0, T10);
  await expect(bellItems(page)).toHaveCount(2, T10);
  await closeBell(page);
  await expectNoReload(page);

  // Bỏ quan tâm không đổi trạng thái đọc: I_B vẫn chưa đọc trong Inbox (tab Tất cả, 107).
  await page.goto("/?view=all");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await expect(unreadMark(page, "I_B")).toBeVisible(T10);

  // Lựa chọn đã lưu ở server.
  await openIssueAndRead(page, "I_B");
  await expectInterest(page, "off");
});

test("AC-10 E2E: Bỏ quan tâm gỡ Quan tâm tự bật (mention)", async ({ page, harness }) => {
  await unInterestMentionedIssue(page, harness);

  await page.goto("/?view=all");
  await expect(rowOf(page, "I_C")).toBeVisible(T10);
  await expect(unreadMark(page, "I_C")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveCount(0);
});

test("AC-11 E2E: mention mới sau Bỏ quan tâm bật lại", async ({ page, harness }) => {
  await unInterestMentionedIssue(page, harness);
  await page.goto("/?view=all");
  await expect(unreadMark(page, "I_C")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveCount(0);

  // Comment mới có @fake-user, sau lần Bỏ quan tâm lúc NOW.
  await harness.setClock(LATER);
  await harness.seedIssues([
    issueC({ updatedAt: LATER, comments: [C_C1, comment("C_C2", "@fake-user もう一度確認を", LATER, MEMBER)] }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();

  await expect(bellCount(page)).toHaveText("1", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(1, T10);
  await expect(bellItem(page, "I_C")).toBeVisible();
  await closeBell(page);

  await openIssueAndRead(page, "I_C");
  await expectInterest(page, "on");
});

test("AC-12 E2E: Bỏ quan tâm không gỡ issue đang assign", async ({ page, harness }) => {
  await matchedBoard(page, harness, [issueA(), issueB()]);

  await openIssueAndRead(page, "I_A");
  await expectInterest(page, "off");
  await expect(assignedNote(page)).toBeVisible(T10);
  await expect(assignedNote(page)).toContainText(ASSIGNED_NOTE);
  // Ghi chú đọc được bằng trình đọc màn hình (mô tả của nút, mục UI).
  await expect(interest(page)).toHaveAccessibleDescription(ASSIGNED_NOTE);

  await toggleInterest(page, "on");
  await expect(assignedNote(page)).toBeVisible();
  await toggleInterest(page, "off");
  await markUnreadOnPage(page);

  await expect(bellCount(page)).toHaveText("1", T10);
  await openBell(page);
  await expect(bellItems(page)).toHaveCount(1, T10);
  await expect(bellItem(page, "I_A")).toBeVisible();
  await closeBell(page);
  await expect(assignedNote(page)).toBeVisible();
  await expect(assignedNote(page)).toContainText(ASSIGNED_NOTE);

  // Issue không assign cho tôi: có nút, không có ghi chú.
  await openIssueAndRead(page, "I_B");
  await expectInterest(page, "off");
  await expect(assignedNote(page)).toHaveCount(0);
});

test("AC-13 E2E: riêng từng người, member bấm được", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await createMember(harness);
  await harness.setGitHubUsers([ADMIN, MEMBER_LOGIN]);
  await matchOnHome(page, ADMIN);

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    const forbidden: string[] = [];
    m.on("response", (res) => {
      if (res.status() === 403) forbidden.push(new URL(res.url()).pathname);
    });

    // DN đặt GitHub login trên /account (104).
    await m.goto("/account");
    await expect(m.getByTestId("account-page")).toBeVisible(T10);
    await expect(m.getByTestId("account-github-status")).toBeVisible(T10);
    await m.getByTestId("account-github-input").fill(MEMBER_LOGIN);
    await m.getByTestId("account-github-save").click();
    await expect(m.getByTestId("account-github-status")).toHaveAttribute("data-state", "matched", T10);

    // Dịch xong sau khi tạo DN.
    await harness.setClock(NOW_1);
    await oneBoard(harness, [issueB()]);

    await openIssueAndRead(m, "I_B");
    await expectInterest(m, "off");
    await toggleInterest(m, "on");
    await markUnreadOnPage(m);

    await expect(bellCount(m)).toHaveText("1", T10);
    await openBell(m);
    await expect(bellStatus(m)).toHaveAttribute("data-state", "matched", T10);
    await expect(bellItems(m)).toHaveCount(1, T10);
    await expect(bellItem(m, "I_B")).toBeVisible();
    await closeBell(m);
    expect(forbidden).toEqual([]);
  } finally {
    await ctx.close();
  }

  // fake-user: Quan tâm của DN không ảnh hưởng chuông và nút của fake-user.
  await page.goto("/?view=all");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await expect(unreadMark(page, "I_B")).toBeVisible(T10);
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "matched", T10);
  await expect(bellItem(page, "I_B")).toHaveCount(0);
  await closeBell(page);
  await expect(bellCount(page)).toHaveCount(0);

  await openIssueAndRead(page, "I_B");
  await expectInterest(page, "off");
});

test("AC-14 E2E: nút trong panel, đổi theo issue khi j/k", async ({ page, harness }) => {
  await matchedBoard(page, harness, [issueB(), issueC()]);

  await page.goto("/?view=all");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await rowOf(page, "I_B").locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await expect(page).toHaveURL(/\/issues\/I_B$/);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("新しい課題B", T10);
  await expectInterest(panel(page), "off");

  await toggleInterest(panel(page), "on");

  await page.keyboard.press("k");
  await expect(page).toHaveURL(/\/issues\/I_C$/, T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("課題C", T10);
  await expectInterest(panel(page), "on");

  await page.keyboard.press("j");
  await expect(page).toHaveURL(/\/issues\/I_B$/, T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("新しい課題B", T10);
  await expectInterest(panel(page), "on");
});

test("AC-15 E2E: chưa khớp thì không có nút", async ({ page, browser, baseURL, harness }) => {
  // Không setGitHubUsers: GitHub giả không biết "fake-user" lẫn "dong-nghiep".
  await harness.setClock(NOW);
  await createMember(harness);
  await harness.setClock(NOW_1);
  await oneBoard(harness, [issueA(), issueB()]);

  await page.goto("/");
  await openBell(page);
  await expect(bellStatus(page)).toHaveAttribute("data-state", "unmatched", T10);
  await closeBell(page);

  // Trang issue đầy đủ: thanh điều khiển đã hiện, không có nút Quan tâm.
  await openIssueAndRead(page, "I_A");
  await expect(page.getByTestId("issue-title-ja")).toBeVisible(T10);
  await expect(page.getByTestId("issue-mark-unread")).toBeVisible(T10);
  await expect(interest(page)).toHaveCount(0);
  await expect(assignedNote(page)).toHaveCount(0);

  // Panel từ Inbox.
  await page.goto("/");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await rowOf(page, "I_B").locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("新しい課題B", T10);
  await expect(panel(page).getByTestId("issue-mark-unread")).toBeVisible(T10);
  await expect(interest(page)).toHaveCount(0);
  await expect(assignedNote(page)).toHaveCount(0);

  // Member chưa khớp.
  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    await openIssueAndRead(m, "I_B");
    await expect(m.getByTestId("issue-title-ja")).toBeVisible(T10);
    await expect(m.getByTestId("issue-mark-unread")).toBeVisible(T10);
    await expect(interest(m)).toHaveCount(0);
    await expect(assignedNote(m)).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("AC-16 E2E: tách khỏi Theo dõi lại và toast", async ({ page, harness }) => {
  await matchedBoard(page, harness, [issueB()]);
  // Phiên admin (context mặc định) huỷ dịch I_B (như 031 AC-14).
  const cancel = await page.request.post("/api/issues/I_B/cancel-translation", { data: {} });
  expect(cancel.ok()).toBe(true);
  const toastsBefore = (await harness.toasts()).length;

  await openIssueAndRead(page, "I_B");
  await expect(page.getByTestId("issue-unlistened")).toBeVisible(T10);
  await expect(page.getByTestId("issue-relisten")).toBeVisible();
  await expectInterest(page, "off");

  await toggleInterest(page, "on");
  await expect(page.getByTestId("issue-unlistened")).toBeVisible();
  await expect(page.getByTestId("issue-relisten")).toBeVisible();

  await page.getByTestId("issue-relisten").click();
  await expect(page.getByTestId("issue-relisten-done")).toBeVisible(T10);
  await expectInterest(page, "on");

  expect((await harness.toasts()).length).toBe(toastsBefore);
});

test("AC-17 E2E: lỗi khi đổi Quan tâm", async ({ page, harness }) => {
  await matchedBoard(page, harness, [issueB()]);
  const pattern = "**/api/issues/I_B/interest";
  await page.route(pattern, (r) => (r.request().method() === "PUT" ? r.abort() : r.fallback()));

  await openIssueAndRead(page, "I_B");
  await expectInterest(page, "off");
  await interest(page).click();

  await expect(interestError(page)).toBeVisible(T10);
  await expect(interestError(page)).toHaveText(INTEREST_ERROR);
  await expect(interestError(page)).toHaveAttribute("role", "status");
  await expectInterest(page, "off");

  await page.unroute(pattern);
  await toggleInterest(page, "on");
  await expect(interestError(page)).toHaveCount(0, T10);
});
