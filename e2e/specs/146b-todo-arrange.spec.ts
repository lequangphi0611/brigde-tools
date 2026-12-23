// @story: 146
// Lát b: link, dải đáy sticky, thứ tự việc và sticky, chuyển sticky, dán nhiều dòng, báo sau hoàn tác, sửa thứ đã bị xoá
// (AC-12, AC-13, AC-17 … AC-23, AC-25 … AC-29; AC-24 khoá bằng unit).
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const DONE_API = "**/api/todo/tasks/*/done";
const TASK_API = "**/api/todo/tasks/*";
const TASK_DELETED_API = "**/api/todo/tasks/*/deleted";
const TASK_PLACE_API = "**/api/todo/tasks/*/place";

const STICKY = "Việc chung";
const OTHER = "Dự án";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

const MORE_BELOW = "Còn việc bên dưới";
const ERR_ARRANGE = "Chưa đổi được thứ tự. Hãy thử lại.";
const ERR_PLACE_CHANGED = "Bảng vừa đổi ở nơi khác. Hãy thử lại.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";
const ERR_STICKY_GONE = "Sticky này không còn trên bảng.";
const ERR_STICKY_SERVER = "Chưa lưu được sticky. Hãy bấm Lưu lần nữa.";
const ERR_UNDO = "Chưa hoàn tác được. Hãy thử lại.";
const REASON_LIMIT = "Sticky đã đủ 200 việc chưa xong.";

const doneHeading = (n: number) => `Đã xong (${n})`;
const deletedTask = (title: string) => `Đã xoá “${title}”.`;
const restoredTask = (title: string) => `Đã lấy lại “${title}”.`;
const restoredSticky = (name: string) => `Đã lấy lại sticky “${name}”.`;
const movedNotice = (title: string, name: string) => `Đã chuyển “${title}” sang “${name}”.`;
const stickyFull = (name: string) => `“${name}” đã đủ 200 việc chưa xong.`;

interface ApiTask {
  id: number;
  title: string;
  createdAt: string;
  doneAt: string | null;
}
interface ApiSticky {
  id: number;
  name: string;
  color: number;
  tasks: ApiTask[];
}

// ---- Dữ liệu "Given" qua API thật của app fake ----

let keySeq = 0;
/** Khoá phía client của dữ liệu gieo: 32 ký tự hex, không trùng trong một lần chạy. */
const clientKey = () => (Date.now().toString(16) + (++keySeq).toString(16).padStart(8, "0")).padStart(32, "0");

async function apiSticky(api: APIRequestContext, name: string, color = 1): Promise<number> {
  const res = await api.post("/api/todo/stickies", { data: { name, color, clientKey: clientKey() } });
  expect(res.ok(), `tạo sticky "${name}": ${res.status()}`).toBe(true);
  return ((await res.json()) as { id: number }).id;
}
async function apiTask(api: APIRequestContext, stickyId: number, title: string): Promise<number> {
  const res = await api.post(`/api/todo/stickies/${stickyId}/tasks`, { data: { title, clientKey: clientKey() } });
  expect(res.ok(), `ghi việc "${title}": ${res.status()}`).toBe(true);
  return ((await res.json()) as { id: number }).id;
}
async function apiSetDone(api: APIRequestContext, taskId: number) {
  const res = await api.put(`/api/todo/tasks/${taskId}/done`, { data: { done: true } });
  expect(res.ok(), `tick việc ${taskId}: ${res.status()}`).toBe(true);
}
async function apiBoard(api: APIRequestContext): Promise<ApiSticky[]> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return ((await res.json()) as { stickies: ApiSticky[] }).stickies;
}
const apiTitles = async (api: APIRequestContext) => (await apiBoard(api)).flatMap((s) => s.tasks.map((t) => t.title));
const apiStickyNames = async (api: APIRequestContext) => (await apiBoard(api)).map((s) => s.name);
const apiStamps = async (api: APIRequestContext) =>
  (await apiBoard(api))
    .flatMap((s) => s.tasks.map(({ id, createdAt, doneAt }) => ({ id, createdAt, doneAt })))
    .sort((x, y) => x.id - y.id);
const apiDone = async (api: APIRequestContext, title: string) =>
  (await apiBoard(api)).flatMap((s) => s.tasks).find((t) => t.title === title)!.doneAt !== null;

/** Sticky `name` với các việc `titles`; trả id sticky và id việc. */
async function seed(api: APIRequestContext, titles: string[], name: string = STICKY, color = 1) {
  const stickyId = await apiSticky(api, name, color);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}
const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${String(i + 1).padStart(2, "0")}`);

/** Sticky có `open` việc chưa xong và `done` việc đã xong; "Xong 01" xong sớm nhất. */
async function seedLong(harness: Harness, api: APIRequestContext, open: number, done: number, name: string = STICKY) {
  const { stickyId } = await seed(api, numbered("Việc số", open), name);
  for (const [i, title] of numbered("Xong", done).entries()) {
    await harness.setClock(`2026-12-01T04:${String(i + 1).padStart(2, "0")}:00Z`);
    await apiSetDone(api, await apiTask(api, stickyId, title));
  }
  await harness.setClock("2026-12-02T04:00:00Z");
  return stickyId;
}

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, [{ tool: "todo" }]);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const s = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
}
async function login(page: Page, username: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
}

// ---- Locator và thao tác như người dùng ----

const todoPage = (page: Page) => page.getByTestId("todo-page");
const stickies = (page: Page) => page.getByTestId("todo-sticky");
const quickAdd = (page: Page, name: string = STICKY) => page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true });
const sticky = (page: Page, name: string = STICKY) =>
  stickies(page).filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
const tasks = (page: Page) => page.getByTestId("todo-task");
const task = (page: Page, title: string) => tasks(page).filter({ has: page.getByText(title, { exact: true }) });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const openCount = (page: Page, name: string = STICKY) => sticky(page, name).getByTestId("todo-sticky-open-count");

const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const taskRowActions = (page: Page) => page.getByTestId("todo-task-action-row");
const editInput = (page: Page) => page.getByTestId("todo-task-edit-input");
const stickyMore = (page: Page, name: string = STICKY) =>
  page.getByRole("button", { name: `Thao tác cho sticky ${name}`, exact: true });
const stickyForm = (page: Page) => page.getByTestId("todo-sticky-edit-form");

const up = (page: Page) => page.getByTestId("todo-task-up");
const down = (page: Page) => page.getByTestId("todo-task-down");
const moveTarget = (page: Page) => page.getByTestId("todo-task-move-target");
const moveButton = (page: Page) => page.getByTestId("todo-task-move");
const stickyUp = (page: Page) => page.getByTestId("todo-sticky-up");
const stickyDown = (page: Page) => page.getByTestId("todo-sticky-down");
/** Vùng được trình đọc màn hình đọc khi đổi chữ. */
const announced = (page: Page, text: string) => page.locator('[aria-live], [role="status"], [role="alert"]').filter({ hasText: text });

const pasteConfirm = (page: Page) => page.getByTestId("todo-paste-confirm");
const pasteAdd = (page: Page) => page.getByTestId("todo-paste-add");
const pasteCancel = (page: Page) => page.getByTestId("todo-paste-cancel");
const pasteError = (page: Page) => page.getByTestId("todo-paste-error");
const retryAll = (page: Page, name: string = STICKY) => sticky(page, name).getByTestId("todo-retry-all");

const undoBar = (page: Page) => page.getByTestId("todo-undo");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");
const undoError = (page: Page) => page.getByTestId("todo-undo-error");
const restored = (page: Page) => page.getByTestId("todo-restored");
const restoredClose = (page: Page) => page.getByTestId("todo-restored-close");
const boardError = (page: Page) => page.getByTestId("todo-board-error");
const dock = (page: Page) => page.getByTestId("todo-dock");

const strip = (page: Page, name: string = STICKY) => sticky(page, name).getByTestId("todo-sticky-strip");
const doneJump = (page: Page, name: string = STICKY) => sticky(page, name).getByTestId("todo-sticky-done-jump");
const moreBelow = (page: Page, name: string = STICKY) => sticky(page, name).getByTestId("todo-sticky-more");
/** Dòng tiêu đề "Đã xong (n)" trong danh sách (không phải nút ở dải đáy). */
const doneTitle = (page: Page, name: string = STICKY) => sticky(page, name).getByRole("listitem").filter({ hasText: /^Đã xong \(/ });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Các dòng việc (theo thứ tự trên màn) đúng là `titles`. */
async function expectTitles(scope: Locator, titles: string[]) {
  await expect(scope.getByTestId("todo-task")).toHaveText(titles.map((t) => new RegExp(escapeRe(t))), T10);
}
async function expectStickies(page: Page, names: string[]) {
  await expect(stickies(page).getByRole("heading")).toHaveText(names, T10);
}
async function expectNotBusy(button: Locator) {
  await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
}

async function openBoard(page: Page, state: "empty" | "ready" = "ready") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", state, T10);
}
async function addTask(page: Page, title: string, name: string = STICKY) {
  await quickAdd(page, name).fill(title);
  await quickAdd(page, name).press("Enter");
}
async function expectSavedTask(page: Page, title: string) {
  await expect(task(page, title)).toHaveAttribute("data-state", "open", T10);
}
/** Đi bằng phím Tab từ chỗ đang đứng tới `target`. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible(T10);
  for (let i = 0; i < 10; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}
async function startRename(page: Page, title: string) {
  await taskMore(page, title).click();
  await taskRowActions(page).getByTestId("todo-task-rename").click();
  await expect(editInput(page).last()).toBeFocused(T10);
}
async function deleteTask(page: Page, title: string) {
  await taskMore(page, title).click();
  await taskRowActions(page).getByTestId("todo-task-delete").click();
}
async function deleteSticky(page: Page, name: string = STICKY) {
  await stickyMore(page, name).click();
  await page.getByTestId("todo-sticky-action-row").getByTestId("todo-sticky-delete").click();
}
async function startStickyEdit(page: Page, name: string = STICKY) {
  await stickyMore(page, name).click();
  await page.getByTestId("todo-sticky-action-row").getByTestId("todo-sticky-edit").click();
  await expect(page.getByTestId("todo-sticky-edit-name")).toHaveValue(name);
}
/** Dán thật qua clipboard của trình duyệt (Ctrl+V), không tự phát sự kiện. */
async function paste(page: Page, input: Locator, text: string) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await input.focus();
  await page.keyboard.press("ControlOrMeta+V");
}

// ---- Lỗi và trễ (page.route) ----

function recordRequests(page: Page, method: string, path: RegExp): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === method && path.test(new URL(r.url()).pathname)) seen.push(r.postData() ?? "");
  });
  return seen;
}
const taskPosts = (page: Page) => recordRequests(page, "POST", /^\/api\/todo\/stickies\/[^/]+\/tasks$/);
const taskPlaces = (page: Page) => recordRequests(page, "PUT", /^\/api\/todo\/tasks\/[^/]+\/place$/);
const restores = (page: Page) => recordRequests(page, "PUT", /^\/api\/todo\/(tasks|stickies)\/[^/]+\/deleted$/);

/** Route `method` + `url` do test xử lý; method khác đi tiếp. */
async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
const respond500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
const dropRequest = (route: Route) => route.abort("connectionfailed");
/** Server nhận lệnh nhưng câu trả lời không tới trang. */
const loseResponse = async (route: Route) => {
  const res = await route.fetch();
  expect(res.ok(), `${route.request().method()} ${route.request().url()}: ${res.status()}`).toBe(true);
  await route.abort("connectionfailed");
};

/** Tab thứ hai cùng phiên, kênh đẩy đã nối. */
async function secondTab(page: Page, context: BrowserContext, harness: Harness): Promise<Page> {
  const second = await context.newPage();
  await openBoard(second);
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
  return second;
}
/** `tab` không đọc được bảng mới cho tới khi chính nó gửi lệnh `method`. */
async function blindUntilWrite(tab: Page, method: string) {
  let blind = true;
  await on(tab, BOARD_API, "GET", (route) => (blind ? dropRequest(route) : route.continue()));
  tab.on("request", (r) => {
    if (r.method() === method) blind = false;
  });
}

// ---- Đo trên màn ----

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const boxOf = async (target: Locator): Promise<Box> => (await target.boundingBox())!;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const pageScroll = (page: Page) => page.evaluate(() => [window.scrollX, window.scrollY]);
/** Cuộn vùng cuộn chứa `target` để `target` lên đầu vùng đó. */
const scrollToTopOfList = (target: Locator) =>
  target.evaluate((el) => {
    let scroller = el.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    scroller!.scrollTop += el.getBoundingClientRect().top - scroller!.getBoundingClientRect().top;
  });
/** Lăn chuột giữa sticky cho tới cuối danh sách. */
async function wheelToEnd(page: Page, name: string = STICKY) {
  await sticky(page, name).hover();
  await page.mouse.wheel(0, 20_000);
}

// ---------------------------------------------------------------------------

test("AC-12 Link trong tên việc", async ({ page, context, harness: _harness }) => {
  const title = "Xem https://example.com/a?b=1, rồi http://host-noi-bo:8080/x.";
  const urls = ["https://example.com/a?b=1", "http://host-noi-bo:8080/x"];
  await seed(page.request, [title]);
  // Không gọi ra ngoài: hai địa chỉ do test trả lời.
  for (const pattern of ["https://example.com/**", "http://host-noi-bo:8080/**"]) {
    await context.route(pattern, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>ok</p>" }));
  }
  await openBoard(page);
  const dones = recordRequests(page, "PUT", /\/done$/);

  const row = task(page, title);
  const links = row.getByTestId("todo-task-link");
  await expect(links).toHaveText(urls);
  await expect(row.getByText(title, { exact: true })).toBeVisible();
  for (const [i, url] of urls.entries()) {
    await expect(links.nth(i)).toHaveRole("link");
    await expect(links.nth(i)).toHaveAttribute("href", url);
    await expect(links.nth(i)).toHaveAttribute("target", "_blank");
    await expect(links.nth(i)).toHaveAttribute("rel", /noopener/);

    const opened = context.waitForEvent("page", T10);
    await links.nth(i).click();
    const tab = await opened;
    await expect(tab).toHaveURL(url);
    await tab.close();
    await expect(page).toHaveURL(/\/todo$/);
    await expect(toggle(page, title)).not.toBeChecked();
    await expect(editInput(page)).toHaveCount(0);
  }
  expect(dones).toHaveLength(0);

  await toggle(page, title).focus();
  await tabTo(page, links.nth(0));
  await page.keyboard.press("Tab");
  await expect(links.nth(1)).toBeFocused();

  await startRename(page, title);
  await expect(editInput(page)).toHaveValue(title);
});

test("AC-12 Chỉ http và https thành link, chữ khác là chữ thường", async ({ page, harness: _harness }) => {
  const plain = ["javascript:alert(1)", "ftp://a.b", "file:///c:/x", "www.a.b", "https://"];
  await seed(page.request, [...plain, "Xem https://a.b"]);
  await openBoard(page);
  // Đối chứng: link thật trong cùng sticky.
  await expect(task(page, "Xem https://a.b").getByRole("link")).toHaveAttribute("href", "https://a.b");
  for (const title of plain) {
    await expect(task(page, title).getByText(title, { exact: true })).toBeVisible();
    await expect(task(page, title).locator("a")).toHaveCount(0);
  }
});

test("AC-13 Dấu hiệu còn việc bên dưới", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const titles = numbered("Việc số", 30);
  await seed(page.request, titles);
  await seed(page.request, ["Ít một", "Ít hai"], OTHER, 2);
  await openBoard(page);
  const first = task(page, titles[0]!);
  const last = task(page, titles[29]!);
  await expect(last).not.toBeInViewport();

  await expect(moreBelow(page)).toHaveText(MORE_BELOW);
  await expect(moreBelow(page)).toHaveRole("button");
  await expect(sticky(page, OTHER).getByText(MORE_BELOW)).toHaveCount(0);

  // Bấm vào chữ: danh sách cuộn xuống, trang không cuộn.
  const before = (await boxOf(first)).y;
  await moreBelow(page).click();
  await expect.poll(async () => (await boxOf(first)).y, T10).toBeLessThan(before - 20);
  expect(await pageScroll(page)).toEqual([0, 0]);

  await wheelToEnd(page);
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(sticky(page).getByText(MORE_BELOW)).toBeHidden();
});

test("AC-13 Ghi việc mới thì việc đó hiện trọn, không bị dấu hiệu che", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // Có việc đã xong: sau khi cuộn tới việc mới, bên dưới vẫn còn chỗ để cuộn và dải đáy vẫn có chữ.
  await seedLong(harness, page.request, 30, 2);
  await openBoard(page);
  await expect(moreBelow(page)).toBeVisible();

  await addTask(page, "Việc mới ghi");
  await expectSavedTask(page, "Việc mới ghi");
  const row = task(page, "Việc mới ghi");
  await expect(row).toBeInViewport({ ratio: 0.99 });
  await expect(strip(page)).toBeVisible();
  await expect.poll(async () => overlaps(await boxOf(row), await boxOf(strip(page))), T10).toBe(false);
});

test("AC-17 Đổi thứ tự việc bằng lên và xuống", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [A, B, C, "Việc X"]);
  await apiSetDone(page.request, ids[3]!);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);

  await taskMore(page, A).focus();
  await page.keyboard.press("Enter");
  await tabTo(page, down(page));
  await expect(down(page)).toHaveText("Xuống");
  await page.keyboard.press("Enter");
  await expectTitles(sticky(page), [B, A, C, "Việc X"]);
  await expect(announced(page, `${A}: vị trí 2 trên 3`)).toHaveCount(1);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([B, A, C, "Việc X"]);
  await expectNotBusy(down(page));
  await expect(down(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await expectTitles(sticky(page), [B, C, A, "Việc X"]);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([B, C, A, "Việc X"]);
  await expect(task(page, A).getByTestId("todo-task-action-row")).toBeVisible();
  await expect(down(page)).toBeFocused();
  await expect(down(page)).toHaveAttribute("aria-disabled", "true");
  await expectNotBusy(up(page));
  await expect(announced(page, `${A}: vị trí 3 trên 3`)).toHaveCount(1);

  // Mở ⋯ dòng khác thì hàng nút cũ đóng; Escape trả focus về ⋯.
  await taskMore(page, B).click();
  await expect(taskRowActions(page)).toHaveCount(1);
  await expect(task(page, B).getByTestId("todo-task-action-row")).toBeVisible();
  await down(page).focus();
  await page.keyboard.press("Escape");
  await expect(taskRowActions(page)).toHaveCount(0);
  await expect(taskMore(page, B)).toBeFocused();

  await page.reload();
  await expectTitles(sticky(page), [B, C, A, "Việc X"]);

  // Tick rồi bỏ tick C: C về đúng giữa B và A.
  await toggle(page, C).click();
  await expect(task(page, C)).toHaveAttribute("data-state", "done", T10);
  await expect.poll(() => apiDone(page.request, C), T10).toBe(true);
  await toggle(page, C).click();
  await expectSavedTask(page, C);
  await expect.poll(() => apiDone(page.request, C), T10).toBe(false);
  await expectTitles(sticky(page), [B, C, A, "Việc X"]);

  await addTask(page, "Việc D");
  await expectSavedTask(page, "Việc D");
  await expectTitles(sticky(page), [B, C, A, "Việc D", "Việc X"]);

  // Việc đã xong: không có "Lên", "Xuống", "Chuyển sang…".
  await taskMore(page, B).click();
  await expect(moveTarget(page)).toBeVisible();
  await taskMore(page, "Việc X").click();
  await expect(task(page, "Việc X").getByTestId("todo-task-action-row")).toBeVisible();
  await expect(up(page)).toHaveCount(0);
  await expect(down(page)).toHaveCount(0);
  await expect(moveTarget(page)).toHaveCount(0);
  await expect(moveButton(page)).toHaveCount(0);
});

test("AC-17 Lên đưa việc lên một chỗ, việc đầu không lên được", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);
  await taskMore(page, C).click();
  await expect(up(page)).toHaveText("Lên");
  await expect(down(page)).toHaveAttribute("aria-disabled", "true");
  await up(page).click();
  await expectTitles(sticky(page), [A, C, B]);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([A, C, B]);
  await expectNotBusy(up(page));
  await up(page).click();
  await expectTitles(sticky(page), [C, A, B]);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([C, A, B]);
  await expect(up(page)).toHaveAttribute("aria-disabled", "true");
  await page.reload();
  await expectTitles(sticky(page), [C, A, B]);
});

test("AC-18 Chuyển việc sang sticky khác", async ({ page, harness }) => {
  await harness.setClock("2026-12-01T04:00:00Z");
  await seed(page.request, [A, B], "S");
  await seed(page.request, [C], "T", 2);
  const full = await apiSticky(page.request, "U", 3);
  for (let i = 1; i <= 200; i++) await apiTask(page.request, full, `Việc đầy ${i}`);
  const before = await apiStamps(page.request);
  await harness.setClock("2026-12-02T04:00:00Z");
  await openBoard(page);
  const places = taskPlaces(page);

  await taskMore(page, A).click();
  const select = moveTarget(page);
  await expect(select).toHaveAccessibleName(`Chuyển “${A}” sang sticky`);
  // Chỉ đổi lựa chọn bằng phím mũi tên thì chưa chuyển.
  const initial = await select.inputValue();
  await select.focus();
  await page.keyboard.press("ArrowDown");
  await expect(select).not.toHaveValue(initial);
  await expect(taskRowActions(page)).toHaveCount(1);
  await expectTitles(sticky(page, "S"), [A, B]);
  expect(places).toHaveLength(0);

  await select.selectOption({ label: "T" });
  await expect(moveButton(page)).toHaveText("Chuyển");
  await moveButton(page).click();
  await expectTitles(sticky(page, "T"), [C, A]);
  await expectTitles(sticky(page, "S"), [B]);
  await expect(openCount(page, "S")).toHaveText("1 chưa xong");
  await expect(openCount(page, "T")).toHaveText("2 chưa xong");
  await expect(taskMore(page, B)).toBeFocused();
  await expect(taskRowActions(page)).toHaveCount(0);
  await expect(page.getByTestId("todo-arrange-status")).toContainText(movedNotice(A, "T"));
  await expect.poll(async () => (await apiBoard(page.request)).map((s) => s.tasks.length), T10).toEqual([1, 2, 200]);
  expect(await apiStamps(page.request)).toEqual(before);

  await taskMore(page, B).click();
  await moveTarget(page).selectOption({ label: "U" });
  await moveButton(page).click();
  await expect(boardError(page)).toContainText(stickyFull("U"), T10);
  await expectTitles(sticky(page, "S"), [B]);
  await expect(openCount(page, "U")).toHaveText("200 chưa xong");

  await page.reload();
  await expectTitles(sticky(page, "T"), [C, A]);
  await expectTitles(sticky(page, "S"), [B]);
});

test("AC-18 Chuyển dòng cuối cùng thì focus về ô ghi nhanh", async ({ page, harness: _harness }) => {
  await seed(page.request, [A], "S");
  await apiSticky(page.request, "T", 2);
  await openBoard(page);
  await taskMore(page, A).click();
  await moveTarget(page).selectOption({ label: "T" });
  await moveButton(page).click();
  await expectTitles(sticky(page, "T"), [A]);
  await expect(sticky(page, "S").getByTestId("todo-task")).toHaveCount(0);
  await expect(quickAdd(page, "S")).toBeFocused();
});

test("AC-18 Bảng chỉ có một sticky thì không có Chuyển sang", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B]);
  await openBoard(page);
  await taskMore(page, A).click();
  await expect(down(page)).toBeVisible();
  await expect(moveTarget(page)).toHaveCount(0);
  await expect(moveButton(page)).toHaveCount(0);
});

test("AC-19 Đổi thứ tự sticky", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, "S", 1);
  await apiSticky(page.request, "T", 2);
  await apiSticky(page.request, "U", 3);
  await openBoard(page);
  await quickAdd(page, "T").fill("đang gõ dở");

  await stickyMore(page, "U").click();
  await expect(stickyUp(page)).toHaveText("Lên trước");
  await expect(stickyDown(page)).toHaveText("Xuống sau");
  await expect(stickyDown(page)).toHaveAttribute("aria-disabled", "true");
  await stickyUp(page).click();
  await expectStickies(page, ["S", "U", "T"]);
  await expect.poll(() => apiStickyNames(page.request), T10).toEqual(["S", "U", "T"]);
  await expectNotBusy(stickyUp(page));
  await expect(stickyUp(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await expectStickies(page, ["U", "S", "T"]);
  await expect.poll(() => apiStickyNames(page.request), T10).toEqual(["U", "S", "T"]);
  await expect(stickyUp(page)).toBeFocused();
  await expect(stickyUp(page)).toHaveAttribute("aria-disabled", "true");
  await expect(quickAdd(page, "T")).toHaveValue("đang gõ dở");

  await page.reload();
  await expectStickies(page, ["U", "S", "T"]);
  await stickyMore(page, "T").click();
  await expect(stickyDown(page)).toHaveAttribute("aria-disabled", "true");
  await stickyMore(page, "S").click();
  await stickyDown(page).click();
  await expectStickies(page, ["U", "T", "S"]);
  await expect.poll(() => apiStickyNames(page.request), T10).toEqual(["U", "T", "S"]);

  await page.getByTestId("todo-add-sticky").click();
  await page.getByTestId("todo-sticky-name").fill("V");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expectStickies(page, ["U", "T", "S", "V"]);
});

test("AC-20 Server chậm: màn đổi ngay, bấm thêm bị bỏ qua", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);
  const places = taskPlaces(page);
  const held: Route[] = [];
  await on(page, TASK_PLACE_API, "PUT", (route) => void held.push(route));

  await taskMore(page, A).click();
  await down(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  await expectTitles(sticky(page), [B, A, C]);
  await expect(down(page)).toHaveAttribute("aria-disabled", "true");
  await expect(up(page)).toHaveAttribute("aria-disabled", "true");
  await expect(down(page)).toBeFocused();
  await expect.poll(() => held.length, T10).toBe(1);
  expect(places).toHaveLength(1);

  await held[0]!.continue();
  await expectNotBusy(down(page));
  await expectTitles(sticky(page), [B, A, C]);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([B, A, C]);

  await page.unroute(TASK_PLACE_API);
  await page.keyboard.press("Enter");
  await expectTitles(sticky(page), [B, C, A]);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([B, C, A]);
  expect(places).toHaveLength(2);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  test(`AC-20 Sắp xếp lỗi thì về thứ tự cũ dù không tải lại được bảng (${mode.label})`, async ({ page, harness: _harness }) => {
    if (mode.timeout) await page.clock.install();
    await seed(page.request, [A, B, C]);
    await openBoard(page);
    await on(page, BOARD_API, "GET", dropRequest);
    const held: Route[] = [];
    await on(page, TASK_PLACE_API, "PUT", async (route) => {
      if (mode.fail) await mode.fail(route);
      else held.push(route);
    });

    await taskMore(page, A).click();
    await down(page).click();
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await expectTitles(sticky(page), [B, A, C]);
      await page.clock.fastForward(16_000);
    }
    await expect(boardError(page)).toContainText(ERR_ARRANGE, T15);
    await expectTitles(sticky(page), [A, B, C]);
    for (const route of held) await route.abort("connectionfailed").catch(() => undefined);
  });
}

test("AC-20 Mất câu trả lời nhưng server đã đổi: hiện thứ tự của server, không dời thêm", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);
  const places = taskPlaces(page);
  await on(page, TASK_PLACE_API, "PUT", loseResponse);

  await taskMore(page, A).click();
  await expect(down(page)).toBeVisible();
  const reread = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/todo/board", T10);
  await down(page).click();
  await reread;
  await expectNotBusy(down(page));
  await expectTitles(sticky(page), [B, A, C]);
  expect(await apiTitles(page.request)).toEqual([B, A, C]);
  expect(places).toHaveLength(1);
});

for (const mode of [
  { label: "bị xoá", change: (tab: Page) => deleteTask(tab, B), left: [A, C] },
  {
    label: "bị chuyển sang sticky khác",
    change: async (tab: Page) => {
      await taskMore(tab, B).click();
      await moveTarget(tab).selectOption({ label: OTHER });
      await moveButton(tab).click();
    },
    left: [A, C],
  },
]) {
  test(`AC-20 Việc mốc ${mode.label} ở tab khác thì tải lại bảng, không mất việc`, async ({ page, context, harness }) => {
    await seed(page.request, [A, B, C]);
    await apiSticky(page.request, OTHER, 2);
    await openBoard(page);
    const tab2 = await secondTab(page, context, harness);
    await blindUntilWrite(page, "PUT");
    await mode.change(tab2);
    await expectTitles(sticky(tab2), mode.left);
    const server = await apiTitles(page.request);

    // "Lên" ở C là đặt C trước B.
    await taskMore(page, C).click();
    await up(page).click();
    await expect(boardError(page)).toContainText(ERR_PLACE_CHANGED, T10);
    await expectTitles(sticky(page), mode.left);
    expect(await apiTitles(page.request)).toEqual(server);
  });
}

test("AC-20 Việc mốc vừa được tick xong ở tab khác thì lệnh vẫn thành công", async ({ page, context, harness }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);
  const tab2 = await secondTab(page, context, harness);
  await blindUntilWrite(page, "PUT");
  await toggle(tab2, B).click();
  await expect.poll(() => apiDone(page.request, B), T10).toBe(true);

  await taskMore(page, C).click();
  await up(page).click();
  await expect.poll(() => apiTitles(page.request), T10).toEqual([A, C, B]);
  await expectTitles(sticky(page), [A, C, B]);
  await expect(boardError(page)).toHaveCount(0);
  // Bỏ tick: B nằm sau C.
  await toggle(page, B).click();
  await expectSavedTask(page, B);
  await expectTitles(sticky(page), [A, C, B]);
});

const PASTED = ["Gọi khách", "Gửi báo giá", "会議室を予約する", "Đặt lịch họp"];
const PASTE_TEXT = `  ${PASTED[0]}  \r\n\r\n${PASTED[1]}\r\n ${PASTED[2]}\r\n${PASTED[3]} `;

test("AC-21 Dán nhiều dòng thành nhiều việc", async ({ page, harness: _harness }) => {
  await seed(page.request, ["Việc đã có"]);
  await openBoard(page);
  const posts = taskPosts(page);
  await quickAdd(page).fill("gõ dở");

  await paste(page, quickAdd(page), PASTE_TEXT);
  await expect(pasteConfirm(page)).toContainText("Dán 4 dòng thành 4 việc?");
  for (const line of PASTED) await expect(page.getByTestId("todo-paste-lines")).toContainText(line);
  await expect(pasteAdd(page)).toHaveText("Thêm 4 việc");
  await expect(pasteAdd(page)).toBeFocused();
  await expect(pasteCancel(page)).toHaveText("Huỷ");
  await expect(quickAdd(page)).toHaveValue("gõ dở");
  expect(posts).toHaveLength(0);

  await page.keyboard.press("Enter");
  await expect(pasteConfirm(page)).toHaveCount(0);
  await expectTitles(sticky(page), ["Việc đã có", ...PASTED]);
  await expect(quickAdd(page)).toHaveValue("gõ dở");
  await expect(quickAdd(page)).toBeFocused();
  await expect.poll(() => apiTitles(page.request), T10).toEqual(["Việc đã có", ...PASTED]);
  await page.reload();
  await expectTitles(sticky(page), ["Việc đã có", ...PASTED]);
});

test("AC-21 Huỷ hoặc Escape thì không ghi việc nào", async ({ page, harness: _harness }) => {
  await seed(page.request, ["Việc đã có"]);
  await openBoard(page);
  const posts = taskPosts(page);
  await quickAdd(page).fill("gõ dở");

  for (const leave of ["cancel", "escape"] as const) {
    await paste(page, quickAdd(page), PASTE_TEXT);
    await expect(pasteConfirm(page)).toBeVisible();
    if (leave === "cancel") await pasteCancel(page).click();
    else await page.keyboard.press("Escape");
    await expect(pasteConfirm(page)).toHaveCount(0);
    await expect(quickAdd(page)).toHaveValue("gõ dở");
    await expect(quickAdd(page)).toBeFocused();
  }
  await expectTitles(sticky(page), ["Việc đã có"]);
  expect(posts).toHaveLength(0);
});

test("AC-21 Dán một dòng thì chữ vào ô như bình thường, không hỏi", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  for (const text of ["Một dòng", "Một dòng\r\n"]) {
    await quickAdd(page).fill("");
    await paste(page, quickAdd(page), text);
    await expect(quickAdd(page)).toHaveValue(/^Một dòng\s*$/);
    await expect(pasteConfirm(page)).toHaveCount(0);
  }
  // Đối chứng: hai dòng thì có hỏi.
  await paste(page, quickAdd(page), "Dòng một\nDòng hai");
  await expect(pasteConfirm(page)).toContainText("Dán 2 dòng thành 2 việc?");
});

test("AC-21 Dán nhiều dòng vào sticky trống trên màn hình thấp: bảng còn nguyên, xác nhận được", async ({ page, harness: _harness }) => {
  // Khung dán chiếm gần hết chỗ của sticky: vùng việc gần như không còn chiều cao.
  const crashes: string[] = [];
  page.on("pageerror", (e) => crashes.push(e.message));
  const name = "Việc cần làm trong tuần này của cả nhóm";
  const titles = numbered("Dòng dán", 6);
  await apiSticky(page.request, name, 1);
  for (const height of [800, 720, 650]) {
    await page.setViewportSize({ width: 1280, height });
    await openBoard(page);
    await quickAdd(page, name).fill("gõ dở");
    await paste(page, quickAdd(page, name), titles.join("\n"));
    await expect(pasteConfirm(page), `cao ${height}`).toContainText("Dán 6 dòng thành 6 việc?");
    await expect(pasteAdd(page)).toBeInViewport({ ratio: 0.99 });
    await expect(quickAdd(page, name)).toHaveValue("gõ dở");
    if (height !== 650) {
      await pasteCancel(page).click();
      await expect(pasteConfirm(page)).toHaveCount(0);
    }
  }
  await pasteAdd(page).click();
  await expectTitles(sticky(page, name), titles);
  await expect.poll(() => apiTitles(page.request), T10).toEqual(titles);
  expect(crashes).toEqual([]);
});

test("AC-22 Đoạn dán có dòng quá dài thì không ghi việc nào", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  const posts = taskPosts(page);
  await paste(page, quickAdd(page), `Dòng một\n\n${"a".repeat(245)}\nDòng bốn`);
  await expect(pasteError(page)).toHaveText("Dòng 3 dài 245 ký tự, tối đa 200. Hãy sửa rồi dán lại.");
  await expect(pasteAdd(page)).toHaveCount(0);
  await expect(tasks(page)).toHaveCount(0);
  expect(posts).toHaveLength(0);
});

test("AC-22 Sticky chỉ còn chỗ cho 2 việc, tính cả dòng đang lưu và chưa lưu", async ({ page, harness: _harness }) => {
  const id = await apiSticky(page.request, STICKY, 1);
  for (let i = 1; i <= 196; i++) await apiTask(page.request, id, `Việc số ${i}`);
  await openBoard(page);
  const held: Route[] = [];
  await on(page, TASKS_API, "POST", async (route) => {
    if ((route.request().postData() ?? "").includes("Việc lỗi")) await respond500(route);
    else held.push(route);
  });
  await addTask(page, "Việc lỗi");
  await expect(task(page, "Việc lỗi")).toHaveAttribute("data-state", "unsaved", T10);
  await addTask(page, "Việc đang gửi");
  await expect.poll(() => held.length, T10).toBe(1);
  const posts = taskPosts(page);

  await paste(page, quickAdd(page), "Dán một\n\nDán hai\nDán ba");
  await expect(pasteError(page)).toHaveText("Sticky chỉ còn chỗ cho 2 việc, đang dán 3 dòng.");
  await expect(pasteAdd(page)).toHaveCount(0);
  await expect(tasks(page)).toHaveCount(198);
  expect(posts).toHaveLength(0);

  // Đối chứng: vừa đủ chỗ thì được hỏi.
  await page.keyboard.press("Escape");
  await paste(page, quickAdd(page), "Dán một\nDán hai");
  await expect(pasteConfirm(page)).toContainText("Dán 2 dòng thành 2 việc?");
  await held[0]!.continue();
  await expectSavedTask(page, "Việc đang gửi");
});

test("AC-22 Sticky đầy lên ở tab khác trong lúc đang gửi thì không mất chữ", async ({ page, harness: _harness }) => {
  const id = await apiSticky(page.request, STICKY, 1);
  for (let i = 1; i <= 197; i++) await apiTask(page.request, id, `Việc số ${i}`);
  await openBoard(page);
  const held: Route[] = [];
  await on(page, TASKS_API, "POST", async (route) => {
    if (held.length === 0) held.push(route);
    else await route.continue();
  });
  await paste(page, quickAdd(page), "Dán một\nDán hai\nDán ba");
  await pasteAdd(page).click();
  await expect.poll(() => held.length, T10).toBe(1);
  // Nơi khác ghi thêm hai việc: chỉ còn chỗ cho một.
  await apiTask(page.request, id, "Nơi khác một");
  await apiTask(page.request, id, "Nơi khác hai");
  await held[0]!.continue();

  await expectSavedTask(page, "Dán một");
  for (const title of ["Dán hai", "Dán ba"]) {
    await expect(task(page, title)).toHaveAttribute("data-state", "unsaved", T10);
    await expect(task(page, title)).toContainText(REASON_LIMIT);
  }
});

test("AC-23 Dán nhiều dòng khi server lỗi rồi Thử lại tất cả", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  await on(page, TASKS_API, "POST", respond500);
  const titles = numbered("Dòng dán", 10);
  await paste(page, quickAdd(page), titles.join("\n"));
  await expect(pasteAdd(page)).toHaveText("Thêm 10 việc");
  await pasteAdd(page).click();

  const unsaved = sticky(page).locator('[data-testid="todo-task"][data-state="unsaved"]');
  await expect(unsaved).toHaveCount(10, T15);
  await expectTitles(sticky(page), titles);
  await expect(retryAll(page)).toHaveText("Thử lại tất cả");

  await page.unroute(TASKS_API);
  await retryAll(page).click();
  await expect(sticky(page).locator('[data-testid="todo-task"][data-state="open"]')).toHaveCount(10, T15);
  await expectTitles(sticky(page), titles);
  await expect(retryAll(page)).toHaveCount(0);
  expect(await apiTitles(page.request)).toEqual(titles);
  await page.reload();
  await expectTitles(sticky(page), titles);
});

test("AC-23 Nút Thử lại tất cả chỉ có từ hai dòng Chưa lưu", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  await on(page, TASKS_API, "POST", respond500);
  await addTask(page, "Lỗi một");
  await expect(task(page, "Lỗi một")).toHaveAttribute("data-state", "unsaved", T10);
  await expect(retryAll(page)).toHaveCount(0);
  await addTask(page, "Lỗi hai");
  await expect(task(page, "Lỗi hai")).toHaveAttribute("data-state", "unsaved", T10);
  await expect(retryAll(page)).toBeVisible();
  await task(page, "Lỗi một").getByTestId("todo-task-discard").click();
  await expect(retryAll(page)).toHaveCount(0);
});

test("AC-23 Ghi 50 dòng không lỗi thì đọc bảng ít hơn hẳn 50 lần, có một lần đọc sau cùng", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  const events: Array<"read" | "saved"> = [];
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === "/api/todo/board") events.push("read");
  });
  page.on("response", (r) => {
    if (r.request().method() === "POST" && /\/tasks$/.test(new URL(r.url()).pathname)) events.push("saved");
  });
  const titles = numbered("Dòng dán", 50);
  await paste(page, quickAdd(page), titles.join("\n"));
  await pasteAdd(page).click();

  const saves = () => events.filter((e) => e === "saved").length;
  await expect.poll(saves, T15).toBe(50);
  await expect.poll(() => events.lastIndexOf("read") > events.lastIndexOf("saved"), T10).toBe(true);
  await expect(sticky(page).locator('[data-testid="todo-task"][data-state="open"]')).toHaveCount(50, T10);
  expect(events.filter((e) => e === "read").length).toBeLessThan(25);
  expect(await apiTitles(page.request)).toEqual(titles);
});

test("AC-25 Hoàn tác xong thì báo đã lấy lại", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await apiSticky(page.request, "S", 2);
  await openBoard(page);

  await deleteTask(page, B);
  await expectTitles(sticky(page), [A, C]);
  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredTask(B), T10);
  await expect(restored(page)).toHaveRole("status");
  await expect(restoredClose(page)).toHaveAccessibleName("Đóng");
  await expect(taskMore(page, B)).toBeFocused();
  await expect(undoBar(page)).toHaveCount(0);
  // Sang trang khác rồi quay về: câu vẫn còn.
  await page.getByTestId("nav-worklog-home").click();
  await expect(todoPage(page)).toHaveCount(0, T10);
  await page.getByTestId("nav-todo-board").click();
  await expect(restored(page)).toContainText(restoredTask(B), T10);
  await restoredClose(page).click();
  await expect(restored(page)).toHaveCount(0);

  await deleteSticky(page, "S");
  await expect(stickies(page)).toHaveCount(1, T10);
  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredSticky("S"), T10);
  await expect(stickies(page)).toHaveCount(2);
});

test("AC-25 Lấy lại việc đã xong đang nằm trong phần gập: câu vẫn hiện, focus về ô ghi nhanh", async ({ page, harness }) => {
  await seedLong(harness, page.request, 1, 5);
  await openBoard(page);
  const expand = sticky(page).getByTestId("todo-done-toggle");
  await expand.click();
  await deleteTask(page, "Xong 01");
  await expect(task(page, "Xong 01")).toHaveCount(0, T10);
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");

  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredTask("Xong 01"), T10);
  await expect(sticky(page)).toContainText(doneHeading(5));
  await expect(task(page, "Xong 01")).toHaveCount(0);
  await expect(quickAdd(page)).toBeFocused();
});

test("AC-25 Câu đã lấy lại mất khi xoá thứ khác, có lỗi hay thông báo mới, hoặc tải lại trang", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);
  const restoreA = async () => {
    await deleteTask(page, A);
    await expect(task(page, A)).toHaveCount(0, T10);
    await undoButton(page).click();
    await expect(restored(page)).toContainText(restoredTask(A), T10);
  };

  await restoreA();
  await deleteTask(page, B);
  await expect(undoBar(page)).toContainText(deletedTask(B), T10);
  await expect(restored(page)).toHaveCount(0);
  await page.getByTestId("todo-undo-close").click();

  await restoreA();
  await on(page, TASK_DELETED_API, "PUT", respond500);
  await deleteTask(page, C);
  await expect(boardError(page)).toContainText(`Chưa xoá được “${C}”. Hãy thử lại.`, T10);
  await expect(restored(page)).toHaveCount(0);
  await page.unroute(TASK_DELETED_API);

  await restoreA();
  await taskMore(page, C).click();
  await moveTarget(page).selectOption({ label: OTHER });
  await moveButton(page).click();
  await expect(page.getByTestId("todo-arrange-status")).toContainText(movedNotice(C, OTHER), T10);
  await expect(restored(page)).toHaveCount(0);

  await restoreA();
  await page.reload();
  await expectTitles(sticky(page), [A]);
  await expect(restored(page)).toHaveCount(0);
});

test("AC-25 Đăng xuất thì câu đã lấy lại không sang người khác", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  await seed(page.request, ["Việc riêng của Mai"], "Bảng của Mai");
  await openBoard(page);
  await deleteTask(page, "Việc riêng của Mai");
  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredTask("Việc riêng của Mai"), T10);

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  await login(page, AN);
  await expect(page.getByTestId("sidebar-user")).toContainText(AN, T10);
  await page.getByTestId("nav-todo-board").click();
  await expect(todoPage(page)).toHaveAttribute("data-state", "empty", T10);
  await expect(restored(page)).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("Việc riêng của Mai");
});

test("AC-25 Hoàn tác lỗi thì không có câu đã lấy lại", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B]);
  await openBoard(page);
  await deleteTask(page, A);
  await expect(undoBar(page)).toContainText(deletedTask(A), T10);
  await on(page, TASK_DELETED_API, "PUT", respond500);
  await undoButton(page).click();
  await expect(undoError(page)).toHaveText(ERR_UNDO, T10);
  await expect(restored(page)).toHaveCount(0);

  await page.unroute(TASK_DELETED_API);
  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredTask(A), T10);
});

/** Xoá lần lượt `titles` (mục cuối nằm trên cùng thanh "Hoàn tác"). */
async function deleteAll(page: Page, titles: string[]) {
  for (const title of titles) {
    await deleteTask(page, title);
    await expect(task(page, title)).toHaveCount(0, T10);
    await expect(undoBar(page)).toContainText(deletedTask(title), T10);
  }
}
const center = (box: Box) => [box.x + box.width / 2, box.y + box.height / 2] as const;

for (const mode of [
  { label: "bấm đúp khi server chưa trả lời", answeredBetween: false },
  { label: "server trả lời xong giữa hai lần bấm", answeredBetween: true },
]) {
  test(`AC-26 Bấm đúp Hoàn tác chỉ lấy lại một lần xoá (${mode.label})`, async ({ page, harness: _harness }) => {
    await seed(page.request, [A, B, C]);
    await openBoard(page);
    await deleteAll(page, [A, C]);
    const puts = restores(page);
    const held: Route[] = [];
    if (!mode.answeredBetween) await on(page, TASK_DELETED_API, "PUT", (route) => void held.push(route));
    const old = await boxOf(undoButton(page));

    if (mode.answeredBetween) {
      await page.mouse.click(...center(old));
      await expect(restored(page)).toContainText(restoredTask(C), T10);
      await page.mouse.click(...center(old));
    } else {
      await page.mouse.dblclick(...center(old));
      await expect.poll(() => held.length, T10).toBe(1);
      await held[0]!.continue();
      await page.unroute(TASK_DELETED_API);
    }

    await expect(restored(page)).toContainText(restoredTask(C), T10);
    await expectTitles(sticky(page), [B, C]);
    await expect(undoBar(page)).toContainText(deletedTask(A));
    await expect(undoButton(page)).toHaveText("Hoàn tác");
    expect(overlaps(await boxOf(undoButton(page)), old), "nút phụ không chồng lên chỗ nút vừa bấm").toBe(false);
    expect(puts).toHaveLength(1);
    expect(await apiTitles(page.request)).toEqual([B, C]);

    // Nút phụ lấy lại được A.
    await undoButton(page).click();
    await expectTitles(sticky(page), [A, B, C]);
    await expect(restored(page)).toContainText(restoredTask(A));
    await expect(undoBar(page)).toHaveCount(0);
  });
}

test("AC-26 Bấm đúp nút phụ cũng chỉ lấy lại một lần", async ({ page, harness: _harness }) => {
  await page.clock.install();
  await seed(page.request, [A, B, C]);
  await openBoard(page);
  await deleteAll(page, [A, B, C]);
  const puts = restores(page);
  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredTask(C), T10);
  await expect(undoButton(page)).toBeEnabled();
  const spot = center(await boxOf(undoButton(page)));

  // Đứng đồng hồ của trang: hai lần bấm cách nhau vài mili giây theo trang, dù máy chạy test chậm. Nhích từng chút để trang vẽ lại.
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.mouse.click(...spot);
  await expect
    .poll(
      async () => {
        await page.clock.runFor(5);
        return task(page, B).count();
      },
      { timeout: 10_000, intervals: [50] },
    )
    .toBe(1);
  await page.mouse.click(...spot);
  await page.clock.resume();

  await expect(restored(page)).toContainText(restoredTask(B), T10);
  await expect(undoBar(page)).toContainText(deletedTask(A));
  await expect(task(page, A)).toHaveCount(0);
  expect(puts).toHaveLength(2);
});

test("AC-26 Đóng câu đã lấy lại hoặc xoá thêm thì Hoàn tác lại ở chỗ cũ", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);
  await deleteAll(page, [A, C]);
  const original = await boxOf(undoButton(page));
  const atOriginalPlace = () =>
    expect
      .poll(async () => {
        const now = await boxOf(undoButton(page));
        return Math.max(Math.abs(now.x - original.x), Math.abs(now.y - original.y));
      }, T10)
      .toBeLessThanOrEqual(2);
  const movedAway = () => expect.poll(async () => overlaps(await boxOf(undoButton(page)), original), T10).toBe(false);

  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredTask(C), T10);
  await movedAway();
  await restoredClose(page).click();
  await expect(restored(page)).toHaveCount(0);
  await atOriginalPlace();

  await deleteAll(page, [C]);
  await undoButton(page).click();
  await expect(restored(page)).toContainText(restoredTask(C), T10);
  await movedAway();
  await deleteAll(page, [B]);
  await expect(restored(page)).toHaveCount(0);
  await atOriginalPlace();
});

test("AC-27 Tick trong sticky dài thì thấy Đã xong (n) ở đáy", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const titles = numbered("Việc số", 30);
  await seed(page.request, titles);
  const few = await seed(page.request, ["Ít một", "Ít hai"], OTHER, 2);
  await apiSetDone(page.request, few.ids[1]!);
  await openBoard(page);
  await expect(doneJump(page)).toHaveCount(0);
  // Sticky không tràn thì không có dải đáy.
  await expect(sticky(page, OTHER)).toContainText(doneHeading(1));
  await expect(strip(page, OTHER)).toBeHidden();
  const inputBefore = await boxOf(quickAdd(page));

  const held: Route[] = [];
  await on(page, DONE_API, "PUT", (route) => void held.push(route));
  await toggle(page, titles[0]!).click();
  await expect(doneJump(page)).toHaveText(doneHeading(1));
  await expect(doneJump(page)).toHaveRole("button");
  await expect.poll(() => held.length, T10).toBe(1);
  expect(Math.abs((await boxOf(quickAdd(page))).y - inputBefore.y), "ô ghi nhanh không dời chỗ").toBeLessThanOrEqual(1);
  await held[0]!.continue();

  await expect(task(page, titles[0]!)).not.toBeInViewport();
  await doneJump(page).click();
  await expect(task(page, titles[0]!)).toBeInViewport({ ratio: 0.99 });
  await expect(toggle(page, titles[0]!)).toBeFocused();
  await expect(doneJump(page)).toBeHidden();
  expect(await pageScroll(page)).toEqual([0, 0]);
});

test("AC-27 Bấm Đã xong (n) bằng bàn phím: focus ở nút Xem thêm, phần gập không tự mở", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seedLong(harness, page.request, 30, 5);
  await openBoard(page);
  await expect(doneJump(page)).toHaveText(doneHeading(5));
  await doneJump(page).focus();
  await page.keyboard.press("Enter");

  const expand = sticky(page).getByTestId("todo-done-toggle");
  await expect(doneTitle(page)).toBeInViewport({ ratio: 0.99 });
  await expect(task(page, "Xong 05")).toBeInViewport({ ratio: 0.99 });
  await expect(expand).toBeFocused();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expect(sticky(page).getByTestId("todo-task")).toHaveCount(33);
  expect(await pageScroll(page)).toEqual([0, 0]);
});

test("AC-28 Dải đáy khi vừa có việc đã xong vừa còn việc bên dưới", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seedLong(harness, page.request, 30, 12);
  await openBoard(page);
  const expand = sticky(page).getByTestId("todo-done-toggle");
  const heights: number[] = [];
  const measure = async () => heights.push((await boxOf(strip(page))).height);

  // Dòng 1: việc chưa xong và tiêu đề "Đã xong" đều ở dưới.
  await expect(doneTitle(page)).not.toBeInViewport();
  await expect(doneJump(page)).toHaveText(doneHeading(12));
  await expect(moreBelow(page)).toHaveText(MORE_BELOW);
  await expect(doneJump(page)).toHaveRole("button");
  await expect(moreBelow(page)).toHaveRole("button");
  await measure();
  await doneJump(page).click();
  await expect(doneTitle(page)).toBeInViewport({ ratio: 0.99 });

  // Dòng 3: thấy tiêu đề, còn việc đã xong ở dưới.
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "true");
  await scrollToTopOfList(doneTitle(page));
  await expect(doneTitle(page)).toBeInViewport({ ratio: 0.99 });
  await expect(task(page, "Xong 01")).not.toBeInViewport();
  await expect(moreBelow(page)).toHaveText(MORE_BELOW);
  await expect(doneJump(page)).toBeHidden();
  await measure();

  // Từ cuối danh sách, "Đã xong (n)" cuộn ngược lên tiêu đề.
  await wheelToEnd(page);
  await expect(doneTitle(page)).not.toBeInViewport();
  await doneJump(page).click();
  await expect(doneTitle(page)).toBeInViewport({ ratio: 0.99 });

  // Dòng 6: tới cuối, thấy tiêu đề: trống.
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await wheelToEnd(page);
  await expect(task(page, "Xong 10")).toBeInViewport({ ratio: 0.99 });
  await expect(doneTitle(page)).toBeInViewport({ ratio: 0.99 });
  await expect(doneJump(page)).toBeHidden();
  await expect(moreBelow(page)).toBeHidden();
  await expect(strip(page)).toBeVisible();
  await measure();
  for (const height of heights) expect(Math.abs(height - heights[0]!), "dải đáy cao không đổi").toBeLessThanOrEqual(1);
});

test("AC-28 Nút vừa bấm biến mất thì focus vào một dòng đang hiện", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page.request, numbered("Việc số", 30));
  await openBoard(page);
  await moreBelow(page).focus();
  // Bấm Enter cho tới khi nút biến mất.
  await expect
    .poll(
      async () => {
        if (!(await moreBelow(page).isVisible())) return true;
        await page.keyboard.press("Enter");
        return false;
      },
      { timeout: 15_000, intervals: [200] },
    )
    .toBe(true);
  const focusedRow = sticky(page).locator('[data-testid="todo-task"]:focus-within');
  await expect(focusedRow).toHaveCount(1);
  await expect(focusedRow).toBeInViewport();
  expect(await pageScroll(page)).toEqual([0, 0]);
});

test("AC-29 Sửa việc đã bị xoá ở tab khác", async ({ page, context, harness }) => {
  await seed(page.request, [A, B, C, "Việc D"]);
  await openBoard(page);
  const tab2 = await secondTab(page, context, harness);
  /** Tab 2 mở ô sửa `title`, tab 1 xoá, tab 2 nhận được bảng mới. */
  const editThenDelete = async (title: string, left: number) => {
    await startRename(tab2, title);
    await deleteTask(page, title);
    await expect(openCount(tab2)).toHaveText(`${left} chưa xong`, T10);
    await expect(editInput(tab2)).toHaveValue(title);
  };

  // "Huỷ" và Escape: dòng mất, không câu nào.
  await editThenDelete(A, 3);
  await tab2.getByTestId("todo-task-edit-cancel").click();
  await expect(task(tab2, A)).toHaveCount(0);
  await expect(editInput(tab2)).toHaveCount(0);
  await editThenDelete(B, 2);
  await editInput(tab2).press("Escape");
  await expect(editInput(tab2)).toHaveCount(0);
  await expect(task(tab2, B)).toHaveCount(0);
  await expect(boardError(tab2)).toHaveCount(0);

  // "Lưu" khi đã đổi chữ.
  await editThenDelete(C, 1);
  await editInput(tab2).fill("Tên tới muộn");
  await tab2.getByTestId("todo-task-edit-save").click();
  await expect(boardError(tab2)).toContainText(ERR_TASK_GONE, T10);
  await expect(editInput(tab2)).toHaveCount(0);
  await expectTitles(sticky(tab2), ["Việc D"]);
  await expect(quickAdd(tab2)).toBeFocused();
  await tab2.getByTestId("todo-board-error-close").click();

  // "Lưu" khi chưa đổi chữ.
  await editThenDelete("Việc D", 0);
  await tab2.getByTestId("todo-task-edit-save").click();
  await expect(boardError(tab2)).toContainText(ERR_TASK_GONE, T10);
  await expect(editInput(tab2)).toHaveCount(0);
  await expect(tasks(tab2)).toHaveCount(0);
  await expect(quickAdd(tab2)).toBeFocused();
  expect(await apiTitles(page.request)).toEqual([]);
});

for (const mode of [
  { label: "tab 2 đã nhận được bảng mới", saveFirst: false },
  { label: "tab 2 bấm Lưu trước khi nhận được", saveFirst: true },
]) {
  for (const where of [
    { label: "focus về sticky kế", names: ["R", "S", "T"], focus: "T" as string | null },
    { label: "không có sticky kế thì về sticky trước", names: ["R", "S"], focus: "R" as string | null },
    { label: "bảng trống thì về ô tên của form tạo", names: ["S"], focus: null },
  ]) {
    test(`AC-29 Form sửa sticky đã bị xoá ở tab khác: ${mode.label}, ${where.label}`, async ({ page, context, harness }) => {
      for (const [i, name] of where.names.entries()) await apiSticky(page.request, name, i + 1);
      await openBoard(page);
      const tab2 = await secondTab(page, context, harness);
      await startStickyEdit(tab2, "S");
      await tab2.getByTestId("todo-sticky-edit-name").fill("S đổi");
      if (mode.saveFirst) await blindUntilWrite(tab2, "PATCH");
      await deleteSticky(page, "S");
      await expect.poll(() => apiStickyNames(page.request), T10).not.toContain("S");
      if (mode.saveFirst) await tab2.getByTestId("todo-sticky-edit-save").click();

      await expect(stickyForm(tab2)).toHaveCount(0, T10);
      await expect(dock(tab2)).toContainText(ERR_STICKY_GONE, T10);
      await expect(stickies(tab2)).toHaveCount(where.names.length - 1);
      await expect(tab2.locator("body")).not.toContainText(ERR_STICKY_SERVER);
      if (where.focus !== null) await expect(stickyMore(tab2, where.focus)).toBeFocused();
      else await expect(tab2.getByTestId("todo-sticky-name")).toBeFocused();
    });
  }
}

test("AC-29 Đang gõ ở chỗ khác thì focus không bị kéo đi", async ({ page, context, harness }) => {
  await seed(page.request, [A]);
  await apiSticky(page.request, "S", 2);
  await openBoard(page);
  const tab2 = await secondTab(page, context, harness);

  // Form sticky: bảng mới tới khi con trỏ đang ở ô ghi nhanh khác.
  await startStickyEdit(tab2, "S");
  await quickAdd(tab2).fill("đang gõ");
  await deleteSticky(page, "S");
  await expect(stickyForm(tab2)).toHaveCount(0, T10);
  await expect(dock(tab2)).toContainText(ERR_STICKY_GONE, T10);
  await expect(quickAdd(tab2)).toBeFocused();
  await expect(quickAdd(tab2)).toHaveValue("đang gõ");

  // Ô sửa việc: bấm "Lưu" rồi sang gõ chỗ khác trước khi server trả lời.
  await startRename(tab2, A);
  await editInput(tab2).fill("Tên tới muộn");
  await deleteTask(page, A);
  await expect(openCount(tab2)).toHaveText("0 chưa xong", T10);
  const held: Route[] = [];
  await on(tab2, TASK_API, "PATCH", (route) => void held.push(route));
  await tab2.getByTestId("todo-task-edit-save").click();
  await expect.poll(() => held.length, T10).toBe(1);
  await quickAdd(tab2).click();
  await held[0]!.continue();
  await expect(boardError(tab2)).toContainText(ERR_TASK_GONE, T10);
  await expect(editInput(tab2)).toHaveCount(0);
  await expect(quickAdd(tab2)).toBeFocused();
});
