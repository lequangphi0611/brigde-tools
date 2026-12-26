// @story: 194
// Kế hoạch ngày mai (AC-1 … AC-16) và riêng tư hai tài khoản (AC-17). Phần luật API còn lại của AC-17 khoá bằng unit.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const TODAY_ITEM_API = "**/api/todo/today/item";
const TODAY_PLACE_API = "**/api/todo/today/place";

const STICKY = "Việc chung";
const OTHER = "Dự án";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";
const D = "Việc D";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

// Ngày VN: 30/11 Thứ Hai, 01/12 Thứ Ba, 04/12 Thứ Sáu, 05/12 Thứ Bảy, 06/12 Chủ nhật, 07/12 Thứ Hai.
const DAY0 = "2026-11-30";
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";
const THU = "2026-12-03";
const FRI = "2026-12-04";
const SAT = "2026-12-05";
const SUN = "2026-12-06";
const MON = "2026-12-07";
const TUE = "2026-12-08";

const WED_LABEL = "Thứ Tư 02/12";
const MON_LABEL = "Thứ Hai 07/12";
const addPlan = (label: string) => `Đưa vào ${label}`;
const removePlan = (label: string) => `Bỏ khỏi ${label}`;
const planActionsName = (label: string, title: string) => `Thao tác trong ${label} cho ${title}`;
const addedNotice = (title: string, label: string, i: number, n: number) => `Đã đưa “${title}” vào ${label}, vị trí ${i} trên ${n}`;
const position = (title: string, i: number, n: number) => `${title}: vị trí ${i} trên ${n}`;
const PLAN_REMINDER = "Nên giữ khoảng 3 việc.";
const ERR_PLAN = `Chưa cập nhật được ${WED_LABEL}. Hãy thử lại.`;
const ERR_PLAN_LIMIT = `${WED_LABEL} đã có 20 việc. Bỏ bớt rồi thêm.`;
const ERR_NEW_DAY = "Đã sang ngày mới. Hãy chọn lại.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";
const ERR_PLACE_CHANGED = "Bảng vừa đổi ở nơi khác. Hãy thử lại.";
const ADD_TODAY = "Đưa vào Hôm nay";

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
async function apiOpen(api: APIRequestContext, taskId: number): Promise<number> {
  const res = await api.put(`/api/todo/tasks/${taskId}/child`, { data: {} });
  expect(res.ok(), `mở sticky con của việc ${taskId}: ${res.status()}`).toBe(true);
  return ((await res.json()) as { id: number }).id;
}
async function apiPut(api: APIRequestContext, path: string, data: object) {
  const res = await api.put(path, { data });
  expect(res.ok(), `PUT ${path} ${JSON.stringify(data)}: ${res.status()}`).toBe(true);
}
const apiSetDone = (api: APIRequestContext, taskId: number) => apiPut(api, `/api/todo/tasks/${taskId}/done`, { done: true });
const apiDeleteTask = (api: APIRequestContext, taskId: number) => apiPut(api, `/api/todo/tasks/${taskId}/deleted`, { deleted: true });
const apiImportant = (api: APIRequestContext, id: number) => apiPut(api, "/api/todo/signals/important", { item: { kind: "task", id }, important: true });
const apiDue = (api: APIRequestContext, id: number, due: string) => apiPut(api, "/api/todo/signals/due", { item: { kind: "task", id }, due });
/** Đưa vào Hôm nay của `day`; `day` phải là ngày hiện tại của đồng hồ server. */
const apiChoose = (api: APIRequestContext, day: string, taskId: number) =>
  apiPut(api, "/api/todo/today/item", { day, item: { kind: "task", id: taskId }, chosen: true });
async function chooseAll(api: APIRequestContext, day: string, ids: number[]) {
  for (const id of ids) await apiChoose(api, day, id);
}
/**
 * Gieo kế hoạch của ngày `planDay` rồi trả đồng hồ về `today`: chọn "Hôm nay" lúc đồng hồ đứng ở `planDay`,
 * ra đúng những mục như khi đã lên kế hoạch từ trước, theo thứ tự `ids`.
 */
async function seedPlan(api: APIRequestContext, harness: Harness, planDay: string, ids: number[], today: string, hhmm = "10:00") {
  await setVn(harness, planDay);
  await chooseAll(api, planDay, ids);
  await setVn(harness, today, hhmm);
}

interface ApiList {
  day: string;
  items: Array<{ kind: string; id: number }>;
}
interface ApiBoard {
  stickies: Array<{ tasks: Array<{ id: number; doneAt: string | null }> }>;
  today: ApiList;
  plan?: ApiList;
}
async function apiBoard(api: APIRequestContext): Promise<ApiBoard> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return (await res.json()) as ApiBoard;
}
const todayIds = async (api: APIRequestContext) => (await apiBoard(api)).today.items.map((i) => i.id);
const apiDoneIds = async (api: APIRequestContext) =>
  (await apiBoard(api)).stickies.flatMap((s) => s.tasks.filter((t) => t.doneAt !== null).map((t) => t.id)).sort((x, y) => x - y);
const apiPlanIds = async (api: APIRequestContext) => (await apiBoard(api)).plan?.items.map((i) => i.id);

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

// ---- Locator ----

const todoPage = (page: Page) => page.getByTestId("todo-page");
const stickies = (page: Page) => page.getByTestId("todo-sticky");
const quickAdd = (page: Page, name: string = STICKY) => page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true });
const sticky = (page: Page, name: string = STICKY) => stickies(page).filter({ has: quickAdd(page, name) });
const task = (page: Page, title: string) => page.getByTestId("todo-task").filter({ has: page.getByText(title, { exact: true }) });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const taskRow = (page: Page) => page.getByTestId("todo-task-action-row");
const taskPlan = (page: Page) => page.getByTestId("todo-task-plan");
const taskToday = (page: Page) => page.getByTestId("todo-task-today");
const marks = (page: Page) => page.getByTestId("todo-task-today-rank");
const mark = (page: Page, title: string) => task(page, title).getByTestId("todo-task-today-rank");

const strip = (page: Page) => page.getByTestId("todo-today");
const stripTitle = (page: Page) => strip(page).getByRole("heading", { name: "Hôm nay", exact: true });
const stripDate = (page: Page) => page.getByTestId("todo-today-date");
const stripEmpty = (page: Page) => page.getByTestId("todo-today-empty");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) =>
  items(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])')) });
const itemToggle = (page: Page, title: string) => item(page, title).getByTestId("todo-today-toggle");
const itemMore = (page: Page, title: string) => item(page, title).getByTestId("todo-today-actions");
const previous = (page: Page) => page.getByTestId("todo-today-previous");
const previousItems = (page: Page) => page.getByTestId("todo-today-previous-item");

const plan = (page: Page) => page.getByTestId("todo-plan");
const planTitle = (page: Page) => plan(page).getByRole("heading");
const planCount = (page: Page) => page.getByTestId("todo-plan-count");
const planDate = (page: Page) => page.getByTestId("todo-plan-date");
const planReminder = (page: Page) => page.getByTestId("todo-plan-reminder");
const planItems = (page: Page) => page.getByTestId("todo-plan-item");
const planItem = (page: Page, title: string) =>
  planItems(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-plan-topic"])')) });
const planMore = (page: Page, title: string) => planItem(page, title).getByTestId("todo-plan-actions");
const planRow = (page: Page) => page.getByTestId("todo-plan-action-row");
const planTop = (page: Page) => page.getByTestId("todo-plan-top");
const planUp = (page: Page) => page.getByTestId("todo-plan-up");
const planDown = (page: Page) => page.getByTestId("todo-plan-down");
const planRemove = (page: Page) => page.getByTestId("todo-plan-remove");

const boardError = (page: Page) => page.getByTestId("todo-board-error");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");
const allRows = (page: Page) => page.locator('[data-testid$="-action-row"]');
/** Vùng được trình đọc màn hình đọc khi đổi chữ. */
const announced = (page: Page, text: string) => page.locator('[aria-live], [role="status"], [role="alert"]').filter({ hasText: text });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inOrder = (titles: string[]) => titles.map((t) => new RegExp(escapeRe(t)));

// ---- Khẳng định và thao tác như người dùng ----

async function expectSpoken(scope: Locator, text: string) {
  await expect.poll(() => scope.ariaSnapshot(), T10).toContain(text);
}
/** Khu đúng là `titles` theo thứ tự, đánh số 1, 2, … */
async function expectPlan(page: Page, titles: string[]) {
  await expect(planItems(page)).toHaveText(inOrder(titles), T10);
  for (const [i, title] of titles.entries()) {
    await expect(planItem(page, title).getByTestId("todo-plan-rank")).toContainText(String(i + 1));
    await expectSpoken(planItem(page, title), `Thứ ${i + 1}`);
  }
}
/** Mục trong khu theo id việc, đúng thứ tự (dùng khi tên việc này là chủ đề của việc kia). */
const expectPlanTasks = (page: Page, ids: number[]) =>
  expect.poll(() => planItems(page).evaluateAll((els) => els.map((el) => el.getAttribute("data-task"))), T10).toEqual(ids.map(String));
/** Tiêu đề khu của ngày Chủ nhật … Thứ Năm: "Ngày mai (n)" kèm thứ và ngày. */
async function expectTomorrowTitle(page: Page, n: number, date: string = WED_LABEL) {
  await expect(planTitle(page)).toHaveText(new RegExp(`^Ngày mai\\s*\\(${n}\\)`), T10);
  await expect(planCount(page)).toHaveText(`(${n})`);
  await expect(planDate(page)).toHaveText(date);
}
/** Dải đúng là `open` (đánh số 1, 2, …) rồi tới `done` (không số). */
async function expectStrip(page: Page, open: string[], done: string[] = []) {
  await expect(items(page)).toHaveText(inOrder([...open, ...done]), T10);
  for (const [i, title] of open.entries()) {
    await expect(item(page, title)).toHaveAttribute("data-state", "open");
    await expect(item(page, title).getByTestId("todo-today-rank")).toContainText(String(i + 1));
  }
  for (const title of done) await expect(item(page, title)).toHaveAttribute("data-state", "done");
}
async function expectStickyTitles(page: Page, name: string, titles: string[]) {
  await expect(sticky(page, name).getByTestId("todo-task")).toHaveText(inOrder(titles), T10);
}
async function expectNotBusy(button: Locator) {
  await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
}
async function openBoard(page: Page, state: "empty" | "ready" = "ready") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", state, T10);
}
/** Mở ⋯ bằng bàn phím: dùng khi một menu khác đang mở, có thể đè lên nút. */
async function openByKey(more: Locator) {
  await more.focus();
  await more.press("Enter");
}
/** ⋯ của việc trong sticky rồi bấm mục kế hoạch đang ghi đúng `text`. */
async function pressTaskPlan(page: Page, title: string, text: string) {
  await taskMore(page, title).click();
  await expect(taskPlan(page)).toHaveText(text, T10);
  await expectNotBusy(taskPlan(page));
  await taskPlan(page).click();
}
const addToPlan = (page: Page, title: string, label: string = WED_LABEL) => pressTaskPlan(page, title, addPlan(label));
/** ⋯ của mục trong khu rồi bấm một nút. */
async function pressInPlan(page: Page, title: string, button: (page: Page) => Locator) {
  await planMore(page, title).click();
  await expectNotBusy(button(page));
  await button(page).click();
}
async function chooseInSticky(page: Page, title: string) {
  await taskMore(page, title).click();
  await expect(taskToday(page)).toHaveText(ADD_TODAY);
  await expectNotBusy(taskToday(page));
  await taskToday(page).click();
}
async function removeInStrip(page: Page, title: string) {
  await itemMore(page, title).click();
  await expectNotBusy(page.getByTestId("todo-today-remove"));
  await page.getByTestId("todo-today-remove").click();
}
/** Đi bằng phím Tab từ chỗ đang đứng tới `target`. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible(T10);
  for (let i = 0; i < 12; i++) {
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
/** Tab thứ hai cùng phiên, kênh đẩy đã nối. */
async function secondTab(context: BrowserContext, harness: Harness): Promise<Page> {
  const second = await context.newPage();
  await openBoard(second);
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
  return second;
}
/** `tab` không đọc được bảng mới cho tới khi chính nó gửi lệnh `PUT`. */
async function blindUntilWrite(tab: Page) {
  let blind = true;
  await on(tab, BOARD_API, "GET", (route) => (blind ? dropRequest(route) : route.continue()));
  tab.on("request", (r) => {
    if (r.method() === "PUT") blind = false;
  });
}

// ---- Đo trên màn ----

const boxOf = async (target: Locator) => (await target.boundingBox())!;
/** Khối nằm trọn trong cửa sổ. */
async function expectInWindow(page: Page, target: Locator) {
  const box = await boxOf(target);
  const { width, height } = page.viewportSize()!;
  expect(box.x, "mép trái").toBeGreaterThanOrEqual(0);
  expect(box.y, "mép trên").toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, "mép phải").toBeLessThanOrEqual(width);
  expect(box.y + box.height, "mép dưới").toBeLessThanOrEqual(height);
}
/** Những phần tử (và trang) đang tràn ngang; rỗng = không tràn. Bỏ qua menu ⋯: nó nổi nên được phép ra ngoài khối (162). */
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
      if (n.closest("[popover]")) continue;
      const r = n.getBoundingClientRect();
      if (r.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`${n.tagName} "${(n.textContent ?? "").slice(0, 30)}"`);
    }
    return out;
  });
}

// ---------------------------------------------------------------------------
// AC-1

test("AC-1 Đưa việc vào kế hoạch", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const main = await seed(page.request, [A, B]);
  const other = await seed(page.request, [C], OTHER, 2);
  await apiImportant(page.request, main.ids[1]!);
  await apiDue(page.request, main.ids[1]!, FRI);
  await openBoard(page);
  await expect(plan(page)).toHaveCount(0);

  await addToPlan(page, B);
  await expectPlan(page, [B]);
  await expect(taskRow(page)).toHaveCount(0);
  await expect(taskMore(page, B)).toBeFocused();
  await addToPlan(page, C);
  await expectPlan(page, [B, C]);
  await expect(taskRow(page)).toHaveCount(0);
  await expect(taskMore(page, C)).toBeFocused();
  await expect(announced(page, addedNotice(C, WED_LABEL, 2, 2))).toHaveCount(1);

  await expectTomorrowTitle(page, 2);
  await expect(page.getByRole("region", { name: /^Ngày mai/ })).toHaveAttribute("data-testid", "todo-plan");
  await expect(strip(page).getByTestId("todo-plan")).toHaveCount(0);
  for (const [title, name] of [[B, STICKY], [C, OTHER]] as const) {
    const topic = planItem(page, title).getByTestId("todo-plan-topic");
    await expect(topic).toHaveText(name);
    await expect(topic).toHaveAttribute("data-color", (await sticky(page, name).getAttribute("data-color"))!);
  }
  await expect(planItem(page, B).getByTestId("todo-plan-important")).toHaveText("Quan trọng");
  await expect(planItem(page, B).getByTestId("todo-plan-due")).toHaveText("Hạn Thứ Sáu 04/12");
  await expect(planItem(page, C).getByTestId("todo-plan-important").or(planItem(page, C).getByTestId("todo-plan-due"))).toHaveCount(0);
  await expect(plan(page).getByRole("checkbox")).toHaveCount(0);

  await expect(stripEmpty(page)).toBeVisible();
  await expect(marks(page)).toHaveCount(0);
  await expectStickyTitles(page, STICKY, [A, B]);
  await expectStickyTitles(page, OTHER, [C]);

  await taskMore(page, B).click();
  await expect(taskPlan(page)).toHaveText(removePlan(WED_LABEL));

  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([main.ids[1], other.ids[0]]);
  await page.reload();
  await expectPlan(page, [B, C]);
  await expectTomorrowTitle(page, 2);
});

test("AC-1 Đưa việc vào kế hoạch chỉ bằng bàn phím", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  await seed(page.request, [A, B]);
  await seed(page.request, [C], OTHER, 2);
  await openBoard(page);

  for (const [i, title] of [B, C].entries()) {
    await taskMore(page, title).focus();
    await page.keyboard.press("Enter");
    await tabTo(page, taskPlan(page));
    await expect(taskPlan(page)).toHaveText(addPlan(WED_LABEL));
    await expectNotBusy(taskPlan(page));
    await page.keyboard.press("Enter");
    await expect(planItems(page)).toHaveCount(i + 1, T10);
    await expect(taskRow(page)).toHaveCount(0);
    await expect(taskMore(page, title)).toBeFocused();
    await expect.poll(async () => (await apiPlanIds(page.request))?.length, T10).toBe(i + 1);
  }
  await expectPlan(page, [B, C]);
  await expect(announced(page, addedNotice(C, WED_LABEL, 2, 2))).toHaveCount(1);
});

test("AC-1 Việc đã xong, dòng Đang lưu và Chưa lưu không có mục kế hoạch", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await apiSetDone(page.request, ids[1]!);
  await openBoard(page);

  // Đối chứng: việc đã lưu, chưa xong thì có mục.
  await taskMore(page, A).click();
  await expect(taskPlan(page)).toHaveText(addPlan(WED_LABEL), T10);
  await taskMore(page, B).click();
  await expect(taskRow(page)).toBeVisible();
  await expect(taskPlan(page)).toHaveCount(0);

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

// ---------------------------------------------------------------------------
// AC-2

test("AC-2 Bảng chưa có sticky thì không có khu", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  await openBoard(page, "empty");
  await expect(page.getByTestId("todo-sticky-form")).toBeVisible();
  await expect(plan(page)).toHaveCount(0);
  await page.getByTestId("todo-sticky-name").fill(STICKY);
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(stripEmpty(page)).toBeVisible(T10);
  await expect(plan(page)).toHaveCount(0);
});

test("AC-2 Chưa có kế hoạch thì không chừa chỗ: có rồi bỏ hết thì dải và sticky về đúng độ cao", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A]);
  await seed(page.request, [B], OTHER, 2);
  const places = async () => {
    await page.evaluate(() => document.fonts.ready);
    const [s, one, two] = [await boxOf(strip(page)), await boxOf(sticky(page)), await boxOf(sticky(page, OTHER))];
    return [s.y, s.height, one.y, one.height, two.y, two.height].map(Math.round);
  };
  await openBoard(page);
  await expect(plan(page)).toHaveCount(0);
  const before = await places();

  await seedPlan(page.request, harness, DAY2, ids, DAY1);
  await page.reload();
  await expectPlan(page, [A]);

  await pressInPlan(page, A, planRemove);
  await expect(plan(page)).toHaveCount(0, T10);
  await expect.poll(places, T10).toEqual(before);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([]);
  await page.reload();
  await expect(stripEmpty(page)).toBeVisible(T10);
  await expect(plan(page)).toHaveCount(0);
  await expect.poll(places, T10).toEqual(before);
});

// ---------------------------------------------------------------------------
// AC-3

test("AC-3 Ngày kế hoạch bỏ qua cuối tuần: chữ của mục trong menu", async ({ page, harness }) => {
  await setVn(harness, THU);
  await seed(page.request, [A]);
  for (const [today, label] of [
    [THU, "Thứ Sáu 04/12"],
    [FRI, MON_LABEL],
    [SAT, MON_LABEL],
    [SUN, MON_LABEL],
    // Ngày lễ chưa được bỏ qua.
    ["2026-12-31", "Thứ Sáu 01/01"],
  ] as const) {
    await test.step(today, async () => {
      await setVn(harness, today);
      await openBoard(page);
      await taskMore(page, A).click();
      await expect(taskPlan(page)).toHaveText(addPlan(label), T10);
    });
  }
});

test("AC-3 Ngày kế hoạch bỏ qua cuối tuần: tiêu đề khu", async ({ page, harness }) => {
  await setVn(harness, THU);
  const { ids } = await seed(page.request, [A, B]);
  await seedPlan(page.request, harness, FRI, [ids[0]!], THU);
  await openBoard(page);
  await expectTomorrowTitle(page, 1, "Thứ Sáu 04/12");

  // Thứ Hai 07/12: kế hoạch gieo sau khi xong phần Thứ Năm.
  await seedPlan(page.request, harness, MON, [ids[1]!], FRI);
  for (const today of [FRI, SAT]) {
    await test.step(today, async () => {
      await setVn(harness, today);
      await openBoard(page);
      await expectPlan(page, [B]);
      await expect(planTitle(page)).toHaveText(/^Thứ Hai 07\/12\s*\(1\)$/);
      await expect(planCount(page)).toHaveText("(1)");
      await expect(planDate(page)).toHaveCount(0);
      await expect(plan(page)).not.toContainText("Ngày mai");
    });
  }
  await setVn(harness, SUN);
  await openBoard(page);
  await expectTomorrowTitle(page, 1, MON_LABEL);
});

test.describe("trình duyệt đặt múi giờ và đồng hồ khác", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("AC-3 Đúng theo ngày của server", async ({ page, harness }) => {
    await page.clock.setFixedTime(new Date("2027-03-17T12:00:00Z"));
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [A, B]);
    await seedPlan(page.request, harness, MON, [ids[0]!], FRI, "00:30");
    await openBoard(page);
    await expect(stripDate(page)).toHaveText("Thứ Sáu 04/12");
    await expect(planTitle(page)).toHaveText(/^Thứ Hai 07\/12\s*\(1\)$/, T10);
    await taskMore(page, B).click();
    await expect(taskPlan(page)).toHaveText(addPlan(MON_LABEL));
  });
});

// ---------------------------------------------------------------------------
// AC-4, AC-5

test("AC-4 Tới ngày thì việc ở trong Hôm nay", async ({ page, harness }) => {
  await setVn(harness, FRI);
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b, c] = ids as [number, number, number];
  await openBoard(page);
  for (const title of [A, B, C]) await addToPlan(page, title, MON_LABEL);
  await expectPlan(page, [A, B, C]);
  await pressInPlan(page, C, planTop);
  await expectPlan(page, [C, A, B]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([c, a, b]);

  await setVn(harness, MON);
  await openBoard(page);
  await expectStrip(page, [C, A, B]);
  await expect(mark(page, C)).toContainText("1");
  await expect(mark(page, A)).toContainText("2");
  await expect(mark(page, B)).toContainText("3");
  await expect(plan(page)).toHaveCount(0);
  await taskMore(page, A).click();
  await expect(taskPlan(page)).toHaveText(addPlan("Thứ Ba 08/12"));
  await page.keyboard.press("Escape");

  await itemToggle(page, C).click();
  await itemToggle(page, B).click();
  await expectStrip(page, [A], [C, B]);
  await expect.poll(() => apiDoneIds(page.request), T10).toEqual([b, c]);

  await setVn(harness, TUE);
  await openBoard(page);
  await expect(previous(page).getByText("Hôm qua còn 1 việc chưa xong", { exact: true })).toBeVisible();
  await expect(previousItems(page)).toHaveText(inOrder([A]));
  await expect(stripEmpty(page)).toBeVisible();
  await expect(items(page)).toHaveCount(0);
  await expect(plan(page)).toHaveCount(0);
});

test("AC-5 Làm việc cuối tuần", async ({ page, harness }) => {
  await setVn(harness, FRI);
  const { ids } = await seed(page.request, [A, B, C, D]);
  const [a, b, c, d] = ids as [number, number, number, number];
  await seedPlan(page.request, harness, MON, [a, b], SAT);
  await openBoard(page);
  await expectPlan(page, [A, B]);

  await chooseInSticky(page, C);
  await expectStrip(page, [C]);
  await addToPlan(page, D, MON_LABEL);
  await expectPlan(page, [A, B, D]);
  await expectStrip(page, [C]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([a, b, d]);
  expect(await todayIds(page.request)).toEqual([c]);

  await setVn(harness, SUN);
  await openBoard(page);
  await expectPlan(page, [A, B, D]);
  await expect(stripEmpty(page)).toBeVisible();
  await expect(items(page)).toHaveCount(0);

  await setVn(harness, MON);
  await openBoard(page);
  await expectStrip(page, [A, B, D]);
  await expect(plan(page)).toHaveCount(0);
  await expect(previous(page).getByText("Thứ Bảy 05/12 còn 1 việc chưa xong", { exact: true })).toBeVisible();
});

// ---------------------------------------------------------------------------
// AC-6

test("AC-6 Xếp thứ tự trong khu", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b, c] = ids as [number, number, number];
  await chooseAll(page.request, DAY1, [a, b]);
  await seedPlan(page.request, harness, DAY2, ids, DAY1);
  await openBoard(page);
  await expectPlan(page, [A, B, C]);

  await expect(planMore(page, C)).toHaveAccessibleName(planActionsName(WED_LABEL, C));
  await planMore(page, C).click();
  await expect(planRow(page)).toHaveRole("group");
  await expect(planRow(page)).toHaveAccessibleName(planActionsName(WED_LABEL, C));
  await expect(planItem(page, C)).toHaveAttribute("data-menu", "open");
  await expect(planRow(page).getByRole("button")).toHaveText(["Lên đầu", "Lên", "Xuống", removePlan(WED_LABEL)]);
  await expect(planDown(page)).toHaveAttribute("aria-disabled", "true");
  await planTop(page).click();
  await expectPlan(page, [C, A, B]);
  await expect(announced(page, position(C, 1, 3))).toHaveCount(1);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([c, a, b]);

  await pressInPlan(page, B, planUp);
  await expectPlan(page, [C, B, A]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([c, b, a]);
  await page.keyboard.press("Escape");
  await pressInPlan(page, C, planDown);
  await expectPlan(page, [B, C, A]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b, c, a]);

  await expectStrip(page, [A, B]);
  await expectStickyTitles(page, STICKY, [A, B, C]);
  await page.reload();
  await expectPlan(page, [B, C, A]);
  await expectStrip(page, [A, B]);

  // Cả trang mỗi lúc một menu; Escape trả focus về ⋯.
  await planMore(page, B).click();
  await expect(planRow(page)).toBeVisible();
  await openByKey(taskMore(page, A));
  await expect(taskRow(page)).toBeVisible();
  await expect(allRows(page)).toHaveCount(1);
  await openByKey(planMore(page, C));
  await expect(planRow(page)).toBeVisible();
  await expect(allRows(page)).toHaveCount(1);
  await openByKey(itemMore(page, A));
  await expect(page.getByTestId("todo-today-action-row")).toBeVisible();
  await expect(allRows(page)).toHaveCount(1);
  await openByKey(planMore(page, C));
  await planRemove(page).focus();
  await page.keyboard.press("Escape");
  await expect(allRows(page)).toHaveCount(0);
  await expect(planMore(page, C)).toBeFocused();
});

test("AC-6 Bỏ ra khỏi kế hoạch", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b, c] = ids as [number, number, number];
  await seedPlan(page.request, harness, DAY2, [b, c, a], DAY1);
  await openBoard(page);
  await expectPlan(page, [B, C, A]);

  await pressInPlan(page, C, planRemove);
  await expectPlan(page, [B, A]);
  await expectTomorrowTitle(page, 2);
  await expect(planMore(page, A)).toBeFocused();
  await expect(task(page, C)).toHaveAttribute("data-state", "open");
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b, a]);

  // Mục cuối danh sách: focus lên mục trên.
  await pressInPlan(page, A, planRemove);
  await expectPlan(page, [B]);
  await expect(planMore(page, B)).toBeFocused();
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b]);

  // Đưa lại thì đứng cuối; bỏ bằng ⋯ của việc trong sticky.
  await addToPlan(page, C);
  await expectPlan(page, [B, C]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b, c]);
  await pressTaskPlan(page, C, removePlan(WED_LABEL));
  await expectPlan(page, [B]);
  await expectTomorrowTitle(page, 1);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b]);

  await pressInPlan(page, B, planRemove);
  await expect(plan(page)).toHaveCount(0, T10);
  await expect(stripTitle(page)).toBeFocused();
  await expectStickyTitles(page, STICKY, [A, B, C]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([]);
});

// ---------------------------------------------------------------------------
// AC-7

test("AC-7 Một việc ở cả Hôm nay và ngày mai", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  const [a, b] = ids as [number, number];
  await chooseAll(page.request, DAY1, [b, a]);
  await openBoard(page);
  await expectStrip(page, [B, A]);

  await addToPlan(page, A);
  await expectPlan(page, [A]);
  await expectStrip(page, [B, A]);
  await expect(mark(page, A)).toContainText("2");
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([a]);

  await removeInStrip(page, A);
  await expectStrip(page, [B]);
  await expectPlan(page, [A]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([b]);

  await chooseInSticky(page, A);
  await expectStrip(page, [B, A]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([b, a]);
  await pressInPlan(page, A, planRemove);
  await expect(plan(page)).toHaveCount(0, T10);
  await expectStrip(page, [B, A]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([]);

  await addToPlan(page, A);
  await expectPlan(page, [A]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([a]);
  await setVn(harness, DAY2);
  await openBoard(page);
  await expectStrip(page, [A]);
  await expect(previous(page).getByText("Hôm qua còn 1 việc chưa xong", { exact: true })).toBeVisible();
  await expect(previousItems(page)).toHaveText(inOrder([B]));
});

// ---------------------------------------------------------------------------
// AC-8

test("AC-8 Tick thì rời khu ngay, bỏ tick thì về đúng chỗ", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, [ids[0]!]);
  await seedPlan(page.request, harness, DAY2, ids, DAY1);
  await openBoard(page);
  await expectPlan(page, [A, B, C]);

  for (const tick of [toggle(page, A), itemToggle(page, A)]) {
    await tick.click();
    await expectPlan(page, [B, C]);
    await expectTomorrowTitle(page, 2);
    await expect(toggle(page, A)).toBeChecked();
    await tick.click();
    await expectPlan(page, [A, B, C]);
    await expectTomorrowTitle(page, 3);
  }
});

test("AC-8 Việc xong từ trước ngày kế hoạch thì tới ngày không hiện", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C, D]);
  const [a, b, c, d] = ids as [number, number, number, number];
  await chooseAll(page.request, DAY1, [d]);
  await seedPlan(page.request, harness, DAY2, [a, b, c], DAY1);
  await apiSetDone(page.request, a);

  await setVn(harness, DAY2);
  await openBoard(page);
  await expectStrip(page, [B, C]);
  await expect(item(page, A)).toHaveCount(0);
  await expect(mark(page, B)).toContainText("1");
  await expect(mark(page, C)).toContainText("2");
  // Dải chỉ tính 2 mục nên "việc hôm trước" không gập.
  await expect(previousItems(page)).toHaveText(inOrder([D]));

  await toggle(page, A).click();
  await expectStrip(page, [A, B, C]);

  // Tick trong chính ngày đó thì vẫn ở cuối dải.
  await expect(task(page, A)).toHaveAttribute("data-state", "open", T10);
  await itemToggle(page, B).click();
  await expectStrip(page, [A, C], [B]);
});

test("AC-8 Việc xong từ trước không tính vào trần 20 của ngày đó", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const titles = numbered("Việc số", 21);
  const { ids } = await seed(page.request, titles);
  await seedPlan(page.request, harness, DAY2, ids.slice(0, 20), DAY1);
  await apiSetDone(page.request, ids[0]!);
  await setVn(harness, DAY2);
  await openBoard(page);
  await expect(items(page)).toHaveCount(19, T10);
  await chooseInSticky(page, titles[20]!);
  await expect(items(page)).toHaveCount(20, T10);
  await expect.poll(async () => (await todayIds(page.request)).length, T10).toBe(20);
  await expect(boardError(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-9

test("AC-9 Việc đã có kế hoạch thì không bị mời chọn cho hôm nay", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const main = await seed(page.request, [A, B, "Việc gốc"]);
  const [a, b, parent] = main.ids as [number, number, number];
  await apiChoose(page.request, DAY0, a);
  const childId = await apiTask(page.request, await apiOpen(page.request, parent), "Việc con");
  await apiDue(page.request, b, DAY2);
  await apiDue(page.request, parent, DAY2);
  // Việc con đã có kế hoạch từ trước.
  await seedPlan(page.request, harness, DAY2, [childId], DAY1);
  await openBoard(page);

  const suggestion = (id: number) => page.locator(`[data-testid="todo-suggestion"][data-kind="task"][data-id="${id}"]`);
  const suggestToggle = page.getByTestId("todo-suggestions-toggle");
  const gone = page.getByTestId("todo-suggestion-gone");
  await expect(previousItems(page)).toHaveText(inOrder([A]));
  await expect(suggestion(b)).toHaveCount(1);
  // Việc gốc nhường việc con đã có kế hoạch.
  await expect(suggestion(parent)).toHaveCount(0);
  await expect(suggestToggle).toHaveText("Gợi ý (1)");

  await addToPlan(page, A);
  await expectPlan(page, ["Việc con", A]);
  await expect(previous(page)).toHaveCount(0);
  await addToPlan(page, B);
  await expectPlan(page, ["Việc con", A, B]);
  await expect(suggestion(b)).toHaveCount(0);
  await expect(gone).toHaveCount(1);
  await expect(suggestToggle).toHaveText("Gợi ý (0)");
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([childId, a, b]);

  await pressInPlan(page, A, planRemove);
  await expectPlan(page, ["Việc con", B]);
  await expect(previousItems(page)).toHaveText(inOrder([A]), T10);
  await pressInPlan(page, B, planRemove);
  await expectPlan(page, ["Việc con"]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([childId]);
  await openBoard(page);
  await expect(suggestion(b)).toHaveCount(1);
  await expect(suggestToggle).toHaveText("Gợi ý (1)");

  // Đã có kế hoạch vẫn đưa vào Hôm nay được bằng ⋯.
  await addToPlan(page, A);
  await addToPlan(page, B);
  await expectPlan(page, ["Việc con", A, B]);
  await chooseInSticky(page, A);
  await chooseInSticky(page, B);
  await expectStrip(page, [A, B]);
  await expectPlan(page, ["Việc con", A, B]);
});

// ---------------------------------------------------------------------------
// AC-10

test("AC-10 Nhắc khi kế hoạch quá ba việc", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C, D]);
  await seedPlan(page.request, harness, DAY2, ids.slice(0, 3), DAY1);
  await openBoard(page);
  await expectPlan(page, [A, B, C]);
  await expect(planReminder(page)).toHaveCount(0);

  await addToPlan(page, D);
  await expectPlan(page, [A, B, C, D]);
  await expect(planReminder(page)).toHaveText(PLAN_REMINDER);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => (await apiPlanIds(page.request))?.length, T10).toBe(4);

  await pressInPlan(page, B, planRemove);
  await expectPlan(page, [A, C, D]);
  await expect(planReminder(page)).toHaveCount(0);
});

test("AC-10 Trần 20 việc của ngày kế hoạch, Hôm nay tính riêng", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const titles = numbered("Việc số", 21);
  const { ids } = await seed(page.request, titles);
  await seedPlan(page.request, harness, DAY2, ids.slice(0, 20), DAY1);
  await openBoard(page);
  await expect(planItems(page)).toHaveCount(20, T10);
  const extra = titles[20]!;

  await addToPlan(page, extra);
  await expect(boardError(page)).toContainText(ERR_PLAN_LIMIT, T10);
  await expect(planItems(page)).toHaveCount(20);
  await expect(planItem(page, extra)).toHaveCount(0);
  await expectTomorrowTitle(page, 20);

  // Khu đủ 20 vẫn đưa vào Hôm nay được.
  await chooseInSticky(page, extra);
  await expectStrip(page, [extra]);
  await expect.poll(async () => (await todayIds(page.request)).length, T10).toBe(1);
});

test("AC-10 Hôm nay đủ 20 vẫn đưa vào kế hoạch được", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const titles = numbered("Việc số", 21);
  const { ids } = await seed(page.request, titles);
  await chooseAll(page.request, DAY1, ids.slice(0, 20));
  await openBoard(page);
  await expect(items(page)).toHaveCount(20, T10);
  await addToPlan(page, titles[20]!);
  await expectPlan(page, [titles[20]!]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([ids[20]]);
  await expect(boardError(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-11

/** Thứ Ba 23:50, khu có `planned` (Thứ Tư 02/12), trang đang mở. */
async function openBeforeMidnight(page: Page, harness: Harness, planned: string[]) {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await seedPlan(page.request, harness, DAY2, planned.map((t) => ids[[A, B, C].indexOf(t)]!), DAY1, "23:50");
  await openBoard(page);
  await expectPlan(page, planned);
  return ids;
}

for (const mode of [
  { label: "trong khoảng 60 giây", install: true, reread: (page: Page) => page.clock.fastForward(61_000) },
  { label: "khi tab hiện lại", install: false, reread: tabShown },
]) {
  test(`AC-11 Trang mở qua nửa đêm: việc sang dải (${mode.label})`, async ({ page, harness }) => {
    if (mode.install) await page.clock.install();
    await openBeforeMidnight(page, harness, [A]);
    await quickAdd(page).fill("đang gõ dở");
    await planMore(page, A).click();
    await expect(planRow(page)).toBeVisible();

    await setVn(harness, DAY2, "00:01");
    await mode.reread(page);
    await expect(stripDate(page)).toHaveText(WED_LABEL, T10);
    await expectStrip(page, [A]);
    await expect(plan(page)).toHaveCount(0);
    await expect(planRow(page)).toHaveCount(0);
    await expect(quickAdd(page)).toHaveValue("đang gõ dở");
  });
}

for (const mode of [
  { label: "đưa vào", act: (page: Page) => addToPlan(page, B), strip: [A, C, B] },
  { label: "bỏ ra", act: (page: Page) => pressInPlan(page, C, planRemove), strip: [A] },
  { label: "đổi chỗ", act: (page: Page) => pressInPlan(page, C, planUp), strip: [C, A] },
]) {
  test(`AC-11 Bấm trước lần đọc lại sau nửa đêm vẫn ghi đúng Thứ Tư 02/12 (${mode.label})`, async ({ page, harness }) => {
    await openBeforeMidnight(page, harness, [A, C]);
    await blindUntilWrite(page);
    await setVn(harness, DAY2, "00:01");

    await mode.act(page);
    await expect(stripDate(page)).toHaveText(WED_LABEL, T10);
    await expectStrip(page, mode.strip);
    await expect(plan(page)).toHaveCount(0);
    await expect(boardError(page)).toHaveCount(0);
    await page.reload();
    await expectStrip(page, mode.strip);
  });
}

test("AC-11 Trang để từ Thứ Ba tới Thứ Năm rồi mới bấm thì không ghi gì", async ({ page, harness }) => {
  const [a] = await openBeforeMidnight(page, harness, [A]);
  await blindUntilWrite(page);
  await setVn(harness, THU);

  await addToPlan(page, B);
  await expect(boardError(page)).toContainText(ERR_NEW_DAY, T10);
  await expect(stripDate(page)).toHaveText("Thứ Năm 03/12", T10);
  await expect(plan(page)).toHaveCount(0);
  await expect(items(page)).toHaveCount(0);
  expect(await todayIds(page.request)).toEqual([]);
  expect(await apiPlanIds(page.request)).toEqual([]);
  await setVn(harness, DAY2);
  expect(await todayIds(page.request)).toEqual([a]);
});

test("AC-11 Qua nửa đêm Thứ Sáu sang Thứ Bảy thì khu giữ nguyên và lệnh cho Thứ Hai vẫn được nhận", async ({ page, harness }) => {
  await setVn(harness, FRI);
  const { ids } = await seed(page.request, [A, B]);
  const [a, b] = ids as [number, number];
  await seedPlan(page.request, harness, MON, [a], FRI, "23:50");
  await openBoard(page);
  await expectPlan(page, [A]);

  await setVn(harness, SAT, "00:01");
  await tabShown(page);
  await expect(stripDate(page)).toHaveText("Thứ Bảy 05/12", T10);
  await expectPlan(page, [A]);
  await expect(planTitle(page)).toHaveText(/^Thứ Hai 07\/12\s*\(1\)$/);

  await setVn(harness, FRI, "23:50");
  await openBoard(page);
  await blindUntilWrite(page);
  await setVn(harness, SAT, "00:01");
  await addToPlan(page, B, MON_LABEL);
  await expectPlan(page, [A, B]);
  await expect(boardError(page)).toHaveCount(0);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([a, b]);
});

test("AC-11 Lệnh Đưa vào Hôm nay của ngày cũ vẫn bị từ chối", async ({ page, harness }) => {
  const [a] = await openBeforeMidnight(page, harness, [A]);
  await blindUntilWrite(page);
  await setVn(harness, DAY2, "00:01");
  await chooseInSticky(page, B);
  await expect(boardError(page)).toContainText(ERR_NEW_DAY, T10);
  await expectStrip(page, [A]);
  expect(await todayIds(page.request)).toEqual([a]);
});

// ---------------------------------------------------------------------------
// AC-12

test("AC-12 Khu luôn khớp với bảng", async ({ page, harness }) => {
  const P = "Việc gốc P";
  const CHILD = "Việc con C";
  await setVn(harness, DAY1);
  const main = await seed(page.request, [A, P]);
  const other = await seed(page.request, [B], OTHER, 2);
  const [a, p] = main.ids as [number, number];
  const b = other.ids[0]!;
  const c = await apiTask(page.request, await apiOpen(page.request, p), CHILD);
  await seedPlan(page.request, harness, DAY2, [a, b, c, p], DAY1);
  await openBoard(page);
  await expectPlanTasks(page, [a, b, c, p]);
  await expect(planItem(page, CHILD).getByTestId("todo-plan-topic")).toHaveText(P);

  const renamed = "Việc B đã đổi tên";
  await taskMore(page, B).click();
  await page.getByTestId("todo-task-rename").click();
  await page.getByTestId("todo-task-edit-input").fill(renamed);
  await page.getByTestId("todo-task-edit-save").click();
  await expect(planItem(page, renamed)).toHaveCount(1, T10);
  await expectPlanTasks(page, [a, b, c, p]);

  const third = "Khách hàng";
  await apiSticky(page.request, third, 3);
  await expect(sticky(page, third)).toBeVisible(T10);
  await taskMore(page, renamed).click();
  await page.getByTestId("todo-task-move-target").selectOption({ label: third });
  await page.getByTestId("todo-task-move").click();
  const topic = planItem(page, renamed).getByTestId("todo-plan-topic");
  await expect(topic).toHaveText(third, T10);
  await expect(topic).toHaveAttribute("data-color", "3");

  const newName = "Khách hàng lớn";
  await page.getByRole("button", { name: `Thao tác cho sticky ${third}`, exact: true }).click();
  await page.getByTestId("todo-sticky-edit").click();
  await page.getByTestId("todo-sticky-edit-name").fill(newName);
  await page.getByTestId("todo-sticky-edit-color").nth(3).check();
  await page.getByTestId("todo-sticky-edit-save").click();
  await expect(topic).toHaveText(newName, T10);
  await expect(topic).toHaveAttribute("data-color", (await sticky(page, newName).getAttribute("data-color"))!);
  await expect(topic).not.toHaveAttribute("data-color", "3");
  await expectPlanTasks(page, [a, b, c, p]);

  for (const step of [
    {
      what: "xoá việc",
      act: async () => {
        await taskMore(page, renamed).click();
        await page.getByTestId("todo-task-delete").click();
      },
      left: [a, c, p],
    },
    {
      what: "xoá sticky",
      act: async () => {
        await page.getByRole("button", { name: `Thao tác cho sticky ${newName}`, exact: true }).click();
        await page.getByTestId("todo-sticky-delete").click();
      },
      left: [a, c, p],
    },
    {
      what: "xoá việc gốc",
      act: async () => {
        await taskMore(page, P).click();
        await page.getByTestId("todo-task-delete").click();
      },
      left: [a, b],
    },
  ]) {
    await test.step(step.what, async () => {
      await step.act();
      await expectPlanTasks(page, step.left);
      await expectTomorrowTitle(page, step.left.length);
      await undoButton(page).click();
      await expectPlanTasks(page, [a, b, c, p]);
      await expectTomorrowTitle(page, 4);
    });
  }
});

// ---------------------------------------------------------------------------
// AC-13

test("AC-13 Server chậm: khu đổi ngay, mọi nút báo bận", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C, D]);
  const [a, b, c, d] = ids as [number, number, number, number];
  await apiChoose(page.request, DAY1, d);
  await seedPlan(page.request, harness, DAY2, [b, c], DAY1);
  await openBoard(page);
  await expectPlan(page, [B, C]);
  const puts = recordRequests(page, "PUT", /^\/api\/todo\/today\/(item|place)$/);
  const held = await hold(page, TODAY_ITEM_API, "PUT");

  await addToPlan(page, A);
  await expectPlan(page, [B, C, A]);
  await expectTomorrowTitle(page, 3);
  await expect.poll(() => held.length, T10).toBe(1);
  const busyIgnores = async (button: Locator) => {
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toBeFocused();
  };
  await planMore(page, C).click();
  await busyIgnores(planTop(page));
  await busyIgnores(planUp(page));
  await busyIgnores(planRemove(page));
  await openByKey(itemMore(page, D));
  await busyIgnores(page.getByTestId("todo-today-remove"));
  await openByKey(taskMore(page, B));
  await busyIgnores(taskPlan(page));
  await busyIgnores(taskToday(page));
  await expectPlan(page, [B, C, A]);
  expect(puts).toHaveLength(1);

  await held[0]!.continue();
  await expectNotBusy(taskPlan(page));
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b, c, a]);
});

for (const mode of [
  { label: "bỏ ra", url: TODAY_ITEM_API, button: planRemove, after: [A] },
  { label: "đổi chỗ", url: TODAY_PLACE_API, button: planUp, after: [B, A] },
]) {
  test(`AC-13 Server chậm: khu đổi ngay khi ${mode.label}`, async ({ page, harness }) => {
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [A, B]);
    await seedPlan(page.request, harness, DAY2, ids, DAY1);
    await openBoard(page);
    await expectPlan(page, [A, B]);
    const held = await hold(page, mode.url, "PUT");

    await pressInPlan(page, B, mode.button);
    await expectPlan(page, mode.after);
    await expect.poll(() => held.length, T10).toBe(1);
    await openByKey(taskMore(page, A));
    await expect(taskPlan(page)).toHaveAttribute("aria-disabled", "true");
    await held[0]!.continue();
    await expectNotBusy(taskPlan(page));
    await page.reload();
    await expectPlan(page, mode.after);
  });
}

for (const mode of [
  { label: "server trả 500", fail: respond500 as ((route: Route) => unknown) | undefined, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  test(`AC-13 Lệnh lỗi thì khu về như trước (${mode.label})`, async ({ page, harness }) => {
    if (mode.timeout) await page.clock.install();
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [A, B]);
    await seedPlan(page.request, harness, DAY2, [ids[1]!], DAY1);
    await openBoard(page);
    await expectPlan(page, [B]);
    await on(page, BOARD_API, "GET", dropRequest);
    const held: Route[] = [];
    await on(page, TODAY_ITEM_API, "PUT", async (route) => {
      if (mode.fail) await mode.fail(route);
      else held.push(route);
    });

    await addToPlan(page, A);
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await expectPlan(page, [B, A]);
      await page.clock.fastForward(16_000);
    }
    await expect(boardError(page)).toContainText(ERR_PLAN, T15);
    await expectPlan(page, [B]);
    await expectTomorrowTitle(page, 1);
    for (const route of held) await route.abort("connectionfailed").catch(() => undefined);
  });
}

for (const mode of [
  { label: "bỏ ra", url: TODAY_ITEM_API, button: planRemove },
  { label: "đổi chỗ", url: TODAY_PLACE_API, button: planUp },
]) {
  test(`AC-13 Lệnh ${mode.label} lỗi thì khu về như trước`, async ({ page, harness }) => {
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [A, B]);
    await seedPlan(page.request, harness, DAY2, ids, DAY1);
    await openBoard(page);
    await expectPlan(page, [A, B]);
    await on(page, BOARD_API, "GET", dropRequest);
    await on(page, mode.url, "PUT", respond500);

    await pressInPlan(page, B, mode.button);
    await expect(boardError(page)).toContainText(ERR_PLAN, T15);
    await expectPlan(page, [A, B]);
    await expectTomorrowTitle(page, 2);
  });
}

test("AC-13 Đưa vào một việc vừa bị xoá ở tab khác", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await openBoard(page);
  await blindUntilWrite(page);
  await apiDeleteTask(page.request, ids[1]!);

  await addToPlan(page, B);
  await expect(boardError(page)).toContainText(ERR_TASK_GONE, T10);
  await expect(plan(page)).toHaveCount(0);
});

test("AC-13 Server đã ghi nhưng câu trả lời bị mất thì không báo lỗi", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  const puts = recordRequests(page, "PUT", /^\/api\/todo\/today\/item$/);
  await on(page, TODAY_ITEM_API, "PUT", loseResponse);
  await taskMore(page, A).click();
  await expect(taskPlan(page)).toHaveText(addPlan(WED_LABEL), T10);
  const reread = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/todo/board", T10);
  await taskPlan(page).click();
  await reread;
  await expectPlan(page, [A]);
  await planMore(page, A).click();
  await expectNotBusy(planRemove(page));
  await expect(boardError(page)).toHaveCount(0);
  expect(await apiPlanIds(page.request)).toEqual(ids);
  expect(puts).toHaveLength(1);
});

// ---------------------------------------------------------------------------
// AC-14

test("AC-14 Tab kia hiện theo từng bước", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await seedPlan(page.request, harness, DAY2, [ids[1]!], DAY1);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await expectPlan(tab2, [B]);

  await addToPlan(page, A);
  await expectPlan(tab2, [B, A]);
  await pressInPlan(page, A, planUp);
  await expectPlan(tab2, [A, B]);
  await expectNotBusy(planRemove(page));
  await planRemove(page).click();
  await expectPlan(tab2, [B]);
});

test("AC-14 Hai tab cùng đưa một việc vào", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await blindUntilWrite(tab2);
  await addToPlan(page, A);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual(ids);
  await expect(plan(tab2)).toHaveCount(0);

  await addToPlan(tab2, A);
  await expectPlan(tab2, [A]);
  await expectPlan(page, [A]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual(ids);
  await expect(boardError(tab2)).toHaveCount(0);
});

test("AC-14 Đặt C trước B đúng lúc tab kia bỏ B", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await seedPlan(page.request, harness, DAY2, ids, DAY1);
  await openBoard(page);
  await expectPlan(page, [A, B, C]);
  const tab2 = await secondTab(context, harness);
  await blindUntilWrite(page);
  await pressInPlan(tab2, B, planRemove);
  await expectPlan(tab2, [A, C]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([ids[0], ids[2]]);
  await expectPlan(page, [A, B, C]);

  await pressInPlan(page, C, planUp);
  await expect(boardError(page)).toContainText(ERR_PLACE_CHANGED, T10);
  await expectPlan(page, [A, C]);
  expect(await apiPlanIds(page.request)).toEqual([ids[0], ids[2]]);
  await expectStickyTitles(page, STICKY, [A, B, C]);
});

// ---------------------------------------------------------------------------
// AC-15

const LONG = "x".repeat(200);
const JAPANESE = "来週の定例会議の資料を準備して、関係者全員に共有してから議事録のひな形を作成する";
const LINK = "http://host-noi-bo:8080/trang";
const WITH_LINK = `Xem ${LINK} trước khi họp`;
const LONG_TOPIC = "Chủ đề rất dài để kiểm tra nhãn trong khu".slice(0, 40).padEnd(40, "z");

test("AC-15 Màn hẹp và tên dài không tràn", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [LONG, JAPANESE, WITH_LINK], LONG_TOPIC);
  await seedPlan(page.request, harness, DAY2, ids, DAY1);
  await openBoard(page);
  await expect(planItems(page)).toHaveCount(3, T10);
  await expect(planItem(page, JAPANESE).getByText(JAPANESE, { exact: true })).toBeVisible();
  await expect(planItem(page, LONG).getByTestId("todo-plan-topic")).toHaveAttribute("title", LONG_TOPIC);
  for (const width of [1280, 720, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => overflowsOf(plan(page)), T10).toEqual([]);
    await planItems(page).first().getByTestId("todo-plan-actions").click();
    await expect(planRow(page)).toBeVisible();
    await expect.poll(() => overflowsOf(plan(page)), T10).toEqual([]);
    await expectInWindow(page, planRow(page));
    await page.keyboard.press("Escape");
    await expect(planRow(page)).toHaveCount(0);
  }
});

test("AC-15 Link trong khu mở tab mới", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [WITH_LINK]);
  await seedPlan(page.request, harness, DAY2, ids, DAY1);
  // Không gọi ra ngoài: địa chỉ do test trả lời.
  await context.route("http://host-noi-bo:8080/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>ok</p>" }));
  await openBoard(page);

  await expect(planItem(page, WITH_LINK).getByText(WITH_LINK, { exact: true })).toBeVisible(T10);
  const link = planItem(page, WITH_LINK).getByTestId("todo-plan-link");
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
});

// ---------------------------------------------------------------------------
// AC-16

test("AC-16 Kế hoạch phân biệt với hạn", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await openBoard(page);

  await taskMore(page, A).click();
  await expect(taskPlan(page)).toHaveText(addPlan(WED_LABEL), T10);
  await expect(taskRow(page).getByRole("button", { name: "Ngày mai", exact: true })).toHaveCount(0);
  await expect(taskRow(page).getByText("Ngày mai", { exact: true })).toHaveCount(0);
  await taskPlan(page).click();
  await expectPlan(page, [A]);
  await expect(task(page, A).getByTestId("todo-task-due")).toHaveCount(0);
  await expect(planItem(page, A).getByTestId("todo-plan-due")).toHaveCount(0);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([ids[0]]);

  await taskMore(page, B).click();
  await page.getByTestId("todo-task-set-due").click();
  await page.getByTestId("todo-task-due-tomorrow").click();
  await expect(task(page, B).getByTestId("todo-task-due")).toHaveText("Hạn ngày mai", T10);
  await expectPlan(page, [A]);
  expect(await apiPlanIds(page.request)).toEqual([ids[0]]);

  // Việc đã có hạn đưa vào kế hoạch thì hạn không đổi.
  await addToPlan(page, B);
  await expectPlan(page, [A, B]);
  await expect(planItem(page, B).getByTestId("todo-plan-due")).toHaveText("Hạn ngày mai");
  await expect(task(page, B).getByTestId("todo-task-due")).toHaveText("Hạn ngày mai");
});

// ---------------------------------------------------------------------------
// AC-17 (riêng tư hai tài khoản)

test("AC-17 Kế hoạch riêng từng người", async ({ page, context, baseURL, harness, browser }) => {
  await setVn(harness, DAY1);
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  const mai = await seed(page.request, ["Việc T của Mai"], "Bảng S của Mai");
  await seedPlan(page.request, harness, DAY2, mai.ids, DAY1);

  const anCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, anCtx, baseURL!, AN);
  const an = await anCtx.newPage();
  await seed(an.request, ["Việc của An"]);
  await openBoard(an);
  await expect(stripEmpty(an)).toBeVisible();
  await expect(plan(an)).toHaveCount(0);
  await expect(an.locator("body")).not.toContainText("của Mai");
  expect((await apiBoard(an.request)).plan).toEqual({ day: DAY2, items: [] });

  const put = async (path: string, data: object) => {
    const res = await an.request.put(path, { data });
    return { status: res.status(), body: await res.text() };
  };
  const chooseBody = (id: number) => ({ day: DAY2, item: { kind: "task", id }, chosen: true });
  const foreign = await put("/api/todo/today/item", chooseBody(mai.ids[0]!));
  expect(foreign.status).toBe(404);
  expect(JSON.parse(foreign.body)).toEqual({ error: "task_not_found" });
  expect(foreign).toEqual(await put("/api/todo/today/item", chooseBody(999_999)));
  expect((await put("/api/todo/today/item", { ...chooseBody(mai.ids[0]!), chosen: false })).status).toBe(200);
  const place = await put("/api/todo/today/place", { day: DAY2, item: { kind: "task", id: mai.ids[0]! }, before: null });
  expect(place.status).toBe(404);
  expect(JSON.parse(place.body)).toEqual({ error: "today_item_not_found" });

  expect(await apiPlanIds(page.request)).toEqual(mai.ids);
  await openBoard(page);
  await expectPlan(page, ["Việc T của Mai"]);
  await anCtx.close();
});
