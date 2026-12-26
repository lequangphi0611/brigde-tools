// @story: 006b
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const TITLE = "ログイン画面が崩れる";
const BODY = "ログイン後に画面が白くなります。";
const C1_BODY = "再現しました。";

function comment(nodeId: string, body: string, createdAt: string, author: string | null = "tanaka"): SeedComment {
  return { nodeId, author, body, createdAt, updatedAt: createdAt };
}

function issueA(over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId: "I_A",
    repo: "acme/web",
    number: 12,
    url: "https://ghes.example/acme/web/issues/12",
    title: TITLE,
    body: BODY,
    assignees: [],
    updatedAt: NOW,
    comments: [comment("C_1", C1_BODY, NOW)],
    ...over,
  };
}
function issueD(over: Partial<SeedIssue> = {}): SeedIssue {
  return issueA({
    nodeId: "I_D",
    number: 13,
    url: "https://ghes.example/acme/web/issues/13",
    title: "別の課題D",
    updatedAt: "2026-12-01T02:00:00Z",
    comments: [],
    ...over,
  });
}
/** Issue cũ B: title/body/C0 lưu im lặng ("Chưa dịch"), C2 mới được dịch (như 011). */
function issueB(over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    ...issueA({ nodeId: "I_B", number: 20, url: "https://ghes.example/acme/web/issues/20", title: "古い課題", body: "古い説明", updatedAt: "2026-12-01T01:00:00Z" }),
    comments: [comment("C_0", "古いコメント", "2026-12-01T00:30:00Z")],
    ...over,
  };
}
const C2 = () => comment("C_2", "新しいコメント", "2026-12-01T02:00:00Z");
const issueBWithC2 = () => issueB({ updatedAt: "2026-12-01T02:00:00Z", comments: [...(issueB().comments ?? []), C2()] });

/** "issue mới": BASELINE rỗng rồi phát hiện các issue đã cho. */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}
async function seedOldB(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([issueB()]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([issueBWithC2()]);
  await harness.runPoll();
  await harness.runTranslation();
}

async function gotoPath(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}
const openHome = (page: Page) => gotoPath(page, "/");
const openIssue = (page: Page, id: string) => gotoPath(page, `/issues/${encodeURIComponent(id)}`);

const bell = (page: Page) => page.getByTestId("bell");
const bellCount = (page: Page) => page.getByTestId("bell-count");
const bellPanel = (page: Page) => page.getByTestId("bell-panel");
const rowOf = (page: Page, id: string) => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const unreadMark = (page: Page, id: string) => rowOf(page, id).getByTestId("issue-row-unread");
const isUnreadRequest = (r: { url(): string }) => /\/api\/unread(\?.*)?$/.test(r.url());

/** Kích hai lần tải lại chuông (052: tín hiệu đẩy `translator.unread`) để chứng minh một trạng thái bền, không chờ theo thời gian cố định. */
async function waitTwoBellRefreshes(page: Page, harness: Harness) {
  for (let i = 0; i < 2; i++) {
    const response = page.waitForResponse(isUnreadRequest);
    await harness.signalChange(["translator.unread"]);
    await response;
  }
}

/** Mở chuông và chờ tới khi dữ liệu đã tải xong mà issue `id` không còn trong danh sách chưa đọc. */
async function expectNotInBell(page: Page, id: string) {
  if ((await bellPanel(page).isHidden())) await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  await expect(page.getByTestId("bell-loading")).toHaveCount(0, T10);
  await expect(page.locator(`[data-testid="bell-item"][data-issue-id="${id}"]`)).toHaveCount(0, T10);
}

/** Đánh dấu đã đọc như người dùng: thấy chưa đọc ở "/", mở trang issue rồi chờ chuông bỏ issue đó. */
async function readByOpening(page: Page, id: string) {
  await openHome(page);
  await expect(unreadMark(page, id)).toBeVisible(T10);
  await openIssue(page, id);
  await expect(page.getByTestId("issue-title-vi").or(page.locator("h1[data-testid='issue-title-ja']"))).toBeVisible();
  await expectNotInBell(page, id);
}

test("AC-A1 Issue mới đã dịch thì chưa đọc, hiện trên chuông", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await openHome(page);
  await expect(bellCount(page)).toHaveText("1", T10);
  await expect(bell(page)).toHaveAccessibleDescription("1 issue chưa đọc");
  await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  const items = page.getByTestId("bell-item");
  await expect(items).toHaveCount(1);
  await expect(items.first()).toHaveAttribute("data-issue-id", "I_A");
  await expect(items.first()).toContainText(`[vi] ${TITLE}`);
  await expect(items.first()).toContainText("Fake Project");
  await expect(items.first()).toContainText("10:00");
  await expect(unreadMark(page, "I_A")).toHaveCount(1);
  await expect(rowOf(page, "I_A").getByRole("button", { name: "Đánh dấu đã đọc" })).toBeVisible();
});

test("AC-A2 Comment mới được dịch làm issue đã đọc thành chưa đọc lại", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await readByOpening(page, "I_A");
  await page.goto("about:blank"); // rời trang issue: bản dịch mới tới lúc đang xem thì app tính là đã đọc, đúng luật

  await harness.setClock("2026-12-01T03:10:00Z");
  await harness.seedIssues([
    issueA({ updatedAt: "2026-12-01T03:10:00Z", comments: [comment("C_1", C1_BODY, NOW), comment("C_3", "追加コメント", "2026-12-01T03:10:00Z")] }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();
  await openHome(page);
  await expect(bellCount(page)).toHaveText("1", T10);
  await expect(unreadMark(page, "I_A")).toBeVisible(T10);
});

test("AC-A3 Nội dung sửa được dịch lại thì chưa đọc (không có toast)", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  const toastsBefore = await harness.toasts();
  expect(toastsBefore).toHaveLength(1);
  await readByOpening(page, "I_A");
  await page.goto("about:blank"); // rời trang issue: bản dịch mới tới lúc đang xem thì app tính là đã đọc, đúng luật

  await harness.setClock("2026-12-01T03:05:00Z");
  await harness.seedIssues([issueA({ body: "修正後の本文", updatedAt: "2026-12-01T03:05:00Z" })]);
  await harness.runPoll();
  await harness.runTranslation();
  await openHome(page);
  await expect(bellCount(page)).toHaveText("1", T10);
  expect(await harness.toasts()).toEqual(toastsBefore);
});

test("AC-A4 Những thứ không làm chưa đọc", async ({ page, harness }) => {
  const E = issueB({ nodeId: "I_E", number: 21, url: "https://ghes.example/acme/web/issues/21", title: "古い課題E" });
  const B = issueB();
  await harness.setClock(NOW);
  await harness.seedIssues([E, B]);
  await harness.runPoll(); // BASELINE: E, B chỉ có mốc
  await harness.seedIssues([E, issueBWithC2()]);
  await harness.runPoll(); // B có comment mới, nội dung cũ lưu im lặng
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation(); // job của B lỗi hẳn
  const C = issueA({ nodeId: "I_C", number: 30, url: "https://ghes.example/acme/web/issues/30", title: "新しい課題C" });
  await harness.seedIssues([E, issueBWithC2(), C]);
  await harness.runPoll(); // C mới đang chờ dịch (không runTranslation)

  await openHome(page);
  await expect(rowOf(page, "I_B")).toBeVisible();
  await expect(rowOf(page, "I_C")).toBeVisible();
  await expect(page.getByTestId("issue-row-unread")).toHaveCount(0);
  await expect(bellCount(page)).toHaveCount(0);
  await bell(page).click();
  await expect(page.getByTestId("bell-empty")).toContainText("Không có issue chưa đọc.");
  await expect(page.getByTestId("bell-mark-all-read")).toHaveCount(0);
});

test("AC-A5 Dịch ngay xong thì chưa đọc", async ({ page, harness }) => {
  await seedOldB(harness);
  await readByOpening(page, "I_B");
  await expect(page.getByTestId("translate-now")).toBeVisible();
  await page.getByTestId("translate-now").click();
  await expect(page.getByTestId("translate-now-done")).toBeVisible(T10);
  await openHome(page);
  await harness.runTranslation();
  await expect(bellCount(page)).toHaveText("1", T10);
  await bell(page).click();
  const item = page.locator('[data-testid="bell-item"][data-issue-id="I_B"]');
  await expect(item).toContainText("[vi] 古い課題", T10);
});

test("AC-A7 Mở trang issue là đã đọc (kể cả từ URL của toast)", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await openHome(page);
  await expect(bellCount(page)).toHaveText("1", T10);

  await openIssue(page, "I_A");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expectNotInBell(page, "I_A");
  await expect(page.getByTestId("bell-empty")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveCount(0);

  await openHome(page);
  await expect(rowOf(page, "I_A")).toBeVisible();
  await expect(unreadMark(page, "I_A")).toHaveCount(0);
  await expect(rowOf(page, "I_A").getByRole("button", { name: "Đánh dấu đã đọc" })).toHaveCount(0);
});

test("AC-A8 Bản dịch mới tới khi đang xem trang thì tự đã đọc", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await readByOpening(page, "I_A");

  await harness.setClock("2026-12-01T03:10:00Z");
  await harness.seedIssues([
    issueA({ updatedAt: "2026-12-01T03:10:00Z", comments: [comment("C_1", C1_BODY, NOW), comment("C_3", "追加コメント", "2026-12-01T03:10:00Z")] }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();
  await expect(page.locator('[data-testid="content"][data-kind="comment"]').nth(1).getByTestId("content-vi")).toContainText("[vi] 追加コメント", T10);
  await expect(page.getByTestId("bell-empty")).toBeVisible(T10);
  await waitTwoBellRefreshes(page, harness);
  await expect(bellCount(page)).toHaveCount(0);
  await expect(page.getByTestId("bell-empty")).toBeVisible();
});

test("AC-A9 Đánh dấu chưa đọc trên trang issue", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await readByOpening(page, "I_A");
  await page.getByTestId("bell").press("Escape");

  await expect(page.getByTestId("issue-mark-unread")).toHaveAccessibleName("Đánh dấu chưa đọc");
  await page.getByTestId("issue-mark-unread").click();
  await expect(bellCount(page)).toHaveText("1", T10);
  await waitTwoBellRefreshes(page, harness);
  await expect(bellCount(page)).toHaveText("1");
  await expect(page.getByTestId("issue-mark-unread")).toHaveCount(0);
  await expect(page.getByTestId("issue-mark-read")).toHaveAccessibleName("Đánh dấu đã đọc");

  await page.getByTestId("issue-mark-read").click();
  await expect(bellCount(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("issue-mark-unread")).toBeVisible();

  await page.getByTestId("issue-mark-unread").click();
  await expect(bellCount(page)).toHaveText("1", T10);
  await page.reload();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expectNotInBell(page, "I_A");
});

test("AC-A10 Đánh dấu đã đọc từ dòng Inbox", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueD()]);
  await harness.runTranslation();
  await openHome(page);
  await expect(unreadMark(page, "I_A")).toBeVisible(T10);
  await expect(unreadMark(page, "I_D")).toBeVisible();
  await expect(bellCount(page)).toHaveText("2", T10);

  await expect(rowOf(page, "I_A").getByRole("button", { name: "Đánh dấu đã đọc" })).toBeVisible();
  await rowOf(page, "I_A").getByTestId("issue-row-mark-read").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(unreadMark(page, "I_A")).toHaveCount(0, T10);
  await expect(unreadMark(page, "I_D")).toBeVisible();
  await expect(bellCount(page)).toHaveText("1", T10);

  await rowOf(page, "I_A").getByText(`[vi] ${TITLE}`).click();
  await expect(page).toHaveURL(/\/issues\/I_A$/);
});

test("AC-A11 Đánh dấu tất cả đã đọc từ chuông", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueD()]);
  await harness.runTranslation();
  await openHome(page);
  await expect(bellCount(page)).toHaveText("2", T10);
  await bell(page).click();
  await expect(page.getByTestId("bell-item")).toHaveCount(2);
  await page.getByTestId("bell-mark-all-read").click();
  await expect(bellCount(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("bell-empty")).toBeVisible();
  await expect(page.getByTestId("bell-mark-all-read")).toHaveCount(0);
  await expect(rowOf(page, "I_A")).toBeVisible();
  await expect(rowOf(page, "I_D")).toBeVisible();
  await expect(page.getByTestId("issue-row-unread")).toHaveCount(0);
});

test("AC-A13 Chuông có nhiều mục", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  const all: SeedIssue[] = [];
  for (let j = 1; j <= 22; j++) {
    const at = new Date(Date.parse(NOW) + j * 60_000).toISOString();
    await harness.setClock(at);
    all.push(
      issueA({ nodeId: `I_N${j}`, number: 100 + j, url: `https://ghes.example/acme/web/issues/${100 + j}`, title: `課題${j}`, updatedAt: at, comments: [] }),
    );
    await harness.seedIssues([...all]);
    await harness.runPoll();
    await harness.runTranslation();
  }
  await openHome(page);
  await expect(bellCount(page)).toHaveText("22", T10);
  await bell(page).click();
  const items = page.getByTestId("bell-item");
  await expect(items).toHaveCount(20);
  await expect(items.first()).toHaveAttribute("data-issue-id", "I_N22");
  await expect(items.last()).toHaveAttribute("data-issue-id", "I_N3");
  await expect(page.getByTestId("bell-more")).toHaveText("Còn 2 issue chưa đọc khác.");
});

test("AC-A14 Chuông ở mọi trang, đóng mở bằng bàn phím", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  for (const path of ["/", "/issues/I_D", "/status", "/khong-co/trang-nay"]) {
    await gotoPath(page, path);
    await expect(bell(page)).toBeVisible();
  }
  await page.setViewportSize({ width: 720, height: 900 });
  await openHome(page);
  await expect(bell(page)).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });

  await openHome(page);
  await expect(bellCount(page)).toHaveText("1", T10);
  await bell(page).focus();
  await page.keyboard.press("Enter");
  await expect(bell(page)).toHaveAttribute("aria-expanded", "true");
  await expect(bellPanel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bellPanel(page)).toBeHidden();
  await expect(bell(page)).toBeFocused();
  await expect(bell(page)).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Enter");
  await expect(bellPanel(page)).toBeVisible();
  await page.locator('[data-testid="bell-item"][data-issue-id="I_A"]').click();
  await expect(page).toHaveURL(/\/issues\/I_A$/);
  await expect(bellPanel(page)).toBeHidden();
});

test("AC-A15 Lỗi tải chuông và lỗi đánh dấu không làm hỏng trang", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await page.route(/\/api\/unread(\?.*)?$/, (r) => r.abort());
  await openHome(page);
  await expect(rowOf(page, "I_A")).toBeVisible();
  await expect(bellCount(page)).toHaveCount(0);
  await bell(page).click();
  await expect(page.getByTestId("bell-error")).toContainText("Không tải được danh sách chưa đọc.", T10);

  await page.unroute(/\/api\/unread(\?.*)?$/);
  await page.route("**/api/issues/*/read", (r) => r.abort());
  await openIssue(page, "I_A");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expect(bellCount(page)).toHaveText("1", T10);
  await waitTwoBellRefreshes(page, harness);
  await expect(bellCount(page)).toHaveText("1");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
