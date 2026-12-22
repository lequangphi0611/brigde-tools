// @story: 129
import { test, expect, whatsNewBatchFile, type Harness } from "../support/harness";
import type { Browser, BrowserContext, Locator, Page, Request, Route } from "@playwright/test";

/**
 * Gợi ý "Có bản mới — Tải lại" (129): shell web lấy mốc = `build.version` của lần `GET /api/health` thành công đầu tiên trong một
 * lần tải trang; lần kiểm sau (gắn shell, tab hiện lại / cửa sổ focus, mọi `invalidateAll` của luồng đẩy) trả bản khác mốc → hiện
 * thẻ `new-version-notice` (role="status") có nút `new-version-reload`. Không bao giờ tự tải lại; rollback về đúng mốc → ẩn.
 *
 * Phiên bản server đặt bằng `harness.setBuildInfo` (route này tự phát mọi chủ đề đẩy). "Mô phỏng deploy" = `setBuildInfo(V2)`
 * (+ `seedWhatsNewBatches`) rồi `dropPushConnections()`. "Rời tab rồi quay lại" = `refocus` (mẫu e2e 114). Request đếm bằng
 * `page.on("request")` / `waitForEvent` theo method + pathname (mẫu 126).
 *
 * Khẳng định "không có gợi ý" luôn đứng sau một tín hiệu tất định: một `GET /api/health` của trang đã xong (`requestfinished`, kèm
 * kiểm `build.version` trả về) hoặc đã bị chặn (`requestfailed`), rồi vài khung hình. Trước khi tính năng có, trang không bao giờ
 * gọi `/api/health` nên các bước chờ này đỏ (không thể xanh nhầm).
 */

const T10 = { timeout: 10_000 };
const ADMIN = "fake-user";
const ADMIN_PASSWORD = "fake-password-123";
const PASSWORD = "mat-khau-thanh-vien-129";
const HEALTH_PATH = "/api/health";
const WHATS_NEW_PATH = "/api/whats-new";
const V1 = { version: "20261222-090000", commit: null };
const V2 = { version: "20261222-100000", commit: null };
const MAIN = { width: 1280, height: 800 };
const NARROW = { width: 390, height: 700 };

test.use({ timezoneId: "Asia/Ho_Chi_Minh", viewport: MAIN });

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

const pathOf = (r: Request): string => new URL(r.url()).pathname;
const isHealthGet = (r: Request): boolean => r.method() === "GET" && pathOf(r) === HEALTH_PATH;
const isWhatsNewGet = (r: Request): boolean => r.method() === "GET" && pathOf(r) === WHATS_NEW_PATH;

/** Gắn trước lần tải trang đầu tiên: mọi `GET /api/health` do trang gửi (kể cả bị chặn). */
function trackHealth(page: Page): Request[] {
  const gets: Request[] = [];
  page.on("request", (r) => {
    if (isHealthGet(r)) gets.push(r);
  });
  return gets;
}

/** Cho React vẽ xong những gì đã có dữ liệu (hai khung hình + một macrotask), không phải chờ cố định. */
async function nextFrames(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)))),
  );
}

/**
 * Chạy `action` và chờ một `GET /api/health` của trang xong hẳn (200, `build.version` = `expected`) rồi vẽ xong. Đây là lần kiểm
 * phiên bản mà tính năng phải gửi (lúc tải trang, khi quay lại tab, khi luồng đẩy nối lại).
 */
async function healthChecked(page: Page, expected: string, action: () => Promise<unknown>) {
  const finished = page.waitForEvent("requestfinished", { predicate: isHealthGet, ...T10 });
  await action();
  const req = await finished;
  const res = await req.response();
  expect(res, "GET /api/health có response").not.toBeNull();
  expect(res!.status(), "GET /api/health status").toBe(200);
  const body = (await res!.json()) as { build?: { version?: unknown } };
  expect(body.build?.version, "build.version của lần kiểm").toBe(expected);
  await nextFrames(page);
}

/** Chạy `action` và chờ một `GET /api/health` của trang bị chặn (lần kiểm hỏng) rồi vẽ xong. */
async function healthFailed(page: Page, action: () => Promise<unknown>) {
  const failed = page.waitForEvent("requestfailed", { predicate: isHealthGet, ...T10 });
  await action();
  await failed;
  await nextFrames(page);
}

/** Người dùng rời tab rồi quay lại: `visibilitychange` (hidden → visible) + `focus` của cửa sổ (mẫu e2e 114). */
async function refocus(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
      if (!h) window.dispatchEvent(new Event("focus"));
    }, hidden);
  }
}

/** Chờ server thấy kết nối đẩy của `username` (luồng đã mở). */
async function pushOpen(harness: Harness, username: string) {
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === username), T10).toBe(true);
}

// ---------------------------------------------------------------------------
// Locator
// ---------------------------------------------------------------------------

const notice = (page: Page): Locator => page.getByTestId("new-version-notice");
const reloadButton = (page: Page): Locator => page.getByTestId("new-version-reload");
const whatsNewDialog = (page: Page): Locator => page.getByTestId("whats-new-dialog");
const focusInNotice = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest('[data-testid="new-version-notice"]') != null);
const activeTestId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);

/** Gợi ý hiện, chứa "Có bản mới", có nút "Tải lại". */
async function expectNotice(page: Page) {
  await expect(notice(page)).toBeVisible(T10);
  await expect(notice(page)).toContainText("Có bản mới");
  await expect(reloadButton(page)).toBeVisible();
  await expect(reloadButton(page)).toHaveAccessibleName("Tải lại");
  await expect(notice(page).getByRole("button", { name: "Tải lại" })).toBeVisible();
}

/** Bấm nút Tải lại (hoặc `press`), chờ tài liệu tải lại xong và lần kiểm phiên bản của trang mới trả `expected`. */
async function reloadVia(page: Page, expected: string, press: () => Promise<unknown> = () => reloadButton(page).click()) {
  const loaded = page.waitForEvent("load", T10);
  await healthChecked(page, expected, async () => {
    await press();
    await loaded;
  });
}

// ---------------------------------------------------------------------------
// Dấu cửa sổ: mất dấu = trang đã tải lại
// ---------------------------------------------------------------------------

async function markWindow(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __mark?: number }).__mark = 1;
  });
}
const windowMarked = (page: Page) => page.evaluate(() => (window as unknown as { __mark?: number }).__mark === 1);

// ---------------------------------------------------------------------------
// Tài khoản, phiên, đăng nhập
// ---------------------------------------------------------------------------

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

/**
 * Mở trang ở V1 (đặt trước `goto` để mốc là V1), chờ lần kiểm đầu. Trang đang mở app thì rời sang `about:blank` trước, để lần kiểm
 * do tín hiệu đẩy của `setBuildInfo` trên tài liệu cũ không bị nhầm là lần kiểm đầu của tài liệu mới.
 */
async function openAtV1(page: Page, harness: Harness, path = "/") {
  if (page.url() !== "about:blank") await page.goto("about:blank");
  await harness.setBuildInfo(V1);
  await healthChecked(page, V1.version, () => page.goto(path));
}

// ---------------------------------------------------------------------------
// AC
// ---------------------------------------------------------------------------

test("AC-1 Đang nhìn app lúc deploy: gợi ý hiện không cần rời tab; tải lại thì modal Có gì mới hiện", async ({ page, harness }) => {
  await openAtV1(page, harness);
  await pushOpen(harness, ADMIN);
  await expect(notice(page)).toHaveCount(0);
  await expect(whatsNewDialog(page)).toHaveCount(0);

  // Mô phỏng deploy, không rời tab.
  const id = "2026-12-22-moi";
  expect(
    await harness.seedWhatsNewBatches([
      whatsNewBatchFile({
        id,
        entries: [{ tool: "app", audience: "everyone", kind: "feature", text: "Thay đổi mới: giờ bạn dùng được một tiện ích mới ngay trên màn hình chính." }],
      }),
    ]),
  ).toEqual({ ok: true, published: 1, skipped: 0, invalid: [] });
  await harness.setBuildInfo(V2);
  await harness.dropPushConnections();

  await expectNotice(page);
  await expect(whatsNewDialog(page), "tab cũ không tự hỏi lại Có gì mới").toHaveCount(0);

  const before = page.url();
  await markWindow(page);
  const whatsNewLoaded = page.waitForEvent("requestfinished", { predicate: isWhatsNewGet, ...T10 });
  await reloadVia(page, V2.version);
  await whatsNewLoaded;

  expect(await windowMarked(page), "trang đã tải lại").toBe(false);
  expect(page.url(), "tải lại đúng URL trước đó").toBe(before);
  await expect(notice(page)).toHaveCount(0);
  await expect(whatsNewDialog(page)).toBeVisible(T10);
  await expect(whatsNewDialog(page).locator(`[data-testid="whats-new-batch"][data-batch-id="${id}"]`)).toBeVisible();
});

test("AC-2 Kiểm khi rời tab rồi quay lại (luồng đẩy không nối lại được)", async ({ page, harness }) => {
  const gets = trackHealth(page);
  await openAtV1(page, harness);
  await harness.refusePush(true);
  await harness.dropPushConnections();
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBe(0);

  await harness.setBuildInfo(V2);
  const beforeRefocus = gets.length;
  await refocus(page);

  await expectNotice(page);
  await expect.poll(() => gets.length - beforeRefocus, { message: "GET /api/health sau lần quay lại", ...T10 }).toBeGreaterThanOrEqual(1);
});

test("AC-3 Không tự tải lại; gợi ý theo người dùng qua điều hướng", async ({ page, harness }) => {
  await openAtV1(page, harness);
  await markWindow(page);

  await harness.setBuildInfo(V2);
  await refocus(page);
  await expectNotice(page);

  // Chờ 5 giây, dò dấu liên tục: mất dấu ở bất kỳ lúc nào thì poll không bao giờ trả "giữ" → hết giờ.
  const start = Date.now();
  await expect
    .poll(
      async () => {
        const marked = await windowMarked(page);
        if (!marked) return "mất";
        return Date.now() - start >= 5_000 ? "giữ" : "chờ";
      },
      { timeout: 8_000, intervals: [250] },
    )
    .toBe("giữ");

  await healthChecked(page, V2.version, () => refocus(page));
  await pushOpen(harness, ADMIN);
  // `"all"` = mọi chủ đề đã đăng ký (không gồm `app.session`, không phải `invalidateAll`): query phiên bản không gắn chủ đề nào
  // (AC-11) nên tín hiệu này không gửi `GET /api/health`; chỉ kiểm trang không tự tải lại trong 2 giây sau tín hiệu (relock 129).
  await harness.signalChange("all");
  const afterSignal = Date.now();
  await expect
    .poll(
      async () => {
        const marked = await windowMarked(page);
        if (!marked) return "mất";
        return Date.now() - afterSignal >= 2_000 ? "giữ" : "chờ";
      },
      { timeout: 5_000, intervals: [250] },
    )
    .toBe("giữ");
  expect(await windowMarked(page), "không tự tải lại sau 5 giây, quay lại tab, tín hiệu đẩy").toBe(true);
  await expectNotice(page);

  await page.getByTestId("sidebar-account").click();
  await expect(page).toHaveURL(/\/account$/, T10);
  await expectNotice(page);
  expect(await windowMarked(page), "điều hướng sidebar không tải lại trang").toBe(true);
});

test("AC-4 Không có đợt nào: tải lại không hiện modal, áp cho member ở mọi tool", async ({ harness, browser, baseURL }) => {
  await harness.createAccount({ username: "mem-w", password: PASSWORD, role: "member" });
  await harness.setAccess("mem-w", [{ tool: "worklog-assistant" }]);
  const ctx = await contextAs(harness, browser, baseURL!, "mem-w");
  try {
    const page = await ctx.newPage();
    await openAtV1(page, harness);
    await expect(page).toHaveURL(/\/worklog-assistant/, T10);
    await expect(notice(page)).toHaveCount(0);

    await harness.setBuildInfo(V2);
    await refocus(page);
    await expectNotice(page);

    const before = page.url();
    await markWindow(page);
    const whatsNewLoaded = page.waitForEvent("requestfinished", { predicate: isWhatsNewGet, ...T10 });
    await reloadVia(page, V2.version);
    await whatsNewLoaded;
    await nextFrames(page);

    expect(await windowMarked(page), "trang đã tải lại").toBe(false);
    await expect(notice(page)).toHaveCount(0);
    expect(page.url(), "URL vẫn là trang trước khi tải lại").toBe(before);
    await expect(whatsNewDialog(page)).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("AC-5 Trang đăng nhập cũng có gợi ý", async ({ page, context, harness }) => {
  await context.clearCookies();
  await openAtV1(page, harness, "/login");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect(notice(page)).toHaveCount(0);

  await harness.setBuildInfo(V2);
  await refocus(page);
  await expectNotice(page);
  await expect(page.getByTestId("login-page")).toBeVisible();

  await markWindow(page);
  await reloadVia(page, V2.version);
  expect(await windowMarked(page), "trang đã tải lại").toBe(false);
  expect(new URL(page.url()).pathname).toBe("/login");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect(notice(page)).toHaveCount(0);
});

test("AC-6 Mốc không đặt lại khi đăng nhập trong cùng tab", async ({ page, context, harness }) => {
  await context.clearCookies();
  await openAtV1(page, harness, "/login");
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await expect(notice(page)).toHaveCount(0);
  await markWindow(page);

  await harness.setBuildInfo(V2); // không rời tab
  await login(page, ADMIN, ADMIN_PASSWORD);

  await expect(page).not.toHaveURL(/\/login$/, T10);
  await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
  await expectNotice(page);
  expect(await windowMarked(page), "đăng nhập không tải lại trang").toBe(true);
});

test("AC-7 Chạy từ mã nguồn / cùng phiên bản: không báo nhầm", async ({ page, harness }) => {
  // Server ở "dev" (mặc định sau reset).
  await healthChecked(page, "dev", () => page.goto("/"));
  await pushOpen(harness, ADMIN);
  await harness.dropPushConnections(); // mô phỏng restart: luồng nối lại
  await pushOpen(harness, ADMIN);
  await healthChecked(page, "dev", () => refocus(page));
  await expect(notice(page)).toHaveCount(0);

  // Server ở V1; tải lại trang chính → mốc V1.
  await harness.setBuildInfo(V1);
  await healthChecked(page, V1.version, () => page.reload());
  await expect(notice(page)).toHaveCount(0);

  await harness.setBuildInfo(V1); // cùng phiên bản
  await healthChecked(page, V1.version, () => refocus(page));
  await expect(notice(page)).toHaveCount(0);
});

test("AC-8 Lần kiểm lỗi: không báo, không đổi; quay về bản của tab thì gợi ý biến mất", async ({ page, harness }) => {
  await openAtV1(page, harness);
  const alertsBefore = await page.getByRole("alert").count();
  const block = (route: Route) =>
    route.request().method() === "GET" ? route.abort() : route.fallback();

  // Chặn: lần kiểm hỏng không báo gì.
  await page.route(`**${HEALTH_PATH}`, block);
  await harness.setBuildInfo(V2);
  await healthFailed(page, () => refocus(page));
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByRole("alert"), "không có role=alert mới").toHaveCount(alertsBefore);

  // Gỡ chặn: lần kiểm thành công thấy V2.
  await page.unroute(`**${HEALTH_PATH}`, block);
  await healthChecked(page, V2.version, () => refocus(page));
  await expectNotice(page);

  // Chặn lại: gợi ý đang hiện vẫn hiện.
  await page.route(`**${HEALTH_PATH}`, block);
  await healthFailed(page, () => refocus(page));
  await expectNotice(page);

  // Rollback về bản của tab: gợi ý biến mất.
  await page.unroute(`**${HEALTH_PATH}`, block);
  await harness.setBuildInfo(V1);
  await healthChecked(page, V1.version, () => refocus(page));
  await expect(notice(page)).toHaveCount(0, T10);
});

test("AC-9 Gợi ý nằm trong khung nhìn, dùng được bằng bàn phím", async ({ page, harness }) => {
  for (const viewport of [MAIN, NARROW]) {
    const label = `${viewport.width}×${viewport.height}`;
    await page.setViewportSize(viewport);
    await openAtV1(page, harness);
    await expect(notice(page), label).toHaveCount(0);
    // Focus về đầu trang để kiểm "không giật focus" và đi Tab từ đầu.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    await harness.setBuildInfo(V2);
    await refocus(page);
    await expectNotice(page);

    await expect(notice(page), `${label}: role`).toHaveAttribute("role", "status");
    await expect(notice(page), `${label}: trong khung nhìn`).toBeInViewport({ ratio: 1 });
    const scroll = await page.evaluate(() => ({
      x: window.scrollX,
      y: window.scrollY,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(scroll, `${label}: không cuộn, không cuộn ngang`).toEqual({ x: 0, y: 0, overflowX: 0 });
    expect(await focusInNotice(page), `${label}: focus không bị chuyển vào gợi ý`).toBe(false);

    // Tab tới nút Tải lại (giới hạn số lần để không lặp vô hạn).
    let reached = false;
    for (let i = 0; i < 120 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = (await activeTestId(page)) === "new-version-reload";
    }
    expect(reached, `${label}: tới nút Tải lại bằng Tab`).toBe(true);

    await markWindow(page);
    await reloadVia(page, V2.version, () => page.keyboard.press("Enter"));
    expect(await windowMarked(page), `${label}: Enter tải lại trang`).toBe(false);
    await expect(notice(page), label).toHaveCount(0);
  }
});
