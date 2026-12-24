// @story: 158
// Đóng sticky con: nút "Xong việc gốc", ẩn, "Hiện lại", giữ chữ chưa lưu, lời báo tự mở lại, hai tab, lỗi (AC-1 … AC-11).
// Khoá 500ms và ngưỡng 400ms "Đang lưu…" đo bằng đồng hồ của trang (page.clock), không chờ theo thời gian thật.
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const DONE_API = "**/api/todo/tasks/*/done";

const TOPIC = "setup mac";
const COMMON = "Việc chung";
const P = "cài môi trường dự án";
const FONT = "cài font";
const LONG = "x".repeat(200);
const CUT = `${"x".repeat(60)}…`;

const DAY1 = "2026-12-01";

const FINISH = "Xong việc gốc";
const SHOW = "Hiện lại";
const HELD = "Việc gốc đã xong. Sticky này còn hiện vì có chữ chưa lưu.";
const SAVING = "Đang lưu…";
const ERR_TASK_DONE = "Việc này đã xong. Bỏ tick rồi mở sticky con.";
const allDone = (n: number) => `Đã xong hết ${n} việc.`;
const failed = (title: string) => `Chưa cập nhật được “${title}”. Hãy thử lại.`;
const hiddenNotice = (title: string) => `“${title}” đã xong, sticky con đã ẩn.`;
const whyHidden = (title: string) => `Sticky con “${title}” đang ẩn vì việc gốc đã xong. Hiện lại sẽ bỏ tick việc gốc.`;
const reopened = (title: string, others = 0) =>
  others === 0 ? `“${title}” tự mở lại vì có việc con chưa xong.` : `“${title}” và ${others} việc gốc khác tự mở lại vì có việc con chưa xong.`;
const restoredInHidden = (title: string) => `Đã lấy lại “${title}”, nằm trong sticky con đang ẩn.`;
const restoredHidden = (title: string) => `Đã lấy lại sticky “${title}”, đang ẩn vì việc gốc đã xong.`;
const hiddenLabel = (name: string, done: number, total: number) => `Sticky con ${name} đang ẩn, đã xong ${done} trên ${total} việc`;
const hiddenEmptyLabel = (name: string) => `Sticky con ${name} đang ẩn, chưa có việc nào`;
const goTo = (name: string, done: number, total: number) => `Tới sticky con ${name}, đã xong ${done} trên ${total} việc`;
const refused = (title: string) => `Còn việc chưa xong trong “${title}”.`;
const deletedTask = (title: string) => `Đã xoá “${title}”.`;
const deletedSticky = (name: string, n: number) => `Đã xoá sticky “${name}” cùng ${n} việc chưa xong.`;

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
/** Mở sticky con của `taskId`; trả id sticky con. */
async function apiOpen(api: APIRequestContext, taskId: number): Promise<number> {
  const res = await api.put(`/api/todo/tasks/${taskId}/child`, { data: {} });
  expect(res.ok(), `mở sticky con của ${taskId}: ${res.status()}`).toBe(true);
  return ((await res.json()) as { id: number }).id;
}
/** Đưa vào Hôm nay của `day`; `day` phải là ngày hiện tại của đồng hồ server. */
async function apiChoose(api: APIRequestContext, day: string, taskId: number) {
  const res = await api.put("/api/todo/today/item", { data: { day, item: { kind: "task", id: taskId }, chosen: true } });
  expect(res.ok(), `đưa việc ${taskId} vào Hôm nay ${day}: ${res.status()}`).toBe(true);
}
interface ApiSticky {
  id: number;
  tasks: Array<{ id: number; title: string; doneAt: string | null }>;
}
async function apiTasks(api: APIRequestContext) {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return ((await res.json()) as { stickies: ApiSticky[] }).stickies.flatMap((s) => s.tasks);
}
const apiDone = async (api: APIRequestContext, title: string) => (await apiTasks(api)).find((t) => t.title === title)!.doneAt !== null;
const apiTitles = async (api: APIRequestContext) => (await apiTasks(api)).map((t) => t.title);

/** Sticky `name` với các việc `titles`; trả id sticky và id việc. */
async function seed(api: APIRequestContext, titles: string[], name: string = TOPIC, color = 2) {
  const stickyId = await apiSticky(api, name, color);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}
/** Sticky con của `taskId` với các việc `titles`; `done` việc đầu đã xong. */
async function seedChild(api: APIRequestContext, taskId: number, titles: string[] = [], done = 0) {
  const stickyId = await apiOpen(api, taskId);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  for (const id of ids.slice(0, done)) await apiSetDone(api, id);
  return { stickyId, ids };
}
const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix} ${String(i + 1).padStart(2, "0")}`);

/** Một sticky chủ đề có P, sticky con của P có `n` việc đã xong hết. P chưa xong. */
async function seedReady(api: APIRequestContext, n = 2, title: string = P) {
  const { stickyId, ids } = await seed(api, [title]);
  const sub = await seedChild(api, ids[0]!, numbered("việc", n), n);
  return { stickyId, p: ids[0]!, sub: sub.stickyId, children: sub.ids };
}
/** Ba tầng A (ở chủ đề) → B → C, chưa việc nào xong. */
async function threeLevels(api: APIRequestContext) {
  const { ids } = await seed(api, ["việc A"]);
  const a = ids[0]!;
  const childA = await seedChild(api, a, ["việc B"]);
  const b = childA.ids[0]!;
  const childB = await seedChild(api, b, ["việc C"]);
  return { a, b, c: childB.ids[0]!, childA: childA.stickyId, childB: childB.stickyId };
}
async function finishAll(api: APIRequestContext, idsBottomUp: number[]) {
  for (const id of idsBottomUp) await apiSetDone(api, id);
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
const moveTarget = (page: Page) => page.getByTestId("todo-task-move-target");

const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) =>
  items(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])')) });
const itemToggle = (page: Page, title: string) => item(page, title).getByTestId("todo-today-toggle");
const itemTopic = (page: Page, title: string) => item(page, title).getByTestId("todo-today-topic");

const finish = (scope: Page | Locator) => scope.getByTestId("todo-child-finish");
const finishError = (scope: Page | Locator) => scope.getByTestId("todo-child-finish-error");
const held = (scope: Page | Locator) => scope.getByTestId("todo-child-held");
const hiddenLine = (page: Page) => page.getByTestId("todo-child-hidden");
const showButton = (page: Page) => page.getByTestId("todo-child-show");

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
/** Nút tiến độ của `title` ghi `text` ("3/3"). */
async function expectProgress(page: Page, title: string, text: string) {
  await expect(progress(page, title)).toHaveText(new RegExp(`(^|\\D)${escapeRe(text)}\\s*$`), T10);
}
async function expectState(page: Page, title: string, state: "open" | "done") {
  await expect(task(page, title)).toHaveAttribute("data-state", state, T10);
}

/** Mở bảng với đồng hồ của trang điều khiển được (vẫn chạy bình thường cho tới khi test chỉnh). */
async function openBoard(page: Page) {
  await page.clock.install();
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
}
/** Qua nhịp khoá 500ms sau khi một sticky ẩn: đẩy đồng hồ của trang, không chờ thật. */
const pastLock = (page: Page) => page.clock.runFor(600);
/** Dừng đồng hồ của trang: từ đây thời gian của trang chỉ đi khi test đẩy. */
async function freezeClock(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 60_000);
}
/** Với đồng hồ đã dừng: đẩy từng 2ms (cho trang vẽ) tới khi đọc được `expected`. Tổng thời gian đẩy nhỏ hơn nhiều so với 500ms. */
async function pump<T>(page: Page, read: () => Promise<T>, expected: T) {
  await expect
    .poll(async () => {
      await page.clock.runFor(2);
      return read();
    }, { timeout: 10_000, intervals: [50] })
    .toEqual(expected);
}
/** Bấm "Xong việc gốc" của sticky con `taskId` và chờ nó ẩn kèm câu ở khay. */
async function close(page: Page, taskId: number) {
  await expect(finish(child(page, taskId))).toBeVisible(T10);
  await finish(child(page, taskId)).click();
  await expect(child(page, taskId)).toHaveCount(0, T10);
  await expect(showButton(page)).toBeVisible(T10);
}
async function showAgain(page: Page) {
  await pastLock(page);
  await showButton(page).click();
}
async function deleteTask(page: Page, title: string) {
  await taskMore(page, title).click();
  await page.getByTestId("todo-task-delete").click();
}
async function deleteStickyIn(scope: Locator) {
  await scope.getByTestId("todo-sticky-actions").click();
  await scope.getByTestId("todo-sticky-delete").click();
}
async function openEditor(page: Page, title: string) {
  await taskMore(page, title).click();
  await page.getByTestId("todo-task-rename").click();
  await expect(page.getByTestId("todo-task-edit-input")).toBeFocused();
}
/** Đi bằng phím Tab từ chỗ đang đứng tới `target`. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible(T10);
  for (let i = 0; i < 20; i++) {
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
const holdsFocus = (scope: Locator) => scope.evaluate((el) => el.contains(document.activeElement));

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
      if (n.closest("select option, .sr-only")) continue;
      const r = n.getBoundingClientRect();
      if (r.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`${n.tagName} "${(n.textContent ?? "").slice(0, 30)}"`);
    }
    return out;
  });
}
/** Câu có tên đã cắt: chữ có `CUT`, không có tên đủ, và `title` (ở chính nó hay bên trong) là tên đủ. */
async function expectCutName(sentence: Locator) {
  await expect(sentence).toContainText(CUT, T10);
  await expect(sentence).not.toContainText("x".repeat(61));
  await expect.poll(() => sentence.evaluate((el, full) => [el, ...el.querySelectorAll("[title]")].some((n) => (n.getAttribute("title") ?? "").includes(full)), LONG), T10).toBe(true);
}
const boxOf = async (target: Locator) => (await target.boundingBox())!;
function expectSameSpot(now: { x: number; y: number }, before: { x: number; y: number }, what: string) {
  expect(Math.abs(now.x - before.x), `${what} dời ngang`).toBeLessThanOrEqual(1);
  expect(Math.abs(now.y - before.y), `${what} dời dọc`).toBeLessThanOrEqual(1);
}

// ---------------------------------------------------------------------------
// AC-1

test("AC-1 Xong hết việc con thì có nút", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  const sub = await seedChild(page.request, ids[0]!, ["việc 1", "việc 2"], 1);
  await openBoard(page);
  const card = child(page, ids[0]!);
  await expect(card).toBeVisible(T10);
  await expect(finish(page)).toHaveCount(0);

  const ticks = await hold(page, DONE_API, "PUT");
  await toggle(page, "việc 2").click();
  await expect(toggle(page, "việc 2")).toBeChecked();
  await expect.poll(() => ticks.length, T10).toBe(1);
  await expect(finish(page)).toHaveCount(0);
  await ticks[0]!.continue();

  await expect(finish(card)).toHaveText(FINISH, T10);
  await expect(card).toContainText(allDone(2));
  await expect(card.getByRole("button", { name: `${FINISH} ${P}`, exact: true })).toBeVisible();
  await expect(finish(topic(page))).toHaveCount(0);
  expect(sub.ids).toHaveLength(2);

  await page.reload();
  await expect(finish(child(page, ids[0]!))).toBeVisible(T10);
  await expect(child(page, ids[0]!)).toContainText(allDone(2));
});

test("AC-1 Sticky con trống và sticky chủ đề đã xong hết thì không có nút", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  await seedChild(page.request, ids[0]!);
  await seedChild(page.request, ids[1]!, ["việc 1"], 1);
  const all = await seed(page.request, ["đã xong một", "đã xong hai"], COMMON, 1);
  await finishAll(page.request, all.ids);
  await openBoard(page);
  // Chỉ sticky con có việc đã xong hết mới có nút.
  await expect(finish(child(page, ids[1]!))).toBeVisible(T10);
  await expect(child(page, ids[0]!)).toBeVisible();
  await expect(finish(child(page, ids[0]!))).toHaveCount(0);
  await expect(finish(topic(page, COMMON))).toHaveCount(0);
  await expect(finish(page)).toHaveCount(1);
});

test("AC-1 Đang có chữ chưa lưu hay còn việc chưa xong thì không có nút", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  const card = child(page, r.p);
  const button = finish(card);
  await expect(button).toBeVisible(T10);

  // Chữ ở ô ghi nhanh.
  await quickAddIn(card).fill("đang gõ dở");
  await expect(button).toHaveCount(0);
  await quickAddIn(card).fill("");
  await expect(button).toBeVisible();

  // Đang mở ô sửa tên.
  await openEditor(page, "việc 01");
  await expect(button).toHaveCount(0);
  await page.getByTestId("todo-task-edit-cancel").click();
  await expect(button).toBeVisible();

  // Đang hỏi về đoạn dán.
  await paste(page, quickAddIn(card), "dòng một\ndòng hai");
  await expect(page.getByTestId("todo-paste-confirm")).toBeVisible();
  await expect(button).toHaveCount(0);
  await page.getByTestId("todo-paste-cancel").click();
  await expect(button).toBeVisible();

  // Dòng "Đang lưu", rồi "Chưa lưu".
  const posts = await hold(page, TASKS_API, "POST");
  await quickAddIn(card).fill("việc mới");
  await quickAddIn(card).press("Enter");
  await expect(task(page, "việc mới")).toContainText("Đang lưu", T10);
  await expect(button).toHaveCount(0);
  await expect.poll(() => posts.length, T10).toBe(1);
  await respond500(posts[0]!);
  await expect(task(page, "việc mới")).toContainText("Chưa lưu", T10);
  await expect(button).toHaveCount(0);
  await task(page, "việc mới").getByTestId("todo-task-discard").click();
  await expect(button).toBeVisible();

  // Còn việc chưa xong.
  await apiTask(page.request, r.sub, "việc còn dở");
  await expect(task(page, "việc còn dở")).toBeVisible(T10);
  await expect(button).toHaveCount(0);
});

for (const mode of [
  { label: "sticky thấp", done: 2, expand: false },
  { label: "sticky đầy chiều cao", done: 20, expand: true },
]) {
  test(`AC-1 Hàng nút ở chân sticky không làm ô ghi nhanh và ô tick đổi chỗ: ${mode.label}`, async ({ page, harness: _harness }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const r = await seedReady(page.request, mode.done);
    await openBoard(page);
    const card = child(page, r.p);
    await expect(finish(card)).toBeVisible(T10);
    // Chữ trong ô ghi nhanh làm hàng nút mất mà không đổi gì khác.
    await quickAddIn(card).fill("đang gõ");
    await expect(finish(card)).toHaveCount(0);
    if (mode.expand) {
      await card.getByTestId("todo-done-toggle").click();
      await expect(card.getByTestId("todo-task")).toHaveCount(mode.done);
      await expect(card.getByTestId("todo-sticky-strip")).toBeVisible();
    }
    const boxes = card.getByTestId("todo-task-toggle");
    const input = await boxOf(quickAddIn(card));
    const first = await boxOf(boxes.nth(0));
    const second = await boxOf(boxes.nth(1));

    await quickAddIn(card).fill("");
    await expect(finish(card)).toBeVisible();
    expectSameSpot(await boxOf(quickAddIn(card)), input, "ô ghi nhanh");
    expectSameSpot(await boxOf(boxes.nth(0)), first, "ô tick đầu");
    expectSameSpot(await boxOf(boxes.nth(1)), second, "ô tick thứ hai");

    const button = await boxOf(finish(card));
    const sticky = await boxOf(card);
    expect(button.y + button.height, "nút nằm trong sticky").toBeLessThanOrEqual(sticky.y + sticky.height + 1);
    if (mode.expand) {
      const strip = await boxOf(card.getByTestId("todo-sticky-strip"));
      expect(button.y, "hàng nút ở dưới dải đáy").toBeGreaterThanOrEqual(strip.y + strip.height - 1);
    } else {
      expect(button.y, "hàng nút ở dưới việc cuối").toBeGreaterThan((await boxOf(boxes.last())).y);
    }
  });
}

test("AC-1 Nút tự mất lúc đang giữ focus thì focus về ô ghi nhanh", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  const card = child(page, r.p);
  await expect(finish(card)).toBeVisible(T10);
  await finish(card).focus();
  await expect(finish(card)).toBeFocused();
  await apiTask(page.request, r.sub, "việc từ nơi khác");
  await expect(finish(card)).toHaveCount(0, T10);
  await expect(quickAddIn(card)).toBeFocused();
});

// ---------------------------------------------------------------------------
// AC-2

test("AC-2 Đóng", async ({ page, harness }) => {
  await setVn(harness, DAY1);
  const r = await seedReady(page.request);
  await apiChoose(page.request, DAY1, r.p);
  await openBoard(page);
  await expect(finish(child(page, r.p))).toBeVisible(T10);

  await finish(child(page, r.p)).click();
  await expectState(page, P, "done");
  await expect(item(page, P)).toHaveAttribute("data-state", "done", T10);
  await expect(children(page)).toHaveCount(0);
  await expect(taskMore(page, P)).toBeFocused();
  await expect(hiddenLine(page)).toContainText(hiddenNotice(P));
  await expect(hiddenLine(page)).toHaveRole("status");
  await expect(showButton(page)).toHaveText(SHOW);
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);

  await page.reload();
  await expectState(page, P, "done");
  await expect(item(page, P)).toHaveAttribute("data-state", "done", T10);
  await expect(children(page)).toHaveCount(0);
  await expect(dock(page)).toHaveCount(0);
});

test("AC-2 Đóng chỉ bằng bàn phím", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request, 1);
  await openBoard(page);
  const card = child(page, r.p);
  await expect(finish(card)).toBeVisible(T10);
  await quickAddIn(card).focus();
  await tabTo(page, finish(card));
  await page.keyboard.press("Enter");
  await expect(children(page)).toHaveCount(0, T10);
  await expectState(page, P, "done");
  await expect(taskMore(page, P)).toBeFocused();
  await expect(hiddenLine(page)).toContainText(hiddenNotice(P));
});

test("AC-2 Đã sang chỗ khác trong lúc chờ thì không kéo con trỏ về", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  const held = await hold(page, DONE_API, "PUT");
  await expect(finish(child(page, r.p))).toBeVisible(T10);
  await finish(child(page, r.p)).click();
  await expect.poll(() => held.length, T10).toBe(1);
  await quickAddIn(topic(page)).focus();
  await held[0]!.continue();
  await expect(children(page)).toHaveCount(0, T10);
  await expect(hiddenLine(page)).toContainText(hiddenNotice(P));
  await expect(quickAddIn(topic(page))).toBeFocused();
});

for (const mode of [
  { label: "ô tick ở sticky", box: (page: Page) => toggle(page, P), count: 2 },
  { label: "ô tick ở dải Hôm nay", box: (page: Page) => itemToggle(page, P), count: 2 },
  { label: "sticky con trống", box: (page: Page) => toggle(page, P), count: 0 },
]) {
  test(`AC-2 Tick việc gốc cũng ẩn sticky con: ${mode.label}`, async ({ page, harness }) => {
    await setVn(harness, DAY1);
    const r = await seedReady(page.request, mode.count);
    await apiChoose(page.request, DAY1, r.p);
    await openBoard(page);
    await expect(child(page, r.p)).toBeVisible(T10);

    await mode.box(page).focus();
    await page.keyboard.press("Space");
    await expect(children(page)).toHaveCount(0, T10);
    await expectState(page, P, "done");
    await expect(item(page, P)).toHaveAttribute("data-state", "done");
    await expect(mode.box(page)).toBeFocused();
    await expect(hiddenLine(page)).toContainText(hiddenNotice(P));
    await expect(showButton(page)).toHaveText(SHOW);
  });
}

// ---------------------------------------------------------------------------
// AC-3

test("AC-3 Mỗi lần một tầng", async ({ page, harness: _harness }) => {
  const t = await threeLevels(page.request);
  await apiSetDone(page.request, t.c);
  await openBoard(page);
  await expect(finish(child(page, t.b))).toBeVisible(T10);
  await expect(finish(page)).toHaveCount(1);

  await finish(child(page, t.b)).click();
  await expect(child(page, t.b)).toHaveCount(0, T10);
  await expect(child(page, t.a)).toBeVisible();
  await expectProgress(page, "việc B", "1/1");
  await expect(finish(child(page, t.a))).toBeVisible();
  await expectState(page, "việc A", "open");
  expect(await apiDone(page.request, "việc A")).toBe(false);
  await expect(hiddenLine(page)).toContainText(hiddenNotice("việc B"));

  await pastLock(page);
  await finish(child(page, t.a)).click();
  await expect(children(page)).toHaveCount(0, T10);
  await expectState(page, "việc A", "done");
  await expect(hiddenLine(page)).toContainText(hiddenNotice("việc A"));
});

// ---------------------------------------------------------------------------
// AC-4

test("AC-4 Hiện lại", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await apiSticky(page.request, COMMON, 1);
  await openBoard(page);
  await expectStickies(page, [TOPIC, P, COMMON]);
  await close(page, r.p);
  await expectStickies(page, [TOPIC, COMMON]);

  await showAgain(page);
  await expectStickies(page, [TOPIC, P, COMMON]);
  await expectState(page, P, "open");
  await expectState(page, "việc 01", "done");
  await expectState(page, "việc 02", "done");
  await expect(quickAddIn(child(page, r.p))).toBeFocused();
  await expect(hiddenLine(page)).toHaveCount(0);
  await expect(showButton(page)).toHaveCount(0);
  await expect(finish(child(page, r.p))).toBeVisible();
  await expect.poll(() => apiDone(page.request, P), T10).toBe(false);
});

for (const mode of [
  { label: "ở sticky", box: (page: Page) => toggle(page, P) },
  { label: "ở dải Hôm nay", box: (page: Page) => itemToggle(page, P) },
]) {
  test(`AC-4 Bỏ tick việc gốc ${mode.label} thì sticky con hiện lại`, async ({ page, harness }) => {
    await setVn(harness, DAY1);
    const r = await seedReady(page.request);
    await apiChoose(page.request, DAY1, r.p);
    await apiSetDone(page.request, r.p);
    await openBoard(page);
    await expectState(page, P, "done");
    await expect(children(page)).toHaveCount(0);

    await mode.box(page).focus();
    await page.keyboard.press("Space");
    await expect(child(page, r.p)).toBeVisible(T10);
    await expectState(page, P, "open");
    await expect(mode.box(page)).toBeFocused();
    await expect(finish(child(page, r.p))).toBeVisible();
  });
}

test("AC-4 Ba tầng đã xong thì bỏ tick tầng nào hiện tầng đó", async ({ page, harness: _harness }) => {
  const t = await threeLevels(page.request);
  await finishAll(page.request, [t.c, t.b, t.a]);
  await openBoard(page);
  await expectState(page, "việc A", "done");
  await expect(children(page)).toHaveCount(0);

  await toggle(page, "việc A").click();
  await expect(child(page, t.a)).toBeVisible(T10);
  await expect(child(page, t.b)).toHaveCount(0);
  await expect(children(page)).toHaveCount(1);

  await toggle(page, "việc B").click();
  await expect(child(page, t.b)).toBeVisible(T10);
  await expectTitles(child(page, t.b), ["việc C"]);
});

// ---------------------------------------------------------------------------
// AC-5

test("AC-5 Tìm lại sticky con đã ẩn sau này", async ({ page, harness }) => {
  await harness.setClock("2026-12-01T03:00:00Z");
  const r = await seedReady(page.request, 3);
  await apiSetDone(page.request, r.p);
  for (const [i, title] of numbered("Xong", 25).entries()) {
    await harness.setClock(`2026-12-01T04:${String(i + 1).padStart(2, "0")}:00Z`);
    await apiSetDone(page.request, await apiTask(page.request, r.stickyId, title));
  }
  await openBoard(page);
  await expect(topic(page)).toContainText("Đã xong (26)");
  await expect(children(page)).toHaveCount(0);
  await expect(task(page, P)).toHaveCount(0);

  await topic(page).getByTestId("todo-done-toggle").click();
  await expect(topic(page).getByTestId("todo-task")).toHaveCount(21);
  await expectState(page, P, "done");
  await expectProgress(page, P, "3/3");
  await expect(topic(page).getByTestId("todo-task-progress")).toHaveCount(1);
  await expect(topic(page).getByTestId("todo-done-older")).toContainText("Còn 5 việc xong cũ hơn");
  await expect(progress(page, P)).toHaveAccessibleName(hiddenLabel(P, 3, 3));
  await expect(progress(page, P)).toHaveAttribute("title", hiddenLabel(P, 3, 3));

  await progress(page, P).click();
  await expect(hiddenLine(page)).toContainText(whyHidden(P), T10);
  await expect(showButton(page)).toHaveText(SHOW);
  await expectState(page, P, "done");
  await expect(children(page)).toHaveCount(0);
  expect(await apiDone(page.request, P)).toBe(true);

  await showAgain(page);
  await expect(child(page, r.p)).toBeVisible(T10);
  await expectState(page, P, "open");
});

test("AC-5 Sticky con trống đang ẩn ghi chưa có việc nào", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request, 0);
  await apiSetDone(page.request, r.p);
  await openBoard(page);
  await expectState(page, P, "done");
  await expect(children(page)).toHaveCount(0);
  await expect(progress(page, P)).toHaveAccessibleName(hiddenEmptyLabel(P));
  await expect(progress(page, P)).toHaveAttribute("title", hiddenEmptyLabel(P));
});

// ---------------------------------------------------------------------------
// AC-6

interface Holding {
  readonly label: string;
  /** Để lại chữ chưa lưu trong sticky con; trả các request bị giữ (nếu có). */
  readonly leave: (page: Page, card: Locator) => Promise<Route[]>;
  readonly intact: (page: Page, card: Locator) => Promise<void>;
  /** Bỏ hết chữ bằng tay; con trỏ còn lại trong sticky con. */
  readonly drop: (page: Page, card: Locator, held: Route[]) => Promise<void>;
}
const HOLDINGS: Holding[] = [
  {
    label: "chữ trong ô ghi nhanh",
    leave: async (_page, card) => {
      await quickAddIn(card).fill("chữ đang gõ dở");
      return [];
    },
    intact: async (_page, card) => {
      await expect(quickAddIn(card)).toHaveValue("chữ đang gõ dở");
    },
    drop: async (_page, card) => {
      await quickAddIn(card).fill("");
    },
  },
  {
    label: "ô sửa tên đang mở",
    leave: async (page) => {
      await openEditor(page, "việc 01");
      await page.getByTestId("todo-task-edit-input").fill("tên đang sửa dở");
      return [];
    },
    intact: async (page) => {
      await expect(page.getByTestId("todo-task-edit-input")).toHaveValue("tên đang sửa dở");
    },
    drop: async (page) => {
      await page.getByTestId("todo-task-edit-cancel").click();
    },
  },
  {
    label: "câu hỏi dán nhiều dòng",
    leave: async (page, card) => {
      await paste(page, quickAddIn(card), "dòng một\ndòng hai");
      await expect(page.getByTestId("todo-paste-confirm")).toBeVisible();
      return [];
    },
    intact: async (page) => {
      await expect(page.getByTestId("todo-paste-lines").getByRole("listitem")).toHaveText(["dòng một", "dòng hai"]);
    },
    drop: async (page) => {
      await page.getByTestId("todo-paste-cancel").click();
    },
  },
  {
    label: "dòng Đang lưu",
    leave: async (page, card) => {
      const posts = await hold(page, TASKS_API, "POST");
      await quickAddIn(card).fill("việc đang gửi");
      await quickAddIn(card).press("Enter");
      await expect.poll(() => posts.length, T10).toBe(1);
      return posts;
    },
    intact: async (page) => {
      await expect(task(page, "việc đang gửi")).toContainText("Đang lưu", T10);
    },
    drop: async (page, _card, posts) => {
      await respond500(posts[0]!);
      await task(page, "việc đang gửi").getByTestId("todo-task-discard").click();
    },
  },
  {
    label: "dòng Chưa lưu",
    leave: async (page, card) => {
      await on(page, TASKS_API, "POST", respond500);
      await quickAddIn(card).fill("việc chưa lưu");
      await quickAddIn(card).press("Enter");
      await expect(task(page, "việc chưa lưu")).toContainText("Chưa lưu", T10);
      return [];
    },
    intact: async (page) => {
      await expect(task(page, "việc chưa lưu")).toContainText("Chưa lưu");
    },
    drop: async (page) => {
      await task(page, "việc chưa lưu").getByTestId("todo-task-discard").click();
    },
  },
];

async function expectHeld(page: Page, taskId: number) {
  const card = child(page, taskId);
  await expectState(page, P, "done");
  await expect(card).toBeVisible();
  await expect(held(card)).toHaveText(HELD, T10);
  await expect(finish(card)).toHaveCount(0);
  await expect(hiddenLine(page)).toHaveCount(0);
}
/** Con trỏ còn trong sticky con thì thẻ ở lại; rời đi thì ẩn. */
async function expectHiddenAfterLeaving(page: Page, taskId: number) {
  const card = child(page, taskId);
  await card.hover();
  await expect.poll(() => holdsFocus(card), T10).toBe(true);
  await pastLock(page);
  await expect(card).toBeVisible();
  await expect(hiddenLine(page)).toHaveCount(0);

  await page.mouse.move(0, 0);
  await quickAddIn(topic(page)).focus();
  await expect(card).toHaveCount(0, T10);
  await expect(hiddenLine(page)).toContainText(hiddenNotice(P));
  await expect(showButton(page)).toHaveText(SHOW);
}

for (const holding of HOLDINGS) {
  test(`AC-6 Không mất chữ đang gõ: ${holding.label}, tick ở tab này; bỏ chữ và rời con trỏ thì ẩn`, async ({ page, harness: _harness }) => {
    const r = await seedReady(page.request);
    await openBoard(page);
    const card = child(page, r.p);
    await expect(finish(card)).toBeVisible(T10);
    const kept = await holding.leave(page, card);

    await toggle(page, P).click();
    await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
    await expectHeld(page, r.p);
    await holding.intact(page, card);

    await holding.drop(page, card, kept);
    await expectHiddenAfterLeaving(page, r.p);
  });

  test(`AC-6 Không mất chữ đang gõ: ${holding.label}, tab khác đóng`, async ({ page, context, harness: _harness }) => {
    const r = await seedReady(page.request);
    await openBoard(page);
    const card = child(page, r.p);
    await expect(finish(card)).toBeVisible(T10);
    await holding.leave(page, card);

    const tab2 = await context.newPage();
    await openBoard(tab2);
    await close(tab2, r.p);

    await expectHeld(page, r.p);
    await holding.intact(page, card);
  });
}

for (const mode of [
  {
    label: "Enter để ghi chữ đang gõ",
    title: "chữ đang gõ dở",
    leave: async (_page: Page, card: Locator) => quickAddIn(card).fill("chữ đang gõ dở"),
    save: async (_page: Page, card: Locator) => quickAddIn(card).press("Enter"),
  },
  {
    label: "Thử lại dòng Chưa lưu",
    title: "việc chưa lưu",
    leave: async (page: Page, card: Locator) => {
      await on(page, TASKS_API, "POST", respond500);
      await quickAddIn(card).fill("việc chưa lưu");
      await quickAddIn(card).press("Enter");
      await expect(task(page, "việc chưa lưu")).toContainText("Chưa lưu", T10);
    },
    save: async (page: Page) => {
      await page.unroute(TASKS_API);
      await task(page, "việc chưa lưu").getByTestId("todo-task-retry").click();
    },
  },
]) {
  test(`AC-6 Lưu chữ đang giữ thì việc gốc mở lại, sticky con ở lại: ${mode.label}`, async ({ page, harness: _harness }) => {
    const r = await seedReady(page.request);
    await openBoard(page);
    const card = child(page, r.p);
    await expect(finish(card)).toBeVisible(T10);
    await mode.leave(page, card);
    await toggle(page, P).click();
    await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
    await expectHeld(page, r.p);

    await mode.save(page, card);
    await expectState(page, mode.title, "open");
    await expectState(page, P, "open");
    await expect(card).toBeVisible();
    await expect(held(page)).toHaveCount(0);
    await expect(arrangeStatus(page)).toContainText(reopened(P), T10);
    await expect.poll(() => apiDone(page.request, P), T10).toBe(false);
    await quickAddIn(topic(page)).focus();
    await expect(card).toBeVisible();
  });
}

test("AC-6 Việc gốc của sticky còn giữ chữ không bị gập và Từ: vẫn dẫn tới được", async ({ page, harness }) => {
  await harness.setClock("2026-12-01T03:00:00Z");
  const r = await seedReady(page.request, 1);
  const others = numbered("Xong", 4);
  const ids: number[] = [];
  for (const title of others) ids.push(await apiTask(page.request, r.stickyId, title));
  await openBoard(page);
  const card = child(page, r.p);
  await quickAddIn(card).fill("chữ đang gõ dở");
  await apiSetDone(page.request, r.p);
  for (const [i, id] of ids.entries()) {
    await harness.setClock(`2026-12-01T04:0${i + 1}:00Z`);
    await apiSetDone(page.request, id);
  }
  await expect(topic(page)).toContainText("Đã xong (5)", T10);
  await expect(topic(page).getByTestId("todo-done-toggle")).toHaveAttribute("aria-expanded", "false");
  await expectHeld(page, r.p);
  await expect(progress(page, P)).toHaveAccessibleName(goTo(P, 1, 1));
  await parentLink(card).click();
  await expect(progress(page, P)).toBeFocused();
  await expect(task(page, P)).toBeInViewport();
  await expect(quickAddIn(card)).toHaveValue("chữ đang gõ dở");
});

test("AC-6 Sticky con đang giữ chữ giữ cả các sticky phía trên", async ({ page, harness: _harness }) => {
  const t = await threeLevels(page.request);
  await apiSetDone(page.request, t.c);
  await openBoard(page);
  await quickAddIn(child(page, t.b)).fill("chữ ở tầng dưới");
  await apiSetDone(page.request, t.b);
  await expectState(page, "việc B", "done");
  await apiSetDone(page.request, t.a);
  await expectState(page, "việc A", "done");
  await expect(held(child(page, t.b))).toHaveText(HELD, T10);
  await expect(child(page, t.a)).toBeVisible();
  await expect(child(page, t.b)).toBeVisible();
  await expect(quickAddIn(child(page, t.b))).toHaveValue("chữ ở tầng dưới");
  await expect(hiddenLine(page)).toHaveCount(0);

  await quickAddIn(child(page, t.b)).fill("");
  await page.mouse.move(0, 0);
  await quickAddIn(topic(page)).focus();
  await expect(children(page)).toHaveCount(0, T10);
  // Nhiều sticky ẩn cùng lúc thì báo cái trên cùng.
  await expect(hiddenLine(page)).toContainText(hiddenNotice("việc A"));
});

// ---------------------------------------------------------------------------
// AC-7

/** Ba tầng đã xong hết, B và C ở trong Hôm nay; trang đã mở và không còn sticky con nào. */
async function threeClosed(page: Page, harness: Harness) {
  await setVn(harness, DAY1);
  const t = await threeLevels(page.request);
  await apiChoose(page.request, DAY1, t.b);
  await apiChoose(page.request, DAY1, t.c);
  await finishAll(page.request, [t.c, t.b, t.a]);
  await openBoard(page);
  await expectState(page, "việc A", "done");
  await expect(children(page)).toHaveCount(0);
  return t;
}

test("AC-7 Việc gốc tự mở lại thì có lời báo", async ({ page, harness }) => {
  const t = await threeClosed(page, harness);
  await expect(itemTopic(page, "việc C")).toHaveText("việc B");
  await expect(itemTopic(page, "việc C")).toHaveAttribute("data-color", "2");
  await expect(dock(page)).toHaveCount(0);

  await itemToggle(page, "việc C").click();
  await expect(arrangeStatus(page)).toContainText(reopened("việc B", 1), T10);
  await expect(arrangeStatus(page)).toHaveRole("status");
  await expectState(page, "việc A", "open");
  await expect(child(page, t.a)).toBeVisible();
  await expect(child(page, t.b)).toBeVisible();
  await expectState(page, "việc B", "open");
});

test("AC-7 Tự bỏ tick một việc gốc thì không báo chính việc đó", async ({ page, harness }) => {
  const t = await threeClosed(page, harness);
  await itemToggle(page, "việc B").click();
  // Chỉ việc A (không do tay bỏ tick) được báo.
  await expect(arrangeStatus(page)).toContainText(reopened("việc A"), T10);
  await expect(arrangeStatus(page)).not.toContainText("việc B");
  await expect(child(page, t.a)).toBeVisible();
});

test("AC-7 Tự bỏ tick việc gốc trên cùng thì không có lời báo", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await apiSetDone(page.request, r.p);
  await openBoard(page);
  await expect(children(page)).toHaveCount(0);
  await toggle(page, P).click();
  await expect(child(page, r.p)).toBeVisible(T10);
  await expect.poll(() => apiDone(page.request, P), T10).toBe(false);
  await expect(arrangeStatus(page)).toHaveCount(0);
});

test("AC-7 Ghi việc mới làm việc gốc tự mở lại thì có lời báo", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await apiSetDone(page.request, r.p);
  await openBoard(page);
  await expect(children(page)).toHaveCount(0);
  await apiTask(page.request, r.sub, "việc mới");
  await expect(arrangeStatus(page)).toContainText(reopened(P), T10);
  await expectState(page, P, "open");
  await expectState(page, "việc mới", "open");
  await expect(child(page, r.p)).toBeVisible();
});

test("AC-7 Chuyển việc tới làm việc gốc tự mở lại thì lời báo thay câu đã chuyển", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await seed(page.request, ["việc X"], COMMON, 1);
  await openBoard(page);
  await expect(child(page, r.p)).toBeVisible(T10);
  // Sticky con còn hiện dù việc gốc đã xong (đang giữ chữ) thì vẫn là đích chuyển được.
  await quickAddIn(child(page, r.p)).fill("chữ đang gõ dở");
  await apiSetDone(page.request, r.p);
  await expectHeld(page, r.p);

  await taskMore(page, "việc X").click();
  await moveTarget(page).selectOption({ label: `${P} (từ ${TOPIC})` });
  await page.getByTestId("todo-task-move").click();
  await expect(arrangeStatus(page)).toContainText(reopened(P), T10);
  await expect(arrangeStatus(page)).not.toContainText("Đã chuyển");
  await expectState(page, P, "open");
  await expectState(page, "việc X", "open");
});

test("AC-7 Hoàn tác việc làm việc gốc tự mở lại thì lời báo thay câu đã lấy lại, Hoàn tác vẫn khoá một nhịp", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, "việc Y"]);
  await seedChild(page.request, ids[0]!, ["việc X"]);
  await openBoard(page);
  await deleteTask(page, "việc Y");
  await expect(undoBar(page)).toContainText(deletedTask("việc Y"), T10);
  await deleteTask(page, "việc X");
  await expect(undoBar(page)).toContainText(deletedTask("việc X"), T10);
  await toggle(page, P).click();
  await expect(children(page)).toHaveCount(0, T10);
  await expect(showButton(page)).toBeVisible();

  await freezeClock(page);
  await undoButton(page).click();
  await pump(page, async () => (await arrangeStatus(page).count()) === 1 && ((await arrangeStatus(page).textContent()) ?? "").includes(reopened(P)), true);
  await expect(undoBar(page)).toContainText(deletedTask("việc Y"));
  await expect(undoButton(page)).toBeDisabled();
  await expect(dock(page)).not.toContainText("Đã lấy lại");
  await pastLock(page);
  await expect(undoButton(page)).toBeEnabled();
  await expectState(page, P, "open");
  await expectState(page, "việc X", "open");
});

test("AC-7 Hoàn tác sticky con làm việc gốc tự mở lại thì có lời báo", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await seedChild(page.request, ids[0]!, ["việc còn dở"]);
  await openBoard(page);
  await deleteStickyIn(child(page, ids[0]!));
  await expect(children(page)).toHaveCount(0);
  await toggle(page, P).click();
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
  await expectState(page, P, "done");

  await undoButton(page).click();
  await expect(arrangeStatus(page)).toContainText(reopened(P), T10);
  await expectState(page, P, "open");
  await expectTitles(child(page, ids[0]!), ["việc còn dở"]);
});

test("AC-7 Lời báo tự mở lại không thay câu lỗi", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await apiTask(page.request, r.stickyId, "việc Y");
  await apiSetDone(page.request, r.p);
  await openBoard(page);
  await expect(children(page)).toHaveCount(0);
  await on(page, "**/api/todo/tasks/*/deleted", "PUT", respond500);
  await deleteTask(page, "việc Y");
  await expect(boardError(page)).toContainText("Chưa xoá được “việc Y”", T10);

  await apiTask(page.request, r.sub, "việc mới");
  await expectState(page, P, "open");
  await expect(child(page, r.p)).toBeVisible();
  await expect(boardError(page)).toContainText("Chưa xoá được “việc Y”");
  await expect(arrangeStatus(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-8

test("AC-8 Hai tab: đóng và hiện lại thấy ở cả hai", async ({ page, context, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  const tab2 = await context.newPage();
  await openBoard(tab2);
  await expect(finish(child(page, r.p))).toBeVisible(T10);
  await expect(finish(child(tab2, r.p))).toBeVisible(T10);

  await finish(child(page, r.p)).click();
  for (const tab of [page, tab2]) {
    await expect(children(tab)).toHaveCount(0, T10);
    await expect(hiddenLine(tab)).toContainText(hiddenNotice(P), T10);
    await expect(showButton(tab)).toHaveText(SHOW);
  }

  await showAgain(tab2);
  for (const tab of [page, tab2]) await expect(child(tab, r.p)).toBeVisible(T10);
  await expect(hiddenLine(page)).toHaveCount(0);
  await expect(showButton(page)).toHaveCount(0);
});

test("AC-8 Hai tab: tab kia vừa ghi thêm việc con thì đóng bị từ chối", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  await expect(finish(child(page, r.p))).toBeVisible(T10);
  await blindUntilWrite(page, "PUT");
  await apiTask(page.request, r.sub, "việc từ tab khác");

  await finish(child(page, r.p)).click();
  await expect(boardError(page)).toContainText(refused(P), T10);
  await expectState(page, P, "open");
  await expect(child(page, r.p)).toBeVisible();
  await expectState(page, "việc từ tab khác", "open");
  await expect(hiddenLine(page)).toHaveCount(0);
  expect(await apiDone(page.request, P)).toBe(false);
});

test("AC-8 Hai tab: mở sticky con từ bảng cũ của việc đã đóng", async ({ page, context, harness: _harness }) => {
  const { ids } = await seed(page.request, [P]);
  await openBoard(page);
  const tab2 = await context.newPage();
  await openBoard(tab2);
  await blindUntilWrite(tab2, "PUT");

  await taskMore(page, P).click();
  await page.getByTestId("todo-task-open-child").click();
  await expect(child(page, ids[0]!)).toBeVisible(T10);
  await toggle(page, P).click();
  await expect(children(page)).toHaveCount(0, T10);
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);

  await taskMore(tab2, P).click();
  await tab2.getByTestId("todo-task-open-child").click();
  await expect(dock(tab2)).toContainText(ERR_TASK_DONE, T10);
  await expectState(tab2, P, "done");
  await expect(children(tab2)).toHaveCount(0);

  await toggle(tab2, P).click();
  await expect(child(tab2, ids[0]!)).toBeVisible(T10);
  await expect.poll(() => apiDone(page.request, P), T10).toBe(false);
  await expect(quickAddIn(child(tab2, ids[0]!))).not.toBeFocused();
  await expect(toggle(tab2, P)).toBeFocused();
});

// ---------------------------------------------------------------------------
// AC-9

test("AC-9 Server chậm: chỉ một request, quá 400ms thì ghi Đang lưu", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  const card = child(page, r.p);
  await expect(finish(card)).toBeVisible(T10);
  const puts = recordRequests(page, "PUT", /\/done$/);
  const held = await hold(page, DONE_API, "PUT");
  await freezeClock(page);

  await finish(card).click();
  await pump(page, async () => held.length, 1);
  await expect(finish(card)).toHaveAttribute("aria-disabled", "true");
  await finish(card).click({ force: true });
  await page.clock.runFor(200);
  await expect(card).toContainText(allDone(2));
  await expect(card).not.toContainText(SAVING);
  await page.clock.runFor(400);
  await expect(card).toContainText(SAVING);
  await expect(card).not.toContainText(allDone(2));
  await expect(card).toBeVisible();

  await held[0]!.continue();
  await pump(page, () => children(page).count(), 0);
  expect(puts).toHaveLength(1);
});

test("AC-9 Trong 500ms sau khi một sticky ẩn thì bấm Xong việc gốc và Hiện lại không có tác dụng", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P, FONT]);
  await seedChild(page.request, ids[0]!, ["việc 1"], 1);
  await seedChild(page.request, ids[1]!, ["việc 2"], 1);
  await openBoard(page);
  await expect(finish(page)).toHaveCount(2, T10);
  const puts = recordRequests(page, "PUT", /\/done$/);
  await freezeClock(page);

  await finish(child(page, ids[0]!)).click();
  await pump(page, () => child(page, ids[0]!).count(), 0);
  await pump(page, () => showButton(page).count(), 1);
  await finish(child(page, ids[1]!)).click({ force: true });
  await showButton(page).click({ force: true });
  await page.clock.runFor(100);
  await expect(child(page, ids[1]!)).toBeVisible();
  await expect(child(page, ids[0]!)).toHaveCount(0);
  await expectState(page, FONT, "open");

  await page.clock.runFor(500);
  await finish(child(page, ids[1]!)).click();
  await pump(page, () => child(page, ids[1]!).count(), 0);
  // Hai lần bấm trong nhịp khoá không gửi gì: chỉ có hai lần đóng.
  expect(puts).toHaveLength(2);
  await expect.poll(() => apiDone(page.request, FONT), T10).toBe(true);
  expect(await apiDone(page.request, P)).toBe(true);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  test(`AC-9 Lỗi khi đóng: ${mode.label}`, async ({ page, harness: _harness }) => {
    const r = await seedReady(page.request);
    await openBoard(page);
    const card = child(page, r.p);
    await expect(finish(card)).toBeVisible(T10);
    const held: Route[] = [];
    await on(page, DONE_API, "PUT", (route) => (mode.fail ? mode.fail(route) : void held.push(route)));

    await finish(card).click();
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await page.clock.fastForward(16_000);
    }
    await expect(finishError(card)).toContainText(failed(P), T10);
    await expect(finishError(card)).toHaveRole("alert");
    await expect(card).toBeVisible();
    await expectState(page, P, "open");
    await expect(hiddenLine(page)).toHaveCount(0);
    expect(await apiDone(page.request, P)).toBe(false);

    await page.unroute(DONE_API);
    await finish(card).click();
    await expect(children(page)).toHaveCount(0, T10);
    await expectState(page, P, "done");
    await expect(finishError(page)).toHaveCount(0);
  });
}

test("AC-9 Server đã lưu nhưng mất câu trả lời thì như đóng thành công", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  await expect(finish(child(page, r.p))).toBeVisible(T10);
  await on(page, DONE_API, "PUT", loseResponse);
  await finish(child(page, r.p)).click();
  await expect(children(page)).toHaveCount(0, T10);
  await expectState(page, P, "done");
  await expect(hiddenLine(page)).toContainText(hiddenNotice(P));
  await expect(finishError(page)).toHaveCount(0);
  await expect(page.getByTestId("todo-tick-error")).toHaveCount(0);
  await expect(boardError(page)).toHaveCount(0);
  await expect(dock(page)).not.toContainText("Chưa cập nhật được");
});

test("AC-9 Hiện lại lỗi thì sticky con vẫn ẩn và bấm lại được", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  await close(page, r.p);
  await on(page, DONE_API, "PUT", respond500);

  await showAgain(page);
  await expect(dock(page).getByRole("alert")).toContainText(failed(P), T10);
  await expect(showButton(page)).toBeVisible();
  await expect(children(page)).toHaveCount(0);
  await expectState(page, P, "done");

  await page.unroute(DONE_API);
  await showAgain(page);
  await expect(child(page, r.p)).toBeVisible(T10);
  await expectState(page, P, "open");
  await expect(dock(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// AC-10

for (const mode of [
  { label: "xoá việc gốc", act: (page: Page) => deleteTask(page, P), bar: deletedTask(P) },
  { label: "xoá sticky chứa việc gốc", act: (page: Page) => deleteStickyIn(topic(page)), bar: deletedSticky(TOPIC, 1) },
]) {
  test(`AC-10 Xoá và hoàn tác khi có sticky con đang ẩn: ${mode.label}`, async ({ page, harness: _harness }) => {
    const r = await seedReady(page.request, 3);
    await apiTask(page.request, r.stickyId, "việc Q");
    await apiSetDone(page.request, r.p);
    await openBoard(page);
    await expectState(page, P, "done");
    await expect(children(page)).toHaveCount(0);

    await mode.act(page);
    await expect(undoBar(page)).toContainText(mode.bar, T10);
    await expect(undoBar(page)).not.toContainText("sticky con");
    await undoButton(page).click();
    await expectState(page, P, "done");
    await expect(children(page)).toHaveCount(0);
    await expectProgress(page, P, "3/3");

    await progress(page, P).click();
    await showAgain(page);
    await expect(child(page, r.p)).toBeVisible(T10);
    await expectTitles(child(page, r.p), ["việc 03", "việc 02", "việc 01"]);
  });
}

test("AC-10 Chuyển sang… không liệt kê sticky con đang ẩn", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await apiTask(page.request, r.stickyId, "việc Q");
  await apiSticky(page.request, COMMON, 1);
  await apiSetDone(page.request, r.p);
  await openBoard(page);
  await expect(children(page)).toHaveCount(0);
  await taskMore(page, "việc Q").click();
  await expect(moveTarget(page).locator("option")).toHaveText(["Chuyển sang…", COMMON]);
});

test("AC-10 Lên trước, Xuống sau chỉ tính sticky đang hiện", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [P], "S1", 1);
  await apiSticky(page.request, "S2", 3);
  await seedChild(page.request, ids[0]!, ["việc 1"], 1);
  await apiSetDone(page.request, ids[0]!);
  await openBoard(page);
  await expectStickies(page, ["S1", "S2"]);

  const down = page.getByTestId("todo-sticky-down");
  const up = page.getByTestId("todo-sticky-up");
  await topic(page, "S1").getByTestId("todo-sticky-actions").click();
  await down.click();
  await expectStickies(page, ["S2", "S1"]);
  await expect(down).toBeDisabled();
  await expect(up).not.toHaveAttribute("aria-disabled", "true", T10);
  await up.click();
  await expectStickies(page, ["S1", "S2"]);
});

test("AC-10 Hoàn tác việc đã xong nằm trong sticky con đang ẩn", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  await deleteTask(page, "việc 01");
  await expect(undoBar(page)).toContainText(deletedTask("việc 01"), T10);
  await close(page, r.p);

  await undoButton(page).click();
  await expect(dock(page)).toContainText(restoredInHidden("việc 01"), T10);
  await expect(children(page)).toHaveCount(0);
  await expectState(page, P, "done");
  await showAgain(page);
  await expect(child(page, r.p)).toBeVisible(T10);
  await expectState(page, "việc 01", "done");
});

test("AC-10 Hoàn tác sticky con mà việc gốc đã xong", async ({ page, harness: _harness }) => {
  const r = await seedReady(page.request);
  await openBoard(page);
  await deleteStickyIn(child(page, r.p));
  await expect(children(page)).toHaveCount(0);
  await toggle(page, P).click();
  await expect.poll(() => apiDone(page.request, P), T10).toBe(true);
  await expectState(page, P, "done");

  await undoButton(page).click();
  await expect(dock(page)).toContainText(restoredHidden(P), T10);
  await expect(children(page)).toHaveCount(0);
  await expectState(page, P, "done");
  expect(await apiTitles(page.request)).toContain("việc 01");
  await showAgain(page);
  await expect(child(page, r.p)).toBeVisible(T10);
  await expectTitles(child(page, r.p), ["việc 02", "việc 01"]);
});

// ---------------------------------------------------------------------------
// AC-11

for (const width of [1280, 720, 375]) {
  test(`AC-11 Màn hẹp và tên dài: ${width}px`, async ({ page, harness: _harness }) => {
    await page.setViewportSize({ width, height: 800 });
    const r = await seedReady(page.request, 2, LONG);
    await openBoard(page);
    const card = child(page, r.p);
    const noOverflow = async (area: Locator) => expect(await overflowsOf(area)).toEqual([]);
    const dockFits = async () => {
      await expect(showButton(page)).toBeInViewport({ ratio: 1 });
      await noOverflow(dock(page));
    };

    await expect(finish(card)).toBeVisible(T10);
    await expect(card).toContainText(allDone(2));
    await finish(card).scrollIntoViewIfNeeded();
    await noOverflow(card);

    await on(page, DONE_API, "PUT", respond500);
    await finish(card).click();
    await expectCutName(finishError(card));
    await noOverflow(card);
    await page.unroute(DONE_API);

    await finish(card).click();
    await expect(children(page)).toHaveCount(0, T10);
    await expectCutName(hiddenLine(page));
    await dockFits();

    await on(page, DONE_API, "PUT", respond500);
    await showAgain(page);
    await expectCutName(dock(page).getByRole("alert"));
    await dockFits();
    await page.unroute(DONE_API);

    // Tải lại cho khay trống rồi mới bấm tiến độ.
    await page.reload();
    await progress(page, LONG).click();
    await expect(hiddenLine(page)).toContainText("đang ẩn vì việc gốc đã xong", T10);
    await expectCutName(hiddenLine(page));
    await dockFits();

    await apiTask(page.request, r.sub, "việc mới");
    await expectCutName(arrangeStatus(page));
    await noOverflow(dock(page));
  });
}
