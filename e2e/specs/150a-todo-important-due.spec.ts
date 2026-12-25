// @story: 150a
// Cờ Quan trọng và hạn cho việc gõ tay (AC-1 … AC-14) và riêng tư hai tài khoản của AC-15.
// Phần còn lại của AC-15 và AC-16 khoá bằng unit.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const IMPORTANT_API = "**/api/todo/signals/important";
const DUE_API = "**/api/todo/signals/due";

const STICKY = "Việc chung";
const OTHER = "Dự án";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";
const P = "cài môi trường dự án";
const K = "cài Node";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

// Ngày VN: 28/11/2026 Thứ Bảy, 01/12 Thứ Ba (hôm nay), 04/12 Thứ Sáu, 07/12 Thứ Hai, 05/01/2027 Thứ Ba.
const PAST3 = "2026-11-28";
const PAST2 = "2026-11-29";
const PAST1 = "2026-11-30";
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";
const FRI = "2026-12-04";
const MON = "2026-12-07";
const NEXT_YEAR = "2027-01-05";

const MARK = "Đánh dấu Quan trọng";
const UNMARK = "Bỏ Quan trọng";
const IMPORTANT = "Quan trọng";
const SET_DUE = "Đặt hạn";
const CHANGE_DUE = "Đổi hạn";
const HINT = "Nhập hạn rồi nhấn Enter";
const SAVE = "Lưu";
const SAVING = "Đang lưu…";
const CANCEL = "Huỷ";
const CLEAR = "Bỏ hạn";
const DUE_TODAY = "Hạn hôm nay";
const DUE_TOMORROW = "Hạn ngày mai";
const overdue = (n: number) => `Quá hạn ${n} ngày`;
const ERR_INCOMPLETE = "Hãy nhập đủ ngày, tháng, năm.";
const ERR_YEAR = "Năm phải từ 2000 đến 2099.";
const ERR_DONE_DUE = "Việc này đã xong. Bỏ tick rồi đặt hạn.";
const ERR_DONE_MARK = "Việc này đã xong. Bỏ tick rồi đánh dấu.";
const ERR_DUE_SERVER = "Chưa lưu được hạn. Hãy thử lại.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";
const errMark = (title: string) => `Chưa cập nhật được “${title}”. Hãy thử lại.`;
const marked = (title: string) => `Đã đánh dấu “${title}” là Quan trọng`;
const unmarked = (title: string) => `Đã bỏ Quan trọng của “${title}”`;
const dueSaid = (title: string, full: string) => `Hạn của “${title}”: ${full}`;
const dueCleared = (title: string) => `Đã bỏ hạn của “${title}”`;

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
async function apiSetDone(api: APIRequestContext, taskId: number, done = true) {
  const res = await api.put(`/api/todo/tasks/${taskId}/done`, { data: { done } });
  expect(res.ok(), `tick việc ${taskId}: ${res.status()}`).toBe(true);
}
async function apiDeleteTask(api: APIRequestContext, taskId: number) {
  const res = await api.put(`/api/todo/tasks/${taskId}/deleted`, { data: { deleted: true } });
  expect(res.ok(), `xoá việc ${taskId}: ${res.status()}`).toBe(true);
}
async function apiChoose(api: APIRequestContext, day: string, taskId: number) {
  const res = await api.put("/api/todo/today/item", { data: { day, item: { kind: "task", id: taskId }, chosen: true } });
  expect(res.ok(), `đưa việc ${taskId} vào Hôm nay ${day}: ${res.status()}`).toBe(true);
}
async function apiSignalPut(api: APIRequestContext, which: "important" | "due", data: object) {
  const res = await api.put(`/api/todo/signals/${which}`, { data });
  const json = (res.headers()["content-type"] ?? "").includes("application/json");
  expect(res.ok() && json, `PUT /api/todo/signals/${which} (route của 150a): ${res.status()}`).toBe(true);
}
const apiImportant = (api: APIRequestContext, id: number, important = true) => apiSignalPut(api, "important", { item: { kind: "task", id }, important });
const apiDue = (api: APIRequestContext, id: number, due: string | null) => apiSignalPut(api, "due", { item: { kind: "task", id }, due });

interface ApiSignal {
  item: { kind: string; id: number | string };
  important: boolean;
  due: string | null;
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
/** `{ important, due }` của việc `id`; không có phần tử thì cả hai trống. `undefined` khi bảng không có `signals`. */
async function apiSignal(api: APIRequestContext, id: number) {
  const signals = (await apiBoard(api)).signals;
  if (signals === undefined) return undefined;
  const found = signals.find((s) => s.item.kind === "task" && String(s.item.id) === String(id));
  return { important: found?.important ?? false, due: found?.due ?? null };
}
const expectSaved = (api: APIRequestContext, id: number, important: boolean, due: string | null) =>
  expect.poll(() => apiSignal(api, id), T10).toEqual({ important, due });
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
const sticky = (page: Page, name: string = STICKY) =>
  stickies(page).filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
const child = (page: Page, taskId: number) => page.locator(`[data-testid="todo-sticky"][data-parent-task="${taskId}"]`);
const quickAdd = (page: Page, name: string = STICKY) => page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true });
const tasks = (page: Page) => page.getByTestId("todo-task");
const task = (page: Page, title: string) => tasks(page).filter({ has: page.getByText(title, { exact: true }) });
const titleText = (scope: Locator, title: string) => scope.getByText(title, { exact: true });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const more = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const actionRow = (page: Page) => page.getByTestId("todo-task-action-row");
const markButton = (page: Page) => page.getByTestId("todo-task-set-important");
const dueButton = (page: Page) => page.getByTestId("todo-task-set-due");

const flag = (scope: Locator) => scope.getByTestId("todo-task-important");
const dueText = (scope: Locator) => scope.getByTestId("todo-task-due");
const dueInput = (scope: Page | Locator) => scope.getByTestId("todo-task-due-input");
const dueHint = (page: Page) => page.getByTestId("todo-task-due-hint");
const dueEcho = (page: Page) => page.getByTestId("todo-task-due-echo");
const dueError = (page: Page) => page.getByTestId("todo-task-due-error");
const dueSave = (page: Page) => page.getByTestId("todo-task-due-save");
const dueCancel = (page: Page) => page.getByTestId("todo-task-due-cancel");
const dueClear = (page: Page) => page.getByTestId("todo-task-due-clear");
const editInput = (page: Page) => page.getByTestId("todo-task-edit-input");

const strip = (page: Page) => page.getByTestId("todo-today");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) => items(page).filter({ has: page.getByText(title, { exact: true }) });
const itemFlag = (scope: Locator) => scope.getByTestId("todo-today-important");
const itemDue = (scope: Locator) => scope.getByTestId("todo-today-due");
const previous = (page: Page) => page.getByTestId("todo-today-previous");

const boardError = (page: Page) => page.getByTestId("todo-board-error");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");
const live = (page: Page, text: string) => page.locator('[aria-live="polite"]').filter({ hasText: text });

// ---- Thao tác như người dùng ----

async function openBoard(page: Page) {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
}
async function openMenu(page: Page, title: string) {
  await more(page, title).click();
  await expect(actionRow(page)).toBeVisible();
}
async function closeMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(actionRow(page)).toHaveCount(0);
}
async function expectNotBusy(button: Locator) {
  await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
}
/** ⋯ → nút cờ (nút phải đang ghi `label`). Hàng nút còn mở sau khi bấm. */
async function clickMark(page: Page, title: string, label: string = MARK) {
  await openMenu(page, title);
  await expect(markButton(page)).toHaveText(label);
  await expectNotBusy(markButton(page));
  await markButton(page).click();
}
/** ⋯ → nút hạn (đang ghi `label`); ô nhập mở và nhận focus. */
async function openDue(page: Page, title: string, label: string = SET_DUE) {
  await openMenu(page, title);
  await expect(dueButton(page)).toHaveText(label);
  await dueButton(page).click();
  await expect(dueInput(task(page, title))).toBeFocused(T10);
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
async function secondTab(context: BrowserContext, harness: Harness): Promise<Page> {
  const second = await context.newPage();
  await openBoard(second);
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
  return second;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inOrder = (titles: string[]) => titles.map((t) => new RegExp(escapeRe(t)));
const expectTitles = (scope: Locator, titles: string[]) => expect(scope.getByTestId("todo-task")).toHaveText(inOrder(titles), T10);

/** Cờ và hạn của một dòng việc đúng như nêu (`null` = không có phần tử). */
async function expectRow(row: Locator, important: boolean, due: string | null) {
  await expect(row).toBeVisible(T10);
  if (important) await expect(flag(row)).toHaveText(IMPORTANT, T10);
  else await expect(flag(row)).toHaveCount(0, T10);
  if (due !== null) await expect(dueText(row)).toHaveText(due, T10);
  else await expect(dueText(row)).toHaveCount(0, T10);
  if (important || due !== null) await expect(row).toHaveAttribute("data-signals");
  else await expect(row).not.toHaveAttribute("data-signals");
}
async function expectItem(entry: Locator, important: boolean, due: string | null) {
  await expect(entry).toBeVisible(T10);
  if (important) await expect(itemFlag(entry)).toHaveText(IMPORTANT, T10);
  else await expect(itemFlag(entry)).toHaveCount(0, T10);
  if (due !== null) await expect(itemDue(entry)).toHaveText(due, T10);
  else await expect(itemDue(entry)).toHaveCount(0, T10);
  if (important || due !== null) await expect(entry).toHaveAttribute("data-signals");
  else await expect(entry).not.toHaveAttribute("data-signals");
}

// ---- Lỗi và trễ (page.route) ----

function recordPuts(page: Page, path: RegExp = /^\/api\/todo\/signals\//): string[] {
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
// Không ghi cứng số px phụ thuộc font: chỉ so phần tử thật trong cùng trang.

const boxOf = async (target: Locator) => {
  await expect(target).toBeVisible(T10);
  return (await target.boundingBox())!;
};
const heightOf = async (target: Locator) => (await boxOf(target)).height;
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
/** Những phần tử (và trang) đang tràn ngang; rỗng = không tràn. */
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

test.beforeEach(async ({ harness }) => {
  await setVn(harness, DAY1);
});

// ---- AC-1 ----

test("AC-1 Đánh dấu và bỏ Quan trọng", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { ids } = await seed(page.request, [A, B, C]);
  await openBoard(page);
  const plainHeight = await heightOf(task(page, B));
  await expectNoExtra(task(page, B), B);

  await openMenu(page, B);
  await expect(markButton(page)).toHaveText(MARK);
  const rowBefore = await boxOf(actionRow(page));
  await markButton(page).click();

  await expect(flag(task(page, B))).toHaveText(IMPORTANT, T10);
  await expect(actionRow(page)).toBeVisible();
  await expect(markButton(page)).toBeFocused();
  await expect(markButton(page)).toHaveText(UNMARK);
  await expect(live(page, marked(B))).toHaveCount(1);
  expect(Math.abs((await boxOf(actionRow(page))).y - rowBefore.y), "menu đứng yên khi chữ hiện ra").toBeLessThanOrEqual(1);
  await expectSeen(flag(task(page, B)));
  await expectTitles(sticky(page), [A, B, C]);
  await expectSaved(page.request, ids[1]!, true, null);

  await closeMenu(page);
  await expectRow(task(page, B), true, null);
  await expect.poll(() => task(page, B).ariaSnapshot(), T10).toContain(IMPORTANT);
  await expect(flag(task(page, A))).toHaveCount(0);
  await expect(flag(task(page, C))).toHaveCount(0);
  // Chữ nằm dưới tên, thẳng mép tên.
  const [name, mark] = [await boxOf(titleText(task(page, B), B)), await boxOf(flag(task(page, B)))];
  expect(mark.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
  expect(Math.abs(mark.x - name.x)).toBeLessThanOrEqual(2);
  await page.reload();
  await expectRow(task(page, B), true, null);
  await expectTitles(sticky(page), [A, B, C]);

  await openMenu(page, B);
  await expect(markButton(page)).toHaveText(UNMARK);
  const rowMarked = await boxOf(actionRow(page));
  await markButton(page).click();
  await expect(flag(task(page, B))).toHaveCount(0, T10);
  await expect(markButton(page)).toHaveText(MARK);
  await expect(markButton(page)).toBeFocused();
  await expect(live(page, unmarked(B))).toHaveCount(1);
  expect(Math.abs((await boxOf(actionRow(page))).y - rowMarked.y), "menu đứng yên khi chữ mất").toBeLessThanOrEqual(1);
  await closeMenu(page);
  await expectRow(task(page, B), false, null);
  await expectNoExtra(task(page, B), B);
  expect(Math.abs((await heightOf(task(page, B))) - plainHeight)).toBeLessThanOrEqual(1);
  await expectSaved(page.request, ids[1]!, false, null);
});

test("AC-1 Đánh dấu và bỏ Quan trọng chỉ bằng bàn phím", async ({ page }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);

  await more(page, B).focus();
  await page.keyboard.press("Enter");
  await tabTo(page, markButton(page));
  await expect(markButton(page)).toHaveText(MARK);
  await page.keyboard.press("Enter");
  await expect(flag(task(page, B))).toHaveText(IMPORTANT, T10);
  await expect(markButton(page)).toBeFocused();
  await expect(markButton(page)).toHaveText(UNMARK);
  await expectNotBusy(markButton(page));
  await page.keyboard.press("Enter");
  await expect(flag(task(page, B))).toHaveCount(0, T10);
  await expect(markButton(page)).toBeFocused();
  await expect(markButton(page)).toHaveText(MARK);
});

test("AC-1 Chữ Quan trọng còn trong tầm nhìn ở dòng cuối của sticky phải cuộn", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const titles = Array.from({ length: 24 }, (_, i) => `Việc ${String(i + 1).padStart(2, "0")}`);
  await seed(page.request, titles);
  await openBoard(page);
  const last = titles.at(-1)!;
  await clickMark(page, last);
  await expect(flag(task(page, last))).toHaveText(IMPORTANT, T10);
  await expectSeen(flag(task(page, last)));
});

// ---- AC-2 ----

test("AC-2 Đặt hạn", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B]);
  await openBoard(page);
  const puts = recordPuts(page);

  await openDue(page, A);
  const input = dueInput(task(page, A));
  await expect(actionRow(page)).toHaveCount(0);
  await expect(more(page, A)).toHaveCount(0);
  await expect(task(page, A)).toHaveAttribute("data-editing", "due");
  await expect(input).toHaveAttribute("type", "date");
  await expect(input).toHaveAttribute("min", "2000-01-01");
  await expect(input).toHaveAttribute("max", "2099-12-31");
  await expect(input).toHaveAccessibleName(`Hạn của “${A}”`);
  const [name, field] = [await boxOf(titleText(task(page, A), A)), await boxOf(input)];
  expect(field.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
  await expect(dueHint(page)).toHaveText(HINT);
  await expect(dueEcho(page)).toHaveCount(0);
  await expect(dueSave(page)).toHaveText(SAVE);
  await expect(dueCancel(page)).toHaveText(CANCEL);
  await expect(dueClear(page)).toHaveCount(0);
  const [saveBefore, cancelBefore] = [await boxOf(dueSave(page)), await boxOf(dueCancel(page))];

  await input.fill(FRI);
  await expect(dueEcho(page)).toHaveText("Thứ Sáu 04/12/2026");
  await expect(dueHint(page)).toHaveCount(0);
  expect((await boxOf(dueEcho(page))).y, "dòng đọc lại nằm dưới ô").toBeGreaterThanOrEqual(field.y + field.height - 1);
  for (const [button, before] of [[dueSave(page), saveBefore], [dueCancel(page), cancelBefore]] as const) {
    const after = await boxOf(button);
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
  }
  expect(puts).toHaveLength(0);
  await input.press("Enter");

  await expect(input).toHaveCount(0, T10);
  await expectRow(task(page, A), false, "Hạn Thứ Sáu 04/12");
  await expect(more(page, A)).toBeFocused();
  await expect(live(page, dueSaid(A, "Thứ Sáu 04/12/2026"))).toHaveCount(1);
  await expectSaved(page.request, ids[0]!, false, FRI);
  await expectTitles(sticky(page), [A, B]);
  await page.reload();
  await expectRow(task(page, A), false, "Hạn Thứ Sáu 04/12");
  await expectTitles(sticky(page), [A, B]);

  // Đối chứng cho nút "Lưu".
  await openDue(page, B);
  await dueInput(task(page, B)).fill(MON);
  await dueSave(page).click();
  await expect(dueInput(page)).toHaveCount(0, T10);
  await expectRow(task(page, B), false, "Hạn Thứ Hai 07/12");
  await expect(more(page, B)).toBeFocused();
});

test("AC-2 Đặt hạn chỉ bằng bàn phím, Escape và Huỷ không gửi gì", async ({ page }) => {
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  const puts = recordPuts(page);

  await more(page, A).focus();
  await page.keyboard.press("Enter");
  await tabTo(page, dueButton(page));
  await expect(dueButton(page)).toHaveText(SET_DUE);
  await page.keyboard.press("Enter");
  await expect(dueInput(page)).toBeFocused(T10);
  await dueInput(page).fill(FRI);
  await page.keyboard.press("Enter");
  await expectRow(task(page, A), false, "Hạn Thứ Sáu 04/12");
  await expect(more(page, A)).toBeFocused();
  expect(puts).toHaveLength(1);

  for (const leave of ["escape", "cancel"] as const) {
    await openDue(page, A, CHANGE_DUE);
    await dueInput(page).fill(MON);
    if (leave === "escape") await dueInput(page).press("Escape");
    else await dueCancel(page).click();
    await expect(dueInput(page)).toHaveCount(0);
    await expect(more(page, A)).toBeFocused();
    await expectRow(task(page, A), false, "Hạn Thứ Sáu 04/12");
  }
  expect(puts).toHaveLength(1);
  await expectSaved(page.request, ids[0]!, false, FRI);
});

// ---- AC-3 ----

test("AC-3 Chữ của hạn theo ngày", async ({ page }) => {
  const rows = [
    { title: "hạn 28/11", due: PAST3, text: overdue(3), full: "Thứ Bảy 28/11/2026" },
    { title: "hạn 30/11", due: PAST1, text: overdue(1), full: "Thứ Hai 30/11/2026" },
    { title: "hạn 01/12", due: DAY1, text: DUE_TODAY, full: null },
    { title: "hạn 02/12", due: DAY2, text: DUE_TOMORROW, full: null },
    { title: "hạn 04/12", due: FRI, text: "Hạn Thứ Sáu 04/12", full: null },
    { title: "hạn năm sau", due: NEXT_YEAR, text: "Hạn Thứ Ba 05/01/2027", full: null },
  ];
  const { ids } = await seed(page.request, rows.map((r) => r.title));
  for (const [i, row] of rows.entries()) await apiDue(page.request, ids[i]!, row.due);
  // Việc có cả cờ lẫn hạn.
  await apiImportant(page.request, ids[4]!);
  await openBoard(page);

  for (const row of rows) {
    const due = dueText(task(page, row.title));
    await expect(due).toHaveText(row.text, T10);
    await expect(due).toHaveAttribute("data-overdue", row.full === null ? "false" : "true");
    if (row.full === null) {
      await expect(due.locator("svg")).toHaveCount(0);
    } else {
      // Dấu không phải màu.
      await expect(due.locator("svg")).toBeVisible();
      await expect(due).toHaveAttribute("title", row.full);
    }
    if (row.text === DUE_TODAY) await expect(due).toHaveAttribute("data-today");
    else await expect(due).not.toHaveAttribute("data-today");
  }

  const both = task(page, "hạn 04/12");
  await expectRow(both, true, "Hạn Thứ Sáu 04/12");
  const [mark, due] = [await boxOf(flag(both)), await boxOf(dueText(both))];
  expect(Math.abs(mark.y - due.y), "cùng một dòng chữ").toBeLessThanOrEqual(2);
  expect(mark.x + mark.width, "cờ trước").toBeLessThanOrEqual(due.x);
});

// ---- AC-4 ----

test("AC-4 Ngày không hợp lệ: ô trống và ngày mới nhập một phần", async ({ page }) => {
  await seed(page.request, [A]);
  await openBoard(page);
  const puts = recordPuts(page);
  await openDue(page, A);
  const input = dueInput(page);

  await dueSave(page).click();
  await expect(dueError(page)).toHaveText(ERR_INCOMPLETE);
  await expect(dueError(page)).toHaveRole("alert");
  await expect(input).toBeFocused();

  // Sửa ô thì câu lỗi mất; đang gõ dở thì chưa báo lỗi.
  await page.keyboard.type("12");
  await expect(dueError(page)).toHaveCount(0);
  expect(await input.evaluate((el: HTMLInputElement) => [el.value, el.validity.badInput])).toEqual(["", true]);
  await dueSave(page).click();
  await expect(dueError(page)).toHaveText(ERR_INCOMPLETE);
  await expect(input).toBeFocused();
  await expect(dueEcho(page)).toHaveCount(0);
  await input.fill(FRI);
  await expect(dueError(page)).toHaveCount(0);
  await expect(input).toBeVisible();
  expect(puts).toHaveLength(0);
});

test("AC-4 Ngày không hợp lệ: ngoài 2000 tới 2099", async ({ page }) => {
  await seed(page.request, [A]);
  await openBoard(page);
  const puts = recordPuts(page);
  await openDue(page, A);
  const input = dueInput(page);

  for (const value of ["0026-12-03", "1999-12-31", "2100-01-01"]) {
    await input.fill(value);
    await expect(dueError(page)).toHaveCount(0);
    await expect(dueEcho(page)).toHaveCount(0);
    await dueSave(page).click();
    await expect(dueError(page)).toHaveText(ERR_YEAR);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(value);
    await expect(dueEcho(page)).toHaveCount(0);
  }
  // Hai đầu khoảng hợp lệ.
  await input.fill("2000-01-01");
  await expect(dueError(page)).toHaveCount(0);
  await expect(dueEcho(page)).toContainText("Thứ Bảy 01/01/2000");
  await input.fill("2099-12-31");
  await expect(dueEcho(page)).toHaveText("Thứ Năm 31/12/2099");
  expect(puts).toHaveLength(0);
});

test("AC-4 Ngày đã qua vẫn lưu được", async ({ page }) => {
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  await openDue(page, A);
  await dueInput(page).fill(PAST3);
  await expect(dueEcho(page)).toHaveText("Thứ Bảy 28/11/2026, đã qua 3 ngày");
  await dueSave(page).click();
  await expect(dueInput(page)).toHaveCount(0, T10);
  await expectRow(task(page, A), false, overdue(3));
  await expectSaved(page.request, ids[0]!, false, PAST3);
});

// ---- AC-5 ----

test("AC-5 Đổi hạn và bỏ hạn", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B]);
  await apiImportant(page.request, ids[0]!);
  await apiDue(page.request, ids[0]!, FRI);
  await openBoard(page);
  await expectRow(task(page, A), true, "Hạn Thứ Sáu 04/12");

  await openDue(page, A, CHANGE_DUE);
  await expect(dueInput(page)).toHaveValue(FRI);
  await expect(dueClear(page)).toHaveText(CLEAR);
  await dueInput(page).fill(MON);
  await dueSave(page).click();
  await expect(dueInput(page)).toHaveCount(0, T10);
  await expectRow(task(page, A), true, "Hạn Thứ Hai 07/12");
  await expectSaved(page.request, ids[0]!, true, MON);

  // Xoá trắng ô rồi "Lưu" là lỗi, không phải bỏ hạn.
  const puts = recordPuts(page);
  await openDue(page, A, CHANGE_DUE);
  await dueInput(page).fill("");
  await dueSave(page).click();
  await expect(dueError(page)).toHaveText(ERR_INCOMPLETE);
  expect(puts).toHaveLength(0);
  await expectSaved(page.request, ids[0]!, true, MON);
  await dueCancel(page).click();
  await expectRow(task(page, A), true, "Hạn Thứ Hai 07/12");

  await openDue(page, A, CHANGE_DUE);
  await dueClear(page).click();
  await expect(dueInput(page)).toHaveCount(0, T10);
  await expectRow(task(page, A), true, null);
  await expect(more(page, A)).toBeFocused();
  await expect(live(page, dueCleared(A))).toHaveCount(1);
  await expectSaved(page.request, ids[0]!, true, null);
  await openMenu(page, A);
  await expect(dueButton(page)).toHaveText(SET_DUE);
});

// ---- AC-6 ----

test("AC-6 Ghi nhanh và dòng thường không đổi", async ({ page }) => {
  const { ids } = await seed(page.request, ["có cờ"]);
  await openBoard(page);
  const titles = ["mai nộp phiếu", "! gấp", "25/12 gửi báo cáo", "quan trọng: gọi khách", "việc thứ năm"];
  const pasted = ["dán một ngày mai", "dán hai !!", "dán ba 01/12/2026"];

  for (const title of titles) {
    await quickAdd(page).fill(title);
    await quickAdd(page).press("Enter");
    await expect(task(page, title)).toHaveAttribute("data-state", "open", T10);
    await expect(quickAdd(page)).toBeFocused();
    await expect(dueInput(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((text) => navigator.clipboard.writeText(text), pasted.join("\n"));
  await page.keyboard.press("ControlOrMeta+V");
  // Câu hỏi dán sẵn có; không thêm câu nào.
  await page.getByTestId("todo-paste-add").click();
  for (const title of pasted) await expect(more(page, title)).toBeVisible(T10);
  await expect(dueInput(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect.poll(() => apiTitles(page.request), T10).toEqual(["có cờ", ...titles, ...pasted]);
  await expect.poll(async () => (await apiBoard(page.request)).signals, T10).toEqual([]);
  for (const title of [...titles, ...pasted]) await expectRow(task(page, title), false, null);

  // Dòng thường không chừa chỗ, kể cả khi dòng khác đã có cờ và hạn.
  const plain = titles[0]!;
  const before = await heightOf(task(page, plain));
  await openMenu(page, "có cờ");
  await expect(markButton(page)).toHaveText(MARK);
  await expect(dueButton(page)).toHaveText(SET_DUE);
  await apiImportant(page.request, ids[0]!);
  await apiDue(page.request, ids[0]!, FRI);
  await page.reload();
  await expectRow(task(page, "có cờ"), true, "Hạn Thứ Sáu 04/12");
  await expectRow(task(page, plain), false, null);
  await expectNoExtra(task(page, plain), plain);
  expect(Math.abs((await heightOf(task(page, plain))) - before)).toBeLessThanOrEqual(1);
  expect(await heightOf(task(page, "có cờ")), "dòng có tín hiệu cao hơn dòng thường").toBeGreaterThan(before + 8);
  // Dải trống (không có việc hôm trước) hết ngay dưới câu của nó: không chừa chỗ cho cờ, hạn.
  const [area, empty] = [await boxOf(strip(page)), await boxOf(page.getByTestId("todo-today-empty"))];
  expect(area.y + area.height).toBeLessThanOrEqual(empty.y + empty.height + 1);
});

test("AC-6 Dòng Đang lưu và Chưa lưu chưa đặt được", async ({ page }) => {
  await seed(page.request, [A]);
  await openBoard(page);
  // Đối chứng: việc đã lưu có hai nút.
  await openMenu(page, A);
  await expect(markButton(page)).toHaveText(MARK);
  await expect(dueButton(page)).toHaveText(SET_DUE);
  await closeMenu(page);

  const held = await hold(page, TASKS_API, "POST");
  await quickAdd(page).fill("Đang gửi đi");
  await quickAdd(page).press("Enter");
  await expect(task(page, "Đang gửi đi")).toContainText("Đang lưu", T10);
  await expect(more(page, "Đang gửi đi")).toHaveCount(0);
  await expectRow(task(page, "Đang gửi đi"), false, null);
  await expect.poll(() => held.length, T10).toBe(1);
  await respond500(held[0]!);
  await expect(task(page, "Đang gửi đi")).toContainText("Chưa lưu", T10);
  await expect(more(page, "Đang gửi đi")).toHaveCount(0);
  await expectRow(task(page, "Đang gửi đi"), false, null);
});

// ---- AC-7 ----

for (const mode of [
  {
    label: "trong khoảng 60 giây",
    install: true,
    reread: (page: Page) => page.clock.fastForward(61_000),
  },
  { label: "ngay khi tab hiện lại", install: false, reread: tabShown },
]) {
  test(`AC-7 Qua nửa đêm: ${mode.label}`, async ({ page, harness }) => {
    if (mode.install) await page.clock.install();
    await setVn(harness, DAY1, "23:50");
    const { ids } = await seed(page.request, [A, B, C]);
    await apiDue(page.request, ids[0]!, DAY1);
    await apiDue(page.request, ids[1]!, DAY2);
    await openBoard(page);
    await expectRow(task(page, A), false, DUE_TODAY);
    await expectRow(task(page, B), false, DUE_TOMORROW);
    await openDue(page, C);
    await dueInput(page).fill(FRI);

    await setVn(harness, DAY2, "00:01");
    await mode.reread(page);
    await expectRow(task(page, A), false, overdue(1));
    await expectRow(task(page, B), false, DUE_TODAY);
    await expect(dueInput(task(page, C))).toHaveValue(FRI);
    await expect(dueEcho(page)).toHaveText("Thứ Sáu 04/12/2026");
  });
}

test("AC-7 Lưu hạn trước lần đọc lại thì ghi đúng ngày đã nhập", async ({ page, harness }) => {
  await setVn(harness, DAY1, "23:50");
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  await openDue(page, A);
  await dueInput(page).fill(DAY2);
  await blindUntilWrite(page);
  await setVn(harness, DAY2, "00:01");
  await dueSave(page).click();
  await expect(dueInput(page)).toHaveCount(0, T10);
  await expectSaved(page.request, ids[0]!, false, DAY2);
  await tabShown(page);
  await expectRow(task(page, A), false, DUE_TODAY);
});

for (const timezoneId of ["America/Los_Angeles", "Pacific/Kiritimati"]) {
  test.describe(`trình duyệt đặt múi giờ ${timezoneId}`, () => {
    test.use({ timezoneId });

    test(`AC-7 Chữ đúng theo ngày của server (${timezoneId})`, async ({ page, harness }) => {
      await setVn(harness, DAY2, "00:30");
      const { ids } = await seed(page.request, [A, B, C]);
      await apiDue(page.request, ids[0]!, DAY1);
      await apiDue(page.request, ids[1]!, DAY2);
      await openBoard(page);
      await expectRow(task(page, A), false, overdue(1));
      await expect(dueText(task(page, A))).toHaveAttribute("title", "Thứ Ba 01/12/2026");
      await expectRow(task(page, B), false, DUE_TODAY);
      await openDue(page, C);
      await dueInput(page).fill(FRI);
      await expect(dueEcho(page)).toHaveText("Thứ Sáu 04/12/2026");
      await dueSave(page).click();
      await expectRow(task(page, C), false, "Hạn Thứ Sáu 04/12");
      await expectSaved(page.request, ids[2]!, false, FRI);
    });
  });
}

// ---- AC-8 ----

test("AC-8 Việc đã xong", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B]);
  await apiImportant(page.request, ids[0]!);
  await apiDue(page.request, ids[0]!, PAST2);
  await openBoard(page);
  await expectRow(task(page, A), true, overdue(2));

  await toggle(page, A).click();
  await expect(task(page, A)).toHaveAttribute("data-state", "done", T10);
  await expectRow(task(page, A), false, null);
  await openMenu(page, A);
  await expect(page.getByTestId("todo-task-delete")).toBeVisible();
  await expect(markButton(page)).toHaveCount(0);
  await expect(dueButton(page)).toHaveCount(0);
  await closeMenu(page);

  await toggle(page, A).click();
  await expect(task(page, A)).toHaveAttribute("data-state", "open", T10);
  await expectRow(task(page, A), true, overdue(2));
});

for (const mode of [
  { label: "trang chưa đọc lại bảng", blind: true },
  { label: "trang đã đọc lại bảng", blind: false },
]) {
  test(`AC-8 Tab khác vừa tick lúc ô nhập hạn đang mở (${mode.label})`, async ({ page }) => {
    const { ids } = await seed(page.request, [A, B]);
    await apiDue(page.request, ids[0]!, FRI);
    await openBoard(page);
    await openDue(page, A, CHANGE_DUE);
    await dueInput(page).fill(MON);
    if (mode.blind) await blindUntilWrite(page);
    await apiSetDone(page.request, ids[0]!);
    if (!mode.blind) await expect(task(page, A)).toHaveAttribute("data-state", "done", T10);

    await dueSave(page).click();
    await expect(dueError(page)).toHaveText(ERR_DONE_DUE, T10);
    await expect(dueInput(page)).toHaveValue(MON);
    await expectSaved(page.request, ids[0]!, false, FRI);
  });
}

test("AC-8 Đánh dấu cờ cho việc tab khác vừa tick thì khay báo", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B]);
  await openBoard(page);
  await openMenu(page, A);
  await expect(markButton(page)).toHaveText(MARK);
  await blindUntilWrite(page);
  await apiSetDone(page.request, ids[0]!);

  await markButton(page).click();
  await expect(boardError(page)).toContainText(ERR_DONE_MARK, T10);
  await expect(task(page, A)).toHaveAttribute("data-state", "done", T10);
  await expectRow(task(page, A), false, null);
  await expectSaved(page.request, ids[0]!, false, null);
});

// ---- AC-9 ----

test("AC-9 Xoá, hoàn tác, chuyển sticky", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B]);
  await seed(page.request, [C], OTHER, 2);
  await apiImportant(page.request, ids[0]!);
  await apiDue(page.request, ids[0]!, FRI);
  await openBoard(page);
  const intact = async (title: string) => {
    await expectRow(task(page, title), true, "Hạn Thứ Sáu 04/12");
    await expectSaved(page.request, ids[0]!, true, FRI);
  };
  await intact(A);

  await openMenu(page, A);
  await page.getByTestId("todo-task-delete").click();
  await expect(task(page, A)).toHaveCount(0, T10);
  await undoButton(page).click();
  await intact(A);

  await sticky(page).getByTestId("todo-sticky-actions").click();
  await sticky(page).getByTestId("todo-sticky-delete").click();
  await expect(sticky(page)).toHaveCount(0, T10);
  await undoButton(page).click();
  await intact(A);

  await openMenu(page, A);
  await page.getByTestId("todo-task-move-target").selectOption({ label: OTHER });
  await page.getByTestId("todo-task-move").click();
  await expect(sticky(page, OTHER).getByTestId("todo-task")).toHaveCount(2, T10);
  await intact(A);

  const renamed = "Việc A đã đổi tên";
  await openMenu(page, A);
  await page.getByTestId("todo-task-rename").click();
  await editInput(page).fill(renamed);
  await page.getByTestId("todo-task-edit-save").click();
  await expect(editInput(page)).toHaveCount(0, T10);
  await intact(renamed);
  await page.reload();
  await intact(renamed);
});

test("AC-9 Việc nhiều tầng", async ({ page }) => {
  const { ids } = await seed(page.request, [P, B]);
  const p = ids[0]!;
  const childId = await apiOpen(page.request, p);
  const k = await apiTask(page.request, childId, K);
  await apiDue(page.request, p, PAST1);
  await openBoard(page);
  const bar = child(page, p).locator("header");

  await expectRow(task(page, P), false, overdue(1));
  await expectRow(task(page, K), false, null);
  await expect(bar).toBeVisible();
  await expect(bar).not.toContainText("Quá hạn");
  await expect(flag(bar).or(dueText(bar))).toHaveCount(0);

  // Đặt cho K không đổi P.
  await clickMark(page, K);
  await expect(flag(task(page, K))).toHaveText(IMPORTANT, T10);
  await closeMenu(page);
  await openDue(page, K);
  await dueInput(page).fill(FRI);
  await dueSave(page).click();
  await expectRow(task(page, K), true, "Hạn Thứ Sáu 04/12");
  await expectRow(task(page, P), false, overdue(1));
  await expect(bar).not.toContainText(IMPORTANT);
  await expect(bar).not.toContainText("Hạn");

  // Đặt được cho P dù P đang khoá tick.
  await expect(toggle(page, P)).toHaveAttribute("aria-disabled", "true");
  await clickMark(page, P);
  await expect(flag(task(page, P))).toHaveText(IMPORTANT, T10);
  await closeMenu(page);
  await expectRow(task(page, P), true, overdue(1));
  await expectSaved(page.request, p, true, PAST1);

  await apiSetDone(page.request, k);
  await expect(toggle(page, P)).not.toHaveAttribute("aria-disabled", "true", T10);
  await toggle(page, P).click();
  await expect(task(page, P)).toHaveAttribute("data-state", "done", T10);
  await expectRow(task(page, P), false, null);
  await apiSetDone(page.request, k, false);
  await expect(task(page, P)).toHaveAttribute("data-state", "open", T10);
  await expectRow(task(page, P), true, overdue(1));
  await expectRow(task(page, K), true, "Hạn Thứ Sáu 04/12");
});

// ---- AC-10 ----

test("AC-10 Dải Hôm nay", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { ids } = await seed(page.request, [A, B, C]);
  const [a, b, c] = ids as [number, number, number];
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await apiImportant(page.request, a);
  await apiDue(page.request, a, DAY1);
  await apiDue(page.request, b, PAST2);
  await openBoard(page);
  const inStrip = () => expect(items(page)).toHaveText(inOrder([A, B, C]), T10);

  await inStrip();
  await expectItem(item(page, A), true, DUE_TODAY);
  await expectItem(item(page, B), false, overdue(2));
  await expectItem(item(page, C), false, null);
  await expectNoExtra(item(page, C), C);
  await expectRow(task(page, A), true, DUE_TODAY);
  await expectRow(task(page, B), false, overdue(2));
  // Chữ nằm dưới tên.
  const [name, mark] = [await boxOf(titleText(item(page, A), A)), await boxOf(itemFlag(item(page, A)))];
  expect(mark.y).toBeGreaterThanOrEqual(name.y + name.height - 1);

  await item(page, A).getByTestId("todo-today-actions").click();
  await expect(page.getByTestId("todo-today-action-row")).toBeVisible();
  await expect(page.getByTestId("todo-today-remove")).toBeVisible();
  await expect(markButton(page)).toHaveCount(0);
  await expect(dueButton(page)).toHaveCount(0);
  await page.keyboard.press("Escape");

  await clickMark(page, C);
  await expectItem(item(page, C), true, null);
  await closeMenu(page);
  await openDue(page, A, CHANGE_DUE);
  await dueInput(page).fill(FRI);
  await dueSave(page).click();
  await expectItem(item(page, A), true, "Hạn Thứ Sáu 04/12");
  await openDue(page, B, CHANGE_DUE);
  await dueClear(page).click();
  await expectItem(item(page, B), false, null);
  await inStrip();

  await toggle(page, A).click();
  await expect(item(page, A)).toHaveAttribute("data-state", "done", T10);
  await expectItem(item(page, A), false, null);
  await expectItem(item(page, C), true, null);
  await expectSaved(page.request, c, true, null);
});

test("AC-10 Danh sách việc hôm trước không hiện cờ, hạn và dải trống không chừa chỗ", async ({ page, harness }) => {
  await setVn(harness, PAST1);
  const { ids } = await seed(page.request, [A, B]);
  await apiChoose(page.request, PAST1, ids[0]!);
  await apiImportant(page.request, ids[0]!);
  await apiDue(page.request, ids[0]!, PAST2);
  await setVn(harness, DAY1);
  await openBoard(page);

  await expectRow(task(page, A), true, overdue(2));
  await expect(previous(page).getByText(A, { exact: true })).toBeVisible();
  await expect(itemFlag(previous(page)).or(itemDue(previous(page)))).toHaveCount(0);
  await expect(previous(page)).not.toContainText(IMPORTANT);
  await expect(previous(page)).not.toContainText("hạn");
  await expect(items(page)).toHaveCount(0);
  const [area, empty] = [await boxOf(strip(page)), await boxOf(page.getByTestId("todo-today-empty"))];
  const listBox = await boxOf(previous(page));
  const contentBottom = Math.max(empty.y + empty.height, listBox.y + listBox.height);
  expect(area.y + area.height).toBeLessThanOrEqual(contentBottom + 1);
});

// ---- AC-11 ----

test("AC-11 Server chậm: cờ hiện ngay, các nút báo bận", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B, C]);
  await openBoard(page);
  const held = await hold(page, IMPORTANT_API);
  const puts = recordPuts(page, /./);

  await openMenu(page, B);
  await expect(markButton(page)).toHaveText(MARK);
  await markButton(page).click();
  await expect(flag(task(page, B))).toHaveText(IMPORTANT, T10);
  await expect.poll(() => held.length, T10).toBe(1);
  await expect(markButton(page)).toBeFocused();
  for (const button of [markButton(page), page.getByTestId("todo-task-top"), page.getByTestId("todo-task-up"), page.getByTestId("todo-task-down"), page.getByTestId("todo-task-today")]) {
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toBeFocused();
  }
  await expectTitles(sticky(page), [A, B, C]);
  expect(puts).toHaveLength(1);

  await held[0]!.continue();
  await expectNotBusy(markButton(page));
  await expect(markButton(page)).toHaveText(UNMARK);
  await expectSaved(page.request, ids[1]!, true, null);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  for (const start of [false, true]) {
    test(`AC-11 Lệnh cờ lỗi thì về như trước (${start ? "bỏ" : "đánh dấu"}, ${mode.label})`, async ({ page }) => {
      if (mode.timeout) await page.clock.install();
      const { ids } = await seed(page.request, [A]);
      if (start) await apiImportant(page.request, ids[0]!);
      await openBoard(page);
      await expectRow(task(page, A), start, null);
      await on(page, BOARD_API, "GET", dropRequest);
      const held: Route[] = [];
      await on(page, IMPORTANT_API, "PUT", async (route) => {
        if (mode.fail) await mode.fail(route);
        else held.push(route);
      });

      await clickMark(page, A, start ? UNMARK : MARK);
      if (mode.timeout) {
        await expect.poll(() => held.length, T10).toBe(1);
        await expect(flag(task(page, A))).toHaveCount(start ? 0 : 1);
        await page.clock.fastForward(16_000);
      }
      await expect(boardError(page)).toContainText(errMark(A), T15);
      await expect(flag(task(page, A))).toHaveCount(start ? 1 : 0);
      await expect(markButton(page)).toHaveText(start ? UNMARK : MARK);
      for (const route of held) await route.abort("connectionfailed").catch(() => undefined);
    });
  }
}

for (const action of ["save", "clear"] as const) {
  test(`AC-11 Server chậm khi ${action === "save" ? "lưu hạn" : "bỏ hạn"}: cả ba nút khoá, không gửi lần hai`, async ({ page }) => {
    const { ids } = await seed(page.request, [A]);
    await apiDue(page.request, ids[0]!, FRI);
    await openBoard(page);
    const held = await hold(page, DUE_API);
    const puts = recordPuts(page);
    await openDue(page, A, CHANGE_DUE);
    await dueInput(page).fill(MON);
    await (action === "save" ? dueSave(page) : dueClear(page)).click();

    await expect(dueSave(page)).toHaveText(SAVING, T10);
    await expect.poll(() => held.length, T10).toBe(1);
    for (const button of [dueSave(page), dueCancel(page), dueClear(page)]) {
      await expect(button).toBeDisabled();
      await button.click({ force: true });
    }
    await dueInput(page).press("Enter");
    await expect(dueInput(page)).toBeVisible();
    expect(puts).toHaveLength(1);

    await held[0]!.continue();
    await expect(dueInput(page)).toHaveCount(0, T10);
    await expectRow(task(page, A), false, action === "save" ? "Hạn Thứ Hai 07/12" : null);
    expect(puts).toHaveLength(1);
  });
}

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  for (const action of ["save", "clear"] as const) {
    test(`AC-11 ${action === "save" ? "Lưu hạn" : "Bỏ hạn"} bị lỗi thì ô còn mở (${mode.label})`, async ({ page }) => {
      if (mode.timeout) await page.clock.install();
      const { ids } = await seed(page.request, [A]);
      await apiDue(page.request, ids[0]!, FRI);
      await openBoard(page);
      const held: Route[] = [];
      await on(page, DUE_API, "PUT", async (route) => {
        if (mode.fail) await mode.fail(route);
        else held.push(route);
      });
      const button = action === "save" ? dueSave(page) : dueClear(page);

      await openDue(page, A, CHANGE_DUE);
      await dueInput(page).fill(MON);
      await button.click();
      if (mode.timeout) {
        await expect.poll(() => held.length, T10).toBe(1);
        await page.clock.fastForward(16_000);
      }
      await expect(dueError(page)).toHaveText(ERR_DUE_SERVER, T15);
      await expect(dueError(page)).toHaveRole("alert");
      await expect(dueInput(page)).toHaveValue(MON);
      await expectSaved(page.request, ids[0]!, false, FRI);
      for (const route of held) await route.abort("connectionfailed").catch(() => undefined);

      await page.unroute(DUE_API);
      await button.click();
      await expect(dueInput(page)).toHaveCount(0, T10);
      await expectRow(task(page, A), false, action === "save" ? "Hạn Thứ Hai 07/12" : null);
    });
  }
}

test("AC-11 Server đã ghi cờ nhưng mất câu trả lời thì đọc lại thấy xong, không câu lỗi", async ({ page }) => {
  const { ids } = await seed(page.request, [A]);
  await openBoard(page);
  await on(page, IMPORTANT_API, "PUT", loseResponse);
  await openMenu(page, A);
  await expect(markButton(page)).toHaveText(MARK);
  const reread = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/todo/board", T10);
  await markButton(page).click();
  await reread;
  await expectNotBusy(markButton(page));
  await expect(markButton(page)).toHaveText(UNMARK);
  await expect(flag(task(page, A))).toHaveText(IMPORTANT);
  await expect(boardError(page)).toHaveCount(0);
  await expectSaved(page.request, ids[0]!, true, null);
});

test("AC-11 Server đã ghi hạn nhưng mất câu trả lời thì bấm Lưu lần nữa cho đúng kết quả", async ({ page }) => {
  const { ids } = await seed(page.request, [A]);
  await apiDue(page.request, ids[0]!, FRI);
  await openBoard(page);
  await on(page, DUE_API, "PUT", loseResponse);
  await openDue(page, A, CHANGE_DUE);
  await dueInput(page).fill(MON);
  await dueSave(page).click();
  await expect(dueError(page)).toHaveText(ERR_DUE_SERVER, T15);
  await expect(dueInput(page)).toHaveValue(MON);

  await page.unroute(DUE_API);
  await dueSave(page).click();
  await expect(dueInput(page)).toHaveCount(0, T10);
  await expectRow(task(page, A), false, "Hạn Thứ Hai 07/12");
  await expectSaved(page.request, ids[0]!, false, MON);
});

// ---- AC-12 ----

test("AC-12 Hai tab: tab kia hiện theo từng bước", async ({ page, context, harness }) => {
  await seed(page.request, [A, B]);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await tab2.evaluate(() => void ((window as unknown as { kept: boolean }).kept = true));

  await clickMark(page, A);
  await expectRow(task(tab2, A), true, null);
  await closeMenu(page);
  await openDue(page, A);
  await dueInput(page).fill(FRI);
  await dueSave(page).click();
  await expectRow(task(tab2, A), true, "Hạn Thứ Sáu 04/12");
  await openDue(page, A, CHANGE_DUE);
  await dueClear(page).click();
  await expectRow(task(tab2, A), true, null);
  expect(await tab2.evaluate(() => (window as unknown as { kept?: boolean }).kept), "tab 2 không tải lại trang").toBe(true);
});

for (const first of ["cờ", "hạn"] as const) {
  test(`AC-12 Hai tab đặt cờ và hạn cùng lúc, không ghi đè nhau (${first} tới trước)`, async ({ page, context, harness }) => {
    const { ids } = await seed(page.request, [A]);
    await openBoard(page);
    const tab2 = await secondTab(context, harness);
    // Cả hai tab gửi lệnh từ bảng cũ: chưa tab nào thấy lệnh của tab kia.
    const marks = await hold(page, IMPORTANT_API);
    const dues = await hold(tab2, DUE_API);
    await openDue(tab2, A);
    await dueInput(tab2).fill(FRI);
    await clickMark(page, A);
    await dueSave(tab2).click();
    await expect.poll(() => [marks.length, dues.length], T10).toEqual([1, 1]);

    const [one, two] = first === "cờ" ? [marks[0]!, dues[0]!] : [dues[0]!, marks[0]!];
    await one.continue();
    await expect.poll(async () => Object.values((await apiSignal(page.request, ids[0]!)) ?? {}).filter(Boolean).length, T10).toBe(1);
    await two.continue();
    await expectSaved(page.request, ids[0]!, true, FRI);
    await expectRow(task(page, A), true, "Hạn Thứ Sáu 04/12");
    await expectRow(task(tab2, A), true, "Hạn Thứ Sáu 04/12");
  });
}

for (const mode of [
  { label: "tab 1 đã nhận được bảng mới", blind: false },
  { label: "tab 1 bấm Lưu trước khi nhận được", blind: true },
]) {
  test(`AC-12 Tab 2 xoá việc lúc tab 1 đang nhập hạn (${mode.label})`, async ({ page, context, harness }) => {
    await seed(page.request, [A, B]);
    await openBoard(page);
    const tab2 = await secondTab(context, harness);
    await openDue(page, A);
    await dueInput(page).fill(FRI);
    if (mode.blind) await blindUntilWrite(page);

    await openMenu(tab2, A);
    await tab2.getByTestId("todo-task-delete").click();
    await expect.poll(() => apiTitles(page.request), T10).toEqual([B]);
    if (!mode.blind) await expect(sticky(page).getByTestId("todo-sticky-open-count")).toHaveText("1 chưa xong", T10);
    await expect(dueInput(page)).toHaveValue(FRI);

    await dueSave(page).click();
    await expect(boardError(page)).toContainText(ERR_TASK_GONE, T10);
    await expect(dueInput(page)).toHaveCount(0);
    await expect(task(page, A)).toHaveCount(0);
    await expectTitles(sticky(page), [B]);
  });
}

test("AC-12 Tab 2 đổi hạn thì ô ở tab 1 giữ ngày đang nhập", async ({ page, context, harness }) => {
  const { ids } = await seed(page.request, [A]);
  await apiDue(page.request, ids[0]!, FRI);
  await openBoard(page);
  const tab2 = await secondTab(context, harness);
  await openDue(page, A, CHANGE_DUE);
  await dueInput(page).fill(MON);

  await openDue(tab2, A, CHANGE_DUE);
  await dueInput(tab2).fill(NEXT_YEAR);
  await dueSave(tab2).click();
  await expectRow(task(tab2, A), false, "Hạn Thứ Ba 05/01/2027");
  // Cờ đặt sau đó: thấy cờ ở tab 1 là tab 1 đã đọc lại bảng có hạn mới.
  await clickMark(tab2, A);
  await expect(flag(task(page, A))).toHaveText(IMPORTANT, T10);
  await expect(dueInput(page)).toHaveValue(MON);
  await expect(dueEcho(page)).toHaveText("Thứ Hai 07/12/2026");
});

// ---- AC-13 ----

test("AC-13 Ô nhập hạn không mất lặng lẽ", async ({ page }) => {
  const { ids } = await seed(page.request, [P]);
  const p = ids[0]!;
  const childId = await apiOpen(page.request, p);
  const k = await apiTask(page.request, childId, K);
  await openBoard(page);
  await openDue(page, K);
  await dueInput(page).fill(FRI);

  await apiSetDone(page.request, k);
  await apiSetDone(page.request, p);
  await expect(task(page, P)).toHaveAttribute("data-state", "done", T10);
  await expect(task(page, K)).toHaveAttribute("data-state", "done", T10);
  await expect(child(page, p)).toBeVisible();
  await expect(dueInput(child(page, p))).toHaveValue(FRI);

  await dueCancel(page).click();
  await expect(dueInput(page)).toHaveCount(0);
  await page.mouse.move(0, 0);
  await quickAdd(page).focus();
  await expect(child(page, p)).toHaveCount(0, T10);
});

test("AC-13 Bấm chỗ khác, mở ⋯ dòng khác hay bảng đọc lại không đóng ô", async ({ page }) => {
  const { stickyId, ids } = await seed(page.request, [A, B]);
  await apiImportant(page.request, ids[0]!);
  await apiDue(page.request, ids[0]!, FRI);
  await openBoard(page);
  await openDue(page, A, CHANGE_DUE);
  await dueInput(page).fill(MON);

  // Chữ hạn cũ tạm ẩn, cờ vẫn hiện.
  await expect(dueText(task(page, A))).toHaveCount(0);
  await expect(flag(task(page, A))).toHaveText(IMPORTANT);
  // Bấm tên không mở ô sửa tên.
  await titleText(task(page, A), A).click();
  await expect(editInput(page)).toHaveCount(0);
  await expect(dueInput(page)).toHaveValue(MON);

  await page.getByRole("heading", { name: STICKY, exact: true }).click();
  await expect(dueInput(page)).toHaveValue(MON);
  await openMenu(page, B);
  await expect(dueInput(page)).toHaveValue(MON);
  await apiTask(page.request, stickyId, C);
  await expect(task(page, C)).toBeVisible(T10);
  await expect(dueInput(task(page, A))).toHaveValue(MON);
  await expect(task(page, A)).toHaveAttribute("data-editing", "due");
});

// ---- AC-14 ----

const LONG = "x".repeat(200);
const JAPANESE = "来週の定例会議の資料を準備して、関係者全員に共有してから議事録のひな形を作成する";
const LINK = "http://host-noi-bo:8080/trang";
const WITH_LINK = `Xem ${LINK} trước khi họp`;

test("AC-14 Màn hẹp, tên dài, tiếng Nhật", async ({ page, context }) => {
  // Ba bề rộng × ba việc: nhiều thao tác hơn các test khác.
  test.slow();
  const titles = [LONG, JAPANESE, WITH_LINK];
  const { ids } = await seed(page.request, titles);
  for (const id of ids) {
    await apiImportant(page.request, id);
    await apiDue(page.request, id, PAST3);
    await apiChoose(page.request, DAY1, id);
  }
  // Không gọi ra ngoài: địa chỉ do test trả lời.
  await context.route("http://host-noi-bo:8080/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>ok</p>" }));
  await openBoard(page);
  const noOverflow = async () => {
    await expect.poll(() => overflowsOf(sticky(page)), T10).toEqual([]);
    await expect.poll(() => overflowsOf(strip(page)), T10).toEqual([]);
  };

  for (const width of [1280, 720, 375]) {
    await page.setViewportSize({ width, height: 800 });
    for (const title of titles) {
      await expectRow(task(page, title), true, overdue(3));
      await expectItem(item(page, title), true, overdue(3));
    }
    await noOverflow();
    for (const title of titles) {
      await openMenu(page, title);
      await expect(actionRow(page), "menu trọn trong khung nhìn").toBeInViewport({ ratio: 0.99 });
      await noOverflow();
      await expect(dueButton(page)).toHaveText(CHANGE_DUE);
      await dueButton(page).click();
      await expect(dueInput(page)).toBeFocused(T10);
      await expect(dueClear(page)).toBeVisible();
      await noOverflow();
      await dueCancel(page).click();
      await expect(dueInput(page)).toHaveCount(0);
    }
  }

  // Bấm vào chữ cờ hay hạn không mở ô sửa tên.
  for (const title of titles) {
    await flag(task(page, title)).click();
    await dueText(task(page, title)).click();
    await expect(editInput(page)).toHaveCount(0);
  }
  const opened = context.waitForEvent("page", T10);
  await task(page, WITH_LINK).getByTestId("todo-task-link").click();
  const tab = await opened;
  await expect(tab).toHaveURL(LINK);
  await tab.close();
  await expect(editInput(page)).toHaveCount(0);
});

test("AC-14 Ô nhập hạn ở dòng cuối vùng cuộn cuộn vào tầm nhìn", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const titles = Array.from({ length: 24 }, (_, i) => `Việc ${String(i + 1).padStart(2, "0")}`);
  await seed(page.request, titles);
  await openBoard(page);
  const last = titles.at(-1)!;
  await openDue(page, last);
  await expectSeen(dueInput(page));
  await expectSeen(dueSave(page));
});

// ---- AC-15 (riêng tư hai tài khoản) ----

test("AC-15 Cờ và hạn riêng từng người", async ({ page, context, baseURL, harness, browser }) => {
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  const mai = await seed(page.request, ["Việc T của Mai"], "Bảng S của Mai");
  const target = mai.ids[0]!;
  await apiImportant(page.request, target);
  await apiDue(page.request, target, PAST3);

  const anCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, anCtx, baseURL!, AN);
  const an = await anCtx.newPage();
  await seed(an.request, ["Việc của An"]);
  await openBoard(an);
  await expectRow(task(an, "Việc của An"), false, null);
  await expect(an.locator("body")).not.toContainText("của Mai");
  expect((await apiBoard(an.request)).signals).toEqual([]);

  const put = async (path: string, data: object) => {
    const res = await an.request.put(path, { data });
    return { status: res.status(), body: await res.text() };
  };
  for (const [path, value] of [
    ["/api/todo/signals/important", { important: false }],
    ["/api/todo/signals/important", { important: true }],
    ["/api/todo/signals/due", { due: null }],
    ["/api/todo/signals/due", { due: PAST3 }],
    ["/api/todo/signals/due", { due: FRI }],
  ] as const) {
    const foreign = await put(path, { item: { kind: "task", id: target }, ...value });
    expect([foreign.status, JSON.parse(foreign.body)], path).toEqual([404, { error: "task_not_found" }]);
    expect(foreign).toEqual(await put(path, { item: { kind: "task", id: 999_999 }, ...value }));
  }
  expect((await apiBoard(an.request)).signals).toEqual([]);

  await expectSaved(page.request, target, true, PAST3);
  await openBoard(page);
  await expectRow(task(page, "Việc T của Mai"), true, overdue(3));
  await anCtx.close();
});
