// @story: 162
// Menu ⋯ dạng dropdown có biểu tượng, thêm "Lên đầu" (AC-1 … AC-10).
// "Đứng yên" = vị trí, cỡ trên màn và chỗ cuộn không đổi quá 1px. Menu nổi = phần tử `[popover]` đang mở, chứa hàng nút `…-action-row`.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const PLACE_API = "**/api/todo/tasks/*/place";

const TOPIC = "setup mac";
const OTHER = "Dự án";
const THIRD = "Học tiếng Nhật";
const LONG_VI = "Dự án nội bộ của phòng hành chính quý 4";
const LONG_JA = "社内プロジェクトの環境構築手順まとめ";
const P = "cài môi trường dự án";
const A = "việc A";
const B = "việc B";
const C = "việc C";
const D = "việc D";
const DAY1 = "2026-12-01";

const ADD_TODAY = "Đưa vào Hôm nay";
const REMOVE_TODAY = "Bỏ khỏi Hôm nay";
const ADD_PLAN = "Đưa vào Thứ Tư 02/12";
const MARK_DOING = "Đánh dấu Đang làm";
const OPEN_CHILD = "Mở sticky con";
const MARK_IMPORTANT = "Đánh dấu Quan trọng";
const SET_DUE = "Đặt hạn";
const RENAME = "Sửa tên";
const TOP = "Lên đầu";
const UP = "Lên";
const DOWN = "Xuống";
const DELETE = "Xoá";
const MOVE = "Chuyển";
const EDIT_STICKY = "Đổi tên, màu";
const STICKY_UP = "Lên trước";
const STICKY_DOWN = "Xuống sau";
const DELETE_STICKY = "Xoá sticky";
const FREE_MOVES = ["Dời trái", "Dời phải", "Dời lên", "Dời xuống"];
const ERR_PLACE_CHANGED = "Bảng vừa đổi ở nơi khác. Hãy thử lại.";
const atPosition = (name: string, at: number, of: number) => `${name}: vị trí ${at} trên ${of}`;
/** Thứ tự Tab trong menu ⋯ của việc chưa xong, không ở đầu (testid `todo-task-…`). */
const TASK_MENU_ORDER = ["today", "plan", "set-doing", "open-child", "set-important", "set-due", "rename", "top", "up", "down", "delete", "move-target"];
/** Số lần Tab từ ⋯ tới mục `id`. */
const tabsTo = (id: string) => TASK_MENU_ORDER.indexOf(id) + 1;

// ---- Dữ liệu "Given" qua API thật của app fake ----

let keySeq = 0;
const clientKey = () => (Date.now().toString(16) + (++keySeq).toString(16).padStart(8, "0")).padStart(32, "0");

const setVn = (harness: Harness, day: string) => harness.setClock(new Date(`${day}T10:00:00+07:00`).toISOString());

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
async function seed(api: APIRequestContext, name: string, titles: string[] = [], color = 1) {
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
async function seedChild(api: APIRequestContext, taskId: number, titles: string[] = []) {
  const stickyId = await apiOpen(api, taskId);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}
async function apiPut(api: APIRequestContext, path: string, data: object) {
  const res = await api.put(path, { data });
  expect(res.ok(), `PUT ${path}: ${res.status()}`).toBe(true);
}
const apiSetDone = (api: APIRequestContext, taskId: number) => apiPut(api, `/api/todo/tasks/${taskId}/done`, { done: true });
const apiDeleteTask = (api: APIRequestContext, taskId: number, deleted = true) => apiPut(api, `/api/todo/tasks/${taskId}/deleted`, { deleted });
const apiPlace = (api: APIRequestContext, taskId: number, stickyId: number, beforeId: number | null) =>
  apiPut(api, `/api/todo/tasks/${taskId}/place`, { stickyId, beforeId });
async function apiRename(api: APIRequestContext, taskId: number, title: string) {
  const res = await api.patch(`/api/todo/tasks/${taskId}`, { data: { title } });
  expect(res.ok(), `đổi tên việc ${taskId}: ${res.status()}`).toBe(true);
}
const apiChoose = (api: APIRequestContext, day: string, taskId: number) =>
  apiPut(api, "/api/todo/today/item", { day, item: { kind: "task", id: taskId }, chosen: true });
const apiFree = (api: APIRequestContext, spots: Array<[number, number, number]>) =>
  apiPut(api, "/api/todo/layout", { layout: "free", spots: spots.map(([stickyId, x, y]) => ({ stickyId, x, y })) });
async function apiTitles(api: APIRequestContext): Promise<string[]> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return ((await res.json()) as { stickies: Array<{ tasks: Array<{ title: string }> }> }).stickies.flatMap((s) => s.tasks.map((t) => t.title));
}
const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${String(i + 1).padStart(2, "0")}`);

// ---- Locator ----

const todoPage = (page: Page) => page.getByTestId("todo-page");
const board = (page: Page) => page.getByTestId("todo-board");
const stickies = (page: Page) => page.getByTestId("todo-sticky");
const topic = (page: Page, name: string = TOPIC) =>
  page
    .locator('[data-testid="todo-sticky"]:not([data-parent-task])')
    .filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
const child = (page: Page, taskId: number) => page.locator(`[data-testid="todo-sticky"][data-parent-task="${taskId}"]`);
const quickAdd = (scope: Locator) => scope.getByTestId("todo-quick-add");
const tasks = (page: Page) => page.getByTestId("todo-task");
const task = (page: Page, title: string) => tasks(page).filter({ has: page.getByText(title, { exact: true }) });
const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const stickyMore = (scope: Locator) => scope.getByTestId("todo-sticky-actions");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) =>
  items(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])')) });
const itemMore = (page: Page, title: string) => item(page, title).getByTestId("todo-today-actions");
const taskMenu = (page: Page) => page.getByTestId("todo-task-action-row");
const stickyMenu = (page: Page) => page.getByTestId("todo-sticky-action-row");
const itemMenu = (page: Page) => page.getByTestId("todo-today-action-row");
const openPopovers = (page: Page) => page.locator("[popover]:popover-open");
const boardError = (page: Page) => page.getByTestId("todo-board-error");

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inOrder = (titles: string[]) => titles.map((t) => new RegExp(escapeRe(t)));
async function expectTitles(scope: Locator, titles: string[]) {
  await expect(scope.getByTestId("todo-task")).toHaveText(inOrder(titles), T10);
}

async function openBoard(page: Page, layout: "grid" | "free" = "grid") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-layout", layout, T10);
}

// ---- Đo trên màn ----

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const boxOf = async (target: Locator): Promise<Box> => {
  await expect(target).toBeVisible(T10);
  return (await target.boundingBox())!;
};
const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** Hai hình đè lên nhau quá 1px ở cả hai chiều. */
const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
const same = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1 && Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1;
/** `true` khi điểm giữa của `target` không bị thứ khác che. */
const isHit = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit !== null && (el === hit || el.contains(hit));
  });
const expectHit = async (target: Locator) => {
  await expect(target).toBeVisible(T10);
  await expect.poll(() => isHit(target), T10).toBe(true);
};
/** Bấm đúng điểm giữa như người dùng, không tự cuộn thêm; điểm đó phải không bị che. */
async function clickAt(page: Page, target: Locator) {
  await expectHit(target);
  const at = centre(await boxOf(target));
  await page.mouse.click(at.x, at.y);
}
async function openMore(page: Page, more: Locator) {
  await more.scrollIntoViewIfNeeded();
  await clickAt(page, more);
}
/** Chờ tới khi mọi chỗ cuộn và mọi sticky, dòng không đổi trong 10 khung hình liền. */
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const read = () =>
          JSON.stringify([
            window.scrollX,
            window.scrollY,
            [...document.querySelectorAll('[data-testid="todo-page"] *')].map((el) => [el.scrollTop, el.scrollLeft, el.getBoundingClientRect().y]),
          ]);
        let last = read();
        let calm = 0;
        let frames = 0;
        const tick = () => {
          const now = read();
          calm = now === last ? calm + 1 : 0;
          last = now;
          if (calm >= 10 || ++frames > 300) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
/** Chỗ và cỡ của mọi sticky, dòng việc, mục trong dải, cùng mọi chỗ cuộn (ngoài menu). */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const out: Record<string, number[]> = { "cuộn trang": [window.scrollX, window.scrollY] };
    const add = (key: string, el: Element) => {
      const r = el.getBoundingClientRect();
      out[key] = [r.x, r.y, r.width, r.height];
    };
    document.querySelectorAll<HTMLElement>('[data-testid="todo-sticky"]').forEach((el) => add(`sticky ${el.dataset.stickyId}`, el));
    document.querySelectorAll<HTMLElement>('[data-testid="todo-task"]').forEach((el) => add(`dòng ${el.dataset.key}`, el));
    document.querySelectorAll<HTMLElement>('[data-testid="todo-today-item"]').forEach((el) => add(`mục ${el.dataset.task}`, el));
    let n = 0;
    for (const el of document.querySelectorAll('[data-testid="todo-page"] *')) {
      if (el.closest("[popover]") || !/(auto|scroll)/.test(getComputedStyle(el).overflow)) continue;
      out[`vùng cuộn ${n++}`] = [el.scrollLeft, el.scrollTop];
    }
    return out;
  });
type Snapshot = Awaited<ReturnType<typeof snapshot>>;
async function expectStill(page: Page, before: Snapshot) {
  await settle(page);
  const after = await snapshot(page);
  const moved = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => {
    const [a, b] = [before[key], after[key]];
    return !a || !b || a.some((v, i) => Math.abs(v - b[i]!) > 1);
  });
  expect(moved.map((k) => `${k}: ${JSON.stringify(before[k])} -> ${JSON.stringify(after[k])}`)).toEqual([]);
}

/** Vì sao hàng nút chưa phải menu nổi nằm trọn trên mọi thứ; rỗng = đạt. */
const menuDefects = (row: Locator) =>
  row.evaluate((el) => {
    const menu = el.closest("[popover]");
    if (!menu) return ["hàng nút không nằm trong menu nổi ([popover])"];
    if (!menu.matches(":popover-open")) return ["menu không ở lớp trên cùng"];
    const r = menu.getBoundingClientRect();
    const out: string[] = [];
    const root = document.documentElement;
    if (r.left < -1 || r.top < -1 || r.right > root.clientWidth + 1 || r.bottom > root.clientHeight + 1) {
      out.push(`menu ra ngoài khung nhìn ${JSON.stringify([r.left, r.top, r.right, r.bottom])}`);
    }
    for (const fx of [0, 0.5, 1]) {
      for (const fy of [0, 0.25, 0.5, 0.75, 1]) {
        const x = r.left + 5 + (r.width - 10) * fx;
        const y = r.top + 5 + (r.height - 10) * fy;
        if (!menu.contains(document.elementFromPoint(x, y))) out.push(`điểm ${fx}/${fy} của menu bị che hay bị cắt`);
      }
    }
    return out;
  });
const menuBox = (row: Locator): Promise<Box> =>
  row.evaluate((el) => {
    const r = el.closest("[popover]")!.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
/** Đúng một menu nổi trên trang, là `row`, hiện trọn. Trả chỗ của menu. */
async function expectMenu(page: Page, row: Locator): Promise<Box> {
  await expect(row).toBeVisible(T10);
  await expect.poll(() => menuDefects(row), T10).toEqual([]);
  await expect(openPopovers(page)).toHaveCount(1);
  return menuBox(row);
}
async function expectClosed(page: Page) {
  await expect(page.locator('[data-testid$="-action-row"]')).toHaveCount(0, T10);
  await expect(openPopovers(page)).toHaveCount(0);
}
async function expectMenuAt(page: Page, row: Locator, want: Box) {
  await settle(page);
  const got = await expectMenu(page, row);
  expect(same(got, want), `menu ở ${JSON.stringify(got)}, cần đứng yên ở ${JSON.stringify(want)}`).toBe(true);
}
async function open(page: Page, more: Locator, row: Locator) {
  await openMore(page, more);
  return expectMenu(page, row);
}

// ---- Lỗi và trễ (page.route) ----

async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
const respond500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
/** `tab` không đọc được bảng mới cho tới khi chính nó gửi lệnh `PUT`. */
async function blindUntilWrite(tab: Page) {
  let blind = true;
  await on(tab, BOARD_API, "GET", (route) => (blind ? route.abort("connectionfailed") : route.continue()));
  tab.on("request", (r) => {
    if (r.method() === "PUT") blind = false;
  });
}

// ---------------------------------------------------------------------------
// AC-1

/** Sticky dài phải cuộn (có việc đã xong), một sticky con, hai mục trong dải. */
async function seedBusyBoard(page: Page, harness: Harness) {
  await setVn(harness, DAY1);
  const long = await seed(page.request, TOPIC, [P, ...numbered("bước", 14), "việc đã xong"], 2);
  await apiSetDone(page.request, long.ids.at(-1)!);
  const sub = await seedChild(page.request, long.ids[0]!, ["cài docker", "cài font"]);
  const other = await seed(page.request, OTHER, ["gửi báo cáo", "đặt phòng họp"], 3);
  await apiChoose(page.request, DAY1, other.ids[0]!);
  await apiChoose(page.request, DAY1, other.ids[1]!);
  return { long, sub, other };
}

/** Mở rồi đóng menu: menu hiện trọn, bảng đứng yên cả hai lần. */
async function opensAndClosesStill(page: Page, what: string, more: Locator, row: Locator) {
  await test.step(what, async () => {
    await more.scrollIntoViewIfNeeded();
    await settle(page);
    const before = await snapshot(page);
    await clickAt(page, more);
    await expectMenu(page, row);
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expectStill(page, before);
    await clickAt(page, more);
    await expectClosed(page);
    await expectStill(page, before);
  });
}

test("AC-1 Mở và đóng menu không làm bảng nhảy: ở lưới", async ({ page, harness }) => {
  const { long } = await seedBusyBoard(page, harness);
  await openBoard(page);
  await expect(items(page)).toHaveCount(2);
  const sub = child(page, long.ids[0]!);

  // Cuộn sticky dài tới giữa để chỗ cuộn khác 0.
  await task(page, "bước 07").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await opensAndClosesStill(page, "việc giữa sticky đang cuộn", taskMore(page, "bước 07"), taskMenu(page));
  await opensAndClosesStill(page, "việc đã xong", taskMore(page, "việc đã xong"), taskMenu(page));
  await opensAndClosesStill(page, "sticky", stickyMore(topic(page)), stickyMenu(page));
  await opensAndClosesStill(page, "sticky con", stickyMore(sub), stickyMenu(page));
  await opensAndClosesStill(page, "mục trong dải", itemMore(page, "đặt phòng họp"), itemMenu(page));
});

test("AC-1 Mở và đóng menu không làm bảng nhảy: bảng tự do có sticky chồng nhau", async ({ page, harness: _harness }) => {
  const first = await seed(page.request, TOPIC, numbered("bước", 8), 2);
  const second = await seed(page.request, OTHER, numbered("mục", 8), 3);
  await openBoard(page);
  const width = (await boxOf(topic(page))).width;
  // Sticky thứ hai đè 6px lên mép phải sticky đầu và nằm trên nó.
  await apiFree(page.request, [
    [first.stickyId, 0, 0],
    [second.stickyId, Math.floor(width) - 6, 0],
  ]);
  await openBoard(page, "free");
  const a = await boxOf(topic(page));
  const b = await boxOf(topic(page, OTHER));
  expect(overlaps(a, b), "dữ liệu cần hai sticky chồng nhau").toBe(true);

  await opensAndClosesStill(page, "việc ở sticky dưới", taskMore(page, "bước 02"), taskMenu(page));
  await opensAndClosesStill(page, "sticky dưới", stickyMore(topic(page)), stickyMenu(page));
  await opensAndClosesStill(page, "việc ở sticky trên", taskMore(page, "mục 02"), taskMenu(page));
  // Menu của sticky dưới phủ lên sticky đang đè nó.
  const menu = await open(page, taskMore(page, "bước 02"), taskMenu(page));
  expect(overlaps(menu, b), "menu phải nằm đè lên sticky chồng phía trên").toBe(true);
});

// ---------------------------------------------------------------------------
// AC-2

/** Các nút trong menu theo thứ tự; mỗi nút một biểu tượng ẩn và chữ nhìn thấy được, trừ nút "Chuyển". */
async function expectItems(row: Locator, names: string[]) {
  const buttons = row.getByRole("button");
  await expect(buttons).toHaveText(names, T10);
  for (const [i, name] of names.entries()) {
    const button = buttons.nth(i);
    await expect(button).toHaveAccessibleName(name);
    if (name === MOVE) continue;
    await expect(button.locator('svg[aria-hidden="true"]'), `biểu tượng của "${name}"`).toHaveCount(1);
    await expect(button.locator("svg"), `biểu tượng của "${name}"`).toBeVisible();
    const seen = await button.evaluate((el, text) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.textContent?.trim() !== text || node.parentElement!.closest(".sr-only")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        // Chữ thấy được: rộng thật và không tràn khỏi nút.
        return r.width > 8 && r.right <= el.getBoundingClientRect().right + 1;
      }
      return false;
    }, name);
    expect(seen, `chữ "${name}" phải thấy được, không bị cắt`).toBe(true);
  }
}

test("AC-2 Mục có biểu tượng và chữ: việc chưa xong, không ở đầu", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, TOPIC, [A, B, C]);
  await seed(page.request, OTHER);
  await openBoard(page);
  await open(page, taskMore(page, B), taskMenu(page));

  const menu = taskMenu(page);
  await expectItems(menu, [ADD_TODAY, ADD_PLAN, MARK_DOING, OPEN_CHILD, MARK_IMPORTANT, SET_DUE, RENAME, TOP, UP, DOWN, DELETE, MOVE]);
  await expect(menu.getByTestId("todo-task-top")).toHaveText(TOP);
  const select = menu.getByTestId("todo-task-move-target");
  await expect(select).toHaveAccessibleName(`Chuyển “${B}” sang sticky`);
  await expect(select.locator("option").first()).toHaveText("Chuyển sang…");
  await expect(select.locator("..").locator('svg[aria-hidden="true"]').first(), "biểu tượng của “Chuyển sang…”").toBeVisible();

  // "Xoá" tách khỏi các mục khác: hở trên và dưới nó rộng hơn hở giữa hai mục thường.
  const today = await boxOf(menu.getByTestId("todo-task-today"));
  const planBox = await boxOf(menu.getByTestId("todo-task-plan"));
  const up = await boxOf(menu.getByTestId("todo-task-up"));
  const del = await boxOf(menu.getByTestId("todo-task-delete"));
  const move = await boxOf(select);
  const usual = planBox.y - (today.y + today.height);
  expect(del.y - (up.y + up.height)).toBeGreaterThan(usual + 1);
  expect(move.y - (del.y + del.height)).toBeGreaterThan(usual + 1);

  // Đã đưa vào Hôm nay thì mục đổi thành "Bỏ khỏi Hôm nay".
  await menu.getByTestId("todo-task-today").click();
  await expect(items(page)).toHaveCount(1, T10);
  await open(page, taskMore(page, B), menu);
  await expectItems(menu, [REMOVE_TODAY, ADD_PLAN, MARK_DOING, OPEN_CHILD, MARK_IMPORTANT, SET_DUE, RENAME, TOP, UP, DOWN, DELETE, MOVE]);
  await open(page, itemMore(page, B), itemMenu(page));
  await expectItems(itemMenu(page), [TOP, UP, DOWN, MARK_DOING, REMOVE_TODAY, ADD_PLAN]);
  await expect(itemMenu(page).getByTestId("todo-today-top")).toHaveText(TOP);
});

test("AC-2 Mục có biểu tượng và chữ: mục trước đây không hiện thì nay cũng không hiện", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const root = await seed(page.request, TOPIC, [P, A, "việc đã xong"], 2);
  await apiSetDone(page.request, root.ids[2]!);
  await seedChild(page.request, root.ids[0]!, ["cài docker"]);
  const other = await seed(page.request, OTHER, [B, C], 3);
  await apiChoose(page.request, DAY1, other.ids[0]!);
  await apiChoose(page.request, DAY1, other.ids[1]!);
  await apiSetDone(page.request, other.ids[1]!);
  await openBoard(page);
  const sub = child(page, root.ids[0]!);

  await open(page, taskMore(page, "việc đã xong"), taskMenu(page));
  await expectItems(taskMenu(page), [RENAME, DELETE]);
  await expect(taskMenu(page).getByTestId("todo-task-move-target")).toHaveCount(0);

  await open(page, taskMore(page, P), taskMenu(page));
  await expect(taskMenu(page).getByTestId("todo-task-rename")).toBeVisible();
  await expect(taskMenu(page).getByTestId("todo-task-open-child")).toHaveCount(0);

  await open(page, stickyMore(topic(page)), stickyMenu(page));
  await expectItems(stickyMenu(page), [EDIT_STICKY, TOP, STICKY_UP, STICKY_DOWN, DELETE_STICKY]);
  await open(page, stickyMore(sub), stickyMenu(page));
  await expectItems(stickyMenu(page), [TOP, STICKY_UP, STICKY_DOWN, DELETE_STICKY]);

  await open(page, itemMore(page, C), itemMenu(page));
  await expectItems(itemMenu(page), [REMOVE_TODAY]);
});

test("AC-2 Mục có biểu tượng và chữ: bảng tự do", async ({ page, harness: _harness }) => {
  const { stickyId } = await seed(page.request, TOPIC, [A, B]);
  await apiFree(page.request, [[stickyId, 40, 40]]);
  await openBoard(page, "free");
  await open(page, stickyMore(topic(page)), stickyMenu(page));
  await expectItems(stickyMenu(page), [EDIT_STICKY, ...FREE_MOVES, DELETE_STICKY]);
  await expect(stickyMenu(page).getByTestId("todo-sticky-top")).toHaveCount(0);
  await expect(stickyMenu(page).getByTestId("todo-sticky-up")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-3

async function seedClose(page: Page) {
  await seed(page.request, TOPIC, [A, B, C], 2);
  await seed(page.request, OTHER, [D], 3);
  await seed(page.request, THIRD, ["việc E"], 4);
  await openBoard(page);
}

test("AC-3 Đóng menu: bấm ra ngoài, cú bấm vẫn có tác dụng", async ({ page, harness: _harness }) => {
  await seedClose(page);

  // Vào ô ghi nhanh rồi gõ.
  await open(page, taskMore(page, A), taskMenu(page));
  await clickAt(page, quickAdd(topic(page)));
  await expectClosed(page);
  await expect(quickAdd(topic(page))).toBeFocused();
  await page.keyboard.type("đang gõ");
  await expect(quickAdd(topic(page))).toHaveValue("đang gõ");

  // Đang gõ ở ô ghi nhanh, mở menu rồi bấm lại vào ô.
  await open(page, taskMore(page, A), taskMenu(page));
  await clickAt(page, quickAdd(topic(page)));
  await expectClosed(page);
  await expect(quickAdd(topic(page))).toBeFocused();
  await expect(quickAdd(topic(page))).toHaveValue("đang gõ");

  // Ô tick của dòng khác.
  await open(page, taskMore(page, A), taskMenu(page));
  await clickAt(page, task(page, C).getByTestId("todo-task-toggle"));
  await expectClosed(page);
  await expect(task(page, C)).toHaveAttribute("data-state", "done", T10);
});

test("AC-3 Đóng menu: kéo dải tên", async ({ page, harness: _harness }) => {
  const first = await seed(page.request, TOPIC, [A, B], 2);
  const second = await seed(page.request, OTHER, [D], 3);
  await apiFree(page.request, [
    [first.stickyId, 0, 0],
    [second.stickyId, 0, 260],
  ]);
  await openBoard(page, "free");
  await open(page, taskMore(page, A), taskMenu(page));
  const before = await boxOf(topic(page, OTHER));
  const name = await boxOf(topic(page, OTHER).getByRole("heading"));
  await page.mouse.move(name.x + 10, name.y + name.height / 2);
  await page.mouse.down();
  await page.mouse.move(name.x + 210, name.y + name.height / 2 + 40, { steps: 12 });
  await page.mouse.up();
  await expectClosed(page);
  await expect.poll(async () => (await boxOf(topic(page, OTHER))).x - before.x, T10).toBeGreaterThan(150);
});

test("AC-3 Đóng menu: focus rời khỏi ⋯ và menu", async ({ page, harness: _harness }) => {
  await seedClose(page);
  await open(page, taskMore(page, B), taskMenu(page));
  await expect(taskMore(page, B)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expectClosed(page);
  await expect(taskMore(page, B)).not.toBeFocused();
});

test("AC-3 Đóng menu: Escape hoặc bấm ⋯ lần nữa, focus ở ⋯", async ({ page, harness: _harness }) => {
  await seedClose(page);

  await open(page, taskMore(page, A), taskMenu(page));
  await page.keyboard.press("Escape");
  await expectClosed(page);
  await expect(taskMore(page, A)).toBeFocused();

  // Escape khi focus đang ở một mục trong menu.
  await open(page, taskMore(page, A), taskMenu(page));
  await page.keyboard.press("Tab");
  await expect(taskMenu(page).locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expectClosed(page);
  await expect(taskMore(page, A)).toBeFocused();

  await open(page, taskMore(page, A), taskMenu(page));
  await clickAt(page, taskMore(page, A));
  await expectClosed(page);
  await expect(taskMore(page, A)).toBeFocused();
  await expect(taskMore(page, A)).toHaveAttribute("aria-expanded", "false");
});

test("AC-3 Đóng menu: bấm ⋯ của B thì chỉ còn menu của B", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, TOPIC, [A, B, C], 2);
  await apiChoose(page.request, DAY1, ids[2]!);
  await openBoard(page);

  await open(page, taskMore(page, A), taskMenu(page));
  await open(page, taskMore(page, B), taskMenu(page));
  await expect(taskMenu(page)).toHaveAccessibleName(`Thao tác cho việc ${B}`);
  await expect(taskMore(page, A)).toHaveAttribute("aria-expanded", "false");
  await open(page, itemMore(page, C), itemMenu(page));
  await expect(taskMenu(page)).toHaveCount(0);
  await open(page, stickyMore(topic(page)), stickyMenu(page));
  await expect(itemMenu(page)).toHaveCount(0);
});

/** Trang cuộn được cả dọc lẫn trong sticky. */
async function seedScroll(page: Page) {
  await seed(page.request, TOPIC, numbered("bước", 16), 2);
  for (let i = 1; i <= 7; i++) await seed(page.request, `chủ đề ${i}`, numbered(`việc ${i}.`, 6), (i % 6) + 1);
  await openBoard(page);
}
const scrolledY = (page: Page) => page.evaluate(() => window.scrollY);
/** Chỗ cuộn của vùng việc chứa dòng `title`. */
const scrolledIn = (page: Page, title: string) =>
  task(page, title).evaluate((el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p.scrollTop;
    return 0;
  });

test("AC-3 Đóng menu: lăn chuột ở trang hay ở sticky", async ({ page, harness: _harness }) => {
  await seedScroll(page);

  await open(page, taskMore(page, "bước 02"), taskMenu(page));
  const heading = await boxOf(page.getByRole("heading", { level: 1 }));
  await page.mouse.move(heading.x + 5, heading.y + 5);
  await page.mouse.wheel(0, 300);
  await expectClosed(page);
  await expect.poll(() => scrolledY(page), T10).toBeGreaterThan(0);

  await page.evaluate(() => window.scrollTo(0, 0));
  await open(page, taskMore(page, "bước 02"), taskMenu(page));
  const row = await boxOf(task(page, "bước 03"));
  await page.mouse.move(row.x + 40, row.y + row.height / 2);
  await page.mouse.wheel(0, 100);
  await expectClosed(page);
  await expect.poll(() => scrolledIn(page, "bước 02"), T10).toBeGreaterThan(0);
});

test("AC-3 Đóng menu: cuộn bằng phím", async ({ page, harness: _harness }) => {
  await seedScroll(page);
  for (const key of ["PageDown", "ArrowDown", "End"]) {
    await test.step(key, async () => {
      await page.evaluate(() => window.scrollTo(0, 0));
      await open(page, stickyMore(topic(page)), stickyMenu(page));
      await expect(stickyMore(topic(page))).toBeFocused();
      await page.keyboard.press(key);
      await expectClosed(page);
    });
  }
});

test("AC-3 Đóng menu: cuộn bảng tự do", async ({ page, harness: _harness }) => {
  const first = await seed(page.request, TOPIC, [A, B], 2);
  const far = await seed(page.request, OTHER, [D], 3);
  await apiFree(page.request, [
    [first.stickyId, 0, 0],
    [far.stickyId, 2400, 0],
  ]);
  await openBoard(page, "free");
  await open(page, taskMore(page, A), taskMenu(page));
  const scroller = page.getByTestId("todo-board-scroll");
  const at = await boxOf(topic(page));
  // Chỗ trống của bảng, bên phải sticky và menu.
  await page.mouse.move(at.x + at.width + 400, at.y + 40);
  await page.mouse.wheel(400, 0);
  await expectClosed(page);
  await expect.poll(() => scroller.evaluate((el) => el.scrollLeft), T10).toBeGreaterThan(0);
});

test.describe("cảm ứng", () => {
  test.use({ hasTouch: true });
  test("AC-3 Đóng menu: vuốt để cuộn", async ({ page, harness: _harness }) => {
    await seedScroll(page);
    await open(page, taskMore(page, "bước 02"), taskMenu(page));
    const heading = await boxOf(page.getByRole("heading", { level: 1 }));
    const cdp = await page.context().newCDPSession(page);
    const x = heading.x + 5;
    const y = 500;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 25 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expectClosed(page);
    await expect.poll(() => scrolledY(page), T10).toBeGreaterThan(0);
  });
});

/** Lăn chuột tại giữa menu và chờ trang nhận, rồi chờ mọi thứ lặng. */
async function wheelInside(page: Page, menu: Box, dy: number) {
  const seen = page.evaluate(() => new Promise<void>((resolve) => window.addEventListener("wheel", () => resolve(), { once: true, capture: true, passive: true })));
  await page.mouse.move(centre(menu).x, centre(menu).y);
  await page.mouse.wheel(0, dy);
  await seen;
  await settle(page);
}

test("AC-3 Đóng menu: lăn chuột bên trong menu không đóng menu, không cuộn trang", async ({ page, harness: _harness }) => {
  await seedScroll(page);
  const menu = await open(page, taskMore(page, "bước 02"), taskMenu(page));
  const before = await snapshot(page);
  await wheelInside(page, menu, 600);
  await expectMenuAt(page, taskMenu(page), menu);
  await expectStill(page, before);
  await wheelInside(page, menu, -600);
  await expectMenuAt(page, taskMenu(page), menu);
  await expectStill(page, before);
});

// ---------------------------------------------------------------------------
// AC-4

/** Bấm hai lần ở đúng một điểm trên màn (chỗ của `button` lúc đầu), chờ hết báo bận giữa hai lần. */
async function pressTwice(page: Page, row: Locator, button: Locator, afterEach: (n: number) => Promise<void>) {
  await expectHit(button);
  const point = centre(await boxOf(button));
  const menu = await menuBox(row);
  for (const n of [1, 2]) {
    await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
    await page.mouse.click(point.x, point.y);
    await afterEach(n);
    await expectMenuAt(page, row, menu);
    await expect(button).toBeFocused();
  }
}
const background = (target: Locator) => target.evaluate((el) => getComputedStyle(el).backgroundColor);

async function upThenDown(page: Page, checkName: boolean) {
  const sticky = topic(page);
  const rowD = task(page, D);
  const menu = taskMenu(page);
  await open(page, taskMore(page, D), menu);
  expect(await background(rowD), "dòng D được tô").not.toBe(await background(task(page, B)));
  const rowSeen = async () => {
    await expect(rowD).toBeInViewport({ ratio: 0.9 });
    expect(await background(rowD), "dòng D được tô").not.toBe(await background(task(page, B)));
    if (checkName) expect(overlaps(await menuBox(menu), await boxOf(rowD.getByText(D, { exact: true }))), "menu che tên của D").toBe(false);
  };
  await pressTwice(page, menu, menu.getByTestId("todo-task-up"), async (n) => {
    await expectTitles(sticky, n === 1 ? [A, B, D, C] : [A, D, B, C]);
    await rowSeen();
  });
  await pressTwice(page, menu, menu.getByTestId("todo-task-down"), async (n) => {
    await expectTitles(sticky, n === 1 ? [A, B, D, C] : [A, B, C, D]);
    await rowSeen();
  });
}

test("AC-4 Lệnh lặp được thì menu ở lại và đứng yên: Lên, Xuống của việc", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B, C, D], 2);
  await openBoard(page);
  await upThenDown(page, true);
});

test("AC-4 Lệnh lặp được thì menu ở lại và đứng yên: màn hẹp", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await seed(page.request, TOPIC, [A, B, C, D], 2);
  await openBoard(page);
  await upThenDown(page, false);
});

test("AC-4 Lệnh lặp được thì menu ở lại và đứng yên: sticky dài tự cuộn theo dòng", async ({ page, harness: _harness }) => {
  const titles = numbered("bước", 20);
  await seed(page.request, TOPIC, titles, 2);
  await openBoard(page);
  const moving = "bước 10";
  await task(page, moving).evaluate((el) => el.scrollIntoView({ block: "start" }));
  const menu = taskMenu(page);
  await open(page, taskMore(page, moving), menu);
  const rest = titles.filter((t) => t !== moving);
  await pressTwice(page, menu, menu.getByTestId("todo-task-up"), async (n) => {
    await expectTitles(topic(page), [...rest.slice(0, 9 - n), moving, ...rest.slice(9 - n)]);
    await expect(task(page, moving)).toBeInViewport({ ratio: 0.9 });
  });
});

test("AC-4 Lệnh lặp được thì menu ở lại và đứng yên: Lên, Xuống trong dải", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, TOPIC, [A, B, C, D], 2);
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await openBoard(page);
  const menu = itemMenu(page);
  await open(page, itemMore(page, D), menu);
  await pressTwice(page, menu, menu.getByTestId("todo-today-up"), async (n) => {
    await expect(items(page)).toHaveText(inOrder(n === 1 ? [A, B, D, C] : [A, D, B, C]), T10);
  });
  await pressTwice(page, menu, menu.getByTestId("todo-today-down"), async (n) => {
    await expect(items(page)).toHaveText(inOrder(n === 1 ? [A, B, D, C] : [A, B, C, D]), T10);
  });
  await expectTitles(topic(page), [A, B, C, D]);
});

test("AC-4 Lệnh lặp được thì menu ở lại và đứng yên: Lên trước, Xuống sau của sticky", async ({ page, harness: _harness }) => {
  const names = ["S1", "S2", "S3", "S4"];
  for (const name of names) await seed(page.request, name, [`việc của ${name}`]);
  await openBoard(page);
  const menu = stickyMenu(page);
  const headings = stickies(page).getByRole("heading");
  await open(page, stickyMore(topic(page, "S4")), menu);
  await pressTwice(page, menu, menu.getByTestId("todo-sticky-up"), async (n) => {
    await expect(headings).toHaveText(n === 1 ? ["S1", "S2", "S4", "S3"] : ["S1", "S4", "S2", "S3"], T10);
  });
  await pressTwice(page, menu, menu.getByTestId("todo-sticky-down"), async (n) => {
    await expect(headings).toHaveText(n === 1 ? ["S1", "S2", "S4", "S3"] : names, T10);
  });
});

test("AC-4 Lệnh lặp được thì menu ở lại và đứng yên: bốn nút dời ở bảng tự do", async ({ page, harness: _harness }) => {
  const { stickyId } = await seed(page.request, TOPIC, [A, B]);
  await apiFree(page.request, [[stickyId, 200, 100]]);
  await openBoard(page, "free");
  const menu = stickyMenu(page);
  await open(page, stickyMore(topic(page)), menu);
  for (const [way, axis, sign] of [
    ["right", "x", 1],
    ["left", "x", -1],
    ["down", "y", 1],
    ["up", "y", -1],
  ] as const) {
    await test.step(way, async () => {
      let last = (await boxOf(topic(page)))[axis];
      await pressTwice(page, menu, menu.getByTestId(`todo-sticky-move-${way}`), async () => {
        await expect.poll(async () => ((await boxOf(topic(page)))[axis] - last) * sign, T10).toBeGreaterThan(1);
        last = (await boxOf(topic(page)))[axis];
      });
    });
  }
});

test("AC-4 Lệnh lặp được thì menu ở lại và đứng yên: mục khác chọn xong thì menu đóng", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, TOPIC, [A, B], 2);
  await openBoard(page);

  await open(page, taskMore(page, A), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-today").click();
  await expectClosed(page);
  await expect(items(page)).toHaveCount(1, T10);

  await open(page, itemMore(page, A), itemMenu(page));
  await itemMenu(page).getByTestId("todo-today-remove").click();
  await expectClosed(page);
  await expect(items(page)).toHaveCount(0, T10);

  await open(page, taskMore(page, B), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-open-child").click();
  await expectClosed(page);
  await expect(quickAdd(child(page, ids[1]!))).toBeFocused(T10);
});

// ---------------------------------------------------------------------------
// AC-5

test("AC-5 Chỉ bằng bàn phím", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B, C], 2);
  await seed(page.request, OTHER, [], 3);
  await openBoard(page);
  const more = taskMore(page, B);
  const menu = taskMenu(page);

  for (const key of ["Enter", "Space"]) {
    await more.focus();
    await page.keyboard.press(key);
    await expectMenu(page, menu);
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(menu.getByTestId("todo-task-today")).toBeFocused();
    await page.keyboard.press("Escape");
    await expectClosed(page);
  }

  await page.keyboard.press("Enter");
  await expectMenu(page, menu);
  const order = TASK_MENU_ORDER;
  let tabsToDelete = 0;
  for (const [i, id] of order.entries()) {
    await page.keyboard.press("Tab");
    await expect(menu.getByTestId(`todo-task-${id}`)).toBeFocused();
    if (id === "delete") tabsToDelete = i + 1;
  }
  expect(tabsToDelete).toBeLessThanOrEqual(11);
  await expectMenu(page, menu);
  // Qua mục cuối ("Chuyển" còn khoá): menu đóng, focus tới phần tử kế trong trang.
  await page.keyboard.press("Tab");
  await expectClosed(page);
  await expect(task(page, C).getByTestId("todo-task-toggle")).toBeFocused();

  // Chọn bằng Enter.
  await more.focus();
  await page.keyboard.press("Enter");
  await expectMenu(page, menu);
  for (let i = 0; i < tabsTo("top"); i++) await page.keyboard.press("Tab");
  await expect(menu.getByTestId("todo-task-top")).toBeFocused();
  await page.keyboard.press("Enter");
  await expectTitles(topic(page), [B, A, C]);
  await expectClosed(page);
  await expect(more).toBeFocused();
});

test("AC-5 Chỉ bằng bàn phím: menu sticky và mục trong dải", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, TOPIC, [A, B], 2);
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await openBoard(page);

  for (const [more, menu, first] of [
    [stickyMore(topic(page)), stickyMenu(page), "todo-sticky-edit"],
    [itemMore(page, B), itemMenu(page), "todo-today-top"],
  ] as const) {
    await more.focus();
    await page.keyboard.press("Enter");
    await expectMenu(page, menu);
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(menu.getByTestId(first)).toBeFocused();
    await page.keyboard.press("Escape");
    await expectClosed(page);
    await expect(more).toBeFocused();
  }
});

// ---------------------------------------------------------------------------
// AC-6

test("AC-6 Lên đầu: việc cuối của sticky dài đang cuộn ở cuối", async ({ page, harness: _harness }) => {
  const titles = numbered("bước", 12);
  await seed(page.request, TOPIC, titles, 2);
  await openBoard(page);
  const last = "bước 12";
  await task(page, last).evaluate((el) => el.scrollIntoView({ block: "end" }));
  await expect.poll(() => scrolledIn(page, last), T10).toBeGreaterThan(0);

  await open(page, taskMore(page, last), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-top").click();
  await expectTitles(topic(page), [last, ...titles.slice(0, 11)]);
  await expectClosed(page);
  await expect(taskMore(page, last)).toBeFocused();
  await expect(task(page, last)).toBeInViewport({ ratio: 0.9 });
  await expectHit(taskMore(page, last));
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: atPosition(last, 1, 12) })).toHaveCount(1, T10);

  await page.reload();
  await expectTitles(topic(page), [last, ...titles.slice(0, 11)]);
});

test("AC-6 Lên đầu: việc đang đứng đầu và việc đã xong", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, TOPIC, [A, B, "việc đã xong"], 2);
  await apiSetDone(page.request, ids[2]!);
  await openBoard(page);
  await open(page, taskMore(page, A), taskMenu(page));
  const top = taskMenu(page).getByTestId("todo-task-top");
  await expect(top).toHaveAttribute("aria-disabled", "true");
  await expect(taskMenu(page).getByTestId("todo-task-up")).toHaveAttribute("aria-disabled", "true");
  await top.focus();
  await expect(top).toBeFocused();
  await page.keyboard.press("Enter");
  await expectMenu(page, taskMenu(page));
  await expectTitles(topic(page), [A, B, "việc đã xong"]);

  await open(page, taskMore(page, "việc đã xong"), taskMenu(page));
  await expect(taskMenu(page).getByTestId("todo-task-delete")).toBeVisible();
  await expect(taskMenu(page).getByTestId("todo-task-top")).toHaveCount(0);
});

test("AC-6 Lên đầu: mục cuối của dải Hôm nay", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, TOPIC, [A, B, C], 2);
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await openBoard(page);

  await open(page, itemMore(page, C), itemMenu(page));
  await itemMenu(page).getByTestId("todo-today-top").click();
  await expect(items(page)).toHaveText(inOrder([C, A, B]), T10);
  await expect(item(page, C).getByTestId("todo-today-rank")).toHaveText(/1$/);
  await expectClosed(page);
  await expect(itemMore(page, C)).toBeFocused();
  await expectTitles(topic(page), [A, B, C]);
  await page.reload();
  await expect(items(page)).toHaveText(inOrder([C, A, B]), T10);
  await expectTitles(topic(page), [A, B, C]);
});

test("AC-6 Lên đầu: sticky cuối của lưới", async ({ page, harness: _harness }) => {
  const names = numbered("chủ đề", 9);
  for (const name of names) await seed(page.request, name, numbered(`${name} việc`, 6));
  await openBoard(page);
  const last = names.at(-1)!;
  const headings = stickies(page).getByRole("heading");
  await expect(topic(page, last)).not.toBeInViewport();

  await open(page, stickyMore(topic(page, last)), stickyMenu(page));
  await stickyMenu(page).getByTestId("todo-sticky-top").click();
  await expect(headings).toHaveText([last, ...names.slice(0, -1)], T10);
  await expectClosed(page);
  await expect(stickyMore(topic(page, last))).toBeFocused();
  await expect(stickyMore(topic(page, last))).toBeInViewport({ ratio: 0.9 });
  await page.reload();
  await expect(headings).toHaveText([last, ...names.slice(0, -1)], T10);
});

test("AC-6 Lên đầu: sticky con", async ({ page, harness: _harness }) => {
  await seed(page.request, OTHER, [A], 3);
  await seed(page.request, THIRD, [B], 4);
  const root = await seed(page.request, TOPIC, [P], 2);
  await seedChild(page.request, root.ids[0]!, ["cài docker"]);
  await openBoard(page);
  const headings = stickies(page).getByRole("heading");
  await expect(headings).toHaveText([OTHER, THIRD, TOPIC, P], T10);
  const sub = child(page, root.ids[0]!);

  await open(page, stickyMore(sub), stickyMenu(page));
  await stickyMenu(page).getByTestId("todo-sticky-top").click();
  await expect(headings).toHaveText([P, OTHER, THIRD, TOPIC], T10);
  await expectClosed(page);
  await expect(stickyMore(sub)).toBeFocused();
});

// ---------------------------------------------------------------------------
// AC-7

test("AC-7 Lên đầu khi server chậm", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B, C], 2);
  await openBoard(page);
  const held: Route[] = [];
  await on(page, PLACE_API, "PUT", (route) => void held.push(route));

  await open(page, taskMore(page, C), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-top").click();
  await expectTitles(topic(page), [C, A, B]);
  await expectClosed(page);
  await expect.poll(() => held.length, T10).toBe(1);

  // Mở lại (việc B, đang ở cuối): các mục sắp xếp báo bận, bấm thêm bị bỏ qua.
  await open(page, taskMore(page, B), taskMenu(page));
  for (const id of ["todo-task-top", "todo-task-up", "todo-task-down"]) {
    await expect(taskMenu(page).getByTestId(id)).toHaveAttribute("aria-disabled", "true");
  }
  await taskMenu(page).getByTestId("todo-task-top").click({ force: true });
  await taskMenu(page).getByTestId("todo-task-up").click({ force: true });
  await expectTitles(topic(page), [C, A, B]);
  await held[0]!.continue();
  await expect(taskMenu(page).getByTestId("todo-task-top")).not.toHaveAttribute("aria-disabled", "true", T10);
  expect(held).toHaveLength(1);
  await page.reload();
  await expectTitles(topic(page), [C, A, B]);
});

test("AC-7 Lên đầu khi lệnh lỗi", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B, C], 2);
  await openBoard(page);
  await on(page, PLACE_API, "PUT", respond500);
  const errorOf = async (id: string) => {
    await open(page, taskMore(page, C), taskMenu(page));
    await taskMenu(page).getByTestId(id).click();
    await expect(boardError(page)).toBeVisible(T10);
    await expectTitles(topic(page), [A, B, C]);
    const text = await boardError(page).innerText();
    await page.getByTestId("todo-board-error-close").click();
    await expect(boardError(page)).toHaveCount(0);
    return text;
  };
  const upError = await errorOf("todo-task-up");
  expect(await errorOf("todo-task-top")).toBe(upError);
});

test("AC-7 Lên đầu khi hai tab", async ({ page, context, harness: _harness }) => {
  const { ids } = await seed(page.request, TOPIC, [A, B, C, D], 2);
  // Tab này đọc được lần đầu, rồi mù cho tới khi tự gửi lệnh.
  await openBoard(page);
  await blindUntilWrite(page);
  await apiDeleteTask(page.request, ids[0]!);

  await open(page, taskMore(page, D), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-top").click();
  await expect(boardError(page)).toContainText(ERR_PLACE_CHANGED, T10);
  await expectTitles(topic(page), [B, C, D]);
  expect(await apiTitles(page.request)).toEqual([B, C, D]);

  const tab2 = await context.newPage();
  await openBoard(tab2);
  await expectTitles(topic(tab2), [B, C, D]);
  await open(page, taskMore(page, D), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-top").click();
  await expectTitles(topic(page), [D, B, C]);
  await expectTitles(topic(tab2), [D, B, C]);
});

// ---------------------------------------------------------------------------
// AC-8

test("AC-8 Bảng đổi lúc menu đang mở: tab khác ghi thêm, đổi tên, đổi thứ tự", async ({ page, harness: _harness }) => {
  const { stickyId, ids } = await seed(page.request, TOPIC, [A, B, C], 2);
  await openBoard(page);
  const menu = taskMenu(page);
  const at = await open(page, taskMore(page, B), menu);
  const focused = menu.getByTestId("todo-task-rename");
  for (let i = 0; i < tabsTo("rename"); i++) await page.keyboard.press("Tab");
  await expect(focused).toBeFocused();

  await apiTask(page.request, stickyId, D);
  await expectTitles(topic(page), [A, B, C, D]);
  await expectMenuAt(page, menu, at);
  await expect(focused).toBeFocused();

  const renamed = "việc B đổi tên";
  await apiRename(page.request, ids[1]!, renamed);
  await expectTitles(topic(page), [A, renamed, C, D]);
  await expectMenuAt(page, menu, at);
  await expect(menu).toHaveAccessibleName(`Thao tác cho việc ${renamed}`);
  await expect(focused).toBeFocused();

  await expect(menu.getByTestId("todo-task-top")).not.toHaveAttribute("aria-disabled", "true");
  await apiPlace(page.request, ids[1]!, stickyId, ids[0]!);
  await expectTitles(topic(page), [renamed, A, C, D]);
  await expectMenuAt(page, menu, at);
  await expect(menu.getByTestId("todo-task-top")).toHaveAttribute("aria-disabled", "true");
  await expect(menu.getByTestId("todo-task-up")).toHaveAttribute("aria-disabled", "true");
  await expect(focused).toBeFocused();

  // Dời xuống cuối: thẻ của dòng bị React chuyển chỗ.
  await apiPlace(page.request, ids[1]!, stickyId, null);
  await expectTitles(topic(page), [A, C, D, renamed]);
  await expectMenuAt(page, menu, at);
  await expect(focused).toBeFocused();
});

test("AC-8 Bảng đổi lúc menu đang mở: tab khác xoá rồi hoàn tác", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, TOPIC, [A, B, C], 2);
  await openBoard(page);
  await open(page, taskMore(page, B), taskMenu(page));
  await page.keyboard.press("Tab");
  await expect(taskMenu(page).locator(":focus")).toHaveCount(1);

  await apiDeleteTask(page.request, ids[1]!);
  await expectTitles(topic(page), [A, C]);
  await expectClosed(page);
  await expect(quickAdd(topic(page))).toBeFocused();

  await apiDeleteTask(page.request, ids[1]!, false);
  await expectTitles(topic(page), [A, B, C]);
  await settle(page);
  await expectClosed(page);
  await expect(taskMore(page, B)).toHaveAttribute("aria-expanded", "false");
  await expect(quickAdd(topic(page))).toBeFocused();
});

test("AC-8 Bảng đổi lúc menu đang mở: mục trong dải bị xoá ở tab khác", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const { ids } = await seed(page.request, TOPIC, [A, B], 2);
  for (const id of ids) await apiChoose(page.request, DAY1, id);
  await openBoard(page);
  await open(page, itemMore(page, B), itemMenu(page));
  await page.keyboard.press("Tab");
  await expect(itemMenu(page).locator(":focus")).toHaveCount(1);

  await apiDeleteTask(page.request, ids[1]!);
  await expect(items(page)).toHaveText(inOrder([A]), T10);
  await expectClosed(page);
  await expect(page.getByTestId("todo-today").getByRole("heading", { name: "Hôm nay", exact: true })).toBeFocused();

  await apiDeleteTask(page.request, ids[1]!, false);
  await expect(items(page)).toHaveText(inOrder([A, B]), T10);
  await settle(page);
  await expectClosed(page);
});

test("AC-8 Bảng đổi lúc menu đang mở: sticky con chứa việc bị ẩn", async ({ page, harness: _harness }) => {
  const root = await seed(page.request, TOPIC, [P], 2);
  const sub = await seedChild(page.request, root.ids[0]!, ["cài docker"]);
  await openBoard(page);
  await open(page, taskMore(page, "cài docker"), taskMenu(page));
  await page.keyboard.press("Tab");
  await expect(taskMenu(page).locator(":focus")).toHaveCount(1);

  await apiSetDone(page.request, sub.ids[0]!);
  await apiSetDone(page.request, root.ids[0]!);
  await expect(child(page, root.ids[0]!)).toHaveCount(0, T10);
  await expectClosed(page);
  await expect(taskMore(page, P)).toBeFocused();

  await apiPut(page.request, `/api/todo/tasks/${root.ids[0]!}/done`, { done: false });
  await expect(child(page, root.ids[0]!)).toBeVisible(T10);
  await settle(page);
  await expectClosed(page);
});

test("AC-8 Bảng đổi lúc menu đang mở: bấm ra ngoài lúc sticky con sắp ẩn không trượt", async ({ page, harness: _harness }) => {
  const root = await seed(page.request, TOPIC, [P], 2);
  const sub = await seedChild(page.request, root.ids[0]!, ["cài docker"]);
  await seed(page.request, OTHER, [A], 3);
  await openBoard(page);
  const card = child(page, root.ids[0]!);

  // Chữ đang gõ giữ sticky con lại khi tab khác đóng việc gốc; xoá chữ rồi vẫn giữ vì focus còn trong sticky.
  await quickAdd(card).fill("đang gõ dở");
  await apiSetDone(page.request, sub.ids[0]!);
  await apiSetDone(page.request, root.ids[0]!);
  await expect(task(page, P)).toHaveAttribute("data-state", "done", T10);
  await expect(task(page, "cài docker")).toHaveAttribute("data-state", "done", T10);
  await quickAdd(card).fill("");
  await open(page, taskMore(page, "cài docker"), taskMenu(page));
  await expect(card).toBeVisible();

  const target = quickAdd(topic(page, OTHER));
  const box = await boxOf(target);
  const point = { x: box.x + box.width - 8, y: box.y + box.height / 2 };
  expect(await target.evaluate((el, p) => document.elementFromPoint(p.x, p.y) === el, point), "điểm bấm phải không bị che").toBe(true);
  await page.mouse.click(point.x, point.y);
  await expect(card).toHaveCount(0, T10);
  await expectClosed(page);
  await expect(target).toBeFocused();
});

// ---------------------------------------------------------------------------
// AC-9

test("AC-9 Các phần cần nhập: Sửa tên việc, Đổi tên và màu sticky", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B], 2);
  await openBoard(page);

  await open(page, taskMore(page, B), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-rename").click();
  await expectClosed(page);
  const input = tasks(page).nth(1).getByTestId("todo-task-edit-input");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(B);
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);

  await open(page, stickyMore(topic(page)), stickyMenu(page));
  await stickyMenu(page).getByTestId("todo-sticky-edit").click();
  await expectClosed(page);
  const form = stickies(page).first().getByTestId("todo-sticky-edit-form");
  await expect(form).toBeVisible();
  await expect(form.locator(":focus")).toHaveCount(1);
});

test("AC-9 Các phần cần nhập: Chuyển sang… bằng chuột và phím mũi tên", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B], 2);
  await seed(page.request, OTHER, [], 3);
  await seed(page.request, THIRD, [], 4);
  await openBoard(page);
  const menu = taskMenu(page);
  const select = menu.getByTestId("todo-task-move-target");

  const at = await open(page, taskMore(page, A), menu);
  await select.selectOption({ label: OTHER });
  await expectMenuAt(page, menu, at);
  await expectTitles(topic(page), [A, B]);

  await select.selectOption("");
  await select.focus();
  await page.keyboard.press("ArrowDown");
  await expect(select).not.toHaveValue("");
  await page.keyboard.press("ArrowDown");
  await expectMenuAt(page, menu, at);
  await expect(select).toBeFocused();
  await expectTitles(topic(page), [A, B]);

  await select.selectOption({ label: OTHER });
  await menu.getByTestId("todo-task-move").click();
  await expectClosed(page);
  await expectTitles(topic(page, OTHER), [A]);
  await expectTitles(topic(page), [B]);
});

test("AC-9 Các phần cần nhập: Xoá làm ngay và Hoàn tác được", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B], 2);
  await openBoard(page);
  await open(page, taskMore(page, A), taskMenu(page));
  await taskMenu(page).getByTestId("todo-task-delete").click();
  await expectTitles(topic(page), [B]);
  await expectClosed(page);
  await page.getByTestId("todo-undo-action").click();
  await expectTitles(topic(page), [A, B]);
  await expectClosed(page);
});

test("AC-9 Các phần cần nhập: Xoá sticky bị khoá khi còn dòng chưa lưu", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A], 2);
  await openBoard(page);
  await on(page, TASKS_API, "POST", respond500);
  await quickAdd(topic(page)).fill("chưa lưu được");
  await quickAdd(topic(page)).press("Enter");
  await expect(task(page, "chưa lưu được")).toContainText("Chưa lưu", T10);

  const menu = stickyMenu(page);
  await open(page, stickyMore(topic(page)), menu);
  const del = menu.getByTestId("todo-sticky-delete");
  await expect(del).toHaveAttribute("aria-disabled", "true");
  const reason = menu.getByTestId("todo-sticky-delete-reason");
  await expect(reason).toContainText("Còn 1 việc chưa lưu xong.");
  await expect(del).toHaveAccessibleDescription(/Còn 1 việc chưa lưu xong/);
  await expectHit(reason);
  await del.click({ force: true });
  await expectMenu(page, menu);
  await expect(stickies(page)).toHaveCount(1);
});

// ---------------------------------------------------------------------------
// AC-10

async function expectNoSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "trang cuộn ngang").toBeLessThanOrEqual(0);
}
/** Mở menu: trọn trong khung nhìn, không che ⋯ và tên của chính dòng đó, trang không cuộn ngang; rồi đóng. */
async function fits(page: Page, what: string, more: Locator, name: Locator, menu: Locator) {
  await test.step(what, async () => {
    await more.scrollIntoViewIfNeeded();
    await settle(page);
    const box = await open(page, more, menu);
    expect(overlaps(box, await boxOf(more)), "menu che ⋯").toBe(false);
    expect(overlaps(box, await boxOf(name)), "menu che tên").toBe(false);
    await expectNoSideScroll(page);
    await page.keyboard.press("Escape");
    await expectClosed(page);
  });
}
const longTitle = (i: number) => `việc ${i}: rà soát tài liệu hướng dẫn cài đặt môi trường phát triển`;
const jaTitle = (i: number) => `タスク${i}：開発環境の構築手順書を最新版に更新して共有する`;

async function seedWide(page: Page, harness: Harness) {
  await setVn(harness, DAY1);
  const names = [LONG_VI, LONG_JA, OTHER, THIRD, "Việc nhà"];
  const all: Array<{ name: string; titles: string[] }> = [];
  for (const [i, name] of names.entries()) {
    const make = i === 1 ? jaTitle : longTitle;
    const titles = [1, 2, 3].map((n) => make(i * 10 + n));
    const made = await seed(page.request, name, titles, (i % 6) + 1);
    if (i < 2) await apiChoose(page.request, DAY1, made.ids[0]!);
    all.push({ name, titles });
  }
  return all;
}
/** Sticky nằm ở cột đầu (trái nhất, trên nhất) và cột cuối (phải nhất, trên nhất). */
async function cornerStickies(page: Page, all: Array<{ name: string; titles: string[] }>) {
  const at: Array<{ name: string; titles: string[]; box: Box }> = [];
  for (const s of all) at.push({ ...s, box: await boxOf(topic(page, s.name)) });
  const byX = [...at].sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);
  const maxX = Math.max(...at.map((s) => s.box.x));
  return { first: byX[0]!, last: byX.find((s) => Math.abs(s.box.x - maxX) <= 1)!, column: at.filter((s) => Math.abs(s.box.x - byX[0]!.box.x) <= 1) };
}

for (const [width, height] of [
  [1280, 800],
  [720, 800],
  [375, 667],
] as const) {
  test(`AC-10 Chỗ hiện và màn hẹp: ${width}×${height}`, async ({ page, harness }) => {
    await page.setViewportSize({ width, height });
    const all = await seedWide(page, harness);
    await openBoard(page);
    const { first, last } = await cornerStickies(page, all);

    for (const [column, s] of [
      ["cột đầu", first],
      ["cột cuối", last],
    ] as const) {
      const sticky = topic(page, s.name);
      for (const title of [s.titles[0]!, s.titles.at(-1)!]) {
        await fits(page, `${column}: ${title}`, taskMore(page, title), task(page, title).getByText(title, { exact: true }), taskMenu(page));
      }
      await fits(page, `${column}: sticky`, stickyMore(sticky), sticky.getByRole("heading"), stickyMenu(page));
    }
    for (const title of [all[0]!.titles[0]!, all[1]!.titles[0]!]) {
      const name = item(page, title).getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])'));
      await fits(page, `mục trong dải: ${title}`, itemMore(page, title), name, itemMenu(page));
    }
  });
}

test("AC-10 Chỗ hiện và màn hẹp: đổi cỡ cửa sổ thì menu còn nằm trọn", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const all = await seedWide(page, harness);
  await openBoard(page);
  const { last } = await cornerStickies(page, all);
  const title = last.titles[0]!;
  await open(page, taskMore(page, title), taskMenu(page));
  for (const [width, height] of [
    [720, 800],
    [375, 667],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await expectMenu(page, taskMenu(page));
    await expectNoSideScroll(page);
  }
});

test("AC-10 Chỗ hiện và màn hẹp: không đủ cao thì cuộn bên trong", async ({ page, harness: _harness }) => {
  await seed(page.request, TOPIC, [A, B, C], 2);
  await seed(page.request, OTHER, [], 3);
  await page.setViewportSize({ width: 1280, height: 220 });
  await openBoard(page);
  await taskMore(page, A).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const menu = await open(page, taskMore(page, A), taskMenu(page));
  const scrollOfMenu = () =>
    taskMenu(page).evaluate((el) => {
      const pop = el.closest("[popover]")!;
      return { top: pop.scrollTop, over: pop.scrollHeight - pop.clientHeight };
    });
  expect((await scrollOfMenu()).over).toBeGreaterThan(0);
  const before = await snapshot(page);
  await wheelInside(page, menu, 1000);
  await expect.poll(async () => (await scrollOfMenu()).top, T10).toBeGreaterThan(0);
  await settle(page);
  await expectMenuAt(page, taskMenu(page), menu);
  await expectStill(page, before);
  await expectHit(taskMenu(page).getByTestId("todo-task-move-target"));
});

test("AC-10 Chỗ hiện và màn hẹp: menu ở cột đầu không che ⋯ và ô tick của dòng khác", async ({ page, harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const all = await seedWide(page, harness);
  await openBoard(page);
  const { column } = await cornerStickies(page, all);
  const titles = column.flatMap((s) => s.titles);
  for (const title of [column[0]!.titles[0]!, column[0]!.titles.at(-1)!]) {
    await test.step(title, async () => {
      await taskMore(page, title).scrollIntoViewIfNeeded();
      const menu = await open(page, taskMore(page, title), taskMenu(page));
      for (const other of titles.filter((t) => t !== title)) {
        expect(overlaps(menu, await boxOf(taskMore(page, other))), `menu che ⋯ của "${other}"`).toBe(false);
        expect(overlaps(menu, await boxOf(task(page, other).getByTestId("todo-task-toggle"))), `menu che ô tick của "${other}"`).toBe(false);
      }
      await page.keyboard.press("Escape");
      await expectClosed(page);
    });
  }
});
