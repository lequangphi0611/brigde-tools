// @story: 052
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page, PlaywrightWorkerArgs } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const TITLE_A = "ログイン画面が崩れる";
const TITLE_B = "新しい課題B";
const TITLE_X = "新しい課題X";
const TITLE_Y = "二枚目の課題Y";

const ADMIN = "fake-user";
const MEMBER = "dong-nghiep";
const MEMBER_PASSWORD = "mat-khau-dong-nghiep-1";
const OTHER = "khong-tool";
const OTHER_PASSWORD = "mat-khau-khong-tool-1";
const TEMP = "mat-khau-tam-thoi-1";

const TRANSLATOR_P1 = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Chủ đề hợp lệ của bảng D-2. */
const KNOWN_TOPICS = [
  "translator.issues",
  "translator.projects",
  "translator.unread",
  "translator.queue",
  "translator.status",
  "admin.members",
  "admin.invites",
  "app.session",
];

type Playwright = PlaywrightWorkerArgs["playwright"];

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
const issueB = (over: Partial<SeedIssue> = {}) => issue("I_B", 13, TITLE_B, { updatedAt: "2026-12-01T02:30:00Z", ...over });
const issueX = () => issue("I_X", 4242, TITLE_X);
const issueY = () => issue("I_Y", 20, TITLE_Y, { updatedAt: "2026-12-01T02:30:00Z" });

/** Một project: BASELINE rỗng rồi phát hiện `issues`, dịch xong. */
async function seedTranslated(harness: Harness, issues: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues(issues);
  await harness.runPoll();
  await harness.runTranslation();
}

/** Hai board (P1 "Fake Project", P2 "Bảng thứ hai"): BASELINE rồi phát hiện; dịch xong. */
async function twoBoards(harness: Harness, p1: SeedIssue[], p2: SeedIssue[]) {
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: p1 });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: p2 });
  await harness.runPoll();
  await harness.runTranslation();
}

async function createMember(harness: Harness, username: string, password: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password, role: "member" });
  await harness.setAccess(username, tools);
}

/** Browser context riêng (một "trình duyệt" khác) đã đăng nhập bằng phiên của `username`. */
async function contextAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<BrowserContext> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return ctx;
}

const hasConnection = async (harness: Harness, username: string) =>
  (await harness.pushConnections()).some((c) => c.username === username);

/** Chờ cửa sổ quan sát trong trang (không dùng waitForTimeout). */
async function observe(page: Page, ms: number) {
  await page.evaluate((n) => new Promise<void>((resolve) => setTimeout(resolve, n)), ms);
}

/**
 * Chờ trang không còn request `/api/*` nào đang bay trong `quietMs` liên tục (thay `networkidle`:
 * request tải script SharedWorker không bao giờ "finish" trong Playwright headless nên `networkidle` treo).
 */
async function waitApiQuiet(page: Page, quietMs = 1_500, timeoutMs = 10_000) {
  const inflight = new Set<unknown>();
  let last = Date.now();
  const isApi = (url: string) => /\/api\//.test(url) && !/\/api\/events(\?|$)/.test(url);
  const onStart = (r: { url(): string }) => { if (isApi(r.url())) { inflight.add(r); last = Date.now(); } };
  const onEnd = (r: { url(): string }) => { if (inflight.delete(r)) last = Date.now(); };
  page.on("request", onStart);
  page.on("requestfinished", onEnd);
  page.on("requestfailed", onEnd);
  try {
    const deadline = Date.now() + timeoutMs;
    while (inflight.size > 0 || Date.now() - last < quietMs) {
      if (Date.now() > deadline) throw new Error("waitApiQuiet: /api/* chưa yên sau " + timeoutMs + " ms");
      await page.waitForTimeout(100);
    }
  } finally {
    page.off("request", onStart);
    page.off("requestfinished", onEnd);
    page.off("requestfailed", onEnd);
  }
}

/**
 * Mở một luồng `/api/events` bằng EventSource trong trang (cùng cookie phiên) và ghi lại mọi message `change`.
 * Trang nên ở cùng origin nhưng không phải trang app (vd `/api/health`) để không lẫn với SharedWorker.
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
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __open: boolean }).__open), T10)
    .toBe(true);
  return page;
}
const recorded = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __push: string[] }).__push.slice());
async function recordedTopics(page: Page): Promise<string[]> {
  const topics = new Set<string>();
  for (const data of await recorded(page)) for (const t of (JSON.parse(data) as { topics: string[] }).topics) topics.add(t);
  return [...topics].sort();
}

const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const rowIds = (page: Page) => page.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const bellCount = (page: Page) => page.getByTestId("bell-count");
const inboxHeading = (page: Page) => page.getByRole("heading", { name: "Inbox", exact: true });
const sidebarProject = (page: Page) => page.getByTestId("sidebar-project");
const sidebarName = (page: Page) => page.getByTestId("sidebar-project-name");

async function pickProject(page: Page, label: string) {
  await sidebarProject(page).click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await page.getByTestId("project-switch-page").getByTestId("viewing-project-option").filter({ hasText: label }).click();
  await expect(page).not.toHaveURL(/\/projects$/, T10);
  await expect(sidebarName(page)).toContainText(label, T10);
}

function memberRow(page: Page, username: string): Locator {
  return page
    .getByTestId("member-row")
    .filter({ has: page.getByTestId("member-username").filter({ hasText: new RegExp(`^${username}$`) }) });
}
async function openActions(r: Locator) {
  await r.getByTestId("member-actions").click();
  await expect(r.getByTestId("member-actions-menu")).toBeVisible(T10);
}

async function loginViaForm(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

test("AC-1 Không còn poll 3 giây, thay đổi nền vẫn hiện ngay", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await page.goto("/");
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);
  await expect(bellCount(page)).toHaveText("1", T10);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBe(1);
  await waitApiQuiet(page);

  const polled: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/(issues|unread|viewing-project|status\/summary)(\/|\?|$)/.test(r.url())) polled.push(r.url());
  });
  await observe(page, 10_000);
  expect(polled).toEqual([]);

  await harness.seedIssues([issueA(), issueB()]);
  await harness.runPoll();
  await harness.runTranslation();
  await expect(inboxRow(page, "I_B")).toContainText(`[vi] ${TITLE_B}`, T10);
  await expect(bellCount(page)).toHaveText("2", T10);
});

test("AC-2 Thao tác ở tab này cập nhật tab khác của cùng người dùng", async ({ page, context, harness }) => {
  await twoBoards(harness, [issueA()], []);
  const tab1 = page;
  await tab1.goto("/");
  const tab2 = await context.newPage();
  await tab2.goto("/");
  for (const t of [tab1, tab2]) {
    await expect(inboxRow(t, "I_A")).toBeVisible(T10);
    await expect(bellCount(t)).toHaveText("1", T10);
  }
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBe(1);

  await tab1.bringToFront();
  await inboxRow(tab1, "I_A").getByRole("button", { name: "Đánh dấu đã đọc" }).click();
  await tab2.bringToFront();
  await expect(bellCount(tab2)).toHaveCount(0, T10);
  await expect(inboxRow(tab2, "I_A").getByTestId("issue-row-unread")).toHaveCount(0, T10);

  await tab1.bringToFront();
  await pickProject(tab1, TITLE_2);
  await tab2.bringToFront();
  await expect(sidebarName(tab2)).toContainText(TITLE_2, T10);
});

test("AC-3 Một kết nối đẩy cho mọi tab của một trình duyệt", async ({ page, context, browser, baseURL, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);

  await page.goto("/");
  const backlog = await context.newPage();
  await backlog.goto("/backlog");
  const status = await context.newPage();
  await status.goto("/status");
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect(status.getByTestId("status-page")).toBeVisible(T10);

  await expect.poll(async () => (await harness.pushConnections()).map((c) => c.username), T10).toEqual([ADMIN]);
  await status.reload();
  await expect(status.getByTestId("status-push-connections")).toHaveText("1", T10);

  const memberCtx = await contextAs(browser, harness, baseURL!, MEMBER);
  try {
    const m = await memberCtx.newPage();
    await m.goto("/");
    await expect(inboxHeading(m)).toBeVisible(T10);
    await expect
      .poll(async () => (await harness.pushConnections()).map((c) => c.username).sort(), T10)
      .toEqual([ADMIN, MEMBER].sort());
  } finally {
    await memberCtx.close();
  }
  await expect.poll(async () => (await harness.pushConnections()).map((c) => c.username), T10).toEqual([ADMIN]);
});

test("AC-4 Tín hiệu chỉ chứa tên chủ đề, không chứa dữ liệu", async ({ page, context, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await page.goto("/");
  await expect(inboxHeading(page)).toBeVisible(T10);
  const rec = await openRecorder(context);

  await harness.seedIssues([issueX()]);
  await harness.runPoll();
  await harness.runTranslation();
  await expect.poll(() => recordedTopics(rec), T10).toContain("translator.issues");
  await expect.poll(() => recordedTopics(rec), T10).toContain("translator.unread");

  const messages = await recorded(rec);
  expect(messages.length).toBeGreaterThan(0);
  for (const data of messages) {
    const parsed = JSON.parse(data) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(["topics"]);
    const topics = parsed.topics as unknown[];
    expect(Array.isArray(topics)).toBe(true);
    for (const t of topics) expect(KNOWN_TOPICS).toContain(t);
    for (const secret of ["I_X", TITLE_X, "[vi]", TITLE_1, "4242"]) expect(data).not.toContain(secret);
  }
});

test("AC-5 Member không nhận chủ đề vận hành, quản trị; người không có translator không nhận chủ đề translator", async ({ context, browser, baseURL, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);
  await createMember(harness, OTHER, OTHER_PASSWORD, []);
  const mCtx = await contextAs(browser, harness, baseURL!, MEMBER);
  const nCtx = await contextAs(browser, harness, baseURL!, OTHER);
  try {
    const admin = await openRecorder(context);
    const m = await openRecorder(mCtx);
    const n = await openRecorder(nCtx);

    await harness.signalChange(["translator.issues", "translator.unread", "translator.queue", "translator.status", "admin.members"]);
    await expect
      .poll(() => recordedTopics(admin), T10)
      .toEqual(["admin.members", "translator.issues", "translator.queue", "translator.status", "translator.unread"]);
    await expect.poll(() => recordedTopics(m), T10).toEqual(["translator.issues"]);
    expect(await recordedTopics(n)).toEqual([]);
  } finally {
    await mCtx.close();
    await nCtx.close();
  }
});

test("AC-6 Member không gọi API chỉ admin khi có tín hiệu", async ({ browser, baseURL, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);
  const mCtx = await contextAs(browser, harness, baseURL!, MEMBER);
  try {
    const m = await mCtx.newPage();
    await m.goto("/");
    await expect(inboxRow(m, "I_A")).toBeVisible(T10);
    await expect.poll(() => hasConnection(harness, MEMBER), T10).toBe(true);
    await waitApiQuiet(m);

    const forbidden: string[] = [];
    const issues: string[] = [];
    m.on("request", (r) => {
      const url = r.url();
      if (/\/api\/(queue|status|unread|onboarding|admin)(\/|\?|$)/.test(url)) forbidden.push(url);
      if (/\/api\/issues(\?|$)/.test(url)) issues.push(url);
    });
    await harness.signalChange("all");
    await observe(m, 1_000);
    await harness.signalChange("all");
    await observe(m, 5_000);

    expect(forbidden).toEqual([]);
    expect(issues.length).toBeGreaterThanOrEqual(1);
  } finally {
    await mCtx.close();
  }
});

test("AC-7 Luồng đẩy qua cùng cổng phiên, quyền và Host", async ({ playwright, baseURL, harness }) => {
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);
  const anon = await (playwright as Playwright).request.newContext({ baseURL: baseURL! });
  try {
    const noCookie = await anon.get("/api/events");
    expect(noCookie.status()).toBe(401);
    expect(await noCookie.json()).toEqual({ error: "unauthenticated" });

    await harness.resetPassword(MEMBER, TEMP);
    const login = await anon.post("/api/session", { data: { username: MEMBER, password: TEMP } });
    expect(login.ok()).toBe(true);
    const forced = await anon.get("/api/events");
    expect(forced.status()).toBe(403);
    expect(await forced.json()).toEqual({ error: "password_change_required" });
  } finally {
    await anon.dispose();
  }

  const s = await harness.createSession(ADMIN);
  const evil = await (playwright as Playwright).request.newContext({
    baseURL: baseURL!,
    extraHTTPHeaders: { host: "evil.example", cookie: `${s.cookieName}=${s.token}` },
  });
  try {
    const res = await evil.get("/api/events");
    expect(res.status()).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden_host" });
  } finally {
    await evil.dispose();
  }

  await harness.clearAccounts();
  const fresh = await (playwright as Playwright).request.newContext({ baseURL: baseURL! });
  try {
    const res = await fresh.get("/api/events");
    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: "setup_required" });
  } finally {
    await fresh.dispose();
  }
});

test("AC-8 Phiên bị khoá khi trang đang mở thì về trang đăng nhập không cần thao tác", async ({ page, browser, baseURL, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);
  const mCtx = await contextAs(browser, harness, baseURL!, MEMBER);
  try {
    const m = await mCtx.newPage();
    await m.goto("/");
    await expect(inboxHeading(m)).toBeVisible(T10);
    await expect.poll(() => hasConnection(harness, MEMBER), T10).toBe(true);

    await page.goto("/admin/members");
    const row = memberRow(page, MEMBER);
    await openActions(row);
    await row.getByTestId("member-lock").click();
    await row.getByTestId("member-lock-confirm").click();
    await expect(row).toHaveAttribute("data-status", "locked", T10);

    await expect(m).toHaveURL(/\/login\?redirect=%2F$/, T10);
    expect(await hasConnection(harness, MEMBER)).toBe(false);
  } finally {
    await mCtx.close();
  }
});

test("AC-9 Quyền đổi trên màn Thành viên khi trang member đang mở", async ({ page, browser, baseURL, harness }) => {
  await twoBoards(harness, [issueA()], [issueY()]);
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);
  const mCtx = await contextAs(browser, harness, baseURL!, MEMBER);
  try {
    const m = await mCtx.newPage();
    await m.goto("/");
    await expect.poll(() => rowIds(m), T10).toEqual(["I_A"]);
    await expect(sidebarName(m)).toContainText(TITLE_1, T10);
    await expect.poll(() => hasConnection(harness, MEMBER), T10).toBe(true);

    await page.goto("/admin/members");
    const row = memberRow(page, MEMBER);
    await openActions(row);
    await row.getByTestId("member-edit-access").click();
    const editor = row.getByTestId("member-access-editor");
    await expect(editor).toBeVisible(T10);
    const opt1 = editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_1 });
    const opt2 = editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_2 });
    await expect(opt1.getByRole("checkbox")).toBeChecked(T10);
    await opt1.getByRole("checkbox").uncheck();
    await opt2.getByRole("checkbox").check();
    await row.getByTestId("member-access-save").click();
    await expect(row.getByTestId("member-access")).toContainText(TITLE_2, T10);

    await expect(sidebarName(m)).toContainText(TITLE_2, T10);
    await expect.poll(() => rowIds(m), T10).toEqual(["I_Y"]);

    await openActions(row);
    await row.getByTestId("member-edit-access").click();
    await editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_2 }).getByRole("checkbox").uncheck();
    await row.getByTestId("member-access-save").click();
    await expect(row.getByTestId("member-access")).toContainText("Chưa được cấp tool nào", T10);

    await expect(m.getByTestId("no-access-page")).toBeVisible(T10);
  } finally {
    await mCtx.close();
  }
});

test("AC-10 Đăng xuất rồi đăng nhập người khác trong cùng trình duyệt", async ({ page, context, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);
  const tab1 = page;
  await tab1.goto("/");
  const tab2 = await context.newPage();
  await tab2.goto("/");
  await expect(inboxHeading(tab1)).toBeVisible(T10);
  await expect(inboxHeading(tab2)).toBeVisible(T10);
  await expect.poll(async () => (await harness.pushConnections()).map((c) => c.username), T10).toEqual([ADMIN]);

  await tab1.bringToFront();
  await tab1.getByTestId("sidebar-logout").click();
  await expect(tab1).toHaveURL(/\/login/, T10);
  await loginViaForm(tab1, MEMBER, MEMBER_PASSWORD);
  await expect(inboxHeading(tab1)).toBeVisible(T10);

  await expect.poll(async () => (await harness.pushConnections()).map((c) => c.username), T10).toEqual([MEMBER]);

  await tab2.bringToFront();
  await expect
    .poll(async () => {
      if (new URL(tab2.url()).pathname === "/login") return true;
      const isMember = ((await tab2.getByTestId("sidebar-user").textContent()) ?? "").includes(MEMBER);
      return isMember && (await tab2.getByTestId("nav-queue").count()) === 0;
    }, T10)
    .toBe(true);
});

test("AC-11 Mất kết nối đẩy, nối lại và bắt kịp thay đổi trong lúc mất", async ({ page, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await page.goto("/");
  await expect(inboxRow(page, "I_A")).toBeVisible(T10);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBe(1);

  await harness.refusePush(true);
  await harness.dropPushConnections();
  await harness.seedIssues([issueA(), issueB()]);
  await harness.runPoll();
  await harness.runTranslation();
  await harness.refusePush(false);

  await expect.poll(async () => (await harness.pushConnections()).map((c) => c.username), T15).toEqual([ADMIN]);
  await expect(inboxRow(page, "I_B")).toContainText(`[vi] ${TITLE_B}`, T15);
});

test("AC-12 Trang tình trạng hiện số kết nối đẩy và request/giây", async ({ page, context, browser, baseURL, harness }) => {
  await seedTranslated(harness, [issueA()]);
  await createMember(harness, MEMBER, MEMBER_PASSWORD, TRANSLATOR_P1);
  // Một tab Inbox giữ kết nối đẩy mở trong lúc mở /status.
  await page.goto("/");
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBe(1);

  const status = await context.newPage();
  await status.goto("/status");
  const block = status.getByTestId("status-push");
  await expect(block).toBeVisible(T10);
  await expect(status.getByTestId("status-push-connections")).toHaveText(/^[1-9]\d*$/, T10);
  await expect(status.getByTestId("status-push-rate")).toHaveText(/(^|\s)\d+,\d(\s|$)/, T10);
  await expect(block).toContainText("60 giây");

  const res = await status.request.get("/api/status");
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { push: { connections: number; requestsPerSecond: number } };
  expect(Number.isInteger(body.push.connections)).toBe(true);
  expect(body.push.connections).toBeGreaterThanOrEqual(1);
  expect(typeof body.push.requestsPerSecond).toBe("number");
  expect(body.push.requestsPerSecond).toBeGreaterThanOrEqual(0);

  const mCtx = await contextAs(browser, harness, baseURL!, MEMBER);
  try {
    const forbidden = await mCtx.request.get("/api/status");
    expect(forbidden.status()).toBe(403);
  } finally {
    await mCtx.close();
  }
});
