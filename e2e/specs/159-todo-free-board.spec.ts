// @story: 159
// Tự đặt chỗ sticky trên bảng (AC-1 … AC-10, AC-12; của AC-11 chỉ phần người dùng thấy, còn lại khoá bằng unit).
// "Chỗ" là góc trên trái của sticky so với `todo-board`, sai số 1px.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const LAYOUT_API = "**/api/todo/layout";
const SPOT_API = "**/api/todo/stickies/*/spot";
const PLACE_API = "**/api/todo/tasks/*/place";
const TODAY_API = "**/api/todo/today/item";

const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const S = "Việc chung";
const T = "Dự án";
const U = "Học thêm";
const LONG = "Dự án nội bộ của phòng";
const P = "cài môi trường dự án";

const TO_FREE = "Xếp tự do";
const TO_SAVED = "Về chỗ đã xếp";
const TO_GRID = "Xếp gọn về lưới";
const NOW_FREE = "Đã sang xếp tự do. Nắm dải tên của sticky để kéo.";
const REPLACED = "Đã xếp lại từ lưới.";
const RESTORE = "Lấy lại cách xếp cũ";
const RESTORED = "Đã lấy lại cách xếp cũ.";
const ERR_RESTORE = "Chưa lấy lại được cách xếp cũ. Hãy thử lại.";
const ERR_PLACE_CHANGED = "Bảng vừa đổi ở nơi khác. Hãy thử lại.";
const errMove = (name: string) => `Chưa dời được “${name}”. Hãy thử lại.`;
const liveSpot = (name: string, at: Spot) => `${name}: cách mép trái ${at.x}, cách mép trên ${at.y}`;

// ---- Dữ liệu "Given" qua API thật của app fake ----

interface Spot {
  x: number;
  y: number;
}
interface ApiSticky {
  id: number;
  name: string | null;
  spot?: Spot | null;
  tasks: Array<{ id: number; title: string; doneAt: string | null }>;
}

let keySeq = 0;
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
/** Sticky `name` với các việc `titles`; trả id sticky và id việc. */
async function seed(api: APIRequestContext, name: string, titles: string[] = [], color = 1) {
  const id = await apiSticky(api, name, color);
  const tasks: number[] = [];
  for (const title of titles) tasks.push(await apiTask(api, id, title));
  return { id, tasks };
}
async function apiOpen(api: APIRequestContext, taskId: number): Promise<number> {
  const res = await api.put(`/api/todo/tasks/${taskId}/child`, { data: {} });
  expect(res.ok(), `mở sticky con của việc ${taskId}: ${res.status()}`).toBe(true);
  return ((await res.json()) as { id: number }).id;
}
async function apiSetDone(api: APIRequestContext, taskId: number) {
  const res = await api.put(`/api/todo/tasks/${taskId}/done`, { data: { done: true } });
  expect(res.ok(), `tick việc ${taskId}: ${res.status()}`).toBe(true);
}
async function apiDeleteSticky(api: APIRequestContext, stickyId: number) {
  const res = await api.put(`/api/todo/stickies/${stickyId}/deleted`, { data: { deleted: true } });
  expect(res.ok(), `xoá sticky ${stickyId}: ${res.status()}`).toBe(true);
}
async function apiLayout(api: APIRequestContext, data: object) {
  const res = await api.put("/api/todo/layout", { data });
  expect(res.ok(), `PUT /api/todo/layout (route của 159): ${res.status()}`).toBe(true);
}
/** Bảng tự do với chỗ cho từng sticky (bảng đang là lưới, chưa xếp lần nào hay đã xếp đều được). */
const apiFree = (api: APIRequestContext, spots: Array<[number, number, number]>) =>
  apiLayout(api, { layout: "free", spots: spots.map(([stickyId, x, y]) => ({ stickyId, x, y })) });
const apiGrid = (api: APIRequestContext) => apiLayout(api, { layout: "grid" });
async function apiSpotPut(api: APIRequestContext, stickyId: number, x: number, y: number) {
  const res = await api.put(`/api/todo/stickies/${stickyId}/spot`, { data: { x, y } });
  expect(res.ok(), `PUT spot ${stickyId} (route của 159): ${res.status()}`).toBe(true);
}
async function apiBoard(api: APIRequestContext): Promise<{ layout?: string; stickies: ApiSticky[] }> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return (await res.json()) as { layout?: string; stickies: ApiSticky[] };
}
const apiSpot = async (api: APIRequestContext, stickyId: number) => (await apiBoard(api)).stickies.find((s) => s.id === stickyId)?.spot ?? null;

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, [{ tool: "todo" }]);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---- Locator ----

const todoPage = (page: Page) => page.getByTestId("todo-page");
const board = (page: Page) => page.getByTestId("todo-board");
const boardScroll = (page: Page) => page.getByTestId("todo-board-scroll");
const todayStrip = (page: Page) => page.getByTestId("todo-today");
const layoutToggle = (page: Page) => page.getByTestId("todo-layout-toggle");
const stickies = (page: Page) => page.getByTestId("todo-sticky");
const topic = (page: Page, name: string) =>
  page
    .locator('[data-testid="todo-sticky"]:not([data-parent-task])')
    .filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
const child = (page: Page, taskId: number) => page.locator(`[data-testid="todo-sticky"][data-parent-task="${taskId}"]`);
const byId = (page: Page, id: number) => page.locator(`[data-testid="todo-sticky"][data-sticky-id="${id}"]`);
const quickAdd = (scope: Locator) => scope.getByTestId("todo-quick-add");
const task = (page: Page, title: string) => page.getByTestId("todo-task").filter({ has: page.getByText(title, { exact: true }) });
const stickyForm = (page: Page) => page.getByTestId("todo-sticky-form");
const dock = (page: Page) => page.getByTestId("todo-dock");
const boardError = (page: Page) => page.getByTestId("todo-board-error");
const replaced = (page: Page) => page.getByTestId("todo-layout-replaced");
const restoreButton = (page: Page) => page.getByTestId("todo-layout-restore");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");
const live = (page: Page, text: string) => page.locator('[aria-live="polite"]').filter({ hasText: text });
const moveButton = (scope: Locator, way: "left" | "right" | "up" | "down") => scope.getByTestId(`todo-sticky-move-${way}`);

// ---- Đo trên màn ----

const boxOf = async (target: Locator) => {
  await expect(target).toBeVisible(T10);
  return (await target.boundingBox())!;
};
/** Chỗ của `target` so với `todo-board`. */
async function spotOf(page: Page, target: Locator): Promise<Spot> {
  const origin = await boxOf(board(page));
  const box = await boxOf(target);
  return { x: box.x - origin.x, y: box.y - origin.y };
}
const near = (a: Spot, b: Spot) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
async function expectSpot(page: Page, target: Locator, want: Spot) {
  await expect
    .poll(async () => {
      const got = await spotOf(page, target);
      return near(got, want) ? "đúng chỗ" : `ở ${JSON.stringify(got)}, cần ${JSON.stringify(want)}`;
    }, T10)
    .toBe("đúng chỗ");
}
async function expectSavedSpot(api: APIRequestContext, stickyId: number, want: Spot) {
  await expect
    .poll(async () => {
      const got = await apiSpot(api, stickyId);
      return got !== null && near(got, want) ? "đã lưu" : `đang lưu ${JSON.stringify(got)}, cần ${JSON.stringify(want)}`;
    }, T10)
    .toBe("đã lưu");
}
async function spotsOf(page: Page, targets: Locator[]) {
  const out: Spot[] = [];
  for (const target of targets) out.push(await spotOf(page, target));
  return out;
}
async function expectSpots(page: Page, targets: Locator[], want: Spot[]) {
  for (const [i, target] of targets.entries()) await expectSpot(page, target, want[i]!);
}
/** Bề ngang bảng đang thấy: từ mép trái của bảng tới mép phải của dải Hôm nay (cùng bề rộng nội dung trang). */
async function visibleWidth(page: Page) {
  const strip = await boxOf(todayStrip(page));
  const origin = await boxOf(board(page));
  const scrolled = await boardScroll(page).evaluate((el) => el.scrollLeft);
  return strip.x + strip.width - (origin.x + scrolled);
}
/** Số điểm của dải tên (bốn góc và giữa) đang bị thứ khác che; 0 = thấy trọn. */
const hiddenBarPoints = (sticky: Locator) =>
  sticky.evaluate((el) => {
    const bar = el.querySelector("header")!;
    bar.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = bar.getBoundingClientRect();
    const points = [
      [r.left + 4, r.top + 4],
      [r.right - 4, r.top + 4],
      [r.left + 4, r.bottom - 4],
      [r.right - 4, r.bottom - 4],
      [r.left + r.width / 2, r.top + r.height / 2],
    ];
    return points.filter(([x, y]) => document.elementFromPoint(x!, y!)?.closest('[data-testid="todo-sticky"]') !== el).length;
  });
async function expectBarsSeen(targets: Locator[]) {
  for (const target of targets) {
    await expect(target).toBeVisible(T10);
    await expect.poll(() => hiddenBarPoints(target), T10).toBe(0);
  }
}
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
/** `data-sticky-id` của sticky nằm trên cùng tại điểm (x, y) của bảng. */
async function topAt(page: Page, x: number, y: number) {
  const origin = await boxOf(board(page));
  return page.evaluate(
    ([px, py]) => Number(document.elementFromPoint(px!, py!)?.closest<HTMLElement>('[data-testid="todo-sticky"]')?.dataset.stickyId ?? 0),
    [origin.x + x, origin.y + y],
  );
}
const expectTopAt = (page: Page, x: number, y: number, id: number) => expect.poll(() => topAt(page, x, y), T10).toBe(id);
/** Chiều cao phải chừa để thấy trọn dải tên của `sticky` (công thức của web). */
const clearance = async (sticky: Locator) => {
  const card = await boxOf(sticky);
  const bar = await boxOf(sticky.locator("header"));
  return Math.max(48, bar.y + bar.height - card.y + 2);
};

// ---- Kéo như người dùng ----

interface Grip {
  dx: number;
  dy: number;
  /** Chỗ con trỏ lúc nhấn, toạ độ cửa sổ. */
  x: number;
  y: number;
}
/** Nhấn chuột ở dòng tên của sticky (sticky con: dưới "Từ: …"), chưa di. */
async function grab(page: Page, sticky: Locator, button: "left" | "right" | "middle" = "left"): Promise<Grip> {
  await sticky.scrollIntoViewIfNeeded();
  const name = await boxOf(sticky.getByRole("heading"));
  const card = await boxOf(sticky);
  const x = name.x + Math.min(20, name.width / 2);
  const y = name.y + name.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down({ button });
  return { dx: x - card.x, dy: y - card.y, x, y };
}
/** Đưa con trỏ (đang giữ) tới chỗ mà sticky sẽ nằm ở `to` của bảng. */
async function hover(page: Page, grip: Grip, to: Spot) {
  const origin = await boxOf(board(page));
  await page.mouse.move(origin.x + to.x + grip.dx, origin.y + to.y + grip.dy, { steps: 12 });
}
async function drag(page: Page, sticky: Locator, to: Spot) {
  const grip = await grab(page, sticky);
  await hover(page, grip, to);
  await page.mouse.up();
}
/** Nhấn tại giữa `from`, kéo đi (dx, dy) rồi thả. */
async function dragFrom(page: Page, from: Locator, dx: number, dy: number) {
  const box = await boxOf(from);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 12 });
  await page.mouse.up();
}

// ---- Lệnh gửi đi, lỗi và trễ (page.route) ----

interface Sent {
  path: string;
  body: string;
}
/** Mọi lệnh dời và đổi kiểu bảng trang gửi từ lúc gọi. */
/** Sự kiện `request` có thể tới sau khi server đã lưu (máy bận): so danh sách có phần tử thì dùng `expect.poll`. */
function layoutWrites(page: Page): Sent[] {
  const seen: Sent[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() === "PUT" && /^\/api\/todo\/(layout|stickies\/\d+\/spot)$/.test(path)) seen.push({ path, body: r.postData() ?? "" });
  });
  return seen;
}
const spotPath = (id: number) => `/api/todo/stickies/${id}/spot`;
async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
/** Giữ lệnh lại cho tới `release()`. */
async function gate(page: Page, url: string, method = "PUT") {
  const held: Route[] = [];
  let open = false;
  await on(page, url, method, async (route) => {
    if (open) await route.continue();
    else held.push(route);
  });
  return {
    held,
    release: async () => {
      open = true;
      for (const route of held) await route.continue();
    },
  };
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

// ---- Trang ----

async function openBoard(page: Page, layout: "grid" | "free" = "grid") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-layout", layout, T10);
}
async function expectLayout(page: Page, layout: "grid" | "free") {
  await expect(board(page)).toHaveAttribute("data-layout", layout, T10);
  await expect(layoutToggle(page)).toHaveText(layout === "free" ? TO_GRID : TO_SAVED, T10);
}
/** Tab thứ hai cùng phiên, kênh đẩy đã nối (các tab của một trình duyệt dùng chung một kết nối). */
async function secondTab(context: BrowserContext, harness: Harness, layout: "grid" | "free"): Promise<Page> {
  const second = await context.newPage();
  await openBoard(second, layout);
  await expect.poll(async () => (await harness.pushConnections()).filter((c) => c.username === "fake-user").length, T10).toBeGreaterThanOrEqual(1);
  return second;
}
async function openMenu(sticky: Locator) {
  await sticky.getByTestId("todo-sticky-actions").click();
}
async function tabTo(page: Page, target: Locator, max = 40) {
  await expect(target).toBeVisible(T10);
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}
const selection = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? "");
const noPageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// ---------------------------------------------------------------------------

test("AC-1 Kéo lần đầu: chỉ sticky được kéo đổi chỗ, tải lại còn nguyên, kéo thêm chỉ đổi sticky đó", async ({ page, harness: _harness }) => {
  const ids: number[] = [];
  const names = [S, T, U, "Mua sắm", "Đọc tài liệu"];
  for (const name of names) ids.push((await seed(page.request, name)).id);
  await openBoard(page);
  await expect(layoutToggle(page)).toHaveText(TO_FREE);
  const cards = ids.map((id) => byId(page, id));

  // Lưới: "Lên trước", "Xuống sau" như 146.
  await openMenu(cards[0]!);
  await expect(page.getByTestId("todo-sticky-up")).toBeVisible();
  await page.getByTestId("todo-sticky-down").click();
  await expect(stickies(page).getByRole("heading")).toHaveText([T, S, U, "Mua sắm", "Đọc tài liệu"], T10);
  await expect(page.getByTestId("todo-sticky-up")).not.toHaveAttribute("aria-disabled", "true", T10);
  await page.getByTestId("todo-sticky-up").click();
  await expect(stickies(page).getByRole("heading")).toHaveText(names, T10);
  await openMenu(cards[0]!);
  await expect(page.getByTestId("todo-sticky-action-row")).toHaveCount(0);

  const before = await spotsOf(page, cards);
  expect(new Set(before.map((s) => Math.round(s.y))).size, "hai hàng").toBe(2);
  const drop = { x: 450, y: before[3]!.y + 160 };
  await drag(page, cards[1]!, drop);
  await expectLayout(page, "free");
  await expectSpot(page, cards[1]!, drop);
  const after = [before[0]!, drop, before[2]!, before[3]!, before[4]!];
  await expectSpots(page, cards, after);
  for (const card of cards) expect(Math.abs((await boxOf(card)).width - 280)).toBeLessThanOrEqual(1);
  await expect(dock(page).getByText(NOW_FREE)).toHaveCount(0);
  await expectSavedSpot(page.request, ids[1]!, drop);

  await page.reload();
  await expectLayout(page, "free");
  await expectSpots(page, cards, after);

  const next = { x: 120, y: drop.y };
  await drag(page, cards[2]!, next);
  await expectSpots(page, cards, [after[0]!, drop, next, after[3]!, after[4]!]);
  await expectSavedSpot(page.request, ids[2]!, next);
});

test("AC-2 Kéo không mất chữ đang gõ, con trỏ, chỗ cuộn và không bôi đen chữ", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S, Array.from({ length: 15 }, (_, i) => `việc số ${i + 1}`));
  const t = await seed(page.request, T);
  await openBoard(page);
  const input = quickAdd(byId(page, s.id));
  await input.fill("gõ dở");
  const scrollTop = () =>
    byId(page, s.id).evaluate((el) => {
      const list = [...el.querySelectorAll<HTMLElement>("div")].find((d) => /(auto|scroll)/.test(getComputedStyle(d).overflowY))!;
      return list.scrollTop;
    });
  await byId(page, s.id).evaluate((el) => {
    [...el.querySelectorAll<HTMLElement>("div")].find((d) => /(auto|scroll)/.test(getComputedStyle(d).overflowY))!.scrollTop = 120;
  });
  await expect(input).toBeFocused();

  await drag(page, byId(page, s.id), { x: 40, y: 100 });
  await expectSpot(page, byId(page, s.id), { x: 40, y: 100 });
  await drag(page, byId(page, t.id), { x: 450, y: 120 });
  await expectSpot(page, byId(page, t.id), { x: 450, y: 120 });
  await expect(input).toHaveValue("gõ dở");
  await expect(input).toBeFocused();
  expect(await selection(page)).toBe("");
  expect(await scrollTop()).toBe(120);
});

test("AC-2 Di dưới 4px, nút phải, nút giữa đều không phải kéo", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await seed(page.request, T);
  await openBoard(page);
  const card = byId(page, s.id);
  const start = await spotOf(page, card);
  const writes = layoutWrites(page);

  const small = await grab(page, card);
  await page.mouse.move(small.x + 2, small.y + 2);
  await page.mouse.up();
  for (const button of ["right", "middle"] as const) {
    const grip = await grab(page, card, button);
    await page.mouse.move(grip.x + 100, grip.y + 120, { steps: 10 });
    await expect(page.locator("[data-dragging]")).toHaveCount(0);
    await expectSpot(page, card, start);
    await page.mouse.up({ button });
    await page.keyboard.press("Escape");
  }
  await expectSpot(page, card, start);
  await expect(board(page)).toHaveAttribute("data-layout", "grid");

  // Mốc: nút trái kéo thật thì đi, và đó là lệnh đầu tiên được gửi.
  await drag(page, card, { x: 100, y: 200 });
  await expectLayout(page, "free");
  await expectSavedSpot(page.request, s.id, { x: 100, y: 200 });
  await expect.poll(() => writes.map((w) => w.path), T10).toEqual(["/api/todo/layout"]);
});

test("AC-2 Kéo bắt đầu từ ⋯, Từ: …, ô ghi nhanh, tên việc hay ô tick thì sticky đứng yên", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S, [P]);
  const childId = await apiOpen(page.request, s.tasks[0]!);
  await apiTask(page.request, childId, "cài docker trên máy mới");
  await apiFree(page.request, [[s.id, 0, 0], [childId, 400, 0]]);
  await openBoard(page, "free");
  const cards = [byId(page, s.id), byId(page, childId)];
  const start = await spotsOf(page, cards);
  const writes = layoutWrites(page);
  const sub = cards[1]!;

  for (const from of [
    sub.getByTestId("todo-sticky-actions"),
    sub.getByTestId("todo-sticky-parent"),
    quickAdd(sub),
    sub.getByTestId("todo-task-toggle"),
  ]) {
    await dragFrom(page, from, 100, 130);
    await expectSpots(page, cards, start);
  }
  await expect(sub.getByTestId("todo-task-toggle")).not.toBeChecked();

  const title = await boxOf(sub.getByText("cài docker trên máy mới", { exact: true }));
  await page.mouse.move(title.x + 2, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(title.x + title.width - 2, title.y + title.height / 2, { steps: 10 });
  await page.mouse.up();
  expect(await selection(page)).toContain("docker");
  await expectSpots(page, cards, start);

  // Mốc: sticky con nắm ở dòng tên thì đi.
  await drag(page, sub, { x: 420, y: 100 });
  await expectSavedSpot(page.request, childId, { x: 420, y: 100 });
  await expect.poll(() => writes.map((w) => w.path), T10).toEqual([spotPath(childId)]);
});

test("AC-2 Escape, pointercancel hay mất pointer capture lúc đang kéo thì về chỗ cũ, không gửi lệnh", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 600, 0]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  const writes = layoutWrites(page);
  await page.evaluate(() => window.addEventListener("pointerdown", (e) => ((window as unknown as { pid: number }).pid = e.pointerId), true));
  const to = { x: 200, y: 180 };

  for (const cut of ["escape", "pointercancel", "lostpointercapture"] as const) {
    const grip = await grab(page, card);
    await hover(page, grip, to);
    await expectSpot(page, card, to);
    await expect(card).toHaveAttribute("data-dragging", /.*/);
    if (cut === "escape") await page.keyboard.press("Escape");
    else {
      await page.evaluate((kind) => {
        const pointerId = (window as unknown as { pid: number }).pid;
        const holder = [...document.querySelectorAll("*")].find((el) => el.hasPointerCapture(pointerId));
        if (!holder) throw new Error("lúc kéo không có phần tử nào giữ pointer capture");
        if (kind === "pointercancel") holder.dispatchEvent(new PointerEvent("pointercancel", { pointerId, bubbles: true }));
        else holder.releasePointerCapture(pointerId);
      }, cut);
      await page.mouse.move(grip.x + 120, grip.y + 90, { steps: 5 });
    }
    await expectSpot(page, card, { x: 0, y: 0 });
    await expect(page.locator("[data-dragging]")).toHaveCount(0);
    await page.mouse.up();
    await expectSpot(page, card, { x: 0, y: 0 });
  }

  await drag(page, byId(page, t.id), { x: 500, y: 100 });
  await expectSavedSpot(page.request, t.id, { x: 500, y: 100 });
  await expect.poll(() => writes.map((w) => w.path), T10).toEqual([spotPath(t.id)]);
});

test("AC-2 Dải tên đang là form Đổi tên, màu thì không kéo được", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 0, 0]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  const writes = layoutWrites(page);
  await openMenu(card);
  await page.getByTestId("todo-sticky-edit").click();
  const form = page.getByTestId("todo-sticky-edit-form");
  const box = await boxOf(form);
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 204, box.y + 154, { steps: 10 });
  await page.mouse.up();
  await expectSpot(page, card, { x: 0, y: 0 });

  // Nhấn ở chỗ trống của form làm ô tên mất focus; form 146 chỉ nghe Escape khi focus ở trong form.
  await page.getByTestId("todo-sticky-edit-name").focus();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await drag(page, card, { x: 200, y: 150 });
  await expectSavedSpot(page.request, s.id, { x: 200, y: 150 });
  expect(writes).toHaveLength(1);
});

test("AC-3 Kéo quá mép trái, mép trên, mép phải thì dừng ở mép, viền focus còn chỗ", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 300, 100]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  const right = (await visibleWidth(page)) - 280;
  /** Khoảng từ mép sticky tới mép cắt của vùng cuộn: đủ chỗ cho viền focus. */
  const room = async () => {
    const clip = await boxOf(boardScroll(page));
    const box = await boxOf(card);
    return { left: box.x - clip.x, top: box.y - clip.y, right: clip.x + clip.width - (box.x + box.width) };
  };

  await grab(page, card);
  await page.mouse.move(2, 2, { steps: 15 });
  await expectSpot(page, card, { x: 0, y: 0 });
  await page.mouse.up();
  await expectSavedSpot(page.request, s.id, { x: 0, y: 0 });
  expect((await boxOf(card)).y).toBeGreaterThanOrEqual((await boxOf(todayStrip(page))).y + (await boxOf(todayStrip(page))).height);
  expect((await room()).left).toBeGreaterThanOrEqual(3);
  expect((await room()).top).toBeGreaterThanOrEqual(3);

  const grip = await grab(page, card);
  await page.mouse.move(1278, grip.y + 100, { steps: 15 });
  await expectSpot(page, card, { x: right, y: 100 });
  await page.mouse.up();
  await expectSavedSpot(page.request, s.id, { x: Math.round(right), y: 100 });
  expect((await room()).right).toBeGreaterThanOrEqual(3);
});

test("AC-3 Mép phải là mép của sticky xa nhất, tính lúc bắt đầu kéo", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 1400, 200]]);
  await openBoard(page, "free");
  const far = byId(page, t.id);

  const grip = await grab(page, far);
  await page.mouse.move(300, grip.y, { steps: 10 });
  await page.mouse.move(1279, grip.y, { steps: 10 });
  await expectSpot(page, far, { x: 1400, y: 200 });
  await page.mouse.up();

  const other = byId(page, s.id);
  await boardScroll(page).evaluate((el) => (el.scrollLeft = 0));
  const held = await grab(page, other);
  await page.mouse.wheel(3000, 0);
  await expect.poll(() => boardScroll(page).evaluate((el) => el.scrollLeft), T10).toBeGreaterThan(500);
  await page.mouse.move(1278, held.y, { steps: 10 });
  await expectSpot(page, other, { x: 1400, y: 0 });
  await page.mouse.up();
  await expectSavedSpot(page.request, s.id, { x: 1400, y: 0 });
});

test("AC-3 Lăn chuột lúc đang kéo: sticky theo con trỏ, bảng dài đủ, tải lại vẫn ở đó", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 600, 900]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);

  const grip = await grab(page, card);
  await hover(page, grip, { x: 300, y: 300 });
  const pointerY = (await boxOf(card)).y + grip.dy;
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => page.evaluate(() => window.scrollY), T10).toBeGreaterThan(300);
  await expect.poll(async () => Math.abs((await boxOf(card)).y + grip.dy - pointerY), T10).toBeLessThanOrEqual(1);
  const at = await spotOf(page, card);
  expect(at.y).toBeGreaterThan(600);
  await page.mouse.up();
  await expectSpot(page, card, at);
  await expectSavedSpot(page.request, s.id, { x: Math.round(at.x), y: Math.round(at.y) });
  const height = async () => (await boxOf(board(page))).height;
  await expect.poll(height, T10).toBeGreaterThanOrEqual(at.y + (await boxOf(card)).height - 1);
  await card.scrollIntoViewIfNeeded();
  await expect(card).toBeInViewport({ ratio: 0.99 });

  await page.reload();
  await expectLayout(page, "free");
  await expectSpot(page, card, at);

  // Kéo xuống thấp hơn mọi sticky: bảng dài thêm để thấy trọn.
  await page.evaluate(() => window.scrollTo(0, 1e6));
  const again = await grab(page, card);
  await page.mouse.move(again.x, 790, { steps: 10 });
  await page.mouse.wheel(0, 2000);
  await page.mouse.move(again.x + 2, 790, { steps: 2 });
  await page.mouse.up();
  const lowest = await spotOf(page, card);
  expect(lowest.y).toBeGreaterThan((await spotOf(page, byId(page, t.id))).y);
  await expect.poll(height, T10).toBeGreaterThanOrEqual(lowest.y + (await boxOf(card)).height - 1);
  await card.scrollIntoViewIfNeeded();
  await expect(card).toBeInViewport({ ratio: 0.99 });
});

test("AC-3 Khay ở đáy không bị sticky che, cuộn hết trang thì khay không che sticky thấp nhất", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T, ["việc xoá"]);
  await apiFree(page.request, [[s.id, 600, 0], [t.id, 0, 0]]);
  await openBoard(page, "free");
  await task(page, "việc xoá").getByTestId("todo-task-actions").click();
  await page.getByTestId("todo-task-delete").click();
  await expect(dock(page)).toBeVisible(T10);

  const tray = await boxOf(dock(page));
  const origin = await boxOf(board(page));
  const under = { x: tray.x + tray.width / 2 - origin.x - 140, y: tray.y - origin.y - 10 };
  const card = byId(page, s.id);
  await drag(page, card, under);
  await expectSpot(page, card, under);
  await expectHit(undoButton(page));
  await expectHit(dock(page).getByText("Đã xoá “việc xoá”."));

  await page.evaluate(() => window.scrollTo(0, 1e6));
  await expect.poll(async () => (await boxOf(card)).y + (await boxOf(card)).height - (await boxOf(dock(page))).y, T10).toBeLessThanOrEqual(1);
});

test("AC-4 Xếp gọn về lưới rồi Về chỗ đã xếp", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await openBoard(page);
  const cards = [byId(page, s.id), byId(page, t.id)];
  const grid = await spotsOf(page, cards);
  const free = [{ x: 450, y: 250 }, { x: 40, y: 120 }];
  await apiFree(page.request, [[s.id, 450, 250], [t.id, 40, 120]]);
  await page.reload();
  await expectLayout(page, "free");
  await expectSpots(page, cards, free);
  await quickAdd(cards[0]!).fill("gõ dở");

  await layoutToggle(page).click();
  await expectLayout(page, "grid");
  await expectSpots(page, cards, grid);
  await expect(quickAdd(cards[0]!)).toHaveValue("gõ dở");
  await expect(layoutToggle(page)).toBeFocused();
  await expect.poll(async () => (await apiBoard(page.request)).layout, T10).toBe("grid");
  await page.reload();
  await expectLayout(page, "grid");
  await expectSpots(page, cards, grid);

  await layoutToggle(page).click();
  await expectLayout(page, "free");
  await expectSpots(page, cards, free);
});

test("AC-4 Ở lưới đổi thứ tự không đổi chỗ đã xếp, kéo thì thay cách xếp cũ", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 450, 250], [t.id, 40, 120]]);
  await apiGrid(page.request);
  await openBoard(page);
  await expect(layoutToggle(page)).toHaveText(TO_SAVED);
  const cards = [byId(page, s.id), byId(page, t.id)];
  const grid = await spotsOf(page, cards);

  await openMenu(cards[1]!);
  await page.getByTestId("todo-sticky-up").click();
  await expect(stickies(page).getByRole("heading")).toHaveText([T, S], T10);
  await layoutToggle(page).click();
  await expectLayout(page, "free");
  await expectSpots(page, cards, [{ x: 450, y: 250 }, { x: 40, y: 120 }]);
  await layoutToggle(page).click();
  await expectLayout(page, "grid");
  await expectSpots(page, cards, [grid[1]!, grid[0]!]);

  await drag(page, cards[0]!, { x: 500, y: 180 });
  await expectLayout(page, "free");
  await expectSpots(page, cards, [{ x: 500, y: 180 }, grid[0]!]);
  await page.reload();
  await expectSpots(page, cards, [{ x: 500, y: 180 }, grid[0]!]);
});

test("AC-5 Xếp tự do bằng bàn phím: không sticky nào đổi chỗ, focus ở lại nút, khay nói cách kéo", async ({ page, harness: _harness }) => {
  const ids = [(await seed(page.request, S)).id, (await seed(page.request, T)).id];
  await openBoard(page);
  const cards = ids.map((id) => byId(page, id));
  const grid = await spotsOf(page, cards);
  await expect(layoutToggle(page)).toHaveText(TO_FREE);

  await tabTo(page, layoutToggle(page));
  await page.keyboard.press("Enter");
  await expectLayout(page, "free");
  await expect(layoutToggle(page)).toBeFocused();
  await expectSpots(page, cards, grid);
  await expect(dock(page).getByRole("status").filter({ hasText: NOW_FREE })).toBeVisible();
  await page.reload();
  await expectLayout(page, "free");
  await expectSpots(page, cards, grid);
});

test("AC-5 Bốn nút dời xếp hai hàng, dời 32px, đọc toạ độ mới, tải lại vẫn đúng", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 96, 96]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  await openMenu(card);
  const buttons = card.getByTestId("todo-sticky-move-group").getByRole("button");
  await expect(buttons).toHaveText(["Dời trái", "Dời phải", "Dời lên", "Dời xuống"]);
  const tops: number[] = [];
  for (const button of await buttons.all()) tops.push(Math.round((await boxOf(button)).y));
  expect(tops[0]).toBe(tops[1]);
  expect(tops[2]).toBe(tops[3]);
  expect(tops[2]).toBeGreaterThan(tops[0]!);
  await expect(card.getByTestId("todo-sticky-up")).toHaveCount(0);
  await expect(card.getByTestId("todo-sticky-down")).toHaveCount(0);

  let at = { x: 96, y: 96 };
  for (const [way, dx, dy] of [["right", 32, 0], ["down", 0, 32], ["left", -32, 0], ["up", 0, -32], ["right", 32, 0]] as const) {
    at = { x: at.x + dx, y: at.y + dy };
    await moveButton(card, way).focus();
    await page.keyboard.press("Enter");
    await expectSpot(page, card, at);
    await expect(moveButton(card, way)).toBeFocused();
    await expect(moveButton(card, way)).toBeInViewport();
    await expect(live(page, liveSpot(S, at))).toHaveCount(1);
  }
  await expectSavedSpot(page.request, s.id, at);
  await page.reload();
  await expectSpot(page, card, at);
});

test("AC-5 Sát mép thì nút hướng đó aria-disabled", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 0, 0]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  await openMenu(card);
  for (const way of ["left", "up"] as const) await expect(moveButton(card, way)).toHaveAttribute("aria-disabled", "true");
  for (const way of ["right", "down"] as const) await expect(moveButton(card, way)).not.toHaveAttribute("aria-disabled", "true");
  await moveButton(card, "left").focus();
  await page.keyboard.press("Enter");
  await moveButton(card, "right").click();
  await expectSpot(page, card, { x: 32, y: 0 });
  await expect(moveButton(card, "left")).not.toHaveAttribute("aria-disabled", "true");

  const right = Math.round((await visibleWidth(page)) - 280);
  await apiSpotPut(page.request, s.id, right, 0);
  await page.reload();
  await expectSpot(page, card, { x: right, y: 0 });
  await openMenu(card);
  await expect(moveButton(card, "right")).toHaveAttribute("aria-disabled", "true");
  await expect(moveButton(card, "left")).not.toHaveAttribute("aria-disabled", "true");
});

test("AC-5 Giữ Enter ở Dời phải lúc server chậm: đi liên tục, nút không khoá, lưu chỗ cuối", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 64, 64]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  const slow = await gate(page, SPOT_API);
  await openMenu(card);
  await moveButton(card, "right").focus();
  for (let i = 1; i <= 5; i++) {
    await page.keyboard.down("Enter");
    await expectSpot(page, card, { x: 64 + 32 * i, y: 64 });
    await expect(moveButton(card, "right")).not.toHaveAttribute("aria-disabled", "true");
    await expect(moveButton(card, "right")).toBeEnabled();
  }
  await page.keyboard.up("Enter");
  await expect.poll(() => slow.held.length, T10).toBe(1);
  await slow.release();
  await expectSavedSpot(page.request, s.id, { x: 224, y: 64 });
  await page.reload();
  await expectSpot(page, card, { x: 224, y: 64 });
});

test("AC-5 Dời sticky không đổi thứ tự Tab", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 300, 0]]);
  await openBoard(page, "free");
  await drag(page, byId(page, s.id), { x: 450, y: 250 });
  await expectSpot(page, byId(page, s.id), { x: 450, y: 250 });
  await expect(stickies(page).getByRole("heading")).toHaveText([S, T]);
  await quickAdd(byId(page, s.id)).focus();
  await tabTo(page, quickAdd(byId(page, t.id)), 6);
});

test("AC-6 Sticky con mới ở bên phải, được đè sticky bên cạnh nhưng chừa dải tên; thêm nữa vẫn thấy mọi dải", async ({ page, harness: _harness }) => {
  const titles = ["việc một", "việc hai", "việc ba"];
  const s = await seed(page.request, S, titles);
  const n = await seed(page.request, LONG);
  await openBoard(page);
  await layoutToggle(page).click();
  await expectLayout(page, "free");
  const root = byId(page, s.id);
  const next = byId(page, n.id);
  const start = await spotsOf(page, [root, next]);
  expect(start[1]!.x).toBeCloseTo(296, 0);
  const band = await clearance(next);
  expect(band, "tên N dài hai dòng").toBeGreaterThan(50);

  const openChild = async (i: number) => {
    await task(page, titles[i]!).getByTestId("todo-task-actions").click();
    await page.getByTestId("todo-task-open-child").click();
    await expect(quickAdd(child(page, s.tasks[i]!))).toBeFocused(T10);
  };
  await openChild(0);
  const first = child(page, s.tasks[0]!);
  const want = { x: 296, y: start[0]!.y + Math.max(48, band) };
  await expectSpot(page, first, want);
  await expectSpots(page, [root, next], start);
  await expectBarsSeen([root, next, first]);
  await page.reload();
  await expectSpot(page, first, want);

  await openChild(1);
  await openChild(2);
  const origin = await boxOf(board(page));
  await page.mouse.click(origin.x + 750, origin.y + 10);
  await expectBarsSeen([root, next, first, child(page, s.tasks[1]!), child(page, s.tasks[2]!)]);
  await expectSpots(page, [root, next, first], [...start, want]);
});

test("AC-6 Sticky gốc ở cột cuối thì sticky con ở bên trái", async ({ page, harness: _harness }) => {
  await seed(page.request, T);
  await seed(page.request, U);
  const s = await seed(page.request, S, [P]);
  await openBoard(page);
  await layoutToggle(page).click();
  await expectLayout(page, "free");
  const root = byId(page, s.id);
  const at = await spotOf(page, root);
  expect((await visibleWidth(page)) - (at.x + 280), "bên phải không đủ 280px").toBeLessThan(280);

  await task(page, P).getByTestId("todo-task-actions").click();
  await page.getByTestId("todo-task-open-child").click();
  const sub = child(page, s.tasks[0]!);
  await expect(quickAdd(sub)).toBeFocused(T10);
  await expect.poll(async () => Math.round((await spotOf(page, sub)).x), T10).toBe(Math.round(at.x - 296));
  expect((await spotOf(page, sub)).y).toBeGreaterThanOrEqual(at.y + 47);
  await expectSpot(page, root, at);
  await expectBarsSeen([root, sub]);
});

test("AC-6 Thêm sticky: form gần góc trên trái, đứng yên khi tab khác đổi bảng, tạo xong nằm đúng chỗ form", async ({ page, harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 296, 0]]);
  await openBoard(page, "free");
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThanOrEqual(1);
  const cards = [byId(page, s.id), byId(page, t.id)];
  const band = await clearance(cards[0]!);

  await page.getByTestId("todo-add-sticky").click();
  const form = stickyForm(page);
  await expect(form).toBeInViewport();
  const at = { x: 0, y: band };
  await expectSpot(page, form, at);
  await expectSpots(page, cards, [{ x: 0, y: 0 }, { x: 296, y: 0 }]);
  await expectBarsSeen([cards[0]!, cards[1]!]);

  await apiTask(page.request, s.id, "việc từ tab khác");
  await apiSpotPut(page.request, s.id, 600, 0);
  await expect(task(page, "việc từ tab khác")).toBeVisible(T10);
  await expectSpot(page, cards[0]!, { x: 600, y: 0 });
  await expectSpot(page, form, at);

  await page.getByTestId("todo-sticky-name").fill(U);
  await page.getByTestId("todo-sticky-name").press("Enter");
  const made = topic(page, U);
  await expect(quickAdd(made)).toBeFocused(T10);
  await expectSpot(page, made, at);
  await page.reload();
  await expectSpot(page, made, at);
});

test("AC-6 Bảng đang cuộn ngang: form và sticky mới theo phần đang thấy", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 2000, 0]]);
  await openBoard(page, "free");
  await boardScroll(page).evaluate((el) => (el.scrollLeft = 600));
  await page.getByTestId("todo-add-sticky").click();
  const form = stickyForm(page);
  await expect(form).toBeInViewport({ ratio: 0.99 });
  const at = await spotOf(page, form);
  expect(Math.abs(at.x - 600)).toBeLessThanOrEqual(5);
  expect(Math.abs(at.y)).toBeLessThanOrEqual(5);
  await page.getByTestId("todo-sticky-name").fill(U);
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(quickAdd(topic(page, U))).toBeFocused(T10);
  await expectSpot(page, topic(page, U), at);
  await expectSpot(page, byId(page, s.id), { x: 0, y: 0 });
});

test("AC-6 Sticky và sticky con tạo không kèm chỗ vẫn được cấp chỗ theo cùng công thức", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S, [P]);
  await apiFree(page.request, [[s.id, 0, 0]]);
  await openBoard(page, "free");
  const t = await seed(page.request, T);
  const sub = await apiOpen(page.request, s.tasks[0]!);
  await expectSavedSpot(page.request, t.id, { x: 0, y: 67 });
  await expectSavedSpot(page.request, sub, { x: 296, y: 48 });
  await expectSpot(page, byId(page, t.id), { x: 0, y: 67 });
  await expectSpot(page, byId(page, sub), { x: 296, y: 48 });
});

test("AC-7 Đang ghi ở S thì S nằm trên; bấm hay Tab vào T thì T nằm trên; tải lại sticky thấp hơn nằm trên", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S, ["việc 1"]);
  const t = await seed(page.request, T, ["t 1", "t 2", "t 3", "t 4", "t 5"]);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 0, 200]]);
  await openBoard(page, "free");
  const top = byId(page, s.id);
  const low = byId(page, t.id);
  const height = async () => (await boxOf(top)).height;
  for (let i = 2; (await height()) <= 270; i++) {
    expect(i).toBeLessThan(15);
    await quickAdd(top).fill(`việc ${i}`);
    await quickAdd(top).press("Enter");
    await expect(task(page, `việc ${i}`)).toHaveAttribute("data-state", "open", T10);
  }
  await expectSpot(page, low, { x: 0, y: 200 });
  await expectTopAt(page, 5, 230, s.id);

  await task(page, "t 5").getByText("t 5", { exact: true }).click();
  await expectTopAt(page, 5, 230, t.id);
  await quickAdd(top).click();
  await expectTopAt(page, 5, 230, s.id);
  await tabTo(page, low.getByTestId("todo-sticky-actions"));
  await expectTopAt(page, 5, 230, t.id);

  await quickAdd(top).click();
  await expectTopAt(page, 5, 230, s.id);
  await page.reload();
  await expectTopAt(page, 5, 230, t.id);
});

test("AC-7 Mép trên lệch đủ một dải tên thì thấy cả hai dải; bấm chỗ trống thì sticky thấp hơn nằm trên", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S, ["a", "b", "c", "d", "e", "f"]);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 400, 0]]);
  await openBoard(page, "free");
  const big = byId(page, s.id);
  const small = byId(page, t.id);
  // Dải tên cao theo font của máy: lệch đúng một dải thật, không ghi cứng 48px.
  const gap = Math.ceil(await clearance(big));
  await apiSpotPut(page.request, t.id, 0, gap);
  await page.reload();
  await expectSpot(page, small, { x: 0, y: gap });
  await expectBarsSeen([big, small]);
  expect((await boxOf(big)).height).toBeGreaterThan(gap + (await boxOf(small)).height);

  await big.getByRole("heading").click();
  await expect.poll(() => hiddenBarPoints(small), T10).toBe(5);
  const origin = await boxOf(board(page));
  await page.mouse.click(origin.x + 750, origin.y + 10);
  await expectBarsSeen([big, small]);
  await quickAdd(small).click();
  await expect(quickAdd(small)).toBeFocused();
});

test("AC-7 Kéo S lúc con trỏ đang ở ô ghi nhanh của T rồi gõ tiếp thì T nằm trên", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 500, 0], [t.id, 0, 100]]);
  await openBoard(page, "free");
  const input = quickAdd(byId(page, t.id));
  await input.click();
  await drag(page, byId(page, s.id), { x: 40, y: 60 });
  await expectSpot(page, byId(page, s.id), { x: 40, y: 60 });
  await expectTopAt(page, 150, 130, s.id);
  await expect(input).toBeFocused();
  await page.keyboard.type("gõ tiếp");
  await expect(input).toHaveValue("gõ tiếp");
  await expectTopAt(page, 150, 130, t.id);
});

test("AC-7 Nút tiến độ và Từ: … đưa sticky đích đang bị che lên trên cùng", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S, [P]);
  const sub = await apiOpen(page.request, s.tasks[0]!);
  const v = await seed(page.request, T, ["v 1", "v 2", "v 3"]);
  await apiFree(page.request, [[s.id, 0, 0], [sub, 450, 0], [v.id, 450, 30]]);
  await openBoard(page, "free");
  const target = quickAdd(byId(page, sub));
  await expect.poll(() => isHit(target), T10).toBe(false);
  await task(page, P).getByTestId("todo-task-progress").click();
  await expect(target).toBeFocused();
  await expectHit(target);

  await apiSpotPut(page.request, v.id, 0, 60);
  await page.reload();
  await expectSpot(page, byId(page, v.id), { x: 0, y: 60 });
  const row = task(page, P).getByTestId("todo-task-progress");
  await expect.poll(() => isHit(row), T10).toBe(false);
  await byId(page, sub).getByTestId("todo-sticky-parent").click();
  await expect(row).toBeFocused();
  await expectHit(row);
});

test("AC-8 Cửa sổ thu còn 1000: sticky giữ chỗ, chỉ vùng bảng cuộn ngang", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 1096, 0]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  await expectSpot(page, card, { x: 1096, y: 0 });
  await quickAdd(card).fill("gõ dở");

  await page.setViewportSize({ width: 1000, height: 800 });
  await expectSpot(page, card, { x: 1096, y: 0 });
  await expect.poll(() => boardScroll(page).evaluate((el) => el.scrollWidth - el.clientWidth), T10).toBeGreaterThan(300);
  expect(await noPageOverflow(page)).toBe(true);
  const strip = await boxOf(todayStrip(page));
  expect(strip.x + strip.width).toBeLessThanOrEqual(1000);
  await boardScroll(page).evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect(card).toBeInViewport({ ratio: 0.99 });
  await expect(quickAdd(card)).toHaveValue("gõ dở");
});

test("AC-8 Tab, nút tiến độ và Từ: … tự cuộn vùng bảng tới sticky ở ngoài màn", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  const s = await seed(page.request, S, [P]);
  const sub = await apiOpen(page.request, s.tasks[0]!);
  await apiFree(page.request, [[s.id, 0, 0], [sub, 1100, 0]]);
  await openBoard(page, "free");
  const far = quickAdd(byId(page, sub));
  const row = task(page, P).getByTestId("todo-task-progress");
  await expect(far).not.toBeInViewport();

  await quickAdd(byId(page, s.id)).focus();
  await tabTo(page, far, 15);
  await expect(far).toBeInViewport({ ratio: 0.99 });
  await byId(page, sub).getByTestId("todo-sticky-parent").click();
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport({ ratio: 0.99 });
  await row.click();
  await expect(far).toBeFocused();
  await expect(far).toBeInViewport({ ratio: 0.99 });
});

test("AC-8 Dưới 900px là lưới co giãn, không kéo được; trở lại màn lớn thì đúng chỗ cũ", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const ids = [(await seed(page.request, S)).id, (await seed(page.request, T)).id, (await seed(page.request, U)).id];
  await apiFree(page.request, [[ids[0]!, 900, 300], [ids[1]!, 0, 0], [ids[2]!, 500, 100]]);
  await openBoard(page, "free");
  const cards = ids.map((id) => byId(page, id));
  const free = [{ x: 900, y: 300 }, { x: 0, y: 0 }, { x: 500, y: 100 }];
  await expectSpots(page, cards, free);
  await quickAdd(cards[0]!).fill("gõ dở");
  const writes = layoutWrites(page);

  for (const [width, columns] of [[720, 2], [375, 1]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(async () => new Set((await spotsOf(page, cards)).map((s) => Math.round(s.x))).size, T10).toBe(columns);
    await expect(layoutToggle(page)).toBeHidden();
    expect(await noPageOverflow(page)).toBe(true);
    await expect.poll(() => boardScroll(page).evaluate((el) => el.scrollWidth <= el.clientWidth), T10).toBe(true);
    await expect(quickAdd(cards[0]!)).toHaveValue("gõ dở");
    const before = await spotOf(page, cards[0]!);
    const grip = await grab(page, cards[0]!);
    await page.mouse.move(grip.x + 60, grip.y + 90, { steps: 8 });
    await expect(page.locator("[data-dragging]")).toHaveCount(0);
    await page.mouse.up();
    await expectSpot(page, cards[0]!, before);
    await openMenu(cards[1]!);
    await expect(cards[1]!.getByTestId("todo-sticky-up")).toBeVisible();
    await expect(cards[1]!.getByTestId("todo-sticky-down")).toBeVisible();
    await expect(cards[1]!.getByTestId("todo-sticky-move-group")).toBeHidden();
    await openMenu(cards[1]!);
  }

  await page.setViewportSize({ width: 1920, height: 1080 });
  await expectSpots(page, cards, free);
  await expect(quickAdd(cards[0]!)).toHaveValue("gõ dở");
  expect(writes).toHaveLength(0);
});

test("AC-9 Server chậm: thả S rồi T ngay từ lưới, cả hai ở chỗ mới và đều được lưu", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await openBoard(page);
  const layout = await gate(page, LAYOUT_API);
  await drag(page, byId(page, s.id), { x: 40, y: 200 });
  await expectSpot(page, byId(page, s.id), { x: 40, y: 200 });
  await drag(page, byId(page, t.id), { x: 450, y: 220 });
  await expectSpot(page, byId(page, t.id), { x: 450, y: 220 });
  await expectSpot(page, byId(page, s.id), { x: 40, y: 200 });
  await expect.poll(() => layout.held.length, T10).toBe(1);
  await layout.release();
  await expectSavedSpot(page.request, s.id, { x: 40, y: 200 });
  await expectSavedSpot(page.request, t.id, { x: 450, y: 220 });
  await page.reload();
  await expectSpot(page, byId(page, s.id), { x: 40, y: 200 });
  await expectSpot(page, byId(page, t.id), { x: 450, y: 220 });
});

test("AC-9 Thả S ba lần liền: không hai lệnh dời S chạy cùng lúc, chỗ cuối được lưu", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 600, 0]]);
  await openBoard(page, "free");
  const writes = layoutWrites(page);
  const slow = await gate(page, SPOT_API);
  for (const to of [{ x: 40, y: 100 }, { x: 80, y: 180 }, { x: 160, y: 240 }]) {
    await drag(page, byId(page, s.id), to);
    await expectSpot(page, byId(page, s.id), to);
  }
  // Mốc: lệnh của T đã đi mà S vẫn chỉ có một lệnh.
  await drag(page, byId(page, t.id), { x: 600, y: 120 });
  await expect.poll(() => writes.filter((w) => w.path === spotPath(t.id)).length, T10).toBe(1);
  expect(writes.filter((w) => w.path === spotPath(s.id))).toHaveLength(1);
  await slow.release();
  await expectSavedSpot(page.request, s.id, { x: 160, y: 240 });
  await expectSpot(page, byId(page, s.id), { x: 160, y: 240 });
  expect(writes.filter((w) => w.path === spotPath(s.id))).toHaveLength(2);
});

test("AC-9 Đang gửi lệnh khác (đổi thứ tự việc, đưa vào Hôm nay) thì lần kéo vẫn được lưu", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T, ["việc A", "việc B"]);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 450, 0]]);
  await openBoard(page, "free");
  let x = 0;
  for (const [url, act] of [
    [PLACE_API, () => page.getByTestId("todo-task-down").click()],
    [TODAY_API, () => page.getByTestId("todo-task-today").click()],
  ] as const) {
    const slow = await gate(page, url);
    await task(page, "việc A").getByTestId("todo-task-actions").click();
    await act();
    await expect.poll(() => slow.held.length, T10).toBe(1);
    x += 40;
    await drag(page, byId(page, s.id), { x, y: 150 });
    await expectSavedSpot(page.request, s.id, { x, y: 150 });
    await slow.release();
    // Đóng hàng nút còn mở trước vòng sau.
    const row = page.getByTestId("todo-task-action-row");
    if (await row.isVisible()) await task(page, "việc A").getByTestId("todo-task-actions").click();
    await expect(row).toHaveCount(0);
  }
});

test("AC-9 Kéo S rồi bấm Xếp gọn ngay: bảng về lưới, Về chỗ đã xếp cho thấy chỗ vừa kéo", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 0, 0]]);
  await openBoard(page, "free");
  const card = byId(page, s.id);
  const slow = await gate(page, SPOT_API);
  await drag(page, card, { x: 450, y: 200 });
  await layoutToggle(page).click();
  await expect(board(page)).toHaveAttribute("data-layout", "grid", T10);
  await expectSpot(page, card, { x: 0, y: 0 });
  await expect.poll(() => slow.held.length, T10).toBe(1);
  await slow.release();
  await expect.poll(async () => (await apiBoard(page.request)).layout, T10).toBe("grid");
  await expectSavedSpot(page.request, s.id, { x: 450, y: 200 });
  await expect(layoutToggle(page)).toHaveText(TO_SAVED);
  await layoutToggle(page).click();
  await expectLayout(page, "free");
  await expectSpot(page, card, { x: 450, y: 200 });
  await expect(boardError(page)).toHaveCount(0);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây mà đọc lại vẫn chỗ cũ", fail: undefined, timeout: true },
]) {
  test(`AC-9 Lệnh dời lỗi (${mode.label}): về chỗ cũ, khay báo lỗi, kéo lại được`, async ({ page, harness: _harness }) => {
    if (mode.timeout) await page.clock.install();
    const s = await seed(page.request, S);
    await apiFree(page.request, [[s.id, 40, 40]]);
    await openBoard(page, "free");
    const card = byId(page, s.id);
    const held: Route[] = [];
    await on(page, SPOT_API, "PUT", async (route) => {
      if (mode.fail) await mode.fail(route);
      else held.push(route);
    });

    await drag(page, card, { x: 450, y: 200 });
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await expectSpot(page, card, { x: 450, y: 200 });
      await page.clock.fastForward(16_000);
    }
    await expect(boardError(page)).toContainText(errMove(S), T15);
    await expect(boardError(page)).toHaveRole("alert");
    await expectSpot(page, card, { x: 40, y: 40 });
    for (const route of held) await route.abort("connectionfailed").catch(() => undefined);

    await page.unroute(SPOT_API);
    await drag(page, card, { x: 300, y: 160 });
    await expectSavedSpot(page.request, s.id, { x: 300, y: 160 });
    await expectSpot(page, card, { x: 300, y: 160 });
  });
}

test("AC-9 Lỗi ở lần kéo đầu tiên: cả bảng về lưới, lần dời đang chờ bị bỏ, khay chỉ một câu lỗi", async ({ page, harness: _harness }) => {
  const ids = [(await seed(page.request, S)).id, (await seed(page.request, T)).id];
  await openBoard(page);
  const cards = ids.map((id) => byId(page, id));
  const grid = await spotsOf(page, cards);
  const writes = layoutWrites(page);
  const held: Route[] = [];
  await on(page, LAYOUT_API, "PUT", (route) => void held.push(route));
  await drag(page, cards[0]!, { x: 40, y: 200 });
  await drag(page, cards[1]!, { x: 450, y: 220 });
  await expectSpot(page, cards[1]!, { x: 450, y: 220 });
  await expect.poll(() => held.length, T10).toBe(1);
  await respond500(held[0]!);

  await expect(boardError(page)).toContainText(errMove(S), T10);
  await expect(boardError(page)).toHaveCount(1);
  await expect(dock(page).getByRole("alert")).toHaveCount(1);
  await expect(board(page)).toHaveAttribute("data-layout", "grid");
  await expectSpots(page, cards, grid);

  // Mốc: lần kéo mới đi trọn; không lệnh dời nào còn sót từ lúc lỗi.
  await page.unroute(LAYOUT_API);
  await drag(page, cards[0]!, { x: 100, y: 180 });
  await expectSavedSpot(page.request, ids[0]!, { x: 100, y: 180 });
  await expectSpot(page, cards[1]!, grid[1]!);
  await expect.poll(() => writes.map((w) => w.path), T10).toEqual(["/api/todo/layout", "/api/todo/layout"]);
});

test("AC-9 Server đã lưu nhưng mất câu trả lời: sticky ở chỗ mới, không câu lỗi", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 0, 0]]);
  await openBoard(page, "free");
  await on(page, SPOT_API, "PUT", loseResponse);
  const reread = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/todo/board", T10);
  await drag(page, byId(page, s.id), { x: 450, y: 200 });
  await reread;
  await expectSavedSpot(page.request, s.id, { x: 450, y: 200 });
  // Một lần kéo nữa đi trọn thì câu trả lời mất trước đó đã được xử lý xong.
  await page.unroute(SPOT_API);
  await drag(page, byId(page, s.id), { x: 450, y: 240 });
  await expectSavedSpot(page.request, s.id, { x: 450, y: 240 });
  await expectSpot(page, byId(page, s.id), { x: 450, y: 240 });
  await expect(boardError(page)).toHaveCount(0);
});

test("AC-9 Hai tab: mỗi tab kéo một sticky, tab kia đang kéo giữa chừng vẫn theo con trỏ", async ({ page, context, harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [t.id, 450, 0]]);
  await openBoard(page, "free");
  const two = await secondTab(context, harness, "free");

  await drag(page, byId(page, s.id), { x: 0, y: 150 });
  await drag(two, byId(two, t.id), { x: 450, y: 180 });
  for (const tab of [page, two]) {
    await expectSpot(tab, byId(tab, s.id), { x: 0, y: 150 });
    await expectSpot(tab, byId(tab, t.id), { x: 450, y: 180 });
  }

  const grip = await grab(two, byId(two, t.id));
  await hover(two, grip, { x: 500, y: 220 });
  await drag(page, byId(page, s.id), { x: 40, y: 250 });
  await expectSpot(two, byId(two, s.id), { x: 40, y: 250 });
  await expectSpot(two, byId(two, t.id), { x: 500, y: 220 });
  await hover(two, grip, { x: 520, y: 260 });
  await expectSpot(two, byId(two, t.id), { x: 520, y: 260 });
  await two.mouse.up();
  await expectSavedSpot(page.request, t.id, { x: 520, y: 260 });
  await expectSpot(page, byId(page, t.id), { x: 520, y: 260 });
  await expectSavedSpot(page.request, s.id, { x: 40, y: 250 });
});

test("AC-9 Tab còn lưới cũ kéo sau khi tab khác đã xếp: không ghi đè, báo bảng đã đổi", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  const t = await seed(page.request, T);
  await openBoard(page);
  await blindUntilWrite(page);
  await apiFree(page.request, [[s.id, 500, 40], [t.id, 40, 200]]);
  const writes = layoutWrites(page);
  const slow = await gate(page, LAYOUT_API);
  await drag(page, byId(page, s.id), { x: 40, y: 100 });
  await drag(page, byId(page, t.id), { x: 450, y: 220 });
  await expect.poll(() => slow.held.length, T10).toBe(1);
  await slow.release();

  await expect(boardError(page)).toContainText(ERR_PLACE_CHANGED, T10);
  await expectLayout(page, "free");
  await expectSpot(page, byId(page, s.id), { x: 500, y: 40 });
  await expectSpot(page, byId(page, t.id), { x: 40, y: 200 });
  // Mốc: lần kéo mới của tab này đi được; lần dời T đang chờ đã bị bỏ.
  await drag(page, byId(page, s.id), { x: 450, y: 60 });
  await expectSavedSpot(page.request, s.id, { x: 450, y: 60 });
  await expectSavedSpot(page.request, t.id, { x: 40, y: 200 });
  await expect.poll(() => writes.map((w) => w.path), T10).toEqual(["/api/todo/layout", spotPath(s.id)]);
});

test("AC-9 Sticky đang kéo bị xoá hay ẩn từ tab khác thì lần kéo tự huỷ, không lỗi", async ({ page, harness }) => {
  const s = await seed(page.request, S, [P]);
  const sub = await apiOpen(page.request, s.tasks[0]!);
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [sub, 300, 0], [t.id, 600, 0]]);
  await openBoard(page, "free");
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThanOrEqual(1);
  const writes = layoutWrites(page);

  for (const [id, remove] of [
    [t.id, () => apiDeleteSticky(page.request, t.id)],
    [sub, () => apiSetDone(page.request, s.tasks[0]!)],
  ] as const) {
    const grip = await grab(page, byId(page, id));
    await hover(page, grip, { x: 400, y: 150 });
    await remove();
    await expect(byId(page, id)).toHaveCount(0, T10);
    await page.mouse.move(grip.x + 40, grip.y + 40, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator("[data-dragging]")).toHaveCount(0);
  }
  await drag(page, byId(page, s.id), { x: 100, y: 120 });
  await expectSavedSpot(page.request, s.id, { x: 100, y: 120 });
  await expect.poll(() => writes.map((w) => w.path), T10).toEqual([spotPath(s.id)]);
  await expect(boardError(page)).toHaveCount(0);
});

test("AC-9 Đăng xuất rồi người khác đăng nhập: lệnh dời đang chờ không được gửi", async ({ page, harness }) => {
  await createMember(harness, MAI);
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 0, 0]]);
  await openBoard(page, "free");
  const held: Route[] = [];
  await on(page, SPOT_API, "PUT", (route) => void held.push(route));
  await drag(page, byId(page, s.id), { x: 200, y: 100 });
  await expect.poll(() => held.length, T10).toBe(1);
  await drag(page, byId(page, s.id), { x: 300, y: 200 });
  await expectSpot(page, byId(page, s.id), { x: 300, y: 200 });

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  const writes = layoutWrites(page);
  await held[0]!.abort("connectionfailed");
  await page.unroute(SPOT_API);

  await page.getByTestId("login-username").fill(MAI);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("sidebar-user")).toContainText(MAI, T10);
  await page.getByTestId("nav-todo-board").click();
  await page.getByTestId("todo-sticky-name").fill(U);
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(quickAdd(topic(page, U))).toBeFocused(T10);
  await layoutToggle(page).click();
  await expectLayout(page, "free");
  await drag(page, topic(page, U), { x: 200, y: 120 });
  const hers = (await apiBoard(page.request)).stickies[0]!.id;
  await expectSavedSpot(page.request, hers, { x: 200, y: 120 });
  await expect.poll(() => writes.map((w) => w.path), T10).toEqual(["/api/todo/layout", spotPath(hers)]);
});

test("AC-10 Đóng sticky con rồi Hiện lại: đúng chỗ cũ, nằm trên cùng sticky vừa đặt vào đó", async ({ page, harness: _harness }) => {
  await page.clock.install();
  const s = await seed(page.request, S, [P]);
  const sub = await apiOpen(page.request, s.tasks[0]!);
  await apiSetDone(page.request, await apiTask(page.request, sub, "việc con"));
  const t = await seed(page.request, T);
  await apiFree(page.request, [[s.id, 0, 0], [sub, 300, 100], [t.id, 600, 0]]);
  await openBoard(page, "free");

  await byId(page, sub).getByTestId("todo-child-finish").click();
  await expect(byId(page, sub)).toHaveCount(0, T10);
  await drag(page, byId(page, t.id), { x: 300, y: 100 });
  await expectSavedSpot(page.request, t.id, { x: 300, y: 100 });
  await page.clock.runFor(600);
  await page.getByTestId("todo-child-show").click();
  await expectSpot(page, byId(page, sub), { x: 300, y: 100 });
  await expectSpot(page, byId(page, t.id), { x: 300, y: 100 });
  await expectTopAt(page, 320, 130, sub);
});

test("AC-10 Xoá sticky, xoá việc gốc cả nhánh, kéo sticky khác rồi Hoàn tác: về đúng chỗ cũ", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S, [P]);
  const sub = await apiOpen(page.request, s.tasks[0]!);
  await apiTask(page.request, sub, "việc con");
  const t = await seed(page.request, T);
  const u = await seed(page.request, U);
  await apiFree(page.request, [[s.id, 0, 0], [sub, 300, 120], [t.id, 600, 0], [u.id, 600, 220]]);
  await openBoard(page, "free");

  await openMenu(byId(page, u.id));
  await page.getByTestId("todo-sticky-delete").click();
  await expect(byId(page, u.id)).toHaveCount(0, T10);
  await task(page, P).getByTestId("todo-task-actions").click();
  await page.getByTestId("todo-task-delete").click();
  await expect(byId(page, sub)).toHaveCount(0, T10);
  await drag(page, byId(page, t.id), { x: 450, y: 250 });
  await expectSavedSpot(page.request, t.id, { x: 450, y: 250 });

  await undoButton(page).click();
  await expectSpot(page, byId(page, sub), { x: 300, y: 120 });
  await undoButton(page).click();
  await expectSpot(page, byId(page, u.id), { x: 600, y: 220 });
  await expectSpot(page, byId(page, t.id), { x: 450, y: 250 });
  await page.reload();
  await expectSpot(page, byId(page, sub), { x: 300, y: 120 });
  await expectSpot(page, byId(page, u.id), { x: 600, y: 220 });
});

test("AC-10 Sticky con ẩn từ trước lần kéo đầu được hiện lại: có chỗ, thấy dải tên, trang cuộn tới", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  const s = await seed(page.request, S, [P]);
  const sub = await apiOpen(page.request, s.tasks[0]!);
  await apiSetDone(page.request, s.tasks[0]!);
  await openBoard(page);
  await expect(byId(page, sub)).toHaveCount(0);

  // Đưa sticky gốc xuống thấp để chỗ của sticky con nằm ngoài màn khi đang đứng ở đầu trang.
  const grip = await grab(page, byId(page, s.id));
  await page.mouse.move(grip.x, 580, { steps: 10 });
  await page.mouse.wheel(0, 2000);
  await page.mouse.move(grip.x + 2, 580, { steps: 2 });
  await page.mouse.up();
  await expectLayout(page, "free");
  await expect.poll(async () => (await apiSpot(page.request, sub)) !== null, T10).toBe(true);

  await task(page, P).getByTestId("todo-task-progress").click();
  await page.getByTestId("todo-child-show").click();
  const shown = byId(page, sub);
  await expect(quickAdd(shown)).toBeFocused(T10);
  await expect(quickAdd(shown)).toBeInViewport();
  await expectBarsSeen([shown]);
});

test("AC-10 Xoá hết sticky rồi tạo mới: sticky mới thấy ngay, bảng vẫn tự do", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await apiFree(page.request, [[s.id, 600, 600]]);
  await openBoard(page, "free");
  await openMenu(byId(page, s.id));
  await page.getByTestId("todo-sticky-delete").click();
  await expect(stickies(page)).toHaveCount(0, T10);
  await page.getByTestId("todo-sticky-name").fill(U);
  await page.getByTestId("todo-sticky-name").press("Enter");
  const made = topic(page, U);
  await expect(quickAdd(made)).toBeFocused(T10);
  await expect(made).toBeInViewport({ ratio: 0.99 });
  await expectLayout(page, "free");
  await expectSpot(page, made, { x: 0, y: 0 });
});

test("AC-11 Đổi kiểu bảng của người này không đổi bảng của người khác", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI);
  const s = await seed(page.request, S);
  await openBoard(page);
  await drag(page, byId(page, s.id), { x: 450, y: 200 });
  await expectSavedSpot(page.request, s.id, { x: 450, y: 200 });

  await actAs(harness, context, baseURL!, MAI);
  const hers = await seed(page.request, T);
  await openBoard(page);
  await expect(layoutToggle(page)).toHaveText(TO_FREE);
  await layoutToggle(page).click();
  await expectLayout(page, "free");
  await drag(page, byId(page, hers.id), { x: 40, y: 120 });
  await expectSavedSpot(page.request, hers.id, { x: 40, y: 120 });
  await layoutToggle(page).click();
  await expectLayout(page, "grid");

  await actAs(harness, context, baseURL!, "fake-user");
  await openBoard(page, "free");
  await expectSpot(page, byId(page, s.id), { x: 450, y: 200 });
});

/** Đã từng xếp tự do (S, T có chỗ) rồi về lưới. */
async function savedThenGrid(api: APIRequestContext) {
  const s = await seed(api, S);
  const t = await seed(api, T);
  await apiFree(api, [[s.id, 450, 250], [t.id, 40, 120]]);
  await apiGrid(api);
  return { s: s.id, t: t.id, old: [{ x: 450, y: 250 }, { x: 40, y: 120 }] };
}

test("AC-12 Lỡ kéo ở lưới thì lấy lại được cách xếp cũ, sticky tạo sau giữ chỗ đang đứng", async ({ page, harness: _harness }) => {
  const g = await savedThenGrid(page.request);
  const fresh = await seed(page.request, U);
  await openBoard(page);
  const cards = [byId(page, g.s), byId(page, g.t)];
  const stands = await spotOf(page, byId(page, fresh.id));

  await drag(page, cards[0]!, { x: 100, y: 220 });
  await expectLayout(page, "free");
  await expectSavedSpot(page.request, g.s, { x: 100, y: 220 });
  await expect(replaced(page)).toContainText(REPLACED, T10);
  await expect(replaced(page)).toHaveRole("status");
  await expect(restoreButton(page)).toHaveText(RESTORE);
  await restoreButton(page).click();

  await expectLayout(page, "free");
  await expectSpots(page, cards, g.old);
  await expectSpot(page, byId(page, fresh.id), stands);
  await expect(replaced(page)).toHaveCount(0);
  await expect(live(page, RESTORED)).toHaveCount(1);
  await expectSavedSpot(page.request, g.s, g.old[0]!);
  await page.reload();
  await expectLayout(page, "free");
  await expectSpots(page, cards, g.old);
  await expectSpot(page, byId(page, fresh.id), stands);
});

test("AC-12 Bảng chưa từng xếp tự do thì kéo không có câu lấy lại", async ({ page, harness: _harness }) => {
  const s = await seed(page.request, S);
  await openBoard(page);
  await drag(page, byId(page, s.id), { x: 450, y: 200 });
  await expectLayout(page, "free");
  await expectSavedSpot(page.request, s.id, { x: 450, y: 200 });
  await expect(replaced(page)).toHaveCount(0);
  await expect(restoreButton(page)).toHaveCount(0);
});

test("AC-12 Câu và nút mất khi tải lại, đổi kiểu bảng ở thanh trên hay khay có câu khác", async ({ page, harness: _harness }) => {
  const g = await savedThenGrid(page.request);
  await apiTask(page.request, g.t, "việc chuyển");
  await openBoard(page);
  const card = byId(page, g.s);
  const dragFromGrid = async () => {
    await drag(page, card, { x: 100, y: 220 });
    await expect(restoreButton(page)).toBeVisible(T10);
    await expectSavedSpot(page.request, g.s, { x: 100, y: 220 });
  };
  const gone = async () => {
    await expect(replaced(page)).toHaveCount(0, T10);
    await expect(restoreButton(page)).toHaveCount(0);
  };

  await dragFromGrid();
  await page.reload();
  await expectLayout(page, "free");
  await gone();

  await layoutToggle(page).click();
  await expectLayout(page, "grid");
  await dragFromGrid();
  await layoutToggle(page).click();
  await expectLayout(page, "grid");
  await gone();
  await layoutToggle(page).click();
  await expectLayout(page, "free");
  await gone();

  await layoutToggle(page).click();
  await expectLayout(page, "grid");
  await dragFromGrid();
  await task(page, "việc chuyển").getByTestId("todo-task-actions").click();
  await page.getByTestId("todo-task-move-target").selectOption({ label: S });
  await page.getByTestId("todo-task-move").click();
  await expect(page.getByTestId("todo-arrange-status")).toBeVisible(T10);
  await gone();
});

test("AC-12 Lệnh về lưới lỗi: giữ cách xếp mới, nút còn đó để bấm lại", async ({ page, harness: _harness }) => {
  const g = await savedThenGrid(page.request);
  await openBoard(page);
  const cards = [byId(page, g.s), byId(page, g.t)];
  const stands = await spotOf(page, cards[1]!);
  await drag(page, cards[0]!, { x: 100, y: 220 });
  await expectSavedSpot(page.request, g.s, { x: 100, y: 220 });
  await on(page, LAYOUT_API, "PUT", respond500);
  await restoreButton(page).click();
  await expect(dock(page).getByRole("alert")).toContainText(ERR_RESTORE, T10);
  await expectLayout(page, "free");
  await expectSpots(page, cards, [{ x: 100, y: 220 }, stands]);
  await expect(restoreButton(page)).toBeVisible();

  await page.unroute(LAYOUT_API);
  await restoreButton(page).click();
  await expectSpots(page, cards, g.old);
  await expectLayout(page, "free");
});

test("AC-12 Lệnh sang tự do lỗi: bảng ở lưới, bấm lại chỉ gửi lệnh thứ hai và về đúng cách xếp cũ", async ({ page, harness: _harness }) => {
  const g = await savedThenGrid(page.request);
  await openBoard(page);
  const cards = [byId(page, g.s), byId(page, g.t)];
  const grid = await spotsOf(page, cards);
  await drag(page, cards[0]!, { x: 100, y: 220 });
  await expectSavedSpot(page.request, g.s, { x: 100, y: 220 });
  await on(page, LAYOUT_API, "PUT", (route) => ((route.request().postData() ?? "").includes('"free"') ? respond500(route) : route.continue()));
  await restoreButton(page).click();
  await expect(dock(page).getByRole("alert")).toContainText(ERR_RESTORE, T10);
  await expectLayout(page, "grid");
  await expectSpots(page, cards, grid);
  await expect(restoreButton(page)).toBeVisible();

  await page.unroute(LAYOUT_API);
  const writes = layoutWrites(page);
  await restoreButton(page).click();
  await expectLayout(page, "free");
  await expectSpots(page, cards, g.old);
  await expectSavedSpot(page.request, g.t, g.old[1]!);
  expect(writes.map((w) => (JSON.parse(w.body) as { layout?: string }).layout)).toEqual(["free"]);
});

test("AC-12 Tab khác vừa xếp tự do: báo bảng đã đổi, theo tab kia, nút mất", async ({ page, harness: _harness }) => {
  const g = await savedThenGrid(page.request);
  await openBoard(page);
  const cards = [byId(page, g.s), byId(page, g.t)];
  await drag(page, cards[0]!, { x: 100, y: 220 });
  await expectSavedSpot(page.request, g.s, { x: 100, y: 220 });
  const held: Route[] = [];
  await on(page, LAYOUT_API, "PUT", (route) =>
    (route.request().postData() ?? "").includes('"free"') ? void held.push(route) : route.continue(),
  );
  await restoreButton(page).click();
  await expect.poll(() => held.length, T10).toBe(1);
  await apiLayout(page.request, { layout: "free" });
  await apiSpotPut(page.request, g.t, 500, 60);
  await held[0]!.continue();

  await expect(boardError(page)).toContainText(ERR_PLACE_CHANGED, T10);
  await expectLayout(page, "free");
  await expectSpot(page, cards[1]!, { x: 500, y: 60 });
  await expect(restoreButton(page)).toHaveCount(0);
});
