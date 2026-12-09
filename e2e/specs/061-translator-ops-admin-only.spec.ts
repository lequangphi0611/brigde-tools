// @story: 061
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const TITLE_A = "ログイン画面が崩れる";
const OBSERVE_MS = 7_000;

const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const TRANSLATOR_ALL = [{ tool: "translator", projects: ["org:fake/1"] }];

const OPS_PATHS = new Set(["/api/queue", "/api/status", "/api/status/summary"]);

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function issueA(): SeedIssue {
  return {
    nodeId: "I_A",
    repo: "acme/web",
    number: 12,
    url: "https://ghes.example/acme/web/issues/12",
    title: TITLE_A,
    body: `${TITLE_A}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
  };
}

/** Issue I_A đã được phát hiện và nằm trong hàng đợi dịch (chưa dịch). */
async function seedQueuedIssue(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA()]);
  await harness.runPoll();
}

/** Tình trạng có vấn đề (GitHub lỗi một chu kỳ poll) và hàng đợi đang tạm dừng (phiên admin trong context). */
async function opsAlertAndPaused(page: Page, harness: Harness) {
  await seedQueuedIssue(harness);
  await harness.failGitHub(1, "network");
  await harness.runPoll();
  const res = await page.request.post("/api/queue/pause", { data: {} });
  expect(res.ok()).toBe(true);
}

async function createMember(harness: Harness, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, tools);
}

async function actAsMember(harness: Harness, context: BrowserContext, baseURL: string) {
  const session = await harness.createSession(MEMBER);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

/** Ghi lại pathname của mọi request tới API vận hành. */
function trackOpsRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (req) => {
    const p = new URL(req.url()).pathname;
    if (OPS_PATHS.has(p)) seen.push(p);
  });
  return seen;
}

/** Chờ đủ cửa sổ quan sát trong trang (không dùng waitForTimeout). */
async function observe(page: Page) {
  await page.evaluate((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)), OBSERVE_MS);
}

const inboxHeading = (page: Page) => page.getByRole("heading", { name: "Inbox", exact: true });

test("AC-7 Sidebar của member không có Hàng đợi, Tình trạng và không gọi API vận hành", async ({ page, context, baseURL, harness }) => {
  await opsAlertAndPaused(page, harness);

  // Đối chứng: admin thấy huy hiệu trong cùng trạng thái.
  await page.goto("/");
  await expect(page.getByTestId("nav-status-alert")).toBeVisible(T10);
  await expect(page.getByTestId("nav-queue-paused")).toBeVisible(T10);

  await createMember(harness, TRANSLATOR_ALL);
  await actAsMember(harness, context, baseURL!);

  const seen = trackOpsRequests(page);
  await page.goto("/");
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect(page.getByTestId("nav-inbox")).toBeVisible(T10);
  await expect(page.getByTestId("nav-backlog")).toBeVisible(T10);
  for (const id of ["nav-queue", "nav-status", "nav-status-alert", "nav-queue-paused"]) {
    await expect(page.getByTestId(id), id).toHaveCount(0);
  }

  await observe(page);
  expect(seen).toEqual([]);
  for (const id of ["nav-queue", "nav-status", "nav-status-alert", "nav-queue-paused"]) {
    await expect(page.getByTestId(id), id).toHaveCount(0);
  }
});

test("AC-8 Sidebar của admin không đổi", async ({ page, harness }) => {
  await opsAlertAndPaused(page, harness);

  await page.goto("/");
  await expect(inboxHeading(page)).toBeVisible(T10);
  const ids = ["nav-inbox", "nav-backlog", "nav-queue", "nav-status"];
  for (const id of ids) await expect(page.getByTestId(id), id).toBeVisible(T10);
  await expect(page.getByTestId("nav-status-alert")).toBeVisible(T10);
  await expect(page.getByTestId("nav-queue-paused")).toBeVisible(T10);

  const order = await page
    .locator(ids.map((id) => `[data-testid="${id}"]`).join(", "))
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(order).toEqual(ids);
});

test("AC-9 Member mở thẳng /queue, /status", async ({ page, context, baseURL, harness }) => {
  await seedQueuedIssue(harness);
  await createMember(harness, TRANSLATOR_ALL);
  await actAsMember(harness, context, baseURL!);

  const seen = trackOpsRequests(page);
  for (const path of ["/queue", "/status", "/queue?issue=I_A"]) {
    await page.goto(path);
    const noAccess = page.getByTestId("no-access-page");
    await expect(noAccess, path).toBeVisible(T10);
    await expect(noAccess, path).toHaveAttribute("data-reason", "admin");
    await expect(noAccess, path).toHaveAttribute("data-tool", "translator");
    await expect(noAccess, path).toContainText("Không có quyền truy cập");
    await expect(noAccess, path).toContainText("Trang này chỉ dành cho admin. Liên hệ admin nếu bạn cần xem.");
    await expect(noAccess, path).toContainText("Các trang khác của Issue Translator vẫn dùng bình thường.");
    await expect(page.getByTestId("no-access-account"), path).toBeVisible();
    expect(page.url().endsWith(path), path).toBe(true);
    await expect(page.getByTestId("queue-page"), path).toHaveCount(0);
    await expect(page.getByTestId("status-page"), path).toHaveCount(0);
    await expect(page.getByText(TITLE_A), path).toHaveCount(0);
    await expect(page.getByTestId("nav-inbox"), path).toBeVisible();
  }

  await observe(page);
  expect(seen).toEqual([]);

  await page.getByTestId("nav-inbox").click();
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect(page.getByTestId("no-access-page")).toHaveCount(0);
});

test("AC-10 Thứ tự guard: không có tool thì vẫn là trang thiếu tool", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, []);
  await actAsMember(harness, context, baseURL!);

  for (const path of ["/queue", "/status"]) {
    await page.goto(path);
    const noAccess = page.getByTestId("no-access-page");
    await expect(noAccess, path).toBeVisible(T10);
    await expect(noAccess, path).toHaveAttribute("data-reason", /^(no-tools|tool)$/);
    await expect(noAccess, path).not.toHaveAttribute("data-reason", "admin");
  }
});
