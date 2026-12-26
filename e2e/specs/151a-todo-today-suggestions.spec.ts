// @story: 151a
// Gợi ý cho hôm nay, việc gõ tay (AC-1 … AC-10). AC-11 khoá bằng unit.
// Dòng gợi ý được tìm theo { kind, id }; chỉ xét `data-kind="task"` (151b thêm issue vào cùng khu).
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const DONE_API = "**/api/todo/tasks/*/done";
const TODAY_ITEM_API = "**/api/todo/today/item";

const STICKY = "Việc chung";
const OTHER = "Dự án";

// Ngày VN: 01/12/2026 Thứ Ba (hôm nay), 04/12 Thứ Sáu, 05/12 Thứ Bảy.
const PAST5 = "2026-11-26";
const PAST4 = "2026-11-27";
const PAST3 = "2026-11-28";
const PAST2 = "2026-11-29";
const PAST1 = "2026-11-30";
const DAY0 = "2026-11-30";
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";
const FRI = "2026-12-04";
const SAT = "2026-12-05";
const FAR = "2026-12-20";

const EMPTY_TEXT = "Chưa chọn việc nào. Bấm ⋯ ở một việc rồi chọn “Đưa vào Hôm nay”.";
const ERR_NEW_DAY = "Đã sang ngày mới. Hãy chọn lại.";
const ERR_TODAY = "Chưa cập nhật được Hôm nay. Hãy thử lại.";
const ERR_LIMIT = "Hôm nay đã có 20 việc. Bỏ bớt rồi thêm.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";
const SOON = "Sắp tới hạn";
const IMPORTANT_GROUP = "Quan trọng, chưa có hạn";
const AREA_LABEL = "Gợi ý cho hôm nay";
const GONE = "Không còn cần gợi ý";
const toggleText = (n: number) => `Gợi ý (${n})`;
const addedNotice = (title: string, i: number, n: number) => `Đã đưa “${title}” vào Hôm nay, vị trí ${i} trên ${n}`;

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
  expect(res.ok(), `PUT /api/todo/signals/${which}: ${res.status()}`).toBe(true);
}
/** Mốc đánh dấu lấy từ đồng hồ server lúc gọi. */
const apiImportant = (api: APIRequestContext, id: number) => apiSignalPut(api, "important", { item: { kind: "task", id }, important: true });
const apiDue = (api: APIRequestContext, id: number, due: string | null) => apiSignalPut(api, "due", { item: { kind: "task", id }, due });

interface ApiBoard {
  stickies: Array<{ id: number; tasks: Array<{ id: number; title: string; doneAt: string | null }> }>;
  today: { day: string; items: Array<{ kind: string; id: number }> };
}
async function apiBoard(api: APIRequestContext): Promise<ApiBoard> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return (await res.json()) as ApiBoard;
}
const todayIds = async (api: APIRequestContext) => (await apiBoard(api)).today.items.map((i) => i.id);

interface Spec {
  readonly title: string;
  readonly due?: string;
  readonly important?: boolean;
}
/** Sticky `name` với các việc (kèm hạn, cờ); trả id theo thứ tự ghi. */
async function seed(api: APIRequestContext, specs: ReadonlyArray<Spec | string>, name: string = STICKY, color = 1) {
  const stickyId = await apiSticky(api, name, color);
  const ids: number[] = [];
  for (const one of specs) {
    const spec = typeof one === "string" ? { title: one } : one;
    const id = await apiTask(api, stickyId, spec.title);
    if (spec.due !== undefined) await apiDue(api, id, spec.due);
    if (spec.important) await apiImportant(api, id);
    ids.push(id);
  }
  return { stickyId, ids };
}

// ---- Locator ----

const todoPage = (page: Page) => page.getByTestId("todo-page");
const stickies = (page: Page) => page.getByTestId("todo-sticky");
const sticky = (page: Page, name: string = STICKY) =>
  stickies(page).filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
const quickAdd = (page: Page, name: string = STICKY) => page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true });
const task = (page: Page, title: string) => page.getByTestId("todo-task").filter({ has: page.getByText(title, { exact: true }) });
const tick = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const mark = (page: Page, title: string) => task(page, title).getByTestId("todo-task-today-rank");

const strip = (page: Page) => page.getByTestId("todo-today");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) => items(page).filter({ has: page.getByText(title, { exact: true }) });
const itemMore = (page: Page, title: string) => item(page, title).getByTestId("todo-today-actions");
const previous = (page: Page) => page.getByTestId("todo-today-previous");
const previousItems = (page: Page) => page.getByTestId("todo-today-previous-item");
const rechoose = (page: Page, title: string) => page.getByRole("button", { name: `Chọn lại “${title}”`, exact: true });

const area = (page: Page) => page.getByTestId("todo-suggestions");
const toggle = (page: Page) => page.getByTestId("todo-suggestions-toggle");
const group = (page: Page, which: "soon" | "important") => page.locator(`[data-testid="todo-suggestion-group"][data-group="${which}"]`);
const count = (scope: Locator) => scope.getByTestId("todo-suggestion-count");
const expand = (scope: Locator) => scope.getByTestId("todo-suggestion-expand");
const rowsIn = (scope: Page | Locator) => scope.locator('[data-testid="todo-suggestion"][data-kind="task"]');
const row = (page: Page, id: number) => page.locator(`[data-testid="todo-suggestion"][data-kind="task"][data-id="${id}"]`);
const reason = (page: Page, id: number) => row(page, id).getByTestId("todo-suggestion-reason");
const topic = (page: Page, id: number) => row(page, id).getByTestId("todo-suggestion-topic");
const add = (page: Page, title: string) => area(page).getByRole("button", { name: `Chọn “${title}” cho hôm nay`, exact: true });
const gone = (page: Page) => page.getByTestId("todo-suggestion-gone");

const boardError = (page: Page) => page.getByTestId("todo-board-error");
const announced = (page: Page, text: string) => page.locator('[aria-live], [role="status"], [role="alert"]').filter({ hasText: text });

// ---- Thao tác và khẳng định ----

async function openBoard(page: Page) {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", /^(ready|empty)$/, T10);
}
/** Các dòng gợi ý (việc gõ tay) trong `scope` đúng là `ids`, theo thứ tự. */
const expectIds = (scope: Page | Locator, ids: number[]) =>
  expect.poll(() => rowsIn(scope).evaluateAll((els) => els.map((el) => el.getAttribute("data-id"))), T10).toEqual(ids.map(String));
async function expectOpen(page: Page, n: number) {
  await expect(toggle(page)).toHaveText(toggleText(n), T10);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(area(page)).toBeVisible();
}
async function expectClosed(page: Page, n: number) {
  await expect(toggle(page)).toHaveText(toggleText(n), T10);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(area(page)).toBeHidden();
}
async function removeInStrip(page: Page, title: string) {
  await itemMore(page, title).click();
  const remove = page.getByTestId("todo-today-remove");
  await expect(remove).not.toHaveAttribute("aria-disabled", "true", T10);
  await remove.click();
}
async function clickTaskMenu(page: Page, title: string, testId: string) {
  await taskMore(page, title).click();
  const button = page.getByTestId(testId);
  await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
  await button.click();
}
/** Như khi tab hiện lại: trang đọc lại bảng ngay. */
const tabShown = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
const pushReady = (harness: Harness) =>
  expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
/** Đi bằng phím Tab từ chỗ đang đứng tới `target`. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible(T10);
  for (let i = 0; i < 15; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

// ---- Lỗi và trễ (page.route) ----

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
/** Chỗ đứng của dải và mọi sticky, sau khi bố cục đứng yên 20 khung hình liền. */
const settledSpots = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const read = () =>
      Array.from(document.querySelectorAll('[data-testid="todo-today"], [data-testid="todo-sticky"]'), (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x + window.scrollX, y: r.y + window.scrollY };
      });
    let last = JSON.stringify(read());
    for (let same = 0, i = 0; same < 20 && i < 300; i++) {
      await new Promise(requestAnimationFrame);
      const now = JSON.stringify(read());
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return read();
  });
async function expectStill(page: Page, before: Array<{ x: number; y: number }>) {
  const after = await settledSpots(page);
  expect(after.length, "số dải và sticky không đổi").toBe(before.length);
  for (const [i, spot] of after.entries()) {
    expect(Math.abs(spot.x - before[i]!.x), `phần tử ${i} đứng yên theo ngang`).toBeLessThanOrEqual(1);
    expect(Math.abs(spot.y - before[i]!.y), `phần tử ${i} đứng yên theo dọc`).toBeLessThanOrEqual(1);
  }
}
/** Khoảng từ đáy dải tới sticky đầu trừ đệm và lề của khu Hôm nay (192) bọc dải: 0 khi không có gì chen giữa. */
const extraGap = (page: Page) =>
  page.evaluate(() => {
    const today = document.querySelector('[data-testid="todo-today"]')!;
    const first = document.querySelector('[data-testid="todo-sticky"]')!;
    const zone = getComputedStyle(today.parentElement!);
    const reserved = parseFloat(getComputedStyle(today).marginBottom) + parseFloat(zone.paddingBottom) + parseFloat(zone.marginBottom);
    return first.getBoundingClientRect().top - today.getBoundingClientRect().bottom - reserved;
  });
const expectNoGap = (page: Page) => expect.poll(async () => Math.abs(await extraGap(page)), T10).toBeLessThanOrEqual(1);
/** `true` khi điểm giữa của `target` không bị thứ khác che. */
const isHit = (target: Locator) =>
  target.evaluate((el) => {
    el.scrollIntoView({ block: "nearest" });
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit !== null && (el === hit || el.contains(hit));
  });
/** Những phần tử (và trang) đang tràn ngang; rỗng = không tràn. */
async function overflowsOf(target: Locator): Promise<string[]> {
  return target.evaluate((el) => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`trang cuộn ngang ${root.scrollWidth} > ${root.clientWidth}`);
    for (const p of [el, ...el.querySelectorAll("*")]) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) out.push(`${p.tagName} cuộn ngang`);
    }
    const box = el.getBoundingClientRect();
    if (box.right > root.clientWidth + 1) out.push("khối vượt mép phải");
    for (const n of el.querySelectorAll("*")) {
      if (n.closest(".sr-only")) continue;
      // Phần chữ nằm trong khối cắt "…" không tính là tràn.
      let clipped = false;
      for (let p = n.parentElement; p && p !== el; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") clipped = true;
      if (clipped) continue;
      const r = n.getBoundingClientRect();
      if (r.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`${n.tagName} "${(n.textContent ?? "").slice(0, 30)}"`);
    }
    return out;
  });
}

test.beforeEach(async ({ harness, page }) => {
  await setVn(harness, DAY1);
  await page.setViewportSize({ width: 1280, height: 800 });
});

// ---- AC-1 ----

test("AC-1 Hai nhóm gợi ý", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const old = await seed(page.request, ["Việc hôm trước"], OTHER, 2);
  await apiChoose(page.request, DAY0, old.ids[0]!);
  await setVn(harness, DAY1);
  // Thứ tự trong sticky ngược thứ tự mong đợi.
  const { ids } = await seed(page.request, [
    "Việc G",
    { title: "Việc F", due: FAR, important: true },
    { title: "Việc E", due: SAT },
    { title: "Việc D", important: true },
    { title: "Việc C", due: FRI, important: true },
    { title: "Việc B", due: DAY1 },
    { title: "Việc A", due: PAST2 },
  ]);
  const [g, f, e, d, c, b, a] = ids as [number, number, number, number, number, number, number];
  await openBoard(page);

  await expectOpen(page, 4);
  await expect(strip(page).getByTestId("todo-suggestions-toggle")).toHaveCount(1);
  await expect(area(page)).toHaveAttribute("aria-label", AREA_LABEL);
  await expect(strip(page).getByTestId("todo-suggestions")).toHaveCount(0);
  await expect(group(page, "soon").getByText(SOON, { exact: true })).toBeVisible();
  await expect(group(page, "important").getByText(IMPORTANT_GROUP, { exact: true })).toBeVisible();
  await expectIds(group(page, "soon"), [a, b, c]);
  await expectIds(group(page, "important"), [d]);
  for (const id of [e, f, g, old.ids[0]!]) await expect(row(page, id)).toHaveCount(0);

  const [empty, suggestions, board] = [await boxOf(page.getByTestId("todo-today-empty")), await boxOf(area(page)), await boxOf(stickies(page).first())];
  expect(suggestions.x, "khu gợi ý bên phải cột việc đã chọn").toBeGreaterThanOrEqual(empty.x + empty.width - 1);
  expect(board.y, "bảng sticky dưới khu gợi ý").toBeGreaterThanOrEqual(suggestions.y + suggestions.height - 1);

  await expect(page.getByTestId("todo-today-empty")).toHaveText(EMPTY_TEXT);
  await expect(page.getByTestId("todo-today-date")).toHaveText("Thứ Ba 01/12");
  await expect(previousItems(page)).toHaveText([/Việc hôm trước/]);
});

test("AC-1 Không việc nào đủ điều kiện thì không chừa chỗ, một nhóm thì không có tiêu đề nhóm kia", async ({ page }) => {
  const { ids } = await seed(page.request, ["Việc thường", { title: "Việc xa hạn", due: FAR }]);
  await openBoard(page);
  await expect(strip(page)).toBeVisible();
  await expect(toggle(page)).toHaveCount(0);
  await expect(area(page)).toHaveCount(0);
  await expectNoGap(page);
  const boardTop = (await boxOf(stickies(page).first())).y;

  await apiImportant(page.request, ids[0]!);
  await page.reload();
  await expectOpen(page, 1);
  await expectIds(group(page, "important"), [ids[0]!]);
  await expect(group(page, "soon")).toHaveCount(0);
  await expect(area(page).getByText(SOON, { exact: true })).toHaveCount(0);

  await apiDue(page.request, ids[0]!, DAY1);
  await page.reload();
  await expectIds(group(page, "soon"), [ids[0]!]);
  await expect(group(page, "important")).toHaveCount(0);
  await expect(area(page).getByText(IMPORTANT_GROUP, { exact: true })).toHaveCount(0);

  await apiDue(page.request, ids[0]!, FAR);
  await page.reload();
  await expect(strip(page)).toBeVisible();
  await expect(toggle(page)).toHaveCount(0);
  await expect(area(page)).toHaveCount(0);
  await expectNoGap(page);
  expect(Math.abs((await boxOf(stickies(page).first())).y - boardTop), "bảng ở đúng độ cao cũ").toBeLessThanOrEqual(1);
});

// ---- AC-2 ----

test("AC-2 Mỗi gợi ý có lý do và chỗ của nó", async ({ page, harness }) => {
  const main = await seed(page.request, [
    { title: "Việc A", due: PAST2 },
    { title: "Việc B", due: DAY1 },
    { title: "Việc C", due: FRI, important: true },
  ]);
  const other = await seed(page.request, ["Việc D", "Việc H", "Việc J"], OTHER, 2);
  const [a, b, c] = main.ids as [number, number, number];
  const [d, h, j] = other.ids as [number, number, number];
  await setVn(harness, "2026-11-19");
  await apiImportant(page.request, d);
  // 23:30 ngày 30/11 giờ VN, rồi 00:30 ngày 01/12 giờ VN.
  await harness.setClock("2026-11-30T16:30:00.000Z");
  await apiImportant(page.request, j);
  await harness.setClock("2026-11-30T17:30:00.000Z");
  await apiImportant(page.request, h);
  await setVn(harness, DAY1);
  await openBoard(page);

  await expectIds(group(page, "important"), [d, j, h]);
  await expect(reason(page, a)).toHaveText("Quá hạn 2 ngày");
  await expect(reason(page, b)).toHaveText("Hạn hôm nay");
  await expect(reason(page, c)).toHaveText(/^\s*Hạn Thứ Sáu 04\/12.*Quan trọng\s*$/);
  await expect(reason(page, d)).toHaveText("Đánh dấu 12 ngày trước");
  await expect(reason(page, j)).toHaveText("Đánh dấu 1 ngày trước");
  await expect(reason(page, h)).toHaveText("Đánh dấu hôm nay");

  for (const [id, title, name] of [[a, "Việc A", STICKY], [d, "Việc D", OTHER]] as const) {
    await expect(row(page, id).getByText(title, { exact: true })).toBeVisible();
    await expect(topic(page, id)).toHaveText(name);
    await expect(topic(page, id)).toHaveAttribute("data-color", (await sticky(page, name).getAttribute("data-color"))!);
  }
});

test("AC-2 Việc con ghi tên việc gốc, hai việc trùng tên phân biệt bằng chủ đề", async ({ page }) => {
  const main = await seed(page.request, [{ title: "Gửi báo cáo", due: PAST1 }, "Cài môi trường"]);
  const other = await seed(page.request, [{ title: "Gửi báo cáo", due: DAY1 }], OTHER, 2);
  const childSticky = await apiOpen(page.request, main.ids[1]!);
  const k = await apiTask(page.request, childSticky, "Cài Node");
  await apiDue(page.request, k, FRI);
  await openBoard(page);

  await expectIds(group(page, "soon"), [main.ids[0]!, other.ids[0]!, k]);
  await expect(topic(page, main.ids[0]!)).toHaveText(STICKY);
  await expect(topic(page, other.ids[0]!)).toHaveText(OTHER);
  await expect(row(page, k).getByText("Cài Node", { exact: true })).toBeVisible();
  await expect(topic(page, k)).toHaveText("Cài môi trường");
  await expect(topic(page, k)).toHaveAttribute("data-color", (await sticky(page).getAttribute("data-color"))!);
});

// ---- AC-3 ----

/** Năm việc quá hạn 5…1 ngày (`late[0]` lâu nhất) và bốn việc có cờ (`flagged[0]` đánh dấu lâu nhất), thứ tự trong sticky xáo trộn. */
async function seedNine(api: APIRequestContext, harness: Harness) {
  const soon = await seed(api, [
    { title: "Quá hạn 3", due: PAST3 },
    { title: "Quá hạn 1", due: PAST1 },
    { title: "Quá hạn 5", due: PAST5 },
    { title: "Quá hạn 2", due: PAST2 },
    { title: "Quá hạn 4", due: PAST4 },
  ]);
  const other = await seed(api, ["Cờ 2", "Cờ 4", "Cờ 1", "Cờ 3"], OTHER, 2);
  const [l3, l1, l5, l2, l4] = soon.ids as [number, number, number, number, number];
  const [f2, f4, f1, f3] = other.ids as [number, number, number, number];
  for (const [id, day] of [[f3, "2026-11-25"], [f1, "2026-11-10"], [f4, "2026-11-28"], [f2, "2026-11-20"]] as const) {
    await setVn(harness, day);
    await apiImportant(api, id);
  }
  await setVn(harness, DAY1);
  return { late: [l5, l4, l3, l2, l1] as const, flagged: [f1, f2, f3, f4] as const };
}

test("AC-3 Thứ tự và mức tối đa", async ({ page, harness }) => {
  const { late, flagged } = await seedNine(page.request, harness);
  await openBoard(page);
  const soon = group(page, "soon");
  const important = group(page, "important");

  await expectOpen(page, 9);
  await expectIds(soon, late.slice(0, 3));
  await expect(count(soon)).toHaveText("3 trên 5");
  await expectIds(important, flagged.slice(0, 3));
  await expect(count(important)).toHaveText("3 trên 4");

  await add(page, "Quá hạn 5").click();
  await expectIds(soon, late.slice(1, 4));
  await expect(count(soon)).toHaveText("3 trên 4");
  await expectOpen(page, 8);

  await add(page, "Quá hạn 4").click();
  await expectIds(soon, late.slice(2, 5));
  await expect(count(soon)).toHaveCount(0);
  await expect(expand(soon)).toHaveCount(0);
  await expect(count(important)).toHaveText("3 trên 4");
});

test("AC-3 Xem cả n hiện đủ nhóm và Thu gọn về ba việc", async ({ page, harness }) => {
  const { late, flagged } = await seedNine(page.request, harness);
  await openBoard(page);
  const soon = group(page, "soon");
  const important = group(page, "important");

  await expect(expand(soon)).toHaveText("Xem cả 5");
  await expect(expand(soon)).toHaveAttribute("aria-expanded", "false");
  await expand(soon).click();
  await expectIds(soon, [...late]);
  await expect(expand(soon)).toHaveText("Thu gọn");
  await expect(expand(soon)).toHaveAttribute("aria-expanded", "true");
  await expect(expand(soon)).toBeFocused();
  await expectIds(important, flagged.slice(0, 3));
  await expect(expand(important)).toHaveText("Xem cả 4");
  await expect(count(important)).toHaveText("3 trên 4");

  await add(page, "Quá hạn 5").click();
  await expectIds(soon, late.slice(1));
  await expect(expand(soon)).toHaveText("Thu gọn");
  await expand(soon).click();
  await expectIds(soon, late.slice(1, 4));

  await expand(soon).click();
  await expectIds(soon, late.slice(1));
  await expect.poll(() => todayIds(page.request), T10).toEqual([late[0]]);
  await page.reload();
  await expectIds(soon, late.slice(1, 4));
  await expect(expand(soon)).toHaveText("Xem cả 4");
});

test("AC-3 Cùng hạn thì việc có cờ đứng trước, rồi theo thứ tự bảng", async ({ page }) => {
  const { ids } = await seed(page.request, [
    { title: "Không cờ trước", due: DAY1 },
    { title: "Có cờ", due: DAY1, important: true },
    { title: "Không cờ sau", due: DAY1 },
  ]);
  const [x, y, z] = ids as [number, number, number];
  await openBoard(page);
  await expectIds(group(page, "soon"), [y, x, z]);
});

// ---- AC-4 ----

test("AC-4 Việc không gợi ý", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const { ids } = await seed(page.request, [
    { title: "Hôm trước", due: PAST3 },
    { title: "Đã xong", due: PAST3 },
    { title: "Đang ở Hôm nay", due: PAST3 },
    { title: "Còn lại", due: PAST1 },
    "Hôm nay 2",
    "Hôm nay 3",
  ]);
  const [old, done, chosen, left, t2, t3] = ids as [number, number, number, number, number, number];
  await apiChoose(page.request, DAY0, old);
  await setVn(harness, DAY1);
  await apiSetDone(page.request, done);
  for (const id of [chosen, t2, t3]) await apiChoose(page.request, DAY1, id);
  await openBoard(page);
  // Dải đủ 3 mục: danh sách hôm trước gập; khu gợi ý vẫn mở (192 AC-16, chỉ gập khi người dùng bấm).
  await expect(previous(page)).toBeVisible();
  await expect(previousItems(page)).toHaveCount(0);
  await expectOpen(page, 1);
  await expectIds(page, [left]);

  await page.getByTestId("todo-today-previous-toggle").click();
  await expect(previousItems(page)).toHaveCount(1);
  await expectIds(page, [left]);
});

test("AC-4 Việc gốc nhường việc con", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const roots = await seed(page.request, ["P1", "P2", "P3", "P4", "P5", "P6", "P7"].map((title) => ({ title, due: PAST1 })));
  const [p1, p2, p3, p4, p5, p6, p7] = roots.ids as [number, number, number, number, number, number, number];
  const childOf = async (parent: number, title: string) => apiTask(page.request, await apiOpen(page.request, parent), title);
  const k1 = await childOf(p1, "K1");
  await childOf(p2, "K2");
  const k3 = await childOf(p3, "K3");
  const k4 = await childOf(p4, "K4");
  const k5 = await childOf(p5, "K5");
  const m5 = await childOf(k5, "M5");
  const k6 = await childOf(p6, "K6");
  const k7 = await childOf(p7, "K7");
  await apiDue(page.request, k1, DAY1);
  await apiDue(page.request, k4, DAY1);
  await apiDue(page.request, m5, DAY1);
  await apiDue(page.request, k7, DAY1);
  await apiChoose(page.request, DAY0, k6);
  await setVn(harness, DAY1);
  await apiChoose(page.request, DAY1, k3);
  await apiChoose(page.request, DAY1, p7);
  await apiSetDone(page.request, k4);
  await openBoard(page);

  // Còn: K1 (thay P1), P2 (K2 không cờ không hạn), P4 (K4 đã xong), M5 (thay P5), K7 (P7 đã ở Hôm nay).
  await expectOpen(page, 5);
  const soon = group(page, "soon");
  await expand(soon).click();
  await expect(rowsIn(soon)).toHaveCount(5, T10);
  for (const id of [k1, p2, p4, m5, k7]) await expect(row(page, id)).toHaveCount(1);
  for (const id of [p1, p3, k3, p5, k5, p6, k6]) await expect(row(page, id)).toHaveCount(0);
  await expect(topic(page, k1)).toHaveText("P1");
});

// ---- AC-5 ----

/** A, B ở "Sắp tới hạn" (A thêm cờ), D ở "Quan trọng, chưa có hạn". */
async function seedChoose(api: APIRequestContext) {
  const { ids } = await seed(api, [{ title: "Việc A", due: PAST2, important: true }, { title: "Việc B", due: DAY1 }, { title: "Việc D", important: true }]);
  return ids as [number, number, number];
}

test("AC-5 Chọn bằng một lần bấm", async ({ page }) => {
  const [a, b, d] = await seedChoose(page.request);
  await openBoard(page);
  await expect(add(page, "Việc A")).toHaveText("Chọn");

  await add(page, "Việc A").click();
  await expect(items(page)).toHaveText([/Việc A/]);
  await expect(item(page, "Việc A").getByTestId("todo-today-rank")).toContainText("1");
  await expect(item(page, "Việc A").getByTestId("todo-today-important")).toHaveText("Quan trọng");
  await expect(item(page, "Việc A").getByTestId("todo-today-due")).toHaveText("Quá hạn 2 ngày");
  await expect(row(page, a)).toHaveCount(0);
  await expect(gone(page)).toHaveCount(0);
  await expect(mark(page, "Việc A")).toContainText("1");
  await expect(announced(page, addedNotice("Việc A", 1, 1))).toHaveCount(1);
  await expect(add(page, "Việc B")).toBeFocused();
  await expectOpen(page, 2);

  await expect.poll(() => todayIds(page.request), T10).toEqual([a]);
  await page.reload();
  await expect(items(page)).toHaveText([/Việc A/]);
  await expect(mark(page, "Việc A")).toContainText("1");
  await expectIds(group(page, "soon"), [b]);
  await expectIds(group(page, "important"), [d]);

  await removeInStrip(page, "Việc A");
  await expect(items(page)).toHaveCount(0);
  await expectIds(group(page, "soon"), [a, b]);
  await expectOpen(page, 3);
});

test("AC-5 Chọn chỉ bằng bàn phím, focus đi theo việc kế rồi tới dải", async ({ page }) => {
  const [a, b, d] = await seedChoose(page.request);
  await openBoard(page);
  await toggle(page).focus();
  await tabTo(page, add(page, "Việc A"));

  await page.keyboard.press("Enter");
  await expect(items(page)).toHaveText([/Việc A/]);
  await expect(add(page, "Việc B")).toBeFocused();
  await expect(add(page, "Việc B")).not.toHaveAttribute("aria-disabled", "true", T10);

  // Hết nhóm "Sắp tới hạn": sang việc của nhóm kia.
  await page.keyboard.press("Enter");
  await expect(items(page)).toHaveText([/Việc A/, /Việc B/]);
  await expect(add(page, "Việc D")).toBeFocused();
  await expect(add(page, "Việc D")).not.toHaveAttribute("aria-disabled", "true", T10);

  // Hết gợi ý: ⋯ của việc vừa chọn trong dải.
  await page.keyboard.press("Enter");
  await expect(items(page)).toHaveCount(3);
  await expect(itemMore(page, "Việc D")).toBeFocused(T10);
  await expect.poll(() => todayIds(page.request), T10).toEqual([a, b, d]);
});

// ---- AC-6 ----

test("AC-6 Gập và mở", async ({ page, harness }) => {
  const titles = Array.from({ length: 8 }, (_, i) => `Việc ${i + 1}`);
  const { ids } = await seed(page.request, titles.map((title) => ({ title, due: DAY1 })));
  await apiChoose(page.request, DAY1, ids[0]!);
  await apiChoose(page.request, DAY1, ids[1]!);
  await apiSetDone(page.request, ids[0]!);
  await openBoard(page);
  await expectOpen(page, 6);

  await add(page, "Việc 3").click();
  await expect(items(page)).toHaveCount(3);
  // (192) Đủ ba việc không tự gập.
  await expectOpen(page, 5);
  // Khu còn mở nên focus sang "Chọn" của gợi ý kế tiếp, như khi chọn hai việc đầu.
  await expect(add(page, "Việc 4")).toBeFocused(T10);

  await toggle(page).click();
  await expectClosed(page, 5);
  await toggle(page).click();
  await expectOpen(page, 5);
  await expect(toggle(page)).toBeFocused();
  await add(page, "Việc 4").click();
  await expect(items(page)).toHaveCount(4);
  await expectOpen(page, 4);

  await toggle(page).click();
  await expectClosed(page, 4);
  await removeInStrip(page, "Việc 4");
  await expect(items(page)).toHaveCount(3);
  await removeInStrip(page, "Việc 3");
  await expect(items(page)).toHaveCount(2);
  await expectClosed(page, 6);

  await expect.poll(() => todayIds(page.request), T10).toEqual([ids[0], ids[1]]);
  await page.reload();
  await expectOpen(page, 6);

  // Sang ngày mới thì lựa chọn gập mất.
  await toggle(page).click();
  await expectClosed(page, 6);
  await setVn(harness, DAY2);
  await tabShown(page);
  await expect(page.getByTestId("todo-today-date")).toHaveText("Thứ Tư 02/12", T10);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true", T10);
  await expect(area(page)).toBeVisible();

  // Tải lại thì lựa chọn gập mất: về mặc định mở, kể cả khi dải đủ ba việc (192).
  for (const id of ids.slice(2, 5)) await apiChoose(page.request, DAY2, id);
  await page.reload();
  await expect(items(page)).toHaveCount(3);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await toggle(page).click();
  await expect(area(page)).toBeHidden();
  await page.reload();
  await expect(items(page)).toHaveCount(3);
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
  await expect(area(page)).toBeVisible();
});

test("AC-6 Khung nhìn dưới 900px thì mặc định gập", async ({ page }) => {
  await seed(page.request, [{ title: "Việc A", due: DAY1 }]);
  await page.setViewportSize({ width: 900, height: 800 });
  await openBoard(page);
  await expectOpen(page, 1);
  for (const width of [899, 720, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await page.reload();
    await expectClosed(page, 1);
    await toggle(page).click();
    await expectOpen(page, 1);
    await expect(add(page, "Việc A")).toBeVisible();
  }
});

// ---- AC-7 ----

for (const mode of [
  { label: "đánh dấu Quan trọng", act: (page: Page) => clickTaskMenu(page, "Việc B", "todo-task-set-important") },
  {
    label: "đặt hạn hôm nay",
    act: async (page: Page) => {
      await clickTaskMenu(page, "Việc B", "todo-task-set-due");
      const input = page.getByTestId("todo-task-due-input");
      await input.fill(DAY1);
      await input.press("Enter");
      await expect(input).toHaveCount(0, T10);
    },
  },
]) {
  test(`AC-7 Bảng không nhảy khi việc đầu tiên đủ điều kiện (${mode.label})`, async ({ page }) => {
    const { ids } = await seed(page.request, ["Việc A", "Việc B"]);
    await seed(page.request, ["Việc C"], OTHER, 2);
    await openBoard(page);
    await expect(strip(page)).toBeVisible();
    await expect(toggle(page)).toHaveCount(0);
    const before = await settledSpots(page);

    await mode.act(page);
    await expectClosed(page, 1);
    await expectStill(page, before);

    await page.keyboard.press("Escape");
    await toggle(page).click();
    await expectOpen(page, 1);
    await expectIds(page, [ids[1]!]);
  });
}

/** Khu đang mở có A, B (A đứng trên); C chưa đủ điều kiện. */
async function openWithTwo(page: Page, harness: Harness) {
  const { ids } = await seed(page.request, [{ title: "Việc A", due: PAST2 }, { title: "Việc B", due: DAY1 }, "Việc C"]);
  await seed(page.request, ["Việc khác"], OTHER, 2);
  await openBoard(page);
  await pushReady(harness);
  await expectOpen(page, 2);
  await expectIds(page, [ids[0]!, ids[1]!]);
  return ids as [number, number, number];
}

for (const mode of [
  {
    label: "tick",
    act: (page: Page) => tick(page, "Việc A").click(),
    undo: (page: Page) => tick(page, "Việc A").click(),
  },
  {
    label: "xoá rồi hoàn tác",
    act: (page: Page) => clickTaskMenu(page, "Việc A", "todo-task-delete"),
    undo: (page: Page) => page.getByTestId("todo-undo-action").click(),
  },
  {
    label: "bỏ hạn",
    act: async (page: Page) => {
      await clickTaskMenu(page, "Việc A", "todo-task-set-due");
      await page.getByTestId("todo-task-due-clear").click();
    },
    undo: async (page: Page, id: number) => {
      await apiDue(page.request, id, PAST2);
      await tabShown(page);
    },
  },
  {
    label: "tick ở tab khác",
    act: (page: Page, id: number) => apiSetDone(page.request, id),
    undo: (page: Page, id: number) => apiSetDone(page.request, id, false),
  },
]) {
  test(`AC-7 Việc thôi đủ điều kiện thì giữ chỗ, bảng đứng yên (${mode.label})`, async ({ page, harness }) => {
    const [a, b] = await openWithTwo(page, harness);
    const before = await settledSpots(page);
    const [rowA, rowB] = [await boxOf(row(page, a)), await boxOf(row(page, b))];

    await mode.act(page, a);
    await expect(gone(page)).toHaveText(GONE, T10);
    await expect(toggle(page)).toHaveText(toggleText(1));
    await expect(row(page, a)).toHaveCount(0);
    await expect(area(page).getByText("Việc A", { exact: true })).toHaveCount(0);
    await expect(add(page, "Việc A")).toHaveCount(0);
    const holder = await boxOf(gone(page));
    expect(Math.abs(holder.height - rowA.height), "dòng giữ chỗ cao bằng dòng cũ").toBeLessThanOrEqual(1);
    expect(Math.abs(holder.y - rowA.y)).toBeLessThanOrEqual(1);
    expect(Math.abs((await boxOf(row(page, b))).y - rowB.y)).toBeLessThanOrEqual(1);
    await expectStill(page, before);

    await mode.undo(page, a);
    await expect(row(page, a)).toHaveCount(1, T10);
    await expect(gone(page)).toHaveCount(0);
    await expectIds(page, [a, b]);
    await expect(toggle(page)).toHaveText(toggleText(2));
    expect(Math.abs((await boxOf(row(page, a))).y - rowA.y), "A hiện lại đúng chỗ cũ").toBeLessThanOrEqual(1);
    await expectStill(page, before);
  });
}

test("AC-7 Đang gửi lần tick thì dòng đã giữ chỗ", async ({ page, harness }) => {
  const [a] = await openWithTwo(page, harness);
  const before = await settledSpots(page);
  const held = await hold(page, DONE_API);
  await tick(page, "Việc A").click();
  await expect.poll(() => held.length, T10).toBe(1);
  await expect(gone(page)).toHaveText(GONE);
  await expect(row(page, a)).toHaveCount(0);
  await expect(toggle(page)).toHaveText(toggleText(1));
  await expectStill(page, before);
  await held[0]!.continue();
});

test("AC-7 Việc mới đủ điều kiện chỉ vào danh sách ở lần sắp lại kế tiếp", async ({ page, harness }) => {
  const [a, b, c] = await openWithTwo(page, harness);
  const before = await settledSpots(page);

  await clickTaskMenu(page, "Việc C", "todo-task-set-important");
  await expect(toggle(page)).toHaveText(toggleText(3), T10);
  await expectIds(page, [a, b]);
  await expect(group(page, "important")).toHaveCount(0);
  await expectStill(page, before);

  await page.keyboard.press("Escape");
  await toggle(page).click();
  await expectClosed(page, 3);
  await toggle(page).click();
  await expectIds(group(page, "important"), [c]);
});

for (const mode of [
  { label: "dải đổi mục", act: async (page: Page) => add(page, "Việc B").click(), left: false },
  {
    label: "khu được mở lại",
    act: async (page: Page) => {
      await toggle(page).click();
      await expect(area(page)).toBeHidden();
      await toggle(page).click();
    },
    left: true,
  },
  { label: "tải lại trang", act: async (page: Page) => void (await page.reload()), left: true },
  {
    label: "sang ngày mới",
    act: async (page: Page, harness: Harness) => {
      await setVn(harness, DAY2);
      await tabShown(page);
    },
    left: true,
  },
]) {
  test(`AC-7 Sắp lại đủ, không còn dòng giữ chỗ (${mode.label})`, async ({ page, harness }) => {
    const [a, b] = await openWithTwo(page, harness);
    await tick(page, "Việc A").click();
    await expect(gone(page)).toHaveCount(1, T10);
    await expect(task(page, "Việc A")).toHaveAttribute("data-state", "done");
    await expect.poll(async () => (await apiBoard(page.request)).stickies.flatMap((s) => s.tasks).find((t) => t.id === a)!.doneAt, T10).not.toBeNull();

    await mode.act(page, harness);
    await expect(gone(page)).toHaveCount(0, T10);
    await expect(row(page, a)).toHaveCount(0);
    await expectIds(page, mode.left ? [b] : []);
  });
}

test("AC-7 Chỉ còn dòng giữ chỗ thì nút ghi Gợi ý (0), gập thì mất nút", async ({ page, harness }) => {
  await openWithTwo(page, harness);
  await tick(page, "Việc A").click();
  await tick(page, "Việc B").click();
  await expect(gone(page)).toHaveCount(2, T10);
  await expectOpen(page, 0);
  await toggle(page).click();
  await expect(toggle(page)).toHaveCount(0, T10);
  await expect(area(page)).toBeHidden();
});

test("AC-7 Nút Chọn đang giữ focus thành dòng giữ chỗ thì focus sang Chọn kế", async ({ page, harness }) => {
  const [a] = await openWithTwo(page, harness);
  await add(page, "Việc A").focus();
  await apiSetDone(page.request, a);
  await expect(gone(page)).toHaveCount(1, T10);
  await expect(add(page, "Việc B")).toBeFocused();
});

// ---- AC-8 ----

test("AC-8 Server chậm thì việc vào dải ngay, mọi nút báo bận", async ({ page, harness }) => {
  await setVn(harness, DAY0);
  const main = await seed(page.request, ["Cũ 1", "Đã chọn", { title: "Việc A", due: PAST2 }, { title: "Việc B", due: DAY1 }, { title: "Việc D", important: true }]);
  const [old, chosen, a] = main.ids as [number, number, number, number, number];
  await apiChoose(page.request, DAY0, old);
  await setVn(harness, DAY1);
  await apiChoose(page.request, DAY1, chosen);
  await openBoard(page);
  await expectOpen(page, 3);
  let puts = 0;
  page.on("request", (r) => {
    if (r.method() === "PUT") puts++;
  });
  const held = await hold(page, TODAY_ITEM_API);

  await add(page, "Việc A").click();
  await expect(items(page)).toHaveText([/Đã chọn/, /Việc A/]);
  await expect.poll(() => held.length, T10).toBe(1);
  const busyIgnores = async (button: Locator) => {
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toBeFocused();
  };
  await busyIgnores(add(page, "Việc B"));
  await busyIgnores(add(page, "Việc D"));
  await busyIgnores(rechoose(page, "Cũ 1"));
  await itemMore(page, "Đã chọn").click();
  await busyIgnores(page.getByTestId("todo-today-down"));
  await busyIgnores(page.getByTestId("todo-today-remove"));
  await itemMore(page, "Việc A").click();
  await busyIgnores(page.getByTestId("todo-today-up"));
  await taskMore(page, "Việc B").click();
  await busyIgnores(page.getByTestId("todo-task-today"));
  await busyIgnores(page.getByTestId("todo-task-up"));
  await expect(items(page)).toHaveCount(2);
  expect(puts).toBe(1);

  await held[0]!.continue();
  await expect(add(page, "Việc B")).not.toHaveAttribute("aria-disabled", "true", T10);
  await expect.poll(() => todayIds(page.request), T10).toEqual([chosen, a]);
});

/** Ba việc quá hạn, A đứng giữa. */
async function openThree(page: Page) {
  const { ids } = await seed(page.request, [{ title: "Việc X", due: PAST3 }, { title: "Việc A", due: PAST2 }, { title: "Việc B", due: PAST1 }]);
  await openBoard(page);
  await expectIds(page, ids);
  return ids;
}

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  test(`AC-8 Lệnh lỗi thì việc trở lại chỗ cũ (${mode.label})`, async ({ page }) => {
    if (mode.timeout) await page.clock.install();
    const ids = await openThree(page);
    await on(page, BOARD_API, "GET", dropRequest);
    const held: Route[] = [];
    await on(page, TODAY_ITEM_API, "PUT", async (route) => {
      if (mode.fail) await mode.fail(route);
      else held.push(route);
    });

    await add(page, "Việc A").click();
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await expect(items(page)).toHaveCount(1);
      await page.clock.fastForward(16_000);
    }
    await expect(boardError(page)).toContainText(ERR_TODAY, T15);
    await expect(items(page)).toHaveCount(0);
    await expectIds(page, ids);
    await expect(gone(page)).toHaveCount(0);
    await expect(add(page, "Việc A")).toBeFocused(T10);
    for (const route of held) await route.abort("connectionfailed").catch(() => undefined);
  });
}

test("AC-8 Lệnh lỗi không giật focus khi người dùng đã sang chỗ khác", async ({ page }) => {
  const ids = await openThree(page);
  const held = await hold(page, TODAY_ITEM_API);
  await add(page, "Việc A").click();
  await expect.poll(() => held.length, T10).toBe(1);
  await quickAdd(page).focus();
  await respond500(held[0]!);
  await expect(boardError(page)).toContainText(ERR_TODAY, T15);
  await expectIds(page, ids);
  await expect(quickAdd(page)).toBeFocused();
});

test("AC-8 Dải đã có 20 mục thì báo trần, dải và số trong nút về như trước", async ({ page }) => {
  const { ids } = await seed(page.request, Array.from({ length: 20 }, (_, i) => `Đã chọn ${i + 1}`));
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  const left = await seed(page.request, [{ title: "Việc A", due: DAY1 }], OTHER, 2);
  await openBoard(page);
  await expect(items(page)).toHaveCount(20, T10);
  await expectOpen(page, 1);

  await add(page, "Việc A").click();
  await expect(boardError(page)).toContainText(ERR_LIMIT, T10);
  await expect(items(page)).toHaveCount(20);
  await expect(item(page, "Việc A")).toHaveCount(0);
  await expect(toggle(page)).toHaveText(toggleText(1));
  await expectIds(page, left.ids);
});

test("AC-8 Việc vừa bị xoá ở tab khác", async ({ page }) => {
  const ids = await openThree(page);
  await blindUntilWrite(page);
  await apiDeleteTask(page.request, ids[1]!);

  await add(page, "Việc A").click();
  await expect(boardError(page)).toContainText(ERR_TASK_GONE, T10);
  await expect(items(page)).toHaveCount(0);
  await expect(row(page, ids[1]!)).toHaveCount(0, T10);
  await expect(area(page).getByText("Việc A", { exact: true })).toHaveCount(0);
});

// ---- AC-9 ----

test("AC-9 Chọn ở tab này thì tab kia hết gợi ý việc đó", async ({ page, context, harness }) => {
  const { ids } = await seed(page.request, [{ title: "Việc A", due: PAST2 }, { title: "Việc B", due: DAY1 }]);
  await openBoard(page);
  await expectIds(page, ids);
  const second = await context.newPage();
  await second.setViewportSize({ width: 1280, height: 800 });
  await openBoard(second);
  await expectIds(second, ids);
  await pushReady(harness);
  let loads = 0;
  second.on("load", () => void loads++);

  await page.bringToFront();
  await add(page, "Việc A").click();
  await expect(row(second, ids[0]!)).toHaveCount(0, T10);
  await expect(items(second)).toHaveText([/Việc A/]);
  await expectIds(second, [ids[1]!]);
  expect(loads).toBe(0);
});

/** 23:50 ngày 01/12: A đang ở Hôm nay (quá hạn), B hạn 05/12, C quá hạn; trang đang mở. */
async function openBeforeMidnight(page: Page, harness: Harness) {
  await setVn(harness, DAY1, "23:50");
  const { ids } = await seed(page.request, [{ title: "Việc A", due: PAST2 }, { title: "Việc B", due: SAT }, { title: "Việc C", due: PAST1 }]);
  const [a, b, c] = ids as [number, number, number];
  await apiChoose(page.request, DAY1, a);
  await openBoard(page);
  await expectIds(page, [c]);
  return [a, b, c] as const;
}

test("AC-9 Sang ngày mới thì gợi ý theo ngày mới", async ({ page, harness }) => {
  const [a, b, c] = await openBeforeMidnight(page, harness);
  await setVn(harness, DAY2, "00:01");
  await tabShown(page);
  await expect(page.getByTestId("todo-today-date")).toHaveText("Thứ Tư 02/12", T10);
  await expectIds(group(page, "soon"), [c, b]);
  await expect(previousItems(page)).toHaveText([/Việc A/]);
  await expect(row(page, a)).toHaveCount(0);
});

test("AC-9 Bấm Chọn trước lần đọc lại thì không ghi gì", async ({ page, harness }) => {
  const [, b, c] = await openBeforeMidnight(page, harness);
  await blindUntilWrite(page);
  await setVn(harness, DAY2, "00:01");

  await add(page, "Việc C").click();
  await expect(boardError(page)).toContainText(ERR_NEW_DAY, T10);
  await expect(page.getByTestId("todo-today-date")).toHaveText("Thứ Tư 02/12", T10);
  await expect(items(page)).toHaveCount(0);
  expect(await todayIds(page.request)).toEqual([]);
  await expectIds(group(page, "soon"), [c, b]);
});

test.describe("trình duyệt đặt múi giờ khác", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("AC-9 Gợi ý và lý do theo ngày của server", async ({ page, harness }) => {
    const { ids } = await seed(page.request, [{ title: "Việc B", due: SAT }, { title: "Việc D", important: true }]);
    // Trình duyệt còn ở ngày 01/12, server đã sang 02/12.
    await setVn(harness, DAY2, "00:30");
    await openBoard(page);
    await expectIds(group(page, "soon"), [ids[0]!]);
    await expect(reason(page, ids[0]!)).toHaveText("Hạn Thứ Bảy 05/12");
    await expect(reason(page, ids[1]!)).toHaveText("Đánh dấu 1 ngày trước");
  });
});

// ---- AC-10 ----

const LONG = "x".repeat(200);
const LONG2 = "y".repeat(200);
const JAPANESE = "来週の定例会議の資料を準備して、関係者全員に共有してから議事録のひな形を作成する";
const WITH_LINK = "Xem http://host-noi-bo:8080/trang/rat/dai/de/kiem/tra/viec/cat/chu trước khi họp";
const LONG_TOPIC = "Chủ đề rất dài để kiểm tra nhãn trong khu gợi ý".slice(0, 40).padEnd(40, "z");
const WIDTHS = [1280, 720, 375] as const;

test("AC-10 Màn hẹp, tên dài", async ({ page }) => {
  const { ids } = await seed(
    page.request,
    [{ title: LONG, due: PAST2, important: true }, { title: JAPANESE, due: PAST1, important: true }, { title: WITH_LINK, due: FRI, important: true }, { title: LONG2, important: true }],
    LONG_TOPIC,
  );
  const titles = [LONG, JAPANESE, WITH_LINK, LONG2];
  for (const width of [1280, 900, 899, 720, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await openBoard(page);
    await expect(toggle(page)).toHaveText(toggleText(4), T10);
    if (width < 900) await toggle(page).click();
    await expectOpen(page, 4);
    await expect(rowsIn(page)).toHaveCount(4);
    await expect.poll(() => overflowsOf(area(page)), { ...T10, message: `rộng ${width}` }).toEqual([]);

    for (const [i, id] of ids.entries()) {
      const title = row(page, id).getByTitle(titles[i]!, { exact: true });
      await expect(title).toHaveCount(1);
      const why = reason(page, id);
      await expect(why).toBeVisible();
      expect(await why.evaluate((el) => el.scrollWidth - el.clientWidth), `lý do không bị cắt ở ${width}`).toBeLessThanOrEqual(1);
      await expect.poll(() => isHit(why), T10).toBe(true);
      const button = add(page, titles[i]!);
      await expect(button).toBeVisible();
      await expect.poll(() => isHit(button), T10).toBe(true);
      if (titles[i] === LONG || titles[i] === LONG2) {
        const cut = await title.evaluate((el) => ({ ellipsis: getComputedStyle(el).textOverflow, hidden: el.scrollWidth > el.clientWidth }));
        expect(cut, `tên dài cắt bằng "…" ở ${width}`).toEqual({ ellipsis: "ellipsis", hidden: true });
      }
    }

    const [soon, important] = [await boxOf(group(page, "soon")), await boxOf(group(page, "important"))];
    expect(important.y, `"Sắp tới hạn" ở trên ở ${width}`).toBeGreaterThanOrEqual(soon.y + soon.height - 1);
  }
});

test("AC-10 Nút Gợi ý không làm tiêu đề dải cao thêm", async ({ page }) => {
  const { ids } = await seed(page.request, ["Việc A"]);
  const plain: number[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await openBoard(page);
    await expect(toggle(page)).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    plain.push((await boxOf(strip(page))).height);
  }
  await apiDue(page.request, ids[0]!, DAY1);
  for (const [i, width] of WIDTHS.entries()) {
    await page.setViewportSize({ width, height: 800 });
    await openBoard(page);
    await expect(toggle(page)).toHaveText(toggleText(1), T10);
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(async () => Math.abs((await boxOf(strip(page))).height - plain[i]!), { ...T10, message: `rộng ${width}` }).toBeLessThanOrEqual(1);
    // Nút đứng cùng hàng với ngày.
    const [date, button] = [await boxOf(page.getByTestId("todo-today-date")), await boxOf(toggle(page))];
    expect(Math.abs(button.y + button.height / 2 - (date.y + date.height / 2)), `cùng hàng ở ${width}`).toBeLessThan(date.height / 2);
  }
});
