// @story: 126
import { test, expect, whatsNewBatchFile, type Harness, type SeedIssue, type WhatsNewEntrySeed } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page, Request } from "@playwright/test";

/**
 * Modal "Có gì mới" (126): shell web tự hiện một lần mỗi lần nhánh có sidebar được gắn với phiên đã đăng nhập, khi
 * `GET /api/whats-new` (125) trả ≥ 1 đợt; đóng = `PUT /api/whats-new/seen` với đúng id các đợt đang hiện.
 *
 * Đợt nạp bằng `harness.seedWhatsNewBatches` + `whatsNewBatchFile` (thư mục đợt giả của nhánh fake, mặc định rỗng); tài khoản,
 * quyền, phiên, mật khẩu tạm bằng `createAccount`/`setAccess`/`createSession`/`resetPassword`. Admin mặc định `fake-user`
 * (tạo 2026-12-01) có sẵn phiên trong `context` (fixture `defaultSession`).
 *
 * Request của tính năng đếm bằng `page.on("request")` theo method + pathname (mẫu 120a); thân PUT đọc bằng `postDataJSON()`.
 * Khẳng định "không có modal" luôn đứng sau một tín hiệu tất định: GET đã xong (`requestfinished`) + vài khung hình, hoặc một
 * vòng tín hiệu đẩy đã làm Inbox tải lại (`settleAfterPush`), hoặc tổng số GET đếm dồn tới một bước sau đó.
 */

const T10 = { timeout: 10_000 };
const NOW = "2026-12-01T03:00:00Z";
const ADMIN = "fake-user";
const ADMIN_PASSWORD = "fake-password-123";
const PASSWORD = "mat-khau-thanh-vien-126";
const TEMP = "mat-khau-tam-126-abcd";
const NEW_PASSWORD = "mat-khau-moi-126-xyz";
const API_PATH = "/api/whats-new";
const SEEN_PATH = "/api/whats-new/seen";
const NO_BOARD = [{ tool: "translator", projects: [] as string[] }];
const MAIN = { width: 1280, height: 800 };
const NARROW = { width: 390, height: 700 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh", viewport: MAIN });

type Audience = WhatsNewEntrySeed["audience"];
type Kind = WhatsNewEntrySeed["kind"];

/** Mục hợp lệ (schema 122): một dòng 10–200 ký tự, không từ cấm; `label` làm các câu khác nhau để so thứ tự. */
function entry(tool: string, audience: Audience, label: string, kind: Kind = "feature"): WhatsNewEntrySeed {
  return { tool, audience, kind, text: `Thay đổi ${label}: giờ bạn dùng được một tiện ích mới ngay trên màn hình chính.` };
}
const appEveryone = (label: string) => entry("app", "everyone", label);

/** Câu dài ~180 ký tự (AC-13), khác nhau theo đợt và mục. */
function longText(label: string): string {
  const filler =
    "danh sách việc giờ hiển thị gọn hơn, có thêm nút lọc nhanh theo ngày và người phụ trách để bạn tìm đúng thứ cần xem mà không phải cuộn lâu, kể cả khi có rất nhiều mục cùng lúc trên màn hình.";
  return `Thay đổi ${label}: ${filler}`.slice(0, 180).trim();
}

// ---------------------------------------------------------------------------
// Đếm request của tính năng
// ---------------------------------------------------------------------------

const pathOf = (r: Request): string => new URL(r.url()).pathname;
const isWhatsNewGet = (r: Request): boolean => r.method() === "GET" && pathOf(r) === API_PATH;
const isSeenPut = (r: Request): boolean => r.method() === "PUT" && pathOf(r) === SEEN_PATH;

interface Tracker {
  gets: Request[];
  puts: Request[];
}
/** Gắn trước lần tải trang đầu tiên để đếm cả GET lúc tải. */
function track(page: Page): Tracker {
  const t: Tracker = { gets: [], puts: [] };
  page.on("request", (r) => {
    if (isWhatsNewGet(r)) t.gets.push(r);
    else if (isSeenPut(r)) t.puts.push(r);
  });
  return t;
}

/** Cho React vẽ xong những gì đã có dữ liệu (hai khung hình + một macrotask), không phải chờ cố định. */
async function nextFrames(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)))),
  );
}

/** Chạy `action` (tải trang/điều hướng) và chờ GET /api/whats-new của nó xong hẳn rồi vẽ xong; trả thân JSON. */
async function whatsNewLoaded(page: Page, action: () => Promise<unknown>): Promise<unknown> {
  const finished = page.waitForEvent("requestfinished", { predicate: isWhatsNewGet, ...T10 });
  await action();
  const req = await finished;
  const res = await req.response();
  expect(res, "GET /api/whats-new có response").not.toBeNull();
  expect(res!.status(), "GET /api/whats-new status").toBe(200);
  const body: unknown = await res!.json();
  await nextFrames(page);
  return body;
}

/**
 * Tín hiệu tất định rằng luồng đẩy đã mở và đã có một lần `invalidateAll` chạy trên trang Inbox (052): chờ server thấy kết nối của
 * `username`, phát "all", chờ Inbox tải lại `/api/issues`. Query bật nào cũng tải lại cùng lúc, nên sau đó đếm GET Có gì mới là đủ.
 */
async function settleAfterPush(page: Page, harness: Harness, username: string) {
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === username), T10).toBe(true);
  const refetch = page.waitForResponse((r) => r.request().method() === "GET" && pathOf(r.request()) === "/api/issues", T10);
  await harness.signalChange("all");
  await refetch;
  await nextFrames(page);
}

// ---------------------------------------------------------------------------
// Locator
// ---------------------------------------------------------------------------

const dialog = (page: Page): Locator => page.getByTestId("whats-new-dialog");
const batches = (page: Page): Locator => dialog(page).getByTestId("whats-new-batch");
const batch = (page: Page, id: string): Locator => dialog(page).locator(`[data-testid="whats-new-batch"][data-batch-id="${id}"]`);
const items = (page: Page): Locator => dialog(page).getByTestId("whats-new-item");
const closeButton = (page: Page): Locator => dialog(page).getByTestId("whats-new-close");
const batchIds = (page: Page) => batches(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-batch-id")));
const openDialogs = (page: Page): Locator => page.locator("dialog[open]");
const inboxHeading = (page: Page): Locator => page.getByRole("heading", { name: "Inbox", exact: true });
const issuePanel = (page: Page): Locator => page.getByTestId("issue-panel");
const focusInDialog = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest('[data-testid="whats-new-dialog"]') != null);

/** Modal đang hiện đúng các đợt theo thứ tự đã cho. */
async function expectShowing(page: Page, ids: string[]) {
  await expect(dialog(page)).toBeVisible(T10);
  await expect(batches(page)).toHaveCount(ids.length);
  expect(await batchIds(page)).toEqual(ids);
}

/** Bấm "Đã xem", chờ PUT trả lời; trả thân đã gửi và status. */
async function closeAndWaitPut(page: Page): Promise<{ body: unknown; status: number }> {
  const put = page.waitForResponse((r) => isSeenPut(r.request()), T10);
  await closeButton(page).click();
  await expect(dialog(page)).toHaveCount(0);
  const res = await put;
  return { body: res.request().postDataJSON(), status: res.status() };
}

// ---------------------------------------------------------------------------
// Tài khoản, phiên, đăng nhập
// ---------------------------------------------------------------------------

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  if (tools.length > 0) await harness.setAccess(username, tools);
}

/** Browser context riêng (= một trình duyệt khác) mang phiên mới của `username`. */
async function contextAs(harness: Harness, browser: Browser, baseURL: string, username: string): Promise<BrowserContext> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh", viewport: MAIN });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}

async function login(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

async function fillForcedChange(page: Page, current: string, next: string) {
  await page.getByTestId("password-change-current").fill(current);
  await page.getByTestId("password-change-new").fill(next);
  await page.getByTestId("password-change-confirm").fill(next);
  await page.getByTestId("password-change-submit").click();
}

/** Dấu trong `window` để chứng minh một bước không tải lại trang (mất dấu = đã tải lại). */
async function markWindow(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __e2e126?: boolean }).__e2e126 = true;
  });
}
const windowMarked = (page: Page) => page.evaluate(() => (window as unknown as { __e2e126?: boolean }).__e2e126 === true);

function issueA(): SeedIssue {
  return {
    nodeId: "I_A",
    repo: "acme/web",
    number: 12,
    url: "https://ghes.example/acme/web/issues/12",
    title: "ログイン画面が崩れる",
    body: "ログイン後に画面が白くなります。",
    assignees: [],
    updatedAt: NOW,
    comments: [],
  };
}

// ---------------------------------------------------------------------------
// AC
// ---------------------------------------------------------------------------

test("AC-1 Tự hiện khi tải trang có đợt chưa xem: gộp mọi đợt, mới nhất trên, nhóm theo ngày", async ({ page, harness }) => {
  const a10 = [appEveryone("10a-1"), appEveryone("10a-2")];
  const a20 = [appEveryone("20a-1")];
  const b20 = [appEveryone("20b-3"), appEveryone("20b-1"), appEveryone("20b-2")]; // thứ tự trong file giữ nguyên
  expect(
    await harness.seedWhatsNewBatches([
      whatsNewBatchFile({ id: "2026-12-10-a", entries: a10 }),
      whatsNewBatchFile({ id: "2026-12-20-a", entries: a20 }),
      whatsNewBatchFile({ id: "2026-12-20-b", entries: b20 }),
    ]),
  ).toEqual({ ok: true, published: 3, skipped: 0, invalid: [] });

  const t = track(page);
  await page.goto("/");

  await expect(page.getByRole("dialog", { name: "Có gì mới" })).toBeVisible(T10);
  await expect(dialog(page).getByTestId("whats-new-title")).toHaveText("Có gì mới");
  await expect(dialog(page)).toHaveAttribute("data-batch-count", "3");
  await expectShowing(page, ["2026-12-20-b", "2026-12-20-a", "2026-12-10-a"]);
  await expect(batches(page).getByTestId("whats-new-batch-date")).toHaveText(["20/12/2026", "20/12/2026", "10/12/2026"]);
  await expect(batch(page, "2026-12-20-b")).toHaveAttribute("data-date", "2026-12-20");
  await expect(batch(page, "2026-12-10-a")).toHaveAttribute("data-date", "2026-12-10");

  for (const [id, entries] of [
    ["2026-12-20-b", b20],
    ["2026-12-20-a", a20],
    ["2026-12-10-a", a10],
  ] as const) {
    await expect(batch(page, id).getByTestId("whats-new-item"), `số mục của ${id}`).toHaveCount(entries.length);
    await expect(batch(page, id).getByTestId("whats-new-item-text"), `chữ mục của ${id}`).toHaveText(entries.map((e) => e.text));
  }

  // Luồng đẩy mở + một vòng invalidateAll không làm modal hỏi lại hay đổi.
  await settleAfterPush(page, harness, ADMIN);
  await expectShowing(page, ["2026-12-20-b", "2026-12-20-a", "2026-12-10-a"]);
  expect(t.gets, "GET /api/whats-new").toHaveLength(1);
  expect(t.puts, "PUT /api/whats-new/seen").toHaveLength(0);
});

test("AC-2 Nhãn tool và nhãn \"Chỉ admin\"; member chỉ thấy phần của mình", async ({ page, harness, browser, baseURL }) => {
  const appAll = entry("app", "everyone", "chung-1");
  const translator = entry("translator", "everyone", "dịch-1", "fix");
  const worklog = entry("worklog-assistant", "everyone", "nhật-ký-1");
  const appAdmin = entry("app", "admin", "quản-trị-1");
  const all = [appAll, translator, worklog, appAdmin];
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-nhan", entries: all })]);

  await page.goto("/");
  await expectShowing(page, ["2026-12-20-nhan"]);
  await expect(items(page)).toHaveCount(4);
  await expect(items(page).getByTestId("whats-new-item-text")).toHaveText(all.map((e) => e.text));
  await expect(items(page).getByTestId("whats-new-item-tool")).toHaveText(["Chung", "Issue Translator", "Worklog Assistant", "Chung"]);
  await expect(dialog(page).getByTestId("whats-new-item-admin")).toHaveCount(1);
  await expect(items(page).nth(3).getByTestId("whats-new-item-admin")).toHaveText("Chỉ admin");
  for (let i = 0; i < all.length; i++) {
    const e = all[i]!;
    const item = items(page).nth(i);
    await expect(item, `data-tool mục ${i}`).toHaveAttribute("data-tool", e.tool);
    await expect(item, `data-audience mục ${i}`).toHaveAttribute("data-audience", e.audience);
    await expect(item, `data-kind mục ${i}`).toHaveAttribute("data-kind", e.kind);
  }

  await createMember(harness, "mem-t", NO_BOARD);
  const ctx = await contextAs(harness, browser, baseURL!, "mem-t");
  try {
    const m = await ctx.newPage();
    await m.goto("/");
    await expectShowing(m, ["2026-12-20-nhan"]);
    await expect(items(m)).toHaveCount(2);
    await expect(items(m).getByTestId("whats-new-item-text")).toHaveText([appAll.text, translator.text]);
    await expect(items(m).getByTestId("whats-new-item-tool")).toHaveText(["Chung", "Issue Translator"]);
    await expect(dialog(m).getByTestId("whats-new-item-admin")).toHaveCount(0);
    await expect(dialog(m).getByText("Chỉ admin")).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("AC-3 Đóng = đã xem, áp cho mọi trình duyệt của tài khoản (G2)", async ({ page, harness, browser, baseURL }) => {
  await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] }),
    whatsNewBatchFile({ id: "2026-12-21-b", entries: [appEveryone("21b-1")] }),
  ]);
  await createMember(harness, "mem", []);
  const ctxA = await contextAs(harness, browser, baseURL!, "mem");
  const ctxB = await contextAs(harness, browser, baseURL!, "mem");
  try {
    const a = await ctxA.newPage();
    const tA = track(a);
    await a.goto("/");
    await expectShowing(a, ["2026-12-21-b", "2026-12-20-a"]);

    const put = await closeAndWaitPut(a);
    expect(put.status, "PUT /api/whats-new/seen status").toBe(200);
    expect(put.body).toEqual({ batchIds: ["2026-12-21-b", "2026-12-20-a"] });
    expect(tA.puts, "số PUT của trình duyệt A").toHaveLength(1);

    expect(await whatsNewLoaded(a, () => a.reload())).toEqual({ batches: [] });
    await expect(dialog(a)).toHaveCount(0);

    const b = await ctxB.newPage();
    expect(await whatsNewLoaded(b, () => b.goto("/"))).toEqual({ batches: [] });
    await expect(dialog(b)).toHaveCount(0);
    expect(tA.puts, "số PUT của trình duyệt A sau cùng").toHaveLength(1);
  } finally {
    await ctxA.close();
    await ctxB.close();
  }

  // Tài khoản khác (admin mặc định) chưa đóng: vẫn thấy cả hai đợt.
  await page.goto("/");
  await expectShowing(page, ["2026-12-21-b", "2026-12-20-a"]);
});

test("AC-4 Chỉ đánh dấu đợt đã hiện, không bao giờ \"đánh dấu tất cả\"", async ({ page, harness }) => {
  const shown = whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] });
  await harness.seedWhatsNewBatches([shown]);
  await page.goto("/");
  await expectShowing(page, ["2026-12-20-a"]);

  // Mô phỏng deploy trong lúc tab đang mở; thêm một vòng tín hiệu đẩy để chắc modal là bản chụp.
  await harness.seedWhatsNewBatches([shown, whatsNewBatchFile({ id: "2026-12-22-moi", entries: [appEveryone("22moi-1")] })]);
  await settleAfterPush(page, harness, ADMIN);
  await expectShowing(page, ["2026-12-20-a"]);
  await expect(dialog(page)).toHaveAttribute("data-batch-count", "1");

  const put = await closeAndWaitPut(page);
  expect(put.body).toEqual({ batchIds: ["2026-12-20-a"] });
  expect(put.status).toBe(200);

  await page.reload();
  await expectShowing(page, ["2026-12-22-moi"]);
});

test("AC-5 Không có đợt nào thì không hiện gì", async ({ page, harness }) => {
  const t = track(page);
  expect(await whatsNewLoaded(page, () => page.goto("/"))).toEqual({ batches: [] });
  await expect(inboxHeading(page)).toBeVisible(T10);
  await expect(dialog(page)).toHaveCount(0);
  await expect(openDialogs(page)).toHaveCount(0);

  await page.getByTestId("sidebar-account").click();
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  await expect(openDialogs(page)).toHaveCount(0);

  await page.getByTestId("nav-worklog-home").click();
  await expect(page.getByTestId("worklog-home")).toBeVisible(T10);
  await expect(openDialogs(page)).toHaveCount(0);

  await page.getByTestId("nav-inbox").click();
  await expect(inboxHeading(page)).toBeVisible(T10);
  await settleAfterPush(page, harness, ADMIN);

  await expect(openDialogs(page)).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  expect(t.gets, "GET /api/whats-new").toHaveLength(1);
  expect(t.puts, "PUT /api/whats-new/seen").toHaveLength(0);
});

test("AC-6 Escape đóng như nút đóng và chỉ đóng modal; focus", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA()]);
  await harness.runPoll();
  await harness.runTranslation();
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] })]);

  await page.goto("/?issue=I_A");
  await expect(issuePanel(page)).toBeVisible(T10);
  await expectShowing(page, ["2026-12-20-a"]);
  await expect.poll(() => focusInDialog(page), T10).toBe(true);

  const put = page.waitForResponse((r) => isSeenPut(r.request()), T10);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  const res = await put;
  expect(res.request().postDataJSON()).toEqual({ batchIds: ["2026-12-20-a"] });
  expect(res.status()).toBe(200);

  // Escape không lan tới listener của panel: panel vẫn mở, URL vẫn giữ ?issue.
  await nextFrames(page);
  await expect(issuePanel(page)).toBeVisible();
  expect(new URL(page.url()).searchParams.get("issue")).toBe("I_A");

  expect(await whatsNewLoaded(page, () => page.reload())).toEqual({ batches: [] });
  await expect(dialog(page)).toHaveCount(0);
});

test("AC-7 Hiện một lần mỗi lần tải: điều hướng trong app và tín hiệu đẩy không hỏi lại", async ({ page, harness }) => {
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] })]);
  await page.route((url) => url.pathname === SEEN_PATH, (route) => route.abort());
  const t = track(page);

  await page.goto("/");
  await expectShowing(page, ["2026-12-20-a"]);

  const failed = page.waitForEvent("requestfailed", { predicate: isSeenPut, ...T10 });
  await closeButton(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await failed;

  await page.getByTestId("sidebar-account").click();
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  await nextFrames(page);
  await expect(dialog(page)).toHaveCount(0);

  await page.getByTestId("nav-inbox").click();
  await expect(inboxHeading(page)).toBeVisible(T10);
  await nextFrames(page);
  await expect(dialog(page)).toHaveCount(0);

  await settleAfterPush(page, harness, ADMIN);
  await expect(dialog(page)).toHaveCount(0);
  expect(t.gets, "GET /api/whats-new từ lúc tải trang").toHaveLength(1);
});

test("AC-8 PUT lỗi: modal vẫn đóng, không báo lỗi, lần tải sau hiện lại", async ({ page, harness }) => {
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] })]);
  await page.route((url) => url.pathname === SEEN_PATH, (route) => route.abort());

  await page.goto("/");
  await expectShowing(page, ["2026-12-20-a"]);
  const alertsBefore = await page.locator('[role="alert"]').count();

  const failed = page.waitForEvent("requestfailed", { predicate: isSeenPut, ...T10 });
  await closeButton(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await failed;
  await nextFrames(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('[role="alert"]'), "không có role=alert mới").toHaveCount(alertsBefore);

  await page.unrouteAll();
  await page.reload();
  await expectShowing(page, ["2026-12-20-a"]);

  const put = await closeAndWaitPut(page);
  expect(put.status).toBe(200);
  expect(put.body).toEqual({ batchIds: ["2026-12-20-a"] });
  expect(await whatsNewLoaded(page, () => page.reload())).toEqual({ batches: [] });
  await expect(dialog(page)).toHaveCount(0);
});

test("AC-9 GET lỗi: không hiện gì, trang chạy bình thường", async ({ page, harness }) => {
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] })]);
  await page.route((url) => url.pathname === API_PATH, (route) => route.abort());

  const failed = page.waitForEvent("requestfailed", { predicate: isWhatsNewGet, ...T10 });
  await page.goto("/");
  await failed;
  await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
  await expect(inboxHeading(page)).toBeVisible(T10);
  await nextFrames(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('[data-testid^="whats-new"]'), "không phần tử nào của tính năng").toHaveCount(0);
  await expect(page.getByText("Có gì mới")).toHaveCount(0);

  await page.unrouteAll();
  await page.reload();
  await expectShowing(page, ["2026-12-20-a"]);
});

test("AC-10 Không hiện ở trang đăng nhập, thiết lập, link mời; hiện ngay sau khi đăng nhập", async ({ page, context, harness }) => {
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] })]);
  await context.clearCookies();
  const t = track(page);

  await page.goto("/login");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect(dialog(page)).toHaveCount(0);

  await page.goto("/invite/khong-ton-tai");
  await expect(page.getByTestId("invite-unavailable")).toBeVisible(T10);
  await expect(dialog(page)).toHaveCount(0);
  expect(t.gets, "GET trên /login và /invite").toHaveLength(0);

  await page.goto("/login");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await markWindow(page);
  await login(page, ADMIN, ADMIN_PASSWORD);
  await expectShowing(page, ["2026-12-20-a"]);
  expect(await windowMarked(page), "đăng nhập không tải lại trang").toBe(true);
  // Đếm dồn: GET duy nhất là của trang đích sau đăng nhập, không có GET nào ở /login, /invite.
  expect(t.gets, "GET từ đầu tới sau đăng nhập").toHaveLength(1);

  // Không có tài khoản nào: /setup không hỏi; thiết lập xong (vào trang có sidebar) mới hỏi đúng một lần.
  await harness.clearAccounts();
  await context.clearCookies();
  const getsBeforeSetup = t.gets.length;
  await page.goto("/setup");
  await expect(page.getByTestId("setup-page")).toBeVisible(T10);
  await expect(page.getByTestId("setup-username")).toHaveValue(ADMIN, T10);
  await expect(dialog(page)).toHaveCount(0);
  expect(t.gets.length, "GET trên /setup").toBe(getsBeforeSetup);

  await page.getByTestId("setup-password").fill("mat-khau-admin-126");
  await page.getByTestId("setup-password-confirm").fill("mat-khau-admin-126");
  await page.getByTestId("setup-submit").click();
  await expect(page).toHaveURL(/\/$/, T10);
  await expectShowing(page, ["2026-12-20-a"]);
  expect(t.gets.length, "GET từ /setup tới trang đích").toBe(getsBeforeSetup + 1);
});

test("AC-11 Không hiện ở trang đổi mật khẩu bắt buộc; hiện sau khi đổi xong", async ({ page, context, harness }) => {
  await createMember(harness, "mem", NO_BOARD);
  await harness.seedWhatsNewBatches([
    whatsNewBatchFile({ id: "2026-12-20-a", entries: [entry("translator", "everyone", "dịch-1")] }),
  ]);
  await harness.resetPassword("mem", TEMP);
  await context.clearCookies();
  const t = track(page);

  await page.goto("/login");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await login(page, "mem", TEMP);
  await expect(page).toHaveURL(/\/change-password/, T10);
  await expect(page.getByTestId("password-change-page")).toBeVisible(T10);
  await expect(dialog(page)).toHaveCount(0);
  expect(t.gets, "GET trên /change-password").toHaveLength(0);

  await fillForcedChange(page, TEMP, NEW_PASSWORD);
  await expect(page).not.toHaveURL(/\/change-password/, T10);
  await expectShowing(page, ["2026-12-20-a"]);
  await expect(items(page).getByTestId("whats-new-item-tool")).toHaveText(["Issue Translator"]);
  // Đếm dồn: GET duy nhất là của trang đích sau khi đổi mật khẩu.
  expect(t.gets, "GET từ đăng nhập tới sau đổi mật khẩu").toHaveLength(1);
});

test("AC-12 Đăng xuất rồi đăng nhập tài khoản khác không tải lại trang: hỏi lại cho tài khoản sau", async ({ page, harness }) => {
  await harness.seedWhatsNewBatches([whatsNewBatchFile({ id: "2026-12-20-a", entries: [appEveryone("20a-1")] })]);
  await createMember(harness, "mem2", []);
  const t = track(page);

  await page.goto("/");
  await expectShowing(page, ["2026-12-20-a"]);
  const put = await closeAndWaitPut(page);
  expect(put.status).toBe(200);
  expect(put.body).toEqual({ batchIds: ["2026-12-20-a"] });

  await markWindow(page);
  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await login(page, "mem2", PASSWORD);

  await expectShowing(page, ["2026-12-20-a"]);
  await expect(page.getByTestId("sidebar-user")).toContainText("mem2", T10);
  expect(await windowMarked(page), "đăng xuất/đăng nhập không tải lại trang").toBe(true);
  expect(t.gets, "mỗi tài khoản một GET").toHaveLength(2);
});

test("AC-13 Nội dung dài: cuộn trong thân, nút đóng luôn thấy", async ({ page, harness }) => {
  const files = [0, 1, 2, 3, 4, 5].map((b) =>
    whatsNewBatchFile({
      id: `2026-12-1${b}-dai`,
      entries: [1, 2, 3, 4, 5, 6].map((i) => ({ tool: "app", audience: "everyone" as const, kind: "feature" as const, text: longText(`đợt ${b} mục ${i}`) })),
    }),
  );
  expect(await harness.seedWhatsNewBatches(files)).toEqual({ ok: true, published: 6, skipped: 0, invalid: [] });
  const newestFirst = [5, 4, 3, 2, 1, 0].map((b) => `2026-12-1${b}-dai`);

  for (const size of [MAIN, NARROW]) {
    const at = `${size.width}×${size.height}`;
    await page.setViewportSize(size);
    await page.goto("/");
    await expectShowing(page, newestFirst);
    await expect(items(page)).toHaveCount(36);

    const body = dialog(page).getByTestId("whats-new-body");
    const close = closeButton(page);
    const { scrollHeight, clientHeight } = await body.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
    expect(scrollHeight, `${at}: thân cuộn được`).toBeGreaterThan(clientHeight);

    // Nút đóng nằm trọn trong khung nhìn khi chưa cuộn gì.
    const closeBox = await close.boundingBox();
    expect(closeBox, `${at}: nút đóng có hộp`).not.toBeNull();
    expect(closeBox!.y, `${at}: nút đóng không lọt trên khung nhìn`).toBeGreaterThanOrEqual(0);
    expect(closeBox!.y + closeBox!.height, `${at}: nút đóng không lọt dưới khung nhìn`).toBeLessThanOrEqual(size.height + 1);
    expect(closeBox!.x, `${at}: nút đóng không lọt trái`).toBeGreaterThanOrEqual(0);
    expect(closeBox!.x + closeBox!.width, `${at}: nút đóng không lọt phải`).toBeLessThanOrEqual(size.width + 1);

    // Hộp không rộng hơn khung nhìn.
    const dialogBox = await dialog(page).boundingBox();
    expect(dialogBox, `${at}: hộp có hộp`).not.toBeNull();
    expect(dialogBox!.x, `${at}: hộp không lọt trái`).toBeGreaterThanOrEqual(0);
    expect(dialogBox!.x + dialogBox!.width, `${at}: hộp không rộng hơn khung nhìn`).toBeLessThanOrEqual(size.width + 1);

    // Cuộn thân tới cuối: mục cuối của đợt cũ nhất vào khung nhìn, nút đóng vẫn thấy.
    const lastItem = batch(page, "2026-12-10-dai").getByTestId("whats-new-item").last();
    await expect(lastItem, `${at}: mục cuối bị thân cắt khi chưa cuộn`).not.toBeInViewport();
    await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(lastItem, `${at}: mục cuối thấy sau khi cuộn thân`).toBeInViewport();
    await expect(close, `${at}: nút đóng vẫn thấy sau khi cuộn`).toBeInViewport();
  }
});
