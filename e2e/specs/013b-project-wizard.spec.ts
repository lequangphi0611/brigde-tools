// @story: 013b
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const P2 = { owner: "fake", number: 2 };
const TITLE_2 = "Bảng thứ hai";
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const STATUS_OPTIONS = ["未着手", "対応中", "完了"];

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
    updatedAt: "2026-11-30T00:00:00Z",
    comments: [],
    ...over,
  };
}
const iOld = () => issue("I_OLD", 30, "古い課題");

async function seedP2(harness: Harness, issues: SeedIssue[] = [iOld()]) {
  await harness.seedBoard({ project: P2, title: TITLE_2, issues, statusOptions: STATUS_OPTIONS });
}

async function inspect(page: Page, url: string) {
  await page.getByTestId("wizard-project-url").fill(url);
  await page.getByTestId("wizard-project-inspect").click();
}

/** Đi hết wizard onboarding bằng gợi ý mặc định cho P2 rồi bấm Thêm. */
async function addP2ViaOnboarding(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  await expect(page.getByTestId("wizard-step-env")).toBeVisible(T10);
  await expect(page.getByTestId("wizard-env-github")).toHaveAttribute("data-state", "ok", T10);
  await page.getByTestId("wizard-next").click();
  await inspect(page, URL_P2);
  await expect(page.getByTestId("wizard-project-summary")).toBeVisible(T10);
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-confirm")).toBeVisible();
  await page.getByTestId("wizard-add").click();
  await expect(page).toHaveURL(/\/backlog$/, T10);
}

test("AC-11 Onboarding: wizard thêm project đầu tiên, lần quét đầu chỉ lấy mốc", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setProjectConfigured(false);
  await seedP2(harness);

  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding/, T10);
  await expect(page.getByRole("heading", { level: 1, name: "Chưa có project nào" })).toBeVisible();
  await expect(page.getByTestId("wizard-step-env")).toBeVisible(T10);

  const gh = page.getByTestId("wizard-env-github");
  await expect(gh).toHaveAttribute("data-state", "ok", T10);
  await expect(gh).toContainText("fake-user");
  await expect(gh).toContainText("ghes.example");
  await expect(page.getByTestId("wizard-env-claude")).toHaveAttribute("data-state", "ok");

  await page.getByTestId("wizard-next").click();
  await expect(page).toHaveURL(/step=project/);
  await inspect(page, URL_P2);
  const summary = page.getByTestId("wizard-project-summary");
  await expect(summary).toBeVisible(T10);
  await expect(summary).toContainText(TITLE_2);
  await expect(summary).toContainText("fake/2");
  await expect(summary).toContainText("acme/web");

  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible();
  await expect(page.getByTestId("wizard-rules-field")).toHaveAttribute("data-value", "Status");
  const opt = (name: string) => page.locator(`[data-testid="wizard-rules-option"][data-option="${name}"]`);
  await expect(opt("完了")).toBeChecked();
  await expect(opt("未着手")).not.toBeChecked();
  await expect(opt("対応中")).not.toBeChecked();

  await page.getByTestId("wizard-next").click();
  const confirm = page.getByTestId("wizard-confirm");
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText(TITLE_2);
  await expect(confirm).toContainText("Status");
  await expect(confirm).toContainText("完了");
  await expect(page.getByTestId("wizard-confirm-baseline-note")).toBeVisible();

  await page.getByTestId("wizard-add").click();
  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(page.getByTestId("backlog-not-scanned")).toBeVisible(T10);

  await harness.runPoll();
  await page.reload();
  await expect(page.getByTestId("backlog-project-title")).toContainText(TITLE_2, T10);
  const row = page.locator('[data-testid="backlog-row"][data-issue-id="I_OLD"]');
  await expect(row).toBeVisible(T10);
  await expect(row).toHaveAttribute("data-loaded", "false");
  await harness.runTranslation();
  expect(await harness.toasts()).toHaveLength(0);

  await page.getByTestId("nav-inbox").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).not.toHaveURL(/onboarding/);
});

test("AC-12 Quy tắc đóng đã chọn được dùng khi poll", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setProjectConfigured(false);
  await seedP2(harness);
  await addP2ViaOnboarding(page);
  await harness.runPoll(); // lấy mốc

  await seedP2(harness, [
    iOld(),
    issue("I_NEW", 31, "新しい課題", { updatedAt: NOW }),
    issue("I_DONE", 32, "完了済み課題", { updatedAt: NOW, status: "完了" }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();

  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.title).toBe("[vi] 新しい課題");
  expect(toasts[0]?.body).toBe(`Issue mới · ${TITLE_2}`);
});

test("AC-13 Bước môi trường khi gh lỗi", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await harness.failGitHub(1, "not_authenticated");

  await page.goto("/onboarding");
  const gh = page.getByTestId("wizard-env-github");
  await expect(gh).toHaveAttribute("data-state", "fail", T10);
  await expect(gh).toContainText("gh auth login --hostname ghes.example");
  await expect(page.getByTestId("wizard-next")).toBeDisabled();

  await page.getByTestId("wizard-env-recheck").click();
  await expect(gh).toHaveAttribute("data-state", "ok", T10);
  await expect(page.getByTestId("wizard-next")).toBeEnabled();
});

test("AC-13 Bước môi trường khi Claude CLI lỗi vẫn đi tiếp được", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await harness.setClaudeCliProbe({ status: "not_runnable", reason: "not_found" });

  await page.goto("/onboarding");
  await expect(page.getByTestId("wizard-env-claude")).toHaveAttribute("data-state", "fail", T10);
  await expect(page.getByTestId("wizard-env-claude-warning")).toBeVisible();
  await expect(page.getByTestId("wizard-next")).toBeEnabled();
  await page.getByTestId("wizard-next").click();
  await expect(page).toHaveURL(/step=project/);
  await expect(page.getByTestId("wizard-step-project")).toBeVisible();
});

test("AC-14 Lỗi ở bước project", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await seedP2(harness);

  await page.goto("/onboarding?step=project");
  await expect(page.getByTestId("wizard-step-project")).toBeVisible(T10);
  const err = page.getByTestId("wizard-project-error");

  await inspect(page, "https://github.com/orgs/fake/projects/2");
  await expect(err).toHaveAttribute("data-error-code", "wrong_host", T10);
  await expect(err).toContainText("ghes.example");

  await inspect(page, "https://ghes.example/acme/web/issues/1");
  await expect(err).toHaveAttribute("data-error-code", "not_project_url", T10);

  await inspect(page, "https://ghes.example/orgs/fake/projects/9");
  await expect(err).toHaveAttribute("data-error-code", "project_not_found", T10);

  await harness.failGitHub(1, "network");
  await inspect(page, URL_P2);
  await expect(err).toHaveAttribute("data-error-code", "github_failed", T10);
  await expect(err).toContainText("Không kết nối được tới máy chủ GitHub");
  await expect(page.getByTestId("wizard-project-url")).toHaveValue(URL_P2);
  await expect(page.getByTestId("wizard-next")).toHaveCount(0);

  await page.getByTestId("wizard-project-inspect").click();
  await expect(page.getByTestId("wizard-project-summary")).toBeVisible(T10);
  await expect(page.getByTestId("wizard-project-error")).toHaveCount(0);
});

test("AC-15 Thêm project khi đã có project; trùng project", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await seedP2(harness);

  await page.clock.setFixedTime(NOW);
  await page.goto("/backlog");
  await page.getByTestId("backlog-add-project").click();
  await expect(page).toHaveURL(/\/projects\/new/, T10);
  await expect(page.getByTestId("add-project-page")).toBeVisible();
  await expect(page.getByTestId("wizard-step-project")).toBeVisible();
  await expect(page.getByTestId("wizard-step-env")).toHaveCount(0);
  await expect(page.getByTestId("nav-backlog")).toHaveAttribute("aria-current", "page");

  await inspect(page, "https://ghes.example/orgs/fake/projects/1");
  const err = page.getByTestId("wizard-project-error");
  await expect(err).toHaveAttribute("data-error-code", "already_tracked", T10);
  await expect(err).toContainText("#1");

  await inspect(page, URL_P2);
  await expect(page.getByTestId("wizard-project-summary")).toBeVisible(T10);
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible();
  await page.getByTestId("wizard-rules-field-none").check();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-confirm")).toBeVisible();
  await page.getByTestId("wizard-add").click();

  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(page.getByTestId("sidebar-project")).toBeVisible(T10);
  await expect(page.getByTestId("sidebar-project")).toHaveAttribute("href", "/projects", T10);
  await page.getByTestId("sidebar-project").click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  const cards = page.getByTestId("project-switch-page").getByTestId("viewing-project-option");
  await expect(cards).toHaveCount(2, T10);
  await expect(cards.nth(0)).toContainText("Fake Project");
  await expect(cards.nth(1)).toContainText("fake/2");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/backlog$/, T10);

  await harness.runPoll();
  await page.reload();
  await expect(page.getByTestId("sidebar-project-name")).toContainText(TITLE_2, T10);
});

test("AC-16 Màn onboarding vẫn có cách thêm bằng file cấu hình", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await page.goto("/onboarding");
  await expect(page.getByTestId("wizard-step-env")).toBeVisible(T10);
  await expect(page.getByTestId("onboarding-config-path")).toBeVisible();
  await expect(page.getByTestId("onboarding-config-sample")).toBeVisible();
  await expect(page.getByTestId("onboarding-restart-hint")).toBeVisible();
  await expect(page.getByTestId("onboarding-status-link")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});
