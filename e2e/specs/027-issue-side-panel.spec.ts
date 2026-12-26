// @story: 027
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const TITLE = "ログイン画面が崩れる";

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

const issueA = (over: Partial<SeedIssue> = {}) =>
  issue("I_A", 12, TITLE, { body: "ログイン後に画面が白くなります。", comments: [comment("C_1", "再現しました。", NOW)], ...over });
const issueD = (over: Partial<SeedIssue> = {}) => issue("I_D", 13, "別の課題D", { updatedAt: "2026-12-01T02:00:00Z", ...over });
const issueF = (over: Partial<SeedIssue> = {}) => issue("I_F", 15, "課題F", { updatedAt: "2026-12-01T01:00:00Z", ...over });
const issueG = (over: Partial<SeedIssue> = {}) => issue("I_G", 16, "課題G", { updatedAt: "2026-12-01T00:30:00Z", ...over });
/** Issue chỉ có mốc (BASELINE), số và title như 023. */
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

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

const panel = (page: Page): Locator => page.getByTestId("issue-panel");
const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const inboxLink = (page: Page, id: string): Locator => inboxRow(page, id).locator("a").first();
const backlogRow = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const backlogTitle = (page: Page, id: string): Locator => backlogRow(page, id).getByTestId("backlog-row-title");
const queueRow = (page: Page, id: string): Locator => page.locator(`[data-testid="queue-row"][data-issue-id="${id}"]`);
const queueLink = (page: Page, id: string): Locator => queueRow(page, id).locator("a").first();
const bellCount = (page: Page) => page.getByTestId("bell-count");
const unreadMark = (page: Page, id: string) => inboxRow(page, id).getByTestId("issue-row-unread");

/** Mở panel bằng cách bấm dòng Inbox rồi chờ panel hiện. */
async function openPanelFromInbox(page: Page, id: string) {
  await inboxLink(page, id).click();
  await expect(panel(page)).toBeVisible(T10);
}
const urlIs = (page: Page, id: string) => expect(page).toHaveURL(new RegExp(`/issues/${id}$`));
/** Path + search đã giải mã (so sánh bất kể mã hoá phần trăm). */
const pathAndSearch = (page: Page) => {
  const u = new URL(page.url());
  return decodeURIComponent(u.pathname + u.search);
};
const focusInPanel = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest('[data-testid="issue-panel"]') != null);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

async function startRunningA(harness: Harness) {
  await seedNew(harness, [issueA()]);
  await harness.holdTranslations();
  await harness.startTranslation();
}

test("AC-1 Bấm dòng Inbox mở panel, danh sách vẫn ở sau", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");

  await urlIs(page, "I_A");
  await expect(panel(page)).toHaveAttribute("role", "dialog");
  await expect(panel(page)).not.toHaveAttribute("aria-modal", "true");
  await expect(panel(page)).toHaveAccessibleName(`[vi] ${TITLE}`);
  await expect(panel(page).getByTestId("issue-page")).toBeVisible();
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expect(page.getByTestId("issue-row")).toHaveCount(2);
  await expect(page.getByTestId("nav-inbox")).toHaveAttribute("aria-current", "page");
});

test("AC-2 Bấm title dòng Backlog mở panel", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await open(page, "/backlog?state=all");
  await expect(backlogRow(page, "I_A")).toBeVisible(T10);
  await backlogTitle(page, "I_A").click();

  await urlIs(page, "I_A");
  await expect(panel(page)).toBeVisible(T10);
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText(TITLE);
  await expect(page.getByTestId("backlog-row")).toHaveCount(1);
  await expect(page.getByTestId("nav-backlog")).toHaveAttribute("aria-current", "page");
});

test("AC-3 Bấm link title dòng Hàng đợi mở panel", async ({ page, harness }) => {
  await startRunningA(harness);
  await open(page, "/queue");
  await expect(queueRow(page, "I_A")).toBeVisible(T10);
  await queueLink(page, "I_A").click();

  await urlIs(page, "I_A");
  await expect(panel(page)).toBeVisible(T10);
  await expect(page.getByTestId("queue-page")).toBeAttached();
  await page.getByTestId("nav-group-admin").click();
  await expect(page.getByTestId("nav-queue")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeVisible();
});

test("AC-4 Link dòng vẫn trỏ tới trang issue (mở tab mới)", async ({ page, harness }) => {
  await startRunningA(harness);
  // Hàng đợi trước: job đang dịch không tồn tại lâu nếu đứng chờ ở trang khác.
  await open(page, "/queue");
  await expect(queueLink(page, "I_A")).toHaveAttribute("href", "/issues/I_A", T10);
  await open(page);
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);
  await expect(inboxLink(page, "I_A")).toHaveAttribute("href", "/issues/I_A");
  await open(page, "/backlog?state=all");
  await expect(backlogTitle(page, "I_A")).toHaveAttribute("href", "/issues/I_A", T10);

  const tab = await page.context().newPage();
  await tab.clock.setFixedTime(NOW);
  await tab.goto("/issues/I_A");
  await expect(tab.getByTestId("issue-page")).toBeVisible(T10);
  await expect(tab.getByTestId("issue-panel")).toHaveCount(0);
  await expect(tab.getByTestId("issue-row")).toHaveCount(0);
  await expect(tab.getByTestId("queue-row")).toHaveCount(0);
});

test("AC-5 Esc đóng panel, giữ nguyên bộ lọc, ô tìm và focus về dòng", async ({ page, harness }) => {
  // Hai project; A và D cùng nằm trên project 1; title A có "課題" để khớp ô tìm.
  const a = issueA({ title: "ログイン画面の課題" });
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: "Fake Project", issues: [] });
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [] });
  await harness.runPoll();
  await harness.seedBoard({ project: P1, title: "Fake Project", issues: [a, issueD()] });
  await harness.runPoll();
  await harness.runTranslation();

  await open(page, "/?state=all&project=1&q=" + encodeURIComponent("課題"));
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  const before = pathAndSearch(page);
  await openPanelFromInbox(page, "I_A");
  await urlIs(page, "I_A");

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  expect(pathAndSearch(page)).toBe(before);
  expect(before).toContain("q=課題");
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("sidebar-project")).toHaveAttribute("href", "/projects");
  await expect(page.getByTestId("sidebar-project-name")).toContainText("Fake Project");
  await expect(page.getByTestId("inbox-search-input")).toHaveValue("課題");
  await expect(inboxLink(page, "I_A")).toBeFocused();
});

test("AC-6 Nút đóng", async ({ page, harness }) => {
  const y = issue("I_Y", 20, "二枚目の課題Y", { updatedAt: "2026-12-01T02:30:00Z" });
  const p2 = { ...P2, statusField: "Status", closedStatuses: ["Done"] };
  await harness.setClock(NOW);
  await harness.setProjects([P1, p2]);
  await harness.seedBoard({ project: P1, title: "Fake Project", issues: [] });
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [], statusOptions: ["Doing", "Done"] });
  await harness.runPoll();
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [y], statusOptions: ["Doing", "Done"] });
  await harness.runPoll();
  await harness.runTranslation();
  // Đóng Y trên board 2 sau khi đã tải nội dung.
  await harness.seedBoard({
    project: P2,
    title: "Bảng thứ hai",
    issues: [{ ...y, status: "Done", updatedAt: "2026-12-01T02:45:00Z" }],
    statusOptions: ["Doing", "Done"],
  });
  await harness.runPoll();

  await open(page, "/backlog?project=2&state=closed");
  await expect(backlogRow(page, "I_Y")).toHaveAttribute("data-loaded", "true", T10);
  const before = pathAndSearch(page);
  await backlogTitle(page, "I_Y").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_Y");

  const close = panel(page).getByTestId("issue-panel-close");
  await expect(close).toHaveAccessibleName("Đóng");
  await close.click();
  await expect(panel(page)).toHaveCount(0);
  expect(pathAndSearch(page)).toBe(before);
  expect(before).toBe("/backlog?state=closed");
  await expect(backlogTitle(page, "I_Y")).toBeFocused();
});

test("AC-7 Bấm dòng khác khi panel đang mở thì panel đổi sang issue đó", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");

  await inboxLink(page, "I_D").click();

  await urlIs(page, "I_D");
  await expect(panel(page)).toHaveCount(1);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText("[vi] 別の課題D", T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2);
});

test("AC-8 Back đóng panel; đóng panel không thêm lịch sử", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page, "/status");
  await open(page, "/?state=all");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await urlIs(page, "I_A");

  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/\?state=all$/);
  await expect(page.getByTestId("inbox-state-all")).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page).toHaveURL(/\/status$/);

  await open(page, "/status");
  await open(page, "/?state=all");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/status$/);
  await expect(panel(page)).toHaveCount(0);
});

test("AC-9 Giữ vị trí cuộn của danh sách", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  const base = Date.parse("2026-11-20T00:00:00Z");
  const bulk: SeedIssue[] = [];
  for (let n = 1; n <= 40; n++) {
    bulk.push(issue(`I_S${n}`, n, `課題 ${n}`, { updatedAt: new Date(base + (41 - n) * 60_000).toISOString().replace(".000Z", "Z") }));
  }
  await harness.seedIssues(bulk);
  await harness.runPoll();

  await open(page);
  const rows = page.getByTestId("issue-row");
  await expect(rows).toHaveCount(40, T10);
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 1500);
  const target = rows.nth(29);
  await target.scrollIntoViewIfNeeded();
  await expect(target).toBeInViewport();
  const before = await scrollY(page);
  expect(before, "danh sách phải cuộn được để ca này có nghĩa").toBeGreaterThan(0);

  await target.locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(() => scrollY(page).then((y) => Math.abs(y - before))).toBeLessThanOrEqual(1);

  await target.locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(() => scrollY(page).then((y) => Math.abs(y - before))).toBeLessThanOrEqual(1);
});

test("AC-10 F5 khi panel đang mở thì ra trang đầy đủ", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await openPanelFromInbox(page, "I_A");
  await urlIs(page, "I_A");

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await urlIs(page, "I_A");
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);
});

// Chặn hồi quy: trang đầy đủ khi mở thẳng URL và chuông đã đúng trước 027 nên phần này có thể xanh ngay.
test("AC-11 Mở thẳng URL và mục chuông vẫn ra trang đầy đủ; Esc, j, k không làm gì", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page, "/issues/I_A");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);
  for (const key of ["Escape", "j", "k"]) {
    await page.keyboard.press(key);
    await urlIs(page, "I_A");
  }
  await expect(page.getByTestId("issue-page")).toBeVisible();

  // Mở trang đã đọc I_A; đánh dấu chưa đọc để I_A có trong chuông.
  await page.getByTestId("issue-mark-unread").click();
  await page.getByTestId("nav-inbox").click();
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await page.getByTestId("bell").click();
  const item = page.locator('[data-testid="bell-item"][data-issue-id="I_A"]');
  await expect(item).toBeVisible(T10);
  await item.click();
  await urlIs(page, "I_A");
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);
});

test("AC-12 Mở panel là đã đọc; đánh dấu chưa đọc trong panel hiện lại trên dòng", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(bellCount(page)).toHaveText("2", T10);
  await expect(unreadMark(page, "I_A")).toBeVisible();

  await openPanelFromInbox(page, "I_A");
  await expect(bellCount(page)).toHaveText("1", T10);
  await expect(unreadMark(page, "I_A")).toHaveCount(0, T10);

  await panel(page).getByTestId("issue-mark-unread").click();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(unreadMark(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);
});

test("AC-13 Chế độ hiển thị trong panel dùng chung lựa chọn với trang đầy đủ", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await open(page);
  await openPanelFromInbox(page, "I_A");
  await expect(panel(page).getByTestId("issue-page")).toHaveAttribute("data-view-mode", "parallel", T10);

  await panel(page).getByRole("button", { name: "Chỉ tiếng Việt" }).click();
  await expect(panel(page).getByTestId("issue-page")).toHaveAttribute("data-view-mode", "vi");

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await open(page, "/issues/I_A");
  await expect(page.getByTestId("issue-page")).toHaveAttribute("data-view-mode", "vi", T10);
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);
});

test("AC-14 Dịch ngay trong panel, danh sách phía sau tự cập nhật", async ({ page, harness }) => {
  // G là issue cũ: title/body lưu im lặng (chưa dịch), chỉ comment mới được dịch (như 011).
  const g = (over: Partial<SeedIssue> = {}) =>
    issue("I_G", 16, "古い課題G", { body: "古い説明G", updatedAt: "2026-12-01T01:00:00Z", comments: [comment("C_0", "古いコメント", "2026-12-01T00:30:00Z")], ...over });
  await harness.setClock(NOW);
  await harness.seedIssues([g()]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([g({ updatedAt: "2026-12-01T02:00:00Z", comments: [comment("C_0", "古いコメント", "2026-12-01T00:30:00Z"), comment("C_2", "新しいコメント", "2026-12-01T02:00:00Z")] })]);
  await harness.runPoll();
  await harness.runTranslation();
  const toastsBefore = await harness.toasts();

  await open(page);
  await expect(inboxRow(page, "I_G")).toContainText("古い課題G", T10);
  await openPanelFromInbox(page, "I_G");
  await panel(page).getByTestId("translate-now").click();
  await expect(panel(page).getByTestId("translate-now-done")).toBeVisible(T10);

  await harness.runTranslation();
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText("[vi] 古い課題G", T10);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(inboxRow(page, "I_G")).toContainText("[vi] 古い課題G", T10);
  expect(await harness.toasts()).toEqual(toastsBefore);
});

test("AC-15 Trạng thái tải và lỗi nằm trong panel", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await open(page);
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);

  // Treo
  await page.route("**/api/issues/I_A", () => new Promise<void>(() => {}));
  await inboxLink(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await expect(panel(page).getByTestId("issue-loading")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // Lỗi mạng
  await page.route("**/api/issues/I_A", (r) => r.abort());
  await inboxLink(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  const err = panel(page).getByTestId("issue-load-error");
  await expect(err).toBeVisible(T10);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await err.getByRole("button", { name: "Thử lại" }).click();
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
});

test("AC-16 \"Tải nội dung\" trên Backlog mở panel", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([issueE()]);
  await harness.runPoll(); // BASELINE: E chỉ có mốc
  await open(page, "/backlog");
  await expect(backlogRow(page, "I_E")).toHaveAttribute("data-loaded", "false", T10);
  await backlogRow(page, "I_E").getByTestId("backlog-load").click();

  await urlIs(page, "I_E");
  await expect(panel(page)).toBeVisible(T10);
  await expect(panel(page).locator("h1[data-testid='issue-title-ja']")).toHaveText("古い課題E", T10);

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/backlog$/);
  await expect(backlogRow(page, "I_E")).toHaveAttribute("data-loaded", "true", T10);
  await expect(backlogTitle(page, "I_E")).toBeFocused();
});

test("AC-17 \"Mở issue bằng URL\" trên Inbox mở panel", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await open(page);
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);
  await page.getByTestId("inbox-search-input").fill("https://ghes.example/acme/web/issues/12");
  await page.getByTestId("open-issue-url-submit").click();

  await urlIs(page, "I_A");
  await expect(panel(page)).toBeVisible(T10);
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
});

test("AC-18 j/k chuyển issue trên Inbox, dừng ở hai đầu", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD(), issueF()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  await openPanelFromInbox(page, "I_D");
  await urlIs(page, "I_D");

  await page.keyboard.press("j");
  await urlIs(page, "I_F");
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText("[vi] 課題F", T10);
  await page.keyboard.press("j");
  await urlIs(page, "I_F");
  await page.keyboard.press("k");
  await urlIs(page, "I_D");
  await page.keyboard.press("k");
  await urlIs(page, "I_A");
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await page.keyboard.press("k");
  await urlIs(page, "I_A");

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(inboxLink(page, "I_A")).toBeFocused();
});

test("AC-19 j/k không thêm lịch sử và đánh dấu đã đọc từng issue đã xem", async ({ page, harness }) => {
  await seedTranslated(harness, [issueD(), issueF()]);
  await open(page, "/status");
  await page.getByTestId("nav-inbox").click();
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await expect(bellCount(page)).toHaveText("2", T10);
  await openPanelFromInbox(page, "I_D");
  // "Đã xem" = nội dung I_D đã hiện; chờ trước khi nhấn j để không race trên máy chậm (057).
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText("[vi] 別の課題D", T10);

  await page.keyboard.press("j");
  await urlIs(page, "I_F");
  await expect(bellCount(page)).toHaveCount(0, T10);

  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/status$/);
});

test("AC-20a j/k trên Backlog bỏ qua dòng chưa tải nội dung", async ({ page, harness }) => {
  // Thứ tự Backlog: A (mới nhất), E (chỉ có mốc, 02:30), D (đã tải, 01:30).
  const d = () => issueD({ updatedAt: "2026-12-01T01:30:00Z" });
  await harness.setClock(NOW);
  await harness.seedIssues([issueE()]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([issueE(), issueA(), d()]);
  await harness.runPoll();
  await harness.runTranslation();

  await open(page, "/backlog");
  await expect(page.getByTestId("backlog-row")).toHaveCount(3, T10);
  expect(await page.getByTestId("backlog-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")))).toEqual(["I_A", "I_E", "I_D"]);
  await backlogTitle(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");

  await page.keyboard.press("j");
  await urlIs(page, "I_D");
  await expect(panel(page).getByTestId("issue-title-ja")).toHaveText("別の課題D", T10);
});

test("AC-20b j/k trên Hàng đợi theo thứ tự hiển thị", async ({ page, harness }) => {
  // G lỗi hẳn, A đang dịch, D đang chờ → hiển thị: A, D, G.
  await seedNew(harness, [issueG()]);
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();
  await harness.seedIssues([issueG(), issueA()]);
  await harness.runPoll();
  await harness.holdTranslations();
  await harness.startTranslation();
  await harness.seedIssues([issueG(), issueA(), issueD()]);
  await harness.runPoll();

  await open(page, "/queue");
  await expect(queueRow(page, "I_A")).toBeVisible(T10);
  await expect(queueRow(page, "I_D")).toBeVisible(T10);
  await expect(queueRow(page, "I_G")).toBeVisible(T10);
  await queueLink(page, "I_A").click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");

  await page.keyboard.press("j");
  await urlIs(page, "I_D");
  await page.keyboard.press("j");
  await urlIs(page, "I_G");
});

test("AC-21 j/k không làm gì khi issue đang xem không còn trong danh sách hoặc có phím bổ trợ", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");
  await urlIs(page, "I_A");

  await page.keyboard.press("Control+j");
  await urlIs(page, "I_A");
  await expect(panel(page)).toBeVisible();

  await harness.setClock("2026-12-01T03:05:00Z");
  await harness.seedIssues([issueA({ state: "CLOSED", updatedAt: "2026-12-01T03:05:00Z" }), issueD()]);
  await harness.runPoll();
  await expect(inboxRow(page, "I_A")).toHaveCount(0, T10);
  await page.keyboard.press("j");
  await urlIs(page, "I_A");
  await expect(panel(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement !== document.body && document.activeElement !== null)).toBe(true);
});

test("AC-22 Bàn phím và focus: focus vào panel khi mở, không bẫy Tab", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page);
  await openPanelFromInbox(page, "I_A");
  await expect.poll(() => focusInPanel(page)).toBe(true);

  await page.keyboard.press("Shift+Tab");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const a = document.activeElement;
        return a !== null && a !== document.body && a.closest('[data-testid="issue-panel"]') === null && a.closest("main") !== null;
      }),
    )
    .toBe(true);
  await expect(panel(page)).toBeVisible();
});

test("AC-23 Bố cục panel và hai chế độ hiển thị", async ({ page, harness }) => {
  const LONG = "ログイン後に画面が白くなり、再起動しても同じ症状が続きます。".repeat(12);
  const w = issue("I_W", 41, "画面幅テスト", {
    body: LONG,
    comments: [comment("C_W", LONG, NOW)],
  });
  await seedTranslated(harness, [w]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await expect(inboxRow(page, "I_W")).toBeVisible(T10);
  await openPanelFromInbox(page, "I_W");
  const issuePage = panel(page).getByTestId("issue-page");
  await expect(issuePage).toBeVisible(T10);

  const pBox = await panel(page).boundingBox();
  const sBox = await page.getByTestId("app-sidebar").boundingBox();
  expect(pBox && sBox).toBeTruthy();
  expect(pBox?.x ?? 0).toBeGreaterThan((sBox?.x ?? 0) + (sBox?.width ?? 0));
  expect(await panel(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  const body = panel(page).locator('[data-testid="content"][data-kind="body"]');
  await expect(body).toBeVisible();
  const vi = body.getByTestId("content-vi");
  const ja = body.getByTestId("content-ja");
  await expect(issuePage).toHaveAttribute("data-view-mode", "parallel");
  const viBox = await vi.boundingBox();
  const jaBox = await ja.boundingBox();
  expect(viBox && jaBox).toBeTruthy();
  expect(Math.abs((viBox?.y ?? 0) - (jaBox?.y ?? 0))).toBeLessThanOrEqual(2);
  expect(jaBox?.x ?? 0).toBeGreaterThan(viBox?.x ?? 0);

  await panel(page).getByRole("button", { name: "Chỉ tiếng Việt" }).click();
  await expect(issuePage).toHaveAttribute("data-view-mode", "vi");
  await expect(body).toHaveAttribute("data-ja-open", "false");
  const colW = (await vi.boundingBox())?.width ?? 0;
  const blockW = (await body.boundingBox())?.width ?? 0;
  const wide120 = await vi.evaluate((el) => {
    const probe = document.createElement("div");
    probe.style.width = "120ch";
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    el.appendChild(probe);
    const px = probe.getBoundingClientRect().width;
    probe.remove();
    return px;
  });
  expect(colW).toBeLessThanOrEqual(wide120 + 1);
  expect(colW).toBeLessThanOrEqual(blockW + 1);
  if (blockW < wide120) expect(Math.abs(colW - blockW)).toBeLessThanOrEqual(1);

  // Cửa sổ hẹp: panel rộng bằng cửa sổ, Song song xếp một cột.
  await page.setViewportSize({ width: 720, height: 900 });
  await panel(page).getByRole("button", { name: "Song song" }).click();
  await expect(issuePage).toHaveAttribute("data-view-mode", "parallel");
  const narrow = await panel(page).boundingBox();
  expect(Math.abs((narrow?.width ?? 0) - 720)).toBeLessThanOrEqual(1);
  const vi2 = await body.getByTestId("content-vi").boundingBox();
  const ja2 = await body.getByTestId("content-ja").boundingBox();
  expect(ja2?.y ?? 0).toBeGreaterThan((vi2?.y ?? 0) + 1);
});

test("AC-24 Mở trang đầy đủ từ panel", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA(), issueD()]);
  await open(page, "/?state=all");
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await openPanelFromInbox(page, "I_A");

  await panel(page).getByTestId("issue-panel-full-page").click();
  await urlIs(page, "I_A");
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(page.getByTestId("issue-panel")).toHaveCount(0);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);

  // Đổi ở 192: Back về đúng danh sách với panel đang đọc (không đóng panel).
  await page.goBack();
  await urlIs(page, "I_A");
  await expect(panel(page)).toBeVisible(T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
});
