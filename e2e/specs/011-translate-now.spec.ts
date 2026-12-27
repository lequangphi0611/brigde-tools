// @story: 011
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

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

/** "issue mới": BASELINE rỗng rồi phát hiện các issue đã cho. */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}

/** Issue cũ B: title/body/C0 lưu im lặng ("Chưa dịch"), C2 đã dịch (như 008 AC-11). */
function issueB(over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    ...issueA({ nodeId: "I_B", number: 20, url: "https://ghes.example/acme/web/issues/20", title: "古い課題", body: "古い説明", updatedAt: "2026-12-01T01:00:00Z" }),
    comments: [comment("C_0", "古いコメント", "2026-12-01T00:30:00Z")],
    ...over,
  };
}
const C2 = () => comment("C_2", "新しいコメント", "2026-12-01T02:00:00Z");
async function seedOldB(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([issueB()]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([issueB({ updatedAt: "2026-12-01T02:00:00Z", comments: [...(issueB().comments ?? []), C2()] })]);
  await harness.runPoll();
  await harness.runTranslation();
}

/** Issue E chỉ có mốc (BASELINE). */
function issueE(over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId: "I_E",
    repo: "acme/web",
    number: 21,
    url: "https://ghes.example/acme/web/issues/21",
    title: "古い課題E",
    body: "古い説明E",
    assignees: [],
    updatedAt: "2026-12-01T01:00:00Z",
    comments: [comment("C_e", "古いコメントE", "2026-12-01T00:30:00Z")],
    ...over,
  };
}
const E_URL = "https://ghes.example/acme/web/issues/21";
async function seedOnlyMarkE(harness: Harness, over: Partial<SeedIssue> = {}) {
  await harness.setClock(NOW);
  await harness.seedIssues([issueE(over)]);
  await harness.runPoll(); // BASELINE: E chỉ có mốc
}

async function openIssue(page: Page, id: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/issues/${encodeURIComponent(id)}`);
}
async function openHome(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/");
}
async function submitUrl(page: Page, url: string) {
  await page.getByTestId("inbox-search-input").fill(url);
  await page.getByTestId("open-issue-url-submit").click();
}

const blocks = (page: Page, kind: "title" | "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`);
const vi = (block: Locator) => block.getByTestId("content-vi");
const status = (block: Locator) => block.getByTestId("content-status");
const translateNow = (page: Page) => page.getByTestId("translate-now");

async function expectStatus(block: Locator, state: string, text: string | RegExp, opts?: { timeout: number }) {
  await expect(status(block)).toHaveAttribute("data-status", state, opts);
  await expect(status(block)).toHaveText(text, opts);
}
/** Bấm Dịch ngay và chờ yêu cầu được ghi nhận (nút thế bằng translate-now-done). */
async function clickTranslateNow(page: Page) {
  await translateNow(page).click();
  await expect(page.getByTestId("translate-now-done")).toBeVisible(T10);
}

test("AC-1 Dịch ngay nội dung cũ của issue có comment mới", async ({ page, harness }) => {
  await seedOldB(harness);
  await openIssue(page, "I_B");
  const comments = blocks(page, "comment");
  await expect(translateNow(page)).toBeVisible();
  await expect(translateNow(page)).toHaveText("Dịch ngay (3)");
  await translateNow(page).click();
  await expectStatus(blocks(page, "title"), "queued", "Đang chờ dịch", T10);
  await expectStatus(blocks(page, "body"), "queued", "Đang chờ dịch", T10);
  await expectStatus(comments.nth(0), "queued", "Đang chờ dịch", T10);
  await expect(vi(comments.nth(1))).toContainText("[vi] 新しいコメント");
  await expect(status(comments.nth(1))).toHaveCount(0);
  await expect(page.getByTestId("translate-now-done")).toContainText("Đã đưa 3 nội dung vào hàng đợi dịch.");
  await expect(translateNow(page)).toHaveCount(0);

  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 古い課題", T10);
  await expect(vi(blocks(page, "body"))).toContainText("[vi] 古い説明", T10);
  await expect(vi(comments.nth(0))).toContainText("[vi] 古いコメント", T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
  expect(await harness.toasts()).toEqual([]);

  await openHome(page);
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_B"]')).toContainText("[vi] 古い課題");
});

test("AC-2 Không có gì cần dịch thì không có nút", async ({ page, harness }) => {
  const A2 = issueA({ nodeId: "I_A2", number: 13, url: "https://ghes.example/acme/web/issues/13", title: "別の課題", comments: [comment("C_21", "別コメント", NOW)] });
  const A3 = issueA({ nodeId: "I_A3", number: 14, url: "https://ghes.example/acme/web/issues/14", title: "空の課題", body: "", comments: [comment("C_31", "   ", NOW)] });
  const B2 = issueB({ updatedAt: "2026-12-01T02:00:00Z", comments: [...(issueB().comments ?? []), C2()] });
  await harness.setClock(NOW);
  await harness.seedIssues([issueB()]);
  await harness.runPoll(); // BASELINE: B là issue cũ, chỉ có mốc
  await harness.seedIssues([B2, issueA(), A3]);
  await harness.runPoll(); // B có comment mới C2; A, A3 là issue mới
  await harness.runTranslation();
  await harness.seedIssues([B2, issueA(), A3, A2]);
  await harness.runPoll(); // A2 mới, chưa chạy runTranslation

  // Đối chứng: trang có nội dung cần dịch thì nút phải hiện (để ca "không nút" bên dưới không xanh vì tính năng chưa có).
  await openIssue(page, "I_B");
  await expect(translateNow(page)).toBeVisible();

  await openIssue(page, "I_A");
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expect(translateNow(page)).toHaveCount(0);

  await openIssue(page, "I_A2");
  await expectStatus(blocks(page, "body"), "queued", "Đang chờ dịch");
  await expect(translateNow(page)).toHaveCount(0);

  await openIssue(page, "I_A3");
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 空の課題");
  await expect(vi(blocks(page, "body"))).toContainText("Không có mô tả.");
  await expect(translateNow(page)).toHaveCount(0);
});

test("AC-3 Dịch ngay issue đã đóng", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.seedIssues([issueA({ state: "CLOSED", updatedAt: "2026-12-01T03:05:00Z" })]);
  await harness.runPoll();
  const report = await harness.runTranslation();
  expect(report.skipped).toBe(1);

  await openIssue(page, "I_A");
  const closed = page.getByTestId("issue-closed");
  await expect(closed).toContainText("Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng.");
  for (const b of [blocks(page, "title"), blocks(page, "body"), blocks(page, "comment")]) await expectStatus(b, "untranslated", "Chưa dịch");
  await expect(translateNow(page)).toBeVisible();

  await clickTranslateNow(page);
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`, T10);
  await expect(vi(blocks(page, "comment"))).toContainText(`[vi] ${C1_BODY}`, T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
  await expect(closed).toBeVisible();
  expect(await harness.toasts()).toEqual([]);
});

test("AC-4 Dịch lại nội dung dịch lỗi", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(3, "process_failed");
  await harness.runTranslation();
  for (let i = 1; i <= 4; i++) {
    await harness.setClock(new Date(Date.parse(NOW) + i * 3_600_000).toISOString());
    await harness.runTranslation();
  }
  await openIssue(page, "I_A");
  for (const kind of ["title", "body", "comment"] as const) await expectStatus(blocks(page, kind), "failed", "Dịch lỗi (Claude CLI lỗi)");
  await expect(translateNow(page)).toBeVisible();

  await translateNow(page).click();
  for (const kind of ["title", "body", "comment"] as const) await expectStatus(blocks(page, kind), "queued", "Đang chờ dịch", T10);
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`, T10);
  await expect(vi(blocks(page, "comment"))).toContainText(`[vi] ${C1_BODY}`, T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
  expect(await harness.toasts()).toEqual([]);
});

test("AC-5 Nội dung quá dài bị mất dấu lỗi thì Dịch ngay hiện lại lý do", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.failTranslations(1, "input_too_large");
  await harness.runTranslation();
  await harness.seedIssues([
    issueA({ updatedAt: "2026-12-01T03:10:00Z", comments: [comment("C_1", C1_BODY, NOW), comment("C_3", "追加コメント", "2026-12-01T03:10:00Z")] }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();

  await openIssue(page, "I_A");
  const comments = blocks(page, "comment");
  await expectStatus(blocks(page, "title"), "untranslated", "Chưa dịch");
  await expectStatus(blocks(page, "body"), "untranslated", "Chưa dịch");
  await expectStatus(comments.nth(0), "untranslated", "Chưa dịch");
  await expect(vi(comments.nth(1))).toContainText("[vi] 追加コメント");
  await expect(translateNow(page)).toBeVisible();

  await harness.failTranslations(1, "input_too_large");
  await clickTranslateNow(page);
  await harness.runTranslation();
  for (const b of [blocks(page, "title"), blocks(page, "body"), comments.nth(0)]) {
    await expectStatus(b, "failed", "Dịch lỗi (nội dung quá dài)", T10);
    await expect(status(b)).toHaveAttribute("data-error-code", "input_too_large");
  }
  await expect(translateNow(page)).toBeVisible(T10);

  await translateNow(page).click();
  await expectStatus(blocks(page, "title"), "queued", "Đang chờ dịch", T10);
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`, T10);
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${BODY}`, T10);
  await expect(vi(comments.nth(0))).toContainText(`[vi] ${C1_BODY}`, T10);
});

test("AC-6 Bản dịch cũ không còn job", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  await harness.seedIssues([issueA({ body: "修正後の本文", updatedAt: "2026-12-01T03:05:00Z" })]);
  await harness.runPoll();
  await harness.seedIssues([issueA({ body: "修正後の本文", state: "CLOSED", updatedAt: "2026-12-01T03:10:00Z" })]);
  await harness.runPoll();
  await harness.runTranslation();

  await openIssue(page, "I_A");
  const body = blocks(page, "body");
  await expect(body.getByTestId("content-stale")).toHaveText("Bản dịch cũ");
  await expect(status(body)).toHaveCount(0);
  await expect(translateNow(page)).toBeVisible();

  await clickTranslateNow(page);
  await harness.runTranslation();
  await expect(vi(body)).toContainText("[vi] 修正後の本文", T10);
  await expect(body.getByTestId("content-stale")).toHaveCount(0, T10);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  await expect(vi(blocks(page, "comment"))).toContainText(`[vi] ${C1_BODY}`);
  await expect(page.getByTestId("content-status")).toHaveCount(0);
});

test("AC-7 Đang có job dịch, bấm nhiều lần", async ({ page, harness }) => {
  await seedOldB(harness);
  await harness.seedIssues([
    issueB({
      updatedAt: "2026-12-01T02:30:00Z",
      comments: [...(issueB().comments ?? []), C2(), comment("C_4", "もう一つのコメント", "2026-12-01T02:30:00Z")],
    }),
  ]);
  await harness.runPoll();
  await harness.holdTranslations();
  await harness.startTranslation();

  await openIssue(page, "I_B");
  const comments = blocks(page, "comment");
  await expectStatus(comments.nth(2), "running", "Đang dịch");
  await translateNow(page).click();
  await expectStatus(blocks(page, "title"), "queued", "Đang chờ dịch", T10);
  await expectStatus(blocks(page, "body"), "queued", "Đang chờ dịch", T10);
  await expectStatus(comments.nth(0), "queued", "Đang chờ dịch", T10);
  await expectStatus(comments.nth(2), "running", "Đang dịch");

  const res = await page.request.post("/api/issues/I_B/translate-now", { headers: { "content-type": "application/json" }, data: {} });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ queued: 0 });

  await harness.releaseTranslations();
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 古い課題", T10);
  await expect(vi(blocks(page, "body"))).toContainText("[vi] 古い説明", T10);
  await expect(vi(comments.nth(0))).toContainText("[vi] 古いコメント", T10);
  await expect(vi(comments.nth(2))).toContainText("[vi] もう一つのコメント", T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
});

test("AC-8 Lỗi gửi yêu cầu Dịch ngay", async ({ page, harness }) => {
  await seedOldB(harness);
  await page.route("**/api/issues/*/translate-now", (r) => r.abort());
  await openIssue(page, "I_B");
  await translateNow(page).click();
  const err = page.getByTestId("translate-now-error");
  await expect(err).toHaveAttribute("role", "alert");
  await expect(err).toContainText("Không gửi được yêu cầu dịch. Kiểm tra app còn đang chạy rồi thử lại.");
  const comments = blocks(page, "comment");
  for (const b of [blocks(page, "title"), blocks(page, "body"), comments.nth(0)]) await expectStatus(b, "untranslated", "Chưa dịch");
  await expect(translateNow(page)).toBeEnabled();

  await page.unroute("**/api/issues/*/translate-now");
  await translateNow(page).click();
  await expect(err).toHaveCount(0, T10);
  for (const b of [blocks(page, "title"), blocks(page, "body"), comments.nth(0)]) await expectStatus(b, "queued", "Đang chờ dịch", T10);
});

test("AC-9 Issue chỉ có mốc không có nút", async ({ page, harness }) => {
  const G = (over: Partial<SeedIssue> = {}) => issueB({ nodeId: "I_G", number: 40, url: "https://ghes.example/acme/web/issues/40", ...over });
  await harness.setClock(NOW);
  await harness.seedIssues([issueA({ nodeId: "I_B", number: 20 }), G()]);
  await harness.runPoll(); // BASELINE: cả hai chỉ có mốc
  await harness.seedIssues([
    issueA({ nodeId: "I_B", number: 20 }),
    G({ updatedAt: "2026-12-01T02:00:00Z", comments: [...(G().comments ?? []), C2()] }),
  ]);
  await harness.runPoll(); // G có nội dung cũ lưu im lặng, I_B vẫn chỉ có mốc
  await harness.runTranslation();
  // Đối chứng: issue đã tải nội dung có nút (ca "không nút" bên dưới không được xanh chỉ vì tính năng chưa có).
  await openIssue(page, "I_G");
  await expect(translateNow(page)).toBeVisible();
  await openIssue(page, "I_B");
  await expect(page.getByTestId("issue-not-loaded")).toBeVisible();
  await expect(translateNow(page)).toHaveCount(0);
});

test("AC-15 Mở issue chỉ có mốc bằng URL rồi Dịch ngay", async ({ page, harness }) => {
  await seedOnlyMarkE(harness);
  await openHome(page);
  await submitUrl(page, E_URL);
  await expect(page).toHaveURL(/\/issues\/I_E$/);
  await expect(page.locator("h1[data-testid='issue-title-ja']")).toHaveText("古い課題E");
  for (const kind of ["title", "body", "comment"] as const) await expectStatus(blocks(page, kind), "untranslated", "Chưa dịch");
  await expect(translateNow(page)).toBeVisible();

  await clickTranslateNow(page);
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 古い課題E", T10);
  await expect(vi(blocks(page, "body"))).toContainText("[vi] 古い説明E", T10);
  await expect(vi(blocks(page, "comment"))).toContainText("[vi] 古いコメントE", T10);

  await harness.runPoll();
  await harness.runTranslation();
  await expect(page.getByTestId("content-status")).toHaveCount(0);
  expect(await harness.toasts()).toEqual([]);

  await openHome(page);
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_E"]')).toContainText("[vi] 古い課題E");
});

test("AC-16 Các dạng URL hợp lệ", async ({ page, harness }) => {
  await seedNew(harness, [issueA()]);
  await harness.runTranslation();
  const urls = [
    "https://GHES.example/acme/web/issues/12/",
    "https://ghes.example/acme/web/issues/12#issuecomment-1",
    "  https://ghes.example/acme/web/issues/12?x=1  ",
  ];
  for (const url of urls) {
    await openHome(page);
    await submitUrl(page, url);
    await expect(page).toHaveURL(/\/issues\/I_A$/);
    await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE}`);
  }
});

test("AC-17 URL không hợp lệ", async ({ page }) => {
  await openHome(page);
  const cases: Array<{ url: string; code: string; title: string; hint: string }> = [
    { url: "https://[khong-phai-link", code: "invalid_url", title: "URL không hợp lệ.", hint: "Dán đầy đủ link issue, dạng https://<máy chủ GitHub>/<owner>/<repo>/issues/<số>." },
    {
      url: "https://github.com/acme/web/issues/12",
      code: "wrong_host",
      title: "URL không thuộc máy chủ GitHub app đang theo dõi.",
      hint: "App chỉ mở issue trên máy chủ đã cấu hình trong GH_HOST. Kiểm tra lại tên máy chủ trong link.",
    },
    {
      url: "https://ghes.example/acme/web/pull/12",
      code: "not_issue_url",
      title: "Đây không phải link issue.",
      hint: "Link pull request hay trang repo không mở được.",
    },
  ];
  // (192) Chữ không phải link là từ khoá tìm: không có hàng "Mở issue", vẫn ở Inbox.
  await page.getByTestId("inbox-search-input").fill("abc");
  await expect(page).toHaveURL(/[?&]q=abc/);
  await expect(page.getByTestId("open-issue-url")).toHaveCount(0);
  await page.getByTestId("inbox-search-clear").click();
  await expect(page).toHaveURL(/\/$/);
  for (const c of cases) {
    await submitUrl(page, c.url);
    const err = page.getByTestId("open-issue-url-error");
    await expect(err).toHaveAttribute("data-error-code", c.code);
    await expect(err).toHaveAttribute("role", "alert");
    await expect(err).toContainText(c.title);
    await expect(err).toContainText(c.hint);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("inbox-search-input")).toHaveValue(c.url);
  }
});

test("AC-18 Không tìm thấy issue trên GitHub", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await openHome(page);
  await submitUrl(page, "https://ghes.example/acme/web/issues/999");
  const err = page.getByTestId("open-issue-url-error");
  await expect(err).toHaveAttribute("data-error-code", "issue_not_found");
  await expect(err).toContainText("Không tìm thấy issue trên GitHub.");
  await expect(err).toContainText("Issue không tồn tại, bạn không có quyền xem, hoặc số này là pull request.");
  await expect(page).toHaveURL(/\/$/);
});

test("AC-19 Issue không nằm trên board đang theo dõi", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([issueA()]);
  await harness.runPoll(); // BASELINE
  const X = issueA({ nodeId: "I_X", number: 30, url: "https://ghes.example/acme/web/issues/30", title: "ボード外の課題", onBoard: false });
  await harness.seedIssues([issueA(), X]);
  await openHome(page);
  await submitUrl(page, "https://ghes.example/acme/web/issues/30");
  const err = page.getByTestId("open-issue-url-error");
  await expect(err).toHaveAttribute("data-error-code", "issue_not_on_board");
  await expect(err).toContainText("Issue không nằm trên board đang theo dõi.");
  await expect(err).toContainText("Nếu issue vừa được thêm vào board, chờ chu kỳ poll sau rồi thử lại.");
  await expect(page).toHaveURL(/\/$/);

  await openIssue(page, "I_X");
  await expect(page.getByTestId("issue-not-found")).toBeVisible();
});

test("AC-20 gh lỗi khi mở bằng URL", async ({ page, harness }) => {
  await seedOnlyMarkE(harness);
  await harness.failGitHub(1, "not_authenticated");
  await openHome(page);
  await submitUrl(page, E_URL);
  const err = page.getByTestId("open-issue-url-error");
  await expect(err).toHaveAttribute("data-error-code", "github_failed");
  await expect(err).toHaveAttribute("data-reason", "not_authenticated");
  await expect(err).toContainText("Không lấy được issue từ GitHub.");
  await expect(err).toContainText("chưa đăng nhập vào máy chủ GitHub.");
  await expect(err).toContainText("gh auth login --hostname ghes.example");

  await page.getByTestId("open-issue-url-submit").click();
  await expect(page).toHaveURL(/\/issues\/I_E$/);
  await expect(page.locator("h1[data-testid='issue-title-ja']")).toHaveText("古い課題E");
});

test("AC-21 Issue đã đóng chỉ có mốc", async ({ page, harness }) => {
  await seedOnlyMarkE(harness, { state: "CLOSED" });
  await openHome(page);
  await submitUrl(page, E_URL);
  await expect(page).toHaveURL(/\/issues\/I_E$/);
  await expect(page.getByTestId("issue-closed")).toBeVisible();
  for (const kind of ["title", "body", "comment"] as const) await expectStatus(blocks(page, kind), "untranslated", "Chưa dịch");
  await expect(translateNow(page)).toBeVisible();

  await clickTranslateNow(page);
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 古い課題E", T10);
  await expect(vi(blocks(page, "body"))).toContainText("[vi] 古い説明E", T10);
  await expect(vi(blocks(page, "comment"))).toContainText("[vi] 古いコメントE", T10);
  expect(await harness.toasts()).toEqual([]);
});
