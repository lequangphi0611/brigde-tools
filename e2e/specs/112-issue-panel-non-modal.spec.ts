// @story: 112
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
/** Bản dịch "sau mốc" của tài khoản tạo lúc NOW (như 103/106). */
const NOW_1 = "2026-12-01T03:01:00Z";
const T10 = { timeout: 10_000 };

const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Mục UI: ngưỡng B = 1200px; 1280 là cạnh nhau (`side`), dưới 1200 là phủ (`cover`). */
const SIDE = { width: 1280, height: 800 };
const COVER_WIDE = { width: 1024, height: 768 };
const COVER_NARROW = { width: 720, height: 900 };

// AC chung: cửa sổ 1280×800 (chế độ cạnh nhau) trừ khi ghi khác.
test.use({ timezoneId: "Asia/Ho_Chi_Minh", viewport: SIDE });

const TITLE = "ログイン画面が崩れる";
const TITLE_D = "別の課題D";

function comment(nodeId: string, body: string, createdAt: string): SeedComment {
  return { nodeId, author: "tanaka", body, createdAt, updatedAt: createdAt };
}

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

/** Dữ liệu chung như 027: Inbox theo thứ tự I_A, I_D, I_F. */
const issueA = (over: Partial<SeedIssue> = {}) =>
  issue("I_A", 12, TITLE, { body: "ログイン後に画面が白くなります。", comments: [comment("C_1", "再現しました。", NOW)], ...over });
const issueD = (over: Partial<SeedIssue> = {}) => issue("I_D", 13, TITLE_D, { updatedAt: "2026-12-01T02:00:00Z", ...over });
const issueF = (over: Partial<SeedIssue> = {}) => issue("I_F", 15, "課題F", { updatedAt: "2026-12-01T01:00:00Z", ...over });
/** Issue đóng (như 010). */
const issueC = (over: Partial<SeedIssue> = {}) => issue("I_C", 14, "閉じた課題C", { updatedAt: "2026-12-01T01:30:00Z", ...over });
/** Issue chỉ có mốc (BASELINE), như 023/027. */
const issueE = (over: Partial<SeedIssue> = {}) =>
  issue("I_E", 5, "古い課題E", { body: "古い説明E", updatedAt: "2026-12-01T02:30:00Z", ...over });

/** "Issue mới": BASELINE rỗng rồi phát hiện các issue đã cho (đã tải nội dung). */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}
async function seedTranslated(harness: Harness, issues: SeedIssue[]) {
  await seedNew(harness, issues);
  await harness.runTranslation();
}
/** I_A đang dịch (treo), như 027. */
async function startRunningA(harness: Harness) {
  await seedNew(harness, [issueA()]);
  await harness.holdTranslations();
  await harness.startTranslation();
}

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

/** Browser context riêng đã đăng nhập bằng phiên của `username` (như 103/106). */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh", viewport: SIDE });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

const panel = (page: Page): Locator => page.getByTestId("issue-panel");
const panelTitleVi = (page: Page): Locator => panel(page).getByTestId("issue-title-vi");
const panelTitleJa = (page: Page): Locator => panel(page).getByTestId("issue-title-ja");
const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const inboxLink = (page: Page, id: string): Locator => inboxRow(page, id).locator("a").first();
const backlogRow = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const backlogTitle = (page: Page, id: string): Locator => backlogRow(page, id).getByTestId("backlog-row-title");
const queueRow = (page: Page, id: string): Locator => page.locator(`[data-testid="queue-row"][data-issue-id="${id}"]`);
const queueLink = (page: Page, id: string): Locator => queueRow(page, id).locator("a").first();
const bell = (page: Page) => page.getByTestId("bell");
const bellCount = (page: Page) => page.getByTestId("bell-count");
const bellPanel = (page: Page) => page.getByTestId("bell-panel");
const bellItem = (page: Page, id: string): Locator => page.locator(`[data-testid="bell-item"][data-issue-id="${id}"]`);
const unreadMark = (page: Page, id: string) => inboxRow(page, id).getByTestId("issue-row-unread");
/** Link dòng Inbox tìm theo vai trò (tên truy cập chứa title đã dịch). */
const rowLinkByRole = (page: Page, translatedTitle: string): Locator => page.getByRole("link", { name: `[vi] ${translatedTitle}` });

/** Mở panel bằng cách bấm dòng Inbox rồi chờ panel hiện. */
async function openPanelFromInbox(page: Page, id: string) {
  await inboxLink(page, id).click();
  await expect(panel(page)).toBeVisible(T10);
}
const urlIs = (page: Page, id: string) => expect(page).toHaveURL(new RegExp(`/issues/${id}$`));
/** Path + các tham số search đã giải mã (thứ tự tham số không quan trọng). */
function pathAndParams(page: Page): { path: string; params: Record<string, string> } {
  const u = new URL(page.url());
  return { path: u.pathname, params: Object.fromEntries(u.searchParams.entries()) };
}
const focusInPanel = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest('[data-testid="issue-panel"]') != null);
/** Focus nằm trong `main` của danh sách: không trên `body`, không trong panel. */
const focusInListMain = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return a !== null && a !== document.body && a.closest('[data-testid="issue-panel"]') === null && a.closest("main") !== null;
  });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/** Chờ một cửa sổ quan sát trong trang (không dùng waitForTimeout; như 103/106): để một lần đóng panel sai kịp xảy ra. */
async function observe(page: Page, ms = 500) {
  await page.evaluate((n) => new Promise<void>((resolve) => setTimeout(resolve, n)), ms);
}

/**
 * Điểm giữa phần nhìn thấy (cắt theo khung nhìn) của phần tử thuộc về chính nó, không bị panel issue hay lớp nào khác che.
 */
const centerNotCovered = (el: Locator) =>
  el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const left = Math.max(r.left, 0);
    const right = Math.min(r.right, window.innerWidth);
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, window.innerHeight);
    if (right <= left || bottom <= top) return false;
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return hit !== null && node.contains(hit) && hit.closest('[data-testid="issue-panel"]') === null;
  });

/** Phần tử nằm trong cây `inert` (Playwright không tính `inert` khi tìm theo vai trò) và không nhận được focus. */
async function expectOutOfReach(el: Locator) {
  await expect(el).toBeAttached(T10);
  await expect.poll(() => el.evaluate((node) => node.closest("[inert]") !== null), T10).toBe(true);
  expect(
    await el.evaluate((node) => {
      (node as HTMLElement).focus();
      return document.activeElement === node;
    }),
  ).toBe(false);
}
/** Phần tử tìm được theo vai trò, không nằm trong cây `inert` và nhận được focus (không kích hoạt). */
async function expectReachable(el: Locator) {
  await expect(el).toBeVisible(T10);
  await expect.poll(() => el.evaluate((node) => node.closest("[inert]") === null), T10).toBe(true);
  await el.focus();
  await expect(el).toBeFocused();
}

/** Mép phải của `el` ≤ mép trái `issue-panel` + 1px. */
async function expectLeftOfPanel(page: Page, el: Locator, what: string) {
  const p = await panel(page).boundingBox();
  const b = await el.boundingBox();
  expect(p, "issue-panel phải có hộp").toBeTruthy();
  expect(b, `${what} phải có hộp`).toBeTruthy();
  expect((b?.x ?? 0) + (b?.width ?? 0), `${what} nằm trọn bên trái panel`).toBeLessThanOrEqual((p?.x ?? 0) + 1);
}

/** Vùng cuộn của thân panel: phần tử đầu tiên (gốc hoặc con) có `overflow-y` auto/scroll và nội dung dài hơn khung. */
const panelScroller = (page: Page) =>
  panel(page).evaluate((root) => {
    const nodes = [root, ...Array.from(root.querySelectorAll("*"))];
    const s = nodes.find((n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1);
    if (!s) return null;
    const r = s.getBoundingClientRect();
    return { top: s.scrollTop, max: s.scrollHeight - s.clientHeight, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

test("AC-1 Panel mở nhưng phần sau vẫn tương tác được", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");

  await expect(panel(page)).toHaveAttribute("role", "dialog");
  await expect(panel(page)).toHaveAccessibleName(`[vi] ${TITLE}`, T10);
  await expect(panel(page)).not.toHaveAttribute("aria-modal", "true");
  await expect.poll(() => focusInPanel(page)).toBe(true);
  await expect(page.locator("#root")).not.toHaveAttribute("inert");
  await expect(page.getByTestId("issue-panel-backdrop")).toHaveCount(0);

  const linkD = rowLinkByRole(page, TITLE_D);
  await expect(linkD).toBeVisible();
  await expect.poll(() => centerNotCovered(linkD)).toBe(true);

  const p = await panel(page).boundingBox();
  expect(p).toBeTruthy();
  for (const row of await page.getByTestId("issue-row").all()) {
    const b = await row.boundingBox();
    expect(b).toBeTruthy();
    expect((b?.x ?? 0) + (b?.width ?? 0)).toBeLessThanOrEqual((p?.x ?? 0) + 1);
  }
});

test("AC-2 Bấm dòng khác thì panel đổi sang issue đó, Back vẫn về danh sách", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD(), issueF()]);
  await open(page, "/status");
  await open(page, "/?state=all");
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  await expect(unreadMark(page, "I_D")).toBeVisible(T10);
  await openPanelFromInbox(page, "I_A");
  await urlIs(page, "I_A");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`, T10);
  await expect(bellCount(page)).toHaveText("2", T10);

  await inboxLink(page, "I_D").click();

  await urlIs(page, "I_D");
  await expect(panel(page)).toHaveCount(1);
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE_D}`, T10);
  await expect(inboxRow(page, "I_D")).toHaveAttribute("data-panel-current", "true", T10);
  await expect(inboxLink(page, "I_D")).toHaveAttribute("aria-current", "true");
  await expect(inboxRow(page, "I_A")).not.toHaveAttribute("data-panel-current", "true");
  await expect(unreadMark(page, "I_D")).toHaveCount(0, T10);
  await expect(bellCount(page)).toHaveText("1", T10);
  await expect.poll(() => focusInPanel(page)).toBe(true);

  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/\?state=all$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/status$/);
  await expect(panel(page)).toHaveCount(0);
});

test("AC-3 Đổi issue trên Backlog, Hàng đợi, bằng \"Tải nội dung\" và \"Mở issue bằng URL\" (Backlog)", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([issueE()]);
  await harness.runPoll(); // BASELINE: E chỉ có mốc
  await harness.seedIssues([issueE(), issueA(), issueD()]);
  await harness.runPoll();
  await harness.runTranslation();

  await open(page, "/backlog?state=all");
  await expect(page.getByTestId("backlog-row")).toHaveCount(3, T10);
  await expect(backlogRow(page, "I_E")).toHaveAttribute("data-loaded", "false");
  await backlogTitle(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");

  await backlogTitle(page, "I_D").click();
  await urlIs(page, "I_D");
  await expect(panel(page)).toHaveCount(1);
  await expect(panelTitleJa(page)).toHaveText(TITLE_D, T10);

  await backlogRow(page, "I_E").getByTestId("backlog-load").click();
  await urlIs(page, "I_E");
  await expect(panel(page)).toHaveCount(1);
  await expect(panel(page).locator("h1[data-testid='issue-title-ja']")).toHaveText("古い課題E", T10);

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/backlog\?state=all$/);
  await expect(backlogRow(page, "I_E")).toHaveAttribute("data-loaded", "true", T10);
  await expect(backlogTitle(page, "I_E")).toBeFocused();
});

test("AC-3 Đổi issue trên Backlog, Hàng đợi, bằng \"Tải nội dung\" và \"Mở issue bằng URL\" (Hàng đợi)", async ({ page, harness }) => {
  await startRunningA(harness);
  await harness.seedIssues([issueA(), issueD()]);
  await harness.runPoll(); // I_D đang chờ sau I_A đang dịch

  await open(page, "/queue");
  await expect(queueRow(page, "I_A")).toBeVisible(T10);
  await expect(queueRow(page, "I_D")).toBeVisible(T10);
  await queueLink(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");

  await queueLink(page, "I_D").click();
  await urlIs(page, "I_D");
  await expect(panel(page)).toHaveCount(1);
  await expect(panelTitleJa(page)).toHaveText(TITLE_D, T10);
});

test("AC-3 Đổi issue trên Backlog, Hàng đợi, bằng \"Tải nội dung\" và \"Mở issue bằng URL\" (Mở issue bằng URL)", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await urlIs(page, "I_A");

  await page.getByTestId("open-issue-url-input").fill("https://ghes.example/acme/web/issues/13");
  await page.getByTestId("open-issue-url-submit").click();
  await urlIs(page, "I_D");
  await expect(panel(page)).toHaveCount(1);
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE_D}`, T10);

  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

test("AC-4 Bấm chỗ trống bên ngoài panel không đóng panel", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");

  await page.getByText("Issue đã tải nội dung, mới cập nhật trước.").click();
  await observe(page);
  await expect(panel(page)).toBeVisible();
  await urlIs(page, "I_A");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`, T10);
});

test("AC-5 Lọc và tìm khi panel mở; đóng về danh sách với bộ lọc mới", async ({ page, harness }) => {
  // C mở khi phát hiện rồi đóng ở vòng poll sau (như 010).
  await seedNew(harness, [issueA(), issueD(), issueC({ updatedAt: "2026-12-01T01:00:00Z" })]);
  await harness.seedIssues([issueA(), issueD(), issueC({ state: "CLOSED" })]);
  await harness.runPoll();
  await harness.runTranslation();

  await open(page);
  await expect(page.getByTestId("inbox-state-open")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`, T10);

  await page.getByTestId("inbox-state-all").click();
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  await expect(inboxRow(page, "I_C")).toBeVisible();
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true");
  await urlIs(page, "I_A");
  await expect(panel(page)).toHaveCount(1);
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`);

  const search = page.getByTestId("inbox-search-input");
  await search.fill("閉じた");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(inboxRow(page, "I_C")).toBeVisible();
  await urlIs(page, "I_A");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`);

  // j khi đang gõ trong ô tìm không chuyển issue.
  await page.keyboard.press("j");
  await expect(search).toHaveValue("閉じたj");
  await urlIs(page, "I_A");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`);

  // Xoá "j"; Enter gửi ngay từ khoá (không chờ 300 ms) để bộ lọc chắc chắn là "閉じた" trước khi đóng.
  await page.keyboard.press("Backspace");
  await expect(search).toHaveValue("閉じた");
  await search.press("Enter");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(inboxRow(page, "I_C")).toBeVisible();

  await panel(page).getByTestId("issue-panel-close").click();
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(() => pathAndParams(page)).toEqual({ path: "/", params: { state: "all", q: "閉じた" } });
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true");

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(panel(page)).toHaveCount(0);

  // Backlog: tìm khi panel mở cũng giữ panel.
  await open(page, "/backlog?state=all");
  await expect(backlogRow(page, "I_A")).toBeVisible(T10);
  await backlogTitle(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`, T10);

  await page.getByTestId("backlog-search-input").fill("別の");
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect(backlogRow(page, "I_D")).toBeVisible();
  await urlIs(page, "I_A");
  await expect(panel(page)).toHaveCount(1);
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`);
});

test("AC-6 Esc: đóng khi focus ở panel hoặc danh sách, không đóng khi đang gõ hay khi chuông đang mở", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");

  // Focus lên link dòng I_D (không kích hoạt) rồi Esc.
  await inboxLink(page, "I_D").focus();
  await expect(inboxLink(page, "I_D")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(inboxLink(page, "I_A")).toBeFocused();

  // Mở lại; Esc trong ô tìm không đóng panel.
  await openPanelFromInbox(page, "I_A");
  await page.getByTestId("inbox-search-input").click();
  await expect(page.getByTestId("inbox-search-input")).toBeFocused();
  await page.keyboard.press("Escape");
  await observe(page);
  await expect(panel(page)).toBeVisible();
  await urlIs(page, "I_A");

  // Esc khi chuông đang mở chỉ đóng chuông.
  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible(T10);
  await page.keyboard.press("Escape");
  await expect(bellPanel(page)).toBeHidden();
  await observe(page);
  await expect(panel(page)).toBeVisible();
  await urlIs(page, "I_A");

  // Bấm vào panel rồi Esc thì đóng.
  await panel(page).getByTestId("issue-panel-ref").click();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

test("AC-7 j/k chuyển issue khi focus ở danh sách", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD(), issueF()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  await openPanelFromInbox(page, "I_A");
  // "Đã xem" = nội dung I_A đã hiện; chờ trước khi nhấn j (như 027 AC-19).
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`, T10);

  await inboxLink(page, "I_F").focus();
  await expect(inboxLink(page, "I_F")).toBeFocused();
  await page.keyboard.press("j");

  await urlIs(page, "I_D");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE_D}`, T10);
  await expect(inboxLink(page, "I_F")).toBeFocused();
});

test("AC-8 Chuông dùng được khi panel mở và vẫn mở trang đầy đủ", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD(), issueF()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  await openPanelFromInbox(page, "I_D");
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE_D}`, T10);
  await expect(bellCount(page)).toHaveText("2", T10); // I_A, I_F chưa đọc

  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible(T10);
  const item = bellItem(page, "I_F");
  await expect(item).toBeVisible(T10);
  await expect.poll(() => centerNotCovered(item)).toBe(true);

  await item.click();
  await urlIs(page, "I_F");
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);

  await page.goBack();
  await urlIs(page, "I_D");
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  await expect(panel(page)).toBeVisible(T10);
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE_D}`, T10);
});

test("AC-9 Sidebar dùng được khi panel mở; Back mở lại panel", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await urlIs(page, "I_A");

  await page.getByTestId("nav-backlog").click();
  await expect(page).toHaveURL(/\/backlog$/);
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);

  await page.goBack();
  await urlIs(page, "I_A");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await expect(panel(page)).toBeVisible(T10);
  await expect(panelTitleVi(page)).toHaveText(`[vi] ${TITLE}`, T10);

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(panel(page)).toHaveCount(0);
});

test("AC-10 Không bẫy focus; Tab đi giữa danh sách và panel", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await expect.poll(() => panel(page).evaluate((el) => document.activeElement === el)).toBe(true);

  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => focusInListMain(page)).toBe(true);
  await expect(panel(page)).toBeVisible();

  // Tab tới khi focus rời phần tử focus được cuối của danh sách (tối đa 40 lần).
  let inMain = true;
  for (let i = 0; i < 40 && inMain; i++) {
    await page.keyboard.press("Tab");
    inMain = await focusInListMain(page);
  }
  expect(inMain, "focus phải rời danh sách trong 40 lần Tab").toBe(false);
  expect(await focusInPanel(page)).toBe(true);
  await expect(panel(page)).toBeVisible();
});

test("AC-11 Cuộn danh sách và cuộn panel độc lập", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  const LONG = Array.from({ length: 80 }, (_, i) => `第${i + 1}段落：ログイン後に画面が白くなり、再起動しても同じ症状が続きます。`).join("\n\n");
  const base = Date.parse("2026-11-20T00:00:00Z");
  const bulk: SeedIssue[] = [];
  for (let n = 1; n <= 40; n++) {
    bulk.push(
      issue(`I_S${n}`, n, `課題 ${n}`, {
        updatedAt: new Date(base + (41 - n) * 60_000).toISOString().replace(".000Z", "Z"),
        ...(n === 2 ? { body: LONG } : {}),
      }),
    );
  }
  await harness.seedIssues(bulk);
  await harness.runPoll();

  await open(page);
  const rows = page.getByTestId("issue-row");
  await expect(rows).toHaveCount(40, T10);
  await expect(rows.nth(1)).toHaveAttribute("data-issue-id", "I_S2");
  expect(await scrollY(page)).toBe(0);
  await rows.nth(1).locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await expect(panelTitleJa(page)).toHaveText("課題 2", T10);
  await expect.poll(() => panelScroller(page), T10).not.toBeNull();

  // Lăn chuột trên vùng danh sách: trang cuộn, panel vẫn mở.
  const listRow = await rows.nth(4).boundingBox();
  expect(listRow).toBeTruthy();
  await page.mouse.move((listRow?.x ?? 0) + (listRow?.width ?? 0) / 2, (listRow?.y ?? 0) + (listRow?.height ?? 0) / 2);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => scrollY(page), T10).toBeGreaterThan(0);
  // Chờ cú lăn chạy xong (cuộn mượt): đặt về đầu trang lúc còn đang cuộn thì phần còn lại của cú lăn kéo trang xuống lại.
  await expect.poll(async () => { const y = await scrollY(page); await page.waitForTimeout(150); return (await scrollY(page)) - y; }, T10).toBe(0);
  await expect(panel(page)).toBeVisible();

  // Về đầu trang, lăn trên thân panel tới cuối nội dung rồi lăn thêm: cuộn không lan ra trang.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => scrollY(page)).toBe(0);
  const s = await panelScroller(page);
  expect(s, "thân panel phải dài hơn khung").not.toBeNull();
  await page.mouse.move(s?.x ?? 0, s?.y ?? 0);
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 800);
      const now = await panelScroller(page);
      return now !== null && now.top >= now.max - 1;
    }, T10)
    .toBe(true);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 800);
  await observe(page);

  expect((await panelScroller(page))?.top ?? 0).toBeGreaterThan(0);
  expect(await scrollY(page)).toBe(0);
  await expect(panel(page)).toBeVisible();
});

test("AC-12 Bố cục cạnh nhau ở 1280 giữ đọc được hai cột và dùng được danh sách", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD(), issueF()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  await openPanelFromInbox(page, "I_A");
  await expect(panel(page)).toHaveAttribute("data-layout", "side", T10);
  await expect(page.locator("html")).toHaveAttribute("data-issue-panel", "side");

  const issuePage = panel(page).getByTestId("issue-page");
  await expect(issuePage).toBeVisible(T10);
  await panel(page).getByRole("button", { name: "Song song" }).click();
  await expect(issuePage).toHaveAttribute("data-view-mode", "parallel");
  const body = panel(page).locator('[data-testid="content"][data-kind="body"]');
  await expect(body).toBeVisible(T10);
  const viBox = await body.getByTestId("content-vi").boundingBox();
  const jaBox = await body.getByTestId("content-ja").boundingBox();
  expect(viBox && jaBox).toBeTruthy();
  expect(Math.abs((viBox?.y ?? 0) - (jaBox?.y ?? 0))).toBeLessThanOrEqual(2);
  expect(jaBox?.x ?? 0).toBeGreaterThan(viBox?.x ?? 0);

  await expectLeftOfPanel(page, page.getByTestId("inbox-state-all"), "inbox-state-all");
  await expectLeftOfPanel(page, page.getByTestId("inbox-search-input"), "inbox-search-input");
  for (const id of ["I_A", "I_D", "I_F"]) await expectLeftOfPanel(page, inboxLink(page, id), `link dòng ${id}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("AC-12 Bố cục cạnh nhau ở 1280 giữ đọc được hai cột và dùng được danh sách (Backlog, Hàng đợi)", async ({ page, harness }) => {
  await startRunningA(harness);
  // Hàng đợi trước: job đang dịch không tồn tại lâu nếu đứng chờ ở trang khác (như 027 AC-4).
  await open(page, "/queue");
  await expect(queueRow(page, "I_A")).toBeVisible(T10);
  await queueLink(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");
  await expect(panel(page)).toHaveAttribute("data-layout", "side", T10);
  await expectLeftOfPanel(page, queueLink(page, "I_A"), "link title dòng Hàng đợi I_A");

  await open(page, "/backlog?state=all");
  await expect(backlogRow(page, "I_A")).toBeVisible(T10);
  await backlogTitle(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");
  await expect(panel(page)).toHaveAttribute("data-layout", "side", T10);
  await expectLeftOfPanel(page, backlogTitle(page, "I_A"), "backlog-row-title I_A");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("AC-13 Cửa sổ dưới ngưỡng: panel phủ vùng nội dung, shell vẫn dùng được", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await page.setViewportSize(COVER_WIDE);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await expect(panel(page)).toHaveAttribute("data-layout", "cover", T10);
  await expect(page.locator("html")).toHaveAttribute("data-issue-panel", "cover");

  const p = await panel(page).boundingBox();
  const sidebar = await page.getByTestId("app-sidebar").boundingBox();
  expect(p && sidebar).toBeTruthy();
  expect(Math.abs((p?.x ?? 0) - ((sidebar?.x ?? 0) + (sidebar?.width ?? 0)))).toBeLessThanOrEqual(1);
  // Vùng danh sách bị che thì `inert`: link dòng I_D không vào cây truy cập, không nhận focus.
  await expectOutOfReach(rowLinkByRole(page, TITLE_D));

  // Chuông (shell) vẫn dùng được: mục I_D (chưa đọc) bấm được, không bị panel che.
  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible(T10);
  const item = bellItem(page, "I_D");
  await expect(item).toBeVisible(T10);
  await expect.poll(() => centerNotCovered(item)).toBe(true);
  await item.click({ trial: true });
  await page.keyboard.press("Escape");
  await expect(bellPanel(page)).toBeHidden();
  await expect(panel(page)).toBeVisible();

  // 720×900: panel rộng bằng cửa sổ, nằm dưới thanh trên của shell; chuông bấm được.
  await page.setViewportSize(COVER_NARROW);
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toHaveAttribute("data-layout", "cover", T10);
  await expect.poll(async () => Math.abs(((await panel(page).boundingBox())?.width ?? 0) - 720)).toBeLessThanOrEqual(1);
  const narrow = await panel(page).boundingBox();
  const topBar = await page.getByTestId("app-sidebar").boundingBox();
  expect(narrow && topBar).toBeTruthy();
  expect(narrow?.y ?? 0).toBeGreaterThanOrEqual((topBar?.y ?? 0) + (topBar?.height ?? 0) - 1);
  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible(T10);
  await page.keyboard.press("Escape");
  await expect(bellPanel(page)).toBeHidden();

  // Đổi sang 1280×800: panel vẫn mở, danh sách dùng lại được.
  await page.setViewportSize(SIDE);
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toHaveAttribute("data-layout", "side", T10);
  await urlIs(page, "I_A");
  await expectReachable(rowLinkByRole(page, TITLE_D));
  await expect(panel(page)).toBeVisible();
});

test("AC-14 Member cũng có panel không modal", async ({ page, browser, baseURL, harness }) => {
  // Member tạo lúc NOW; BASELINE rỗng rồi phát hiện + dịch lúc NOW + 1 phút: I_A, I_D chưa đọc với member và fake-user.
  await harness.setClock(NOW);
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, ONLY_P1);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.setClock(NOW_1);
  await harness.seedIssues([issueA(), issueD()]);
  await harness.runPoll();
  await harness.runTranslation();

  await page.goto("/");
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);

  const ctx = await contextAs(harness, browser, baseURL!, MEMBER);
  try {
    const m = await ctx.newPage();
    await m.goto("/");
    await expect(m.getByTestId("issue-row")).toHaveCount(2, T10);
    await expect(unreadMark(m, "I_D")).toBeVisible(T10);

    await openPanelFromInbox(m, "I_A");
    await expect(panelTitleVi(m)).toHaveText(`[vi] ${TITLE}`, T10);
    await inboxLink(m, "I_D").click();

    await urlIs(m, "I_D");
    await expect(panel(m)).toHaveCount(1);
    await expect(panelTitleVi(m)).toHaveText(`[vi] ${TITLE_D}`, T10);
    await expect(unreadMark(m, "I_D")).toHaveCount(0, T10);
  } finally {
    await ctx.close();
  }

  await page.goto("/");
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);
});
