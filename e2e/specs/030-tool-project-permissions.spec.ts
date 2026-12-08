// @story: 030
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { BrowserContext, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const TITLE_A = "ログイン画面が崩れる";

const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const MEMBER_NEW_PASSWORD = "mat-khau-moi-dn-12";

const TRANSLATOR_ALL = [{ tool: "translator", projects: ["org:fake/1"] }];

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
const issueA = () => issue("I_A", "acme/web", 12, TITLE_A);
const issueY = () => issue("I_Y", "acme/web", 20, "二枚目の課題Y", { updatedAt: "2026-12-01T02:30:00Z" });

const rowIds = (page: Page) => page.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));

/** BASELINE rỗng rồi phát hiện issue I_A; có dịch hay không tuỳ `translate`. */
async function seedIssueA(harness: Harness, translate = false) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA()]);
  await harness.runPoll();
  if (translate) await harness.runTranslation();
}

/** Hai project: A trên fake/1, Y trên fake/2. */
async function twoProjects(harness: Harness) {
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [issueA()] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueY()] });
  await harness.runPoll();
}

/** Tạo member; `tools` undefined = chưa gọi setAccess. */
async function createMember(harness: Harness, tools?: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  if (tools) await harness.setAccess(MEMBER, tools);
}

/** Thay phiên admin mặc định trong context bằng phiên của member. */
async function actAsMember(harness: Harness, context: BrowserContext, baseURL: string) {
  const session = await harness.createSession(MEMBER);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

async function login(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

const inboxHeading = (page: Page) => page.getByRole("heading", { name: "Inbox", exact: true });

test("AC-14 Member có translator đăng nhập thấy translator", async ({ page, context, harness }) => {
  await seedIssueA(harness);
  await createMember(harness, TRANSLATOR_ALL);
  await context.clearCookies();

  await page.goto("/login");
  await login(page, MEMBER, MEMBER_PASSWORD);

  await expect(page).toHaveURL(/\/$/, T10);
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A"]);
  await expect(page.getByTestId("nav-inbox")).toBeVisible(T10);
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER);

  await page.getByTestId("sidebar-account").click();
  await expect(page).toHaveURL(/\/account$/, T10);
  await expect(page.getByTestId("account-role")).toContainText("Thành viên", T10);
});

test("AC-15 Member không có tool nào", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, []);
  await actAsMember(harness, context, baseURL!);

  await page.goto("/");
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toContainText("Tài khoản của bạn chưa được cấp tool nào. Liên hệ admin để được cấp quyền.");
  await expect(page).toHaveURL(/\/$/);

  for (const id of ["nav-inbox", "nav-backlog", "nav-queue", "nav-status", "bell", "sidebar-project"]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER);
  await expect(page.getByTestId("sidebar-account")).toBeVisible();
  await expect(page.getByTestId("sidebar-logout")).toBeVisible();

  await page.getByTestId("sidebar-account").click();
  await expect(page).toHaveURL(/\/account$/, T10);
  await expect(page.getByTestId("account-page")).toBeVisible(T10);

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
});

test("AC-16 Member không có tool mở thẳng URL của translator", async ({ page, context, baseURL, harness }) => {
  await seedIssueA(harness, true);
  await createMember(harness, []);
  await actAsMember(harness, context, baseURL!);

  for (const path of ["/issues/I_A", "/backlog", "/queue", "/status", "/onboarding", "/projects/new"]) {
    await page.goto(path);
    await expect(page.getByTestId("no-access-page"), path).toBeVisible(T10);
    expect(new URL(page.url()).pathname, path).toBe(path);
    await expect(page.getByText(TITLE_A), path).toHaveCount(0);
    await expect(page.getByTestId("issue-page"), path).toHaveCount(0);
  }
});

test("AC-17 Quyền bị thu hồi khi trang đang mở", async ({ page, context, baseURL, harness }) => {
  await seedIssueA(harness);
  await createMember(harness, TRANSLATOR_ALL);
  await actAsMember(harness, context, baseURL!);

  await page.goto("/");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A"]);

  await harness.setAccess(MEMBER, []);

  // Lần làm mới kế tiếp (≤ 10 giây).
  await expect(page.getByTestId("no-access-page")).toBeVisible(T15);
  await expect(page.getByTestId("issue-row")).toHaveCount(0);
  await expect(page.getByTestId("nav-inbox")).toHaveCount(0);
  await expect(page.getByTestId("sidebar-user")).toContainText(MEMBER);
});

test("AC-18 Được cấp quyền thì thấy sau khi tải lại", async ({ page, context, baseURL, harness }) => {
  await seedIssueA(harness);
  await createMember(harness, []);
  await actAsMember(harness, context, baseURL!);

  await page.goto("/");
  await expect(page.getByTestId("no-access-page")).toBeVisible(T10);

  await harness.setAccess(MEMBER, TRANSLATOR_ALL);
  await page.reload();

  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect(page.getByTestId("nav-inbox")).toBeVisible(T10);
  await expect(page.getByTestId("no-access-page")).toHaveCount(0);
});

test("AC-19 Member không gọi được route ghi, chưa đọc của admin không đổi", async ({ page, browser, baseURL, harness }) => {
  await seedIssueA(harness, true);
  await createMember(harness, TRANSLATOR_ALL);
  const session = await harness.createSession(MEMBER);
  const memberContext = await browser.newContext({ baseURL: baseURL!, timezoneId: "Asia/Ho_Chi_Minh" });
  try {
    await memberContext.addCookies([{ name: session.cookieName, value: session.token, url: baseURL! }]);
    const memberPage = await memberContext.newPage();
    await memberPage.goto("/");
    await expect(inboxHeading(memberPage)).toBeVisible(T10);

    for (const path of ["/api/issues/I_A/read", "/api/queue/pause", "/api/issues/I_A/translate-now"]) {
      const res = await memberPage.request.post(path, { data: {} });
      expect(res.status(), path).toBe(403);
      expect(await res.json(), path).toEqual({ error: "forbidden" });
    }
  } finally {
    await memberContext.close();
  }

  // Context của admin (page mặc định).
  await page.goto("/");
  await expect(page.getByTestId("bell-count")).toHaveText("1", T10);
  await page.goto("/queue");
  await expect(page.getByTestId("queue-pause")).toBeVisible(T10);
  await expect(page.getByTestId("queue-paused")).toHaveCount(0);
});

test("AC-20 Member tự làm thiết lập riêng (self)", async ({ page, context, baseURL, harness }) => {
  await twoProjects(harness);
  await createMember(harness, TRANSLATOR_ALL);
  await actAsMember(harness, context, baseURL!);

  await page.goto("/");
  await expect(inboxHeading(page)).toBeVisible(T10);

  const ok = await page.request.put("/api/viewing-project", { data: { project: 1 } });
  expect(ok.status()).toBe(200);
  const denied = await page.request.put("/api/viewing-project", { data: { project: 2 } });
  expect(denied.status()).toBe(404);
  expect(await denied.json()).toEqual({ error: "project_not_found" });

  await page.getByTestId("sidebar-account").click();
  await expect(page).toHaveURL(/\/account$/, T10);
  await page.getByTestId("account-current-password").fill(MEMBER_PASSWORD);
  await page.getByTestId("account-new-password").fill(MEMBER_NEW_PASSWORD);
  await page.getByTestId("account-new-password-confirm").fill(MEMBER_NEW_PASSWORD);
  await page.getByTestId("account-password-submit").click();
  await expect(page.getByTestId("account-password-done")).toBeVisible(T10);

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  await login(page, MEMBER, MEMBER_NEW_PASSWORD);
  await expect(page).toHaveURL(/\/$/, T10);
});
