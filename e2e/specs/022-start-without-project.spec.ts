// @story: 022
import { test, expect } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const tid = (page: Page, id: string) => page.getByTestId(id);

async function gotoPath(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

async function expectInbox(page: Page) {
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(tid(page, "inbox-search-input")).toHaveAttribute("placeholder", /dán link issue/, T10);
  await expect(tid(page, "inbox-empty")).toBeVisible(T10);
}

test("AC-9 Chưa có project: \"/\" chuyển sang màn onboarding", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await gotoPath(page, "/");

  await expect(page).toHaveURL(/\/onboarding$/, T10);
  await expect(tid(page, "onboarding-page")).toBeVisible(T10);
  await expect(page.getByRole("heading", { level: 1, name: "Chưa có project nào" })).toBeVisible();
  await expect(tid(page, "onboarding-config-path")).toHaveText("/fake/data/config.json");
  const sample = tid(page, "onboarding-config-sample");
  await expect(sample).toBeVisible();
  await expect(sample).toContainText('"owner"');
  await expect(sample).toContainText('"ownerType"');
  await expect(sample).toContainText('"number"');
  await expect(tid(page, "onboarding-restart-hint")).toBeVisible();
  await expect(tid(page, "onboarding-restart-hint")).toContainText("pnpm start");
  await expect(tid(page, "inbox-search-input")).toHaveCount(0);
  await expect(tid(page, "inbox-empty")).toHaveCount(0);
  await expect(tid(page, "nav-inbox")).toHaveAttribute("aria-current", "page");
});

test("AC-10 Đã có project: Inbox như cũ, \"/onboarding\" quay về \"/\"", async ({ page, harness }) => {
  void harness;
  await gotoPath(page, "/");
  await expectInbox(page);

  await page.goto("/onboarding");
  await expectInbox(page);
  await expect(tid(page, "onboarding-page")).toHaveCount(0);
});

test("AC-11 Thêm project rồi bấm Inbox thì vào được Inbox (guard hỏi lại server)", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await gotoPath(page, "/onboarding");
  await expect(tid(page, "onboarding-page")).toBeVisible(T10);

  await harness.setProjectConfigured(true);
  await tid(page, "nav-inbox").click();
  await expectInbox(page);
});

test("AC-12 Lỗi đọc trạng thái onboarding không chặn Inbox", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await page.route("**/api/onboarding", (route) => route.abort());
  await gotoPath(page, "/");

  await expectInbox(page);
  await expect(tid(page, "onboarding-page")).toHaveCount(0);
});

test("AC-13 Màn onboarding dẫn tới trang tình trạng", async ({ page, harness }) => {
  await harness.setProjectConfigured(false);
  await gotoPath(page, "/onboarding");
  await expect(tid(page, "onboarding-page")).toBeVisible(T10);

  await tid(page, "onboarding-status-link").click();
  await expect(page).toHaveURL(/\/status$/, T10);
  await expect(tid(page, "status-page")).toBeVisible(T10);
});

test("AC-14 Trang tình trạng khi chưa có project: không cảnh báo poll giả", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.failGitHub(1, "network");
  await harness.runPoll();
  await harness.setProjectConfigured(false);

  const later = "2026-12-02T03:00:00Z";
  await harness.setClock(later);
  await page.clock.setFixedTime(later);
  await page.goto("/status");

  const poll = tid(page, "status-poll");
  await expect(poll).toHaveAttribute("data-state", "idle", T10);
  await expect(tid(page, "status-poll-idle")).toBeVisible();
  await expect(tid(page, "status-poll-idle")).toContainText("Chưa có project");
  await expect(tid(page, "status-poll-overdue")).toHaveCount(0);
  await expect(tid(page, "status-poll-message")).toHaveCount(0);
  await expect(tid(page, "status-poll-result")).toHaveCount(0);
  await expect(tid(page, "nav-status-alert")).toHaveCount(0);

  const btn = tid(page, "status-recheck");
  await expect(btn).toBeEnabled(T10);
  await btn.click();
  await expect(tid(page, "status-github")).toHaveAttribute("data-state", "ok", T10);
});

test("AC-15 Các trang khác vẫn mở được khi chưa có project", async ({ page, harness }) => {
  const title = "ログイン画面が崩れる";
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([
    {
      nodeId: "I_A",
      repo: "acme/web",
      number: 12,
      url: "https://ghes.example/acme/web/issues/12",
      title,
      body: "ログイン後に画面が白くなります。",
      assignees: [],
      updatedAt: NOW,
      comments: [],
    },
  ]);
  await harness.runPoll();
  await harness.runTranslation();
  await harness.setProjectConfigured(false);

  await gotoPath(page, "/issues/I_A");
  await expect(page).toHaveURL(/\/issues\/I_A$/);
  await expect(tid(page, "issue-title-vi")).toHaveText(`[vi] ${title}`, T10);

  await page.goto("/queue");
  await expect(tid(page, "queue-page")).toBeVisible(T10);
  await expect(page).toHaveURL(/\/queue$/);
});
