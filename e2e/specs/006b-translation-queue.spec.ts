// @story: 006b
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const LATER = "2026-12-01T03:10:00Z";
const LATER2 = "2026-12-01T03:20:00Z";
const T10 = { timeout: 10_000 };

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
    body: "本文です。",
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
const issueA = (over: Partial<SeedIssue> = {}) => issue("I_A", 12, TITLE, over);
const issueD = (over: Partial<SeedIssue> = {}) => issue("I_D", 13, "別の課題D", over);
const issueE = (over: Partial<SeedIssue> = {}) => issue("I_E", 14, "課題E", over);
const issueF = (over: Partial<SeedIssue> = {}) => issue("I_F", 15, "課題F", over);
const issueG = (over: Partial<SeedIssue> = {}) => issue("I_G", 16, "課題G", over);
const issueH = (over: Partial<SeedIssue> = {}) => issue("I_H", 17, "課題H", over);

/** "issue mới": BASELINE rỗng rồi phát hiện các issue đã cho. */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}

async function gotoPath(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}
const openQueue = (page: Page) => gotoPath(page, "/queue");
const openIssue = (page: Page, id: string) => gotoPath(page, `/issues/${encodeURIComponent(id)}`);

const rowOf = (page: Page, id: string) => page.locator(`[data-testid="queue-row"][data-issue-id="${id}"]`);
const blocks = (page: Page, kind: "title" | "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`);
const vi = (block: Locator) => block.getByTestId("content-vi");
const status = (block: Locator) => block.getByTestId("content-status");

/** Bấm nút icon trên hàng (testid) rồi xác nhận bằng nút "Huỷ dịch"/"Dừng dịch" (testid, tránh trùng tên với nút icon). */
async function confirmAction(page: Page, id: string, button: "queue-cancel" | "queue-stop") {
  await rowOf(page, id).getByTestId(button).click();
  await expect(page.getByTestId("queue-confirm")).toBeVisible();
  await page.getByTestId("queue-confirm-yes").click();
}

/** A đang ở trạng thái đang dịch (running) nhờ hold + startTranslation. */
async function startRunningA(harness: Harness) {
  await seedNew(harness, [issueA()]);
  await harness.holdTranslations();
  await harness.startTranslation();
}

/** D đang chờ dịch rồi bị huỷ qua UI (unlisten). */
async function cancelD(page: Page, harness: Harness) {
  await seedNew(harness, [issueD()]);
  await openQueue(page);
  await expect(rowOf(page, "I_D")).toBeVisible(T10);
  await confirmAction(page, "I_D", "queue-cancel");
  await expect(rowOf(page, "I_D")).toHaveCount(0, T10);
}

test("AC-B1 Trang hàng đợi liệt kê ba nhóm", async ({ page, harness }) => {
  // F: lỗi tạm thời (chờ thử lại); G: lỗi hẳn
  await seedNew(harness, [issueF()]);
  await harness.failTranslations(1, "timeout");
  await harness.runTranslation();
  await harness.seedIssues([issueF(), issueG()]);
  await harness.runPoll();
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();
  // A đang dịch, D đang chờ
  await harness.seedIssues([issueF(), issueG(), issueA()]);
  await harness.runPoll();
  await harness.holdTranslations();
  await harness.startTranslation();
  await harness.seedIssues([issueF(), issueG(), issueA(), issueD()]);
  await harness.runPoll();

  await gotoPath(page, "/");
  await page.getByTestId("nav-queue").click();
  await expect(page).toHaveURL(/\/queue$/);
  await expect(page.getByTestId("nav-queue")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-inbox")).not.toHaveAttribute("aria-current", "page");

  const running = page.getByTestId("queue-running");
  const rowA = running.locator('[data-testid="queue-row"][data-issue-id="I_A"]');
  await expect(rowA).toHaveCount(1, T10);
  await expect(rowA).toContainText(TITLE);
  await expect(rowA).toContainText("acme/web#12");
  await expect(rowA).toContainText("10:00");

  const waiting = page.getByTestId("queue-waiting");
  const rowD = waiting.locator('[data-testid="queue-row"][data-issue-id="I_D"]');
  const rowF = waiting.locator('[data-testid="queue-row"][data-issue-id="I_F"]');
  await expect(rowD).toHaveCount(1);
  await expect(rowF).toHaveCount(1);
  await expect(rowF.getByTestId("queue-row-retry")).toContainText("Thử lại lúc");
  await expect(rowF).toContainText("timeout");
  await expect(rowD.getByTestId("queue-row-retry")).toHaveCount(0);

  const failed = page.getByTestId("queue-failed");
  const rowG = failed.locator('[data-testid="queue-row"][data-issue-id="I_G"]');
  await expect(rowG).toHaveCount(1);
  await expect(rowG).toContainText("nội dung quá dài");

  await rowA.getByRole("link", { name: TITLE }).click();
  await expect(page).toHaveURL(/\/issues\/I_A$/);
});

test("AC-B2 Hàng đợi rỗng", async ({ page, harness: _ }) => {
  await openQueue(page);
  await expect(page.getByTestId("queue-empty")).toContainText("Hàng đợi trống.", T10);
});

test("AC-B3 Huỷ job đang chờ thì issue thôi được theo dõi", async ({ page, harness }) => {
  await cancelD(page, harness);
  expect((await harness.runTranslation()).ok).toBe(0);

  await openIssue(page, "I_D");
  const box = page.getByTestId("issue-unlistened");
  await expect(box).toBeVisible(T10);
  await expect(box).toContainText("Không theo dõi");
  await expect(box.getByTestId("issue-relisten")).toBeVisible();
  await expect(status(blocks(page, "title"))).toHaveText("Chưa dịch");
  await expect(status(blocks(page, "body"))).toHaveText("Chưa dịch");

  await harness.setClock(LATER);
  await harness.seedIssues([issueD({ updatedAt: LATER, comments: [comment("C_1", "新しいコメント", LATER)] })]);
  await harness.runPoll();
  await harness.runTranslation();

  const c = blocks(page, "comment").first();
  await expect(c).toContainText("新しいコメント", T10);
  await expect(status(c)).toHaveText("Chưa dịch");
  expect(await harness.toasts()).toEqual([]);
  await expect(page.getByTestId("bell-count")).toHaveCount(0);
});

test("AC-B4 Dừng job đang dịch", async ({ page, harness }) => {
  await startRunningA(harness);
  await openQueue(page);
  await expect(page.getByTestId("queue-running").locator('[data-testid="queue-row"][data-issue-id="I_A"]')).toBeVisible(T10);
  await confirmAction(page, "I_A", "queue-stop");
  await expect(rowOf(page, "I_A")).toHaveCount(0, T10);

  await harness.releaseTranslations();
  await harness.runTranslation();
  await openIssue(page, "I_A");
  await expect(page.getByTestId("issue-unlistened")).toBeVisible(T10);
  await expect(page.getByTestId("issue-title-vi")).toHaveCount(0);
  expect(await harness.toasts()).toEqual([]);
  await expect(page.getByTestId("bell-count")).toHaveCount(0);
});

test("AC-B5 Huỷ job lỗi và Dịch lại job lỗi", async ({ page, harness }) => {
  await seedNew(harness, [issueG(), issueH()]);
  await harness.failTranslations(2, "input_too_large");
  await harness.runTranslation();

  await openQueue(page);
  const failed = page.getByTestId("queue-failed");
  await expect(failed.locator('[data-testid="queue-row"]')).toHaveCount(2, T10);
  await rowOf(page, "I_G").getByTestId("queue-retry").click();
  await expect(page.getByTestId("queue-waiting").locator('[data-testid="queue-row"][data-issue-id="I_G"]')).toBeVisible(T10);
  await harness.runTranslation();
  await openIssue(page, "I_G");
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 課題G", T10);

  await openQueue(page);
  await expect(rowOf(page, "I_H")).toBeVisible(T10);
  await confirmAction(page, "I_H", "queue-cancel");
  await expect(rowOf(page, "I_H")).toHaveCount(0, T10);
  await openIssue(page, "I_H");
  await expect(page.getByTestId("issue-unlistened")).toBeVisible(T10);
});

test("AC-B6 Huỷ tác động cả issue (job đang dịch + job chờ của cùng issue)", async ({ page, harness }) => {
  await startRunningA(harness);
  await harness.setClock(LATER);
  await harness.seedIssues([issueA({ updatedAt: LATER, comments: [comment("C_1", "追加コメント", LATER)] })]);
  await harness.runPoll();

  await openQueue(page);
  await expect(page.getByTestId("queue-running").locator('[data-testid="queue-row"][data-issue-id="I_A"]')).toBeVisible(T10);
  await expect(page.getByTestId("queue-waiting").locator('[data-testid="queue-row"][data-issue-id="I_A"]')).toBeVisible(T10);
  await confirmAction(page, "I_A", "queue-stop");
  await expect(rowOf(page, "I_A")).toHaveCount(0, T10);

  await harness.releaseTranslations();
  await harness.runTranslation();
  await openIssue(page, "I_A");
  await expect(page.getByTestId("issue-unlistened")).toBeVisible(T10);
  await expect(page.getByTestId("issue-title-vi")).toHaveCount(0);
  await expect(page.getByTestId("content-vi").filter({ hasText: "[vi]" })).toHaveCount(0);
});

test("AC-B7 Theo dõi lại", async ({ page, harness }) => {
  await cancelD(page, harness);
  await harness.setClock(LATER);
  await harness.seedIssues([issueD({ updatedAt: LATER, comments: [comment("C_X", "コメントX", LATER)] })]);
  await harness.runPoll();

  await openIssue(page, "I_D");
  await expect(blocks(page, "comment").first()).toContainText("コメントX", T10);
  await page.getByTestId("issue-relisten").click();
  await expect(page.getByTestId("issue-unlistened")).toHaveCount(0, T10);
  await expect(status(blocks(page, "comment").first())).toHaveText("Chưa dịch");
  await expect(page.getByTestId("translate-now")).toBeVisible();

  await harness.setClock(LATER2);
  await harness.seedIssues([
    issueD({ updatedAt: LATER2, comments: [comment("C_X", "コメントX", LATER), comment("C_Y", "コメントY", LATER2)] }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();
  await expect(vi(blocks(page, "comment").nth(1))).toContainText("[vi] コメントY", T10);
  await expect(status(blocks(page, "comment").first())).toHaveText("Chưa dịch");
});

test("AC-B8 Dịch ngay issue đang unlisten", async ({ page, harness }) => {
  await cancelD(page, harness);
  await openIssue(page, "I_D");
  await expect(page.getByTestId("issue-unlistened")).toBeVisible(T10);
  await expect(page.getByTestId("translate-now")).toBeVisible();
  await page.getByTestId("translate-now").click();
  await expect(page.getByTestId("translate-now-done")).toBeVisible(T10);
  await harness.runTranslation();

  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 別の課題D", T10);
  await expect(vi(blocks(page, "body"))).toContainText("[vi] 本文です。", T10);
  await expect(page.getByTestId("issue-unlistened")).toBeVisible();
  expect(await harness.toasts()).toEqual([]);
});

test("AC-B10 Tạm dừng và bật lại hàng đợi", async ({ page, harness }) => {
  await seedNew(harness, [issueD()]);
  await openQueue(page);
  await expect(rowOf(page, "I_D")).toBeVisible(T10);
  await page.getByTestId("queue-pause").click();
  await expect(page.getByTestId("queue-paused")).toContainText("Hàng đợi dịch đang tạm dừng. Việc dịch đã xếp hàng vẫn được giữ.", T10);

  const report = await harness.runTranslation();
  expect(report.ok).toBe(0);
  expect(report.remaining).toBe(1);
  await harness.seedIssues([issueD(), issueE()]);
  await harness.runPoll();
  await expect(page.getByTestId("queue-waiting").locator('[data-testid="queue-row"][data-issue-id="I_E"]')).toBeVisible(T10);

  await page.getByTestId("queue-resume").click();
  await expect(page.getByTestId("queue-paused")).toHaveCount(0, T10);
  expect((await harness.runTranslation()).ok).toBe(2);
  await expect(page.getByTestId("queue-empty")).toBeVisible(T10);
});

test("AC-B11 Tạm dừng không cắt job đang dịch", async ({ page, harness }) => {
  await startRunningA(harness);
  await harness.seedIssues([issueA(), issueD()]);
  await harness.runPoll();
  await openQueue(page);
  await expect(page.getByTestId("queue-waiting").locator('[data-testid="queue-row"][data-issue-id="I_D"]')).toBeVisible(T10);
  await page.getByTestId("queue-pause").click();
  await expect(page.getByTestId("queue-paused")).toBeVisible(T10);

  await harness.releaseTranslations();
  const report = await harness.runTranslation();
  expect(report.ok).toBe(1);
  expect(report.remaining).toBe(1);
  await openIssue(page, "I_A");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await openQueue(page);
  await expect(page.getByTestId("queue-waiting").locator('[data-testid="queue-row"][data-issue-id="I_D"]')).toBeVisible(T10);
});

test("AC-B12 Trang issue báo khi hàng đợi đang tạm dừng", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await harness.seedIssues([issueA(), issueD()]);
  await harness.runPoll();

  await openQueue(page);
  await page.getByTestId("queue-pause").click();
  await expect(page.getByTestId("queue-paused")).toBeVisible(T10);

  await openIssue(page, "I_D");
  const note = page.getByTestId("issue-queue-paused");
  await expect(note).toBeVisible(T10);
  await expect(note).toContainText("Hàng đợi dịch đang tạm dừng");
  await expect(note.getByRole("link", { name: "Hàng đợi" })).toHaveAttribute("href", "/queue");

  await openIssue(page, "I_A");
  await expect(page.getByTestId("issue-title-vi")).toBeVisible(T10);
  await expect(page.getByTestId("issue-queue-paused")).toHaveCount(0);
});
