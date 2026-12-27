// @story: 195
// Đánh dấu "Đang làm" ở việc gõ tay (AC-1 … AC-11) và riêng tư hai tài khoản của AC-12. Phần còn lại của AC-12 khoá bằng unit.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const DOING_API = "**/api/todo/signals/doing";
const IMPORTANT_API = "**/api/todo/signals/important";

const STICKY = "Việc chung";
const OTHER = "Dự án";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";
const D = "Việc D";
const P = "cài môi trường dự án";
const K = "cài Node";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

// Ngày VN: 28/11/2026 Thứ Bảy, 01/12 Thứ Ba (hôm nay), 02/12 Thứ Tư, 04/12 Thứ Sáu, 07/12 Thứ Hai.
const PAST3 = "2026-11-28";
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";
const FRI = "2026-12-04";
const MON = "2026-12-07";

const DOING = "Đang làm";
const MARK_DOING = "Đánh dấu Đang làm";
const UNMARK_DOING = "Bỏ Đang làm";
const IMPORTANT = "Quan trọng";
const MARK_IMPORTANT = "Đánh dấu Quan trọng";
const SET_DUE = "Đặt hạn";
const ADD_TODAY = "Đưa vào Hôm nay";
const REMOVE_TODAY = "Bỏ khỏi Hôm nay";
const ADD_PLAN = "Đưa vào Thứ Tư 02/12";
const OPEN_CHILD = "Mở sticky con";
const RENAME = "Sửa tên";
const TOP = "Lên đầu";
const UP = "Lên";
const DOWN = "Xuống";
const DELETE = "Xoá";
/** Menu ⋯ của việc chưa xong, ở giữa sticky, chưa ở Hôm nay; chỉ một sticky nên không có "Chuyển". */
const TASK_MENU = [ADD_TODAY, ADD_PLAN, MARK_DOING, OPEN_CHILD, MARK_IMPORTANT, SET_DUE, RENAME, TOP, UP, DOWN, DELETE];
/** Menu ⋯ của việc chưa xong, ở giữa dải. */
const STRIP_MENU = [TOP, UP, DOWN, MARK_DOING, REMOVE_TODAY, ADD_PLAN];

const marked = (title: string) => `Đã đánh dấu “${title}” là Đang làm`;
const unmarked = (title: string) => `Đã bỏ Đang làm của “${title}”`;
const errMark = (title: string) => `Chưa cập nhật được “${title}”. Hãy thử lại.`;
const ERR_DONE_MARK = "Việc này đã xong. Bỏ tick rồi đánh dấu.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";

// ---- Dữ liệu "Given" qua API thật của app fake ----

let keySeq = 0;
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
/** Sticky `name` với các việc `titles`; trả id sticky và id việc. */
async function seed(api: APIRequestContext, titles: string[] = [], name: string = STICKY, color = 1) {
  const stickyId = await apiSticky(api, name, color);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}
async function apiOpen(api: APIRequestContext, taskId: number): Promise<number> {
  const res = await api.put(`/api/todo/tasks/${taskId}/child`, { data: {} });
  expect(res.ok(), `mở sticky con của việc ${taskId}: ${res.status()}`).toBe(true);
  return ((await res.json()) as { id: number }).id;
}
async function apiPut(api: APIRequestContext, path: string, data: object) {
  const res = await api.put(path, { data });
  const json = (res.headers()["content-type"] ?? "").includes("application/json");
  expect(res.ok() && json, `PUT ${path} ${JSON.stringify(data)}: ${res.status()}`).toBe(true);
}
const apiSetDone = (api: APIRequestContext, taskId: number, done = true) => apiPut(api, `/api/todo/tasks/${taskId}/done`, { done });
const apiDeleteTask = (api: APIRequestContext, taskId: number) => apiPut(api, `/api/todo/tasks/${taskId}/deleted`, { deleted: true });
const apiChoose = (api: APIRequestContext, day: string, taskId: number) =>
  apiPut(api, "/api/todo/today/item", { day, item: { kind: "task", id: taskId }, chosen: true });
const apiImportant = (api: APIRequestContext, id: number) => apiPut(api, "/api/todo/signals/important", { item: { kind: "task", id }, important: true });
const apiDue = (api: APIRequestContext, id: number, due: string) => apiPut(api, "/api/todo/signals/due", { item: { kind: "task", id }, due });
/** Route của story 195. */
const apiDoing = (api: APIRequestContext, id: number, doing = true) => apiPut(api, "/api/todo/signals/doing", { item: { kind: "task", id }, doing });

interface ApiSignal {
  item: { kind: string; id: number | string };
  important: boolean;
  due: string | null;
  doing?: boolean;
}
interface ApiBoard {
  stickies: Array<{ id: number; tasks: Array<{ id: number; title: string; doneAt: string | null }> }>;
  signals?: ApiSignal[];
}
async function apiBoard(api: APIRequestContext): Promise<ApiBoard> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return (await res.json()) as ApiBoard;
}
/** Nhãn, cờ, hạn server đang giữ cho việc `id`. */
async function apiSignal(api: APIRequestContext, id: number) {
  const found = (await apiBoard(api)).signals?.find((s) => s.item.kind === "task" && String(s.item.id) === String(id));
  return { doing: found?.doing ?? false, important: found?.important ?? false, due: found?.due ?? null };
}
const expectSaved = (api: APIRequestContext, id: number, doing: boolean, important = false, due: string | null = null) =>
  expect.poll(() => apiSignal(api, id), T10).toEqual({ doing, important, due });
const apiTitles = async (api: APIRequestContext) => (await apiBoard(api)).stickies.flatMap((s) => s.tasks.map((t) => t.title));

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
const titleText = (scope: Locator, title: string) => scope.getByText(title, { exact: true });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const taskMenu = (page: Page) => page.getByTestId("todo-task-action-row");
const setDoing = (page: Page) => page.getByTestId("todo-task-set-doing");
const setImportant = (page: Page) => page.getByTestId("todo-task-set-important");
const setDue = (page: Page) => page.getByTestId("todo-task-set-due");
const dueInput = (page: Page) => page.getByTestId("todo-task-due-input");
const dueSave = (page: Page) => page.getByTestId("todo-task-due-save");
const dueClear = (page: Page) => page.getByTestId("todo-task-due-clear");

const strip = (page: Page) => page.getByTestId("todo-today");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) =>
  items(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])')) });
const itemMore = (page: Page, title: string) => item(page, title).getByTestId("todo-today-actions");
const itemMenu = (page: Page) => page.getByTestId("todo-today-action-row");
const stripSetDoing = (page: Page) => page.getByTestId("todo-today-set-doing");
const itemToggle = (page: Page, title: string) => item(page, title).getByTestId("todo-today-toggle");

const previous = (page: Page) => page.getByTestId("todo-today-previous");
const rechoose = (page: Page, title: string) => page.getByRole("button", { name: `Chọn lại “${title}”`, exact: true });
const suggestions = (page: Page) => page.getByTestId("todo-suggestions");
const plan = (page: Page) => page.getByTestId("todo-plan");
const planItem = (page: Page, title: string) =>
  page.getByTestId("todo-plan-item").filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-plan-topic"])')) });

/** Nhãn "Đang làm" của dòng việc hay mục trong dải. */
const badge = (row: Locator) => row.getByTestId(/^todo-(task|today)-doing$/);
const flag = (row: Locator) => row.getByTestId(/^todo-(task|today)-important$/);
const dueText = (row: Locator) => row.getByTestId(/^todo-(task|today)-due$/);

const boardError = (page: Page) => page.getByTestId("todo-board-error");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");
const live = (page: Page, text: string) => page.locator('[aria-live="polite"]').filter({ hasText: text });

// ---- Khẳng định và thao tác như người dùng ----

async function openBoard(page: Page) {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
}
async function expectNotBusy(button: Locator) {
  await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
}
async function openMenu(page: Page, title: string) {
  await taskMore(page, title).click();
  await expect(taskMenu(page)).toBeVisible();
}
async function openItemMenu(page: Page, title: string) {
  await itemMore(page, title).click();
  await expect(itemMenu(page)).toBeVisible();
}
/** Mở ⋯ bằng bàn phím: dùng khi một menu khác đang mở, có thể đè lên nút. */
async function openByKey(more: Locator) {
  await more.focus();
  await more.press("Enter");
}
async function closeMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-testid$="-action-row"]')).toHaveCount(0);
}
/** Bấm mục Đang làm của menu vừa mở (đang ghi `label`); chọn xong thì menu đóng. */
async function chooseDoing(page: Page, button: Locator, label: string) {
  await expect(button).toHaveText(label, T10);
  await expectNotBusy(button);
  await button.click();
  await expect(page.locator('[data-testid$="-action-row"]')).toHaveCount(0, T10);
}
async function pressTaskDoing(page: Page, title: string, label: string = MARK_DOING) {
  await openMenu(page, title);
  await chooseDoing(page, setDoing(page), label);
}
async function pressStripDoing(page: Page, title: string, label: string = MARK_DOING) {
  await openItemMenu(page, title);
  await chooseDoing(page, stripSetDoing(page), label);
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
async function secondTab(context: BrowserContext, harness: Harness): Promise<Page> {
  const second = await context.newPage();
  await openBoard(second);
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
  return second;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inOrder = (titles: string[]) => titles.map((t) => new RegExp(escapeRe(t)));
const expectTitles = (scope: Locator, titles: string[]) => expect(scope.getByTestId("todo-task")).toHaveText(inOrder(titles), T10);
const expectStrip = (page: Page, titles: string[]) => expect(items(page)).toHaveText(inOrder(titles), T10);

/** Dòng (hay mục dải) có nhãn đúng chữ, hoặc không có phần tử nhãn. */
async function expectDoing(row: Locator, on: boolean) {
  await expect(row).toBeVisible(T10);
  if (on) await expect(badge(row)).toHaveText(DOING, T10);
  else await expect(badge(row)).toHaveCount(0, T10);
}
/** Cả dòng trong sticky và mục trong dải của `title`. */
async function expectBoth(page: Page, title: string, on: boolean) {
  await expectDoing(task(page, title), on);
  await expectDoing(item(page, title), on);
}

// ---- Lỗi và trễ (page.route) ----

function recordPuts(page: Page, path: RegExp = /./): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && path.test(new URL(r.url()).pathname)) seen.push(r.postData() ?? "");
  });
  return seen;
}
async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
async function hold(page: Page, url: string, method = "PUT"): Promise<Route[]> {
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
/** `tab` không đọc được bảng mới cho tới khi chính nó gửi lệnh `PUT`. */
async function blindUntilWrite(tab: Page) {
  let blind = true;
  await on(tab, BOARD_API, "GET", (route) => (blind ? dropRequest(route) : route.continue()));
  tab.on("request", (r) => {
    if (r.method() === "PUT") blind = false;
  });
}

// ---- Đo trên màn ----
// Không ghi cứng số px phụ thuộc font, trừ trần một hàng chữ 18px của nhãn.

const boxOf = async (target: Locator) => {
  await expect(target).toBeVisible(T10);
  return (await target.boundingBox())!;
};
const heightOf = async (target: Locator) => (await boxOf(target)).height;
type Box = Awaited<ReturnType<typeof boxOf>>;
/** Hai hình đè lên nhau quá 1px ở cả hai chiều. */
const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
/** `inner` nằm trọn trong `outer` (lệch tối đa 1px). */
function expectInside(inner: Box, outer: Box, what: string) {
  expect(inner.x, `${what}: tràn mép trái`).toBeGreaterThanOrEqual(outer.x - 1);
  expect(inner.x + inner.width, `${what}: tràn mép phải`).toBeLessThanOrEqual(outer.x + outer.width + 1);
  expect(inner.y, `${what}: tràn mép trên`).toBeGreaterThanOrEqual(outer.y - 1);
  expect(inner.y + inner.height, `${what}: tràn mép dưới`).toBeLessThanOrEqual(outer.y + outer.height + 1);
}
/** Phần cao của dòng (hay mục dải) ngoài đệm và tên: 0 khi dưới tên không có gì và không chừa chỗ. */
async function extraHeight(row: Locator, title: string) {
  const name = await boxOf(titleText(row, title));
  return row.evaluate((el, nameHeight) => {
    const style = getComputedStyle(el);
    return el.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - nameHeight;
  }, name.height);
}
const expectNoExtra = (row: Locator, title: string) => expect.poll(async () => Math.abs(await extraHeight(row, title)), T10).toBeLessThanOrEqual(1);
/** `true` khi điểm giữa của `target` không bị thứ khác che (vùng cuộn cắt cũng là bị che). */
const isHit = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit !== null && (el === hit || el.contains(hit));
  });
async function expectSeen(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => isHit(target), T10).toBe(true);
}
/** Những phần tử (và trang) đang tràn ngang; rỗng = không tràn. Bỏ qua menu ⋯ (nổi, kiểm riêng trong cửa sổ). */
async function overflowsOf(area: Locator): Promise<string[]> {
  return area.evaluate((el) => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`trang cuộn ngang ${root.scrollWidth} > ${root.clientWidth}`);
    for (const p of [el, ...el.querySelectorAll("*")]) {
      if (p.closest(".sr-only, input, select, [popover]")) continue;
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) out.push(`${p.tagName} cuộn ngang`);
    }
    const box = el.getBoundingClientRect();
    if (box.right > root.clientWidth + 1) out.push("khối vượt mép phải");
    for (const n of el.querySelectorAll("*")) {
      if (n.closest("select option, .sr-only, [popover]")) continue;
      const r = n.getBoundingClientRect();
      if (r.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`${n.tagName} "${(n.textContent ?? "").slice(0, 30)}"`);
    }
    return out;
  });
}
/** Chữ của phần tử không bị cắt: nội dung không rộng, không cao hơn hộp của nó. */
async function expectUncut(target: Locator, what: string) {
  const cut = await target.evaluate((el) => ({ x: el.scrollWidth - el.clientWidth, y: el.scrollHeight - el.clientHeight }));
  expect(cut.x, `${what} bị cắt ngang`).toBeLessThanOrEqual(1);
  expect(cut.y, `${what} bị cắt dọc`).toBeLessThanOrEqual(1);
}
/** Số hàng mà chữ của phần tử đang chiếm. */
const textRows = (target: Locator) =>
  target.evaluate((el) => {
    const tops: number[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 1 && !tops.some((t) => Math.abs(t - r.top) <= 4)) tops.push(r.top);
    }
    return tops.length;
  });
/** Tỉ lệ tương phản của chữ trong `target` trên nền thật sau nó (gộp các lớp nền từ gốc tới phần tử). */
const contrastOf = (target: Locator) =>
  target.evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), (v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const chain: Element[] = [];
    for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
    paint("#ffffff");
    for (const n of chain) paint(getComputedStyle(n).backgroundColor);
    const back = luminance();
    paint(getComputedStyle(el).color);
    const text = luminance();
    return (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05);
  });

test.beforeEach(async ({ harness }) => {
  await setVn(harness, DAY1);
});

// ---- AC-1 ----

test("AC-1 Đánh dấu từ sticky", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { ids } = await seed(page.request, [A, B, C]);
  await apiChoose(page.request, DAY1, ids[1]!);
  await openBoard(page);
  await expectStrip(page, [B]);
  await expectNoExtra(task(page, B), B);
  await expect(item(page, B).getByTestId("todo-today-rank")).toContainText("1");

  await pressTaskDoing(page, B);
  await expectBoth(page, B, true);
  await expect(taskMore(page, B)).toBeFocused();
  await expect(live(page, marked(B))).toHaveCount(1);
  for (const row of [task(page, B), item(page, B)]) {
    // Nhãn đứng dưới tên, thẳng mép tên.
    const [name, label] = [await boxOf(titleText(row, B).first()), await boxOf(badge(row))];
    expect(label.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
    expect(Math.abs(label.x - name.x)).toBeLessThanOrEqual(2);
    await expect(row).toHaveAttribute("data-signals");
  }
  await expectTitles(sticky(page), [A, B, C]);
  await expectStrip(page, [B]);
  await expect(item(page, B).getByTestId("todo-today-rank")).toContainText("1");
  for (const title of [A, C]) {
    await expectDoing(task(page, title), false);
    await expectNoExtra(task(page, title), title);
  }
  await expectSaved(page.request, ids[1]!, true);

  await page.reload();
  await expectBoth(page, B, true);
  await expectTitles(sticky(page), [A, B, C]);
  await expectDoing(task(page, A), false);
});

test("AC-1 Đánh dấu từ sticky chỉ bằng bàn phím", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B, C]);
  await apiChoose(page.request, DAY1, ids[1]!);
  await openBoard(page);

  await openByKey(taskMore(page, B));
  await tabTo(page, setDoing(page));
  await expect(setDoing(page)).toHaveText(MARK_DOING);
  await expect(setDoing(page)).toHaveAccessibleName(MARK_DOING);
  await expectNotBusy(setDoing(page));
  await page.keyboard.press("Enter");

  await expect(taskMenu(page)).toHaveCount(0, T10);
  await expectBoth(page, B, true);
  await expect(taskMore(page, B)).toBeFocused();
  await expect(live(page, marked(B))).toHaveCount(1);
  await expectSaved(page.request, ids[1]!, true);
});

test("AC-1 Nhãn vừa hiện ở dòng cuối của sticky phải cuộn còn trong tầm nhìn", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const titles = Array.from({ length: 24 }, (_, i) => `Việc ${String(i + 1).padStart(2, "0")}`);
  await seed(page.request, titles);
  await openBoard(page);
  const last = titles.at(-1)!;

  await pressTaskDoing(page, last);
  await expectDoing(task(page, last), true);
  await expectSeen(badge(task(page, last)));
});

// ---- AC-2 ----

test("AC-2 Đánh dấu và bỏ từ dải", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { ids } = await seed(page.request, [A, B]);
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await openBoard(page);
  await expectStrip(page, [A, B]);
  const rowPlain = await heightOf(task(page, B));
  const itemPlain = await heightOf(item(page, B));

  await pressStripDoing(page, B);
  await expectBoth(page, B, true);
  await expect(itemMore(page, B)).toBeFocused();
  await expect(live(page, marked(B))).toHaveCount(1);
  await expectSaved(page.request, ids[1]!, true);

  // Mục ghi "Bỏ Đang làm" ở cả dải và sticky.
  await openMenu(page, B);
  await expect(setDoing(page)).toHaveText(UNMARK_DOING);
  await closeMenu(page);
  await pressStripDoing(page, B, UNMARK_DOING);
  await expectBoth(page, B, false);
  await expect(itemMore(page, B)).toBeFocused();
  await expect(live(page, unmarked(B))).toHaveCount(1);
  await expect.poll(async () => Math.abs((await heightOf(task(page, B))) - rowPlain), T10).toBeLessThanOrEqual(1);
  await expect.poll(async () => Math.abs((await heightOf(item(page, B))) - itemPlain), T10).toBeLessThanOrEqual(1);
  await expectNoExtra(task(page, B), B);
  await expect(task(page, B)).not.toHaveAttribute("data-signals");
  await expect(item(page, B)).not.toHaveAttribute("data-signals");
  await expectSaved(page.request, ids[1]!, false);

  // Bỏ từ sticky việc đã đánh dấu từ dải.
  await pressStripDoing(page, B);
  await expectBoth(page, B, true);
  await pressTaskDoing(page, B, UNMARK_DOING);
  await expectBoth(page, B, false);
  await expect(taskMore(page, B)).toBeFocused();
});

// ---- AC-3 ----

test("AC-3 Nhiều việc, việc ở đâu cũng được", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B, P]);
  const [a, b, p] = ids as [number, number, number];
  const childId = await apiOpen(page.request, p);
  const c = await apiTask(page.request, childId, C);
  await apiChoose(page.request, DAY1, a);
  await openBoard(page);
  await expectStrip(page, [A]);

  await pressTaskDoing(page, A);
  await expectBoth(page, A, true);
  await pressTaskDoing(page, B);
  await expectDoing(task(page, B), true);
  await expectDoing(task(page, A), true);
  await pressTaskDoing(page, C);
  for (const title of [A, B, C]) await expectDoing(task(page, title), true);
  await expectDoing(item(page, A), true);
  await expectStrip(page, [A]);
  await expectDoing(task(page, P), false);
  for (const id of [a, b, c]) await expectSaved(page.request, id, true);
  await expectSaved(page.request, p, false);

  await openItemMenu(page, A);
  const remove = page.getByTestId("todo-today-remove");
  await expectNotBusy(remove);
  await remove.click();
  await expect(items(page)).toHaveCount(0, T10);
  await expectDoing(task(page, A), true);
});

// ---- AC-4 ----

for (const where of ["sticky", "dải"] as const) {
  test(`AC-4 Tick xong, bỏ tick (${where})`, async ({ page }) => {
    const { ids } = await seed(page.request, [A, B]);
    const b = ids[1]!;
    await apiChoose(page.request, DAY1, b);
    await apiDoing(page.request, b);
    await openBoard(page);
    await expectBoth(page, B, true);
    const box = () => (where === "sticky" ? toggle(page, B) : itemToggle(page, B));

    await box().click();
    await expect(task(page, B)).toHaveAttribute("data-state", "done", T10);
    await expect(item(page, B)).toHaveAttribute("data-state", "done", T10);
    await expectBoth(page, B, false);
    await openMenu(page, B);
    await expect(page.getByTestId("todo-task-rename")).toBeVisible();
    await expect(setDoing(page)).toHaveCount(0);
    await closeMenu(page);
    await openItemMenu(page, B);
    await expect(page.getByTestId("todo-today-remove")).toBeVisible();
    await expect(stripSetDoing(page)).toHaveCount(0);
    await closeMenu(page);

    await box().click();
    await expect(task(page, B)).toHaveAttribute("data-state", "open", T10);
    await expectBoth(page, B, true);
    await expectSaved(page.request, b, true);
  });
}

test("AC-4 Việc gốc có nhãn được tick rồi tự mở lại thì nhãn trở lại", async ({ page }) => {
  const { ids } = await seed(page.request, [P]);
  const p = ids[0]!;
  const childId = await apiOpen(page.request, p);
  const k = await apiTask(page.request, childId, K);
  await apiDoing(page.request, p);
  await apiSetDone(page.request, k);
  await openBoard(page);
  await expectDoing(task(page, P), true);

  await toggle(page, P).click();
  await expect(task(page, P)).toHaveAttribute("data-state", "done", T10);
  await expectDoing(task(page, P), false);
  await apiSetDone(page.request, k, false);
  await expect(task(page, P)).toHaveAttribute("data-state", "open", T10);
  await expectDoing(task(page, P), true);
  await expectDoing(task(page, K), false);
});

// ---- AC-5 ----

test("AC-5 Nhãn đi theo việc khi đổi tên, chuyển, đổi chỗ, xoá rồi hoàn tác", async ({ page }) => {
  const RENAMED = "Việc B đã đổi tên";
  const { ids } = await seed(page.request, [A, B]);
  const b = ids[1]!;
  const other = await seed(page.request, [C], OTHER, 2);
  await apiDoing(page.request, b);
  await openBoard(page);
  await expectDoing(task(page, B), true);

  await openMenu(page, B);
  await page.getByTestId("todo-task-rename").click();
  await page.getByTestId("todo-task-edit-input").fill(RENAMED);
  await page.getByTestId("todo-task-edit-input").press("Enter");
  await expectDoing(task(page, RENAMED), true);

  await openMenu(page, RENAMED);
  await page.getByTestId("todo-task-move-target").selectOption(String(other.stickyId));
  await page.getByTestId("todo-task-move").click();
  await expectTitles(sticky(page, OTHER), [C, RENAMED]);
  await expectDoing(task(page, RENAMED), true);
  await closeMenu(page);

  await openMenu(page, RENAMED);
  const up = page.getByTestId("todo-task-up");
  await expectNotBusy(up);
  await up.click();
  await expectTitles(sticky(page, OTHER), [RENAMED, C]);
  await expectDoing(task(page, RENAMED), true);
  await expectDoing(task(page, C), false);
  await closeMenu(page);

  await openMenu(page, RENAMED);
  await page.getByTestId("todo-task-delete").click();
  await expect(task(page, RENAMED)).toHaveCount(0, T10);
  await undoButton(page).click();
  await expectDoing(task(page, RENAMED), true);

  await sticky(page, OTHER).getByTestId("todo-sticky-actions").click();
  await page.getByTestId("todo-sticky-delete").click();
  await expect(sticky(page, OTHER)).toHaveCount(0, T10);
  await undoButton(page).click();
  await expectDoing(task(page, RENAMED), true);
  await expectDoing(task(page, C), false);
  await expectSaved(page.request, b, true);
});

test("AC-5 Sang ngày mới còn nhãn, Chọn lại thì mục trong dải có nhãn", async ({ page, harness }) => {
  const { ids } = await seed(page.request, [A, B]);
  await apiChoose(page.request, DAY1, ids[1]!);
  await apiDoing(page.request, ids[1]!);
  await openBoard(page);
  await expectBoth(page, B, true);

  await setVn(harness, DAY2);
  await page.reload();
  await expect(previous(page).getByText(B, { exact: true })).toBeVisible(T10);
  await expect(items(page)).toHaveCount(0);
  await expectDoing(task(page, B), true);
  await expect(previous(page)).not.toContainText(DOING);

  await rechoose(page, B).click();
  await expectDoing(item(page, B), true);
  await expectDoing(task(page, B), true);
});

// ---- AC-6 ----

test("AC-6 Nhãn cạnh cờ và hạn", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { ids } = await seed(page.request, [B]);
  const b = ids[0]!;
  await apiImportant(page.request, b);
  await apiDue(page.request, b, FRI);
  await apiChoose(page.request, DAY1, b);
  await apiDoing(page.request, b);
  await openBoard(page);

  for (const row of [task(page, B), item(page, B)]) {
    await expectDoing(row, true);
    await expect(flag(row)).toHaveText(IMPORTANT);
    await expect(dueText(row)).toHaveText("Hạn Thứ Sáu 04/12");
    // Thứ tự đọc và thứ tự nhìn: Đang làm, Quan trọng, hạn.
    const parts = [badge(row), flag(row), dueText(row)];
    for (let i = 1; i < parts.length; i++) {
      const next = await parts[i]!.elementHandle();
      expect(await parts[i - 1]!.evaluate((el, after) => Boolean(el.compareDocumentPosition(after as Node) & Node.DOCUMENT_POSITION_FOLLOWING), next)).toBe(true);
      const [before, after] = [await boxOf(parts[i - 1]!), await boxOf(parts[i]!)];
      const sameRow = Math.abs(before.y + before.height / 2 - (after.y + after.height / 2)) <= 4;
      if (sameRow) expect(before.x + before.width).toBeLessThanOrEqual(after.x + 1);
      else expect(before.y).toBeLessThan(after.y);
    }
    // Có chữ và biểu tượng, không dựa vào màu.
    await expect(badge(row).locator("svg")).toBeVisible();
    await expect.poll(() => row.ariaSnapshot(), T10).toContain(DOING);
    // Không bấm được.
    expect(await badge(row).evaluate((el) => el.closest("button, a, [tabindex]") !== null || el.querySelector("button, a, input, [tabindex]") !== null)).toBe(false);
  }
  // Không thêm lần Tab nào: ngay trước ⋯ là ô tick.
  await taskMore(page, B).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(toggle(page, B)).toBeFocused();
});

test("AC-6 Nhãn, cờ và hạn không đổi lẫn nhau; đang nhập hạn thì nhãn vẫn hiện", async ({ page }) => {
  const { ids } = await seed(page.request, [B]);
  const b = ids[0]!;
  await apiChoose(page.request, DAY1, b);
  await openBoard(page);
  const row = task(page, B);
  await pressTaskDoing(page, B);
  await expectBoth(page, B, true);

  const clickImportant = async () => {
    await openMenu(page, B);
    await expectNotBusy(setImportant(page));
    await setImportant(page).click();
  };
  const openDue = async () => {
    await openMenu(page, B);
    await setDue(page).click();
    await expect(dueInput(page)).toBeFocused(T10);
  };

  await clickImportant();
  await expect(flag(row)).toHaveText(IMPORTANT, T10);
  await closeMenu(page);
  await expectBoth(page, B, true);

  await openDue();
  await expectDoing(row, true);
  await dueInput(page).fill(FRI);
  await dueSave(page).click();
  await expect(dueText(row)).toHaveText("Hạn Thứ Sáu 04/12", T10);
  await expectBoth(page, B, true);

  await openDue();
  await expectDoing(row, true);
  await dueInput(page).fill(MON);
  await dueSave(page).click();
  await expect(dueText(row)).toHaveText("Hạn Thứ Hai 07/12", T10);
  await expectBoth(page, B, true);
  await expectSaved(page.request, b, true, true, MON);

  // Bỏ nhãn thì cờ và hạn không đổi.
  await pressTaskDoing(page, B, UNMARK_DOING);
  await expectBoth(page, B, false);
  await expect(flag(row)).toHaveText(IMPORTANT);
  await expect(dueText(row)).toHaveText("Hạn Thứ Hai 07/12");
  await expectSaved(page.request, b, false, true, MON);
  await pressTaskDoing(page, B);
  await expectBoth(page, B, true);

  // Bỏ cờ rồi bỏ hạn: nhãn đứng một mình, cả sau khi tải lại.
  await clickImportant();
  await expect(flag(row)).toHaveCount(0, T10);
  await closeMenu(page);
  await expectBoth(page, B, true);
  await openDue();
  await dueClear(page).click();
  await expect(dueText(row)).toHaveCount(0, T10);
  await expectBoth(page, B, true);
  await expectSaved(page.request, b, true);
  await page.reload();
  await expectBoth(page, B, true);
  await expect(flag(row).or(dueText(row))).toHaveCount(0);
});

test("AC-6 Tương phản của nhãn trên sáu màu sticky và ở dải, cả hai theme", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const titles = [1, 2, 3, 4, 5, 6].map((color) => `Việc màu ${color}`);
  for (const [i, title] of titles.entries()) {
    const { ids } = await seed(page.request, [title], `Chủ đề ${i + 1}`, i + 1);
    await apiChoose(page.request, DAY1, ids[0]!);
    await apiDoing(page.request, ids[0]!);
  }
  await openBoard(page);

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const title of titles) {
      await expectBoth(page, title, true);
      expect(await contrastOf(badge(task(page, title))), `${title} ở sticky, ${colorScheme}`).toBeGreaterThanOrEqual(4.5);
      expect(await contrastOf(badge(item(page, title))), `${title} ở dải, ${colorScheme}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("AC-6 Việc chỉ có nhãn không vào gợi ý; khu gợi ý, việc hôm trước và khu Ngày mai không hiện nhãn", async ({ page, harness }) => {
  const { ids } = await seed(page.request, [A, B, C, D]);
  const [a, b, c, d] = ids as [number, number, number, number];
  // C là việc hôm trước; D đã lên kế hoạch cho Thứ Tư (chọn "Hôm nay" lúc đồng hồ đứng ở ngày đó).
  await setVn(harness, "2026-11-30");
  await apiChoose(page.request, "2026-11-30", c);
  await setVn(harness, DAY2);
  await apiChoose(page.request, DAY2, d);
  await setVn(harness, DAY1);
  await apiImportant(page.request, a);
  for (const id of [a, b, c, d]) await apiDoing(page.request, id);
  await openBoard(page);

  for (const title of [A, B, C, D]) await expectDoing(task(page, title), true);
  if (!(await suggestions(page).isVisible())) await page.getByTestId("todo-suggestions-toggle").click();
  await expect(suggestions(page).getByTestId("todo-suggestion")).toHaveCount(1, T10);
  await expect(suggestions(page).getByTestId("todo-suggestion")).toContainText(A);
  await expect(suggestions(page)).not.toContainText(DOING);
  await expect(previous(page).getByText(C, { exact: true })).toBeVisible();
  await expect(previous(page)).not.toContainText(DOING);
  await expect(planItem(page, D)).toBeVisible();
  await expect(plan(page)).not.toContainText(DOING);
  await expect(planItem(page, D)).not.toHaveAttribute("data-signals");
});

// ---- AC-7 ----

test("AC-7 Server chậm: nhãn hiện ngay, các mục ở mọi menu báo bận", async ({ page, harness }) => {
  const { ids } = await seed(page.request, [A, B, C, D]);
  const [a, b, c, d] = ids as [number, number, number, number];
  for (const id of [a, b, c]) await apiChoose(page.request, DAY1, id);
  await setVn(harness, DAY2);
  await apiChoose(page.request, DAY2, d);
  await setVn(harness, DAY1);
  await openBoard(page);
  await expectStrip(page, [A, B, C]);
  await expect(planItem(page, D)).toBeVisible(T10);
  const held = await hold(page, DOING_API);
  const puts = recordPuts(page);

  await pressTaskDoing(page, B);
  await expectBoth(page, B, true);
  await expect.poll(() => held.length, T10).toBe(1);

  const busyIgnores = async (...testIds: string[]) => {
    for (const testId of testIds) {
      const button = page.getByTestId(testId);
      await expect(button, testId).toHaveAttribute("aria-disabled", "true");
      await button.focus();
      await page.keyboard.press("Enter");
      await expect(button, testId).toBeFocused();
    }
  };
  await openByKey(taskMore(page, C));
  await busyIgnores("todo-task-today", "todo-task-plan", "todo-task-set-doing", "todo-task-set-important", "todo-task-top", "todo-task-up", "todo-task-down");
  await openByKey(itemMore(page, B));
  await busyIgnores("todo-today-top", "todo-today-up", "todo-today-down", "todo-today-set-doing", "todo-today-remove", "todo-today-plan");
  await openByKey(page.getByTestId("todo-plan-item").getByTestId("todo-plan-actions"));
  await busyIgnores("todo-plan-remove");
  await closeMenu(page);
  await expectStrip(page, [A, B, C]);
  await expectTitles(sticky(page), [A, B, C, D]);
  expect(puts).toHaveLength(1);

  // Tick và ghi nhanh vẫn dùng được.
  await toggle(page, D).click();
  await expect(task(page, D)).toHaveAttribute("data-state", "done", T10);
  await quickAdd(page).fill("Việc ghi lúc chờ");
  await quickAdd(page).press("Enter");
  await expect(taskMore(page, "Việc ghi lúc chờ")).toBeVisible(T10);

  await held[0]!.continue();
  await openMenu(page, B);
  await expectNotBusy(setDoing(page));
  await expect(setDoing(page)).toHaveText(UNMARK_DOING);
  await expectSaved(page.request, b, true);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  for (const start of [false, true]) {
    test(`AC-7 Lệnh lỗi thì nhãn về như trước (${start ? "bỏ" : "đánh dấu"}, ${mode.label})`, async ({ page }) => {
      if (mode.timeout) await page.clock.install();
      const { ids } = await seed(page.request, [B]);
      await apiChoose(page.request, DAY1, ids[0]!);
      if (start) await apiDoing(page.request, ids[0]!);
      await openBoard(page);
      await expectBoth(page, B, start);
      await on(page, BOARD_API, "GET", dropRequest);
      const held: Route[] = [];
      await on(page, DOING_API, "PUT", async (route) => {
        if (mode.fail) await mode.fail(route);
        else held.push(route);
      });

      await pressTaskDoing(page, B, start ? UNMARK_DOING : MARK_DOING);
      if (mode.timeout) {
        await expect.poll(() => held.length, T10).toBe(1);
        await expectBoth(page, B, !start);
        await page.clock.fastForward(16_000);
      }
      await expect(boardError(page)).toContainText(errMark(B), T15);
      await expectBoth(page, B, start);
      for (const route of held) await route.abort("connectionfailed").catch(() => undefined);
    });
  }
}

test("AC-7 Server đã ghi nhưng mất câu trả lời thì đọc lại thấy đúng, không câu lỗi", async ({ page }) => {
  const { ids } = await seed(page.request, [B]);
  await openBoard(page);
  await on(page, DOING_API, "PUT", loseResponse);
  const reread = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/todo/board", T15);
  await pressTaskDoing(page, B);
  await reread;
  await openMenu(page, B);
  await expectNotBusy(setDoing(page));
  await expect(setDoing(page)).toHaveText(UNMARK_DOING);
  await expectDoing(task(page, B), true);
  await expect(boardError(page)).toHaveCount(0);
  await expectSaved(page.request, ids[0]!, true);
});

// ---- AC-8 ----

test("AC-8 Hai tab: tab kia hiện theo mà không tải lại", async ({ page, context, harness }) => {
  const { ids } = await seed(page.request, [A, B]);
  await apiChoose(page.request, DAY1, ids[1]!);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await tab2.evaluate(() => void ((window as unknown as { kept: boolean }).kept = true));

  await pressTaskDoing(page, B);
  await expectBoth(tab2, B, true);
  await pressTaskDoing(page, B, UNMARK_DOING);
  await expectBoth(tab2, B, false);
  expect(await tab2.evaluate(() => (window as unknown as { kept?: boolean }).kept), "tab 2 không tải lại trang").toBe(true);
});

test("AC-8 Tab 1 đánh dấu, tab 2 đặt cờ từ bảng cũ thì việc có cả hai", async ({ page, context, harness }) => {
  const { ids } = await seed(page.request, [B]);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  // Cả hai tab gửi lệnh trước khi thấy lệnh của tab kia.
  const doings = await hold(page, DOING_API);
  const flags = await hold(tab2, IMPORTANT_API);
  await pressTaskDoing(page, B);
  await openMenu(tab2, B);
  await setImportant(tab2).click();
  await expect.poll(() => [doings.length, flags.length], T10).toEqual([1, 1]);

  await doings[0]!.continue();
  await expectSaved(page.request, ids[0]!, true);
  await flags[0]!.continue();
  await expectSaved(page.request, ids[0]!, true, true);
  for (const tab of [page, tab2]) {
    await expectDoing(task(tab, B), true);
    await expect(flag(task(tab, B))).toHaveText(IMPORTANT, T10);
  }
});

test("AC-8 Tab 2 vừa tick việc thì tab 1 đánh dấu không được", async ({ page, context, harness }) => {
  const { ids } = await seed(page.request, [A, B]);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await blindUntilWrite(page);
  await toggle(tab2, B).click();
  await expect.poll(async () => (await apiBoard(page.request)).stickies[0]!.tasks.find((t) => t.id === ids[1])?.doneAt ?? null, T10).not.toBeNull();

  await pressTaskDoing(page, B);
  await expect(boardError(page)).toContainText(ERR_DONE_MARK, T10);
  await expect(task(page, B)).toHaveAttribute("data-state", "done", T10);
  await expectDoing(task(page, B), false);
  await expectSaved(page.request, ids[1]!, false);
});

test("AC-8 Tab 2 vừa xoá việc thì tab 1 được báo việc không còn", async ({ page, context, harness }) => {
  const { ids } = await seed(page.request, [A, B]);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await blindUntilWrite(page);
  await apiDeleteTask(tab2.request, ids[1]!);
  await expect(task(tab2, B)).toHaveCount(0, T10);

  await pressTaskDoing(page, B);
  await expect(boardError(page)).toContainText(ERR_TASK_GONE, T10);
  await expect(task(page, B)).toHaveCount(0, T10);
  await expect.poll(() => apiTitles(page.request), T10).toEqual([A]);
});

// ---- AC-9 ----

test("AC-9 Mục trong menu của việc ở sticky và ở dải", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B, C]);
  await openBoard(page);

  await openByKey(taskMore(page, B));
  await expect(taskMenu(page).getByRole("button")).toHaveText(TASK_MENU, T10);
  // Từ ⋯ tới "Xoá" không quá 11 lần Tab.
  let tabs = 0;
  const remove = page.getByTestId("todo-task-delete");
  while (tabs < 11 && !(await remove.evaluate((el) => el === document.activeElement))) {
    await page.keyboard.press("Tab");
    tabs++;
  }
  await expect(remove).toBeFocused();
  await closeMenu(page);

  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await page.reload();
  await expectStrip(page, [A, B, C]);
  await openByKey(itemMore(page, B));
  await expect(itemMenu(page).getByRole("button")).toHaveText(STRIP_MENU, T10);
  for (const name of STRIP_MENU) {
    await page.keyboard.press("Tab");
    await expect(itemMenu(page).getByRole("button", { name, exact: true })).toBeFocused();
  }
});

test("AC-9 Việc đã xong, dòng Đang lưu, Chưa lưu và mục trong khu Ngày mai không có mục Đang làm", async ({ page, harness }) => {
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b, c] = ids as [number, number, number];
  await apiChoose(page.request, DAY1, a);
  await apiSetDone(page.request, a);
  await setVn(harness, DAY2);
  await apiChoose(page.request, DAY2, c);
  await setVn(harness, DAY1);
  await openBoard(page);
  // Đối chứng: việc chưa xong có mục này.
  await openMenu(page, B);
  await expect(setDoing(page)).toHaveText(MARK_DOING);
  await closeMenu(page);

  await openMenu(page, A);
  await expect(taskMenu(page).getByRole("button")).toHaveText([REMOVE_TODAY, RENAME, DELETE]);
  await closeMenu(page);
  await openItemMenu(page, A);
  await expect(itemMenu(page).getByRole("button")).toHaveText([REMOVE_TODAY]);
  await closeMenu(page);
  await planItem(page, C).getByTestId("todo-plan-actions").click();
  await expect(page.getByTestId("todo-plan-remove")).toBeVisible();
  await expect(page.getByTestId("todo-plan-action-row").getByRole("button", { name: /Đang làm/ })).toHaveCount(0);
  await closeMenu(page);

  const held = await hold(page, TASKS_API, "POST");
  await quickAdd(page).fill("Đang gửi đi");
  await quickAdd(page).press("Enter");
  await expect(task(page, "Đang gửi đi")).toContainText("Đang lưu", T10);
  await expect(taskMore(page, "Đang gửi đi")).toHaveCount(0);
  await expect.poll(() => held.length, T10).toBe(1);
  await respond500(held[0]!);
  await expect(task(page, "Đang gửi đi")).toContainText("Chưa lưu", T10);
  await expect(taskMore(page, "Đang gửi đi")).toHaveCount(0);
  await expectDoing(task(page, "Đang gửi đi"), false);
  await expectSaved(page.request, b, false);
});

// ---- AC-10 ----

const LONG = "x".repeat(200);
const JAPANESE = "来週の定例会議の資料を準備して、関係者全員に共有してから議事録のひな形を作成する";
const WITH_LINK = "Xem http://host-noi-bo:8080/trang trước khi họp";

for (const width of [1280, 900, 720, 375]) {
  test(`AC-10 Màn hẹp, tên dài: ${width}px`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 800 });
    const titles = [LONG, JAPANESE, WITH_LINK];
    const { ids } = await seed(page.request, titles);
    for (const id of ids) {
      await apiImportant(page.request, id);
      await apiDue(page.request, id, PAST3);
      await apiChoose(page.request, DAY1, id);
      await apiDoing(page.request, id);
    }
    await openBoard(page);
    // Tên có link nên không tìm theo đúng chữ: lấy dòng và mục theo thứ tự đã gieo.
    const rows = sticky(page).getByTestId("todo-task");
    await expect(rows).toHaveCount(3, T10);
    await expect(items(page)).toHaveCount(3, T10);
    await page.evaluate(() => document.fonts.ready);

    for (let i = 0; i < titles.length; i++) {
      for (const [row, more, prefix] of [
        [rows.nth(i), rows.nth(i).getByTestId("todo-task-actions"), "todo-task"],
        [items(page).nth(i), items(page).nth(i).getByTestId("todo-today-actions"), "todo-today"],
      ] as const) {
        const what = `${prefix} ${titles[i]!.slice(0, 12)}`;
        await expectDoing(row, true);
        const [own, label] = [await boxOf(row), await boxOf(badge(row))];
        for (const [name, part] of [["nhãn", badge(row)], ["cờ", flag(row)], ["hạn", dueText(row)]] as const) {
          await expectUncut(part, `${what}: ${name}`);
          expectInside(await boxOf(part), own, `${what}: ${name}`);
          expect(overlaps(await boxOf(part), await boxOf(more)), `${what}: ${name} đè ⋯`).toBe(false);
        }
        expect(await textRows(badge(row)), `${what}: nhãn ngắt dòng`).toBe(1);
        expect(label.height, `${what}: nhãn cao quá một hàng chữ`).toBeLessThanOrEqual(19);
        if (prefix === "todo-today") {
          const topic = await boxOf(row.getByTestId("todo-today-topic"));
          expect(overlaps(label, topic), `${what}: nhãn đè nhãn sticky`).toBe(false);
        } else if (width === 1280) {
          // Sticky 280px: dòng chữ dưới tên cao nhiều nhất hai hàng khi hạn trong năm.
          expect(Math.round((await boxOf(sticky(page))).width)).toBe(280);
          const due = await boxOf(dueText(row));
          expect(due.y + due.height - label.y, `${what}: quá hai hàng`).toBeLessThanOrEqual(38);
        }
      }
    }
    await expect.poll(() => overflowsOf(sticky(page)), T10).toEqual([]);
    await expect.poll(() => overflowsOf(strip(page)), T10).toEqual([]);

    for (let i = 0; i < titles.length; i++) {
      for (const [more, menu, button] of [
        [rows.nth(i).getByTestId("todo-task-actions"), taskMenu(page), setDoing(page)],
        [items(page).nth(i).getByTestId("todo-today-actions"), itemMenu(page), stripSetDoing(page)],
      ] as const) {
        await more.scrollIntoViewIfNeeded();
        await more.click();
        await expect(button).toHaveText(UNMARK_DOING);
        await expect(menu, "menu trọn trong cửa sổ").toBeInViewport({ ratio: 0.99 });
        for (const target of await menu.getByRole("button").all()) {
          await expectUncut(target, "chữ của mục");
          const [t, m] = [await boxOf(target), await boxOf(menu)];
          expect(t.x, "mục ra ngoài mép trái menu").toBeGreaterThanOrEqual(m.x - 1);
          expect(t.x + t.width, "mục ra ngoài mép phải menu").toBeLessThanOrEqual(m.x + m.width + 1);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "trang cuộn ngang").toBeLessThanOrEqual(0);
        await closeMenu(page);
      }
    }
  });
}

// ---- AC-11 ----

test("AC-11 Bảng không nhảy", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const titles = [A, B, C, D];
  const { ids } = await seed(page.request, titles);
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await apiImportant(page.request, ids[0]!);
  await seed(page.request, [], OTHER, 2);
  await openBoard(page);
  await expectStrip(page, titles);
  const heights = async () => {
    const out: number[] = [];
    for (const title of titles) out.push(Math.round(await heightOf(task(page, title))), Math.round(await heightOf(item(page, title))));
    return out;
  };
  const cards = async () => [await boxOf(sticky(page)), await boxOf(sticky(page, OTHER))].map((box) => Math.round(box.x));
  const before = await heights();
  const places = await cards();

  // Đã có cờ và còn chỗ trong hàng: không cao thêm.
  await pressTaskDoing(page, A);
  await expectBoth(page, A, true);
  await expect.poll(heights, T10).toEqual(before);

  // Chưa có cờ và hạn: cao thêm đúng bằng khi đánh dấu Quan trọng, không hơn.
  await pressTaskDoing(page, B);
  await expectBoth(page, B, true);
  await openMenu(page, C);
  await expectNotBusy(setImportant(page));
  await setImportant(page).click();
  await expect(flag(item(page, C))).toHaveText(IMPORTANT, T10);
  await closeMenu(page);
  for (const [doing, important] of [
    [task(page, B), task(page, C)],
    [item(page, B), item(page, C)],
  ] as const) {
    await expect.poll(async () => (await heightOf(doing)) - (await heightOf(important)), T10).toBeLessThanOrEqual(1);
  }
  await expectTitles(sticky(page), titles);
  await expectStrip(page, titles);
  expect(await cards()).toEqual(places);
  // Việc không có nhãn, cờ, hạn cao đúng như trước, không chừa chỗ.
  expect((await heights()).slice(6)).toEqual(before.slice(6));
  await expectNoExtra(task(page, D), D);
});

// ---- AC-12 (riêng tư hai tài khoản) ----

test("AC-12 Nhãn riêng từng người", async ({ page, context, baseURL, harness, browser }) => {
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  const mai = await seed(page.request, ["Việc T của Mai"], "Bảng S của Mai");
  const target = mai.ids[0]!;
  await apiDoing(page.request, target);

  const anCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, anCtx, baseURL!, AN);
  const an = await anCtx.newPage();
  await seed(an.request, ["Việc của An"]);
  await openBoard(an);
  await expectDoing(task(an, "Việc của An"), false);
  await expect(an.locator("body")).not.toContainText("của Mai");
  expect((await apiBoard(an.request)).signals).toEqual([]);

  const put = async (id: number, doing: boolean) => {
    const res = await an.request.put("/api/todo/signals/doing", { data: { item: { kind: "task", id }, doing } });
    return { status: res.status(), body: await res.text() };
  };
  for (const doing of [false, true]) {
    const foreign = await put(target, doing);
    expect([foreign.status, JSON.parse(foreign.body)]).toEqual([404, { error: "task_not_found" }]);
    expect(foreign).toEqual(await put(999_999, doing));
  }
  expect((await apiBoard(an.request)).signals).toEqual([]);

  await expectSaved(page.request, target, true);
  await openBoard(page);
  await expectDoing(task(page, "Việc T của Mai"), true);
  await anCtx.close();
});
