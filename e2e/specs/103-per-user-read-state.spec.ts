// @story: 103
import { test, expect, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
/** Bản dịch "sau mốc": tài khoản tạo lúc NOW, phát hiện + dịch lúc NOW + 1 phút. */
const NOW_1 = "2026-12-01T03:01:00Z";
const NOW_2 = "2026-12-01T03:02:00Z";
const NOW_3 = "2026-12-01T03:03:00Z";
const T10 = { timeout: 10_000 };
const OBSERVE_MS = 7_000;
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const TITLE_A = "ログイン画面が崩れる";
const TITLE_B = "新しい課題B";
const TITLE_Y = "二枚目の課題Y";
const TITLE_Z = "三枚目の課題Z";

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const ADMIN_2 = "quan-tri-2";
const ADMIN_2_PASSWORD = "mat-khau-quan-tri-2-a";
const ONLY_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];
const ONLY_P2 = [{ tool: "translator", projects: ["org:fake/2"] }];
const BOTH = [{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }];

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function comment(nodeId: string, body: string, createdAt: string, author: string | null): SeedComment {
  return { nodeId, author, body, createdAt, updatedAt: createdAt };
}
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
const issueA = (over: Partial<SeedIssue> = {}) => issue("I_A", 12, TITLE_A, over);
const issueB = () => issue("I_B", 13, TITLE_B, { updatedAt: "2026-12-01T02:30:00Z" });
const issueY = () => issue("I_Y", 20, TITLE_Y, { updatedAt: "2026-12-01T02:30:00Z" });
const issueZ = () => issue("I_Z", 21, TITLE_Z, { updatedAt: NOW_2 });

/** Member B2: chỉ board "Bảng thứ hai" (org:fake/2). Tạo ở giờ hiện tại của đồng hồ harness. */
async function createMember(harness: Harness, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username: MEMBER, password: MEMBER_PASSWORD, role: "member" });
  await harness.setAccess(MEMBER, tools);
}

/**
 * Hai board (P1 "Fake Project" có I_A, P2 "Bảng thứ hai" có I_Y): `accounts` chạy lúc NOW (tài khoản tạo trước bản dịch),
 * BASELINE rỗng lúc NOW, rồi phát hiện + dịch lúc NOW + 1 phút (bản dịch sau mốc của các tài khoản đó).
 */
async function twoBoardsAfter(harness: Harness, accounts: () => Promise<void>) {
  await harness.setClock(NOW);
  await accounts();
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
  await harness.setClock(NOW_1);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [issueA()] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueY()] });
  await harness.runPoll();
  await harness.runTranslation();
}
/** Dữ liệu của AC-11: member B2 tạo lúc NOW; hai board dịch lúc NOW + 1 phút (fake-user chuông 2, B2 chuông 1). */
const memberB2Setup = (harness: Harness) => twoBoardsAfter(harness, () => createMember(harness, ONLY_P2));

/** Browser context riêng (một "trình duyệt" khác) đã đăng nhập bằng phiên của `username`. */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

/** Chạy `body` với một trang đã đăng nhập là `username` (context riêng) rồi đóng context. */
async function asUser(
  harness: Harness,
  browser: Browser,
  baseURL: string | undefined,
  username: string,
  body: (page: Page, ctx: BrowserContext) => Promise<void>,
) {
  const ctx = await contextAs(harness, browser, baseURL!, username);
  try {
    await body(await ctx.newPage(), ctx);
  } finally {
    await ctx.close();
  }
}

const bell = (page: Page) => page.getByTestId("bell");
const bellCount = (page: Page) => page.getByTestId("bell-count");
const bellPanel = (page: Page) => page.getByTestId("bell-panel");
const bellItems = (page: Page) => page.getByTestId("bell-item");
const rowOf = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const unreadMark = (page: Page, id: string) => rowOf(page, id).getByTestId("issue-row-unread");
const panel = (page: Page) => page.getByTestId("issue-panel");
const cardOf = (page: Page, label: string): Locator =>
  page.getByTestId("project-switch-page").getByTestId("viewing-project-option").filter({ hasText: label });

/** Mở panel chuông (nếu đang đóng) và chờ dữ liệu tải xong. */
async function openBell(page: Page) {
  await expect(bell(page)).toBeVisible(T10);
  if (await bellPanel(page).isHidden()) await bell(page).click();
  await expect(bellPanel(page)).toBeVisible();
  await expect(page.getByTestId("bell-loading")).toHaveCount(0, T10);
}
async function closeBell(page: Page) {
  if (await bellPanel(page).isVisible()) await bell(page).press("Escape");
  await expect(bellPanel(page)).toBeHidden();
}

/** Chờ đủ cửa sổ quan sát trong trang (không dùng waitForTimeout). */
async function observe(page: Page, ms = OBSERVE_MS) {
  await page.evaluate((n) => new Promise<void>((resolve) => setTimeout(resolve, n)), ms);
}

const hasConnection = async (harness: Harness, username: string) =>
  (await harness.pushConnections()).some((c) => c.username === username);

/**
 * Mở một luồng `/api/events` bằng EventSource trong trang (cùng cookie phiên) và ghi lại mọi message `change` (như 052).
 * Trang ở cùng origin nhưng không phải trang app (`/api/health`) để không lẫn với SharedWorker.
 */
async function openRecorder(ctx: BrowserContext): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto("/api/health");
  await page.evaluate(() => {
    const w = window as unknown as { __push: string[]; __open: boolean };
    w.__push = [];
    w.__open = false;
    const es = new EventSource("/api/events");
    es.onopen = () => {
      w.__open = true;
    };
    es.addEventListener("change", (e) => w.__push.push((e as MessageEvent<string>).data));
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __open: boolean }).__open), T10).toBe(true);
  return page;
}
const recordedCount = (rec: Page): Promise<number> =>
  rec.evaluate(() => (window as unknown as { __push: string[] }).__push.length);
/** Các chủ đề recorder nhận được từ message thứ `from` trở đi. */
async function topicsSince(rec: Page, from: number): Promise<string[]> {
  const messages = await rec.evaluate((n) => (window as unknown as { __push: string[] }).__push.slice(n), from);
  const topics = new Set<string>();
  for (const data of messages) for (const t of (JSON.parse(data) as { topics: string[] }).topics) topics.add(t);
  return [...topics].sort();
}

test("AC-10 Hai admin đọc độc lập", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await harness.createAccount({ username: ADMIN_2, password: ADMIN_2_PASSWORD, role: "admin" });
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.setClock(NOW_1);
  await harness.seedIssues([issueA(), issueB()]);
  await harness.runPoll();
  await harness.runTranslation();

  // fake-user (context mặc định) mở "/" rồi mở trang I_A: I_A đã đọc với riêng fake-user.
  await page.goto("/");
  await expect(bellCount(page)).toHaveText("2", T10);
  await page.goto("/issues/I_A");
  await expect(page.getByTestId("issue-title-vi")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("1", T10);

  await asUser(harness, browser, baseURL, ADMIN_2, async (a2) => {
    await a2.goto("/");
    await expect(rowOf(a2, "I_A")).toBeVisible(T10);
    await expect(bellCount(a2)).toHaveText("2", T10);
    await expect(unreadMark(a2, "I_A")).toBeVisible(T10);

    await openBell(a2);
    await a2.getByTestId("bell-mark-all-read").click();
    await expect(bellCount(a2)).toHaveCount(0, T10);
    await expect(a2.getByTestId("bell-empty")).toBeVisible(T10);
  });

  await page.goto("/");
  await expect(rowOf(page, "I_B")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("1", T10);
  await expect(unreadMark(page, "I_B")).toBeVisible(T10);
  await expect(unreadMark(page, "I_A")).toHaveCount(0);
});

test("AC-11 Member có chuông, đọc/chưa đọc của riêng mình", async ({ page, browser, baseURL, harness }) => {
  await memberB2Setup(harness);

  await page.goto("/");
  await expect(bellCount(page)).toHaveText("2", T10);

  await asUser(harness, browser, baseURL, MEMBER, async (m) => {
    await m.goto("/");
    await expect(rowOf(m, "I_Y")).toBeVisible(T10);
    await expect(bellCount(m)).toHaveText("1", T10);
    await openBell(m);
    await expect(bellItems(m)).toHaveCount(1, T10);
    await expect(bellItems(m).first()).toHaveAttribute("data-issue-id", "I_Y");
    await expect(bellItems(m).first()).toContainText(TITLE_2);
    await closeBell(m);

    await expect(unreadMark(m, "I_Y")).toBeVisible(T10);
    await expect(rowOf(m, "I_Y").getByTestId("issue-row-mark-read")).toBeVisible();
    await expect(m.getByTestId("open-issue-url")).toHaveCount(0);

    await rowOf(m, "I_Y").getByTestId("issue-row-mark-read").click();
    await expect(bellCount(m)).toHaveCount(0, T10);
    await expect(unreadMark(m, "I_Y")).toHaveCount(0, T10);

    // Thao tác của member không đổi chuông của fake-user.
    await page.reload();
    await expect(rowOf(page, "I_A")).toBeVisible(T10);
    await expect(bellCount(page)).toHaveText("2", T10);

    await m.goto("/issues/I_Y");
    await expect(m.getByTestId("issue-title-vi")).toBeVisible(T10);
    await m.getByTestId("issue-mark-unread").click();
    await expect(bellCount(m)).toHaveText("1", T10);
    await observe(m);
    await expect(bellCount(m)).toHaveText("1");
    await expect(m.getByTestId("issue-mark-read")).toBeVisible();

    await m.goto("/projects");
    await expect(cardOf(m, TITLE_2).getByTestId("viewing-project-unread")).toHaveText("1", T10);
  });

  await page.goto("/");
  await expect(rowOf(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);
  await page.goto("/projects");
  await expect(cardOf(page, TITLE_1).getByTestId("viewing-project-unread")).toHaveText("1", T10);
  await expect(cardOf(page, TITLE_2).getByTestId("viewing-project-unread")).toHaveText("1", T10);
});

test("AC-12 Member mở issue là đã đọc với riêng member", async ({ page, browser, baseURL, harness }) => {
  await memberB2Setup(harness);

  await asUser(harness, browser, baseURL, MEMBER, async (m) => {
    const readPuts: string[] = [];
    const forbidden: string[] = [];
    m.on("request", (r) => {
      if (r.method() === "PUT" && new URL(r.url()).pathname === "/api/issues/I_Y/read") readPuts.push(r.url());
    });
    m.on("response", (res) => {
      if (res.status() === 403) forbidden.push(new URL(res.url()).pathname);
    });

    await m.goto("/");
    await expect(rowOf(m, "I_Y")).toBeVisible(T10);
    await expect(bellCount(m)).toHaveText("1", T10);

    await rowOf(m, "I_Y").locator("a").first().click();
    await expect(panel(m)).toBeVisible(T10);
    await expect(panel(m).getByTestId("issue-title-vi")).toBeVisible(T10);
    await expect(bellCount(m)).toHaveCount(0, T10);
    await expect.poll(() => readPuts.length, T10).toBeGreaterThanOrEqual(1);
    expect(forbidden).toEqual([]);
  });

  await page.goto("/");
  await expect(rowOf(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);
});

test("AC-13 Mốc bắt đầu và bản dịch comment của chính mình", async ({ page, browser, baseURL, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll(); // BASELINE
  await harness.seedIssues([issueA()]);
  await harness.runPoll();
  await harness.runTranslation(); // I_A dịch lúc NOW
  await harness.setClock(NOW_1);
  await createMember(harness, ONLY_P1); // mốc của member: NOW + 1 phút

  const memberComment = comment("C_M", "自分で書いたコメントです。", NOW_2, MEMBER);
  await asUser(harness, browser, baseURL, MEMBER, async (m) => {
    await m.goto("/");
    await expect(rowOf(m, "I_A")).toBeVisible(T10);
    await openBell(m);
    await expect(m.getByTestId("bell-empty")).toBeVisible(T10);
    await closeBell(m);
    await expect(bellCount(m)).toHaveCount(0);
    await expect(unreadMark(m, "I_A")).toHaveCount(0);

    await harness.setClock(NOW_2);
    await harness.seedIssues([issueA({ updatedAt: NOW_2, comments: [memberComment] })]);
    await harness.runPoll();
    await harness.runTranslation();

    await expect(bellCount(m)).toHaveText("1", T10);
    await expect(unreadMark(m, "I_A")).toBeVisible(T10);
  });

  // fake-user: đọc I_A, rồi comment mới do chính fake-user viết được dịch → I_A chưa đọc lại với fake-user.
  await page.goto("/");
  await expect(unreadMark(page, "I_A")).toBeVisible(T10);
  await rowOf(page, "I_A").getByTestId("issue-row-mark-read").click();
  await expect(unreadMark(page, "I_A")).toHaveCount(0, T10);
  await expect(bellCount(page)).toHaveCount(0, T10);

  await harness.setClock(NOW_3);
  await harness.seedIssues([
    issueA({ updatedAt: NOW_3, comments: [memberComment, comment("C_F", "管理者のコメントです。", NOW_3, ADMIN)] }),
  ]);
  await harness.runPoll();
  await harness.runTranslation();
  await expect(bellCount(page)).toHaveText("1", T10);
  await expect(unreadMark(page, "I_A")).toBeVisible(T10);
});

test("AC-14 Phạm vi tính lúc đọc", async ({ page, browser, baseURL, harness }) => {
  await memberB2Setup(harness);

  await asUser(harness, browser, baseURL, MEMBER, async (m) => {
    await m.goto("/");
    await expect(rowOf(m, "I_Y")).toBeVisible(T10);
    await expect(bellCount(m)).toHaveText("1", T10);
    await openBell(m);
    await m.getByTestId("bell-mark-all-read").click();
    await expect(bellCount(m)).toHaveCount(0, T10);
    await expect(m.getByTestId("bell-empty")).toBeVisible(T10);

    await harness.setAccess(MEMBER, BOTH);
    await expect(bellCount(m)).toHaveText("1", T10);
    await openBell(m);
    await expect(bellItems(m)).toHaveCount(1, T10);
    await expect(bellItems(m).first()).toHaveAttribute("data-issue-id", "I_A");
  });

  await page.goto("/");
  await expect(rowOf(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("2", T10);
});

test("AC-15 Tín hiệu có đích người", async ({ context, browser, baseURL, harness }) => {
  await memberB2Setup(harness);
  const rec = await openRecorder(context); // recorder của fake-user, mở trước thao tác

  await asUser(harness, browser, baseURL, MEMBER, async (tab1, mCtx) => {
    await tab1.goto("/");
    const tab2 = await mCtx.newPage();
    await tab2.goto("/");
    for (const t of [tab1, tab2]) {
      await expect(rowOf(t, "I_Y")).toBeVisible(T10);
      await expect(bellCount(t)).toHaveText("1", T10);
    }
    await expect.poll(() => hasConnection(harness, MEMBER), T10).toBe(true);

    const before = await recordedCount(rec);
    await tab1.bringToFront();
    await rowOf(tab1, "I_Y").getByTestId("issue-row-mark-read").click();
    await tab2.bringToFront();
    await expect(bellCount(tab2)).toHaveCount(0, T10);
    await expect(unreadMark(tab2, "I_Y")).toHaveCount(0, T10);
    await observe(rec, 3_000);
    expect(await topicsSince(rec, before)).not.toContain("translator.unread");

    // Bản dịch mới trên board của member: chuông member cập nhật không cần tải lại.
    const beforeZ = await recordedCount(rec);
    await harness.setClock(NOW_2);
    await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueY(), issueZ()] });
    await harness.runPoll();
    await harness.runTranslation();
    for (const t of [tab1, tab2]) {
      await t.bringToFront();
      await expect(bellCount(t)).toHaveText("1", T10);
    }
    await openBell(tab2);
    await expect(bellItems(tab2)).toHaveCount(1, T10);
    await expect(bellItems(tab2).first()).toHaveAttribute("data-issue-id", "I_Z");
    // Đối chứng: tín hiệu không đích của bản dịch mới vẫn tới admin.
    await expect.poll(() => topicsSince(rec, beforeZ), T10).toContain("translator.unread");
  });
});
