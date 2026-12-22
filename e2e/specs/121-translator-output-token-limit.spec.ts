// @story: 121
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";

const TITLE_A = "ログイン画面が崩れる";
const BODY_A = "ログイン後に画面が白くなります。大きなバッチで翻訳が長くなる場合があります。";
const C1_BODY = "再現しました。";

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
const issueA = () =>
  issue("I_A", 12, TITLE_A, {
    body: BODY_A,
    comments: [{ nodeId: "C_1", author: "tanaka", body: C1_BODY, createdAt: NOW, updatedAt: NOW }],
  });
const issueF = () => issue("I_F", 15, "課題F");
const issueG = () => issue("I_G", 16, "課題G");
const issueH = () => issue("I_H", 17, "課題H");

/** "issue mới": BASELINE rỗng rồi phát hiện các issue đã cho (job queued). */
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
const openIssue = (page: Page, id: string) => gotoPath(page, `/issues/${encodeURIComponent(id)}`);

const blocks = (page: Page, kind: "title" | "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`);
const status = (block: Locator) => block.getByTestId("content-status");
const hint = (page: Page) => page.getByTestId("translation-error-hint");
const rowOf = (page: Page, id: string) => page.locator(`[data-testid="queue-row"][data-issue-id="${id}"]`);
const tid = (page: Page, id: string) => page.getByTestId(id);

/** Mỗi khối (tiêu đề, mô tả, bình luận) hiện đúng mã lỗi `code`. */
async function expectAllBlocksError(page: Page, code: string) {
  for (const kind of ["title", "body", "comment"] as const) {
    await expect(status(blocks(page, kind))).toHaveAttribute("data-error-code", code, T10);
  }
}

async function memberContext(harness: Harness, browser: Browser, baseURL: string): Promise<BrowserContext> {
  const session = await harness.createSession(MEMBER);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

test("AC-10 Trang issue: chạm trần, admin thấy khoá cần tăng", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "output_too_large");
  await harness.runTranslation();
  await openIssue(page, "I_A");

  for (const kind of ["title", "body", "comment"] as const) {
    const s = status(blocks(page, kind));
    await expect(s).toHaveAttribute("data-status", "failed", T10);
    await expect(s).toHaveAttribute("data-error-code", "output_too_large");
    await expect(s).toHaveText("Dịch lỗi (bản dịch vượt giới hạn độ dài)");
    await expect(s).toHaveText(/^Dịch lỗi \(/);
    await expect(s).not.toContainText("thử lại");
  }
  await expect(hint(page)).toHaveCount(1, T10);
  await expect(hint(page)).toHaveAttribute("data-error-code", "output_too_large");
  await expect(hint(page)).toContainText("translator.maxOutputTokens");
  await expect(hint(page)).toContainText("config.json");
});

test("AC-11 Trang issue: hết giờ, admin thấy hai khoá theo cách dịch", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "timeout");
  await harness.runTranslation();
  await openIssue(page, "I_A");

  for (const kind of ["title", "body", "comment"] as const) {
    const s = status(blocks(page, kind));
    await expect(s).toHaveText("Dịch lỗi (quá thời gian), thử lại lúc 10:01", T10);
    await expect(s).toHaveAttribute("data-error-code", "timeout");
  }
  await expect(hint(page)).toHaveCount(1, T10);
  await expect(hint(page)).toHaveAttribute("data-error-code", "timeout");
  await expect(hint(page)).toContainText("translator.timeoutSeconds");
  await expect(hint(page)).toContainText("timeoutSeconds trong file cấu hình Claude CLI");
});

test("AC-12 Member không thấy câu hướng dẫn cấu hình", async ({ browser, baseURL, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "output_too_large");
  await harness.runTranslation();
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, [{ tool: "translator", projects: ["org:fake/1"] }]);

  const ctx = await memberContext(harness, browser, baseURL!);
  try {
    const m = await ctx.newPage();
    await openIssue(m, "I_A");
    await expectAllBlocksError(m, "output_too_large");
    await expect(status(blocks(m, "body"))).toHaveText("Dịch lỗi (bản dịch vượt giới hạn độ dài)");
    await expect(hint(m)).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("AC-13 Lỗi khác không có câu hướng dẫn", async ({ page, harness }) => {
  for (const code of ["input_too_large", "process_failed", "bad_output"]) {
    await harness.reset();
    await seedNew(harness, [issueA()]);
    await harness.failTranslations(1, code);
    await harness.runTranslation();
    await openIssue(page, "I_A");
    await expectAllBlocksError(page, code);
    await expect(hint(page), `không có hint cho ${code}`).toHaveCount(0);
  }

  // Đối chứng: cùng luồng với output_too_large thì hint có, để việc "không có" ở trên không phải do hint không bao giờ hiện.
  await harness.reset();
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "output_too_large");
  await harness.runTranslation();
  await openIssue(page, "I_A");
  await expectAllBlocksError(page, "output_too_large");
  await expect(hint(page)).toHaveCount(1, T10);
});

test("AC-14 Hàng đợi: chạm trần và hết giờ có câu hướng dẫn", async ({ page, harness }) => {
  // F: hết giờ, chờ thử lại. G: chạm trần, lỗi hẳn. H: nội dung quá dài, lỗi hẳn.
  await seedNew(harness, [issueF()]);
  await harness.failTranslations(1, "timeout");
  await harness.runTranslation();
  await harness.seedIssues([issueF(), issueG()]);
  await harness.runPoll();
  await harness.failTranslations(1, "output_too_large");
  await harness.runTranslation();
  await harness.seedIssues([issueF(), issueG(), issueH()]);
  await harness.runPoll();
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();

  await gotoPath(page, "/queue");
  const failed = page.getByTestId("queue-failed");
  const waiting = page.getByTestId("queue-waiting");

  const rowG = failed.locator('[data-testid="queue-row"][data-issue-id="I_G"]');
  await expect(rowG).toHaveCount(1, T10);
  await expect(rowG).toContainText("Dịch lỗi (bản dịch vượt giới hạn độ dài)");
  await expect(rowG).toContainText("output_too_large");
  await expect(rowG.getByTestId("queue-row-hint")).toHaveCount(1);
  await expect(rowG.getByTestId("queue-row-hint")).toHaveAttribute("data-error-code", "output_too_large");
  await expect(rowG.getByTestId("queue-row-hint")).toContainText("translator.maxOutputTokens");

  const rowF = waiting.locator('[data-testid="queue-row"][data-issue-id="I_F"]');
  await expect(rowF).toHaveCount(1);
  await expect(rowF.getByTestId("queue-row-retry")).toContainText("Thử lại lúc");
  await expect(rowF.getByTestId("queue-row-hint")).toHaveCount(1);
  await expect(rowF.getByTestId("queue-row-hint")).toHaveAttribute("data-error-code", "timeout");
  await expect(rowF.getByTestId("queue-row-hint")).toContainText("translator.timeoutSeconds");

  const rowH = failed.locator('[data-testid="queue-row"][data-issue-id="I_H"]');
  await expect(rowH).toHaveCount(1);
  await expect(rowH).toContainText("nội dung quá dài");
  await expect(rowH.getByTestId("queue-row-hint")).toHaveCount(0);
});

test("AC-15 Dịch lại sau khi chạm trần", async ({ page, harness }) => {
  await seedNew(harness, [issueG()]);
  await harness.failTranslations(1, "output_too_large");
  await harness.runTranslation();

  await gotoPath(page, "/queue");
  await expect(rowOf(page, "I_G")).toBeVisible(T10);
  await expect(rowOf(page, "I_G").getByTestId("queue-row-hint")).toBeVisible();
  await rowOf(page, "I_G").getByTestId("queue-retry").click();
  await expect(page.getByTestId("queue-waiting").locator('[data-testid="queue-row"][data-issue-id="I_G"]')).toBeVisible(T10);
  await harness.runTranslation();

  await openIssue(page, "I_G");
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 課題G", T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
  await expect(hint(page)).toHaveCount(0);
});

test("AC-16 Tình trạng: lần gọi model cuối chạm trần là lỗi của một issue", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "output_too_large");
  await harness.runTranslation();
  await harness.runPoll(); // poll thành công: không còn vấn đề nào khác

  await gotoPath(page, "/status");
  const last = tid(page, "status-engine-last");
  await expect(last).toHaveAttribute("data-state", "ok", T10);
  await expect(last).toContainText("Bản dịch vượt giới hạn độ dài");
  await expect(tid(page, "status-engine-outcome")).toContainText("output_too_large");
  await expect(tid(page, "status-engine-outcome")).toContainText("Lỗi của một issue");
  await expect(last).not.toContainText("Lỗi không rõ");
  await expect(tid(page, "status-queue-failed")).toContainText(/\b1\b/);
  await expect(tid(page, "nav-status")).toBeVisible();
  await expect(tid(page, "nav-status-alert")).toHaveCount(0);
});
