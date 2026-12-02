// @story: 013a
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const LATER = "2026-12-01T03:10:00Z";
const T10 = { timeout: 10_000 };
const BASE = "http://localhost:4317";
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

const tid = (page: Page, id: string) => page.getByTestId(id);

async function openStatus(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/status");
}

/** Hai project, cả hai board rỗng, đã lấy mốc. */
async function twoProjectsBaselined(harness: Harness, over: { closed1?: string[] } = {}) {
  await harness.setClock(NOW);
  await harness.setProjects([
    { ...P1, statusField: "Status", closedStatuses: over.closed1 ?? [] },
    { ...P2 },
  ]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [], statusOptions: ["Doing", "Done"] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [], statusOptions: ["Doing", "Done"] });
  await harness.runPoll();
}

test("AC-18 Issue mới trên hai board chỉ báo một lần, dòng 2 là tên project gốc", async ({ page, harness }) => {
  await twoProjectsBaselined(harness);
  const x = issue("I_X", 20, "新しい課題");
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [x] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [x] });
  await harness.runPoll();
  await harness.runTranslation();

  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.title).toBe("[vi] 新しい課題");
  expect(toasts[0]?.body).toBe("Issue mới · Fake Project");
  expect(toasts[0]?.openUrl).toBe(`${BASE}/issues/I_X`);

  await harness.runPoll();
  await harness.runTranslation();
  expect(await harness.toasts()).toHaveLength(1);

  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_X"]')).toHaveCount(1, T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(1);
});

test("AC-19 Thêm project thứ hai chỉ lấy mốc, issue mới sau đó báo tên project đó", async ({ page, harness }) => {
  const a = issue("I_A", 12, "ログイン画面が崩れる");
  const old = issue("I_OLD", 13, "以前からある課題");
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE fake/1
  await harness.seedIssues([a]);
  await harness.runPoll();
  await harness.runTranslation();
  expect(await harness.toasts()).toHaveLength(1);

  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [a, old] });
  await harness.setProjects([P1, P2]);
  await harness.runPoll();
  await harness.runTranslation();
  expect(await harness.toasts()).toHaveLength(1);

  await page.clock.setFixedTime(NOW);
  await page.goto("/");
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_A"]')).toBeVisible(T10);
  await expect(page.locator('[data-testid="issue-row"][data-issue-id="I_OLD"]')).toHaveCount(0);

  const fresh = issue("I_NEW", 14, "新しい課題");
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [a, old, fresh] });
  await harness.runPoll();
  await harness.runTranslation();
  const toasts = await harness.toasts();
  expect(toasts).toHaveLength(2);
  expect(toasts[1]?.title).toBe("[vi] 新しい課題");
  expect(toasts[1]?.body).toBe("Issue mới · Bảng thứ hai");
});

test("AC-20 Đóng ở một board, mở ở board kia: comment mới vẫn được dịch", async ({ page, harness }) => {
  await twoProjectsBaselined(harness, { closed1: ["Done"] });
  const x = issue("I_X", 20, "状態が分かれる課題");
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [x] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [x] });
  await harness.runPoll();
  await harness.runTranslation();

  const withComment = issue("I_X", 20, "状態が分かれる課題", {
    updatedAt: LATER,
    comments: [{ nodeId: "C_1", author: "tanaka", body: "追加のコメント", createdAt: LATER, updatedAt: LATER }],
  });
  await harness.setClock(LATER);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [{ ...withComment, status: "Done" }] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [{ ...withComment, status: "Doing" }] });
  await harness.runPoll();
  await harness.runTranslation();

  await page.clock.setFixedTime(LATER);
  await page.goto("/issues/I_X");
  await expect(page.locator('[data-testid="content"][data-kind="comment"]').getByTestId("content-vi")).toContainText("[vi] 追加のコメント", T10);
  await expect(page.getByTestId("issue-closed")).toHaveCount(0);
});

test("AC-21 /status liệt kê từng project khi có từ 2 project", async ({ page, harness }) => {
  await twoProjectsBaselined(harness);
  await harness.failGitHub(1, "network");
  await harness.runPoll(); // scan đầu là fake/1
  await openStatus(page);

  await expect(tid(page, "status-poll")).toHaveAttribute("data-state", "fail", T10);
  await expect(tid(page, "status-poll-reason")).toContainText("github:network");
  await expect(tid(page, "status-poll-projects")).toBeVisible(T10);
  const rows = page.getByTestId("status-poll-project");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-seq", "1");
  await expect(rows.nth(0)).toContainText(TITLE_1);
  await expect(rows.nth(0).getByTestId("status-poll-project-result")).toHaveAttribute("data-result", "FAIL");
  await expect(rows.nth(1)).toHaveAttribute("data-seq", "2");
  await expect(rows.nth(1)).toContainText(TITLE_2);
  await expect(rows.nth(1).getByTestId("status-poll-project-result")).toHaveAttribute("data-result", "OK");
});

test("AC-22 Một project thì khối Poll như 009", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await openStatus(page);
  await expect(tid(page, "status-poll-result")).toHaveAttribute("data-result", "BASELINE", T10);
  await expect(tid(page, "status-poll-projects")).toHaveCount(0);
});
