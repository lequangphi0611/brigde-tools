// @story: 146
// Lát a: sửa, xoá và hoàn tác, gập việc đã xong (AC-1 … AC-11, AC-14, 404 chéo người của AC-15).
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const DONE_API = "**/api/todo/tasks/*/done";
const TASK_API = "**/api/todo/tasks/*";
const STICKY_API = "**/api/todo/stickies/*";
const TASK_DELETED_API = "**/api/todo/tasks/*/deleted";
const STICKY_DELETED_API = "**/api/todo/stickies/*/deleted";

const STICKY = "Việc chung";
const OTHER = "Dự án";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

const COLOR_NAMES = ["Vàng chanh", "Xanh trời", "Hồng", "Xanh ngọc", "Tím", "Nâu cát"];
const OLD_FORM_NOTE = "Hiện chưa sửa hay xoá được sticky";
const ERR_TASK_EMPTY = "Hãy đặt tên cho việc.";
const ERR_TASK_SERVER = "Chưa lưu được tên mới. Hãy bấm Lưu lần nữa.";
const ERR_STICKY_EMPTY = "Hãy đặt tên cho sticky.";
const ERR_STICKY_SERVER = "Chưa lưu được sticky. Hãy bấm Lưu lần nữa.";
const ERR_UNDO = "Chưa hoàn tác được. Hãy thử lại.";
const ERR_UNDO_LIMIT = "Đã đủ 20 sticky. Xoá bớt một sticky rồi hoàn tác lại.";
const ERR_UNDO_STICKY_GONE = "Sticky chứa việc này đã bị xoá nên chưa lấy lại được việc.";
const ERR_TASK_GONE = "Việc này không còn trên bảng.";
const SAVED_THEN_DELETED = "Việc này đã được lưu rồi bị xoá.";
const ORPHAN_TITLE = "Việc chưa lưu của sticky đã bị xoá";
const ORPHAN_BODY = "Sticky chứa các việc này không còn trên bảng. Hãy chép lại chữ bạn cần rồi bấm Bỏ.";

const errUndoName = (name: string) => `Đã có sticky “${name}”. Đổi tên sticky đó rồi hoàn tác lại.`;
const deletedTask = (title: string) => `Đã xoá “${title}”.`;
const deletedSticky = (name: string, open: number) =>
  open === 0 ? `Đã xoá sticky “${name}”.` : `Đã xoá sticky “${name}” cùng ${open} việc chưa xong.`;
const blockedReason = (n: number) => `Còn ${n} việc chưa lưu xong. Hãy thử lại hoặc bỏ chúng trước.`;

interface ApiTask {
  id: number;
  title: string;
  createdAt: string;
  doneAt: string | null;
}
interface ApiSticky {
  id: number;
  name: string;
  color: number;
  tasks: ApiTask[];
}

// ---- Dữ liệu "Given" qua API thật của app fake (route ghi của 145) ----

let keySeq = 0;
/** Khoá phía client của dữ liệu gieo: 32 ký tự hex, không trùng trong một lần chạy. */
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
async function apiSetDone(api: APIRequestContext, taskId: number) {
  const res = await api.put(`/api/todo/tasks/${taskId}/done`, { data: { done: true } });
  expect(res.ok(), `tick việc ${taskId}: ${res.status()}`).toBe(true);
}
async function apiBoard(api: APIRequestContext): Promise<ApiSticky[]> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return ((await res.json()) as { stickies: ApiSticky[] }).stickies;
}
const apiTitles = async (api: APIRequestContext) => (await apiBoard(api)).flatMap((s) => s.tasks.map((t) => t.title));
/** id, createdAt, doneAt của từng việc: những thứ sửa, hoàn tác không được đổi. */
const apiStamps = async (api: APIRequestContext) =>
  (await apiBoard(api))
    .flatMap((s) => s.tasks.map(({ id, createdAt, doneAt }) => ({ id, createdAt, doneAt })))
    .sort((x, y) => x.id - y.id);

/** Sticky `name` với các việc `titles`; trả id sticky và id việc. */
async function seed(api: APIRequestContext, titles: string[], name: string = STICKY, color = 1) {
  const stickyId = await apiSticky(api, name, color);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, [{ tool: "todo" }]);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const s = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
}
async function login(page: Page, username: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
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
const openCount = (page: Page, name: string = STICKY) => sticky(page, name).getByTestId("todo-sticky-open-count");

const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const taskRowActions = (page: Page) => page.getByTestId("todo-task-action-row");
const editInput = (page: Page) => page.getByTestId("todo-task-edit-input");
const editSave = (page: Page) => page.getByTestId("todo-task-edit-save");
const editCancel = (page: Page) => page.getByTestId("todo-task-edit-cancel");
const editError = (page: Page) => page.getByTestId("todo-task-edit-error");

const stickyMore = (page: Page, name: string = STICKY) =>
  page.getByRole("button", { name: `Thao tác cho sticky ${name}`, exact: true });
const stickyForm = (page: Page) => page.getByTestId("todo-sticky-edit-form");
const stickyName = (page: Page) => page.getByTestId("todo-sticky-edit-name");
const stickyColors = (page: Page) => page.getByTestId("todo-sticky-edit-color");
const stickySave = (page: Page) => page.getByTestId("todo-sticky-edit-save");
const stickyCancel = (page: Page) => page.getByTestId("todo-sticky-edit-cancel");
const stickyError = (page: Page) => page.getByTestId("todo-sticky-edit-error");

const undoBar = (page: Page) => page.getByTestId("todo-undo");
const undoButton = (page: Page) => page.getByTestId("todo-undo-action");
const undoClose = (page: Page) => page.getByTestId("todo-undo-close");
const undoError = (page: Page) => page.getByTestId("todo-undo-error");
const boardError = (page: Page) => page.getByTestId("todo-board-error");

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Các dòng việc (theo thứ tự trên màn) đúng là `titles`. */
async function expectTitles(scope: Locator, titles: string[]) {
  await expect(scope.getByTestId("todo-task")).toHaveText(titles.map((t) => new RegExp(escapeRe(t))), T10);
}

async function openBoard(page: Page, state: "empty" | "ready" = "ready") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", state, T10);
}
async function addTask(page: Page, title: string, name: string = STICKY) {
  await quickAdd(page, name).fill(title);
  await quickAdd(page, name).press("Enter");
}
async function expectSavedTask(page: Page, title: string) {
  await expect(task(page, title)).toHaveAttribute("data-state", "open", T10);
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
async function startRename(page: Page, title: string) {
  await taskMore(page, title).click();
  await taskRowActions(page).getByTestId("todo-task-rename").click();
  await expect(editInput(page)).toHaveValue(title);
}
async function rename(page: Page, from: string, to: string) {
  await startRename(page, from);
  await editInput(page).fill(to);
  await editInput(page).press("Enter");
}
async function deleteTask(page: Page, title: string) {
  await taskMore(page, title).click();
  await taskRowActions(page).getByTestId("todo-task-delete").click();
}
async function startStickyEdit(page: Page, name: string = STICKY) {
  await stickyMore(page, name).click();
  await page.getByTestId("todo-sticky-action-row").getByTestId("todo-sticky-edit").click();
  await expect(stickyName(page)).toHaveValue(name);
}
async function deleteSticky(page: Page, name: string = STICKY) {
  await stickyMore(page, name).click();
  await page.getByTestId("todo-sticky-action-row").getByTestId("todo-sticky-delete").click();
}

const composingKey = (input: Locator, key: "Enter" | "Escape") =>
  input.evaluate((el, k) => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: k, isComposing: true, bubbles: true, cancelable: true }));
  }, key);

// ---- Lỗi và trễ (page.route) ----

function recordRequests(page: Page, method: string, path: RegExp): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === method && path.test(new URL(r.url()).pathname)) seen.push(r.postData() ?? "");
  });
  return seen;
}
const taskPatches = (page: Page) => recordRequests(page, "PATCH", /^\/api\/todo\/tasks\/[^/]+$/);
const stickyPatches = (page: Page) => recordRequests(page, "PATCH", /^\/api\/todo\/stickies\/[^/]+$/);

/** Route `method` + `url` do test xử lý; method khác đi tiếp. */
async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
const respond500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
const dropRequest = (route: Route) => route.abort("connectionfailed");
/** Server nhận lệnh nhưng câu trả lời không tới trang. */
const loseResponse = async (route: Route) => {
  const res = await route.fetch();
  expect(res.ok(), `${route.request().method()} ${route.request().url()}: ${res.status()}`).toBe(true);
  await route.abort("connectionfailed");
};

/** Tab thứ hai cùng phiên, kênh đẩy đã nối (các tab có thể dùng chung một kết nối). */
async function secondTab(page: Page, context: BrowserContext, harness: Harness): Promise<Page> {
  const second = await context.newPage();
  await openBoard(second);
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
  return second;
}

// ---------------------------------------------------------------------------

test("AC-1 Sửa tên việc", async ({ page, harness }) => {
  await harness.setClock("2026-12-01T04:00:00Z");
  await seed(page.request, [A, "Nôp phiếu", C]);
  const before = await apiStamps(page.request);
  await harness.setClock("2026-12-02T04:00:00Z");
  await openBoard(page);
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  const patches = taskPatches(page);

  // Bấm vào chữ.
  await task(page, "Nôp phiếu").getByText("Nôp phiếu", { exact: true }).click();
  await expect(editInput(page)).toBeFocused(T10);
  await expect(editInput(page)).toHaveValue("Nôp phiếu");
  await expect(editInput(page)).toHaveAccessibleName("Tên việc");
  await expect(page.locator('[data-testid="todo-task"][data-editing="true"]').getByTestId("todo-task-edit-input")).toHaveCount(1);
  await expect(editSave(page)).toHaveText("Lưu");
  await expect(editCancel(page)).toHaveText("Huỷ");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await editInput(page).fill("Nộp phiếu");
  await editInput(page).press("Enter");
  await expect(editInput(page)).toHaveCount(0, T10);
  await expectTitles(sticky(page), [A, "Nộp phiếu", C]);
  await expectSavedTask(page, "Nộp phiếu");
  await expect(toggle(page, "Nộp phiếu")).not.toBeChecked();
  await expect(taskMore(page, "Nộp phiếu")).toBeFocused();
  await expect(taskMore(page, "Nộp phiếu")).toHaveAccessibleName("Thao tác cho việc Nộp phiếu");
  await page.reload();
  await expectTitles(sticky(page), [A, "Nộp phiếu", C]);
  expect(await apiStamps(page.request)).toEqual(before);

  // Escape và "Huỷ" giữ tên cũ, không request.
  const sent = patches.length;
  await startRename(page, "Nộp phiếu");
  await editInput(page).fill("Chữ bỏ đi");
  await editInput(page).press("Escape");
  await expect(editInput(page)).toHaveCount(0);
  await expectTitles(sticky(page), [A, "Nộp phiếu", C]);
  await startRename(page, "Nộp phiếu");
  await editInput(page).fill("Chữ bỏ đi");
  await editCancel(page).click();
  await expect(editInput(page)).toHaveCount(0);
  await expectTitles(sticky(page), [A, "Nộp phiếu", C]);
  expect(patches.length).toBe(sent);
  expect(dialogs).toBe(0);
});

test("AC-1 Sửa tên việc chỉ bằng bàn phím, kể cả việc đã xong", async ({ page, harness }) => {
  await harness.setClock("2026-12-01T04:00:00Z");
  const { ids } = await seed(page.request, [A, B]);
  await apiSetDone(page.request, ids[1]!);
  const before = await apiStamps(page.request);
  await openBoard(page);

  await taskMore(page, B).focus();
  await page.keyboard.press("Enter");
  await expect(taskMore(page, B)).toHaveAttribute("aria-expanded", "true");
  await tabTo(page, taskRowActions(page).getByTestId("todo-task-rename"));
  await expect(taskRowActions(page).getByTestId("todo-task-rename")).toHaveText("Sửa tên");
  await page.keyboard.press("Enter");
  await expect(editInput(page)).toBeFocused(T10);
  await expect(editInput(page)).toHaveValue(B);
  await editInput(page).fill("Việc B đã sửa");
  await page.keyboard.press("Enter");

  await expect(task(page, "Việc B đã sửa")).toHaveAttribute("data-state", "done", T10);
  await expect(taskMore(page, "Việc B đã sửa")).toBeFocused();
  await page.reload();
  await expect(task(page, "Việc B đã sửa")).toHaveAttribute("data-state", "done", T10);
  expect(await apiStamps(page.request)).toEqual(before);
});

test("AC-2 Sửa tên việc không hợp lệ: ô còn mở hoặc đóng, không request nào", async ({ page, harness: _harness }) => {
  await seed(page.request, ["Họp"]);
  await openBoard(page);
  const patches = taskPatches(page);
  await startRename(page, "Họp");
  const input = editInput(page);

  // Rỗng và toàn khoảng trắng.
  for (const value of ["", "   "]) {
    await input.fill(value);
    await input.press("Enter");
    await expect(editError(page)).toHaveText(ERR_TASK_EMPTY);
    await expect(input).toBeVisible();
  }
  // 201 ký tự.
  const tooLong = "a".repeat(201);
  await input.fill(tooLong);
  await input.press("Enter");
  await expect(editError(page)).toHaveText("Tên việc tối đa 200 ký tự, đang có 201.");
  await expect(input).toHaveValue(tooLong);

  // Enter và Escape của bộ gõ đang ghép chữ.
  await input.fill("Họp tuần");
  await composingKey(input, "Enter");
  await composingKey(input, "Escape");
  await expect(input).toHaveValue("Họp tuần");
  // Bấm ra ngoài ô.
  await sticky(page).getByTestId("todo-sticky-open-count").click();
  await expect(input).toHaveValue("Họp tuần");
  await expect(input).toBeVisible();

  // Không đổi gì, chỉ thêm khoảng trắng ở đầu: ô đóng.
  await input.fill("  Họp");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  await expectTitles(sticky(page), ["Họp"]);
  expect(patches).toHaveLength(0);
});

for (const mode of [
  { label: "server trả 500", fail: respond500, timeout: false },
  { label: "mất mạng", fail: dropRequest, timeout: false },
  { label: "quá 15 giây không trả lời", fail: undefined, timeout: true },
]) {
  test(`AC-2 Lưu tên việc bị lỗi thì giữ chữ mới, Lưu lại thì xong (${mode.label})`, async ({ page, harness: _harness }) => {
    if (mode.timeout) await page.clock.install();
    await seed(page.request, ["Họp"]);
    await openBoard(page);
    const held: Route[] = [];
    await on(page, TASK_API, "PATCH", async (route) => {
      if (mode.fail) await mode.fail(route);
      else held.push(route);
    });
    await startRename(page, "Họp");
    await editInput(page).fill("Họp dự án");
    await editInput(page).press("Enter");
    if (mode.timeout) {
      await expect.poll(() => held.length, T10).toBe(1);
      await page.clock.fastForward(16_000);
    }

    await expect(editError(page)).toHaveText(ERR_TASK_SERVER, T15);
    await expect(editInput(page)).toHaveValue("Họp dự án");
    for (const route of held) await route.abort("connectionfailed").catch(() => undefined);
    await page.unroute(TASK_API);
    await editSave(page).click();
    await expect(editInput(page)).toHaveCount(0, T10);
    await page.reload();
    await expectTitles(sticky(page), ["Họp dự án"]);
  });
}

test("AC-2 Bấm Lưu hai lần liền chỉ gửi một request", async ({ page, harness: _harness }) => {
  await seed(page.request, ["Họp"]);
  await openBoard(page);
  const patches = taskPatches(page);
  const held: Route[] = [];
  await on(page, TASK_API, "PATCH", (route) => void held.push(route));
  await startRename(page, "Họp");
  await editInput(page).fill("Họp dự án");
  await editSave(page).dblclick();
  await editInput(page).press("Enter");
  await expect.poll(() => held.length, T10).toBe(1);
  await held[0]!.continue();
  await expect(editInput(page)).toHaveCount(0, T10);
  await expectTitles(sticky(page), ["Họp dự án"]);
  expect(patches).toHaveLength(1);
});

test("AC-3 Đổi tên và màu sticky", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B], STICKY, 1);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);
  await quickAdd(page).fill("abc");

  await startStickyEdit(page);
  await expect(stickyColors(page)).toHaveCount(6);
  for (const [i, color] of COLOR_NAMES.entries()) await expect(stickyColors(page).nth(i)).toHaveAccessibleName(color);
  await expect(stickyColors(page).nth(0)).toBeChecked();
  await stickyColors(page).nth(0).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(stickyColors(page).nth(2)).toBeChecked();
  await expect(page.getByTestId("todo-sticky-edit-color-name")).toHaveText(`Màu: ${COLOR_NAMES[2]}`);
  await stickyName(page).fill("việc Chung");
  await stickyName(page).press("Enter");

  const check = async () => {
    await expect(stickies(page)).toHaveCount(2, T10);
    await expect(stickies(page).nth(0).getByText("việc Chung", { exact: true })).toBeVisible();
    await expect(stickies(page).nth(0)).toHaveAttribute("data-color", "3");
    await expect(stickies(page).nth(1).getByText(OTHER, { exact: true })).toBeVisible();
    await expectTitles(sticky(page, "việc Chung"), [A, B]);
  };
  await check();
  await expect(stickyForm(page)).toHaveCount(0);
  await expect(stickyMore(page, "việc Chung")).toBeFocused();
  await expect(quickAdd(page, "việc Chung")).toHaveValue("abc");
  await page.reload();
  await check();

  await page.getByTestId("todo-add-sticky").click();
  await expect(page.getByTestId("todo-sticky-form")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(OLD_FORM_NOTE);
});

test("AC-4 Đổi tên sticky không hợp lệ hoặc lỗi giữ form, chữ và màu", async ({ page, harness: _harness }) => {
  await seed(page.request, [A], STICKY, 1);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);
  await startStickyEdit(page);
  await stickyColors(page).nth(4).check();

  for (const c of [
    { value: "", error: ERR_STICKY_EMPTY },
    { value: "a".repeat(41), error: "Tên sticky tối đa 40 ký tự, đang có 41." },
    { value: " dự ÁN ", error: /^Đã có sticky “.*”\. Hãy đặt tên khác\.$/ },
  ]) {
    await stickyName(page).fill(c.value);
    await stickySave(page).click();
    await expect(stickyError(page)).toHaveText(c.error, T10);
    await expect(stickyForm(page)).toBeVisible();
    await expect(stickyName(page)).toHaveValue(c.value);
    await expect(stickyColors(page).nth(4)).toBeChecked();
  }
  expect((await apiBoard(page.request)).map((s) => [s.name, s.color])).toEqual([
    [STICKY, 1],
    [OTHER, 2],
  ]);

  await on(page, STICKY_API, "PATCH", respond500);
  await stickyName(page).fill("Kế hoạch");
  await stickySave(page).click();
  await expect(stickyError(page)).toHaveText(ERR_STICKY_SERVER, T10);
  await expect(stickyName(page)).toHaveValue("Kế hoạch");
  await expect(stickyColors(page).nth(4)).toBeChecked();
  await page.unroute(STICKY_API);
  await stickySave(page).click();
  await expect(stickyForm(page)).toHaveCount(0, T10);
  await page.reload();
  await expect(sticky(page, "Kế hoạch")).toHaveAttribute("data-color", "5", T10);
});

test("AC-4 Huỷ hoặc Escape trả về tên và màu cũ, không request", async ({ page, harness: _harness }) => {
  await seed(page.request, [A], STICKY, 1);
  await openBoard(page);
  const patches = stickyPatches(page);
  for (const leave of ["cancel", "escape"] as const) {
    await startStickyEdit(page);
    await stickyColors(page).nth(3).check();
    await stickyName(page).fill("Tên bỏ đi");
    if (leave === "cancel") await stickyCancel(page).click();
    else await stickyName(page).press("Escape");
    await expect(stickyForm(page)).toHaveCount(0);
    await expect(sticky(page).getByText(STICKY, { exact: true })).toBeVisible();
    await expect(sticky(page)).toHaveAttribute("data-color", "1");
  }
  expect(patches).toHaveLength(0);
});

test("AC-5 Xoá việc và hoàn tác", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  const before = (await quickAdd(page).boundingBox())!;

  // Chỉ bằng bàn phím.
  await taskMore(page, B).focus();
  await page.keyboard.press("Enter");
  await tabTo(page, taskRowActions(page).getByTestId("todo-task-delete"));
  await page.keyboard.press("Enter");

  await expectTitles(sticky(page), [A, C]);
  await expect(openCount(page)).toHaveText("2 chưa xong");
  await expect(taskMore(page, C)).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(undoBar(page)).toContainText(deletedTask(B), T10);
  await expect(undoButton(page)).toHaveText("Hoàn tác");
  await expect(undoClose(page)).toHaveAccessibleName("Đóng");
  const after = (await quickAdd(page).boundingBox())!;
  expect(Math.abs(after.y - before.y), "ô ghi nhanh không bị đẩy đi").toBeLessThanOrEqual(1);

  await undoButton(page).click();
  await expectTitles(sticky(page), [A, B, C]);
  await expect(taskMore(page, B)).toBeFocused();
  await expect(undoBar(page)).toHaveCount(0);
  await page.reload();
  await expectTitles(sticky(page), [A, B, C]);
  expect(dialogs).toBe(0);
});

test("AC-5 Hoàn tác nhiều lần xoá theo thứ tự ngược, nút đóng bỏ từng mục", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B, C]);
  await openBoard(page);

  await deleteTask(page, A);
  await expectTitles(sticky(page), [B, C]);
  await deleteTask(page, C);
  await expectTitles(sticky(page), [B]);
  await expect(undoBar(page)).toContainText(deletedTask(C));
  await expect(page.getByTestId("todo-undo-more")).toHaveText("Còn 1 lần xoá trước đó.");
  await undoButton(page).click();
  await expectTitles(sticky(page), [B, C]);
  await expect(undoBar(page)).toContainText(deletedTask(A));
  await undoButton(page).click();
  await expectTitles(sticky(page), [A, B, C]);
  await expect(undoBar(page)).toHaveCount(0);

  await deleteTask(page, A);
  await expectTitles(sticky(page), [B, C]);
  await deleteTask(page, C);
  await expectTitles(sticky(page), [B]);
  await undoClose(page).click();
  await expect(undoBar(page)).toContainText(deletedTask(A));
  await expectTitles(sticky(page), [B]);
  await undoClose(page).click();
  await expect(undoBar(page)).toHaveCount(0);
  await page.reload();
  await expectTitles(sticky(page), [B]);
});

test("AC-5 Xoá rồi hoàn tác việc đã xong thì vẫn đã xong với mốc cũ", async ({ page, harness }) => {
  await harness.setClock("2026-12-01T04:00:00Z");
  const { ids } = await seed(page.request, [A, B]);
  await apiSetDone(page.request, ids[1]!);
  const before = await apiStamps(page.request);
  await harness.setClock("2026-12-03T04:00:00Z");
  await openBoard(page);

  await deleteTask(page, B);
  await expectTitles(sticky(page), [A]);
  await undoButton(page).click();
  await expect(task(page, B)).toHaveAttribute("data-state", "done", T10);
  await page.reload();
  await expect(task(page, B)).toHaveAttribute("data-state", "done", T10);
  expect(await apiStamps(page.request)).toEqual(before);
});

test("AC-5 Thanh Hoàn tác ở lại khi sang trang khác rồi quay về, mất khi tải lại trang", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B]);
  await openBoard(page);
  await deleteTask(page, A);
  await expect(undoBar(page)).toContainText(deletedTask(A), T10);

  await page.getByTestId("nav-worklog-home").click();
  await expect(todoPage(page)).toHaveCount(0, T10);
  await page.getByTestId("nav-todo-board").click();
  await expect(undoBar(page)).toContainText(deletedTask(A), T10);
  await expectTitles(sticky(page), [B]);

  await page.reload();
  await expectTitles(sticky(page), [B]);
  await expect(undoBar(page)).toHaveCount(0);
});

test("AC-5 Đăng xuất rồi người khác đăng nhập trong cùng tab không thấy thanh Hoàn tác", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  await seed(page.request, ["Việc riêng của Mai"], "Bảng của Mai");
  await openBoard(page);
  await deleteTask(page, "Việc riêng của Mai");
  await expect(undoBar(page)).toBeVisible(T10);

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  await login(page, AN);
  await expect(page.getByTestId("sidebar-user")).toContainText(AN, T10);
  await page.getByTestId("nav-todo-board").click();
  await expect(todoPage(page)).toHaveAttribute("data-state", "empty", T10);
  await expect(undoBar(page)).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("Việc riêng của Mai");
});

test("AC-6 Xoá sticky và hoàn tác", async ({ page, harness: _harness }) => {
  const { ids } = await seed(page.request, [A, B, "Việc đã xong", "Việc xoá riêng"]);
  await apiSetDone(page.request, ids[2]!);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);
  await deleteTask(page, "Việc xoá riêng");
  await expect(undoBar(page)).toContainText(deletedTask("Việc xoá riêng"), T10);
  await undoClose(page).click();

  await deleteSticky(page);
  await expect(stickies(page)).toHaveCount(1, T10);
  await expect(tasks(page)).toHaveCount(0);
  await expect(undoBar(page)).toContainText(deletedSticky(STICKY, 2));

  await undoButton(page).click();
  const restored = async () => {
    await expect(stickies(page)).toHaveCount(2, T10);
    await expect(stickies(page).nth(0).getByText(STICKY, { exact: true })).toBeVisible();
    await expect(stickies(page).nth(1).getByText(OTHER, { exact: true })).toBeVisible();
    await expectTitles(sticky(page), [A, B, "Việc đã xong"]);
    await expect(task(page, "Việc đã xong")).toHaveAttribute("data-state", "done");
    await expect(openCount(page)).toHaveText("2 chưa xong");
    await expect(task(page, "Việc xoá riêng")).toHaveCount(0);
  };
  await restored();
  await page.reload();
  await restored();
});

test("AC-6 Sticky đã xoá không giữ tên, không tính vào 20", async ({ page, harness: _harness }) => {
  for (let i = 1; i <= 20; i++) await apiSticky(page.request, `Chủ đề ${i}`, ((i - 1) % 6) + 1);
  await openBoard(page);
  await expect(page.getByTestId("todo-add-sticky")).toBeDisabled();

  await deleteSticky(page, "Chủ đề 3");
  await expect(stickies(page)).toHaveCount(19, T10);
  await expect(undoBar(page)).toContainText(deletedSticky("Chủ đề 3", 0));
  await expect(page.getByTestId("todo-add-sticky")).toBeEnabled();
  await page.getByTestId("todo-add-sticky").click();
  await page.getByTestId("todo-sticky-name").fill("Chủ đề 3");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(stickies(page)).toHaveCount(20, T10);
  await expect(sticky(page, "Chủ đề 3")).toHaveCount(1);
});

test("AC-6 Xoá hết sticky thì bảng trống như lần đầu và vẫn hoàn tác được", async ({ page, harness: _harness }) => {
  await seed(page.request, [A]);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);

  await deleteSticky(page);
  await expect(stickies(page)).toHaveCount(1, T10);
  await deleteSticky(page, OTHER);
  await expect(todoPage(page)).toHaveAttribute("data-state", "empty", T10);
  await expect(page.getByTestId("todo-intro")).toBeVisible();
  await expect(page.getByTestId("todo-sticky-form")).toBeVisible();
  await expect(undoBar(page)).toContainText(deletedSticky(OTHER, 0));

  await undoButton(page).click();
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(sticky(page, OTHER)).toHaveCount(1);
});

test("AC-7 Xoá việc hoặc sticky gặp lỗi server thì còn nguyên trên bảng và có câu lỗi", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B]);
  await openBoard(page);
  await on(page, TASK_DELETED_API, "PUT", respond500);
  await deleteTask(page, A);
  await expect(boardError(page)).toContainText(`Chưa xoá được “${A}”. Hãy thử lại.`, T10);
  await expectTitles(sticky(page), [A, B]);
  await expect(undoBar(page)).toHaveCount(0);

  await on(page, STICKY_DELETED_API, "PUT", respond500);
  await deleteSticky(page);
  await expect(boardError(page)).toContainText(`Chưa xoá được sticky “${STICKY}”. Hãy thử lại.`, T10);
  await expect(sticky(page)).toHaveCount(1);
  await expect(undoBar(page)).toHaveCount(0);
  expect(await apiTitles(page.request)).toEqual([A, B]);
});

test("AC-7 Server đã xoá nhưng câu trả lời bị mất thì vẫn có thanh Hoàn tác", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B]);
  await openBoard(page);
  await on(page, TASK_DELETED_API, "PUT", loseResponse);
  await deleteTask(page, A);
  await expectTitles(sticky(page), [B]);
  await expect(undoBar(page)).toContainText(deletedTask(A), T10);
  await page.unroute(TASK_DELETED_API);
  await undoButton(page).click();
  await expectTitles(sticky(page), [A, B]);
});

test("AC-7 Hoàn tác bị lỗi server thì thanh ở lại, bấm lại thì xong", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B]);
  await openBoard(page);
  await deleteTask(page, A);
  await expect(undoBar(page)).toContainText(deletedTask(A), T10);
  await on(page, TASK_DELETED_API, "PUT", respond500);
  await undoButton(page).click();
  await expect(undoError(page)).toHaveText(ERR_UNDO, T10);
  await expect(undoBar(page)).toContainText(deletedTask(A));
  await expectTitles(sticky(page), [B]);

  await page.unroute(TASK_DELETED_API);
  await undoButton(page).click();
  await expectTitles(sticky(page), [A, B]);
  await expect(undoBar(page)).toHaveCount(0);
});

test("AC-7 Hoàn tác sticky khi đã có sticky cùng tên thì nói cách gỡ, gỡ xong thì hoàn tác được", async ({ page, harness: _harness }) => {
  await seed(page.request, [A], "S");
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);
  await deleteSticky(page, "S");
  await expect(undoBar(page)).toContainText(deletedSticky("S", 1), T10);
  await page.getByTestId("todo-add-sticky").click();
  await page.getByTestId("todo-sticky-name").fill("S");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(sticky(page, "S")).toHaveCount(1, T10);

  await undoButton(page).click();
  await expect(undoError(page)).toHaveText(errUndoName("S"), T10);
  await expect(undoBar(page)).toContainText(deletedSticky("S", 1));

  await startStickyEdit(page, "S");
  await stickyName(page).fill("S mới");
  await stickyName(page).press("Enter");
  await expect(sticky(page, "S mới")).toHaveCount(1, T10);
  await undoButton(page).click();
  await expectTitles(sticky(page, "S"), [A]);
  await expect(undoBar(page)).toHaveCount(0);
});

test("AC-7 Hoàn tác sticky khi bảng đã đủ 20 thì nói cách gỡ", async ({ page, harness: _harness }) => {
  for (let i = 1; i <= 20; i++) await apiSticky(page.request, `Chủ đề ${i}`, ((i - 1) % 6) + 1);
  await openBoard(page);
  await deleteSticky(page, "Chủ đề 3");
  await expect(stickies(page)).toHaveCount(19, T10);
  await apiSticky(page.request, "Chủ đề bù", 1);
  await expect(stickies(page)).toHaveCount(20, T10);

  await undoButton(page).click();
  await expect(undoError(page)).toHaveText(ERR_UNDO_LIMIT, T10);
  await expect(undoBar(page)).toContainText(deletedSticky("Chủ đề 3", 0));

  await deleteSticky(page, "Chủ đề bù");
  await expect(undoBar(page)).toContainText(deletedSticky("Chủ đề bù", 0), T10);
  await undoClose(page).click();
  await undoButton(page).click();
  await expect(sticky(page, "Chủ đề 3")).toHaveCount(1, T10);
});

test("AC-7 Hoàn tác việc khi sticky của nó đã bị xoá ở tab khác thì không việc nào sống lại", async ({ page, context, harness }) => {
  await seed(page.request, [A, B]);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);
  const tab2 = await secondTab(page, context, harness);
  await deleteTask(page, A);
  await expect(undoBar(page)).toContainText(deletedTask(A), T10);
  await deleteSticky(tab2);
  await expect(sticky(page)).toHaveCount(0, T10);

  await undoButton(page).click();
  await expect(undoError(page)).toHaveText(ERR_UNDO_STICKY_GONE, T10);
  await expect(undoBar(page)).toContainText(deletedTask(A));
  await undoClose(page).click();
  await expect(undoBar(page)).toHaveCount(0);

  // Lấy lại sticky ở tab đã xoá nó: việc A vẫn là đã xoá.
  await undoButton(tab2).click();
  await expectTitles(sticky(tab2), [B]);
});

test("AC-7 Hoàn tác việc khi mục của sticky đã bị đóng thì không việc nào sống lại", async ({ page, harness: _harness }) => {
  await seed(page.request, [A, B]);
  await apiSticky(page.request, OTHER, 2);
  await openBoard(page);
  await deleteTask(page, A);
  await expectTitles(sticky(page), [B]);
  await deleteSticky(page);
  await expect(undoBar(page)).toContainText(deletedSticky(STICKY, 1), T10);
  await undoClose(page).click();
  await expect(undoBar(page)).toContainText(deletedTask(A));

  await undoButton(page).click();
  await expect(undoError(page)).toHaveText(ERR_UNDO_STICKY_GONE, T10);
  await undoClose(page).click();
  await expect(undoBar(page)).toHaveCount(0);
  await expect(tasks(page)).toHaveCount(0);
  expect(await apiTitles(page.request)).toEqual([]);
});

test("AC-7 Hoàn tác việc không bị chặn bởi giới hạn 200", async ({ page, harness: _harness }) => {
  const id = await apiSticky(page.request, STICKY, 1);
  for (let i = 1; i <= 200; i++) await apiTask(page.request, id, `Việc số ${i}`);
  await openBoard(page);
  await deleteTask(page, "Việc số 1");
  await expect(openCount(page)).toHaveText("199 chưa xong", T10);
  await apiTask(page.request, id, "Việc bù");
  await expect(openCount(page)).toHaveText("200 chưa xong", T10);

  await undoButton(page).click();
  await expect(openCount(page)).toHaveText("201 chưa xong", T10);
  await expect(task(page, "Việc số 1")).toHaveCount(1);
  await expect(undoBar(page)).toHaveCount(0);
});

test("AC-8 Việc chưa có trên server không sửa được và chặn xoá sticky", async ({ page, harness: _harness }) => {
  await seed(page.request, ["Việc đã lưu"]);
  await openBoard(page);
  const held: Route[] = [];
  await on(page, TASKS_API, "POST", async (route) => {
    if ((route.request().postData() ?? "").includes("Việc lỗi")) await respond500(route);
    else held.push(route);
  });
  await addTask(page, "Việc lỗi");
  await expect(task(page, "Việc lỗi")).toHaveAttribute("data-state", "unsaved", T10);
  await addTask(page, "Việc đang gửi");
  await expect.poll(() => held.length, T10).toBe(1);
  await expect(task(page, "Việc đang gửi")).toHaveAttribute("data-state", "saving");
  await expect(taskMore(page, "Việc đã lưu")).toBeVisible();

  for (const title of ["Việc lỗi", "Việc đang gửi"]) {
    await expect(taskMore(page, title)).toHaveCount(0);
    await task(page, title).getByText(title, { exact: true }).click();
    await expect(editInput(page)).toHaveCount(0);
  }
  await stickyMore(page).click();
  const remove = page.getByTestId("todo-sticky-delete");
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByTestId("todo-sticky-delete-reason")).toHaveText(blockedReason(2));
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(sticky(page)).toHaveCount(1);
  await expect(undoBar(page)).toHaveCount(0);
  await stickyMore(page).click();

  await held[0]!.continue();
  await expectSavedTask(page, "Việc đang gửi");
  await page.unroute(TASKS_API);
  await task(page, "Việc lỗi").getByTestId("todo-task-discard").click();
  await expect(taskMore(page, "Việc đang gửi")).toBeVisible();
  await deleteSticky(page);
  await expect(todoPage(page)).toHaveAttribute("data-state", "empty", T10);
  await expect(undoBar(page)).toContainText(deletedSticky(STICKY, 2));
});

/** Tab 1 có dòng "Chưa lưu" tên "Gọi khách" trong sticky duy nhất; tab 2 xoá sticky đó. */
async function orphaned(page: Page, context: BrowserContext, harness: Harness): Promise<Page> {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  const tab2 = await secondTab(page, context, harness);
  await on(page, TASKS_API, "POST", respond500);
  await addTask(page, "Gọi khách");
  await expect(task(page, "Gọi khách")).toHaveAttribute("data-state", "unsaved", T10);
  await deleteSticky(tab2);
  const orphans = page.getByTestId("todo-orphans");
  await expect(orphans).toContainText(ORPHAN_TITLE, T10);
  await expect(orphans).toContainText(ORPHAN_BODY);
  return tab2;
}

async function expectLeaveAsks(page: Page) {
  const asked = page.waitForEvent("dialog", T10);
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
}

test("AC-9 Sticky bị xoá ở tab khác: dòng chưa lưu vẫn chép được, Bỏ thì hết hỏi khi đóng tab", async ({ page, context, harness }) => {
  await orphaned(page, context, harness);
  await expect(todoPage(page)).toHaveAttribute("data-state", "empty", T10);
  await expect(stickies(page)).toHaveCount(0);
  const orphan = page.getByTestId("todo-orphan");
  await expect(orphan).toHaveCount(1);
  const text = orphan.getByText("Gọi khách", { exact: true });
  await expect(text).toBeVisible();
  expect(await text.evaluate((el) => getComputedStyle(el).userSelect)).not.toBe("none");
  await expectLeaveAsks(page);

  const discard = page.getByTestId("todo-orphan-discard");
  await expect(discard).toHaveText("Bỏ");
  await discard.click();
  await expect(page.getByTestId("todo-orphans")).toHaveCount(0);
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  const closed = page.waitForEvent("close", T10);
  await page.close({ runBeforeUnload: true });
  await closed;
  expect(dialogs).toBe(0);
});

test("AC-9 Tab kia hoàn tác sticky thì dòng chưa lưu trở lại và Thử lại lưu được", async ({ page, context, harness }) => {
  const tab2 = await orphaned(page, context, harness);
  await undoButton(tab2).click();
  await expect(page.getByTestId("todo-orphans")).toHaveCount(0, T10);
  const row = sticky(page).getByTestId("todo-task");
  await expect(row).toContainText("Gọi khách", T10);
  await expect(row).toHaveAttribute("data-state", "unsaved");
  await page.unroute(TASKS_API);
  await row.getByTestId("todo-task-retry").click();
  await expectSavedTask(page, "Gọi khách");
  expect(await apiTitles(page.request)).toEqual(["Gọi khách"]);
});

for (const mode of [
  { label: "xoá riêng việc đó", remove: (tab: Page) => deleteTask(tab, "Gửi hợp đồng") },
  { label: "xoá cùng sticky", remove: (tab: Page) => deleteSticky(tab) },
]) {
  test(`AC-10 Gửi lại trễ không dựng lại việc đã xoá (${mode.label})`, async ({ page, context, harness }) => {
    await apiSticky(page.request, STICKY, 1);
    await apiSticky(page.request, OTHER, 2);
    await openBoard(page);
    const tab2 = await secondTab(page, context, harness);
    // Tab 1 không nhận được câu trả lời và cũng không đọc lại được bảng.
    await on(page, BOARD_API, "GET", dropRequest);
    await on(page, TASKS_API, "POST", loseResponse);
    await addTask(page, "Gửi hợp đồng");
    const row = task(page, "Gửi hợp đồng");
    await expect(row).toHaveAttribute("data-state", "unsaved", T15);
    await expect(row).toContainText("Chưa lưu");

    await expectSavedTask(tab2, "Gửi hợp đồng");
    await mode.remove(tab2);
    await expect(task(tab2, "Gửi hợp đồng")).toHaveCount(0, T10);
    await expect.poll(() => apiTitles(page.request), T10).toEqual([]);

    await page.unroute(TASKS_API);
    await row.getByTestId("todo-task-retry").click();
    await expect(row).toContainText(SAVED_THEN_DELETED, T10);
    await expect(row.getByTestId("todo-task-discard")).toHaveText("Bỏ");
    await expect(row.getByTestId("todo-task-retry")).toHaveCount(0);
    await expect(row.getByText("Chưa lưu", { exact: true })).toHaveCount(0);
    expect(await apiTitles(page.request)).toEqual([]);

    await row.getByTestId("todo-task-discard").click();
    await expect(row).toHaveCount(0);
  });
}

test("AC-11 Việc đã xong gập lại", async ({ page, harness }) => {
  const { stickyId } = await seed(page.request, ["Việc còn lại"]);
  const done = (i: number) => `Xong số ${String(i).padStart(2, "0")}`;
  for (let i = 1; i <= 25; i++) {
    await harness.setClock(`2026-12-01T04:${String(i).padStart(2, "0")}:00Z`);
    await apiSetDone(page.request, await apiTask(page.request, stickyId, done(i)));
  }
  const few = await seed(page.request, ["Ít một", "Ít hai", "Ít ba"], OTHER, 2);
  for (const id of few.ids) await apiSetDone(page.request, id);
  await harness.setClock("2026-12-02T04:00:00Z");
  await openBoard(page);

  const newest = (n: number) => Array.from({ length: n }, (_, i) => done(25 - i));
  const more = sticky(page).getByTestId("todo-done-toggle");
  const older = sticky(page).getByTestId("todo-done-older");
  const collapsed = async () => {
    await expect(sticky(page)).toContainText("Đã xong (25)");
    await expectTitles(sticky(page), ["Việc còn lại", ...newest(3)]);
    await expect(more).toHaveText("Xem thêm việc đã xong");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(older).toHaveCount(0);
  };
  await collapsed();
  // Từ 3 việc xong trở xuống: không có nút.
  await expect(sticky(page, OTHER).getByTestId("todo-task")).toHaveCount(3);
  await expect(sticky(page, OTHER).getByTestId("todo-done-toggle")).toHaveCount(0);

  const expanded = async () => {
    await expectTitles(sticky(page), ["Việc còn lại", ...newest(20)]);
    await expect(older).toHaveText("Còn 5 việc xong cũ hơn, không hiện trên bảng.");
    await expect(more).toHaveText("Thu gọn");
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(more).toBeFocused();
  };
  // Chuột.
  await more.click();
  await expanded();
  await more.click();
  await collapsed();
  // Bàn phím.
  await more.press("Enter");
  await expanded();
  await page.keyboard.press("Enter");
  await collapsed();

  await toggle(page, "Việc còn lại").focus();
  await page.keyboard.press("Space");
  await expect(task(page, "Việc còn lại")).toHaveAttribute("data-state", "done", T10);
  await expectTitles(sticky(page), ["Việc còn lại", ...newest(2)]);
  await expect(toggle(page, "Việc còn lại")).toBeFocused();
  await expect(sticky(page)).toContainText("Đã xong (26)");
});

test("AC-14 Tab thứ hai hiện theo từng bước sửa, xoá, hoàn tác mà không tải lại", async ({ page, context, harness }) => {
  await seed(page.request, [A, B], STICKY, 1);
  await openBoard(page);
  const tab2 = await secondTab(page, context, harness);
  await tab2.evaluate(() => {
    (window as unknown as { __noReload: boolean }).__noReload = true;
  });
  await quickAdd(tab2).fill("đang gõ dở ở tab 2");

  await rename(page, A, "Việc A mới");
  await expectTitles(sticky(tab2), ["Việc A mới", B]);
  await startStickyEdit(page);
  await stickyColors(page).nth(3).check();
  await stickySave(page).click();
  await expect(sticky(tab2)).toHaveAttribute("data-color", "4", T10);
  await deleteTask(page, B);
  await expectTitles(sticky(tab2), ["Việc A mới"]);
  await expect(undoBar(tab2)).toHaveCount(0);
  await undoButton(page).click();
  await expectTitles(sticky(tab2), ["Việc A mới", B]);

  await expect(quickAdd(tab2)).toHaveValue("đang gõ dở ở tab 2");
  expect(await tab2.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
});

test("AC-14 Ô sửa còn mở khi tab khác ghi việc, hai tab cùng đổi tên thì lần lưu sau thắng", async ({ page, context, harness }) => {
  await seed(page.request, [A]);
  await openBoard(page);
  const tab2 = await secondTab(page, context, harness);

  await startRename(tab2, A);
  await editInput(tab2).fill("Tên của tab hai");
  await addTask(page, "Việc ghi thêm");
  await expect(task(tab2, "Việc ghi thêm")).toHaveCount(1, T10);
  await expect(editInput(tab2)).toHaveValue("Tên của tab hai");

  await rename(page, A, "Tên của tab một");
  await expectSavedTask(page, "Tên của tab một");
  await expect(editInput(tab2)).toHaveValue("Tên của tab hai");
  await editInput(tab2).press("Enter");
  for (const p of [page, tab2]) await expectTitles(sticky(p), ["Tên của tab hai", "Việc ghi thêm"]);
});

for (const mode of [
  {
    label: "lưu tên",
    method: "PATCH",
    prepare: async (tab: Page) => {
      await startRename(tab, A);
      await editInput(tab).fill("Tên tới muộn");
    },
    act: (tab: Page) => editInput(tab).press("Enter"),
  },
  {
    label: "tick",
    method: "PUT",
    prepare: async (_tab: Page) => undefined,
    act: (tab: Page) => toggle(tab, A).click(),
  },
]) {
  test(`AC-14 Thao tác trên việc vừa bị tab khác xoá thì báo không còn và không sống lại (${mode.label})`, async ({ page, context, harness }) => {
    await seed(page.request, [A, B]);
    await openBoard(page);
    const tab2 = await secondTab(page, context, harness);
    await mode.prepare(tab2);
    // Tab 2 chưa biết việc đã bị xoá: không đọc được bảng cho tới khi nó gửi lệnh.
    let blind = true;
    await on(tab2, BOARD_API, "GET", (route) => (blind ? dropRequest(route) : route.continue()));
    tab2.on("request", (r) => {
      if (r.method() === mode.method) blind = false;
    });
    await deleteTask(page, A);
    await expectTitles(sticky(page), [B]);

    await mode.act(tab2);
    await expect(boardError(tab2)).toContainText(ERR_TASK_GONE, T10);
    await expectTitles(sticky(tab2), [B]);
    await expect(tab2.getByTestId("todo-tick-error")).toHaveCount(0);
    expect(await apiTitles(page.request)).toEqual([B]);
  });
}

test("AC-15 Sửa, xoá, khôi phục thứ của người khác trả cùng 404 như id không tồn tại", async ({ page, context, baseURL, harness, browser }) => {
  await createMember(harness, MAI);
  await createMember(harness, AN);
  await actAs(harness, context, baseURL!, MAI);
  const { stickyId, ids } = await seed(page.request, ["Việc của Mai"], "Bảng của Mai");
  const before = await apiBoard(page.request);

  const anCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, anCtx, baseURL!, AN);
  const an = anCtx.request;
  const read = async (res: { status(): number; text(): Promise<string> }) => ({ status: res.status(), body: await res.text() });
  const missing = 999_999;
  const calls: Array<{ label: string; error: string; own: number; run: (id: number) => ReturnType<typeof an.put> }> = [
    { label: "sửa việc", error: "task_not_found", own: ids[0]!, run: (id) => an.patch(`/api/todo/tasks/${id}`, { data: { title: "Chen vào" } }) },
    { label: "xoá việc", error: "task_not_found", own: ids[0]!, run: (id) => an.put(`/api/todo/tasks/${id}/deleted`, { data: { deleted: true } }) },
    { label: "khôi phục việc", error: "task_not_found", own: ids[0]!, run: (id) => an.put(`/api/todo/tasks/${id}/deleted`, { data: { deleted: false } }) },
    { label: "sửa sticky", error: "sticky_not_found", own: stickyId, run: (id) => an.patch(`/api/todo/stickies/${id}`, { data: { name: "Chen vào", color: 2 } }) },
    { label: "xoá sticky", error: "sticky_not_found", own: stickyId, run: (id) => an.put(`/api/todo/stickies/${id}/deleted`, { data: { deleted: true } }) },
    { label: "khôi phục sticky", error: "sticky_not_found", own: stickyId, run: (id) => an.put(`/api/todo/stickies/${id}/deleted`, { data: { deleted: false } }) },
  ];
  for (const call of calls) {
    const foreign = await read(await call.run(call.own));
    expect(foreign, call.label).toEqual({ status: 404, body: JSON.stringify({ error: call.error }) });
    expect(foreign, call.label).toEqual(await read(await call.run(missing)));
  }
  expect(await apiBoard(page.request)).toEqual(before);

  // Đối chứng: chủ bảng gọi đúng route đó thì được, nên 404 ở trên không phải do thiếu route.
  const own = await page.request.patch(`/api/todo/tasks/${ids[0]}`, { data: { title: "Mai tự sửa" } });
  expect(own.status()).toBe(200);
  await anCtx.close();
});
