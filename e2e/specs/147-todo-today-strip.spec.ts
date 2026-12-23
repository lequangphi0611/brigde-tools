// @story: 147
// Dải "Hôm nay" (AC-1 … AC-15) và riêng tư hai tài khoản (AC-16). AC-17 và phần còn lại của AC-16 khoá bằng unit.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const DONE_API = "**/api/todo/tasks/*/done";
const TODAY_ITEM_API = "**/api/todo/today/item";

const STICKY = "Việc chung";
const OTHER = "Dự án";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

// Ngày VN dùng trong kịch bản: 30/11 Thứ Hai, 01/12 Thứ Ba, 04/12 Thứ Sáu, 07/12 Thứ Hai.
const DAY0 = "2026-11-30";
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";
const THU = "2026-12-03";
const FRI = "2026-12-04";
const SAT = "2026-12-05";
const MON = "2026-12-07";
const TUE = "2026-12-08";

const EMPTY_TEXT = "Chưa chọn việc nào. Bấm ⋯ ở một việc rồi chọn “Đưa vào Hôm nay”.";
const ADD = "Đưa vào Hôm nay";
const REMOVE = "Bỏ khỏi Hôm nay";
const ERR_NEW_DAY = "Đã sang ngày mới. Hãy chọn lại.";
const ERR_TODAY = "Chưa cập nhật được Hôm nay. Hãy thử lại.";
const ERR_LIMIT = "Hôm nay đã có 20 việc. Bỏ bớt rồi thêm.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";
const ERR_PLACE_CHANGED = "Bảng vừa đổi ở nơi khác. Hãy thử lại.";
const reminderText = (n: number) => `Đang có ${n} việc chưa xong. Nên giữ khoảng 3.`;
const yesterdayTitle = (n: number) => `Hôm qua còn ${n} việc chưa xong`;
const tickError = (title: string) => `Chưa cập nhật được “${title}”. Hãy tick lại.`;
const addedNotice = (title: string, i: number, n: number) => `Đã đưa “${title}” vào Hôm nay, vị trí ${i} trên ${n}`;
const position = (title: string, i: number, n: number) => `${title}: vị trí ${i} trên ${n}`;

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
/** Đưa vào (hoặc bỏ ra) Hôm nay của `day`; `day` phải là ngày hiện tại của đồng hồ server. */
async function apiChoose(api: APIRequestContext, day: string, taskId: number, chosen = true) {
  const res = await api.put("/api/todo/today/item", { data: { day, item: { kind: "task", id: taskId }, chosen } });
  const json = (res.headers()["content-type"] ?? "").includes("application/json");
  expect(res.ok() && json, `PUT /api/todo/today/item (việc ${taskId}, ngày ${day}): ${res.status()}`).toBe(true);
}
async function chooseAll(api: APIRequestContext, day: string, ids: number[]) {
  for (const id of ids) await apiChoose(api, day, id);
}
interface ApiBoard {
  stickies: Array<{ id: number; tasks: Array<{ id: number; title: string; doneAt: string | null }> }>;
  today?: { day: string; items: Array<{ kind: string; id: number }>; previous: { day: string; items: Array<{ id: number }> } | null };
}
async function apiBoard(api: APIRequestContext): Promise<ApiBoard> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return (await res.json()) as ApiBoard;
}
const todayIds = async (api: APIRequestContext) => (await apiBoard(api)).today?.items.map((i) => i.id);
const apiTitles = async (api: APIRequestContext) => (await apiBoard(api)).stickies.flatMap((s) => s.tasks.map((t) => t.title));
const apiDone = async (api: APIRequestContext, title: string) =>
  (await apiBoard(api)).stickies.flatMap((s) => s.tasks).find((t) => t.title === title)!.doneAt !== null;

/** Sticky `name` với các việc `titles`; trả id sticky và id việc. */
async function seed(api: APIRequestContext, titles: string[], name: string = STICKY, color = 1) {
  const stickyId = await apiSticky(api, name, color);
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
const quickAdd = (page: Page, name: string = STICKY) => page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true });
const sticky = (page: Page, name: string = STICKY) =>
  stickies(page).filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
const tasks = (page: Page) => page.getByTestId("todo-task");
const task = (page: Page, title: string) => tasks(page).filter({ has: page.getByText(title, { exact: true }) });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const taskRow = (page: Page) => page.getByTestId("todo-task-action-row");
const taskToday = (page: Page) => page.getByTestId("todo-task-today");
const mark = (page: Page, title: string) => task(page, title).getByTestId("todo-task-today-rank");
const marks = (page: Page) => page.getByTestId("todo-task-today-rank");

const strip = (page: Page) => page.getByTestId("todo-today");
const stripDate = (page: Page) => page.getByTestId("todo-today-date");
const stripEmpty = (page: Page) => page.getByTestId("todo-today-empty");
const reminder = (page: Page) => page.getByTestId("todo-today-reminder");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) => items(page).filter({ has: page.getByText(title, { exact: true }) });
const itemToggle = (page: Page, title: string) => item(page, title).getByTestId("todo-today-toggle");
const itemMore = (page: Page, title: string) => item(page, title).getByTestId("todo-today-actions");
const itemRow = (page: Page) => page.getByTestId("todo-today-action-row");
const up = (page: Page) => page.getByTestId("todo-today-up");
const down = (page: Page) => page.getByTestId("todo-today-down");
const remove = (page: Page) => page.getByTestId("todo-today-remove");

const previous = (page: Page) => page.getByTestId("todo-today-previous");
const previousItems = (page: Page) => page.getByTestId("todo-today-previous-item");
const rechoose = (page: Page, title: string) => page.getByRole("button", { name: `Chọn lại “${title}”`, exact: true });

const boardError = (page: Page) => page.getByTestId("todo-board-error");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");
/** Vùng được trình đọc màn hình đọc khi đổi chữ. */
const announced = (page: Page, text: string) => page.locator('[aria-live], [role="status"], [role="alert"]').filter({ hasText: text });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inOrder = (titles: string[]) => titles.map((t) => new RegExp(escapeRe(t)));
async function expectTitles(scope: Locator, titles: string[]) {
  await expect(scope.getByTestId("todo-task")).toHaveText(inOrder(titles), T10);
}
/** Trình đọc màn hình đọc được `text` trong `scope`. */
async function expectSpoken(scope: Locator, text: string) {
  await expect.poll(() => scope.ariaSnapshot(), T10).toContain(text);
}
/** Dải đúng là `open` (đánh số 1, 2, …) rồi tới `done` (không số). */
async function expectStrip(page: Page, open: string[], done: string[] = []) {
  await expect(items(page)).toHaveText(inOrder([...open, ...done]), T10);
  for (const [i, title] of open.entries()) {
    await expect(item(page, title)).toHaveAttribute("data-state", "open");
    await expect(item(page, title).getByTestId("todo-today-rank")).toContainText(String(i + 1));
    await expectSpoken(item(page, title), `Thứ ${i + 1}`);
  }
  for (const title of done) {
    await expect(item(page, title)).toHaveAttribute("data-state", "done");
    await expect(item(page, title).getByTestId("todo-today-rank")).toHaveCount(0);
  }
}
async function expectMark(page: Page, title: string, i: number) {
  await expect(mark(page, title)).toContainText(String(i), T10);
  await expect(mark(page, title)).toHaveAttribute("title", `Hôm nay, thứ ${i}`);
  await expectSpoken(task(page, title), `Hôm nay, thứ ${i}`);
}
async function expectNotBusy(button: Locator) {
  await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
}

async function openBoard(page: Page, state: "empty" | "ready" = "ready") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", state, T10);
}
async function chooseInSticky(page: Page, title: string) {
  await taskMore(page, title).click();
  await expect(taskToday(page)).toHaveText(ADD);
  await expectNotBusy(taskToday(page));
  await taskToday(page).click();
}
async function removeInStrip(page: Page, title: string) {
  await itemMore(page, title).click();
  await expect(remove(page)).toHaveText(REMOVE);
  await expectNotBusy(remove(page));
  await remove(page).click();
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
/** Như khi tab hiện lại: trang đọc lại bảng ngay. */
const tabShown = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));

// ---- Lỗi và trễ (page.route) ----

function recordRequests(page: Page, method: string, path: RegExp): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === method && path.test(new URL(r.url()).pathname)) seen.push(r.postData() ?? "");
  });
  return seen;
}
const todayPuts = (page: Page) => recordRequests(page, "PUT", /^\/api\/todo\/today\/(item|place)$/);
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
/** Tab thứ hai cùng phiên, kênh đẩy đã nối (các tab của một trình duyệt dùng chung kết nối). */
async function secondTab(context: BrowserContext, harness: Harness): Promise<Page> {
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

const boxOf = async (target: Locator) => (await target.boundingBox())!;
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
      const r = n.getBoundingClientRect();
      if (r.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`${n.tagName} "${(n.textContent ?? "").slice(0, 30)}"`);
    }
    return out;
  });
}

// ---------------------------------------------------------------------------

test("AC-1 Đưa việc vào Hôm nay", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  await seed(page.request, [A, B]);
  await seed(page.request, [C], OTHER, 2);
  await openBoard(page);
  await expect(stripEmpty(page)).toBeVisible();

  await chooseInSticky(page, B);
  await expectStrip(page, [B]);
  await expect(taskRow(page)).toHaveCount(0);
  await expect(taskMore(page, B)).toBeFocused();
  await chooseInSticky(page, C);
  await expectStrip(page, [B, C]);
  await expect(taskRow(page)).toHaveCount(0);
  await expect(taskMore(page, C)).toBeFocused();
  await expect(announced(page, addedNotice(C, 2, 2))).toHaveCount(1);

  for (const [title, name] of [[B, STICKY], [C, OTHER]] as const) {
    const topic = item(page, title).getByTestId("todo-today-topic");
    await expect(topic).toHaveText(name);
    await expect(topic).toHaveAttribute("data-color", (await sticky(page, name).getAttribute("data-color"))!);
  }
  await expectTitles(sticky(page), [A, B]);
  await expectTitles(sticky(page, OTHER), [C]);
  await expectMark(page, B, 1);
  await expectMark(page, C, 2);
  await expect(mark(page, A)).toHaveCount(0);

  await taskMore(page, B).click();
  await expect(taskToday(page)).toHaveText(REMOVE);

  await expect.poll(async () => (await todayIds(page.request))?.length, T10).toBe(2);
  await page.reload();
  await expectStrip(page, [B, C]);
  await expectMark(page, B, 1);
  await expectMark(page, C, 2);
});

test("AC-1 Đưa việc vào Hôm nay chỉ bằng bàn phím", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  await seed(page.request, [A, B]);
  await seed(page.request, [C], OTHER, 2);
  await openBoard(page);

  for (const [i, title] of [B, C].entries()) {
    await taskMore(page, title).focus();
    await page.keyboard.press("Enter");
    await tabTo(page, taskToday(page));
    await expectNotBusy(taskToday(page));
    await page.keyboard.press("Enter");
    await expect(items(page)).toHaveCount(i + 1, T10);
    await expect(taskRow(page)).toHaveCount(0);
    await expect(taskMore(page, title)).toBeFocused();
    await expect.poll(async () => (await todayIds(page.request))?.length, T10).toBe(i + 1);
  }
  await expectStrip(page, [B, C]);
});

test("AC-1 Dòng chưa lưu không có nút, việc đã xong không đưa vào được", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await apiSetDone(page.request, ids[1]!);
  await openBoard(page);

  // Đối chứng: việc đã lưu, chưa xong thì có nút.
  await taskMore(page, A).click();
  await expect(taskToday(page)).toHaveText(ADD);
  await taskMore(page, B).click();
  await expect(taskRow(page)).toBeVisible();
  await expect(taskToday(page)).toHaveCount(0);

  const held = await hold(page, TASKS_API, "POST");
  await quickAdd(page).fill("Đang gửi đi");
  await quickAdd(page).press("Enter");
  await expect(task(page, "Đang gửi đi")).toContainText("Đang lưu", T10);
  await expect(taskMore(page, "Đang gửi đi")).toHaveCount(0);
  await expect.poll(() => held.length, T10).toBe(1);
  await respond500(held[0]!);
  await expect(task(page, "Đang gửi đi")).toContainText("Chưa lưu", T10);
  await expect(taskMore(page, "Đang gửi đi")).toHaveCount(0);
});

test("AC-2 Dải khi chưa chọn gì", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setVn(harness, DAY1);
  await seed(page.request, [A]);
  await openBoard(page);

  await expect(strip(page).getByRole("heading", { name: "Hôm nay", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Hôm nay", exact: true })).toHaveAttribute("data-testid", "todo-today");
  await expect(stripDate(page)).toHaveText("Thứ Ba 01/12");
  await expect(stripEmpty(page)).toHaveText(EMPTY_TEXT);
  await expect(items(page)).toHaveCount(0);
  await expect(previous(page)).toHaveCount(0);
  const height = (await boxOf(strip(page))).height;
  expect(height).toBeLessThanOrEqual(120);

  await quickAdd(page).fill("Việc mới");
  await quickAdd(page).press("Enter");
  await expect(task(page, "Việc mới")).toHaveAttribute("data-state", "open", T10);
  expect((await boxOf(strip(page))).height).toBe(height);
  await toggle(page, "Việc mới").click();
  await expect(task(page, "Việc mới")).toHaveAttribute("data-state", "done", T10);
  expect((await boxOf(strip(page))).height).toBe(height);
  await taskMore(page, A).click();
  await page.getByTestId("todo-task-delete").click();
  await expect(task(page, A)).toHaveCount(0);
  expect((await boxOf(strip(page))).height).toBe(height);
});

test("AC-2 Bảng chưa có sticky thì không có dải", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  await openBoard(page, "empty");
  await expect(page.getByTestId("todo-intro")).toBeVisible();
  await expect(page.getByTestId("todo-sticky-form")).toBeVisible();
  await expect(strip(page)).toHaveCount(0);

  // Đối chứng: tạo sticky đầu tiên thì dải có ngay, chưa cần việc nào.
  await page.getByTestId("todo-sticky-name").fill(STICKY);
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(stripEmpty(page)).toHaveText(EMPTY_TEXT, T10);
});

test("AC-3 Bỏ khỏi Hôm nay", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids);
  await openBoard(page);
  await expectStrip(page, [A, B, C]);

  await removeInStrip(page, B);
  await expectStrip(page, [A, C]);
  await expect(itemMore(page, C)).toBeFocused();
  await expect(task(page, B)).toHaveAttribute("data-state", "open");
  await expect(mark(page, B)).toHaveCount(0);
  await expectMark(page, C, 2);

  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0], ids[2]]);
  await taskMore(page, C).click();
  await expect(taskToday(page)).toHaveText(REMOVE);
  await expectNotBusy(taskToday(page));
  await taskToday(page).click();
  await expectStrip(page, [A]);
  await expect(mark(page, C)).toHaveCount(0);

  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0]]);
  await chooseInSticky(page, B);
  await expectStrip(page, [A, B]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0], ids[1]]);

  await removeInStrip(page, B);
  await expectStrip(page, [A]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0]]);
  await removeInStrip(page, A);
  await expect(stripEmpty(page)).toHaveText(EMPTY_TEXT, T10);
  await expect(items(page)).toHaveCount(0);
  await expect(strip(page).getByRole("heading", { name: "Hôm nay", exact: true })).toBeFocused();
  await expect.poll(() => todayIds(page.request), T10).toEqual([]);
  await page.reload();
  await expect(stripEmpty(page)).toBeVisible(T10);
  await expect(marks(page)).toHaveCount(0);
});

test("AC-3 Bỏ được mục đã xong", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await chooseAll(page.request, DAY1, ids);
  await apiSetDone(page.request, ids[1]!);
  await openBoard(page);
  await expectStrip(page, [A], [B]);

  await itemMore(page, B).click();
  await expect(itemRow(page)).toBeVisible();
  await expect(remove(page)).toHaveText(REMOVE);
  await expect(up(page)).toHaveCount(0);
  await expect(down(page)).toHaveCount(0);
  await remove(page).click();
  await expectStrip(page, [A]);
  await expect(task(page, B)).toHaveAttribute("data-state", "done");
  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0]]);
});

test("AC-4 Xếp thứ tự trong dải", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids);
  await openBoard(page);
  await expectStrip(page, [A, B, C]);

  await expect(itemMore(page, C)).toHaveAccessibleName(`Thao tác trong Hôm nay cho ${C}`);
  await itemMore(page, C).click();
  await expect(itemRow(page)).toHaveRole("group");
  await expect(item(page, C)).toHaveAttribute("data-menu", "open");
  await expect(up(page)).toHaveText("Lên");
  await expect(down(page)).toHaveText("Xuống");
  await expect(remove(page)).toHaveText(REMOVE);
  await expect(down(page)).toHaveAttribute("aria-disabled", "true");

  await up(page).click();
  await expectStrip(page, [A, C, B]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0], ids[2], ids[1]]);
  await expectNotBusy(up(page));
  await up(page).click();
  await expectStrip(page, [C, A, B]);
  await expectMark(page, C, 1);
  await expectMark(page, A, 2);
  await expectMark(page, B, 3);
  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[2], ids[0], ids[1]]);
  await expect(itemRow(page)).toBeVisible();
  await expect(up(page)).toBeFocused();
  await expect(up(page)).toHaveAttribute("aria-disabled", "true");
  await expect(announced(page, position(C, 1, 3))).toHaveCount(1);
  await expectTitles(sticky(page), [A, B, C]);

  await page.reload();
  await expectStrip(page, [C, A, B]);
  await expectTitles(sticky(page), [A, B, C]);

  // Cả trang mỗi lúc một hàng nút; Escape đóng và trả focus về ⋯.
  const rows = itemRow(page).or(taskRow(page));
  await itemMore(page, A).click();
  await expect(itemRow(page)).toBeVisible();
  await taskMore(page, B).click();
  await expect(taskRow(page)).toBeVisible();
  await expect(rows).toHaveCount(1);
  await itemMore(page, B).click();
  await expect(itemRow(page)).toBeVisible();
  await expect(rows).toHaveCount(1);
  await remove(page).focus();
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(0);
  await expect(itemMore(page, B)).toBeFocused();
});

test("AC-5 Tick ở dải và ở sticky là một", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids);
  await openBoard(page);
  await expectStrip(page, [A, B, C]);
  const held = await hold(page, DONE_API, "PUT");

  await itemToggle(page, A).click();
  await expectStrip(page, [B, C], [A]);
  await expect(task(page, A)).toHaveAttribute("data-state", "done");
  await expect(toggle(page, A)).toBeChecked();
  await expect(itemToggle(page, A)).toBeChecked();
  await expect(itemToggle(page, A)).toBeFocused();
  await expectMark(page, B, 1);
  await expectMark(page, C, 2);
  await expect.poll(() => held.length, T10).toBe(1);
  await held[0]!.continue();
  await page.unroute(DONE_API);
  await expect.poll(() => apiDone(page.request, A), T10).toBe(true);

  await toggle(page, A).click();
  await expectStrip(page, [A, B, C]);
  await expect(task(page, A)).toHaveAttribute("data-state", "open");
  await expect(itemToggle(page, A)).not.toBeChecked();
  await expectMark(page, A, 1);
  await expect.poll(() => apiDone(page.request, A), T10).toBe(false);
});

test("AC-5 Tick ở dải bị lỗi thì cả hai chỗ về chưa xong", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids);
  await openBoard(page);
  await expectStrip(page, [A, B, C]);
  await on(page, DONE_API, "PUT", respond500);

  await itemToggle(page, B).click();
  const stripError = strip(page).getByTestId("todo-today-tick-error");
  const stickyError = sticky(page).getByTestId("todo-tick-error");
  await expect(stripError).toHaveText(tickError(B), T10);
  await expect(stickyError).toContainText(tickError(B));
  await expectStrip(page, [A, B, C]);
  await expect(task(page, B)).toHaveAttribute("data-state", "open");
  await expect(stickyError).toHaveRole("alert");
  await expect(strip(page).getByRole("alert")).toHaveCount(0);
  // Câu lỗi nằm ngay dưới mục B, trên mục C.
  const [b, err, c] = [await boxOf(item(page, B).getByTestId("todo-today-toggle")), await boxOf(stripError), await boxOf(item(page, C).getByTestId("todo-today-toggle"))];
  expect(err.y).toBeGreaterThanOrEqual(b.y + b.height - 4);
  expect(err.y + err.height).toBeLessThanOrEqual(c.y + 4);
});

for (const order of [
  { label: "dải trước, sticky sau", first: itemToggle, second: toggle },
  { label: "sticky trước, dải sau", first: toggle, second: itemToggle },
]) {
  test(`AC-5 Tick rồi bỏ tick thật nhanh ở hai chỗ, lần cuối thắng (${order.label})`, async ({ page, harness }) => {
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [A, B]);
    await chooseAll(page.request, DAY1, ids);
    await openBoard(page);
    await expectStrip(page, [A, B]);
    const held: Route[] = [];
    await on(page, DONE_API, "PUT", (route) => (held.length === 0 ? void held.push(route) : route.continue()));

    await order.first(page, A).click();
    await expect(toggle(page, A)).toBeChecked();
    await expect(itemToggle(page, A)).toBeChecked();
    await order.second(page, A).click();
    await expect(toggle(page, A)).not.toBeChecked();
    await expect(itemToggle(page, A)).not.toBeChecked();
    await expect.poll(() => held.length, T10).toBe(1);
    const undone = page.waitForResponse((r) => r.request().method() === "PUT" && /\/done$/.test(new URL(r.url()).pathname) && r.request().postDataJSON().done === false, T10);
    await held[0]!.continue();
    await undone;
    await expect.poll(() => apiDone(page.request, A), T10).toBe(false);
    await expectStrip(page, [A, B]);
    await expect(task(page, A)).toHaveAttribute("data-state", "open");
  });
}

test("AC-6 Nhắc khi quá ba việc", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const D = "Việc D";
  const { ids } = await seed(page.request, [A, B, C, D]);
  await chooseAll(page.request, DAY1, ids.slice(0, 3));
  await openBoard(page);
  await expectStrip(page, [A, B, C]);
  await expect(reminder(page)).toHaveCount(0);

  await chooseInSticky(page, D);
  await expectStrip(page, [A, B, C, D]);
  await expect(reminder(page)).toHaveText(reminderText(4));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await itemToggle(page, A).click();
  await expectStrip(page, [B, C, D], [A]);
  await expect(reminder(page)).toHaveCount(0);
  await itemToggle(page, A).click();
  await expect(reminder(page)).toHaveText(reminderText(4), T10);

  await expect.poll(async () => (await todayIds(page.request))?.length, T10).toBe(4);
  await removeInStrip(page, B);
  await expectStrip(page, [A, C, D]);
  await expect(reminder(page)).toHaveCount(0);
});

test("AC-6 Mục đã xong không tính vào câu nhắc", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const done = ["Xong 1", "Xong 2", "Xong 3"];
  const { ids } = await seed(page.request, [...done, A, B, C]);
  await chooseAll(page.request, DAY1, ids);
  for (const id of ids.slice(0, 3)) await apiSetDone(page.request, id);
  await openBoard(page);
  await expect(items(page)).toHaveCount(6, T10);
  await expect(page.locator('[data-testid="todo-today-item"][data-state="done"]')).toHaveCount(3);
  await expect(reminder(page)).toHaveCount(0);
});

test("AC-7 Sang ngày mới", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setVn(harness, DAY1, "10:00");
  const { ids } = await seed(page.request, [A, B]);
  await chooseAll(page.request, DAY1, ids);
  await apiSetDone(page.request, ids[0]!);

  await setVn(harness, DAY1, "23:59");
  await openBoard(page);
  await expect(stripDate(page)).toHaveText("Thứ Ba 01/12");
  await expectStrip(page, [B], [A]);

  await setVn(harness, DAY2, "00:00");
  await page.reload();
  await expect(stripDate(page)).toHaveText("Thứ Tư 02/12", T10);
  await expect(stripEmpty(page)).toHaveText(EMPTY_TEXT);
  await expect(items(page)).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await expect(task(page, A)).toHaveAttribute("data-state", "done");
  await expect(task(page, B)).toHaveAttribute("data-state", "open");
  await expect(previous(page).getByText(yesterdayTitle(1), { exact: true })).toBeVisible();
  await expect(previousItems(page)).toHaveText(inOrder([B]));
  await expect(previous(page).getByText(A, { exact: true })).toHaveCount(0);
  await expect(rechoose(page, B)).toHaveText("Chọn lại");

  const wide = [await boxOf(stripEmpty(page)), await boxOf(previous(page))] as const;
  expect(wide[1].x, "≥ 900px: bên phải").toBeGreaterThanOrEqual(wide[0].x + wide[0].width - 1);
  await page.setViewportSize({ width: 720, height: 800 });
  await expect
    .poll(async () => (await boxOf(previous(page))).y - (await boxOf(stripEmpty(page))).y - (await boxOf(stripEmpty(page))).height, T10)
    .toBeGreaterThanOrEqual(-1);
});

test("AC-8 Chọn lại việc hôm trước", async ({ page, harness }) => {
  await setVn(harness, FRI);
  const D = "Việc D";
  // Thứ tự trong sticky ngược thứ tự đã chọn, để thấy danh sách theo thứ tự hôm đó.
  const { ids } = await seed(page.request, [D, C, B, A]);
  const [d, c, b, a] = ids as [number, number, number, number];
  await chooseAll(page.request, FRI, [a, b, c, d]);
  await apiSetDone(page.request, a);

  await setVn(harness, MON);
  await openBoard(page);
  await expect(stripDate(page)).toHaveText("Thứ Hai 07/12");
  await expect(previous(page).getByText("Thứ Sáu 04/12 còn 3 việc chưa xong", { exact: true })).toBeVisible();
  await expect(previousItems(page)).toHaveText(inOrder([B, C, D]));
  for (const title of [B, C, D]) await expect(rechoose(page, title)).toHaveText("Chọn lại");

  await rechoose(page, C).click();
  await expectStrip(page, [C]);
  await expect(previousItems(page)).toHaveText(inOrder([B, D]));
  await expect(rechoose(page, D)).toBeFocused();
  await expect.poll(() => todayIds(page.request), T10).toEqual([c]);

  await expectNotBusy(rechoose(page, B));
  await rechoose(page, B).click();
  await expectStrip(page, [C, B]);
  await expect(previousItems(page)).toHaveText(inOrder([D]));
  await expect(rechoose(page, D)).toBeFocused();
  await expect.poll(() => todayIds(page.request), T10).toEqual([c, b]);

  await expectNotBusy(rechoose(page, D));
  await rechoose(page, D).click();
  await expectStrip(page, [C, B, D]);
  await expect(previous(page)).toHaveCount(0);
  await expect(itemMore(page, D)).toBeFocused();
});

test("AC-8 Dải đủ 3 mục thì danh sách hôm trước gập còn một dòng, bấm thì mở lại", async ({ page, harness }) => {
  await setVn(harness, FRI);
  const { ids } = await seed(page.request, ["Cũ 1", "Cũ 2", A, B, C]);
  await chooseAll(page.request, FRI, ids.slice(0, 2));
  await setVn(harness, MON);
  await chooseAll(page.request, MON, ids.slice(2));
  await apiSetDone(page.request, ids[2]!);
  await openBoard(page);
  await expectStrip(page, [B, C], [A]);
  const toggle = page.getByTestId("todo-today-previous-toggle");
  await expect(previous(page).getByText("Thứ Sáu 04/12 còn 2 việc chưa xong", { exact: true })).toBeVisible();
  await expect(previousItems(page)).toHaveCount(0);
  await expect(toggle).toHaveText("Xem");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await toggle.click();
  await expect(previousItems(page)).toHaveText(inOrder(["Cũ 1", "Cũ 2"]));
  await expect(toggle).toHaveText("Thu gọn");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toBeFocused();

  await rechoose(page, "Cũ 1").click();
  await expectStrip(page, [B, C, "Cũ 1"], [A]);
  await expect(previousItems(page)).toHaveText(inOrder(["Cũ 2"]));
  await expect(rechoose(page, "Cũ 2")).toBeFocused();
  await expect.poll(() => todayIds(page.request), T10).toHaveLength(4);

  await toggle.click();
  await expect(previousItems(page)).toHaveCount(0);
  await expect(previous(page).getByText("Thứ Sáu 04/12 còn 1 việc chưa xong", { exact: true })).toBeVisible();

  await removeInStrip(page, C);
  await removeInStrip(page, "Cũ 1");
  await expectStrip(page, [B], [A]);
  await expect(previousItems(page)).toHaveText(inOrder(["Cũ 1", "Cũ 2"]), T10);
  await expect(toggle).toHaveCount(0);
});

test("AC-8 Thứ Ba chỉ xét ngày gần nhất có chọn", async ({ page, harness }) => {
  await setVn(harness, FRI);
  const { ids } = await seed(page.request, [B, C, "Việc D"]);
  await chooseAll(page.request, FRI, ids);
  await setVn(harness, MON);
  await openBoard(page);
  await rechoose(page, C).click();
  await expectStrip(page, [C]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[1]]);

  await setVn(harness, TUE);
  await page.reload();
  await expect(previous(page).getByText(yesterdayTitle(1), { exact: true })).toBeVisible(T10);
  await expect(previousItems(page)).toHaveText(inOrder([C]));
  await expect(task(page, B)).toHaveAttribute("data-state", "open");
  await expect(task(page, "Việc D")).toHaveAttribute("data-state", "open");
});

test("AC-8 Ngày gần nhất đã xong hết thì không lùi về ngày cũ hơn", async ({ page, harness }) => {
  await setVn(harness, THU);
  const { ids } = await seed(page.request, [A, B]);
  await apiChoose(page.request, THU, ids[0]!);
  await setVn(harness, FRI);
  await apiChoose(page.request, FRI, ids[1]!);
  await apiSetDone(page.request, ids[1]!);
  await setVn(harness, MON);
  await openBoard(page);
  await expect(stripEmpty(page)).toBeVisible();
  await expect(task(page, A)).toHaveAttribute("data-state", "open");
  await expect(previous(page)).toHaveCount(0);
});

test("AC-8 Ngày đã bỏ ra hết thì không tính là ngày có chọn", async ({ page, harness }) => {
  await setVn(harness, THU);
  const { ids } = await seed(page.request, [A, B]);
  await apiChoose(page.request, THU, ids[0]!);
  await setVn(harness, SAT);
  await apiChoose(page.request, SAT, ids[1]!);
  await apiChoose(page.request, SAT, ids[1]!, false);
  await setVn(harness, MON);
  await openBoard(page);
  await expect(previous(page).getByText("Thứ Năm 03/12 còn 1 việc chưa xong", { exact: true })).toBeVisible();
  await expect(previousItems(page)).toHaveText(inOrder([A]));
});

/** DAY1 23:50, dải có A, B; trang đang mở. */
async function openBeforeMidnight(page: Page, harness: Harness) {
  await setVn(harness, DAY1, "23:50");
  const { ids } = await seed(page.request, [A, B]);
  await chooseAll(page.request, DAY1, ids);
  await openBoard(page);
  await expectStrip(page, [A, B]);
  return ids;
}
async function expectNewDay(page: Page) {
  await expect(stripDate(page)).toHaveText("Thứ Tư 02/12", T10);
  await expect(stripEmpty(page)).toBeVisible();
  await expect(items(page)).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await expect(previous(page).getByText(yesterdayTitle(2), { exact: true })).toBeVisible();
}

test("AC-9 Trang mở qua nửa đêm tự sang ngày mới trong 60 giây", async ({ page, harness }) => {
  await page.clock.install();
  await openBeforeMidnight(page, harness);
  await quickAdd(page).fill("đang gõ dở");

  await setVn(harness, DAY2, "00:01");
  await page.clock.fastForward(61_000);
  await expectNewDay(page);
  await expect(quickAdd(page)).toHaveValue("đang gõ dở");
});

test("AC-9 Tab hiện lại thì sang ngày mới ngay", async ({ page, harness }) => {
  await openBeforeMidnight(page, harness);
  await quickAdd(page).fill("đang gõ dở");

  await setVn(harness, DAY2, "00:01");
  await tabShown(page);
  await expectNewDay(page);
  await expect(quickAdd(page)).toHaveValue("đang gõ dở");
});

const PREV = "Việc hôm kia";
for (const mode of [
  { label: "đưa vào", act: (page: Page) => chooseInSticky(page, C) },
  { label: "bỏ ra", act: (page: Page) => removeInStrip(page, A) },
  {
    label: "đổi thứ tự",
    act: async (page: Page) => {
      await itemMore(page, B).click();
      await up(page).click();
    },
  },
  { label: "Chọn lại", act: (page: Page) => rechoose(page, PREV).click() },
]) {
  test(`AC-9 Lệnh của ngày cũ không ghi gì (${mode.label})`, async ({ page, harness }) => {
    await setVn(harness, DAY0);
    const { ids } = await seed(page.request, [A, B, C, PREV]);
    const [a, b, , p] = ids as [number, number, number, number];
    await apiChoose(page.request, DAY0, p);
    await setVn(harness, DAY1, "23:50");
    await chooseAll(page.request, DAY1, [a, b]);
    await openBoard(page);
    await expectStrip(page, [A, B]);

    // Trang chưa đọc lại bảng cho tới lúc gửi lệnh (kể cả lượt đọc do kênh đẩy vừa nối).
    await blindUntilWrite(page, "PUT");
    await setVn(harness, DAY2, "00:01");
    await mode.act(page);
    await expect(boardError(page)).toContainText(ERR_NEW_DAY, T10);
    await expectNewDay(page);
    expect(await todayIds(page.request)).toEqual([]);
    await setVn(harness, DAY1, "23:50");
    const old = (await apiBoard(page.request)).today!;
    expect(old.items.map((i) => i.id)).toEqual([a, b]);
    expect(old.previous?.items.map((i) => i.id)).toEqual([p]);
  });
}

test("AC-9 Bảng ngày mới tới khi lệnh ngày cũ còn đang gửi", async ({ page, harness }) => {
  await setVn(harness, DAY1, "23:50");
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids.slice(0, 2));
  await openBoard(page);
  await expectStrip(page, [A, B]);
  const held = await hold(page, TODAY_ITEM_API, "PUT");
  await blindUntilWrite(page, "PUT");
  await chooseInSticky(page, C);
  await expectStrip(page, [A, B, C]);
  await expect.poll(() => held.length, T10).toBe(1);

  await setVn(harness, DAY2, "00:01");
  await tabShown(page);
  await expectNewDay(page);

  await held[0]!.continue();
  await expect(boardError(page)).toContainText(ERR_NEW_DAY, T10);
  await expectNewDay(page);
  expect(await todayIds(page.request)).toEqual([]);
});

test("AC-9 Mất câu trả lời và đọc lại thấy đã sang ngày khác", async ({ page, harness }) => {
  await setVn(harness, DAY1, "23:50");
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids.slice(0, 2));
  await openBoard(page);
  await expectStrip(page, [A, B]);
  await on(page, TODAY_ITEM_API, "PUT", async (route) => {
    const res = await route.fetch();
    expect(res.ok(), `đưa vào: ${res.status()}`).toBe(true);
    await setVn(harness, DAY2, "00:01");
    await route.abort("connectionfailed");
  });
  await blindUntilWrite(page, "PUT");

  await chooseInSticky(page, C);
  await expect(boardError(page)).toContainText(ERR_NEW_DAY, T10);
  await expect(stripDate(page)).toHaveText("Thứ Tư 02/12", T10);
  await expect(items(page)).toHaveCount(0);
});

test("AC-9 Tick việc ở dải cũ vẫn được lưu", async ({ page, harness }) => {
  await openBeforeMidnight(page, harness);
  await blindUntilWrite(page, "PUT");
  await setVn(harness, DAY2, "00:01");
  await itemToggle(page, A).click();
  await expect.poll(() => apiDone(page.request, A), T10).toBe(true);
  await expect(task(page, A)).toHaveAttribute("data-state", "done", T10);
  await expect(boardError(page)).toHaveCount(0);
});

test.describe("trình duyệt đặt múi giờ khác", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("AC-9 Thứ, ngày và Hôm qua theo ngày của server", async ({ page, harness }) => {
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [A]);
    await apiChoose(page.request, DAY1, ids[0]!);
    await setVn(harness, DAY2, "00:30");
    await openBoard(page);
    await expect(stripDate(page)).toHaveText("Thứ Tư 02/12");
    await expect(previous(page).getByText(yesterdayTitle(1), { exact: true })).toBeVisible();
  });
});

/** Dải A, B, C; A và C ở "Việc chung", B ở sticky "Dự án". */
async function seedSplit(api: APIRequestContext) {
  const main = await seed(api, [A, C]);
  const other = await seed(api, [B], OTHER, 2);
  await chooseAll(api, DAY1, [main.ids[0]!, other.ids[0]!, main.ids[1]!]);
}

for (const mode of [
  {
    label: "xoá việc",
    act: async (page: Page) => {
      await taskMore(page, B).click();
      await page.getByTestId("todo-task-delete").click();
    },
  },
  {
    label: "xoá sticky",
    act: async (page: Page) => {
      await page.getByRole("button", { name: `Thao tác cho sticky ${OTHER}`, exact: true }).click();
      await page.getByTestId("todo-sticky-delete").click();
    },
  },
]) {
  test(`AC-10 Xoá rồi hoàn tác giữ đúng chỗ trong dải (${mode.label})`, async ({ page, harness }) => {
    await setVn(harness, DAY1);
    await seedSplit(page.request);
    await openBoard(page);
    await expectStrip(page, [A, B, C]);

    await mode.act(page);
    await expectStrip(page, [A, C]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await undoButton(page).click();
    await expectStrip(page, [A, B, C]);
    await expectMark(page, B, 2);
  });
}

test("AC-10 Xoá, đổi chỗ rồi hoàn tác không mất hay trùng chỗ", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  await seedSplit(page.request);
  await openBoard(page);
  await expectStrip(page, [A, B, C]);
  await taskMore(page, B).click();
  await page.getByTestId("todo-task-delete").click();
  await expectStrip(page, [A, C]);
  await expect.poll(async () => (await todayIds(page.request))?.length, T10).toBe(2);

  await itemMore(page, A).click();
  await down(page).click();
  await expectStrip(page, [C, A]);
  await expectNotBusy(up(page));
  await undoButton(page).click();

  await expect(items(page)).toHaveCount(3, T10);
  for (const title of [A, B, C]) await expect(item(page, title)).toHaveCount(1);
  await expect.poll(async () => (await items(page).getByTestId("todo-today-rank").allTextContents()).map((t) => t.replace(/\D/g, "")), T10).toEqual(["1", "2", "3"]);
  const order = async () => (await items(page).allTextContents()).map((t) => [A, B, C].find((title) => t.includes(title)));
  const shown = await order();
  expect(shown.indexOf(C)).toBeLessThan(shown.indexOf(A));
  await page.reload();
  await expect.poll(order, T10).toEqual(shown);
});

test("AC-10 Việc hôm trước đã xoá không nằm trong danh sách chọn lại", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids);
  await apiDeleteTask(page.request, ids[1]!);
  await setVn(harness, DAY2);
  await openBoard(page);
  await expect(previous(page).getByText(yesterdayTitle(2), { exact: true })).toBeVisible();
  await expect(previousItems(page)).toHaveText(inOrder([A, C]));
});

test("AC-11 Dải luôn khớp với bảng", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const s = await seed(page.request, [A, B]);
  await seed(page.request, [C], OTHER, 2);
  await chooseAll(page.request, DAY1, [s.ids[1]!, s.ids[0]!]);
  await openBoard(page);
  await expectStrip(page, [B, A]);

  const renamed = "Việc A đã đổi tên";
  await taskMore(page, A).click();
  await page.getByTestId("todo-task-rename").click();
  await page.getByTestId("todo-task-edit-input").fill(renamed);
  await page.getByTestId("todo-task-edit-save").click();
  await expectStrip(page, [B, renamed]);

  await taskMore(page, renamed).click();
  await page.getByTestId("todo-task-move-target").selectOption({ label: OTHER });
  await page.getByTestId("todo-task-move").click();
  const topic = item(page, renamed).getByTestId("todo-today-topic");
  await expect(topic).toHaveText(OTHER, T10);
  await expect(topic).toHaveAttribute("data-color", "2");
  await expectStrip(page, [B, renamed]);

  const newName = "Khách hàng";
  await page.getByRole("button", { name: `Thao tác cho sticky ${OTHER}`, exact: true }).click();
  await page.getByTestId("todo-sticky-edit").click();
  await page.getByTestId("todo-sticky-edit-name").fill(newName);
  await page.getByTestId("todo-sticky-edit-color").nth(3).check();
  await page.getByTestId("todo-sticky-edit-save").click();
  await expect(topic).toHaveText(newName, T10);
  await expect(topic).toHaveAttribute("data-color", (await sticky(page, newName).getAttribute("data-color"))!);
  await expect(topic).not.toHaveAttribute("data-color", "2");
  await expectStrip(page, [B, renamed]);
});

test("AC-11 Việc đã xong ngoài 20 việc gần nhất vẫn hiện ở dải", async ({ page, harness }) => {
  await setVn(harness, DAY1, "09:00");
  const { stickyId, ids } = await seed(page.request, [A]);
  await apiChoose(page.request, DAY1, ids[0]!);
  await apiSetDone(page.request, ids[0]!);
  for (const [i, title] of numbered("Xong", 20).entries()) {
    await setVn(harness, DAY1, `10:${String(i + 1).padStart(2, "0")}`);
    await apiSetDone(page.request, await apiTask(page.request, stickyId, title));
  }
  await openBoard(page);
  await expectStrip(page, [], [A]);
  await expect(itemToggle(page, A)).toBeChecked();

  await expect(sticky(page)).toContainText("Đã xong (21)");
  await sticky(page).getByTestId("todo-done-toggle").click();
  await expect(sticky(page).getByTestId("todo-task")).toHaveCount(20, T10);
  await expect(task(page, A)).toHaveCount(0);
  await expect(sticky(page).getByTestId("todo-done-older")).toHaveText("Còn 1 việc xong cũ hơn, không hiện trên bảng.");

  await itemToggle(page, A).click();
  await expectStrip(page, [A]);
  await expect(task(page, A)).toHaveAttribute("data-state", "open", T10);
  await expect(sticky(page)).toContainText("Đã xong (20)");
  await expect.poll(() => apiDone(page.request, A), T10).toBe(false);
});

test("AC-12 Tab kia hiện theo từng bước", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await apiChoose(page.request, DAY1, ids[1]!);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await expectStrip(tab2, [B]);

  await chooseInSticky(page, A);
  await expectStrip(tab2, [B, A]);
  await itemMore(page, A).click();
  await expectNotBusy(up(page));
  await up(page).click();
  await expectStrip(tab2, [A, B]);
  await expectNotBusy(remove(page));
  await remove(page).click();
  await expectStrip(tab2, [B]);
});

test("AC-12 Hai tab cùng đưa một việc vào", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await blindUntilWrite(tab2, "PUT");
  await chooseInSticky(page, A);
  await expect.poll(() => todayIds(page.request), T10).toEqual(ids);
  await expect(items(tab2)).toHaveCount(0);

  await chooseInSticky(tab2, A);
  await expectStrip(tab2, [A]);
  await expectStrip(page, [A]);
  await expect.poll(() => todayIds(page.request), T10).toEqual(ids);
  await expect(boardError(tab2)).toHaveCount(0);
});

for (const mode of [
  { label: "xếp C trước mốc vừa bị bỏ", moved: C },
  { label: "đổi chỗ chính mục vừa bị bỏ", moved: B },
]) {
  test(`AC-12 Đổi thứ tự khi tab kia vừa bỏ B (${mode.label})`, async ({ page, context, harness }) => {
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [A, B, C]);
    await chooseAll(page.request, DAY1, ids);
    await openBoard(page);
    const tab2 = await secondTab(context, harness);
    await blindUntilWrite(page, "PUT");
    await removeInStrip(tab2, B);
    await expectStrip(tab2, [A, C]);
    await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0], ids[2]]);
    await expectStrip(page, [A, B, C]);

    // "Lên" ở C là đặt C trước B; "Lên" ở B là đổi chỗ chính B.
    await itemMore(page, mode.moved).click();
    await up(page).click();
    await expect(boardError(page)).toContainText(ERR_PLACE_CHANGED, T10);
    await expectStrip(page, [A, C]);
    expect(await todayIds(page.request)).toEqual([ids[0], ids[2]]);
    expect(await apiTitles(page.request)).toEqual([A, B, C]);
  });
}

test("AC-12 Server đã đưa vào nhưng câu trả lời bị mất", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  const puts = todayPuts(page);
  await on(page, TODAY_ITEM_API, "PUT", loseResponse);
  await taskMore(page, A).click();
  await expect(taskToday(page)).toHaveText(ADD);
  const reread = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/todo/board", T10);
  await taskToday(page).click();
  await reread;
  await expectStrip(page, [A]);
  await itemMore(page, A).click();
  await expectNotBusy(remove(page));
  await expect(boardError(page)).toHaveCount(0);
  expect(await todayIds(page.request)).toEqual(ids);
  expect(puts).toHaveLength(1);
});

test("AC-13 Server chậm: dải đổi ngay, mọi nút báo bận", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const { ids } = await seed(page.request, [A, "Cũ 1", "Cũ 2"]);
  const [a, p, q] = ids as [number, number, number];
  await chooseAll(page.request, DAY0, [p, q]);
  await setVn(harness, DAY1);
  await apiChoose(page.request, DAY1, a);
  await openBoard(page);
  await expectStrip(page, [A]);
  const puts = todayPuts(page);
  const held = await hold(page, TODAY_ITEM_API, "PUT");

  await rechoose(page, "Cũ 1").click();
  await expectStrip(page, [A, "Cũ 1"]);
  await expect.poll(() => held.length, T10).toBe(1);
  const busyIgnores = async (button: Locator) => {
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toBeFocused();
  };
  await busyIgnores(rechoose(page, "Cũ 2"));
  await itemMore(page, A).click();
  await busyIgnores(down(page));
  await busyIgnores(remove(page));
  await itemMore(page, "Cũ 1").click();
  await busyIgnores(up(page));
  await taskMore(page, "Cũ 2").click();
  await busyIgnores(taskToday(page));
  await expectStrip(page, [A, "Cũ 1"]);
  expect(puts).toHaveLength(1);

  await held[0]!.continue();
  await expectNotBusy(taskToday(page));
  await expectStrip(page, [A, "Cũ 1"]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([a, p]);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  test(`AC-13 Lệnh lỗi thì dải về như cũ dù không tải lại được bảng (${mode.label})`, async ({ page, harness }) => {
    if (mode.timeout) await page.clock.install();
    await setVn(harness, DAY0);
    const { ids } = await seed(page.request, [A, B]);
    await apiChoose(page.request, DAY0, ids[1]!);
    await setVn(harness, DAY1);
    await openBoard(page);
    await expect(stripEmpty(page)).toBeVisible();
    await on(page, BOARD_API, "GET", dropRequest);
    const held: Route[] = [];
    await on(page, TODAY_ITEM_API, "PUT", async (route) => {
      if (mode.fail) await mode.fail(route);
      else held.push(route);
    });

    await rechoose(page, B).click();
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await expectStrip(page, [B]);
      await page.clock.fastForward(16_000);
    }
    await expect(boardError(page)).toContainText(ERR_TODAY, T15);
    await expect(items(page)).toHaveCount(0);
    await expect(stripEmpty(page)).toBeVisible();
    await expect(previousItems(page)).toHaveText(inOrder([B]));
    await expect(marks(page)).toHaveCount(0);
    for (const route of held) await route.abort("connectionfailed").catch(() => undefined);
  });
}

test("AC-13 Đổi thứ tự lỗi thì về thứ tự cũ", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await chooseAll(page.request, DAY1, ids);
  await openBoard(page);
  await expectStrip(page, [A, B]);
  await on(page, BOARD_API, "GET", dropRequest);
  await on(page, "**/api/todo/today/place", "PUT", respond500);
  await itemMore(page, B).click();
  await up(page).click();
  await expect(boardError(page)).toContainText(ERR_TODAY, T15);
  await expectStrip(page, [A, B]);
});

test("AC-13 Đưa vào một việc vừa bị xoá ở tab khác", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await openBoard(page);
  await blindUntilWrite(page, "PUT");
  await apiDeleteTask(page.request, ids[1]!);

  await chooseInSticky(page, B);
  await expect(boardError(page)).toContainText(ERR_TASK_GONE, T10);
  await expect(items(page)).toHaveCount(0);
  await expect(stripEmpty(page)).toBeVisible();
});

test("AC-14 Trần 20 mục", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const titles = numbered("Việc số", 21);
  const { ids } = await seed(page.request, titles);
  await chooseAll(page.request, DAY1, ids.slice(0, 20));
  await apiSetDone(page.request, ids[0]!);
  await apiSetDone(page.request, ids[1]!);
  await openBoard(page);
  await expect(items(page)).toHaveCount(20, T10);

  await chooseInSticky(page, titles[20]!);
  await expect(boardError(page)).toContainText(ERR_LIMIT, T10);
  await expect(items(page)).toHaveCount(20);
  await expect(item(page, titles[20]!)).toHaveCount(0);

  // Đưa lại một việc đang có vẫn thành công, không đổi gì.
  const before = await todayIds(page.request);
  await apiChoose(page.request, DAY1, ids[4]!);
  expect(await todayIds(page.request)).toEqual(before);

  // Xoá một việc đang có, đưa việc khác vào chỗ trống, rồi hoàn tác: không bị trần chặn.
  await taskMore(page, titles[5]!).click();
  await page.getByTestId("todo-task-delete").click();
  await expect(items(page)).toHaveCount(19, T10);
  await chooseInSticky(page, titles[20]!);
  await expect(items(page)).toHaveCount(20, T10);
  await expect.poll(async () => (await todayIds(page.request))?.length, T10).toBe(20);
  await undoButton(page).click();
  await expect(items(page)).toHaveCount(21, T10);
  await expect(item(page, titles[5]!)).toHaveCount(1);
});

const LONG = "x".repeat(200);
const JAPANESE = "来週の定例会議の資料を準備して、関係者全員に共有してから議事録のひな形を作成する";
const LINK = "http://host-noi-bo:8080/trang";
const WITH_LINK = `Xem ${LINK} trước khi họp`;
const LONG_TOPIC = "Chủ đề rất dài để kiểm tra nhãn trong dải".slice(0, 40).padEnd(40, "z");

test("AC-15 Màn hẹp và tên dài không tràn", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const { ids } = await seed(page.request, [LONG, JAPANESE, WITH_LINK, `Cũ ${"y".repeat(190)}`, `古い作業 ${JAPANESE}`], LONG_TOPIC);
  await chooseAll(page.request, DAY0, ids.slice(3));
  await setVn(harness, DAY1);
  await openBoard(page);
  await expect(previousItems(page)).toHaveCount(2);
  for (const width of [1280, 720, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => overflowsOf(strip(page)), T10).toEqual([]);
    await expect.poll(() => overflowsOf(previous(page)), T10).toEqual([]);
  }

  await chooseAll(page.request, DAY1, ids.slice(0, 3));
  await page.reload();
  await expect(items(page)).toHaveCount(3, T10);
  for (const width of [1280, 720, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await items(page).first().getByTestId("todo-today-actions").click();
    await expect(itemRow(page)).toBeVisible();
    await expect.poll(() => overflowsOf(strip(page)), T10).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(itemRow(page)).toHaveCount(0);
  }
  // Dải 3 mục không ghim.
  expect(await strip(page).evaluate((el) => getComputedStyle(el).position)).not.toMatch(/sticky|fixed/);
});

test("AC-15 Link trong dải mở tab mới và không tick", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [WITH_LINK]);
  await apiChoose(page.request, DAY1, ids[0]!);
  // Không gọi ra ngoài: địa chỉ do test trả lời.
  await context.route("http://host-noi-bo:8080/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>ok</p>" }));
  await openBoard(page);
  const dones = recordRequests(page, "PUT", /\/done$/);

  await expect(item(page, WITH_LINK).getByText(WITH_LINK, { exact: true })).toBeVisible();
  const link = item(page, WITH_LINK).getByTestId("todo-today-link");
  await expect(link).toHaveText(LINK);
  await expect(link).toHaveRole("link");
  await expect(link).toHaveAttribute("href", LINK);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  const opened = context.waitForEvent("page", T10);
  await link.click();
  const tab = await opened;
  await expect(tab).toHaveURL(LINK);
  await tab.close();
  await expect(itemToggle(page, WITH_LINK)).not.toBeChecked();
  expect(dones).toHaveLength(0);
});

test("AC-16 Hôm nay riêng từng người", async ({ page, context, baseURL, harness, browser }) => {
  await setVn(harness, DAY1);
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  const mai = await seed(page.request, ["Việc T của Mai"], "Bảng S của Mai");
  await apiChoose(page.request, DAY1, mai.ids[0]!);

  const anCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, anCtx, baseURL!, AN);
  const an = await anCtx.newPage();
  await seed(an.request, ["Việc của An"]);
  await openBoard(an);
  await expect(stripEmpty(an)).toBeVisible();
  await expect(an.locator("body")).not.toContainText("của Mai");
  expect((await apiBoard(an.request)).today).toMatchObject({ items: [], previous: null });

  const put = async (path: string, data: object) => {
    const res = await an.request.put(path, { data });
    return { status: res.status(), body: await res.text() };
  };
  const chooseBody = (id: number) => ({ day: DAY1, item: { kind: "task", id }, chosen: true });
  const foreign = await put("/api/todo/today/item", chooseBody(mai.ids[0]!));
  expect(foreign.status).toBe(404);
  expect(JSON.parse(foreign.body)).toEqual({ error: "task_not_found" });
  expect(foreign).toEqual(await put("/api/todo/today/item", chooseBody(999_999)));
  expect((await put("/api/todo/today/item", { ...chooseBody(mai.ids[0]!), chosen: false })).status).toBe(200);
  const place = await put("/api/todo/today/place", { day: DAY1, item: { kind: "task", id: mai.ids[0]! }, before: null });
  expect(place.status).toBe(404);
  expect(JSON.parse(place.body)).toEqual({ error: "today_item_not_found" });

  expect(await todayIds(page.request)).toEqual(mai.ids);
  await openBoard(page);
  await expectStrip(page, ["Việc T của Mai"]);
  await anCtx.close();
});
