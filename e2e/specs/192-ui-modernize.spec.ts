// @story: 192
import { test, expect, type Harness, type SeedIssue, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Menu và bố cục mới (192). Chỉ tương tác như người dùng; API thật của app fake chỉ dùng để dựng "Given" (như 095, 151a).
 *
 * Fixture `context` đặt sẵn menu mở mọi nhóm (N4). Ca nói về lựa chọn mặc định của menu (AC-1, AC-3) dùng `freshPage`:
 * context tự tạo, `localStorage` rỗng.
 */

const T10 = { timeout: 10_000 };
const DESKTOP = { width: 1280, height: 800 };
const WIDE = { width: 1600, height: 900 };
const PHONE = { width: 390, height: 844 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh", viewport: DESKTOP });

// Fixture `harness` reset dữ liệu: mọi test cần nó, kể cả test không gọi tới.
test.beforeEach(({ harness }) => void harness);

const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-1";

// ---- Đăng nhập ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Trang trong context mới, chưa có lựa chọn menu nào được nhớ. */
async function freshPage(browser: Browser, harness: Harness, baseURL: string, username = ADMIN): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ baseURL, viewport: DESKTOP, timezoneId: "Asia/Ho_Chi_Minh" });
  await actAs(harness, ctx, baseURL, username);
  return { ctx, page: await ctx.newPage() };
}
async function logInThroughForm(page: Page, username: string) {
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("sidebar-user")).toHaveText(username, T10);
}

// ---- Dữ liệu translator ----

const NOW = "2026-12-01T03:00:00Z";

function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
/** `n` issue, mới cập nhật trước: I_1, I_2… */
const manyIssues = (n: number): SeedIssue[] =>
  Array.from({ length: n }, (_, i) =>
    issue(`I_${i + 1}`, i + 1, `ログイン画面の不具合 ${i + 1}`, {
      updatedAt: new Date(Date.parse(NOW) - i * 60_000).toISOString(),
      status: "Todo",
    }),
  );
/** Baseline rỗng rồi phát hiện và dịch các issue đã cho (chúng chưa đọc). */
async function seedTranslated(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
  for (let i = 0; i < 10; i++) if ((await harness.runTranslation()).remaining === 0) break;
}

/** Một cảnh báo ở "Tình trạng" (như 009 AC-15): một chu kỳ poll lỗi đăng nhập GitHub. */
async function oneStatusAlert(harness: Harness) {
  await harness.failGitHub(1, "not_authenticated");
  expect((await harness.runPoll()).status).toBe("FAIL");
}

const panel = (page: Page) => page.getByTestId("issue-panel");
const inboxRow = (page: Page, id: string) => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const backlogRow = (page: Page, id: string) => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);

// ---- Menu ----

const sidebar = (page: Page) => page.getByTestId("app-sidebar");
const collapseBtn = (page: Page) => page.getByRole("button", { name: "Thu gọn menu" });
const expandBtn = (page: Page) => page.getByRole("button", { name: "Mở rộng menu" });
const groupHead = (page: Page, id: string) => page.getByTestId(`nav-group-${id}`);
const widthOf = async (el: Locator) => Math.round((await el.boundingBox())?.width ?? 0);
const boxOf = async (el: Locator) => {
  const box = await el.boundingBox();
  expect(box, "phần tử phải có hộp").not.toBeNull();
  return box!;
};
async function expectRail(page: Page) {
  await expect(expandBtn(page)).toBeVisible(T10);
  await expect.poll(() => widthOf(sidebar(page)), T10).toBe(64);
}
async function expectWideMenu(page: Page) {
  await expect(collapseBtn(page)).toBeVisible(T10);
  await expect.poll(() => widthOf(sidebar(page)), T10).toBeGreaterThan(150);
}
const storedRail = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem("bridge-tools.nav") ?? "{}") as { rail?: boolean }).rail === true);
/** Hai lượt vẽ: bố cục đã yên sau khi menu hay panel đổi. */
const settle = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

// ---- AC-1, AC-2: thu gọn ----

test("AC-1 Thu gọn và nhớ", async ({ browser, baseURL, harness }) => {
  const { ctx, page } = await freshPage(browser, harness, baseURL!);
  await page.goto("/");
  await expectWideMenu(page);

  await collapseBtn(page).click();
  await expectRail(page);

  await page.reload();
  await expectRail(page);
  const other = await ctx.newPage();
  await other.goto("/");
  await expectRail(other);
  await other.close();

  await expandBtn(page).click();
  await expectWideMenu(page);
  await page.reload();
  await expectWideMenu(page);

  // Ctrl+B, trên macOS là Cmd+B.
  await page.keyboard.press("ControlOrMeta+b");
  await expectRail(page);
  await page.keyboard.press("ControlOrMeta+b");
  await expectWideMenu(page);
  await ctx.close();
});

test("AC-2 Thu gọn vẫn đọc được tên và số", async ({ page, harness }) => {
  await seedTranslated(harness, [issue("I_A", 12, "ログイン画面が崩れる")]);
  await oneStatusAlert(harness);
  await page.goto("/");
  await expect(page.getByTestId("nav-status-alert")).toHaveText("1", T10);
  const names = ["Inbox", "Backlog", "Hàng đợi", "Tình trạng"];
  for (const name of names) await expect(sidebar(page).getByRole("link", { name, exact: true })).toBeVisible();

  await collapseBtn(page).click();
  await expectRail(page);
  for (const name of ["Inbox", "Backlog"]) await expect(sidebar(page).getByRole("link", { name, exact: true })).toBeVisible();

  // Chữ tên mục chỉ hiện khi rê chuột hoặc focus. Tên a11y vẫn nằm trong link, nên đếm phần chữ nhìn thấy được.
  const tip = () => page.getByText("Backlog", { exact: true }).filter({ visible: true });
  const visibleWidths = () => tip().evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 8).length);
  await expect.poll(visibleWidths, T10).toBe(0);
  await page.getByTestId("nav-backlog").hover();
  await expect.poll(visibleWidths, T10).toBe(1);
  await page.mouse.move(700, 400);
  await expect.poll(visibleWidths, T10).toBe(0);
  await page.getByTestId("nav-backlog").focus();
  await expect.poll(visibleWidths, T10).toBe(1);

  await expect(page.getByTestId("bell-count")).toBeVisible();
  await expect(page.getByTestId("bell-count")).toHaveText("1");
  // "Tình trạng" nằm trong nhóm "Quản trị": số gộp lên hình của nhóm.
  await expect(groupHead(page, "admin")).toBeVisible();
  await expect(groupHead(page, "admin")).toContainText("1");
  await groupHead(page, "admin").click();
  await expect(page.getByTestId("nav-status-alert")).toBeVisible(T10);
  await expect(page.getByTestId("nav-status-alert")).toHaveText("1");
});

test("AC-2 Thu gọn vẫn thấy số ngày thiếu ở Worklog theo ngày", async ({ page, harness }) => {
  await standardWorklog(harness, page);
  await harness.setJiraMyself({ token: T_ADMIN, user: J_ADMIN });
  await harness.setJiraWorklogs({ token: T_ADMIN, issues: [] });
  // Nối từ 01/10 để các ngày làm việc trước hôm nay được tính là thiếu (092).
  await harness.setClock("2026-10-01T03:00:00Z");
  await connectJira(page.request, T_ADMIN);
  await harness.setClock(WL_NOW);
  await harness.setReminderAutoRefresh(true);
  await page.goto("/worklog-assistant/day");
  const badge = page.getByTestId("worklog-short-days-badge");
  await expect(badge).toBeVisible(T10);
  const count = await badge.innerText();
  await collapseBtn(page).click();
  await expectRail(page);
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText(count);
});

// ---- AC-3, AC-4: nhóm ----

test("AC-3 Nhóm", async ({ browser, baseURL, harness }) => {
  await seedTranslated(harness, [issue("I_A", 12, "ログイン画面が崩れる")]);
  await oneStatusAlert(harness);
  const { ctx, page } = await freshPage(browser, harness, baseURL!);
  await page.goto("/");
  await expectWideMenu(page);

  // Mỗi tool là một nhóm gập được; tool chỉ một trang là một dòng.
  await expect(groupHead(page, "translator")).toHaveAttribute("aria-expanded", "true", T10);
  await expect(groupHead(page, "worklog-assistant")).toHaveAttribute("aria-expanded", "true");
  await expect(groupHead(page, "todo")).toHaveCount(0);
  await expect(sidebar(page).getByRole("link", { name: "Todo", exact: true })).toBeVisible();

  // "Thiết lập" đứng sau các tool và mở sẵn; "Quản trị" gập sẵn, mang tổng số cảnh báo.
  await expect(groupHead(page, "setup")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("nav-worklog-home")).toBeVisible();
  await expect(page.getByTestId("nav-worklog-rules")).toBeVisible();
  const setupTop = (await boxOf(groupHead(page, "setup"))).y;
  expect(setupTop).toBeGreaterThan((await boxOf(page.getByTestId("nav-todo-board"))).y);
  expect((await boxOf(groupHead(page, "admin"))).y).toBeGreaterThan(setupTop);
  await expect(groupHead(page, "admin")).toHaveAttribute("aria-expanded", "false");
  await expect(groupHead(page, "admin")).toContainText("1", T10);
  await expect(page.getByTestId("nav-status")).toBeHidden();

  // Lựa chọn gập/mở được nhớ.
  await groupHead(page, "translator").click();
  await expect(groupHead(page, "translator")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("nav-backlog")).toBeHidden();
  await groupHead(page, "admin").click();
  await expect(page.getByTestId("nav-status")).toBeVisible();
  await page.goto("/todo");
  await expect(groupHead(page, "translator")).toHaveAttribute("aria-expanded", "false", T10);
  await expect(groupHead(page, "admin")).toHaveAttribute("aria-expanded", "true");
  await groupHead(page, "translator").click();
  await expect(page.getByTestId("nav-backlog")).toBeVisible();
  await groupHead(page, "admin").click();
  await expect(page.getByTestId("nav-status")).toBeHidden();

  // Vào thẳng một trang trong nhóm đang gập: nhóm hiện mở cho lượt xem này, lựa chọn đã nhớ không đổi.
  await page.goto("/status");
  await expect(groupHead(page, "admin")).toHaveAttribute("aria-expanded", "true", T10);
  await expect(page.getByTestId("nav-status")).toHaveAttribute("aria-current", "page");
  await page.goto("/todo");
  await expect(groupHead(page, "admin")).toHaveAttribute("aria-expanded", "false", T10);
  await ctx.close();
});

test("AC-3 Nhóm không còn mục nào người dùng được thấy thì không hiện", async ({ browser, baseURL, harness }) => {
  await createMember(harness, "chi-todo", [{ tool: "todo" }]);
  await createMember(harness, "co-worklog", [{ tool: "worklog-assistant" }]);
  const a = await freshPage(browser, harness, baseURL!, "chi-todo");
  await a.page.goto("/todo");
  await expect(a.page.getByTestId("nav-todo-board")).toBeVisible(T10);
  await expect(groupHead(a.page, "setup")).toHaveCount(0);
  await expect(groupHead(a.page, "admin")).toHaveCount(0);
  await a.ctx.close();

  const b = await freshPage(browser, harness, baseURL!, "co-worklog");
  await b.page.goto("/worklog-assistant/day");
  await expect(groupHead(b.page, "setup")).toHaveAttribute("aria-expanded", "true", T10);
  await expect(groupHead(b.page, "admin")).toHaveCount(0);
  await b.ctx.close();
});

test("AC-4 Nhóm khi thu gọn", async ({ page }) => {
  await page.goto("/todo");
  await collapseBtn(page).click();
  await expectRail(page);

  for (const [group, first] of [["setup", "nav-worklog-home"], ["admin", "nav-queue"]] as const) {
    const button = groupHead(page, group);
    await button.click();
    await expect(page.getByTestId(first)).toBeFocused(T10);
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId(first)).not.toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByTestId(first)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(first)).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await expect(page.getByTestId(first)).toBeVisible();
    await page.mouse.click(800, 400);
    await expect(page.getByTestId(first)).toBeHidden();
    await expect(button).toBeFocused();
  }
});

test("AC-4 Nhóm đang gập mở cạnh menu khi thu gọn", async ({ page }) => {
  await page.goto("/todo");
  await groupHead(page, "translator").click();
  await expect(page.getByTestId("nav-inbox")).toBeHidden();
  await collapseBtn(page).click();
  await expectRail(page);
  await groupHead(page, "translator").click();
  await expect(page.getByTestId("nav-inbox")).toBeFocused(T10);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("nav-inbox")).toBeHidden();
  await expect(groupHead(page, "translator")).toBeFocused();
});

// ---- AC-5: màn hẹp ----

test("AC-5 Màn hẹp", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/todo");
  const open = page.getByRole("button", { name: "Mở menu" });
  await expect(open).toBeVisible(T10);
  const bar = await boxOf(sidebar(page));
  expect([Math.round(bar.height), Math.round(bar.width)]).toEqual([52, PHONE.width]);
  await expect(sidebar(page).getByText("Bridge Tools").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId("bell")).toBeVisible();
  await expect(page.getByTestId("nav-todo-board")).toBeHidden();
  expect((await boxOf(page.getByTestId("todo-page"))).x).toBeLessThan(32);
  // Thanh trên dính đỉnh khi trang cuộn.
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
    window.scrollTo(0, 500);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
  await expect.poll(async () => Math.round((await boxOf(sidebar(page))).y)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));

  const drawer = page.getByTestId("nav-drawer");
  const focusInDrawer = () => page.evaluate(() => document.activeElement?.closest('[data-testid="nav-drawer"]') != null);
  const openDrawer = async () => {
    await open.click();
    await expect(drawer).toBeVisible(T10);
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  };

  await openDrawer();
  await expect.poll(focusInDrawer, T10).toBe(true);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  await openDrawer();
  await page.mouse.click(PHONE.width - 8, PHONE.height / 2);
  await expect(drawer).toBeHidden();

  await openDrawer();
  await drawer.getByRole("button", { name: "Đóng menu" }).click();
  await expect(drawer).toBeHidden();

  await openDrawer();
  await drawer.getByTestId("nav-backlog").click();
  await expect(page).toHaveURL(/\/backlog$/);
  await expect(drawer).toBeHidden();
});

// ---- AC-6: quay lại đúng chỗ ----

test("AC-6 Quay lại đúng chỗ", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(40));
  await page.goto("/backlog?q=%E4%B8%8D%E5%85%B7%E5%90%88");
  await expect(page.getByTestId("backlog-row")).toHaveCount(40, T10);
  const url = page.url();
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(600);
  await settle(page);

  await page.getByTestId("nav-todo-board").click();
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);
  await page.getByTestId("nav-backlog").click();
  await expect(page).toHaveURL(url);
  await expect(page.getByTestId("backlog-search-input")).toHaveValue("不具合");
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY)), T10).toBe(600);

  await page.getByTestId("nav-backlog").click();
  await expect(page).toHaveURL(/\/backlog$/);
  await expect(page.getByTestId("backlog-search-input")).toHaveValue("");
});

// ---- AC-7: panel cạnh danh sách ở cửa sổ vừa ----

test("AC-7 Panel cạnh danh sách ở cửa sổ vừa", async ({ page, harness }) => {
  await seedTranslated(harness, [issue("I_A", 12, "ログイン画面が崩れる")]);
  await page.goto("/");
  const openPanel = async () => {
    await inboxRow(page, "I_A").locator("a").first().click();
    await expect(panel(page)).toBeVisible(T10);
  };
  const closePanel = async () => {
    await page.getByTestId("issue-panel-close").click();
    await expect(panel(page)).toHaveCount(0, T10);
  };
  await expectWideMenu(page);

  await openPanel();
  await expectRail(page);
  expect(await storedRail(page), "thu tạm không ghi vào lựa chọn đã nhớ").toBe(false);
  await closePanel();
  await expectWideMenu(page);

  await openPanel();
  await expectRail(page);
  await expandBtn(page).click();
  await expectWideMenu(page);
  await settle(page);
  await expectWideMenu(page);
  await closePanel();
  await expectWideMenu(page);
  await openPanel();
  await expectRail(page);
  await closePanel();

  await page.setViewportSize(WIDE);
  await openPanel();
  await settle(page);
  await expectWideMenu(page);
});

// ---- Cuộn: dòng vừa bấm đứng yên khi panel mở ----

for (const list of [
  { name: "Inbox", url: "/", rows: "issue-row", row: inboxRow, link: (row: Locator) => row.locator("a").first() },
  { name: "Backlog", url: "/backlog", rows: "backlog-row", row: backlogRow, link: (row: Locator) => row.getByTestId("backlog-row-title") },
] as const) {
  test(`AC-7 Dòng vừa bấm ở ${list.name} không nhảy khi panel mở, chuyển issue và đóng`, async ({ page, harness }) => {
    await seedTranslated(harness, manyIssues(40));
    await page.goto(list.url);
    await expect(page.getByTestId(list.rows)).toHaveCount(40, T10);
    const row = list.row(page, "I_18");
    await row.evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 360));
    await settle(page);
    expect(await page.evaluate(() => window.scrollY), "đã cuộn xuống").toBeGreaterThan(200);
    const before = (await boxOf(row)).y;
    const moved = async () => Math.abs((await boxOf(row)).y - before);

    await list.link(row).click();
    await expect(panel(page)).toBeVisible(T10);
    await expectRail(page);
    await settle(page);
    await expect.poll(moved, T10).toBeLessThanOrEqual(4);

    await page.keyboard.press("j");
    await expect(page).toHaveURL(/\/issues\/I_19/);
    await settle(page);
    await expect.poll(moved, T10).toBeLessThanOrEqual(4);
    await page.keyboard.press("k");
    await expect(page).toHaveURL(/\/issues\/I_18/);
    await settle(page);
    await expect.poll(moved, T10).toBeLessThanOrEqual(4);

    await page.getByTestId("issue-panel-close").click();
    await expect(panel(page)).toHaveCount(0, T10);
    await expectWideMenu(page);
    await settle(page);
    await expect.poll(moved, T10).toBeLessThanOrEqual(4);
  });
}

// ---- AC-8: mở issue bằng link ở ô tìm ----

test("AC-8 Mở issue bằng link ở ô tìm", async ({ page, harness }) => {
  const old = issue("I_E", 5, "古い課題E", { updatedAt: "2026-12-01T02:30:00Z" });
  await harness.setClock(NOW);
  await harness.seedIssues([old]);
  await harness.runPoll();
  await page.goto("/");
  const box = page.getByTestId("inbox-search-input");
  const result = page.getByTestId("open-issue-url");
  const submit = result.getByRole("button", { name: "Mở issue" });

  await box.fill("https://ghes.example/acme/web/issues/999");
  await expect(result).toContainText("Link issue acme/web#999", T10);
  await submit.click();
  const error = page.getByTestId("open-issue-url-error");
  await expect(error).toBeVisible(T10);
  const errorBox = await boxOf(error);
  const inputBox = await boxOf(box);
  expect(errorBox.y, "lỗi nằm ngay dưới ô").toBeGreaterThanOrEqual(inputBox.y + inputBox.height);
  expect(errorBox.y - (inputBox.y + inputBox.height)).toBeLessThan(120);

  await box.fill(old.url);
  await expect(error).toHaveCount(0);
  await expect(result).toContainText("Link issue acme/web#5");
  await submit.click();
  await expect(panel(page)).toBeVisible(T10);
  await expect(panel(page).getByTestId("issue-panel-ref")).toContainText("acme/web#5");

  await page.goto("/");
  await box.fill(old.url);
  await expect(result).toBeVisible(T10);
  await box.press("Enter");
  await expect(panel(page)).toBeVisible(T10);
  await expect(panel(page).getByTestId("issue-panel-ref")).toContainText("acme/web#5");
});

// ---- AC-9: ghim và chưa đọc ở nơi đang đọc ----

test("AC-9 Ghim và \"chưa đọc\" ở nơi đang đọc", async ({ page, harness }) => {
  await seedTranslated(harness, [issue("I_A", 12, "ログイン画面が崩れる")]);
  await page.goto("/");
  await inboxRow(page, "I_A").locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  const pin = page.getByTestId("issue-pin");
  const rowPin = inboxRow(page, "I_A").getByTestId("issue-row-pin");
  await expect(pin).toHaveAttribute("aria-pressed", "false", T10);
  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "true", T10);
  await expect(rowPin).toHaveAttribute("aria-pressed", "true", T10);

  await panel(page).getByRole("button", { name: "Đánh dấu chưa đọc" }).click();
  await expect(panel(page).getByRole("button", { name: "Đánh dấu đã đọc" })).toBeVisible(T10);
  await page.getByTestId("issue-panel-full-page").click();
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(pin).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByRole("button", { name: "Đánh dấu đã đọc" })).toBeVisible(T10);

  await page.getByTestId("nav-inbox").click();
  await expect(inboxRow(page, "I_A").getByTestId("issue-row-unread")).toBeVisible(T10);
  await expect(rowPin).toHaveAttribute("aria-pressed", "true");
});

// ---- AC-10: bộ lọc Backlog ----

test("AC-10 Bộ lọc Backlog", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setProjects([{ owner: "fake", number: 1, statusField: "Status", closedStatuses: ["Done"] }]);
  await harness.seedBoard({
    project: { owner: "fake", number: 1 },
    title: "Sao Mai",
    statusOptions: ["Todo", "Doing"],
    issues: [
      issue("I_A", 1, "課題A", { status: "Todo", labels: ["bug"] }),
      issue("I_B", 2, "課題B", { status: "Doing", labels: ["ui"] }),
    ],
  });
  await harness.runPoll();
  await page.goto("/backlog");
  await expect(page.getByTestId("backlog-row")).toHaveCount(2, T10);
  const more = page.getByRole("button", { name: /^Bộ lọc/ });
  const statuses = page.getByTestId("backlog-status-option");
  const labels = page.getByTestId("backlog-label-option");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(statuses).toHaveCount(0);
  await expect(labels).toHaveCount(0);

  await more.click();
  await expect(statuses.first()).toBeVisible();
  await expect(labels.first()).toBeVisible();
  await page.reload();
  await expect(more).toHaveAttribute("aria-expanded", "true", T10);
  await statuses.filter({ hasText: "Todo" }).click();
  await labels.filter({ hasText: "bug" }).click();
  await expect(page.getByTestId("backlog-row")).toHaveCount(1);

  await more.click();
  await expect(statuses).toHaveCount(0);
  const dropTodo = page.getByRole("button", { name: "Bỏ lọc Todo" });
  const dropBug = page.getByRole("button", { name: "Bỏ lọc bug" });
  await expect(dropTodo).toBeVisible();
  await expect(dropBug).toBeVisible();
  await page.reload();
  await expect(more).toHaveAttribute("aria-expanded", "false", T10);
  await dropTodo.click();
  await expect(dropTodo).toHaveCount(0);
  await dropBug.click();
  await expect(dropBug).toHaveCount(0);
  await expect(page.getByTestId("backlog-row")).toHaveCount(2);
  await expect(page).toHaveURL(/\/backlog$/);
});

// ---- Worklog Assistant ----

const API = "/api/worklog-assistant";
const JIRA_URL = "https://jira.e2e.test";
const WL_NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";
const YESTERDAY = "2026-12-10";
const AI_BASE_URL = "https://litellm.corp-test.local";
const MAI = "mai";
const AN = "an";
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_ADMIN = "e2e-pat-admin-0123456789abcdefQRST";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_ADMIN = { key: "JIRAUSER10001", name: "admin.jira-zq", displayName: "Admin (Jira)" };
const RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  },
];

async function ok(api: APIRequestContext, method: string, url: string, data: unknown) {
  const res = await api.fetch(url, { method, headers: { "content-type": "application/json" }, data });
  expect(res.ok(), `${method} ${url}: ${await res.text()}`).toBe(true);
}
const connectJira = (api: APIRequestContext, token: string) => ok(api, "PUT", `${API}/connection`, { token });

async function standardWorklog(harness: Harness, page: Page) {
  await harness.setClock(WL_NOW);
  await ok(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await ok(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL });
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await createMember(harness, MAI, [{ tool: "worklog-assistant" }]);
  await createMember(harness, AN, [{ tool: "worklog-assistant" }]);
}
/** `page` chuyển sang mai: có key AI, đã nối Jira, có bộ rule, ticket SM-1, SM-2 tồn tại. */
async function asMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await standardWorklog(harness, page);
  await actAs(harness, context, baseURL, MAI);
  await ok(page.request, "PUT", "/api/account/ai-key", MAI_AI);
  await connectJira(page.request, T_MAI);
  await harness.setJiraWorklogs({ token: T_MAI, issues: [] });
  await harness.setJiraIssues({ token: T_MAI, issues: [{ key: "SM-1" }, { key: "SM-2" }] });
  await ok(page.request, "PUT", `${API}/rules`, { baseVersion: null, rows: RULES });
}
interface Line {
  logTicket: string;
  workRef?: string;
  durationMinutes: number | null;
  description: string;
}
const seedDraft = (api: APIRequestContext, date: string, lines: Line[], baseVersion = 0) =>
  ok(api, "PUT", `${API}/drafts/${date}`, { baseVersion, entries: lines.map((l) => ({ id: null, workRef: null, ...l })) });

const chatInput = (page: Page) => page.getByTestId("worklog-chat-input");
const board = (page: Page) => page.getByTestId("worklog-board");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const field = (entry: Locator, name: "ticket" | "duration" | "description") => entry.getByTestId(`worklog-board-entry-${name}`);
const leaveDialog = (page: Page) => page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });

async function openChat(page: Page) {
  await page.goto(`/worklog-assistant/chat?date=${TODAY}`);
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
}
/** 201 (D-7): dòng nháp mặc định ở dạng đọc; bấm bút thì mới có ô. Dòng đang mở thì thôi (bấm bút lần nữa là đóng). */
async function openRow(row: Locator) {
  if ((await row.getAttribute("data-mode")) !== "edit") await row.getByTestId("worklog-board-entry-edit").click();
  await expect(row).toHaveAttribute("data-mode", "edit");
}
/** 201 (D-8): nháp tự lưu, không còn nút Lưu. */
const saveState = (page: Page) => page.getByTestId("worklog-board-save-state");
async function expectSaved(page: Page) {
  await expect(saveState(page)).toHaveAttribute("data-state", "saved", T10);
}
/** App không phản hồi khi lưu nháp; trả hàm gỡ. */
async function breakDraftSave(page: Page) {
  const url = `**${API}/drafts/*`;
  await page.route(url, (route) => (route.request().method() === "PUT" ? route.abort("connectionrefused") : route.fallback()));
  return () => page.unroute(url);
}
async function addLine(page: Page, description: string) {
  await page.getByTestId("worklog-board-add").click();
  await field(entries(page).last(), "description").fill(description);
}
/** Yêu cầu đăng xuất mà trang đã gửi. */
function logoutRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "DELETE" && new URL(r.url()).pathname.includes("session")) seen.push(r.url());
  });
  return seen;
}

// ---- AC-11: đăng xuất khi chưa lưu ----

test("AC-11 Đăng xuất ở bảng nháp: chỉ hỏi khi lưu không được, lưu được thì lưu rồi đăng xuất", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await openChat(page);
  const repair = await breakDraftSave(page);
  await addLine(page, "ログイン画面の修正");
  await expect(saveState(page)).toHaveAttribute("data-state", "failed", T10);
  const sent = logoutRequests(page);

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(leaveDialog(page)).toBeVisible(T10);
  expect(sent, "chưa đăng xuất trước khi người dùng trả lời").toEqual([]);
  await leaveDialog(page).getByRole("button", { name: "Ở lại" }).click();
  await expect(leaveDialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/worklog-assistant\/chat/);
  await expect(field(entries(page).first(), "description")).toHaveValue("ログイン画面の修正");
  // Phiên còn: lưu được thay đổi đó.
  await repair();
  await page.getByTestId("worklog-board-save-retry").click();
  await expectSaved(page);
  expect(sent).toEqual([]);

  // Lưu được: đăng xuất không hỏi, chữ vừa gõ đã được lưu.
  await openRow(entries(page).first());
  await field(entries(page).first(), "description").fill("ログイン画面の修正 (追記)");
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect(leaveDialog(page)).toHaveCount(0);
  await logInThroughForm(page, MAI);
  await openChat(page);
  await expect(entries(page).first().getByTestId("worklog-board-entry-description-text")).toHaveText("ログイン画面の修正 (追記)", T10);
});

test("AC-11 Đăng xuất khi chưa lưu ở Bộ rule", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await page.goto("/worklog-assistant/rules");
  const project = page.getByTestId("worklog-rules-project").first();
  await expect(project).toHaveValue("Sao Mai", T10);
  await project.fill("Sao Hôm");
  await expect(page.getByTestId("worklog-rules-dirty")).toBeVisible();
  const sent = logoutRequests(page);

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(leaveDialog(page)).toBeVisible(T10);
  await leaveDialog(page).getByRole("button", { name: "Ở lại" }).click();
  await expect(leaveDialog(page)).toHaveCount(0);
  await expect(project).toHaveValue("Sao Hôm");
  await page.getByTestId("worklog-rules-save").click();
  await expect(page.getByTestId("worklog-rules-saved")).toBeVisible(T10);
  expect(sent).toEqual([]);
});

// ---- AC-12: câu chat đang gõ ----

const CHAT_TEXT = "午前はログイン画面の修正をした";

test("AC-12 Câu chat đang gõ còn khi sang trang khác rồi quay lại", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await openChat(page);
  await chatInput(page).fill(CHAT_TEXT);
  await page.getByTestId("nav-worklog-rules").click();
  await expect(page.getByTestId("worklog-rules")).toBeVisible(T10);
  await page.getByTestId("nav-worklog-day").click();
  await page.goto(`/worklog-assistant/chat?date=${TODAY}`);
  await expect(chatInput(page)).toHaveValue(CHAT_TEXT, T10);

  await harness.setWorklogAi([{ output: { kind: "off_topic", message: "Mình chỉ giúp soạn log work.", operations: [] } }]);
  await page.getByTestId("worklog-chat-send").click();
  await expect(chatInput(page)).toHaveValue("", T10);
  await page.getByTestId("nav-worklog-rules").click();
  await expect(page.getByTestId("worklog-rules")).toBeVisible(T10);
  await openChat(page);
  await expect(chatInput(page)).toHaveValue("");
});

test("AC-12 Đăng xuất xoá câu chat: người khác đăng nhập cùng tab không thấy", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await openChat(page);
  await chatInput(page).fill(CHAT_TEXT);
  // Trước hết chữ phải được nhớ thật, không thì phần "không lộ" bên dưới không kiểm gì.
  await page.getByTestId("nav-worklog-rules").click();
  await expect(page.getByTestId("worklog-rules")).toBeVisible(T10);
  await openChat(page);
  await expect(chatInput(page)).toHaveValue(CHAT_TEXT, T10);
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await logInThroughForm(page, AN);
  await openChat(page);
  await expect(chatInput(page)).toHaveValue("");

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await logInThroughForm(page, MAI);
  await openChat(page);
  await expect(chatInput(page)).toHaveValue("");
});

// ---- AC-13: tham chiếu chưa có trong Description ----

test("AC-28 Không còn ô Tham chiếu, không nhắc tham chiếu; sửa Description thì chỉ có chữ của người dùng", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 60, description: "ログイン画面の修正" }]);
  await openChat(page);
  const line = entries(page).first();
  await openRow(line);
  await expect(line.getByRole("textbox")).toHaveCount(3, T10); // Ticket log, Giờ, Description
  await expect(line).not.toContainText("sao-mai/web#12");
  await expect(line).not.toContainText("Description chưa có");
  await field(line, "description").fill("ログイン画面の修正 (確認済み)");
  await expectSaved(page);
  await page.reload();
  await expect(entries(page).first().getByTestId("worklog-board-entry-description-text")).toHaveText("ログイン画面の修正 (確認済み)", T10);
});

test("AC-29 Description không có tham chiếu vẫn log được", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-1", durationMinutes: 60, description: "ログイン画面の修正" }]);
  await openChat(page);
  await page.getByTestId("worklog-board-log").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logLines(page).first()).toHaveAttribute("data-blocked", "false");
  await expect(logDialog(page).getByTestId("worklog-log-confirm")).toBeEnabled();
});

// ---- AC-30, AC-31, AC-32: giờ bắt đầu, mọi lý do một lần, nháp nhiều ngày ----

test("AC-30 Giờ bắt đầu né worklog đã có, thấy trước khi log và ghi đúng giờ đó", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-1", durationMinutes: 90, description: "一" }]);
  await openChat(page);
  const logOnce = async (start: string) => {
    await page.getByTestId("worklog-board-log").click();
    await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
    await expect(logDialog(page).getByTestId("worklog-log-start")).toHaveText([start]);
    await page.getByTestId("worklog-log-confirm").click();
    await expect(logDialog(page)).toHaveAttribute("data-state", "done", T10);
    await page.getByTestId("worklog-log-close").click();
  };
  await logOnce("từ 09:00");
  // Lô thứ hai trong ngày: trước đây lại bắt đầu 09:00 và chồng lên lô đầu.
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-2", durationMinutes: 30, description: "二" }], 2);
  await page.reload();
  await expect(entries(page)).toHaveCount(1, T10);
  await logOnce("từ 10:30");
  expect((await harness.jiraWrites()).map((w) => (w.body as { started: string }).started)).toEqual(["2026-12-11T09:00:00.000+0700", "2026-12-11T10:30:00.000+0700"]);
});

test("AC-31 Dòng thiếu giờ mà ticket cũng sai thì báo cả hai lý do một lần", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-404", durationMinutes: null, description: "一" }]);
  await openChat(page);
  await page.getByTestId("worklog-board-log").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logDialog(page).getByTestId("worklog-log-block")).toHaveText(["Thiếu giờ", "Jira không thấy ticket"]);
});

test("AC-32 Còn nháp ở nhiều ngày thì cả trang ngày và trang soạn đều báo, log một lần được mọi ngày", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-1", durationMinutes: 60, description: "一" }]);
  const bar = page.getByTestId("worklog-pending-drafts");
  await page.goto(dayUrl(TODAY));
  await expect(page.getByTestId("worklog-day-drafts")).toBeVisible(T10);
  await expect(bar, "một ngày thì đã có nút log riêng").toHaveCount(0);

  await seedDraft(page.request, YESTERDAY, [{ logTicket: "SM-2", durationMinutes: 30, description: "二" }]);
  await openChat(page);
  await expect(bar).toContainText("Còn nháp chưa log ở 2 ngày, tổng 1h 30m", T10);
  await bar.getByRole("link", { name: "Thứ Năm, 10/12/2026" }).click();
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);

  await page.goto(dayUrl(TODAY));
  await bar.getByRole("button", { name: "Log cả 2 ngày…" }).click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logLines(page)).toHaveCount(2);
  expect(await harness.jiraWrites(), "mở hộp chưa ghi gì").toEqual([]);
  await page.getByTestId("worklog-log-cancel").click();
  await expect(page.getByTestId("worklog-pending-log")).toBeFocused();
  await page.getByTestId("worklog-pending-log").click();
  await page.getByTestId("worklog-log-confirm").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "done", T10);
  await expect(bar, "log hết thì hết nhắc").toHaveCount(0, T10);
  expect(await harness.jiraWrites()).toHaveLength(2);
});

// ---- AC-14: từ hộp log về đúng ô ----

const logDialog = (page: Page) => page.getByTestId("worklog-log-dialog");
const logLines = (page: Page) => logDialog(page).getByTestId("worklog-log-line");

test("AC-14 Từ hộp log về đúng ô", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [
    { logTicket: "SM-2", durationMinutes: 30, description: "朝会" },
    { logTicket: "SM-1", durationMinutes: 60, description: "" },
  ]);
  await openChat(page);
  await page.getByTestId("worklog-board-log").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logLines(page)).toHaveCount(2);
  await expect(logLines(page).nth(0), "dòng bị chặn đứng trước").toHaveAttribute("data-blocked", "true");
  await expect(logLines(page).nth(1)).toHaveAttribute("data-blocked", "false");
  await expect(logLines(page).nth(0).getByRole("button", { name: "Sửa dòng này" })).toBeVisible();
  await expect(logLines(page).nth(1).getByRole("button", { name: "Sửa dòng này" })).toHaveCount(0);
});

test("AC-14 \"Sửa dòng này\" đóng hộp, về đúng ngày và focus đúng ô", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, YESTERDAY, [{ logTicket: "SM-2", durationMinutes: null, description: "朝会" }]);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-2", durationMinutes: 30, description: "夕会" }]);
  await openChat(page);
  await harness.setWorklogAi([{ output: { kind: "log_request", message: "Mình mở hộp xác nhận.", operations: [] } }]);
  await chatInput(page).fill("log đi");
  await page.getByTestId("worklog-chat-send").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  const blocked = logDialog(page).locator('[data-testid="worklog-log-line"][data-blocked="true"]');
  await blocked.getByRole("button", { name: "Sửa dòng này" }).click();
  await expect(logDialog(page)).toHaveCount(0, T10);
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(field(entries(page).first(), "duration")).toBeFocused(T10);
});

// ---- Bảng nháp đang có thay đổi khi AI trả lời ----

test("AC-11 AI trả lời lúc bảng nháp có thay đổi chưa lưu thì không mất chữ", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await openChat(page);
  const step: WorklogAiStep = {
    output: {
      kind: "operations",
      message: "Mình đã thêm 1 dòng.",
      operations: [
        { op: "add", entryId: null, entry: { date: YESTERDAY, logTicket: "SM-2", workRef: null, durationMinutes: 30, description: "朝会" } },
      ],
    },
  };
  await harness.setWorklogAi([step]);
  // Giữ câu trả lời ở trình duyệt: server đã xử lý xong, trang chưa nhận.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${API}/chat/messages`, async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  await chatInput(page).fill("昨日は朝会30分");
  await page.getByTestId("worklog-chat-send").click();
  await addLine(page, "入力中のメモ");
  release();

  await expect(page.getByTestId("worklog-chat-message").filter({ hasText: "Mình đã thêm 1 dòng." })).toBeVisible(T10);
  await settle(page);
  await expect(board(page)).toHaveAttribute("data-date", TODAY);
  await expect(entries(page).first()).toHaveAttribute("data-mode", "edit");
  await expect(field(entries(page).first(), "description")).toHaveValue("入力中のメモ");
  // Ngày đang mở không bị AI đổi: hết chờ thì lưu tiếp.
  await expectSaved(page);
  const day = await (await page.request.get(`${API}/drafts?date=${TODAY}`)).json();
  expect((day as { entries: Array<{ description: string }> }).entries.map((e) => e.description)).toEqual(["入力中のメモ"]);
});

// ---- B3, B6 ----

test("B3 Xoá dòng nháp xong hoàn tác được", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await openChat(page);
  await addLine(page, "入力中のメモ");
  await page.getByTestId("worklog-board-entry-done").click();
  await expectSaved(page);
  const savedDescriptions = async () => {
    const day = (await (await page.request.get(`${API}/drafts?date=${TODAY}`)).json()) as { entries: Array<{ description: string }> };
    return day.entries.map((e) => e.description);
  };
  const remove = entries(page).first().getByTestId("worklog-board-entry-delete");
  const undo = page.getByTestId("worklog-board-undo");

  await remove.click();
  await expect(entries(page)).toHaveCount(0);
  await expect.poll(savedDescriptions, T10).toEqual([]);
  await expect(undo).toHaveAccessibleName("Hoàn tác xoá dòng 1");
  await undo.click();
  await expect(entries(page).first().getByTestId("worklog-board-entry-description-text")).toHaveText("入力中のメモ");
  await expect.poll(savedDescriptions, T10).toEqual(["入力中のメモ"]);
  await expectSaved(page);

  await remove.click();
  await expect(undo).toBeVisible();
  await page.getByTestId("worklog-board-add").click();
  await expect(undo).toHaveCount(0);
});

// ---- AC-15, AC-16: Todo ----

let keySeq = 0;
const clientKey = () => (Date.now().toString(16) + (++keySeq).toString(16).padStart(8, "0")).padStart(32, "0");

async function seedTasks(api: APIRequestContext, titles: string[], signal?: (i: number) => [string, object]): Promise<number[]> {
  const sticky = await api.post("/api/todo/stickies", { data: { name: "Dự án Sao Mai", color: 1, clientKey: clientKey() } });
  expect(sticky.ok(), `tạo sticky: ${sticky.status()}`).toBe(true);
  const stickyId = ((await sticky.json()) as { id: number }).id;
  const ids: number[] = [];
  for (const [i, title] of titles.entries()) {
    const res = await api.post(`/api/todo/stickies/${stickyId}/tasks`, { data: { title, clientKey: clientKey() } });
    expect(res.ok(), `ghi việc: ${res.status()}`).toBe(true);
    const id = ((await res.json()) as { id: number }).id;
    if (signal) {
      const [which, data] = signal(i);
      await ok(api, "PUT", `/api/todo/signals/${which}`, { item: { kind: "task", id }, ...data });
    }
    ids.push(id);
  }
  return ids;
}
const task = (page: Page, title: string) => page.getByTestId("todo-task").filter({ has: page.getByText(title, { exact: true }) });
async function openDueEditor(page: Page, title: string) {
  await task(page, title).getByTestId("todo-task-actions").click();
  await page.getByTestId("todo-task-set-due").click();
  await expect(task(page, title).getByTestId("todo-task-due-input")).toBeVisible(T10);
}

test("AC-15 Hạn nhanh ở Todo", async ({ page, harness }) => {
  // Đồng hồ server 30/06/2027, đồng hồ trình duyệt vẫn là giờ thật: nút phải theo ngày của server.
  await harness.setClock("2027-06-30T03:00:00Z");
  await seedTasks(page.request, ["設計書を確認する"]);
  await page.goto("/todo");
  const row = task(page, "設計書を確認する");
  const today = row.getByRole("button", { name: "Hôm nay", exact: true });
  const tomorrow = row.getByRole("button", { name: "Ngày mai", exact: true });
  const input = row.getByTestId("todo-task-due-input");

  await openDueEditor(page, "設計書を確認する");
  await expect(today).toBeVisible();
  await tomorrow.click();
  await expect(input).toHaveCount(0, T10);
  await page.reload();
  await openDueEditor(page, "設計書を確認する");
  await expect(input).toHaveValue("2027-07-01");
  await expect(tomorrow, "đang đúng hạn đó thì không hiện nút trùng").toHaveCount(0);

  await today.click();
  await expect(input).toHaveCount(0, T10);
  await page.reload();
  await openDueEditor(page, "設計書を確認する");
  await expect(input).toHaveValue("2027-06-30");
  await expect(today).toHaveCount(0);
  await expect(tomorrow).toBeVisible();
});

test("AC-16 Chọn đủ ba việc không làm bảng nhảy", async ({ page, harness }) => {
  await harness.setClock("2027-06-30T03:00:00Z");
  // Đủ việc cho cả hai nhóm gợi ý, để cột Gợi ý vẫn đầy sau ba lần chọn: chiều cao khu Hôm nay không đổi vì thiếu gợi ý.
  const titles = Array.from({ length: 12 }, (_, i) => `設計書を確認する ${i + 1}`);
  await seedTasks(page.request, titles, (i) => (i < 6 ? ["due", { due: "2027-06-30" }] : ["important", { important: true }]));
  await page.goto("/todo");
  const toggle = page.getByTestId("todo-suggestions-toggle");
  const area = page.getByTestId("todo-suggestions");
  await expect(toggle).toBeVisible(T10);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(area).toBeVisible();

  const sticky = page.getByTestId("todo-sticky").first();
  const choose = area.getByRole("button", { name: /^Chọn “.+” cho hôm nay$/ }).first();
  const chosen = page.getByTestId("todo-today-item");
  for (const n of [1, 2]) {
    await choose.click();
    await expect(chosen).toHaveCount(n, T10);
  }
  await settle(page);
  const before = await boxOf(sticky);
  await choose.click();
  await expect(chosen).toHaveCount(3, T10);
  await settle(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(area).toBeVisible();
  const after = await boxOf(sticky);
  expect(Math.abs(after.y - before.y), "bảng không nhảy theo chiều dọc").toBeLessThanOrEqual(2);
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(2);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(area).toBeHidden();
});

// ---- Sau review: quay lại mục cũ, chat đang chạy, "log đi" khi bảng bẩn, phím k ----

test("AC-6 Trang đầy đủ mở từ Backlog: quay lại vẫn ghi Backlog, bấm lần nữa về danh sách", async ({ page, harness }) => {
  await seedTranslated(harness, [issue("I_A", 12, "ログイン画面が崩れる", { status: "Todo" })]);
  await page.goto("/backlog");
  await backlogRow(page, "I_A").getByTestId("backlog-row-title").click();
  await page.getByTestId("issue-panel-full-page").click();
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await page.getByTestId("nav-todo-board").click();
  await expect(page.getByTestId("todo-page")).toBeVisible(T10);

  await page.getByTestId("nav-backlog").click();
  await expect(page).toHaveURL(/\/issues\/I_A/);
  await expect(page.getByTestId("nav-backlog")).toHaveAttribute("aria-current", "page", T10);
  await expect(page.getByTestId("nav-inbox")).not.toHaveAttribute("aria-current", "page");
  await page.getByTestId("nav-backlog").click();
  await expect(page).toHaveURL(/\/backlog$/);
});

for (const where of ["panel", "trang đầy đủ"] as const) {
  test(`AC-9 "Đánh dấu chưa đọc" ở ${where} còn nguyên khi sang mục khác rồi quay lại`, async ({ page, harness }) => {
    await seedTranslated(harness, [issue("I_A", 12, "ログイン画面が崩れる")]);
    await page.goto("/");
    await inboxRow(page, "I_A").locator("a").first().click();
    await expect(panel(page)).toBeVisible(T10);
    // Đợi app tự đánh dấu đã đọc xong rồi mới bấm "chưa đọc".
    await expect(inboxRow(page, "I_A").getByTestId("issue-row-unread")).toHaveCount(0, T10);
    if (where === "trang đầy đủ") {
      await page.getByTestId("issue-panel-full-page").click();
      await expect(panel(page)).toHaveCount(0, T10);
    }
    const reader = where === "panel" ? panel(page) : page.getByTestId("issue-page");
    const markRead = reader.getByRole("button", { name: "Đánh dấu đã đọc" });
    await reader.getByRole("button", { name: "Đánh dấu chưa đọc" }).click();
    await expect(markRead).toBeVisible(T10);
    await page.getByTestId("nav-todo-board").click();
    await expect(page.getByTestId("todo-page")).toBeVisible(T10);

    await page.getByTestId("nav-inbox").click();
    await expect(page).toHaveURL(/issues\/I_A|issue=I_A/);
    await expect(markRead).toBeVisible(T10);
    // Việc tự đánh dấu đã đọc (nếu có) xảy ra ngay khi dữ liệu trang về: chờ một nhịp rồi nhìn lại.
    await page.waitForTimeout(1500);
    await expect(markRead).toBeVisible();
    if (where === "trang đầy đủ") await page.getByTestId("nav-inbox").click();
    await expect(inboxRow(page, "I_A").getByTestId("issue-row-unread")).toBeVisible(T10);
  });
}

test("AC-6 Bấm mục cũ rồi \"Ở lại\": lần chuyển trang sau không bị cuộn theo chỗ cũ", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await page.setViewportSize({ width: 1280, height: 240 });
  await page.goto("/worklog-assistant/calendar");
  await expect(page.getByTestId("nav-worklog-calendar")).toHaveAttribute("aria-current", "page", T10);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), T10).toBeGreaterThan(300);
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(200);

  await page.getByTestId("nav-worklog-rules").click();
  const project = page.getByTestId("worklog-rules-project").first();
  await expect(project).toHaveValue("Sao Mai", T10);
  await project.fill("Sao Hôm");
  await page.getByTestId("nav-worklog-calendar").click();
  await leaveDialog(page).getByRole("button", { name: "Ở lại" }).click();
  await page.getByTestId("worklog-rules-save").click();
  await expect(page.getByTestId("worklog-rules-saved")).toBeVisible(T10);

  await page.getByTestId("nav-worklog-day").click();
  await expect(page.getByTestId("nav-worklog-day")).toHaveAttribute("aria-current", "page", T10);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), T10).toBeGreaterThan(40);
  // Việc trả chỗ cuộn (nếu còn treo) chờ nội dung đủ cao tối đa 2 giây rồi mới cuộn.
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0);
});

/** Giữ câu trả lời của lượt chat ở trình duyệt tới khi gọi hàm trả về. */
async function holdTurn(page: Page, status?: number) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${API}/chat/messages`, async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill(status === undefined ? { response } : { status, json: { error: "app_error" } });
  });
  return () => release();
}

for (const fails of [false, true]) {
  test(`AC-12 Quay lại khi lượt gửi còn chạy thì ô khoá; gửi ${fails ? "lỗi thì chữ còn" : "xong thì hết chữ"}`, async ({ page, context, baseURL, harness }) => {
    await asMai(harness, page, context, baseURL!);
    await openChat(page);
    await harness.setWorklogAi([{ output: { kind: "off_topic", message: "Mình chỉ giúp soạn log work.", operations: [] } }]);
    const release = await holdTurn(page, fails ? 500 : undefined);
    await chatInput(page).fill(CHAT_TEXT);
    await page.getByTestId("worklog-chat-send").click();
    await page.getByTestId("nav-worklog-rules").click();
    await expect(page.getByTestId("worklog-rules")).toBeVisible(T10);
    // Mục "Log work ngày" nhớ trang soạn vừa rời.
    await page.getByTestId("nav-worklog-day").click();

    await expect(chatInput(page)).toHaveValue(CHAT_TEXT, T10);
    await expect(chatInput(page)).toBeDisabled();
    await expect(page.getByTestId("worklog-chat-send")).toBeDisabled();
    release();
    await expect(chatInput(page)).toBeEnabled(T10);
    await expect(chatInput(page)).toHaveValue(fails ? CHAT_TEXT : "");
  });
}

test("AC-14 \"log đi\" lúc bảng nháp chưa lưu thì lưu rồi mới mở hộp log", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-1", durationMinutes: 60, description: "ログイン画面の修正" }]);
  await openChat(page);
  await harness.setWorklogAi([{ output: { kind: "log_request", message: "Mình mở hộp xác nhận.", operations: [] } }]);
  const release = await holdTurn(page);
  await chatInput(page).fill("log đi");
  await page.getByTestId("worklog-chat-send").click();
  const order: string[] = [];
  page.on("response", (r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `${API}/drafts/${TODAY}` && order.push("saved"));
  page.on("request", (r) => new URL(r.url()).pathname === `${API}/log-batch/preview` && order.push("preview"));
  await openRow(entries(page).first());
  await field(entries(page).first(), "description").fill("ログイン画面の修正 (追記)");
  release();

  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  expect(order.slice(0, 2), "lưu xong mới kiểm").toEqual(["saved", "preview"]);
  await expect(page.getByTestId("worklog-chat-log-blocked")).toHaveCount(0);
  const day = (await (await page.request.get(`${API}/drafts?date=${TODAY}`)).json()) as { entries: Array<{ description: string }> };
  expect(day.entries.map((e) => e.description)).toEqual(["ログイン画面の修正 (追記)"]);
});

for (const list of [
  { name: "Inbox", url: "/", rows: "issue-row", row: inboxRow, link: (row: Locator) => row.locator("a").first() },
  { name: "Backlog", url: "/backlog", rows: "backlog-row", row: backlogRow, link: (row: Locator) => row.getByTestId("backlog-row-title") },
] as const) {
  test(`AC-7 Phím k ở ${list.name}: dòng đang mở không bị nhãn dính hay khung che`, async ({ page, harness }) => {
    await seedTranslated(harness, manyIssues(40));
    await page.goto(list.url);
    await expect(page.getByTestId(list.rows)).toHaveCount(40, T10);
    await list.link(list.row(page, "I_20")).click();
    await expect(panel(page)).toBeVisible(T10);
    await expectRail(page);
    // Đưa dòng đang mở lên sát đỉnh khung, rồi đi lên một dòng.
    await list.row(page, "I_20").evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 40));
    await settle(page);
    await page.keyboard.press("k");
    await expect(page).toHaveURL(/\/issues\/I_19/);
    await settle(page);
    // Phần trên của dòng phải nằm dưới mép khung và dưới nhãn ngày dính đỉnh (chỉ Inbox có nhãn).
    const hiddenPx = () =>
      list.row(page, "I_19").evaluate((row) => {
        const frame = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--frame-gap"));
        const label = row.closest("section")?.querySelector("h2, h3")?.getBoundingClientRect();
        const limit = label && label.top <= frame + 1 ? label.bottom : frame;
        return Math.max(0, Math.round(limit - row.getBoundingClientRect().top));
      });
    await expect.poll(hiddenPx, T10).toBeLessThanOrEqual(1);
  });
}

test("AC-11 Đăng xuất khi lưu không được, chọn rời trang: đăng xuất xong, không hỏi lần hai", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await openChat(page);
  await breakDraftSave(page);
  await addLine(page, "ログイン画面の修正");
  await expect(saveState(page)).toHaveAttribute("data-state", "failed", T10);
  const sent = logoutRequests(page);
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await leaveDialog(page).getByRole("button", { name: "Ở lại" }).click();
  await expect(page.getByRole("button", { name: "Đăng xuất" })).toBeFocused();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await leaveDialog(page).getByRole("button", { name: "Rời trang, bỏ thay đổi" }).click();
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect(leaveDialog(page)).toHaveCount(0);
  expect(sent).toHaveLength(1);
});

test("AC-5 Tab không thoát khỏi ngăn kéo, đóng thì focus về \"Mở menu\"", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/todo");
  const open = page.getByRole("button", { name: "Mở menu" });
  await open.click();
  const drawer = page.getByTestId("nav-drawer");
  await expect(drawer).toBeVisible(T10);
  const count = await drawer.locator("a, button").count();
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < count + 2; i++) {
      await page.keyboard.press(key);
      // `dialog` modal: focus ở trong ngăn, hoặc ra ngoài tài liệu (thanh của trình duyệt), không bao giờ vào trang phía sau.
      expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement?.closest('[data-testid="nav-drawer"]') != null)).toBe(true);
    }
  }
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();
});

test("AC-14 \"Sửa dòng này\" focus ô Ticket khi Jira không thấy ticket", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-404", durationMinutes: 30, description: "朝会" }]);
  await openChat(page);
  await page.getByTestId("worklog-board-log").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await logDialog(page).getByRole("button", { name: "Sửa dòng này" }).click();
  await expect(logDialog(page)).toHaveCount(0, T10);
  await expect(field(entries(page).first(), "ticket")).toBeFocused(T10);
});

// ---- Sau nghiệm thu: lý do của lần kiểm trên bảng nháp, "Sửa nháp" ở màn hẹp, ticket cần xem lại cạnh nút Lưu ----

const checkNote = (entry: Locator) => entry.getByTestId("worklog-board-entry-check");

test("Lý do bị chặn của lần kiểm còn trên dòng nháp sau khi đóng hộp log, mất khi sửa dòng", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [
    { logTicket: "SM-1", durationMinutes: 60, description: "" },
    { logTicket: "SM-2", durationMinutes: 30, description: "朝会 sao-mai/web#2" },
  ]);
  await openChat(page);
  const line = entries(page).first();
  await expect(checkNote(line), "chưa kiểm thì chưa có gì").toHaveCount(0);
  await page.getByTestId("worklog-board-log").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("worklog-log-cancel").click();

  await expect(checkNote(line)).toContainText("Lần kiểm vừa rồi bị chặn:");
  await expect(checkNote(line)).toContainText("Thiếu description");
  await expect(checkNote(entries(page).nth(1))).toHaveCount(0);
  await openRow(line);
  const id = await checkNote(line).getAttribute("id");
  await expect(field(line, "description")).toHaveAttribute("aria-describedby", new RegExp(id!));

  await field(line, "description").fill("sao-mai/web#12 ログイン画面の修正");
  await expect(checkNote(line)).toHaveCount(0);
});

test("Màn hẹp: \"Sửa nháp\" tới thẳng khối Nháp, \"Soạn log\" vẫn vào chat; dòng nào cũng có nhãn", async ({ page, context, baseURL, harness }) => {
  await page.setViewportSize(PHONE);
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [
    { logTicket: "SM-1", durationMinutes: 60, description: "一" },
    { logTicket: "SM-2", durationMinutes: 30, description: "二" },
  ]);
  await page.goto(`/worklog-assistant/day?date=${TODAY}`);
  await page.getByTestId("worklog-day-drafts-link").click();
  const heading = page.getByTestId("worklog-board-draft").getByRole("heading", { name: "Nháp" });
  await expect(heading).toBeFocused(T10);
  await expect(heading).toBeInViewport();
  const second = entries(page).nth(1);
  await openRow(second);
  for (const [name, label] of [["ticket", "Ticket log"], ["duration", "Giờ"]] as const) {
    const shown = await field(second, name).evaluate((el) => getComputedStyle(el.parentElement!, "::before").content);
    expect(shown).toContain(label);
  }

  await page.goto(`/worklog-assistant/day?date=${TODAY}`);
  await page.getByTestId("worklog-day-chat-link").click();
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await page.waitForTimeout(500);
  await expect(heading).not.toBeFocused();
});

test("Lưu bộ rule có ticket cần xem lại thì nói ngay cạnh nút Lưu", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await page.goto("/worklog-assistant/rules");
  const project = page.getByTestId("worklog-rules-project").first();
  await expect(project).toHaveValue("Sao Mai", T10);
  // Ticket log mặc định không có trên Jira giả.
  await page.getByRole("textbox", { name: "Ticket log mặc định" }).first().fill("SM-99");
  await page.getByTestId("worklog-rules-save").click();
  const warning = page.getByTestId("worklog-rules-saved-tickets");
  await expect(warning).toHaveText("1 ticket cần xem lại.", T10);
  await page.getByTestId("worklog-rules-saved-tickets-show").click();
  await expect(page.getByRole("heading", { name: "Kiểm ticket trên Jira" })).toBeFocused();
});

// ---- tester lượt cuối: đọc issue ----

/** Mép trên của một dòng so với khung nhìn: "chỗ đang đọc" của danh sách. */
const topOf = async (row: Locator) => Math.round((await boxOf(row)).y);
const near = (read: () => Promise<number>, want: number) => expect.poll(async () => Math.abs((await read()) - want), T10).toBeLessThanOrEqual(2);
/** Cuộn để dòng `I_20` nằm giữa màn hình rồi mở panel từ nó. */
async function openDeepRow(page: Page, row: Locator) {
  await expect(row).toBeVisible(T10);
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await row.getByRole("link").click();
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("ログイン画面の不具合 20", T10);
  await settle(page);
  return topOf(row);
}
async function openFull(page: Page) {
  await panel(page).getByTestId("issue-panel-full-page").click();
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("issue-title-ja")).toBeVisible(T10);
}

for (const [name, viewport] of [["1280px", DESKTOP], ["390px", PHONE]] as const) {
  test(`Back từ trang đầy đủ về panel đang đọc, đúng dòng và chỗ cuộn (${name})`, async ({ page, harness }) => {
    await page.setViewportSize(viewport);
    await seedTranslated(harness, manyIssues(30));
    await page.goto("/");
    const row = inboxRow(page, "I_20");
    const top = await openDeepRow(page, row);
    await openFull(page);

    await page.goBack();
    await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("ログイン画面の不具合 20", T10);
    await expect(row).toHaveAttribute("data-panel-current", "true");
    await near(() => topOf(row), top);

    // Back lần nữa đóng panel như bình thường.
    await page.goBack();
    await expect(panel(page)).toHaveCount(0, T10);
    await expect(page).toHaveURL(/\/$/);
  });
}

test("Đóng panel sau khi Back không lùi quá danh sách", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(3));
  await page.goto("/backlog");
  await expect(backlogRow(page, "I_1")).toBeVisible(T10);
  await sidebar(page).getByRole("link", { name: "Inbox" }).click();
  await inboxRow(page, "I_2").getByRole("link").click();
  await expect(panel(page)).toBeVisible(T10);
  await openFull(page);
  await page.goBack();
  await expect(panel(page)).toBeVisible(T10);

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0, T10);
  await expect(page).toHaveURL(/\/$/);
  await expect(inboxRow(page, "I_2")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/backlog$/, T10);
});

test("Link danh sách ở đường dẫn trang đầy đủ về đúng bộ lọc và dòng, không mở panel", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(30));
  await page.goto("/backlog?state=all");
  const row = backlogRow(page, "I_20");
  const top = await openDeepRow(page, row);
  await openFull(page);

  await page.getByTestId("issue-page").getByRole("link", { name: "Backlog", exact: true }).click();
  await expect(page).toHaveURL(/\/backlog\?state=all$/, T10);
  await expect(panel(page)).toHaveCount(0);
  await near(() => topOf(row), top);
});

test("\"Chưa đọc\" vẫn giữ khi Back từ trang đầy đủ về panel", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(3));
  await page.goto("/");
  await inboxRow(page, "I_2").getByRole("link").click();
  await panel(page).getByTestId("issue-mark-unread").click();
  await expect(inboxRow(page, "I_2").getByTestId("issue-row-unread")).toHaveCount(1, T10);
  await openFull(page);
  await page.goBack();
  await expect(panel(page).getByTestId("issue-mark-read")).toBeVisible(T10);
  await page.waitForTimeout(500);
  await expect(inboxRow(page, "I_2").getByTestId("issue-row-unread")).toHaveCount(1);

  // Đổi ý trên trang đầy đủ thì panel theo ý mới nhất.
  await openFull(page);
  await page.getByTestId("issue-mark-read").click();
  await expect(page.getByTestId("issue-mark-unread")).toBeVisible(T10);
  await page.getByTestId("issue-mark-unread").click();
  await expect(page.getByTestId("issue-mark-read")).toBeVisible(T10);
  await page.goBack();
  await expect(panel(page).getByTestId("issue-mark-read")).toBeVisible(T10);
  await page.waitForTimeout(500);
  await expect(inboxRow(page, "I_2").getByTestId("issue-row-unread")).toHaveCount(1);
});

test("Tạo link mời xong thì kết quả vào tầm nhìn, focus ở nút sao chép và có thông báo", async ({ page }) => {
  await page.goto("/admin/invites");
  await page.getByTestId("invite-tool").and(page.locator('[data-tool="todo"]')).getByRole("checkbox").check();
  await page.getByTestId("invite-create").click();
  const copyButton = page.getByTestId("invite-created-copy");
  await expect(copyButton).toBeFocused(T10);
  await expect(copyButton).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("invite-created").getByText("Đã tạo link mời")).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("invite-created-announce")).toHaveText("Đã tạo link mời");
  await expect(page.getByTestId("invite-created-announce")).toHaveAttribute("role", "status");
});

test("Bấm mở nhóm cuối menu thì các mục của nhóm hiện ra, tiêu đề vẫn thấy", async ({ browser, baseURL, harness }) => {
  const { ctx, page } = await freshPage(browser, harness, baseURL!);
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/");
  const head = groupHead(page, "admin");
  await expect(head).toHaveAttribute("aria-expanded", "false", T10);
  await head.click();
  const links = page.locator('[data-nav-group="admin"] a');
  await expect(links.last()).toBeInViewport({ ratio: 1, ...T10 });
  await expect(head).toBeInViewport({ ratio: 1 });
  await ctx.close();
});

test("Chú thích nút \"Issue sau\" nằm dưới nút, không che mã issue và nút trước", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(3));
  await page.goto("/");
  await inboxRow(page, "I_2").getByRole("link").click();
  const next = panel(page).getByTestId("issue-panel-next");
  await next.hover();
  const tip = await next.evaluate((button) => {
    const style = getComputedStyle(button.parentElement!, "::after");
    return { visibility: style.visibility, top: parseFloat(style.top), left: parseFloat(style.left), height: button.getBoundingClientRect().height };
  });
  expect(tip.visibility).toBe("visible");
  expect(tip.top).toBeGreaterThanOrEqual(tip.height);
  expect(tip.left).toBe(0);
});

test("Ô tìm Backlog đang lọc không cắt chữ gợi ý", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(3).map((i) => ({ ...i, labels: ["backend"] })));
  await page.goto("/backlog?assignee=none&label=%5B%22backend%22%5D");
  const input = page.getByTestId("backlog-search-input");
  await expect(page.getByTestId("backlog-save-filter")).toBeVisible(T10);
  const cut = await input.evaluate((el: HTMLInputElement) => {
    const style = getComputedStyle(el);
    const context = document.createElement("canvas").getContext("2d")!;
    context.font = style.font;
    const room = el.getBoundingClientRect().width - [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth].reduce((sum, v) => sum + parseFloat(v), 0);
    return context.measureText(el.placeholder).width - room;
  });
  expect(cut).toBeLessThanOrEqual(0);
});

test("390px: \"Lưu bộ lọc\" không đứng riêng một hàng", async ({ page, harness }) => {
  await page.setViewportSize(PHONE);
  await seedTranslated(harness, manyIssues(3).map((i) => ({ ...i, labels: ["backend"] })));
  await page.goto("/backlog?assignee=none&label=%5B%22backend%22%5D");
  const save = page.getByTestId("backlog-save-filter");
  await expect(save).toBeVisible(T10);
  const [a, b] = [await boxOf(save), await boxOf(page.getByTestId("backlog-more"))];
  expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThanOrEqual(2);
});

test("390px: viền focus của dòng vừa đọc bao cả dòng", async ({ page, harness }) => {
  await page.setViewportSize(PHONE);
  await seedTranslated(harness, manyIssues(3));
  await page.goto("/");
  await inboxRow(page, "I_2").getByRole("link").click();
  await expect(panel(page)).toBeVisible(T10);
  await page.keyboard.press("Escape");
  await expect(inboxRow(page, "I_2").getByRole("link")).toBeFocused(T10);
  const ring = await inboxRow(page, "I_2").evaluate((row) => {
    const style = getComputedStyle(row);
    return { style: style.outlineStyle, offset: parseFloat(style.outlineOffset) };
  });
  expect(ring.style).toBe("solid");
  expect(ring.offset).toBeLessThanOrEqual(0);
});

test("Ghim bằng nút trong panel: danh sách và j/k giữ chỗ, đóng panel mới lên \"Đã ghim\"", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(30));
  await page.goto("/");
  const row = inboxRow(page, "I_20");
  const top = await openDeepRow(page, row);
  const order = () => page.getByTestId("issue-row").evaluateAll((els) => els.map((el) => el.getAttribute("data-issue-id")));
  const before = await order();
  expect(before).toContain("I_20");

  const pinned = page.waitForResponse((r) => r.url().includes("/inbox-pin") && r.request().method() === "PUT");
  await page.getByTestId("issue-pin").click();
  await pinned;
  await expect(page.getByTestId("issue-pin")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(row.getByRole("button", { name: "Ghim", exact: true })).toHaveAttribute("aria-pressed", "true", T10);
  await settle(page);
  expect(await order()).toEqual(before);
  await near(() => topOf(row), top);

  const next = before[before.indexOf("I_20") + 1]!;
  await page.keyboard.press("j");
  await expect(inboxRow(page, next)).toHaveAttribute("data-panel-current", "true", T10);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0, T10);
  await expect.poll(async () => (await order())[0], T10).toBe("I_20");
  await expect(inboxRow(page, next)).toBeInViewport();
});

test("\"Đánh dấu chưa đọc\" rồi j: issue kế vẫn tự đánh dấu đã đọc, issue trước vẫn chưa đọc", async ({ page, harness }) => {
  await seedTranslated(harness, manyIssues(3));
  await page.goto("/");
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  const ids = await page.getByTestId("issue-row").evaluateAll((els) => els.map((el) => el.getAttribute("data-issue-id")!));
  const unread = (id: string) => inboxRow(page, id).getByTestId("issue-row-unread");
  await expect(unread(ids[1]!)).toHaveCount(1);
  await inboxRow(page, ids[0]!).getByRole("link").click();
  await panel(page).getByTestId("issue-mark-unread").click();
  await expect(unread(ids[0]!)).toHaveCount(1, T10);

  await page.keyboard.press("j");
  await expect(inboxRow(page, ids[1]!)).toHaveAttribute("data-panel-current", "true", T10);
  await expect(unread(ids[1]!)).toHaveCount(0, T10);

  await page.keyboard.press("k");
  await expect(inboxRow(page, ids[0]!)).toHaveAttribute("data-panel-current", "true", T10);
  await expect(panel(page).getByTestId("issue-mark-read")).toBeVisible(T10);
  await page.waitForTimeout(500);
  await expect(unread(ids[0]!)).toHaveCount(1);
});

// ---- Số issue đứng đầu dòng ----

test("AC-24 Số issue đứng đầu dòng, thẳng cột ở Inbox và Backlog", async ({ page, harness }) => {
  await seedTranslated(harness, [issue("I_A", 7, "課題A", { status: "Todo" }), issue("I_B", 1234, "課題B", { status: "Todo" })]);
  for (const [path, testId] of [["/", "issue-row"], ["/backlog", "backlog-row"]] as const) {
    await page.goto(path);
    const row = page.getByTestId(testId);
    await expect(row, path).toHaveCount(2, T10);
    const numbers = row.getByTestId(`${testId}-number`);
    expect((await numbers.allTextContents()).sort(), path).toEqual(["#1234", "#7"]);
    const lefts = await numbers.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    expect(lefts[0], `${path}: các số thẳng một cột`).toBe(lefts[1]);
    const title = await row.first().getByText(/課題/).first().evaluate((e) => e.getBoundingClientRect().left);
    expect(lefts[0], `${path}: số đứng trước tiêu đề`).toBeLessThan(title);
  }
});

// ---- Log nháp ngay ở trang ngày ----

const dayUrl = (date: string) => `/worklog-assistant/day?date=${date}`;
const logDraft = (page: Page) => page.getByTestId("worklog-day-drafts-log");

test("AC-25 Có nháp thì log ngay ở trang ngày, vẫn qua bước xác nhận", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, TODAY, [{ logTicket: "SM-2", durationMinutes: 30, description: "朝会 sao-mai/web#2" }]);
  const writes: string[] = [];
  page.on("request", (r) => r.method() === "POST" && new URL(r.url()).pathname === `${API}/log-batch` && writes.push(r.url()));
  await page.goto(dayUrl(TODAY));
  await logDraft(page).click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logLines(page)).toHaveCount(1);
  await expect(page).toHaveURL(new RegExp("/worklog-assistant/day"));
  expect(writes, "mở hộp chưa ghi gì lên Jira").toEqual([]);

  await page.getByTestId("worklog-log-cancel").click();
  await expect(logDialog(page)).toHaveCount(0);
  await expect(logDraft(page)).toBeFocused();

  await logDraft(page).click();
  await page.getByTestId("worklog-log-confirm").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "done", T10);
  expect(writes).toHaveLength(1);
  await expect(page.getByTestId("worklog-day-drafts"), "nháp đã log rời khối nháp, hộp kết quả vẫn còn").toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-day-total")).toHaveText("30m đã log", T10);
  await page.getByTestId("worklog-log-close").click();
  await expect(page.getByTestId("worklog-day-chat-link")).toBeFocused();
});

test("AC-25 Không có nháp, hoặc chưa kết nối Jira thì không có nút log", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await page.goto(dayUrl(TODAY));
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", /ready|empty/, T10);
  await expect(logDraft(page)).toHaveCount(0);

  await seedDraft(page.request, TODAY, [{ logTicket: "SM-2", durationMinutes: 30, description: "朝会" }]);
  await ok(page.request, "DELETE", `${API}/connection`, {});
  await page.goto(dayUrl(TODAY));
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "not_connected", T10);
  await expect(page.getByTestId("worklog-day-drafts-link")).toBeVisible();
  await expect(logDraft(page)).toHaveCount(0);
});

test("AC-25 \"Sửa dòng này\" ở trang ngày sang trang soạn đúng ô, còn lý do bị chặn", async ({ page, context, baseURL, harness }) => {
  await asMai(harness, page, context, baseURL!);
  await seedDraft(page.request, YESTERDAY, [{ logTicket: "SM-1", durationMinutes: 60, description: "" }]);
  await page.goto(dayUrl(YESTERDAY));
  await logDraft(page).click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);

  await logDialog(page).getByRole("button", { name: "Sửa dòng này" }).click();
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(entries(page).first().locator(":focus")).toHaveCount(1, T10);
  await expect(checkNote(entries(page).first())).toContainText("Lần kiểm vừa rồi bị chặn:");
  await page.reload();
  await expect(entries(page).first()).toBeVisible(T10);
  await expect(checkNote(entries(page).first()), "tải lại trang thì không nhảy lại").toHaveCount(0);
});
