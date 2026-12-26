// @story: 023
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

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
  issue("I_A", 12, "ログイン画面が崩れる", {
    body: "ログインボタンを押すとレイアウトが崩れます。",
    comments: [{ nodeId: "C_A1", author: "tanaka", body: "再現しました。", createdAt: NOW, updatedAt: NOW }],
  });
const issueE = (over: Partial<SeedIssue> = {}) =>
  issue("I_E", 5, "古い課題E", { body: "古い説明E", updatedAt: "2026-12-01T01:00:00Z", ...over });
const issueD = () => issue("I_D", 13, "別の課題D", { updatedAt: "2026-12-01T02:00:00Z" });
const issueC = () => issue("I_C", 14, "閉じた課題C", { state: "CLOSED", updatedAt: "2026-12-01T00:30:00Z" });

const row = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const rowIds = async (page: Page) => page.getByTestId("backlog-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));

async function openBacklog(page: Page, path = "/backlog") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

/** E chỉ có mốc (BASELINE), board có đúng E. */
async function seedOnlyMarkE(harness: Harness, over: Partial<SeedIssue> = {}) {
  await harness.setClock(NOW);
  await harness.seedIssues([issueE(over)]);
  await harness.runPoll();
}

/** A mới đã dịch (seedIssues([]), runPoll, seedIssues([A]), runPoll, runTranslation). */
async function seedTranslatedA(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA()]);
  await harness.runPoll();
  await harness.runTranslation();
}

test("AC-9 Backlog liệt kê mọi issue đang mở trên board, kể cả issue chỉ có mốc", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([issueE()]);
  await harness.runPoll();
  await harness.seedIssues([issueE(), issueA()]);
  await harness.runPoll();
  await harness.runTranslation();
  await harness.seedIssues([issueE(), issueA(), issueD()]);
  await harness.runPoll();

  await openBacklog(page);
  await expect(page.getByRole("heading", { name: "Backlog", exact: true })).toBeVisible(T10);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_1);
  await expect(page.getByTestId("sidebar-project")).toHaveAttribute("href", "/projects/new", T10);

  await expect(page.getByTestId("backlog-row")).toHaveCount(3, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_D", "I_E"]);

  await expect(row(page, "I_A")).toContainText("[vi] ログイン画面が崩れる");
  await expect(row(page, "I_A").getByTestId("backlog-row-number")).toHaveText("#12");
  await expect(row(page, "I_A")).toContainText("acme/web");
  await expect(row(page, "I_A")).toHaveAttribute("data-loaded", "true");
  await expect(row(page, "I_D")).toContainText("別の課題D");
  await expect(row(page, "I_D")).toHaveAttribute("data-loaded", "true");
  await expect(row(page, "I_E")).toContainText("古い課題E");
  await expect(row(page, "I_E").getByTestId("backlog-row-number")).toHaveText("#5");
  await expect(row(page, "I_E")).toContainText("acme/web");
  await expect(row(page, "I_E")).toHaveAttribute("data-loaded", "false");
  await expect(row(page, "I_E")).toContainText("Chỉ có mốc");
  await expect(row(page, "I_E").getByTestId("backlog-load")).toBeVisible();
  await expect(page.getByTestId("backlog-count-open")).toContainText("3");

  await openBacklog(page, "/");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_A"]')).toBeVisible(T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2);
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_D"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_E"]')).toHaveCount(0);
});

test("AC-10 Lọc Mở / Đóng theo board", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA(), issueC()]);
  await harness.runPoll();
  await harness.runTranslation();

  await openBacklog(page);
  await expect(row(page, "I_A")).toBeVisible(T10);
  await expect(page.getByTestId("backlog-row")).toHaveCount(1);
  await expect(page.getByTestId("backlog-state-open")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("backlog-count-closed")).toContainText("1");

  await page.getByTestId("backlog-state-closed").click();
  await expect(page).toHaveURL(/state=closed/);
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect(row(page, "I_C")).toBeVisible();
  await expect(row(page, "I_C")).toHaveAttribute("data-closed", "true");
  await expect(row(page, "I_C")).toHaveAttribute("data-loaded", "false");
  await expect(row(page, "I_C")).toContainText("Đóng");

  await page.getByTestId("backlog-state-all").click();
  await expect(page.getByTestId("backlog-row")).toHaveCount(2, T10);
  await expect(row(page, "I_A")).toBeVisible();
  await expect(row(page, "I_C")).toBeVisible();

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(page.getByTestId("backlog-state-all")).toHaveAttribute("aria-pressed", "true", T10);
  await expect(page.getByTestId("backlog-row")).toHaveCount(2);
});

test("AC-11 Tải nội dung issue chỉ có mốc từ backlog rồi Dịch ngay", async ({ page, harness }) => {
  await seedOnlyMarkE(harness, {
    comments: [{ nodeId: "C_E1", author: "suzuki", body: "古いコメントE", createdAt: "2026-12-01T00:50:00Z", updatedAt: "2026-12-01T00:50:00Z" }],
  });

  await openBacklog(page);
  await row(page, "I_E").getByTestId("backlog-load").click();
  await expect(page).toHaveURL(/\/issues\/I_E$/, T10);
  await expect(page.locator("h1[data-testid='issue-title-ja']")).toHaveText("古い課題E", T10);
  for (const kind of ["title", "body", "comment"] as const) {
    const status = page.locator(`[data-testid="content"][data-kind="${kind}"]`).getByTestId("content-status");
    await expect(status).toHaveAttribute("data-status", "untranslated");
    await expect(status).toHaveText("Chưa dịch");
  }
  await expect(page.getByTestId("translate-now")).toBeVisible();

  await page.getByTestId("translate-now").click();
  await expect(page.getByTestId("translate-now-done")).toBeVisible(T10);
  await harness.runTranslation();
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 古い課題E", T10);
  expect(await harness.toasts()).toEqual([]);

  await openBacklog(page);
  await expect(row(page, "I_E")).toHaveAttribute("data-loaded", "true", T10);
  await expect(row(page, "I_E")).toContainText("[vi] 古い課題E");
  await expect(row(page, "I_E").getByTestId("backlog-load")).toHaveCount(0);
});

test("AC-12 Lỗi khi tải nội dung từ backlog", async ({ page, harness }) => {
  await seedOnlyMarkE(harness);
  await openBacklog(page);
  await expect(row(page, "I_E")).toBeVisible(T10);

  await harness.failGitHub(1, "network");
  await row(page, "I_E").getByTestId("backlog-load").click();
  const err = row(page, "I_E").getByTestId("backlog-row-error");
  await expect(err).toBeVisible(T10);
  await expect(err).toHaveAttribute("data-error-code", "github_failed");
  await expect(err).toContainText("Không kết nối được tới máy chủ GitHub");
  await expect(page).toHaveURL(/\/backlog/);
  await expect(row(page, "I_E").getByTestId("backlog-load")).toBeEnabled();

  await harness.seedIssues([]);
  await row(page, "I_E").getByTestId("backlog-load").click();
  await expect(row(page, "I_E").getByTestId("backlog-row-error")).toHaveAttribute("data-error-code", "issue_unavailable", T10);
  await expect(page).toHaveURL(/\/backlog/);

  const res = await page.request.get("/api/issues/I_E");
  expect(res.ok()).toBe(true);
  expect((await res.json()).issue.contentsLoaded).toBe(false);
});

test("AC-13 Mở issue đã tải nội dung từ backlog", async ({ page, harness }) => {
  await seedTranslatedA(harness);
  await openBacklog(page);
  await row(page, "I_A").getByTestId("backlog-row-title").click();
  await expect(page).toHaveURL(/\/issues\/I_A$/, T10);
  await expect(page.getByTestId("issue-title-ja")).toHaveText("ログイン画面が崩れる", T10);
});

test("AC-14 Nhiều project: issue trên hai board, đóng theo board", async ({ page, harness }) => {
  const a1 = { ...issueA(), status: "Done" };
  const y = issue("I_Y", 20, "二枚目の課題Y", { updatedAt: "2026-12-01T02:30:00Z" });
  await harness.setClock(NOW);
  await harness.setProjects([{ ...P1, statusField: "Status", closedStatuses: ["Done"] }, { ...P2 }]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [a1, issueD()], statusOptions: ["Doing", "Done"] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueA(), y] });
  await harness.runPoll();

  await openBacklog(page);
  const projectLink = page.getByTestId("sidebar-project");
  const projectName = page.getByTestId("sidebar-project-name");
  const cards = page.getByTestId("project-switch-page").getByTestId("viewing-project-option");
  await expect(projectLink).toBeVisible(T10);
  await expect(projectName).toContainText(TITLE_1);
  await projectLink.click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await expect(cards).toHaveCount(2, T10);
  await expect(cards.nth(0)).toContainText(TITLE_1);
  await expect(cards.nth(1)).toContainText(TITLE_2);
  await expect(cards.filter({ hasText: TITLE_1 }).getByTestId("viewing-project-current")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect(row(page, "I_D")).toBeVisible();
  await expect(page.getByTestId("backlog-count-closed")).toContainText("1");

  await projectLink.click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await cards.filter({ hasText: TITLE_2 }).click();
  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(projectName).toContainText(TITLE_2, T10);
  await expect(page.getByTestId("backlog-row")).toHaveCount(2, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_Y"]);
  await expect(row(page, "I_Y")).toContainText("二枚目の課題Y");
  await expect(row(page, "I_Y").getByTestId("backlog-row-number")).toHaveText("#20");
  await expect(row(page, "I_Y")).toContainText("acme/web");

  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueA()] });
  await harness.runPoll();
  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect(row(page, "I_A")).toBeVisible();

  await openBacklog(page, "/backlog?project=1&state=closed");
  await expect(row(page, "I_A")).toBeVisible(T10);
  await expect(row(page, "I_A")).toContainText("Đóng");
});

test("AC-15 Trạng thái đặc biệt của trang", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setProjectConfigured(false);
  await openBacklog(page);
  await expect(page).toHaveURL(/\/onboarding$/, T10);

  await harness.setProjectConfigured(true);
  await openBacklog(page);
  await expect(page.getByTestId("backlog-not-scanned")).toBeVisible(T10);

  await harness.seedIssues([]);
  await harness.runPoll();
  await openBacklog(page);
  await expect(page.getByTestId("backlog-empty")).toBeVisible(T10);

  await openBacklog(page, "/backlog?project=9");
  const notFound = page.getByTestId("backlog-project-not-found");
  await expect(notFound).toBeVisible(T10);
  await expect(notFound.getByRole("link")).toHaveAttribute("href", "/backlog");
});

test("AC-16 Mục sidebar", async ({ page, harness }) => {
  await seedTranslatedA(harness);
  await openBacklog(page);
  const navBacklog = page.getByTestId("nav-backlog");
  await expect(navBacklog).toBeVisible(T10);
  await expect(navBacklog).toHaveText(/Backlog/);
  await expect(navBacklog).toHaveAttribute("href", "/backlog");
  await expect(navBacklog).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-inbox")).not.toHaveAttribute("aria-current", /.+/);

  await openBacklog(page, "/issues/I_A");
  await expect(page.getByTestId("nav-inbox")).toHaveAttribute("aria-current", "page", T10);
  await expect(page.getByTestId("nav-backlog")).not.toHaveAttribute("aria-current", /.+/);
});
