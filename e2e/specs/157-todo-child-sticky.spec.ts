// @story: 157
// Mở một việc thành sticky con (AC-1 … AC-15, AC-18) và riêng tư hai tài khoản (AC-16). AC-17, phần còn lại của AC-16 và chuỗi
// thao tác ngẫu nhiên của AC-11 khoá bằng unit.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const DONE_API = "**/api/todo/tasks/*/done";
const CHILD_API = "**/api/todo/tasks/*/child";

const TOPIC = "setup mac";
const COMMON = "Việc chung";
const OTHER = "Dự án";
const P = "cài môi trường dự án";
const FONT = "cài font";
const DOCKER = "cài docker";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

const DAY0 = "2026-11-30";
const DAY1 = "2026-12-01";

const OPEN_CHILD = "Mở sticky con";
const NO_TASKS = "Chưa có việc nào.";
const ERR_TASK_DONE = "Việc này đã xong. Bỏ tick rồi mở sticky con.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";
const ERR_PLACE_CHANGED = "Bảng vừa đổi ở nơi khác. Hãy thử lại.";
const ERR_PARENT_DELETED = "Việc gốc của sticky này đã bị xoá nên chưa lấy lại được.";
const ORPHAN_TITLE = "Việc chưa lưu của sticky đã bị xoá";
const errOpen = (title: string) => `Chưa mở được sticky con cho “${title}”. Hãy thử lại.`;
const errChildExists = (title: string) => `“${title}” đang có sticky con khác nên chưa lấy lại được sticky này.`;
const locked = (title: string, n: number) => `Còn ${n} việc chưa xong trong “${title}”.`;
const refused = (title: string) => `Còn việc chưa xong trong “${title}”.`;
const deletedTree = (title: string, n: number) => `Đã xoá “${title}” cùng ${n} việc chưa xong trong sticky con.`;
const deletedTask = (title: string) => `Đã xoá “${title}”.`;
const deletedSticky = (name: string, n: number) => `Đã xoá sticky “${name}” cùng ${n} việc chưa xong.`;
const goTo = (name: string, done: number, total: number) => `Tới sticky con ${name}, đã xong ${done} trên ${total} việc`;
const goToEmpty = (name: string) => `Tới sticky con ${name}, chưa có việc nào`;

// ---- Dữ liệu "Given" qua API thật của app fake ----

let keySeq = 0;
/** Khoá phía client của dữ liệu gieo: 32 ký tự hex, không trùng trong một lần chạy. */
const clientKey = () => (Date.now().toString(16) + (++keySeq).toString(16).padStart(8, "0")).padStart(32, "0");

/** Đặt đồng hồ server về `hhmm` giờ VN của `day`. */
const setVn = (harness: Harness, day: string, hhmm = "10:00") => harness.setClock(new Date(`${day}T${hhmm}:00+07:00`).toISOString());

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
async function apiDeleteTask(api: APIRequestContext, taskId: number) {
  const res = await api.put(`/api/todo/tasks/${taskId}/deleted`, { data: { deleted: true } });
  expect(res.ok(), `xoá việc ${taskId}: ${res.status()}`).toBe(true);
}
async function apiDeleteSticky(api: APIRequestContext, stickyId: number) {
  const res = await api.put(`/api/todo/stickies/${stickyId}/deleted`, { data: { deleted: true } });
  expect(res.ok(), `xoá sticky ${stickyId}: ${res.status()}`).toBe(true);
}
/** Mở sticky con của `taskId`; trả id sticky con. */
async function apiOpen(api: APIRequestContext, taskId: number): Promise<number> {
  const res = await api.put(`/api/todo/tasks/${taskId}/child`, { data: {} });
  const json = (res.headers()["content-type"] ?? "").includes("application/json");
  expect(res.ok() && json, `PUT /api/todo/tasks/${taskId}/child: ${res.status()}`).toBe(true);
  return ((await res.json()) as { id: number }).id;
}
/** Đưa vào Hôm nay của `day`; `day` phải là ngày hiện tại của đồng hồ server. */
async function apiChoose(api: APIRequestContext, day: string, taskId: number) {
  const res = await api.put("/api/todo/today/item", { data: { day, item: { kind: "task", id: taskId }, chosen: true } });
  expect(res.ok(), `đưa việc ${taskId} vào Hôm nay ${day}: ${res.status()}`).toBe(true);
}
interface ApiSticky {
  id: number;
  name: string | null;
  color: number | null;
  parent?: { kind: string; id: number } | null;
  tasks: Array<{ id: number; title: string; doneAt: string | null }>;
}
async function apiBoard(api: APIRequestContext): Promise<ApiSticky[]> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return ((await res.json()) as { stickies: ApiSticky[] }).stickies;
}
const apiTasks = async (api: APIRequestContext) => (await apiBoard(api)).flatMap((s) => s.tasks);
const apiTitles = async (api: APIRequestContext) => (await apiTasks(api)).map((t) => t.title);
const apiDone = async (api: APIRequestContext, title: string) => (await apiTasks(api)).find((t) => t.title === title)!.doneAt !== null;
const apiId = async (api: APIRequestContext, title: string) => (await apiTasks(api)).find((t) => t.title === title)!.id;
const apiChildren = async (api: APIRequestContext) => (await apiBoard(api)).filter((s) => !!s.parent);

/** Sticky `name` với các việc `titles`; trả id sticky và id việc. */
async function seed(api: APIRequestContext, titles: string[], name: string = TOPIC, color = 2) {
  const stickyId = await apiSticky(api, name, color);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}
/** Sticky con của `taskId` với các việc `titles`. */
async function seedChild(api: APIRequestContext, taskId: number, titles: string[] = []) {
  const stickyId = await apiOpen(api, taskId);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}
const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${String(i + 1).padStart(2, "0")}`);

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, [{ tool: "todo" }]);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const s = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
}

// ---- Locator và thao tác như người dùng ----

const todoPage = (page: Page) => page.getByTestId("todo-page");
const stickies = (page: Page) => page.getByTestId("todo-sticky");
/** Sticky chủ đề theo tên (không lấy sticky con trùng tên). */
const topic = (page: Page, name: string = TOPIC) =>
  page
    .locator('[data-testid="todo-sticky"]:not([data-parent-task])')
    .filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
/** Sticky con của việc `taskId`. */
const child = (page: Page, taskId: number) => page.locator(`[data-testid="todo-sticky"][data-parent-task="${taskId}"]`);
const children = (page: Page) => page.locator('[data-testid="todo-sticky"][data-parent-task]');
const quickAddIn = (scope: Locator) => scope.getByTestId("todo-quick-add");
const parentLink = (scope: Locator) => scope.getByTestId("todo-sticky-parent");
const tasks = (page: Page) => page.getByTestId("todo-task");
const task = (page: Page, title: string) => tasks(page).filter({ has: page.getByText(title, { exact: true }) });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const progress = (page: Page, title: string) => task(page, title).getByTestId("todo-task-progress");
const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const taskRow = (page: Page) => page.getByTestId("todo-task-action-row");
const openChild = (page: Page) => page.getByTestId("todo-task-open-child");
const moveTarget = (page: Page) => page.getByTestId("todo-task-move-target");
const stickyRow = (page: Page) => page.getByTestId("todo-sticky-action-row");

const items = (page: Page) => page.getByTestId("todo-today-item");
/** Lọc theo tên mục, không theo nhãn chủ đề (nhãn của việc con trùng tên việc gốc). */
const item = (page: Page, title: string) =>
  items(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])')) });
const itemToggle = (page: Page, title: string) => item(page, title).getByTestId("todo-today-toggle");
const itemTopic = (page: Page, title: string) => item(page, title).getByTestId("todo-today-topic");

const dock = (page: Page) => page.getByTestId("todo-dock");
const boardError = (page: Page) => page.getByTestId("todo-board-error");
const arrangeStatus = (page: Page) => page.getByTestId("todo-arrange-status");
const undoBar = (page: Page) => page.getByTestId("todo-undo");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inOrder = (titles: string[]) => titles.map((t) => new RegExp(escapeRe(t)));
async function expectTitles(scope: Locator, titles: string[]) {
  await expect(scope.getByTestId("todo-task")).toHaveText(inOrder(titles), T10);
}
async function expectStickies(page: Page, names: string[]) {
  await expect(stickies(page).getByRole("heading")).toHaveText(names, T10);
}
/** Nút tiến độ của `title` ghi `text` ("2/5", "Trống"). */
async function expectProgress(page: Page, title: string, text: string) {
  await expect(progress(page, title)).toHaveText(new RegExp(`(^|\\D)${escapeRe(text)}\\s*$`), T10);
}
async function expectState(page: Page, title: string, state: "open" | "done") {
  await expect(task(page, title)).toHaveAttribute("data-state", state, T10);
}
/** Ô tick bị khoá vì còn `n` việc con: nói rõ, vẫn nhận focus. */
async function expectLocked(box: Locator, title: string, n: number) {
  await expect(box).toHaveAttribute("aria-disabled", "true", T10);
  await expect(box).toHaveAttribute("title", locked(title, n));
  await box.focus();
  await expect(box).toBeFocused();
}
async function expectUnlocked(box: Locator) {
  await expect(box).toBeVisible(T10);
  await expect(box).not.toHaveAttribute("aria-disabled", "true", T10);
}

async function openBoard(page: Page, state: "empty" | "ready" = "ready") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", state, T10);
}
async function addIn(scope: Locator, title: string) {
  await quickAddIn(scope).fill(title);
  await quickAddIn(scope).press("Enter");
}
async function openViaMenu(page: Page, title: string) {
  await taskMore(page, title).click();
  await expect(openChild(page)).toHaveText(OPEN_CHILD);
  await openChild(page).click();
}
async function deleteTask(page: Page, title: string) {
  await taskMore(page, title).click();
  await page.getByTestId("todo-task-delete").click();
}
/** Xoá sticky qua ⋯ của chính nó. */
async function deleteStickyIn(scope: Locator) {
  await scope.getByTestId("todo-sticky-actions").click();
  await scope.getByTestId("todo-sticky-delete").click();
}
async function rename(page: Page, from: string, to: string) {
  await taskMore(page, from).click();
  await page.getByTestId("todo-task-rename").click();
  await page.getByTestId("todo-task-edit-input").fill(to);
  await page.getByTestId("todo-task-edit-save").click();
  await expect(task(page, to)).toBeVisible(T10);
}
async function move(page: Page, title: string, target: string) {
  await taskMore(page, title).click();
  await moveTarget(page).selectOption({ label: target });
  await page.getByTestId("todo-task-move").click();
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
/** Route `method` + `url` do test xử lý; method khác đi tiếp. */
async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
async function hold(page: Page, url: string, method: string): Promise<Route[]> {
  const held: Route[] = [];
  await on(page, url, method, (route) => void held.push(route));
  return held;
}
const respond500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
const dropRequest = (route: Route) => route.abort("connectionfailed");
/** Server nhận lệnh nhưng câu trả lời không tới trang. */
const loseResponse = async (route: Route) => {
  const res = await route.fetch();
  expect(res.ok(), `${route.request().method()} ${route.request().url()}: ${res.status()}`).toBe(true);
  await route.abort("connectionfailed");
};
/** `tab` không đọc được bảng mới cho tới khi chính nó gửi lệnh `method`. */
async function blindUntilWrite(tab: Page, method: string) {
  let blind = true;
  await on(tab, BOARD_API, "GET", (route) => (blind ? dropRequest(route) : route.continue()));
  tab.on("request", (r) => {
    if (r.method() === method) blind = false;
  });
}

// ---- Đo trên màn ----

/** Những phần tử (và trang) đang tràn ngang; rỗng = không tràn. */
async function overflowsOf(area: Locator): Promise<string[]> {
  return area.evaluate((el) => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`trang cuộn ngang ${root.scrollWidth} > ${root.clientWidth}`);
    for (let p: Element | null = el; p; p = p.parentElement) {
      if (p !== root && /(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) out.push(`${p.tagName} cuộn ngang`);
    }
    const box = el.getBoundingClientRect();
    if (box.right > root.clientWidth + 1) out.push("khối vượt mép phải");
    for (const n of el.querySelectorAll("*")) {
      // Chữ trong <option> và chữ chỉ cho trình đọc màn hình không tính.
      if (n.closest("select option, .sr-only, [popover]")) continue;
      const r = n.getBoundingClientRect();
      if (r.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`${n.tagName} "${(n.textContent ?? "").slice(0, 30)}"`);
    }
    return out;
  });
}
/** Số dòng chữ đang thấy của phần tử. */
const linesOf = (target: Locator) =>
  target.evaluate((el) => {
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    return Math.round((el.getBoundingClientRect().height - padding) / line);
  });

// ---------------------------------------------------------------------------

test("AC-1 Mở một việc thành sticky con", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  await apiSticky(page.request, COMMON, 1);
  await openBoard(page);

  await openViaMenu(page, P);
  const sub = child(page, ids[0]!);
  await expect(sub.getByRole("heading")).toHaveText(P, T10);
  await expect(sub).toHaveAttribute("data-color", "2");
  await expect(parentLink(sub)).toContainText(`Từ: ${TOPIC}`);
  await expect(sub).toContainText(NO_TASKS);
  await expect(sub.getByTestId("todo-task")).toHaveCount(0);
  await expect(taskRow(page)).toHaveCount(0);
  await expect(quickAddIn(sub)).toBeFocused();
  await expect(quickAddIn(sub)).toBeInViewport();
  await expectTitles(topic(page), [P, FONT]);
  await expectState(page, P, "open");
  await expectStickies(page, [TOPIC, P, COMMON]);

  await page.reload();
  await expectStickies(page, [TOPIC, P, COMMON]);
  await expect(parentLink(child(page, ids[0]!))).toContainText(`Từ: ${TOPIC}`);
  await expectTitles(topic(page), [P, FONT]);
});

test("AC-1 Mở một việc thành sticky con chỉ bằng bàn phím", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  await openBoard(page);

  await taskMore(page, P).focus();
  await page.keyboard.press("Enter");
  await tabTo(page, openChild(page));
  await page.keyboard.press("Enter");
  await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T10);
  await expect(taskRow(page)).toHaveCount(0);
});

test("AC-1 Dòng đang lưu, chưa lưu chưa mở được", async ({ page, harness: _harness }) => {
  await seed(page.request, [P]);
  await openBoard(page);
  await taskMore(page, P).click();
  await expect(openChild(page)).toHaveText(OPEN_CHILD);
  await taskMore(page, P).click();

  const held = await hold(page, TASKS_API, "POST");
  await addIn(topic(page), "Đang gửi đi");
  await expect(task(page, "Đang gửi đi")).toContainText("Đang lưu", T10);
  await expect(taskMore(page, "Đang gửi đi")).toHaveCount(0);
  await expect.poll(() => held.length, T10).toBe(1);
  await respond500(held[0]!);
  await expect(task(page, "Đang gửi đi")).toContainText("Chưa lưu", T10);
  await expect(taskMore(page, "Đang gửi đi")).toHaveCount(0);
});

test("AC-2 Nhiều tầng", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await openBoard(page);
  await openViaMenu(page, P);
  const first = child(page, ids[0]!);
  await expect(quickAddIn(first)).toBeFocused(T10);
  await addIn(first, DOCKER);
  await addIn(first, "chạy make verify");
  await expectTitles(first, [DOCKER, "chạy make verify"]);
  await expect(taskMore(page, DOCKER)).toBeVisible(T10);

  await openViaMenu(page, DOCKER);
  const dockerId = await apiId(page.request, DOCKER);
  const second = child(page, dockerId);
  await expect(parentLink(second)).toContainText(`Từ: ${P}`, T10);
  await expect(second).toHaveAttribute("data-color", "2");

  // Ghi nhanh, tick, sửa tên, sắp xếp, dán như ở sticky chủ đề.
  await addIn(second, "tải bản cài");
  await addIn(second, "chạy bộ cài");
  await expect(taskMore(page, "chạy bộ cài")).toBeVisible(T10);
  await taskMore(page, "chạy bộ cài").click();
  await page.getByTestId("todo-task-up").click();
  await expectTitles(second, ["chạy bộ cài", "tải bản cài"]);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([P, DOCKER, "chạy make verify", "chạy bộ cài", "tải bản cài"]);
  // Hàng nút còn mở sau "Lên": đóng lại rồi mới sửa tên.
  await taskMore(page, "chạy bộ cài").click();
  await rename(page, "chạy bộ cài", "mở bộ cài");
  await toggle(page, "mở bộ cài").click();
  await expectState(page, "mở bộ cài", "done");
  await paste(page, quickAddIn(second), "đăng nhập\nkéo image");
  await page.getByTestId("todo-paste-add").click();
  await expectTitles(second, ["tải bản cài", "đăng nhập", "kéo image", "mở bộ cài"]);
  await expect(taskMore(page, "kéo image")).toBeVisible(T10);

  // Tầng ba và tầng bốn mở bằng đúng cách đó.
  await openViaMenu(page, "tải bản cài");
  const third = child(page, await apiId(page.request, "tải bản cài"));
  await expect(parentLink(third)).toContainText(`Từ: ${DOCKER}`, T10);
  await addIn(third, "chọn đúng kiến trúc");
  await expect(taskMore(page, "chọn đúng kiến trúc")).toBeVisible(T10);
  await openViaMenu(page, "chọn đúng kiến trúc");
  const fourth = child(page, await apiId(page.request, "chọn đúng kiến trúc"));
  await expect(parentLink(fourth)).toContainText("Từ: tải bản cài", T10);
  await expect(fourth).toHaveAttribute("data-color", "2");
  await expect(quickAddIn(fourth)).toBeFocused();

  await page.reload();
  await expect(children(page)).toHaveCount(4, T10);
  await expectTitles(child(page, dockerId), ["tải bản cài", "đăng nhập", "kéo image", "mở bộ cài"]);
});

test("AC-3 Đi lại giữa việc gốc và sticky con", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  const fillers = ["Đệm một", "Đệm hai", "Đệm ba", "Đệm bốn"];
  const { ids } = await seed(page.request, [P, ...fillers]);
  const first = await seedChild(page.request, ids[0]!, [DOCKER]);
  for (const id of ids.slice(1)) await apiOpen(page.request, id);
  const inner = await seedChild(page.request, first.ids[0]!, ["tải bản cài", "cài đặt", "đăng nhập"]);
  await apiSetDone(page.request, inner.ids[0]!);
  await openBoard(page);
  const sub = child(page, first.ids[0]!);
  const rootBox = (await task(page, DOCKER).boundingBox())!;
  const subBox = (await sub.boundingBox())!;
  expect(subBox.y - rootBox.y, "hai chỗ cách nhau hơn một khung nhìn").toBeGreaterThan(600);

  await parentLink(sub).scrollIntoViewIfNeeded();
  await expect(task(page, DOCKER)).not.toBeInViewport();
  await expect(parentLink(sub)).toContainText(`Từ: ${P}`);
  await parentLink(sub).click();
  await expect(task(page, DOCKER)).toBeInViewport();
  await expect(progress(page, DOCKER)).toBeFocused();
  await expect(progress(page, DOCKER)).toHaveAccessibleName(goTo(DOCKER, 1, 3));

  await progress(page, DOCKER).click();
  await expect(sub).toBeInViewport();
  await expect(quickAddIn(sub)).toBeFocused();
  await expect(quickAddIn(sub)).toBeInViewport();
});

test("AC-4 Tiến độ", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  const sub = await seedChild(page.request, ids[0]!, ["việc 1", "việc 2", "việc 3", "việc 4", "việc 5"]);
  await apiSetDone(page.request, sub.ids[0]!);
  await apiSetDone(page.request, sub.ids[1]!);
  await seedChild(page.request, sub.ids[2]!, numbered("cháu", 4));
  await openBoard(page);
  await expectProgress(page, P, "2/5");

  // Tick: số chỉ đổi khi server đã lưu.
  const ticks = await hold(page, DONE_API, "PUT");
  await toggle(page, "việc 4").click();
  await expect(toggle(page, "việc 4")).toBeChecked();
  await expect.poll(() => ticks.length, T10).toBe(1);
  await expectProgress(page, P, "2/5");
  await ticks[0]!.continue();
  await expectProgress(page, P, "3/5");

  await deleteTask(page, "việc 5");
  await expectProgress(page, P, "3/4");

  // Dòng đang lưu, chưa lưu chưa tính.
  const posts = await hold(page, TASKS_API, "POST");
  await addIn(child(page, ids[0]!), "việc 6");
  await expect(task(page, "việc 6")).toContainText("Đang lưu", T10);
  await expectProgress(page, P, "3/4");
  await expect.poll(() => posts.length, T10).toBe(1);
  await posts[0]!.continue();
  await expectProgress(page, P, "3/5");
  await addIn(child(page, ids[0]!), "việc 7");
  await expect.poll(() => posts.length, T10).toBe(2);
  await respond500(posts[1]!);
  await expect(task(page, "việc 7")).toContainText("Chưa lưu", T10);
  await expectProgress(page, P, "3/5");
  await page.unroute(TASKS_API);
  await task(page, "việc 7").getByTestId("todo-task-retry").click();
  await expectProgress(page, P, "3/6");
  await expect(progress(page, P)).toHaveAccessibleName(goTo(P, 3, 6));
});

test("AC-4 Sticky con chưa có việc nào thì tiến độ ghi Trống", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await openBoard(page);
  await openViaMenu(page, P);
  await expect(child(page, ids[0]!)).toContainText(NO_TASKS, T10);
  await expectProgress(page, P, "Trống");
  await expect(progress(page, P)).toHaveAccessibleName(goToEmpty(P));
});

test("AC-5 Còn việc con thì chưa tick được", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [P]);
  const sub = await seedChild(page.request, ids[0]!, ["việc 1", "việc 2", "việc 3"]);
  await apiChoose(page.request, DAY1, ids[0]!);
  await openBoard(page);
  const dones = recordRequests(page, "PUT", /\/done$/);

  for (const box of [toggle(page, P), itemToggle(page, P)]) {
    await expectLocked(box, P, 3);
    await page.keyboard.press("Space");
    await expect(arrangeStatus(page)).toContainText(locked(P, 3), T10);
    await expect(arrangeStatus(page)).toHaveRole("status");
    await box.click({ force: true });
    await expect(box).not.toBeChecked();
    await expectState(page, P, "open");
    await expect(item(page, P)).toHaveAttribute("data-state", "open");
    await expect(boardError(page)).toHaveCount(0);
    await page.getByTestId("todo-arrange-status-close").click();
    await expect(arrangeStatus(page)).toHaveCount(0);
  }
  expect(dones).toHaveLength(0);

  await toggle(page, "việc 1").click();
  await expectProgress(page, P, "1/3");
  await toggle(page, "việc 2").click();
  await expectProgress(page, P, "2/3");

  // Việc con cuối vừa tick mà chưa lưu xong vẫn tính là chưa xong.
  const held = await hold(page, DONE_API, "PUT");
  await toggle(page, "việc 3").click();
  await expect(toggle(page, "việc 3")).toBeChecked();
  await expect.poll(() => held.length, T10).toBe(1);
  await expectLocked(toggle(page, P), P, 1);
  await expectLocked(itemToggle(page, P), P, 1);
  await expectProgress(page, P, "2/3");
  await held[0]!.continue();
  await page.unroute(DONE_API);
  await expectProgress(page, P, "3/3");
  await expectUnlocked(toggle(page, P));
  await expectUnlocked(itemToggle(page, P));

  await expectTitles(child(page, ids[0]!), ["việc 3", "việc 2", "việc 1"]);
  await toggle(page, P).click();
  await expectState(page, P, "done");
  await expect(item(page, P)).toHaveAttribute("data-state", "done");
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
  await expect(child(page, ids[0]!)).toHaveCount(0);
  expect(sub.ids).toHaveLength(3);
});

test("AC-5 Sticky con trống không khoá việc gốc", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await apiOpen(page.request, ids[0]!);
  await openBoard(page);
  await expectProgress(page, P, "Trống");
  await expectUnlocked(toggle(page, P));
  await toggle(page, P).click();
  await expectState(page, P, "done");
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
  await expect(child(page, ids[0]!)).toHaveCount(0);
});

test("AC-5 Dòng đang lưu không khoá việc gốc, lưu xong thì việc gốc mở lại", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await apiOpen(page.request, ids[0]!);
  await openBoard(page);
  const posts = await hold(page, TASKS_API, "POST");
  await addIn(child(page, ids[0]!), "việc ghi muộn");
  await expect.poll(() => posts.length, T10).toBe(1);
  await expectUnlocked(toggle(page, P));
  await toggle(page, P).click();
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
  await expectState(page, P, "done");

  await posts[0]!.continue();
  await expectState(page, P, "open");
  await expectProgress(page, P, "0/1");
  await expect.poll(() => apiDone(page.request, P), T10).toBe(false);
});

test("AC-5 Bảng cũ: tab khác vừa ghi thêm việc con thì server từ chối tick", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  const sub = await seedChild(page.request, ids[0]!);
  await openBoard(page);
  await expectUnlocked(toggle(page, P));
  await blindUntilWrite(page, "PUT");
  await apiTask(page.request, sub.stickyId, "việc từ tab khác");

  await toggle(page, P).click();
  await expect(boardError(page)).toContainText(refused(P), T10);
  await expect(boardError(page)).toHaveRole("alert");
  await expectState(page, P, "open");
  await expect(toggle(page, P)).not.toBeChecked();
  await expectTitles(child(page, ids[0]!), ["việc từ tab khác"]);
  await expectProgress(page, P, "0/1");
  await expect(page.getByTestId("todo-tick-error")).toHaveCount(0);
  expect(await apiDone(page.request, P)).toBe(false);
});

/** Ba tầng đã xong hết: A (ở chủ đề) → B → C; A, C ở trong Hôm nay. */
async function threeDone(page: Page, harness: Harness) {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, ["việc A"]);
  const a = ids[0]!;
  const childA = await seedChild(page.request, a, ["việc B"]);
  const b = childA.ids[0]!;
  const childB = await seedChild(page.request, b, ["việc C"]);
  const c = childB.ids[0]!;
  await apiChoose(page.request, DAY1, a);
  await apiChoose(page.request, DAY1, c);
  return { a, b, c, childB: childB.stickyId };
}
async function finishAll(page: Page, idsBottomUp: number[]) {
  for (const id of idsBottomUp) await apiSetDone(page.request, id);
}
async function expectReopened(page: Page) {
  for (const title of ["việc A", "việc B"]) {
    await expectState(page, title, "open");
    await expect.poll(() => apiDone(page.request, title), T10).toBe(false);
  }
  await expect(item(page, "việc A")).toHaveAttribute("data-state", "open", T10);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("AC-6 Bỏ tick việc dưới cùng thì các việc gốc phía trên mở lại", async ({ page, harness }) => {
  const t = await threeDone(page, harness);
  await finishAll(page, [t.c, t.b, t.a]);
  await openBoard(page);
  await expectState(page, "việc A", "done");

  await itemToggle(page, "việc C").click();
  await expectState(page, "việc C", "open");
  await expect(item(page, "việc C")).toHaveAttribute("data-state", "open", T10);
  await expectReopened(page);
});

test("AC-6 Ghi việc mới vào sticky con thì các việc gốc mở lại", async ({ page, harness }) => {
  const t = await threeDone(page, harness);
  await finishAll(page, [t.c, t.b, t.a]);
  await openBoard(page);
  await expectState(page, "việc A", "done");

  await apiTask(page.request, t.childB, "việc mới");
  await expectState(page, "việc mới", "open");
  await expectReopened(page);
  await expectState(page, "việc C", "done");
});

test("AC-6 Hoàn tác một việc chưa xong đã xoá thì các việc gốc mở lại", async ({ page, harness }) => {
  const t = await threeDone(page, harness);
  await apiTask(page.request, t.childB, "việc X");
  await openBoard(page);
  await deleteTask(page, "việc X");
  await expect(task(page, "việc X")).toHaveCount(0);
  await expect.poll(() => apiTitles(page.request), T10).not.toContain("việc X");
  await finishAll(page, [t.c, t.b, t.a]);
  await expectState(page, "việc A", "done");

  await undoButton(page).click();
  await expectState(page, "việc X", "open");
  await expectReopened(page);
});

test("AC-6 Chuyển một việc chưa xong vào sticky con thì các việc gốc mở lại", async ({ page, harness }) => {
  const t = await threeDone(page, harness);
  await seed(page.request, ["việc X"], COMMON, 1);
  await openBoard(page);
  await blindUntilWrite(page, "PUT");
  await finishAll(page, [t.c, t.b, t.a]);

  await move(page, "việc X", "việc B (từ việc A)");
  await expectTitles(child(page, t.b), ["việc X", "việc C"]);
  await expectReopened(page);
});

test("AC-6 Hoàn tác sticky con còn việc chưa xong thì việc gốc đã tick mở lại", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await seedChild(page.request, ids[0]!, ["việc còn dở"]);
  await openBoard(page);
  await deleteStickyIn(child(page, ids[0]!));
  await expect(child(page, ids[0]!)).toHaveCount(0);
  await expectUnlocked(toggle(page, P));
  await toggle(page, P).click();
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
  await expectState(page, P, "done");

  await undoButton(page).click();
  await expectTitles(child(page, ids[0]!), ["việc còn dở"]);
  await expectState(page, P, "open");
  await expect.poll(() => apiDone(page.request, P), T10).toBe(false);
});

test("AC-6 Giới hạn 200 không chặn việc mở lại", async ({ page, harness: _harness }) => {
  const topicSticky = await seed(page.request, [P]);
  const sub = await seedChild(page.request, topicSticky.ids[0]!);
  await apiSetDone(page.request, topicSticky.ids[0]!);
  for (let i = 1; i <= 200; i++) await apiTask(page.request, topicSticky.stickyId, `việc số ${i}`);
  await openBoard(page);
  await expectState(page, P, "done");

  await apiTask(page.request, sub.stickyId, "việc mới");
  await expectState(page, P, "open");
  await expect(topic(page).getByTestId("todo-sticky-open-count")).toHaveText("201 chưa xong", T10);
  await expect.poll(() => apiDone(page.request, P), T10).toBe(false);
  expect(sub.stickyId).toBeGreaterThan(0);
});

test("AC-7 Mở lần hai không có nút; xoá sticky con rồi mở lại thì được sticky trống", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await seedChild(page.request, ids[0]!, ["việc cũ"]);
  await openBoard(page);
  await expect(progress(page, P)).toBeVisible();
  await taskMore(page, P).click();
  await expect(page.getByTestId("todo-task-rename")).toBeVisible();
  await expect(openChild(page)).toHaveCount(0);
  await taskMore(page, P).click();

  await deleteStickyIn(child(page, ids[0]!));
  await expect(child(page, ids[0]!)).toHaveCount(0);
  await openViaMenu(page, P);
  await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T10);
  await expect(child(page, ids[0]!)).toContainText(NO_TASKS);
  await expect(task(page, "việc cũ")).toHaveCount(0);
  await expectProgress(page, P, "Trống");
});

test("AC-7 Hai tab cùng mở một việc", async ({ page, context, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await openBoard(page);
  const tab2 = await context.newPage();
  await openBoard(tab2);
  await blindUntilWrite(tab2, "PUT");

  await openViaMenu(page, P);
  await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T10);
  await expect(children(tab2)).toHaveCount(0);
  await openViaMenu(tab2, P);
  await expect(quickAddIn(child(tab2, ids[0]!))).toBeFocused(T10);
  await expect(children(tab2)).toHaveCount(1);
  await expect(children(page)).toHaveCount(1);
  await expect(boardError(tab2)).toHaveCount(0);
  expect(await apiChildren(page.request)).toHaveLength(1);
});

test("AC-7 Server đã mở nhưng câu trả lời bị mất", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await openBoard(page);
  await on(page, CHILD_API, "PUT", loseResponse);
  await openViaMenu(page, P);
  await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T15);
  await expect(children(page)).toHaveCount(1);
  await expect(boardError(page)).toHaveCount(0);
});

test("AC-8 Tên và màu theo gốc", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [P]);
  const first = await seedChild(page.request, ids[0]!, [DOCKER, "việc X"]);
  const second = await seedChild(page.request, first.ids[0]!, ["tải bản cài"]);
  await seedChild(page.request, second.ids[0]!, ["đáy"]);
  await apiChoose(page.request, DAY1, first.ids[1]!);
  await openBoard(page);
  await expect(itemTopic(page, "việc X")).toHaveText(P);

  const renamed = "cài lại docker";
  await rename(page, P, renamed);
  await expect(child(page, ids[0]!).getByRole("heading")).toHaveText(renamed, T10);
  await expect(parentLink(child(page, first.ids[0]!))).toContainText(`Từ: ${renamed}`);
  await expect(itemTopic(page, "việc X")).toHaveText(renamed);

  const subs = [child(page, ids[0]!), child(page, first.ids[0]!), child(page, second.ids[0]!)];
  for (const sub of subs) await expect(sub).toHaveAttribute("data-color", "2");
  await topic(page).getByTestId("todo-sticky-actions").click();
  await page.getByTestId("todo-sticky-edit").click();
  await page.getByTestId("todo-sticky-edit-color").nth(3).check();
  await page.getByTestId("todo-sticky-edit-save").click();
  await expect(topic(page)).toHaveAttribute("data-color", "4", T10);
  for (const sub of subs) await expect(sub).toHaveAttribute("data-color", "4", T10);
  await expect(itemTopic(page, "việc X")).toHaveAttribute("data-color", "4");

  await subs[0]!.getByTestId("todo-sticky-actions").click();
  await expect(stickyRow(page).getByRole("button")).toHaveText(["Lên đầu", "Lên trước", "Xuống sau", "Xoá sticky"]);
  await expect(stickyRow(page).getByTestId("todo-sticky-edit")).toHaveCount(0);
});

const LONG = "x".repeat(200);

test("AC-8 Tên việc gốc dài hoặc trùng tên sticky vẫn mở được, và ngược lại", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [LONG, COMMON]);
  await apiSticky(page.request, COMMON, 1);
  await openBoard(page);
  await openViaMenu(page, LONG);
  await expect(child(page, ids[0]!).getByRole("heading")).toHaveText(LONG, T10);
  await openViaMenu(page, COMMON);
  await expect(child(page, ids[1]!).getByRole("heading")).toHaveText(COMMON, T10);
  await expect(boardError(page)).toHaveCount(0);

  // Sticky chủ đề mới trùng tên một sticky con.
  await addIn(child(page, ids[0]!), "bước đầu");
  await expect(taskMore(page, "bước đầu")).toBeVisible(T10);
  await openViaMenu(page, "bước đầu");
  await expect(child(page, await apiId(page.request, "bước đầu")).getByRole("heading")).toHaveText("bước đầu", T10);
  await page.getByTestId("todo-add-sticky").click();
  await page.getByTestId("todo-sticky-name").fill("bước đầu");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(topic(page, "bước đầu")).toBeVisible(T10);
  await expect(page.getByTestId("todo-sticky-form-error")).toHaveCount(0);
});

test("AC-9 Xoá sticky con và hoàn tác", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  const sub = await seedChild(page.request, ids[0]!, ["việc 1", "việc 2", "việc đã xong", "việc xoá trước"]);
  await apiSetDone(page.request, sub.ids[2]!);
  await apiDeleteTask(page.request, sub.ids[3]!);
  await seedChild(page.request, sub.ids[1]!, ["việc cháu"]);
  await openBoard(page);
  await expectStickies(page, [TOPIC, P, "việc 2"]);

  await deleteStickyIn(child(page, ids[0]!));
  await expectStickies(page, [TOPIC]);
  await expect(undoBar(page)).toContainText(deletedSticky(P, 3));
  await expect(undoButton(page)).toHaveText("Hoàn tác");
  await expectTitles(topic(page), [P, FONT]);
  await expect(progress(page, P)).toHaveCount(0);
  await expectUnlocked(toggle(page, P));
  await expect(taskMore(page, P)).toBeFocused();
  await taskMore(page, P).click();
  await expect(openChild(page)).toHaveText(OPEN_CHILD);
  await taskMore(page, P).click();

  await undoButton(page).click();
  await expectStickies(page, [TOPIC, P, "việc 2"]);
  await expectTitles(child(page, ids[0]!), ["việc 1", "việc 2", "việc đã xong"]);
  await expectState(page, "việc đã xong", "done");
  await expectTitles(child(page, sub.ids[1]!), ["việc cháu"]);
  await expectProgress(page, P, "1/3");
  await expect(task(page, "việc xoá trước")).toHaveCount(0);
});

test("AC-10 Xoá việc gốc hoặc sticky cha khi có cả nhánh", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, "việc Q"]);
  await apiSticky(page.request, COMMON, 1);
  const first = await seedChild(page.request, ids[0]!, ["a", "b"]);
  await seedChild(page.request, first.ids[0]!, ["c", "d"]);
  await openBoard(page);
  const full = [TOPIC, P, "a", COMMON];
  await expectStickies(page, full);

  await deleteTask(page, P);
  await expectStickies(page, [TOPIC, COMMON]);
  await expect(task(page, P)).toHaveCount(0);
  await expect(undoBar(page)).toContainText(deletedTree(P, 4));
  await undoButton(page).click();
  await expectStickies(page, full);
  await expectTitles(topic(page), [P, "việc Q"]);
  await expectTitles(child(page, ids[0]!), ["a", "b"]);
  await expectTitles(child(page, first.ids[0]!), ["c", "d"]);
  await expect(topic(page).getByTestId("todo-sticky-actions")).toBeVisible();

  await deleteStickyIn(topic(page));
  await expectStickies(page, [COMMON]);
  await expect(undoBar(page)).toContainText(deletedSticky(TOPIC, 6));
  await undoButton(page).click();
  await expectStickies(page, full);
  await expectTitles(child(page, first.ids[0]!), ["c", "d"]);
});

test("AC-10 Nhánh không còn việc chưa xong thì chỉ ghi đã xoá việc", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  const sub = await seedChild(page.request, ids[0]!, ["việc đã xong"]);
  await apiSetDone(page.request, sub.ids[0]!);
  await openBoard(page);
  await deleteTask(page, P);
  await expect(undoBar(page)).toContainText(deletedTask(P), T10);
  await expect(children(page)).toHaveCount(0);
});

for (const mode of [
  { label: "việc gốc", act: (page: Page, _root: number) => deleteTask(page, P) },
  { label: "sticky chủ đề", act: (page: Page, _root: number) => deleteStickyIn(topic(page)) },
  { label: "sticky con phía trên", act: (page: Page, root: number) => deleteStickyIn(child(page, root)) },
]) {
  test(`AC-10 Dòng chưa lưu ở tầng dưới không chặn xoá ${mode.label}`, async ({ page, harness: _harness }) => {
    const { ids } = await seed(page.request, [P]);
    await apiSticky(page.request, COMMON, 1);
    const first = await seedChild(page.request, ids[0]!, ["a"]);
    await seedChild(page.request, first.ids[0]!);
    await openBoard(page);
    await on(page, TASKS_API, "POST", respond500);
    await addIn(child(page, first.ids[0]!), "Gọi khách");
    await expect(task(page, "Gọi khách")).toHaveAttribute("data-state", "unsaved", T10);

    await mode.act(page, ids[0]!);
    await expect(child(page, first.ids[0]!)).toHaveCount(0);
    const orphans = page.getByTestId("todo-orphans");
    await expect(orphans).toContainText(ORPHAN_TITLE, T10);
    await expect(orphans.getByText("Gọi khách", { exact: true })).toBeVisible();

    await undoButton(page).click();
    const row = child(page, first.ids[0]!).getByTestId("todo-task");
    await expect(row).toContainText("Gọi khách", T10);
    await expect(orphans).toHaveCount(0);
    await page.unroute(TASKS_API);
    await row.getByTestId("todo-task-retry").click();
    await expectState(page, "Gọi khách", "open");
    await expect.poll(() => apiTitles(page.request), T10).toContain("Gọi khách");
  });
}

test("AC-10 Việc gốc đã bị xoá thì không hoàn tác được sticky con", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  await seedChild(page.request, ids[0]!, ["a"]);
  await openBoard(page);
  await deleteStickyIn(child(page, ids[0]!));
  await expect(children(page)).toHaveCount(0);
  await deleteTask(page, P);
  await expect(undoBar(page)).toContainText(deletedTask(P), T10);
  await page.getByTestId("todo-undo-close").click();
  await expect(undoBar(page)).toContainText(deletedSticky(P, 1));

  await undoButton(page).click();
  await expect(dock(page)).toContainText(ERR_PARENT_DELETED, T10);
  await expectTitles(topic(page), [FONT]);
  await expect(children(page)).toHaveCount(0);
});

test("AC-10 Đã có sticky con khác thì không hoàn tác được sticky con cũ", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await seedChild(page.request, ids[0]!, ["việc cũ"]);
  await openBoard(page);
  await deleteStickyIn(child(page, ids[0]!));
  await expect(children(page)).toHaveCount(0);
  await openViaMenu(page, P);
  await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T10);

  await undoButton(page).click();
  await expect(dock(page)).toContainText(errChildExists(P), T10);
  await expect(children(page)).toHaveCount(1);
  await expect(child(page, ids[0]!)).toContainText(NO_TASKS);
  await expect(task(page, "việc cũ")).toHaveCount(0);
});

test("AC-11 Chuyển việc gốc thì nhánh đi theo", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  const other = await seed(page.request, ["việc Q"], COMMON, 3);
  const first = await seedChild(page.request, ids[0]!, ["a"]);
  await seedChild(page.request, first.ids[0]!, ["b"]);
  await seedChild(page.request, other.ids[0]!);
  await openBoard(page);
  const order = [TOPIC, P, "a", COMMON, "việc Q"];
  await expectStickies(page, order);

  await taskMore(page, P).click();
  await expect(moveTarget(page).locator("option")).toHaveText(["Chuyển sang…", COMMON, `việc Q (từ ${COMMON})`]);
  await moveTarget(page).selectOption({ label: COMMON });
  await page.getByTestId("todo-task-move").click();
  await expectTitles(topic(page, COMMON), ["việc Q", P]);
  await expectStickies(page, order);
  await expect(parentLink(child(page, ids[0]!))).toContainText(`Từ: ${COMMON}`);
  for (const id of [ids[0]!, first.ids[0]!]) await expect(child(page, id)).toHaveAttribute("data-color", "3");
  await expectTitles(child(page, ids[0]!), ["a"]);
  await expectTitles(child(page, first.ids[0]!), ["b"]);
});

test("AC-11 Chuyển việc ra khỏi nhánh, vào nhánh khác và chuyển việc gốc vào sticky con", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, "việc Q"]);
  const first = await seedChild(page.request, ids[0]!, ["a", "b"]);
  await seedChild(page.request, ids[1]!);
  await openBoard(page);

  await move(page, "a", TOPIC);
  await expectTitles(topic(page), [P, "việc Q", "a"]);
  await expectProgress(page, P, "0/1");
  await move(page, "a", `việc Q (từ ${TOPIC})`);
  await expectTitles(child(page, ids[1]!), ["a"]);
  await expectProgress(page, "việc Q", "0/1");

  await move(page, P, `việc Q (từ ${TOPIC})`);
  await expectTitles(child(page, ids[1]!), ["a", P]);
  await expect(parentLink(child(page, ids[0]!))).toContainText("Từ: việc Q", T10);
  await expectTitles(child(page, ids[0]!), ["b"]);
  expect(first.ids).toHaveLength(2);
  await page.reload();
  await expectTitles(child(page, ids[1]!), ["a", P]);
});

test("AC-11 Đích vừa nằm dưới việc đang chuyển ở tab khác thì không chuyển", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, "việc Q"]);
  const first = await seedChild(page.request, ids[0]!, ["a"]);
  const q = await seedChild(page.request, ids[1]!);
  await openBoard(page);
  await blindUntilWrite(page, "PUT");
  const moved = await page.request.put(`/api/todo/tasks/${ids[1]}/place`, { data: { stickyId: first.stickyId, beforeId: null } });
  expect(moved.ok(), `chuyển việc Q vào nhánh của P: ${moved.status()}`).toBe(true);

  await move(page, P, `việc Q (từ ${TOPIC})`);
  await expect(boardError(page)).toContainText(ERR_PLACE_CHANGED, T10);
  await expectTitles(topic(page), [P]);
  await expectTitles(child(page, ids[0]!), ["a", "việc Q"]);
  await expect(child(page, ids[1]!).getByTestId("todo-task")).toHaveCount(0);

  // Lệnh tới sau tạo vòng thì bị từ chối.
  const loop = await page.request.put(`/api/todo/tasks/${ids[0]}/place`, { data: { stickyId: q.stickyId, beforeId: null } });
  expect([loop.status(), await loop.json()]).toEqual([409, { error: "own_branch" }]);
});

test("AC-12 Hôm nay", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [P, FONT]);
  const sub = await seedChild(page.request, ids[0]!, ["việc X"]);
  const x = sub.ids[0]!;
  await apiChoose(page.request, DAY1, x);
  await apiChoose(page.request, DAY1, ids[0]!);
  await apiChoose(page.request, DAY1, ids[1]!);
  await openBoard(page);
  await expect(items(page)).toHaveText(inOrder(["việc X", P, FONT]), T10);
  await expect(itemTopic(page, "việc X")).toHaveText(P);
  await expect(itemTopic(page, "việc X")).toHaveAttribute("data-color", "2");
  await expectLocked(itemToggle(page, P), P, 1);

  await deleteStickyIn(child(page, ids[0]!));
  await expect(items(page)).toHaveText(inOrder([P, FONT]), T10);
  await expectUnlocked(itemToggle(page, P));
  await undoButton(page).click();
  await expect(items(page)).toHaveText(inOrder(["việc X", P, FONT]), T10);
  await expectLocked(itemToggle(page, P), P, 1);

  // P đã xong rồi bị mở lại: về phần chưa xong, có số thứ tự.
  await toggle(page, "việc X").click();
  await expectUnlocked(itemToggle(page, P));
  await itemToggle(page, P).click();
  await expect(item(page, P)).toHaveAttribute("data-state", "done", T10);
  await expect(item(page, P).getByTestId("todo-today-rank")).toHaveCount(0);
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
  await itemToggle(page, "việc X").click();
  await expect(item(page, P)).toHaveAttribute("data-state", "open", T10);
  await expect(item(page, P).getByTestId("todo-today-rank")).toContainText("2");
});

test("AC-12 Việc hôm trước nằm trong nhánh đã xoá không có trong danh sách chọn lại", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const { ids } = await seed(page.request, [P, FONT]);
  const sub = await seedChild(page.request, ids[0]!, ["việc X"]);
  await apiChoose(page.request, DAY0, sub.ids[0]!);
  await apiChoose(page.request, DAY0, ids[1]!);
  await apiDeleteSticky(page.request, sub.stickyId);
  await setVn(harness, DAY1);
  await openBoard(page);
  await expect(page.getByTestId("todo-today-previous-item")).toHaveText(inOrder([FONT]), T10);
});

test("AC-13 Việc đã xong không mở được", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  await apiSetDone(page.request, ids[0]!);
  await openBoard(page);
  await taskMore(page, FONT).click();
  await expect(openChild(page)).toHaveText(OPEN_CHILD);
  await taskMore(page, P).click();
  await expect(page.getByTestId("todo-task-rename")).toBeVisible();
  await expect(openChild(page)).toHaveCount(0);
});

test("AC-13 Tab khác vừa tick thì không mở được", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await openBoard(page);
  await blindUntilWrite(page, "PUT");
  await apiSetDone(page.request, ids[0]!);

  await openViaMenu(page, P);
  await expect(dock(page)).toContainText(ERR_TASK_DONE, T10);
  await expectState(page, P, "done");
  await expect(children(page)).toHaveCount(0);
});

test("AC-13 Việc gốc đã xong gập như mọi việc, mở ra thì luôn thấy", async ({ page, harness }) => {
  await harness.setClock("2026-12-01T03:00:00Z");
  const { stickyId, ids } = await seed(page.request, [P]);
  const sub = await seedChild(page.request, ids[0]!, numbered("con", 5));
  for (const id of sub.ids) await apiSetDone(page.request, id);
  await apiSetDone(page.request, ids[0]!);
  for (const [i, title] of numbered("Xong", 25).entries()) {
    await harness.setClock(`2026-12-01T04:${String(i + 1).padStart(2, "0")}:00Z`);
    await apiSetDone(page.request, await apiTask(page.request, stickyId, title));
  }
  await openBoard(page);
  await expect(topic(page)).toContainText("Đã xong (26)");
  await expect(topic(page).getByTestId("todo-done-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(task(page, P)).toHaveCount(0);
  await topic(page).getByTestId("todo-done-toggle").click();
  await expectState(page, P, "done");
  await toggle(page, P).click();
  await expect(child(page, ids[0]!)).toBeVisible(T10);

  const section = child(page, ids[0]!);
  await expect(section.getByTestId("todo-task")).toHaveCount(3);
  await section.getByTestId("todo-done-toggle").click();
  await expect(section.getByTestId("todo-task")).toHaveCount(5);
  await section.getByTestId("todo-done-toggle").click();
  await expect(section.getByTestId("todo-task")).toHaveCount(3);
});

test("AC-14 Đủ 20 sticky chủ đề vẫn mở được sticky con", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  for (let i = 2; i <= 20; i++) await apiSticky(page.request, `Chủ đề ${i}`, ((i - 1) % 6) + 1);
  await openBoard(page);
  await expect(page.getByTestId("todo-add-sticky")).toBeDisabled();
  await openViaMenu(page, P);
  await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T10);
  await expect(stickies(page)).toHaveCount(21);
  await expect(page.getByTestId("todo-add-sticky")).toBeDisabled();
});

test("AC-14 Sticky con không tính vào trần 20", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, numbered("việc", 5));
  for (let i = 2; i <= 19; i++) await apiSticky(page.request, `Chủ đề ${i}`, ((i - 1) % 6) + 1);
  for (const id of ids) await apiOpen(page.request, id);
  await openBoard(page);
  await expect(stickies(page)).toHaveCount(24, T10);
  await expect(page.getByTestId("todo-add-sticky")).toBeEnabled();
  await page.getByTestId("todo-add-sticky").click();
  await page.getByTestId("todo-sticky-name").fill("Chủ đề 20");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(stickies(page)).toHaveCount(25, T10);
  await expect(page.getByTestId("todo-add-sticky")).toBeDisabled();
});

test("AC-14 Thứ tự trong lưới", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, ["việc A", "việc B"], "S", 1);
  await apiSticky(page.request, "T", 3);
  await openBoard(page);
  await openViaMenu(page, "việc A");
  await expectStickies(page, ["S", "việc A", "T"]);
  await openViaMenu(page, "việc B");
  await expectStickies(page, ["S", "việc A", "việc B", "T"]);
  await addIn(child(page, s.ids[0]!), "việc C");
  await expect(taskMore(page, "việc C")).toBeVisible(T10);
  await openViaMenu(page, "việc C");
  await expectStickies(page, ["S", "việc A", "việc B", "việc C", "T"]);

  const sub = child(page, s.ids[1]!);
  await sub.getByTestId("todo-sticky-actions").click();
  await page.getByTestId("todo-sticky-up").click();
  await expectStickies(page, ["S", "việc B", "việc A", "việc C", "T"]);
  await expect(page.getByTestId("todo-sticky-up")).not.toHaveAttribute("aria-disabled", "true", T10);
  await page.getByTestId("todo-sticky-up").click();
  await expectStickies(page, ["việc B", "S", "việc A", "việc C", "T"]);
  for (const order of [
    ["S", "việc B", "việc A", "việc C", "T"],
    ["S", "việc A", "việc B", "việc C", "T"],
    ["S", "việc A", "việc C", "việc B", "T"],
    ["S", "việc A", "việc C", "T", "việc B"],
  ]) {
    await expect(page.getByTestId("todo-sticky-down")).not.toHaveAttribute("aria-disabled", "true", T10);
    await page.getByTestId("todo-sticky-down").click();
    await expectStickies(page, order);
  }
  await expect.poll(async () => (await apiBoard(page.request)).at(-1)?.parent?.id, T10).toBe(s.ids[1]);
  await page.reload();
  await expectStickies(page, ["S", "việc A", "việc C", "T", "việc B"]);
});

test("AC-14 Dán 10 dòng vào sticky con", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await seedChild(page.request, ids[0]!, ["đã có"]);
  await openBoard(page);
  await expectProgress(page, P, "0/1");
  const lines = numbered("dòng dán", 10);
  await paste(page, quickAddIn(child(page, ids[0]!)), lines.join("\n"));
  await page.getByTestId("todo-paste-add").click();
  await expectTitles(child(page, ids[0]!), ["đã có", ...lines]);
  await expectProgress(page, P, "0/11");
  await expect(children(page)).toHaveCount(1);
  await expect(page.getByTestId("todo-task-progress")).toHaveCount(1);
});

test("AC-15 Server chậm: chỉ một request, nút báo bận", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await openBoard(page);
  const puts = recordRequests(page, "PUT", /\/child$/);
  const held = await hold(page, CHILD_API, "PUT");

  await taskMore(page, P).click();
  await expect(openChild(page)).toHaveText(OPEN_CHILD);
  await openChild(page).focus();
  await page.keyboard.press("Enter");
  await expect(openChild(page)).toHaveAttribute("aria-disabled", "true", T10);
  await page.keyboard.press("Enter");
  await expect.poll(() => held.length, T10).toBe(1);
  await expect(children(page)).toHaveCount(0);
  expect(puts).toHaveLength(1);

  await held[0]!.continue();
  await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T10);
  expect(puts).toHaveLength(1);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  test(`AC-15 Lệnh mở lỗi (${mode.label})`, async ({ page, harness: _harness }) => {
    if (mode.timeout) await page.clock.install();
    const { ids } = await seed(page.request, [P]);
    await openBoard(page);
    const held: Route[] = [];
    await on(page, CHILD_API, "PUT", async (route) => {
      if (mode.fail) await mode.fail(route);
      else held.push(route);
    });

    await openViaMenu(page, P);
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await page.clock.fastForward(16_000);
    }
    await expect(boardError(page)).toContainText(errOpen(P), T15);
    await expect(children(page)).toHaveCount(0);
    for (const route of held) await route.abort("connectionfailed").catch(() => undefined);

    // Hàng nút vẫn mở để bấm lại.
    await page.unroute(CHILD_API);
    await expect(openChild(page)).not.toHaveAttribute("aria-disabled", "true", T10);
    await openChild(page).click();
    await expect(quickAddIn(child(page, ids[0]!))).toBeFocused(T10);
  });
}

test("AC-15 Mở một việc vừa bị xoá ở tab khác", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  await openBoard(page);
  await blindUntilWrite(page, "PUT");
  await apiDeleteTask(page.request, ids[0]!);

  await openViaMenu(page, P);
  await expect(boardError(page)).toContainText(ERR_TASK_GONE, T10);
  await expectTitles(topic(page), [FONT]);
  await expect(children(page)).toHaveCount(0);
});

test("AC-16 Sticky con riêng từng người", async ({ page, context, baseURL, harness, browser }) => {
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  const mai = await seed(page.request, ["Việc gốc của Mai"], "Bảng của Mai");
  const maiChild = await seedChild(page.request, mai.ids[0]!, ["Việc con của Mai"]);

  const anCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, anCtx, baseURL!, AN);
  const an = await anCtx.newPage();
  const own = await seed(an.request, ["Việc của An"], "Bảng của An", 1);
  await apiOpen(an.request, own.ids[0]!);

  await openBoard(an);
  await expect(child(an, own.ids[0]!)).toBeVisible(T10);
  await expect(stickies(an)).toHaveCount(2);
  await expect(an.locator("body")).not.toContainText("của Mai");
  expect(JSON.stringify(await apiBoard(an.request))).not.toContain("của Mai");

  const put = async (path: string, data: object) => {
    const res = await an.request.put(path, { data });
    return { status: res.status(), body: await res.text() };
  };
  const foreign = await put(`/api/todo/tasks/${mai.ids[0]}/child`, {});
  expect([foreign.status, JSON.parse(foreign.body)]).toEqual([404, { error: "task_not_found" }]);
  expect(foreign).toEqual(await put("/api/todo/tasks/999999/child", {}));
  expect(foreign).toEqual(await put(`/api/todo/tasks/${maiChild.ids[0]}/child`, {}));
  expect((await put(`/api/todo/tasks/${own.ids[0]}/place`, { stickyId: maiChild.stickyId, beforeId: null })).status).toBe(404);

  await openBoard(page);
  await expectTitles(child(page, mai.ids[0]!), ["Việc con của Mai"]);
  await expect(stickies(page)).toHaveCount(2);
  await anCtx.close();
});

const JAPANESE = "来週の定例会議の資料を準備して、関係者全員に共有してから議事録のひな形を作成する";
const WITH_LINK = "Xem http://host-noi-bo:8080/trang trước khi họp";

test("AC-18 Màn hẹp và tên dài", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [LONG, JAPANESE, WITH_LINK]);
  await apiSticky(page.request, COMMON, 1);
  const first = await seedChild(page.request, ids[0]!, ["bước một"]);
  await seedChild(page.request, first.ids[0]!, ["bước hai"]);
  await apiOpen(page.request, ids[1]!);
  await apiOpen(page.request, ids[2]!);
  await apiChoose(page.request, DAY1, ids[0]!);
  await apiChoose(page.request, DAY1, first.ids[0]!);
  await openBoard(page);

  const longChild = child(page, ids[0]!);
  const grandChild = child(page, first.ids[0]!);
  await expect(child(page, ids[1]!).getByRole("heading")).toHaveText(JAPANESE, T10);
  await expect(child(page, ids[2]!).getByRole("heading")).toHaveText(WITH_LINK);

  for (const width of [1280, 720, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await taskMore(page, LONG).click();
    await expect(taskRow(page)).toBeVisible();
    for (const area of [topic(page), longChild, grandChild, page.getByTestId("todo-today")]) {
      await expect.poll(() => overflowsOf(area), T10).toEqual([]);
    }
    await expect(progress(page, LONG)).toBeVisible();

    // Tên sticky con 2 dòng, "Từ: …" 1 dòng, nhãn chủ đề ở dải 2 dòng; cả ba có title là chữ đầy đủ.
    await expect(longChild.getByRole("heading")).toHaveText(LONG);
    await expect(longChild.getByTitle(LONG, { exact: true })).toBeVisible();
    expect(await linesOf(longChild.getByTitle(LONG, { exact: true })), `tên sticky con ở ${width}`).toBe(2);
    await expect(parentLink(grandChild)).toHaveAttribute("title", new RegExp(LONG));
    expect((await parentLink(grandChild).boundingBox())!.height, `"Từ: …" ở ${width}`).toBeLessThanOrEqual(40);
    await expect(itemTopic(page, "bước một")).toHaveAttribute("title", LONG);
    expect(await linesOf(itemTopic(page, "bước một")), `nhãn chủ đề ở ${width}`).toBeLessThanOrEqual(2);
    await page.keyboard.press("Escape");
    await expect(taskRow(page)).toHaveCount(0);
  }

  await taskMore(page, JAPANESE).click();
  const options = moveTarget(page).locator("option");
  await expect(options.filter({ hasText: `${LONG.slice(0, 40)}…` }).first()).toBeAttached();
  await expect(options.filter({ hasText: LONG.slice(0, 41) })).toHaveCount(0);
  await expect(options.filter({ hasText: COMMON })).toHaveCount(1);
});
