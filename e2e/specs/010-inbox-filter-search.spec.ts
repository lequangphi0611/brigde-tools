// @story: 010
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function issue(nodeId: string, repo: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo,
    number,
    url: `https://ghes.example/${repo}/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}

const TITLE_A = "ログイン画面が崩れる";
const VI_A = "Màn hình đăng nhập bị vỡ";

const issueA = () => issue("I_A", "acme/web", 12, TITLE_A, { updatedAt: NOW });
const issueD = () => issue("I_D", "acme/web", 13, "別の課題D", { updatedAt: "2026-12-01T02:00:00Z" });
const issueC = (over: Partial<SeedIssue> = {}) => issue("I_C", "acme/web", 14, "閉じた課題C", { updatedAt: "2026-12-01T01:00:00Z", ...over });
const closedC = () => issueC({ state: "CLOSED", updatedAt: "2026-12-01T01:30:00Z" });
const issueK = () => issue("I_K", "acme/api", 12, "APIの認証エラー", { updatedAt: "2026-12-01T02:30:00Z" });
const issueY = () => issue("I_Y", "acme/web", 20, "二枚目の課題Y", { updatedAt: "2026-12-01T02:30:00Z" });
const issueE = () => issue("I_E", "acme/web", 5, "古い課題E", { body: "古い説明E", updatedAt: "2026-12-01T01:00:00Z" });

const row = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const rowIds = (page: Page) => page.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const bRow = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const bRowIds = (page: Page) => page.getByTestId("backlog-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

/** "Issue mới": BASELINE rỗng rồi phát hiện các issue đã cho (đã tải nội dung). */
async function seedNew(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
}

/** Đóng C: seed lại với C CLOSED, updatedAt muộn hơn. */
async function closeC(harness: Harness, others: SeedIssue[]) {
  await harness.seedIssues([...others, closedC()]);
  await harness.runPoll();
}

test("AC-5 Inbox mặc định chỉ hiện issue mở", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueD(), issueC()]);
  await closeC(harness, [issueA(), issueD()]);

  await open(page);
  await expect(page.getByTestId("inbox-state-open")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_D"]);
  await expect(row(page, "I_C")).toHaveCount(0);
  await expect(page.getByTestId("inbox-count-open")).toContainText("2");
  await expect(page.getByTestId("inbox-count-closed")).toContainText("1");

  await page.getByTestId("inbox-state-closed").click();
  await expect(page).toHaveURL(/state=closed/);
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(row(page, "I_C")).toBeVisible();
  await expect(row(page, "I_C").getByTestId("issue-row-closed")).toBeVisible();

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(page.getByTestId("inbox-state-closed")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(row(page, "I_C")).toBeVisible();

  await page.getByTestId("inbox-state-all").click();
  await expect(page).toHaveURL(/state=all/);
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_D", "I_C"]);

  await page.getByTestId("nav-inbox").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_D"]);
});

test("AC-6 Rỗng vì lọc khác với chưa có issue", async ({ page, harness }) => {
  await seedNew(harness, [issueC()]);
  await closeC(harness, []);

  await open(page);
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toHaveAttribute("data-reason", "state");
  await expect(page.getByTestId("inbox-empty")).toHaveCount(0);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);

  await page.getByTestId("inbox-state-closed").click();
  await expect(row(page, "I_C")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toHaveCount(0);

  await harness.reset();
  await open(page);
  await expect(page.getByTestId("inbox-empty")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toHaveCount(0);
});

test("AC-7 Tìm theo số issue, trùng số giữa hai repo", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueD(), issueK()]);

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  const input = page.getByTestId("inbox-search-input");
  await input.fill("#12");
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await expect(row(page, "I_A")).toBeVisible();
  await expect(row(page, "I_K")).toBeVisible();
  await expect(row(page, "I_D")).toHaveCount(0);
  await expect(row(page, "I_A").getByTestId("issue-row-number")).toHaveText("#12");
  await expect(row(page, "I_A")).toContainText("acme/web");
  await expect(row(page, "I_K").getByTestId("issue-row-number")).toHaveText("#12");
  await expect(row(page, "I_K")).toContainText("acme/api");

  await input.fill("");
  await input.fill("acme/api#12");
  await input.press("Enter");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(row(page, "I_K")).toBeVisible();

  await page.getByTestId("inbox-search-clear").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(input).toHaveValue("");
  await expect(page.getByTestId("issue-row")).toHaveCount(3, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_K", "I_D"]);
});

test("AC-8 Tìm theo title tiếng Nhật, mở URL có sẵn từ khoá", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueD()]);

  await open(page, "/?q=" + encodeURIComponent("ﾛｸﾞｲﾝ"));
  const input = page.getByTestId("inbox-search-input");
  await expect(input).toHaveValue("ﾛｸﾞｲﾝ", T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(row(page, "I_A")).toBeVisible();

  await input.fill("課題D");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(row(page, "I_D")).toBeVisible();
  await expect(row(page, "I_A")).toHaveCount(0);
});

test("AC-9 Tìm theo title tiếng Việt, không bỏ dấu", async ({ page, harness }) => {
  await harness.setTranslationOutputs({ [TITLE_A]: VI_A });
  await seedNew(harness, [issueA(), issueD()]);
  await harness.runTranslation();

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  const input = page.getByTestId("inbox-search-input");
  await input.fill("ĐĂNG NHẬP");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(row(page, "I_A")).toBeVisible();
  await expect(row(page, "I_A")).toContainText(VI_A);

  await input.fill("dang nhap");
  await expect(page.getByTestId("issue-row")).toHaveCount(0, T10);
  await expect(page.getByTestId("inbox-no-results")).toBeVisible();
  await expect(page.getByTestId("inbox-no-results")).toHaveAttribute("data-reason", "search");
  await expect(page.getByTestId("inbox-empty")).toHaveCount(0);
});

test("AC-10 Tìm chạy phía server, vượt trần 100 dòng", async ({ page, harness }) => {
  test.setTimeout(90_000);
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  const base = Date.parse("2026-11-01T00:00:00Z");
  const bulk: SeedIssue[] = [];
  for (let n = 1; n <= 105; n++) {
    bulk.push(
      issue(`I_B${n}`, "acme/bulk", n, n === 1 ? "最古の課題" : `課題 ${n}`, {
        updatedAt: new Date(base + n * 60_000).toISOString().replace(".000Z", "Z"),
      }),
    );
  }
  await harness.seedIssues(bulk);
  await harness.runPoll();

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(100, T10);
  await expect(page.getByTestId("inbox-truncated")).toContainText("100");
  await expect(page.getByTestId("inbox-truncated")).toContainText("105");
  await expect(row(page, "I_B1")).toHaveCount(0);

  await page.getByTestId("inbox-search-input").fill("最古");
  await expect(page.getByTestId("issue-row")).toHaveCount(1, T10);
  await expect(row(page, "I_B1").getByTestId("issue-row-number")).toHaveText("#1");
  await expect(row(page, "I_B1")).toContainText("acme/bulk");
  await expect(page.getByTestId("inbox-truncated")).toHaveCount(0);
});

test("AC-11 Tìm kết hợp lọc trạng thái", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueC()]);
  await closeC(harness, [issueA()]);

  await open(page);
  await expect(row(page, "I_A")).toBeVisible(T10);
  await page.getByTestId("inbox-search-input").fill("閉じた");
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toHaveAttribute("data-reason", "search");
  await expect(page.getByTestId("inbox-count-open")).toContainText("0");
  await expect(page.getByTestId("inbox-count-closed")).toContainText("1");

  await page.getByTestId("inbox-state-closed").click();
  await expect(page).toHaveURL(/state=closed/);
  await expect(page).toHaveURL(/q=/);
  await expect(row(page, "I_C")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-search-input")).toHaveValue("閉じた");
});

test("AC-12 Lọc theo project", async ({ page, harness }) => {
  const P1 = { owner: "fake", number: 1 };
  const P2 = { owner: "fake", number: 2 };
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: "Fake Project", issues: [] });
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [] });
  await harness.runPoll();
  await harness.seedBoard({ project: P1, title: "Fake Project", issues: [issueA(), issueD()] });
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [issueA(), issueY()] });
  await harness.runPoll();

  await open(page);
  const projectLink = page.getByTestId("sidebar-project");
  const projectName = page.getByTestId("sidebar-project-name");
  const cards = page.getByTestId("project-switch-page").getByTestId("viewing-project-option");
  await expect(projectLink).toBeVisible(T10);
  await expect(projectName).toContainText("Fake Project");
  await projectLink.click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await expect(cards).toHaveCount(2, T10);
  await expect(cards.nth(0)).toContainText("Fake Project");
  await expect(cards.nth(1)).toContainText("Bảng thứ hai");
  await expect(cards.filter({ hasText: "Fake Project" }).getByTestId("viewing-project-current")).toBeVisible();
  await expect(page.getByTestId("viewing-project-current")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_D"]);

  await projectLink.click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await cards.filter({ hasText: "Bảng thứ hai" }).click();
  await expect(page).not.toHaveURL(/\/projects$/, T10);
  await expect(projectName).toContainText("Bảng thứ hai", T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_Y"]);

  await page.getByTestId("inbox-state-all").click();
  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(page).toHaveURL(/state=all/);
  await expect(page.getByTestId("sidebar-project-name")).toContainText("Bảng thứ hai", T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_Y"]);

  await open(page, "/?project=9");
  await expect(page.getByTestId("inbox-project-not-found")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-project-not-found").getByRole("link", { name: "Về project đang xem" })).toHaveAttribute("href", "/");
  await expect(page.getByTestId("issue-row")).toHaveCount(0);

  await harness.reset();
  await open(page);
  await expect(page.getByTestId("inbox-empty")).toBeVisible(T10);
  await expect(page.locator('[data-testid="sidebar-project"][href="/projects"]')).toHaveCount(0);
});

test("AC-13 Hợp đồng cũ của Inbox giữ nguyên", async ({ page, harness }) => {
  await seedNew(harness, [issueA(), issueD()]);
  await harness.runTranslation();

  await open(page);
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);
  await expect(page.getByTestId("inbox-search-input")).toHaveAttribute("placeholder", /dán link issue/);

  await row(page, "I_A").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/issues\/I_A$/);

  await open(page);
  await expect(row(page, "I_D")).toBeVisible(T10);
  const markRead = row(page, "I_D").getByTestId("issue-row-mark-read");
  await expect(markRead).toBeVisible();
  await markRead.click();
  await expect(markRead).toHaveCount(0, T10);
  await expect(page).toHaveURL(/\/$/);
});

test("AC-14 Tìm trên Backlog", async ({ page, harness }) => {
  await harness.setTranslationOutputs({ [TITLE_A]: VI_A });
  await harness.setClock(NOW);
  await harness.seedIssues([issueE()]);
  await harness.runPoll();
  await harness.seedIssues([issueE(), issueA(), issueD()]);
  await harness.runPoll();
  await harness.runTranslation();

  await open(page, "/backlog");
  await expect(page.getByTestId("backlog-row")).toHaveCount(3, T10);
  const input = page.getByTestId("backlog-search-input");
  await input.fill("#5");
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect(bRow(page, "I_E")).toHaveAttribute("data-loaded", "false");

  await input.fill("古い");
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect.poll(() => bRowIds(page), T10).toEqual(["I_E"]);

  await input.fill("đăng nhập");
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect.poll(() => bRowIds(page), T10).toEqual(["I_A"]);

  await input.fill("không có");
  await expect(page.getByTestId("backlog-no-results")).toBeVisible(T10);
  await expect(page.getByTestId("backlog-empty")).toHaveCount(0);

  await page.getByTestId("backlog-state-all").click();
  await expect(page).toHaveURL(/state=all/);
  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(page).toHaveURL(/state=all/);
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByTestId("backlog-search-input")).toHaveValue("không có", T10);

  await page.getByTestId("backlog-search-clear").click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByTestId("backlog-row")).toHaveCount(3, T10);
  await expect.poll(() => bRowIds(page), T10).toEqual(["I_A", "I_D", "I_E"]);
});
