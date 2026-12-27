// @story: 199
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { BrowserContext, Page, Request, Route } from "@playwright/test";

/**
 * Tách phần tải lần đầu theo từng tool (199). App e2e phục vụ bản build thật.
 *
 * Hợp đồng tên file (spec): "file của tool X" là file JS trong `/assets/` có tên bắt đầu bằng `tool-<thư mục>-`. Test không phụ
 * thuộc phần băm hay tên file nào khác. Đếm theo request của trang (kể cả lần lấy từ cache), chỉ theo dõi `/assets/**`, nên
 * luồng đẩy và poll `/api/*` không làm test chờ mãi.
 *
 * Làm chậm, chặn, giả mất file: `page.route`, giữ request lại rồi thả bằng tay (không dựa vào "chậm 3 giây"). Mốc 400 ms được
 * đo ngay trong trang (từ sự kiện click tới khung hình đầu tiên thấy dòng chữ); hạn 10 giây của "Tải lại" đi bằng `page.clock`.
 */

const T10 = { timeout: 10_000 };
const NOW = "2026-12-11T03:00:00Z";

const LOADING_TEXT = "Đang tải trang…";
const FAILED_TITLE = "Không tải được trang";
const FAILED_BODY = "Có thể Bridge Tools vừa có bản mới, đang tắt hoặc mất mạng.";
const RELOAD = "Tải lại";
const NO_REPLY = "Bridge Tools chưa trả lời. Hãy thử lại sau ít phút.";
const ENGLISH_ERRORS = /something went wrong|show error|failed to fetch|dynamically imported|error loading/i;

const TOOL_DIRS = ["translator", "worklog-assistant", "todo", "slack-catchup", "admin", "identity"] as const;
type ToolDir = (typeof TOOL_DIRS)[number];
const TOOL_FILE = new RegExp(`^/assets/tool-(${TOOL_DIRS.join("|")})-[^/]*\\.js$`);
const toolGlob = (tool: ToolDir) => `**/assets/tool-${tool}-*.js`;

const WORKLOG_CALENDAR_URL = "/worklog-assistant/calendar";

// ---------------------------------------------------------------------------
// Theo dõi /assets/**
// ---------------------------------------------------------------------------

/** Gắn trước lần tải trang đầu tiên. */
function trackAssets(page: Page) {
  const requested: string[] = [];
  const inFlight = new Set<Request>();
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    // Script của SharedWorker (luồng đẩy) không bao giờ báo "xong" cho trang: không tính.
    if (!path.startsWith("/assets/") || path.includes(".worker-")) return;
    requested.push(path);
    inFlight.add(r);
  });
  page.on("requestfinished", (r) => inFlight.delete(r));
  page.on("requestfailed", (r) => inFlight.delete(r));

  const toolFiles = (tool: ToolDir) => requested.filter((p) => TOOL_FILE.exec(p)?.[1] === tool);
  return {
    requested,
    toolFiles,
    /** Các tool có file đã được xin, theo thứ tự chữ cái. */
    tools: () => [...new Set(requested.flatMap((p) => TOOL_FILE.exec(p)?.[1] ?? []))].sort(),
    scripts: () => requested.filter((p) => p.endsWith(".js") || p.endsWith(".css")),
    /** Trang đã yên: không còn file nào đang tải và nửa giây liền không có request mới. */
    async idle() {
      await expect
        .poll(async () => {
          const before = requested.length;
          await pause(page, 500);
          return inFlight.size === 0 && requested.length === before;
        }, { timeout: 15_000 })
        .toBe(true);
    },
  };
}

/** Cửa sổ quan sát chạy trong trang (như 061). */
async function pause(page: Page, ms: number) {
  await page.evaluate((n) => new Promise<void>((resolve) => setTimeout(resolve, n)), ms);
}

/** Giữ mọi request khớp `url` lại tới khi `release()`. */
async function hold(page: Page, url: string | ((u: URL) => boolean)) {
  const waiting: Route[] = [];
  let open = false;
  let count = 0;
  await page.route(url, async (route) => {
    count += 1;
    if (open) await route.continue();
    else waiting.push(route);
  });
  return {
    count: () => count,
    async requested(what: string) {
      await expect.poll(() => count, { message: `trang chưa xin ${what}`, ...T10 }).toBeGreaterThan(0);
    },
    async release() {
      open = true;
      await Promise.all(waiting.splice(0).map((r) => r.continue()));
    },
  };
}

/** File của tool không còn trên server (bản cũ sau deploy): 404 như AC-8. */
async function removeToolFile(page: Page, tool: ToolDir) {
  await page.route(toolGlob(tool), (route) =>
    route.fulfill({ status: 404, contentType: "text/plain", headers: { "cache-control": "no-store" }, body: "not found" }),
  );
}

// ---------------------------------------------------------------------------
// Quan sát trong trang: phần tử nào đã từng hiện, hiện sau cú bấm bao lâu
// ---------------------------------------------------------------------------

type Watch = { clickAt: number | null; first: Record<string, number> };

/** Gọi ngay trước cú bấm cần đo. Ghi theo từng khung hình: phần tử `data-testid` đã từng nhìn thấy sau cú bấm. */
async function watch(page: Page, testIds: string[]) {
  await page.evaluate((ids) => {
    const w = window as unknown as { __watch: Watch; __watchRun?: number };
    const run = (w.__watchRun ?? 0) + 1;
    w.__watchRun = run;
    w.__watch = { clickAt: null, first: {} };
    document.addEventListener("click", () => (w.__watch.clickAt = performance.now()), { capture: true, once: true });
    const tick = () => {
      if (w.__watchRun !== run) return;
      const { clickAt, first } = w.__watch;
      if (clickAt !== null) {
        for (const id of ids) {
          const el = document.querySelector(`[data-testid="${id}"]`);
          if (!(id in first) && el?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
            first[id] = performance.now() - clickAt;
          }
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, testIds);
}

const watched = (page: Page): Promise<Watch> => page.evaluate(() => (window as unknown as { __watch: Watch }).__watch);

// ---------------------------------------------------------------------------
// Locator
// ---------------------------------------------------------------------------

const nav = (page: Page, testId: string) => page.getByTestId("app-sidebar").getByTestId(testId);
/** Bảng việc đã đọc xong (bảng trống hay đã có chủ đề). */
const todoReady = (page: Page) => expect(page.getByTestId("todo-page")).toHaveAttribute("data-state", /^(empty|ready)$/, T10);
const loadingLine = (page: Page) => page.getByTestId("page-loading");
const failedPage = (page: Page) => page.getByTestId("page-load-failed");
const reloadButton = (page: Page) => page.getByTestId("page-load-reload");
const noReply = (page: Page) => page.getByTestId("page-load-no-reply");

async function expectLoadingLine(page: Page) {
  await expect(loadingLine(page)).toBeVisible(T10);
  await expect(loadingLine(page)).toContainText(LOADING_TEXT);
  await expect(page.getByRole("status").filter({ hasText: LOADING_TEXT })).toBeVisible();
}

/** Trang lỗi của AC-4: menu còn nguyên, báo cho trình đọc màn hình, không có câu tiếng Anh. */
async function expectFailedPage(page: Page) {
  await expect(failedPage(page)).toBeVisible(T10);
  await expect(page.getByRole("alert").filter({ hasText: FAILED_TITLE })).toBeVisible();
  await expect(failedPage(page)).toContainText(FAILED_TITLE);
  await expect(failedPage(page)).toContainText(FAILED_BODY);
  await expect(reloadButton(page)).toHaveAccessibleName(RELOAD);
  await expect(nav(page, "nav-todo-board")).toBeVisible();
  await expect(nav(page, "nav-worklog-calendar")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(ENGLISH_ERRORS);
}

/** Dấu chỉ mất khi tài liệu được tải lại. */
const markDocument = (page: Page) => page.evaluate(() => void ((window as unknown as { __mark?: boolean }).__mark = true));
const documentKept = (page: Page) => page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark === true);

function countLoads(page: Page) {
  let n = 0;
  page.on("load", () => (n += 1));
  return () => n;
}

// ---------------------------------------------------------------------------
// Dữ liệu
// ---------------------------------------------------------------------------

const issue = (nodeId: string, number: number, title: string): SeedIssue => ({
  nodeId,
  repo: "acme/web",
  number,
  url: `https://ghes.example/acme/web/issues/${number}`,
  title,
  body: `${title}の詳細です。`,
  assignees: [],
  updatedAt: NOW,
  comments: [],
});

async function seedIssues(harness: Harness) {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issue("I_A", 12, "ログイン画面が崩れる")]);
  await harness.runPoll();
}

async function actAsMember(harness: Harness, context: BrowserContext, baseURL: string, username: string, tool: string) {
  await harness.createAccount({ username, password: "mat-khau-thanh-vien-199", role: "member" });
  await harness.setAccess(username, [{ tool }]);
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---------------------------------------------------------------------------
// AC-1
// ---------------------------------------------------------------------------

const DIRECT: Array<{ url: string; tool: ToolDir; ready: (page: Page) => Promise<void> }> = [
  { url: "/todo", tool: "todo", ready: todoReady },
  { url: "/backlog", tool: "translator", ready: (p) => expect(p.getByTestId("backlog-row")).toHaveCount(1, T10) },
  { url: "/worklog-assistant/day", tool: "worklog-assistant", ready: (p) => expect(p.getByTestId("worklog-day")).toBeVisible(T10) },
  { url: "/slack-catchup", tool: "slack-catchup", ready: (p) => expect(p.getByTestId("catchup-memos-page")).toBeVisible(T10) },
  { url: "/admin/invites", tool: "admin", ready: (p) => expect(p.getByTestId("admin-invites-page")).toBeVisible(T10) },
  { url: "/account", tool: "identity", ready: (p) => expect(p.getByTestId("account-page")).toBeVisible(T10) },
];

for (const { url, tool, ready } of DIRECT) {
  test(`AC-1 Mở thẳng một trang: ${url}`, async ({ page, harness }) => {
    await seedIssues(harness);
    const assets = trackAssets(page);
    await page.goto(url);
    await ready(page);
    await assets.idle();
    expect(assets.tools(), `file của tool được tải khi mở thẳng ${url}`).toEqual([tool]);

    // "Dùng được": menu đi được sang chỗ khác ngay trên trang vừa mở.
    await expect(nav(page, "nav-todo-board")).toBeVisible();
  });
}

// ---------------------------------------------------------------------------
// AC-2
// ---------------------------------------------------------------------------

test("AC-2 Mỗi tool chỉ tải một lần", async ({ page }) => {
  const assets = trackAssets(page);
  await page.goto("/todo");
  await todoReady(page);
  await assets.idle();
  expect(assets.tools()).toEqual(["todo"]);

  await nav(page, "nav-worklog-calendar").click();
  await expect(page.getByTestId("worklog-calendar")).toBeVisible(T10);
  await assets.idle();
  expect(assets.toolFiles("worklog-assistant"), "file của worklog ở lần bấm đầu").toHaveLength(1);
  const afterFirst = assets.scripts().length;

  await nav(page, "nav-worklog-rules").click();
  await expect(page.getByTestId("worklog-rules")).toHaveAttribute("data-state", "ready", T10);
  await nav(page, "nav-todo-board").click();
  await todoReady(page);
  await assets.idle();

  expect(assets.toolFiles("worklog-assistant")).toHaveLength(1);
  expect(assets.toolFiles("todo")).toHaveLength(1);
  expect(assets.scripts().slice(afterFirst), "không tải thêm JS hay CSS").toEqual([]);
});

// ---------------------------------------------------------------------------
// AC-3
// ---------------------------------------------------------------------------

test("AC-3 Chuyển trang chậm: trang cũ còn nguyên, có dòng Đang tải trang… sau 400 ms; chuyển nhanh thì không", async ({ page }) => {
  const worklog = await hold(page, toolGlob("worklog-assistant"));
  await page.goto("/todo");
  await todoReady(page);
  const board = page.getByTestId("todo-page");
  const before = await board.boundingBox();

  await watch(page, ["page-loading", "worklog-calendar"]);
  await nav(page, "nav-worklog-calendar").click();
  await worklog.requested("file tool-worklog-assistant");

  await expectLoadingLine(page);
  await expect(board).toBeVisible();
  await todoReady(page);
  expect(await board.boundingBox(), "trang cũ không nhảy").toEqual(before);
  await expect(nav(page, "nav-worklog-calendar")).toBeFocused();
  const slow = await watched(page);
  expect(slow.first["page-loading"], "dòng đang tải chỉ hiện sau 400 ms").toBeGreaterThanOrEqual(390);

  await worklog.release();
  await expect(page.getByTestId("worklog-calendar")).toBeVisible(T10);
  await expect(loadingLine(page)).toBeHidden();

  // Cả hai tool đã tải: đi lại giữa chúng xong ngay, dòng đang tải không hiện.
  for (const [item, target] of [
    ["nav-todo-board", "todo-page"],
    ["nav-worklog-calendar", "worklog-calendar"],
  ] as const) {
    await watch(page, ["page-loading", target]);
    await nav(page, item).click();
    await expect(page.getByTestId(target)).toBeVisible(T10);
    await pause(page, 600);
    const fast = await watched(page);
    expect(fast.first[target], `${item}: chuyển xong trước 400 ms`).toBeLessThan(400);
    expect(fast.first["page-loading"], `${item}: không hiện dòng đang tải`).toBeUndefined();
  }
});

test("AC-3 Chuyển trang chậm: bấm mục khác trước khi file về thì mở mục đó", async ({ page }) => {
  const assets = trackAssets(page);
  const worklog = await hold(page, toolGlob("worklog-assistant"));
  await page.goto("/todo");
  await todoReady(page);

  await watch(page, ["worklog-calendar", "page-load-failed"]);
  await nav(page, "nav-worklog-calendar").click();
  await worklog.requested("file tool-worklog-assistant");
  await expectLoadingLine(page);

  await nav(page, "nav-catchup-memos").click();
  await expect(page.getByTestId("catchup-memos-page")).toBeVisible(T10);

  await worklog.release();
  await assets.idle();
  await expect(page.getByTestId("catchup-memos-page")).toBeVisible();
  await expect(page).toHaveURL(/\/slack-catchup$/);
  await expect(loadingLine(page)).toBeHidden();
  const seen = await watched(page);
  expect(seen.first["worklog-calendar"], "không lúc nào hiện Lịch worklog").toBeUndefined();
  expect(seen.first["page-load-failed"]).toBeUndefined();
});

test("AC-3 Chuyển trang chậm: API của trang đích chậm cũng có dòng đang tải, đổi search trên cùng trang thì không", async ({ page, harness }) => {
  await seedIssues(harness);
  const assets = trackAssets(page);
  await page.goto("/backlog");
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await nav(page, "nav-todo-board").click();
  await todoReady(page);
  await assets.idle();

  const savedFilter = await hold(page, (u) => u.pathname === "/api/backlog/saved-filter");
  await nav(page, "nav-backlog").click();
  await savedFilter.requested("bộ lọc đã lưu");
  await expectLoadingLine(page);
  await expect(page.getByTestId("todo-page")).toBeVisible();
  await savedFilter.release();
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await expect(loadingLine(page)).toBeHidden();

  // Đổi bộ lọc trên cùng trang, dữ liệu về chậm.
  const list = await hold(page, (u) => u.pathname === "/api/backlog");
  await watch(page, ["page-loading"]);
  await page.getByTestId("backlog-state").getByRole("button", { name: /Tất cả/ }).click();
  await list.requested("danh sách backlog đã lọc");
  await pause(page, 900);
  expect((await watched(page)).first["page-loading"], "đổi bộ lọc").toBeUndefined();
  await list.release();
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);

  // Mở panel issue trên cùng trang, nội dung issue về chậm.
  const detail = await hold(page, (u) => u.pathname.startsWith("/api/issues/"));
  await watch(page, ["page-loading"]);
  await page.getByTestId("backlog-row-title").click();
  await expect(page.getByTestId("issue-panel")).toBeVisible(T10);
  await detail.requested("nội dung issue");
  await pause(page, 900);
  expect((await watched(page)).first["page-loading"], "mở panel issue").toBeUndefined();
  await detail.release();
});

// ---------------------------------------------------------------------------
// AC-4
// ---------------------------------------------------------------------------

test("AC-4 Tab mở từ trước lần deploy", async ({ page }) => {
  const loads = countLoads(page);
  await page.goto("/todo");
  await todoReady(page);
  await removeToolFile(page, "worklog-assistant");
  await markDocument(page);
  const before = loads();

  await nav(page, "nav-worklog-calendar").click();
  await expectFailedPage(page);
  await pause(page, 1_500);
  expect(await documentKept(page), "trang không tự tải lại").toBe(true);
  expect(loads()).toBe(before);
  await expectFailedPage(page);

  // Bản mới đã đủ file.
  await page.unroute(toolGlob("worklog-assistant"));
  await reloadButton(page).click();
  await expect(page.getByTestId("worklog-calendar")).toBeVisible(T10);
  expect(new URL(page.url()).pathname).toBe(WORKLOG_CALENDAR_URL);
  expect(await documentKept(page), "trình duyệt đã tải lại").toBe(false);
  await pause(page, 1_000);
  expect(loads(), "tải lại đúng một lần").toBe(before + 1);
});

// ---------------------------------------------------------------------------
// AC-5
// ---------------------------------------------------------------------------

test("AC-5 Rời trang có thay đổi chưa lưu", async ({ page }) => {
  const assets = trackAssets(page);
  const browserDialogs: string[] = [];
  page.on("dialog", (d) => {
    browserDialogs.push(d.type());
    void d.accept();
  });
  await removeToolFile(page, "todo");
  await page.goto("/worklog-assistant/rules");
  await expect(page.getByTestId("worklog-rules")).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("worklog-rules-add-row").click();
  const project = page.getByTestId("worklog-rules-row").getByTestId("worklog-rules-project");
  await project.fill("Dự án sửa dở");
  await expect(page.getByTestId("worklog-rules-dirty")).toBeVisible();
  await assets.idle();
  const before = assets.requested.length;

  const leaveDialog = page.getByTestId("worklog-leave-dialog");
  await nav(page, "nav-todo-board").click();
  await expect(leaveDialog).toBeVisible(T10);
  await leaveDialog.getByRole("button", { name: "Ở lại" }).click();
  await expect(leaveDialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/worklog-assistant\/rules/);
  await expect(project).toHaveValue("Dự án sửa dở");
  await assets.idle();
  expect(assets.requested.slice(before), "chọn Ở lại thì không tải gì").toEqual([]);

  await nav(page, "nav-todo-board").click();
  await leaveDialog.getByRole("button", { name: "Rời trang, bỏ thay đổi" }).click();
  await expect(failedPage(page)).toBeVisible(T10);
  await expect(leaveDialog).toHaveCount(0);

  await page.unroute(toolGlob("todo"));
  await reloadButton(page).click();
  await todoReady(page);
  expect(new URL(page.url()).pathname).toBe("/todo");
  expect(browserDialogs, "trình duyệt không hỏi thêm").toEqual([]);
});

// ---------------------------------------------------------------------------
// AC-6
// ---------------------------------------------------------------------------

test("AC-6 App đang tắt: trang lỗi đứng yên, báo chưa trả lời, chạy lại thì mở được", async ({ page }) => {
  await page.clock.install();
  const loads = countLoads(page);
  await page.goto("/todo");
  await todoReady(page);
  await markDocument(page);
  const before = loads();

  await page.route("**/*", (route) => route.abort("connectionrefused"));
  await nav(page, "nav-worklog-calendar").click();
  await expectFailedPage(page);

  await reloadButton(page).click();
  await expect(noReply(page)).toHaveText(NO_REPLY, T10);
  await expect(page.getByRole("status").filter({ hasText: NO_REPLY })).toBeVisible();
  await expectFailedPage(page);
  expect(await documentKept(page)).toBe(true);
  expect(new URL(page.url()).pathname).toBe(WORKLOG_CALENDAR_URL);

  // Server nhận kết nối mà không trả lời: nút khoá, quá 10 giây coi như không trả lời.
  const health = await hold(page, (u) => u.pathname === "/api/health");
  await reloadButton(page).click();
  await health.requested("GET /api/health");
  await expect(reloadButton(page)).toBeDisabled();
  await page.clock.fastForward(8_000);
  await expect(reloadButton(page)).toBeDisabled();
  await page.clock.fastForward(2_500);
  await expect(reloadButton(page)).toBeEnabled(T10);
  await expect(noReply(page)).toHaveText(NO_REPLY);
  expect(await documentKept(page)).toBe(true);
  expect(loads()).toBe(before);

  // Server chạy lại.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await reloadButton(page).click();
  await expect(page.getByTestId("worklog-calendar")).toBeVisible(T10);
  expect(new URL(page.url()).pathname).toBe(WORKLOG_CALENDAR_URL);
  expect(loads()).toBe(before + 1);
});

test("AC-6 App đang tắt: server trả lời nhưng file vẫn hỏng thì tải lại một lần rồi hiện lại trang lỗi", async ({ page }) => {
  const assets = trackAssets(page);
  const loads = countLoads(page);
  await page.goto("/todo");
  await todoReady(page);
  await removeToolFile(page, "worklog-assistant");

  await nav(page, "nav-worklog-calendar").click();
  await expectFailedPage(page);
  await markDocument(page);
  const before = loads();
  const filesBefore = assets.toolFiles("worklog-assistant").length;

  await reloadButton(page).click();
  await expect.poll(loads, T10).toBe(before + 1);
  await expectFailedPage(page);
  await assets.idle();
  await pause(page, 2_000);
  expect(loads(), "không lặp").toBe(before + 1);
  expect(await documentKept(page)).toBe(false);
  // Một lần thử sau khi tải lại: nhiều nhất hai request (modulepreload rồi import()).
  const again = assets.toolFiles("worklog-assistant").length - filesBefore;
  expect(again).toBeGreaterThanOrEqual(1);
  expect(again).toBeLessThanOrEqual(2);
  expect(new URL(page.url()).pathname).toBe(WORKLOG_CALENDAR_URL);
});

// ---------------------------------------------------------------------------
// AC-7
// ---------------------------------------------------------------------------

test("AC-7 Quyền và phần chạy ở mọi trang: member không có todo không tải file của todo", async ({ page, context, baseURL, harness }) => {
  await actAsMember(harness, context, baseURL!, "mai", "worklog-assistant");
  const assets = trackAssets(page);

  await page.goto("/todo");
  await expect(page.getByTestId("no-access-page")).toBeVisible(T10);
  expect(new URL(page.url()).pathname).toBe("/todo");
  await assets.idle();
  expect(assets.toolFiles("todo")).toEqual([]);

  // Đối chứng: trang của tool được cấp thì tải đúng file của tool đó.
  await nav(page, "nav-worklog-day").click();
  await expect(page.getByTestId("worklog-day")).toBeVisible(T10);
  await assets.idle();
  expect(assets.toolFiles("worklog-assistant")).toHaveLength(1);
  expect(assets.toolFiles("todo")).toEqual([]);
});

test("AC-7 Quyền và phần chạy ở mọi trang: chuông, project, số ngày thiếu, tạm dừng và banner hiện ở /todo", async ({ page, harness }) => {
  // Một issue chưa đọc và hàng đợi tạm dừng.
  await seedIssues(harness);
  await harness.runTranslation();
  expect((await page.request.post("/api/queue/pause", { data: {} })).ok()).toBe(true);
  // Ngày thiếu giờ và giờ nhắc đã tới của admin (dựng như 092).
  const token = "e2e-pat-admin-199-0123456789abcdef";
  const api = "/api/worklog-assistant";
  const put = async (path: string, data: unknown) => {
    const res = await page.request.put(`${api}${path}`, { headers: { "content-type": "application/json" }, data });
    expect(res.status(), `seed PUT ${path}: ${await res.text()}`).toBe(200);
  };
  await put("/admin/jira", { baseUrl: "https://jira.e2e.test" });
  await harness.setJiraMyself({ token, user: { key: "JIRAUSER10199", name: "admin.jira", displayName: "Admin Le" } });
  await harness.setJiraWorklogs({ token, issues: [] });
  await harness.setClock("2026-12-01T03:00:00Z");
  await put("/connection", { token });
  await harness.setClock(NOW);
  await put("/reminder/times", { times: ["09:00"] });
  await harness.setReminderAutoRefresh(true);

  const assets = trackAssets(page);
  await page.goto("/todo");
  await todoReady(page);
  await expect(page.getByTestId("bell-count")).toHaveText("1", T10);
  await expect(page.getByTestId("sidebar-project")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-short-days-badge")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("nav-queue-paused")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-reminder-banner")).toBeVisible(T10);
  await assets.idle();
  expect(assets.toolFiles("translator"), "không tải file của translator").toEqual([]);
  expect(assets.toolFiles("worklog-assistant"), "không tải file của worklog-assistant").toEqual([]);

  // Đối chứng: chỉ khi mở trang của translator mới tải file của nó.
  await nav(page, "nav-backlog").click();
  await expect(page.getByTestId("backlog-row")).toHaveCount(1, T10);
  await assets.idle();
  expect(assets.toolFiles("translator")).toHaveLength(1);
});

// ---------------------------------------------------------------------------
// Hồi quy từ review
// ---------------------------------------------------------------------------

test("AC-3 Đăng nhập khi file của tool về chậm: form còn nguyên tới lúc trang mới hiện, menu không hiện trước", async ({ page, context, harness }) => {
  await harness.createAccount({ username: "nhan-vien", password: "mat-khau-nhan-vien-1", role: "admin" });
  await context.clearCookies();
  const translator = await hold(page, toolGlob("translator"));
  await page.goto("/login");
  await page.getByTestId("login-username").fill("nhan-vien");
  await page.getByTestId("login-password").fill("mat-khau-nhan-vien-1");
  await page.getByTestId("login-submit").click();
  await translator.requested("file tool-translator");

  await expectLoadingLine(page);
  await expect(page.getByTestId("login-username")).toHaveValue("nhan-vien");
  await expect(page.getByTestId("app-sidebar")).toHaveCount(0);

  await translator.release();
  await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
  await expect(page.getByTestId("login-username")).toHaveCount(0);
});

test("AC-6 Rời trang lỗi trong lúc chờ server trả lời thì trang mới không bị tải lại", async ({ page }) => {
  await page.goto("/todo");
  await todoReady(page);
  await removeToolFile(page, "worklog-assistant");
  await nav(page, "nav-worklog-calendar").click();
  await expectFailedPage(page);
  await markDocument(page);

  const health = await hold(page, (u) => u.pathname === "/api/health");
  await reloadButton(page).click();
  await health.requested("GET /api/health");
  await nav(page, "nav-todo-board").click();
  await todoReady(page);
  await health.release();
  await pause(page, 1_000);
  expect(await documentKept(page), "trang đang dùng không bị tải lại").toBe(true);
  await expect(page.getByTestId("todo-page")).toBeVisible();
});
