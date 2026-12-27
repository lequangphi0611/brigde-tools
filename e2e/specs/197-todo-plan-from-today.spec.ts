// @story: 197
// Lên kế hoạch từ dải Hôm nay: mục kế hoạch ở menu của dải, dòng "Vẫn giữ ở Hôm nay", dấu kế hoạch ở sticky (AC-1 … AC-8).
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TODAY_ITEM_API = "**/api/todo/today/item";

const STICKY = "Việc chung";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";

// Ngày VN: 01/12 Thứ Ba, 04/12 Thứ Sáu, 07/12 Thứ Hai.
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";
const FRI = "2026-12-04";

const WED_LABEL = "Thứ Tư 02/12";
const MON_LABEL = "Thứ Hai 07/12";
const addPlan = (label: string) => `Đưa vào ${label}`;
const removePlan = (label: string) => `Bỏ khỏi ${label}`;
const REMOVE_TODAY = "Bỏ khỏi Hôm nay";
const KEEP_HINT = "Vẫn giữ ở Hôm nay";
const planMarkText = (label: string) => `Đã có trong ${label}`;
const addedNotice = (title: string, label: string, i: number, n: number) => `Đã đưa “${title}” vào ${label}, vị trí ${i} trên ${n}`;
const ERR_PLAN = `Chưa cập nhật được ${WED_LABEL}. Hãy thử lại.`;
const ERR_PLAN_LIMIT = `${WED_LABEL} đã có 20 việc. Bỏ bớt rồi thêm.`;
const TOP = "Lên đầu";
const UP = "Lên";
const DOWN = "Xuống";
/** Menu ⋯ của việc chưa xong trong dải, đúng thứ tự; số lần Tab từ ⋯ tới mục cuối bằng số mục. */
const STRIP_MENU = [TOP, UP, DOWN, "Đánh dấu Đang làm", REMOVE_TODAY, addPlan(WED_LABEL)];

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
const taskPlanHint = (page: Page) => page.getByTestId("todo-task-plan-hint");
const planMarks = (page: Page) => page.getByTestId("todo-task-plan-mark");
const planMark = (page: Page, title: string) => task(page, title).getByTestId("todo-task-plan-mark");

const stripDate = (page: Page) => page.getByTestId("todo-today-date");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) =>
  items(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])')) });
const itemName = (page: Page, title: string) =>
  item(page, title).getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])'));
const itemMore = (page: Page, title: string) => item(page, title).getByTestId("todo-today-actions");
const itemRow = (page: Page) => page.getByTestId("todo-today-action-row");
const stripPlan = (page: Page) => page.getByTestId("todo-today-plan");
const stripPlanHint = (page: Page) => page.getByTestId("todo-today-plan-hint");
const stripRemove = (page: Page) => page.getByTestId("todo-today-remove");

const plan = (page: Page) => page.getByTestId("todo-plan");
const planTitle = (page: Page) => plan(page).getByRole("heading");
const planItems = (page: Page) => page.getByTestId("todo-plan-item");
const planItem = (page: Page, title: string) =>
  planItems(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-plan-topic"])')) });
const planMore = (page: Page, title: string) => planItem(page, title).getByTestId("todo-plan-actions");
const planRemove = (page: Page) => page.getByTestId("todo-plan-remove");

const boardError = (page: Page) => page.getByTestId("todo-board-error");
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
/** ⋯ của mục trong dải rồi bấm mục kế hoạch đang ghi đúng `text`. */
async function pressStripPlan(page: Page, title: string, text: string) {
  await itemMore(page, title).click();
  await expect(stripPlan(page)).toHaveText(text, T10);
  await expectNotBusy(stripPlan(page));
  await stripPlan(page).click();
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

type Box = Awaited<ReturnType<typeof boxOf>>;
/** Hai hình đè lên nhau quá 1px ở cả hai chiều. */
const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
/** Chữ mắt thường thấy trong `target`: bỏ chữ chỉ dành cho trình đọc màn hình (khối 1px). */
const visibleText = (target: Locator) =>
  target.evaluate((el) => {
    let out = "";
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const box = n.parentElement!.getBoundingClientRect();
      if (box.width > 1 && box.height > 1 && !n.parentElement!.closest("svg title")) out += n.textContent;
    }
    return out.trim();
  });
/** Chữ của phần tử không bị cắt: nội dung không rộng, không cao hơn hộp của nó và nằm trong `menu`. */
async function expectWholeText(target: Locator, menu: Locator) {
  const cut = await target.evaluate((el) => ({ x: el.scrollWidth - el.clientWidth, y: el.scrollHeight - el.clientHeight }));
  expect(cut.x, "chữ bị cắt ngang").toBeLessThanOrEqual(1);
  expect(cut.y, "chữ bị cắt dọc").toBeLessThanOrEqual(1);
  const [t, m] = [await boxOf(target), await boxOf(menu)];
  expect(t.x, "ra ngoài mép trái menu").toBeGreaterThanOrEqual(m.x - 1);
  expect(t.x + t.width, "ra ngoài mép phải menu").toBeLessThanOrEqual(m.x + m.width + 1);
  expect(t.y + t.height, "ra ngoài mép dưới menu").toBeLessThanOrEqual(m.y + m.height + 1);
}

// ---------------------------------------------------------------------------
// AC-1

test("AC-1 Đưa vào kế hoạch từ dải", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  const [a, b] = ids as [number, number];
  await chooseAll(page.request, DAY1, [a, b]);
  await openBoard(page);
  await expectStrip(page, [A, B]);
  await expect(plan(page)).toHaveCount(0);

  await pressStripPlan(page, B, addPlan(WED_LABEL));
  await expectPlan(page, [B]);
  await expect(allRows(page)).toHaveCount(0);
  await expect(itemMore(page, B)).toBeFocused();
  await expect(announced(page, addedNotice(B, WED_LABEL, 1, 1))).toHaveCount(1);
  await expectStrip(page, [A, B]);
  await expectStickyTitles(page, STICKY, [A, B]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b]);
  expect(await todayIds(page.request)).toEqual([a, b]);

  await page.reload();
  await expectPlan(page, [B]);
  await expectStrip(page, [A, B]);
  await expectStickyTitles(page, STICKY, [A, B]);
});

test("AC-1 Đưa vào kế hoạch từ dải chỉ bằng bàn phím", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  const [a, b] = ids as [number, number];
  await chooseAll(page.request, DAY1, [a, b]);
  await openBoard(page);

  await openByKey(itemMore(page, B));
  await tabTo(page, stripPlan(page));
  await expect(stripPlan(page)).toHaveText(addPlan(WED_LABEL));
  await expectNotBusy(stripPlan(page));
  await page.keyboard.press("Enter");
  await expectPlan(page, [B]);
  await expect(allRows(page)).toHaveCount(0);
  await expect(itemMore(page, B)).toBeFocused();
  await expect(announced(page, addedNotice(B, WED_LABEL, 1, 1))).toHaveCount(1);
  await expectStrip(page, [A, B]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([b]);
});

test("AC-1 Thứ Sáu thì mục ở dải ghi Đưa vào Thứ Hai 07/12", async ({ page, harness }) => {
  await setVn(harness, FRI);
  const { ids } = await seed(page.request, [A, B]);
  await chooseAll(page.request, FRI, ids);
  await openBoard(page);

  await pressStripPlan(page, B, addPlan(MON_LABEL));
  await expect(planTitle(page)).toHaveText(/^Thứ Hai 07\/12\s*\(1\)$/, T10);
  await expectPlan(page, [B]);
  await expectStrip(page, [A, B]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([ids[1]]);
});

// ---------------------------------------------------------------------------
// AC-2

test("AC-2 Bỏ ra ở dải", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b, c] = ids as [number, number, number];
  await chooseAll(page.request, DAY1, ids);
  await seedPlan(page.request, harness, DAY2, [a, b], DAY1);
  await openBoard(page);
  await expectStrip(page, [A, B, C]);
  await expectPlan(page, [A, B]);

  await pressStripPlan(page, B, removePlan(WED_LABEL));
  await expectPlan(page, [A]);
  await expectStrip(page, [A, B, C]);
  await expect(allRows(page)).toHaveCount(0);
  await expect(itemMore(page, B)).toBeFocused();
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([a]);

  // Lại ở cả hai nơi rồi bỏ khỏi Hôm nay.
  await pressStripPlan(page, B, addPlan(WED_LABEL));
  await expectPlan(page, [A, B]);
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([a, b]);
  await itemMore(page, B).click();
  await expectNotBusy(stripRemove(page));
  await stripRemove(page).click();
  await expectStrip(page, [A, C]);
  await expectPlan(page, [A, B]);
  await expect(itemMore(page, C)).toBeFocused();
  await expect.poll(() => todayIds(page.request), T10).toEqual([a, c]);
  expect(await apiPlanIds(page.request)).toEqual([a, b]);
});

// ---------------------------------------------------------------------------
// AC-3

test("AC-3 Biết trước là việc ở cả hai nơi: menu trong dải và trong sticky", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b] = ids as [number, number, number];
  await chooseAll(page.request, DAY1, [a, b]);
  await openBoard(page);

  for (const [where, more, button, hint] of [
    ["trong dải", itemMore(page, B), stripPlan(page), stripPlanHint(page)],
    ["trong sticky", taskMore(page, B), taskPlan(page), taskPlanHint(page)],
  ] as const) {
    await test.step(where, async () => {
      await openByKey(more);
      await expect(button).toHaveText(addPlan(WED_LABEL), T10);
      await page.mouse.move(0, 0);
      await expect(hint).toBeVisible();
      await expect(hint).toHaveText(KEEP_HINT);
      await expect(button).toHaveAccessibleName(addPlan(WED_LABEL));
      await expect(button).toHaveAccessibleDescription(KEEP_HINT);
      const [over, under] = [await boxOf(button), await boxOf(hint)];
      expect(under.y, "dòng nhắc nằm dưới nút").toBeGreaterThanOrEqual(over.y + over.height - 1);
      expect(under.y - (over.y + over.height), "dòng nhắc sát nút").toBeLessThanOrEqual(8);
      await page.keyboard.press("Escape");
      await expect(allRows(page)).toHaveCount(0);
    });
  }

  // Việc không ở Hôm nay: không có dòng nhắc.
  await openByKey(taskMore(page, C));
  await expect(taskPlan(page)).toHaveText(addPlan(WED_LABEL));
  await expect(taskPlanHint(page)).toHaveCount(0);
  await expect(taskPlan(page)).toHaveAccessibleDescription("");
});

test("AC-3 Mục đang là Bỏ khỏi Thứ Tư 02/12 thì không có dòng nhắc", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await chooseAll(page.request, DAY1, ids);
  await seedPlan(page.request, harness, DAY2, [ids[1]!], DAY1);
  await openBoard(page);

  await openByKey(itemMore(page, B));
  await expect(stripPlan(page)).toHaveText(removePlan(WED_LABEL), T10);
  await expect(stripPlanHint(page)).toHaveCount(0);
  await expect(stripPlan(page)).toHaveAccessibleDescription("");
  await openByKey(taskMore(page, B));
  await expect(taskPlan(page)).toHaveText(removePlan(WED_LABEL));
  await expect(taskPlanHint(page)).toHaveCount(0);
  await expect(taskPlan(page)).toHaveAccessibleDescription("");
});

// ---------------------------------------------------------------------------
// AC-4

test("AC-4 Thứ tự mục và bàn phím", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  await chooseAll(page.request, DAY1, ids);
  await apiSetDone(page.request, ids[2]!);
  await openBoard(page);
  await expectStrip(page, [A, B], [C]);

  await openByKey(itemMore(page, B));
  await expect(itemRow(page).getByRole("button")).toHaveText(STRIP_MENU, T10);
  await expect(stripPlanHint(page)).toBeVisible();
  for (let i = 0; i < STRIP_MENU.length; i++) {
    await page.keyboard.press("Tab");
    await expect(itemRow(page).getByRole("button", { name: STRIP_MENU[i]!, exact: true })).toBeFocused();
  }
  await expect(stripPlanHint(page)).not.toHaveAttribute("tabindex");
  await page.keyboard.press("Escape");

  await openByKey(itemMore(page, C));
  await expect(itemRow(page).getByRole("button")).toHaveText([REMOVE_TODAY]);
  await expect(stripPlanHint(page)).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Menu của việc trong sticky giữ nguyên mục và số lần Tab.
  const inSticky = [REMOVE_TODAY, addPlan(WED_LABEL), "Đánh dấu Đang làm", "Mở sticky con", "Đánh dấu Quan trọng", "Đặt hạn", "Sửa tên", TOP, UP, DOWN, "Xoá"];
  await openByKey(taskMore(page, B));
  await expect(taskRow(page).getByRole("button")).toHaveText(inSticky);
  for (const name of inSticky) {
    await page.keyboard.press("Tab");
    await expect(taskRow(page).getByRole("button", { name, exact: true })).toBeFocused();
  }
});

// ---------------------------------------------------------------------------
// AC-5

test("AC-5 Dấu ở sticky", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [B, C]);
  await openBoard(page);
  const nameWidth = async (title: string) => Math.round((await boxOf(task(page, title).getByText(title, { exact: true }))).width);
  const before = await nameWidth(C);

  await seedPlan(page.request, harness, DAY2, [ids[0]!], DAY1);
  await page.reload();
  await expectPlan(page, [B]);
  const mark = planMark(page, B);
  await expect(mark).toBeVisible(T10);
  await expect(mark.locator("svg")).toBeVisible();
  expect(await visibleText(mark), "dấu không có chữ, chữ số").toBe("");
  await expect(planMarks(page)).toHaveCount(1);
  expect(await nameWidth(C), "dòng không có dấu thì không chừa chỗ").toBe(before);

  await mark.hover();
  await expect(mark).toHaveAttribute("title", planMarkText(WED_LABEL));
  await expectSpoken(task(page, B), planMarkText(WED_LABEL));

  // Không bấm được, không thêm lần Tab: ngay trước ⋯ là ô tick.
  expect(await mark.evaluate((el) => el.closest("button, a, [tabindex]") !== null || el.querySelector("button, a, input, [tabindex]") !== null)).toBe(false);
  await taskMore(page, B).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(toggle(page, B)).toBeFocused();
});

test("AC-5 Dấu hiện hay mất theo khi đưa vào, bỏ ra từ dải, sticky và khu", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [B, C]);
  await chooseAll(page.request, DAY1, [ids[0]!]);
  await openBoard(page);
  await expectStrip(page, [B]);
  await expect(planMarks(page)).toHaveCount(0);
  // Còn nguyên nghĩa là trang chưa tải lại.
  await page.evaluate(() => void ((window as unknown as { notReloaded: boolean }).notReloaded = true));

  await pressStripPlan(page, B, addPlan(WED_LABEL));
  await expect(planMark(page, B)).toBeVisible(T10);
  await pressStripPlan(page, B, removePlan(WED_LABEL));
  await expect(planMarks(page)).toHaveCount(0, T10);

  await pressTaskPlan(page, C, addPlan(WED_LABEL));
  await expect(planMark(page, C)).toBeVisible(T10);
  await pressTaskPlan(page, C, removePlan(WED_LABEL));
  await expect(planMarks(page)).toHaveCount(0, T10);

  await pressTaskPlan(page, C, addPlan(WED_LABEL));
  await expect(planMark(page, C)).toBeVisible(T10);
  await planMore(page, C).click();
  await expectNotBusy(planRemove(page));
  await planRemove(page).click();
  await expect(planMarks(page)).toHaveCount(0, T10);
  expect(await page.evaluate(() => (window as unknown as { notReloaded?: boolean }).notReloaded)).toBe(true);
});

test("AC-5 Dấu theo việc đưa vào, bỏ ra ở tab khác", async ({ page, context, harness }) => {
  await setVn(harness, DAY1);
  await seed(page.request, [B, C]);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);

  await pressTaskPlan(tab2, B, addPlan(WED_LABEL));
  await expect(planMark(page, B)).toBeVisible(T10);
  await expect(planMarks(page)).toHaveCount(1);
  await pressTaskPlan(tab2, B, removePlan(WED_LABEL));
  await expect(planMarks(page)).toHaveCount(0, T10);
});

test("AC-5 Tick thì dấu mất, sang ngày kế hoạch thì thành số thứ tự của Hôm nay", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [B, C]);
  await seedPlan(page.request, harness, DAY2, [ids[0]!], DAY1);
  await openBoard(page);
  await expect(planMark(page, B)).toBeVisible(T10);

  await toggle(page, B).click();
  await expect(planMarks(page)).toHaveCount(0, T10);
  await toggle(page, B).click();
  await expect(planMark(page, B)).toBeVisible(T10);
  await expect.poll(() => apiDoneIds(page.request), T10).toEqual([]);

  await setVn(harness, DAY2);
  await openBoard(page);
  await expect(task(page, B).getByTestId("todo-task-today-rank")).toContainText("1", T10);
  await expect(planMarks(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-6

test("AC-6 Dòng có đủ các dấu", async ({ page, harness }) => {
  const P = "Chuẩn bị tài liệu cho buổi họp định kỳ";
  await page.setViewportSize({ width: 1280, height: 800 });
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [P]);
  const parent = ids[0]!;
  const childId = await apiOpen(page.request, parent);
  const children: number[] = [];
  for (const title of numbered("Việc con", 5)) children.push(await apiTask(page.request, childId, title));
  for (const id of children.slice(0, 2)) await apiSetDone(page.request, id);
  await apiImportant(page.request, parent);
  await apiDue(page.request, parent, FRI);
  await apiChoose(page.request, DAY1, parent);
  await openBoard(page);

  const row = task(page, P);
  const rank = row.getByTestId("todo-task-today-rank");
  const progress = row.getByTestId("todo-task-progress");
  const more = taskMore(page, P);
  const name = row.getByText(P, { exact: true });
  /** Chỗ của số, tiến độ, ⋯ so với góc trên trái của dòng. */
  const places = async () => {
    await page.evaluate(() => document.fonts.ready);
    const origin = await boxOf(row);
    const out: number[] = [];
    for (const target of [rank, progress, more]) {
      const box = await boxOf(target);
      out.push(Math.round(box.x - origin.x), Math.round(box.y - origin.y), Math.round(box.width), Math.round(box.height));
    }
    return out;
  };
  await expect(progress).toHaveText(/2\/5\s*$/, T10);
  await expect(rank).toBeVisible();
  const before = await places();

  await seedPlan(page.request, harness, DAY2, [parent], DAY1);
  await page.reload();
  const mark = planMark(page, P);
  await expect(mark).toBeVisible(T10);
  await expect.poll(places, T10).toEqual(before);

  const card = stickies(page).filter({ has: row });
  const frame = await boxOf(card);
  expect(Math.round(frame.width)).toBe(280);
  const marks = [await boxOf(mark), await boxOf(rank), await boxOf(progress), await boxOf(more)];
  const middle = (box: Box) => box.y + box.height / 2;
  for (const [i, box] of marks.entries()) {
    expect(Math.abs(middle(box) - middle(marks[0]!)), "chung một hàng").toBeLessThanOrEqual(4);
    for (const other of marks.slice(i + 1)) expect(overlaps(box, other), "các dấu đè nhau").toBe(false);
    expect(box.x, "tràn mép trái sticky").toBeGreaterThanOrEqual(frame.x);
    expect(box.x + box.width, "tràn mép phải sticky").toBeLessThanOrEqual(frame.x + frame.width);
  }
  expect(marks[0]!.x + marks[0]!.width, "dấu đứng bên trái số Hôm nay").toBeLessThanOrEqual(marks[1]!.x + 1);
  const nameBox = await boxOf(name);
  expect(nameBox.width, "cột tên").toBeGreaterThanOrEqual(72);
  expect(overlaps(nameBox, marks[0]!), "dấu đè tên").toBe(false);
  for (const id of ["todo-task-important", "todo-task-due"]) {
    expect((await boxOf(row.getByTestId(id))).y, `${id} nằm dưới tên`).toBeGreaterThanOrEqual(nameBox.y + nameBox.height - 1);
  }
  await expect.poll(() => overflowsOf(card), T10).toEqual([]);

  await expectSpoken(row, planMarkText(WED_LABEL));
  await expectSpoken(row, "Hôm nay, thứ 1");
});

// ---------------------------------------------------------------------------
// AC-7

test("AC-7 Server chậm: khu và dấu đổi ngay, mục kế hoạch ở mọi menu báo bận", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b, c] = ids as [number, number, number];
  await chooseAll(page.request, DAY1, [a, b]);
  await seedPlan(page.request, harness, DAY2, [c], DAY1);
  await openBoard(page);
  await expectPlan(page, [C]);
  const puts = recordRequests(page, "PUT", /^\/api\/todo\/today\/(item|place)$/);
  const held = await hold(page, TODAY_ITEM_API, "PUT");

  await pressStripPlan(page, B, addPlan(WED_LABEL));
  await expectPlan(page, [C, B]);
  await expect(planMark(page, B)).toBeVisible();
  await expect.poll(() => held.length, T10).toBe(1);
  const busyIgnores = async (button: Locator) => {
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toBeFocused();
  };
  await openByKey(itemMore(page, A));
  await busyIgnores(stripPlan(page));
  await openByKey(taskMore(page, A));
  await busyIgnores(taskPlan(page));
  await openByKey(planMore(page, C));
  await busyIgnores(planRemove(page));
  await expectPlan(page, [C, B]);
  expect(puts).toHaveLength(1);

  await held[0]!.continue();
  await expectNotBusy(planRemove(page));
  await expect.poll(() => apiPlanIds(page.request), T10).toEqual([c, b]);
});

test("AC-7 Lệnh từ dải lỗi thì khu và dấu về như trước", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  await chooseAll(page.request, DAY1, [ids[1]!]);
  await seedPlan(page.request, harness, DAY2, [ids[0]!], DAY1);
  await openBoard(page);
  await expectPlan(page, [A]);
  await on(page, BOARD_API, "GET", dropRequest);
  await on(page, TODAY_ITEM_API, "PUT", respond500);

  await pressStripPlan(page, B, addPlan(WED_LABEL));
  await expect(boardError(page)).toContainText(ERR_PLAN, T15);
  await expectPlan(page, [A]);
  await expect(planMark(page, B)).toHaveCount(0);
  await expect(planMark(page, A)).toBeVisible();
});

test("AC-7 Khu đã có 20 việc thì đưa vào từ dải không được", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const titles = numbered("Việc số", 21);
  const { ids } = await seed(page.request, titles);
  const extra = titles[20]!;
  await chooseAll(page.request, DAY1, [ids[20]!]);
  await seedPlan(page.request, harness, DAY2, ids.slice(0, 20), DAY1);
  await openBoard(page);
  await expect(planItems(page)).toHaveCount(20, T10);

  await pressStripPlan(page, extra, addPlan(WED_LABEL));
  await expect(boardError(page)).toContainText(ERR_PLAN_LIMIT, T10);
  await expect(planItems(page)).toHaveCount(20);
  await expect(planItem(page, extra)).toHaveCount(0);
  await expect(planMark(page, extra)).toHaveCount(0);
  await expect(planMarks(page)).toHaveCount(20);
  expect((await apiPlanIds(page.request))?.length).toBe(20);
});

test("AC-7 Bấm ở dải sau nửa đêm trước khi trang đọc lại thì việc ở Hôm nay của Thứ Tư", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, [A, B]);
  const b = ids[1]!;
  await chooseAll(page.request, DAY1, [b]);
  await setVn(harness, DAY1, "23:50");
  await openBoard(page);
  await expectStrip(page, [B]);
  await blindUntilWrite(page);
  await setVn(harness, DAY2, "00:01");

  await pressStripPlan(page, B, addPlan(WED_LABEL));
  await expect(stripDate(page)).toHaveText(WED_LABEL, T10);
  await expectStrip(page, [B]);
  await expect.poll(() => todayIds(page.request), T10).toEqual([b]);
  await expect(boardError(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-8

const LONG = "Rà soát tài liệu hướng dẫn cài đặt môi trường phát triển rồi gửi lại cho cả nhóm trước buổi họp định kỳ";
const JAPANESE = "来週の定例会議の資料を準備して、関係者全員に共有してから議事録のひな形を作成する";

for (const [width, height] of [
  [1280, 800],
  [720, 800],
  [375, 667],
] as const) {
  test(`AC-8 Menu khít: ${width}×${height}`, async ({ page, harness }) => {
    await page.setViewportSize({ width, height });
    await setVn(harness, DAY1);
    const { ids } = await seed(page.request, [LONG, JAPANESE]);
    await chooseAll(page.request, DAY1, ids);
    await openBoard(page);

    for (const title of [LONG, JAPANESE]) {
      await test.step(title, async () => {
        const more = itemMore(page, title);
        await more.scrollIntoViewIfNeeded();
        await more.click();
        const menu = itemRow(page);
        await expect(stripPlan(page)).toHaveText(addPlan(WED_LABEL), T10);
        await expect(stripPlanHint(page)).toBeVisible();
        await expect.poll(async () => Math.round((await boxOf(menu)).width), T10).toBe(256);
        for (const target of [...(await menu.getByRole("button").all()), stripPlanHint(page)]) await expectWholeText(target, menu);
        await expectInWindow(page, menu);
        const box = await boxOf(menu);
        expect(overlaps(box, await boxOf(more)), "menu che ⋯").toBe(false);
        expect(overlaps(box, await boxOf(itemName(page, title))), "menu che tên").toBe(false);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "trang cuộn ngang").toBeLessThanOrEqual(0);
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
      });
    }
  });
}
