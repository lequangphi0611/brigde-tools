// @story: 145
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const URL_TODO = "/todo";
const BOARD_API = "**/api/todo/board";
const STICKIES_API = "**/api/todo/stickies";
const TASKS_API = "**/api/todo/stickies/*/tasks";
const DONE_API = "**/api/todo/tasks/*/done";

const STICKY = "Việc chung";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";

const COLOR_NAMES = ["Vàng chanh", "Xanh trời", "Hồng", "Xanh ngọc", "Tím", "Nâu cát"];
const INTRO_TITLE = "Mỗi sticky là một chủ đề";
const INTRO_PRIVATE = "Trong Bridge Tools, chỉ mình bạn thấy bảng này.";
const ERR_NAME_EMPTY = "Hãy đặt tên cho sticky.";
const ERR_STICKY_SERVER = "Chưa tạo được sticky. Hãy bấm Tạo sticky lần nữa.";
const STICKY_LIMIT = "Đã đủ 20 sticky, không thêm được nữa.";
const TASK_LIMIT = "Sticky đã đủ 200 việc chưa xong. Tick xong bớt rồi ghi tiếp.";
const REASON_OFFLINE = "Mất kết nối khi lưu.";
const REASON_MAYBE_SAVED = "Mất kết nối, có thể việc này đã được lưu.";
const REASON_SERVER = "Bridge Tools gặp lỗi khi lưu.";
const REASON_401 = "Phiên đăng nhập hết hạn khi đang lưu.";

interface ApiTask {
  id: number;
  title: string;
  doneAt: string | null;
}
interface ApiSticky {
  id: number;
  name: string;
  color: number;
  tasks: ApiTask[];
}

// ---- Dữ liệu "Given" qua API thật của app fake ----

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
async function apiBoard(api: APIRequestContext): Promise<ApiSticky[]> {
  const res = await api.get("/api/todo/board");
  expect(res.ok(), `đọc bảng: ${res.status()}`).toBe(true);
  return ((await res.json()) as { stickies: ApiSticky[] }).stickies;
}
const apiTitles = async (api: APIRequestContext) => (await apiBoard(api)).flatMap((s) => s.tasks.map((t) => t.title));

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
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
const sticky = (page: Page, name: string = STICKY) =>
  stickies(page).filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) });
const quickAdd = (page: Page, name: string = STICKY) => page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true });
const tasks = (page: Page) => page.getByTestId("todo-task");
const task = (page: Page, title: string) => tasks(page).filter({ has: page.getByText(title, { exact: true }) });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const unsavedCount = (page: Page) => page.getByTestId("todo-sticky-unsaved-count");
const openCount = (page: Page) => page.getByTestId("todo-sticky-open-count");
const colorRadios = (page: Page) => page.getByTestId("todo-sticky-color");

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Các dòng việc (theo thứ tự trên màn) đúng là `titles`. */
async function expectTitles(scope: Locator, titles: string[]) {
  await expect(scope.getByTestId("todo-task")).toHaveText(titles.map((t) => new RegExp(escapeRe(t))), T10);
}

async function openBoard(page: Page, state: "empty" | "ready" = "ready") {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", state, T10);
}
/** Từ bảng trống: tạo sticky đầu tiên bằng bàn phím; con trỏ kết thúc ở ô ghi nhanh. */
async function firstSticky(page: Page, name: string = STICKY) {
  await openBoard(page, "empty");
  await expect(page.getByTestId("todo-sticky-name")).toBeFocused(T10);
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(quickAdd(page, name)).toBeFocused(T10);
}
async function addTask(page: Page, title: string, name: string = STICKY) {
  await quickAdd(page, name).fill(title);
  await quickAdd(page, name).press("Enter");
}
async function expectSavedTask(page: Page, title: string) {
  await expect(task(page, title)).toHaveAttribute("data-state", "open", T10);
}
async function checkedColorIndex(page: Page): Promise<number> {
  await expect(colorRadios(page)).toHaveCount(6);
  return colorRadios(page).evaluateAll((els) => els.findIndex((e) => (e as HTMLInputElement).checked || e.getAttribute("aria-checked") === "true"));
}
/** Chọn màu kế tiếp bằng phím mũi tên; trả chỉ số (0–5) màu mới. */
async function nextColorByArrow(page: Page): Promise<number> {
  const before = await checkedColorIndex(page);
  await colorRadios(page).nth(before).focus();
  await page.keyboard.press("ArrowRight");
  const after = (before + 1) % 6;
  await expect(colorRadios(page).nth(after)).toBeChecked();
  return after;
}

// ---- Lỗi và trễ (page.route) ----

/** Ghi lại mọi request `method` có đường dẫn khớp `path`. */
function recordRequests(page: Page, method: string, path: RegExp): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === method && path.test(new URL(r.url()).pathname)) seen.push(r.postData() ?? "");
  });
  return seen;
}
const taskPosts = (page: Page) => recordRequests(page, "POST", /^\/api\/todo\/stickies\/[^/]+\/tasks$/);
const stickyPosts = (page: Page) => recordRequests(page, "POST", /^\/api\/todo\/stickies$/);

/** Route `method` + `url` do test xử lý; method khác đi tiếp. */
async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
const respond500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
const dropRequest = (route: Route) => route.abort("connectionfailed");

/** Giữ mọi request khớp; `release()` thả lần lượt từng cái theo thứ tự tới. */
async function hold(page: Page, url: string, method: string) {
  const held: Route[] = [];
  let released = 0;
  await on(page, url, method, (route) => void held.push(route));
  return {
    async arrived(n: number) {
      await expect.poll(() => held.length, T10).toBeGreaterThanOrEqual(n);
    },
    async release() {
      await this.arrived(released + 1);
      await held[released++]!.continue();
    },
  };
}

// ---------------------------------------------------------------------------

test("AC-1 Admin mở Todo lần đầu", async ({ page, harness: _harness }) => {
  await page.goto("/");
  const sidebar = page.getByTestId("app-sidebar");
  await expect
    .poll(() => sidebar.locator("li[data-tool], li[data-nav-group]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool") ?? e.getAttribute("data-nav-group"))), T10)
    .toEqual(["translator", "worklog-assistant", "todo", "slack-catchup", "setup", "ops", "admin"]);
  const group = sidebar.locator('li[data-tool="todo"]');
  await expect(group).toContainText("Todo");
  await expect(group.locator('[data-testid^="nav-todo-"]')).toHaveCount(1);
  const nav = group.getByTestId("nav-todo-board");
  // (192) Nhóm một mục hiện thành một mục mang tên tool.
  await expect(nav).toHaveText(/Todo/);

  await nav.click();
  await expect(page).toHaveURL(/\/todo$/, T10);
  await expect(nav).toHaveAttribute("aria-current", "page");
  await expect(todoPage(page)).toHaveAttribute("data-state", "empty", T10);
  const intro = page.getByTestId("todo-intro");
  await expect(intro).toContainText(INTRO_TITLE);
  await expect(intro).toContainText("rồi ghi các việc của chủ đề đó vào trong");
  await expect(intro).toContainText(INTRO_PRIVATE);
  await expect(page.getByTestId("todo-sticky-form")).toBeVisible();
  await expect(page.getByTestId("todo-sticky-name")).toBeFocused();
  expect(await checkedColorIndex(page), "có một màu chọn sẵn").toBeGreaterThanOrEqual(0);
  await expect(stickies(page)).toHaveCount(0);
  await expect(page.getByTestId("todo-add-sticky")).toBeHidden();
  await expect(page.getByTestId("todo-sticky-cancel")).toHaveCount(0);
});

test("AC-2 Từ trang trống tới việc đầu tiên, không rời bàn phím", async ({ page, harness: _harness }) => {
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  await firstSticky(page);
  await page.keyboard.type("Nộp phiếu thanh toán");
  await page.keyboard.press("Enter");

  const check = async () => {
    await expect(stickies(page)).toHaveCount(1, T10);
    await expectTitles(sticky(page), ["Nộp phiếu thanh toán"]);
    await expectSavedTask(page, "Nộp phiếu thanh toán");
    await expect(toggle(page, "Nộp phiếu thanh toán")).not.toBeChecked();
    await expect(page.getByTestId("todo-intro")).toHaveCount(0);
    await expect(page.getByTestId("todo-add-sticky")).toBeVisible();
    await expect(page.getByTestId("todo-add-sticky")).toHaveText(/Thêm sticky/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await check();
  await page.reload();
  await check();
  expect(dialogs).toBe(0);
});

test("AC-3 Ghi năm việc liên tiếp", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  await expect(sticky(page).getByTestId("todo-sticky-empty")).toHaveText("Chưa có việc nào.");

  const names = ["Việc 1", "Việc 2", "Việc 3", "Việc 4", "Việc 5"];
  for (const name of names) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await expectTitles(sticky(page), names);
  await expect(sticky(page).locator('[data-testid="todo-task"][data-state="open"]')).toHaveCount(5, T10);
  await expect(openCount(page)).toHaveText("5 chưa xong");
  await expect(quickAdd(page)).toHaveValue("");
  await expect(quickAdd(page)).toBeFocused();
});

test("AC-4 Gõ nhanh hơn mạng", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  const posts = taskPosts(page);
  const gate = await hold(page, TASKS_API, "POST");
  // Ô ghi nhanh không được khoá dù chỉ một khoảnh khắc.
  await quickAdd(page).evaluate((el) => {
    const w = window as unknown as { __locked: number };
    w.__locked = 0;
    new MutationObserver(() => {
      const input = el as HTMLInputElement;
      if (input.disabled || input.readOnly) w.__locked++;
    }).observe(el, { attributes: true, attributeFilter: ["disabled", "readonly"] });
  });

  for (const name of ["Việc A", "Việc B", "Việc C"]) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("Việc D");

  await expectTitles(sticky(page), ["Việc A", "Việc B", "Việc C"]);
  for (const name of ["Việc A", "Việc B", "Việc C"]) {
    await expect(task(page, name)).toHaveAttribute("data-state", "saving");
    await expect(task(page, name)).toContainText("Đang lưu");
    await expect(toggle(page, name)).toBeDisabled();
  }
  await expect(openCount(page)).toHaveText("3 chưa xong");

  for (const name of ["Việc A", "Việc B", "Việc C"]) {
    await gate.release();
    await expectSavedTask(page, name);
    await expect(task(page, name)).not.toContainText("Đang lưu");
    await expect(quickAdd(page)).toHaveValue("Việc D");
    await expect(quickAdd(page)).toBeFocused();
    await expect(quickAdd(page)).toBeEditable();
  }
  expect(await page.evaluate(() => (window as unknown as { __locked: number }).__locked)).toBe(0);
  await expectTitles(sticky(page), ["Việc A", "Việc B", "Việc C"]);
  expect(posts).toHaveLength(3);
  await page.unroute(TASKS_API);

  // Enter thêm khi ô trống và giữ phím Enter không tạo thêm việc nào. Việc "mốc" ghi sau cùng chứng minh hàng chờ đã đi qua.
  await quickAdd(page).fill("");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Việc E");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await addTask(page, "Việc mốc");
  await expectSavedTask(page, "Việc mốc");
  const all = ["Việc A", "Việc B", "Việc C", "Việc E", "Việc mốc"];
  await expectTitles(sticky(page), all);
  expect(posts).toHaveLength(5);
  await page.reload();
  await expectTitles(sticky(page), all);
});

for (const mode of [
  { label: "mất mạng", reason: REASON_OFFLINE, fail: dropRequest, timeout: false },
  { label: "lỗi 500", reason: REASON_SERVER, fail: respond500, timeout: false },
  { label: "quá 15 giây không trả lời", reason: REASON_OFFLINE, fail: (_r: Route) => undefined, timeout: true },
]) {
  test(`AC-5 Lưu việc thất bại không mất chữ (${mode.label})`, async ({ page, harness: _harness }) => {
    if (mode.timeout) await page.clock.install();
    await firstSticky(page);
    let hits = 0;
    await on(page, TASKS_API, "POST", async (route) => {
      hits++;
      await mode.fail(route);
    });
    const before = (await quickAdd(page).boundingBox())!;

    await page.keyboard.type("Gọi khách hàng");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Việc sau");
    const row = task(page, "Gọi khách hàng");
    if (mode.timeout) {
      await expect.poll(() => hits, T10).toBe(1);
      await page.clock.fastForward(10_000);
      await expect(row).toHaveAttribute("data-state", "saving");
      await page.clock.fastForward(6_000);
    }

    await expect(row).toHaveAttribute("data-state", "unsaved", T15);
    await expect(row).toContainText("Chưa lưu");
    await expect(row).toContainText(mode.reason);
    await expect(row.getByTestId("todo-task-retry")).toHaveText("Thử lại");
    await expect(row.getByTestId("todo-task-discard")).toHaveText("Bỏ");
    await expect(row.getByTestId("todo-task-toggle")).toHaveCount(0);
    await expect(unsavedCount(page)).toHaveText("1 chưa lưu");
    const after = (await quickAdd(page).boundingBox())!;
    expect(Math.abs(after.y - before.y), "ô ghi nhanh không bị đẩy xuống").toBeLessThanOrEqual(1);
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
    await expect(quickAdd(page)).toHaveValue("Việc sau");
    await expect(quickAdd(page)).toBeFocused();

    await page.unroute(TASKS_API);
    await row.getByTestId("todo-task-retry").click();
    await expectSavedTask(page, "Gọi khách hàng");
    await expect(unsavedCount(page)).toHaveCount(0);
    await page.reload();
    await expectTitles(sticky(page), ["Gọi khách hàng"]);
  });
}

test("AC-5 Bỏ một dòng Chưa lưu thì không việc nào được tạo", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  await on(page, TASKS_API, "POST", respond500);
  await addTask(page, "Việc sẽ bỏ");
  const row = task(page, "Việc sẽ bỏ");
  await expect(row).toHaveAttribute("data-state", "unsaved", T10);
  await page.unroute(TASKS_API);
  const posts = taskPosts(page);

  await row.getByTestId("todo-task-discard").click();
  await expect(row).toHaveCount(0);
  await expect(unsavedCount(page)).toHaveCount(0);
  await addTask(page, "Việc giữ");
  await expectSavedTask(page, "Việc giữ");
  expect(posts, "chỉ việc ghi sau được gửi").toHaveLength(1);
  await page.reload();
  await expectTitles(sticky(page), ["Việc giữ"]);
  expect(await apiTitles(page.request)).toEqual(["Việc giữ"]);
});

for (const mode of [
  { label: "mất mạng", timeout: false },
  { label: "quá giờ", timeout: true },
]) {
  test(`AC-5 Server đã lưu nhưng câu trả lời bị mất thì hiện là đã lưu (${mode.label})`, async ({ page, harness: _harness }) => {
    if (mode.timeout) await page.clock.install();
    await firstSticky(page);
    let stored = 0;
    await on(page, TASKS_API, "POST", async (route) => {
      const res = await route.fetch();
      expect(res.ok()).toBe(true);
      stored++;
      if (!mode.timeout) await route.abort("connectionfailed");
    });
    await addTask(page, "Gửi báo giá");
    await expect.poll(() => stored, T10).toBe(1);
    if (mode.timeout) await page.clock.fastForward(16_000);

    await expectSavedTask(page, "Gửi báo giá");
    await expect(task(page, "Gửi báo giá")).not.toContainText("Chưa lưu");
    await expect(tasks(page)).toHaveCount(1);
    await expect(unsavedCount(page)).toHaveCount(0);
    await page.reload();
    await expectTitles(sticky(page), ["Gửi báo giá"]);
  });
}

test("AC-5 Server đã lưu, câu trả lời mất và không đọc được bảng: Thử lại vẫn chỉ một bản", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  await on(page, BOARD_API, "GET", dropRequest);
  await on(page, TASKS_API, "POST", async (route) => {
    await route.fetch();
    await route.abort("connectionfailed");
  });
  await addTask(page, "Gửi hợp đồng");
  const row = task(page, "Gửi hợp đồng");
  await expect(row).toHaveAttribute("data-state", "unsaved", T15);
  await expect(row).toContainText(REASON_MAYBE_SAVED);

  await page.unroute(TASKS_API);
  await row.getByTestId("todo-task-retry").click();
  await expectSavedTask(page, "Gửi hợp đồng");
  await page.unroute(BOARD_API);
  await page.reload();
  await expectTitles(sticky(page), ["Gửi hợp đồng"]);
  expect(await apiTitles(page.request)).toEqual(["Gửi hợp đồng"]);
});

/** Một dòng "Chưa lưu" (500) và một dòng đang lưu (bị giữ). */
async function oneUnsavedOneSaving(page: Page) {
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
  return held;
}

test("AC-6 Rời trang trong app khi còn việc đang lưu hoặc chưa lưu rồi quay lại", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  const held = await oneUnsavedOneSaving(page);

  await page.getByTestId("nav-worklog-home").click();
  await expect(page).toHaveURL(/\/worklog-assistant$/, T10);
  await expect(todoPage(page)).toHaveCount(0);
  await held[0]!.continue();
  await expect.poll(() => apiTitles(page.request), T10).toEqual(["Việc đang gửi"]);

  await page.getByTestId("nav-todo-board").click();
  await expectSavedTask(page, "Việc đang gửi");
  await expect(task(page, "Việc lỗi")).toHaveAttribute("data-state", "unsaved");
  await page.unroute(TASKS_API);
  await task(page, "Việc lỗi").getByTestId("todo-task-retry").click();
  await expectSavedTask(page, "Việc lỗi");
  await page.reload();
  await expectTitles(sticky(page), ["Việc đang gửi", "Việc lỗi"]);
});

async function expectLeaveAsks(page: Page) {
  const asked = page.waitForEvent("dialog", T10);
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
}

test("AC-6 Đóng tab khi còn dòng đang lưu hoặc chưa lưu thì trình duyệt hỏi, hết thì không", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  // Chỉ dòng đang lưu.
  const gate = await hold(page, TASKS_API, "POST");
  await addTask(page, "Việc đang gửi");
  await gate.arrived(1);
  await expectLeaveAsks(page);
  await gate.release();
  await expectSavedTask(page, "Việc đang gửi");
  await page.unroute(TASKS_API);

  // Chỉ dòng chưa lưu.
  await on(page, TASKS_API, "POST", respond500);
  await addTask(page, "Việc lỗi");
  await expect(task(page, "Việc lỗi")).toHaveAttribute("data-state", "unsaved", T10);
  await expectLeaveAsks(page);

  // Không còn dòng nào như vậy.
  await task(page, "Việc lỗi").getByTestId("todo-task-discard").click();
  await expect(task(page, "Việc lỗi")).toHaveCount(0);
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

test("AC-6 Đăng xuất rồi người khác đăng nhập trong cùng tab không thấy và không gửi dòng cũ", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI, [{ tool: "todo" }]);
  await createMember(harness, AN, [{ tool: "todo" }]);
  await actAs(harness, context, baseURL!, MAI);
  await firstSticky(page, "Bảng của Mai");

  const held: Route[] = [];
  await on(page, TASKS_API, "POST", async (route) => {
    if ((route.request().postData() ?? "").includes("Việc lỗi")) await respond500(route);
    else held.push(route);
  });
  await addTask(page, "Việc lỗi", "Bảng của Mai");
  await expect(task(page, "Việc lỗi")).toHaveAttribute("data-state", "unsaved", T10);
  await addTask(page, "Việc đang gửi", "Bảng của Mai");
  await addTask(page, "Việc xếp hàng", "Bảng của Mai");
  await expect.poll(() => held.length, T10).toBe(1);

  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  const posts = taskPosts(page);
  await held[0]!.abort("connectionfailed");
  await page.unroute(TASKS_API);

  await login(page, AN);
  await expect(page.getByTestId("sidebar-user")).toContainText(AN, T10);
  await page.getByTestId("nav-todo-board").click();
  await expect(todoPage(page)).toHaveAttribute("data-state", "empty", T10);
  await expect(tasks(page)).toHaveCount(0);
  await page.getByTestId("todo-sticky-name").fill("Bảng của An");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await addTask(page, "Việc của An", "Bảng của An");
  await expectSavedTask(page, "Việc của An");
  await expectTitles(sticky(page, "Bảng của An"), ["Việc của An"]);
  await expect(page.locator("body")).not.toContainText("Việc lỗi");
  await expect(page.locator("body")).not.toContainText("Việc xếp hàng");
  expect(posts, "chỉ việc của An được gửi").toHaveLength(1);
});

test("AC-6 Phiên hết hạn lúc đang lưu, đăng nhập lại cùng người thì dòng vẫn còn và thử lại được", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI, [{ tool: "todo" }]);
  await actAs(harness, context, baseURL!, MAI);
  await firstSticky(page);

  await context.clearCookies();
  await addTask(page, "Việc lúc hết phiên");
  await expect(page).toHaveURL(/\/login\?redirect=/, T10);
  await login(page, MAI);

  await expect(page).toHaveURL(/\/todo$/, T10);
  const row = task(page, "Việc lúc hết phiên");
  await expect(row).toHaveAttribute("data-state", "unsaved", T10);
  await expect(row).toContainText("Chưa lưu");
  await expect(row).toContainText(REASON_401);
  await row.getByTestId("todo-task-retry").click();
  await expectSavedTask(page, "Việc lúc hết phiên");
  await page.reload();
  await expectTitles(sticky(page), ["Việc lúc hết phiên"]);
});

const composingEnter = (input: Locator) =>
  input.evaluate((el) => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", isComposing: true, bubbles: true, cancelable: true }));
  });

test("AC-7 Enter của bộ gõ không ghi việc", async ({ page, harness: _harness }) => {
  await openBoard(page, "empty");
  const createdStickies = stickyPosts(page);
  const createdTasks = taskPosts(page);
  const name = page.getByTestId("todo-sticky-name");

  await name.fill("Kế hoạch tuần");
  await composingEnter(name);
  await expect(name).toHaveValue("Kế hoạch tuần");
  await name.press("Enter");
  await expect(quickAdd(page, "Kế hoạch tuần")).toBeFocused(T10);
  expect(createdStickies, "Enter lúc đang ghép chữ không gửi request").toHaveLength(1);

  const input = quickAdd(page, "Kế hoạch tuần");
  await input.fill("Họp tuần này");
  await composingEnter(input);
  await expect(input).toHaveValue("Họp tuần này");
  await expect(tasks(page)).toHaveCount(0);
  await input.press("Enter");
  await expectSavedTask(page, "Họp tuần này");
  await expect(tasks(page)).toHaveCount(1);
  expect(createdTasks).toHaveLength(1);
});

test("AC-8 Tên việc rỗng hoặc toàn khoảng trắng không làm gì", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  const posts = taskPosts(page);
  await page.keyboard.press("Enter");
  await page.keyboard.type("   ");
  await page.keyboard.press("Enter");
  await expect(quickAdd(page)).toBeFocused();
  await expect(page.getByTestId("todo-quick-add-error")).toHaveCount(0);
  await expect(tasks(page)).toHaveCount(0);

  await addTask(page, "Việc mốc");
  await expectSavedTask(page, "Việc mốc");
  await expect(tasks(page)).toHaveCount(1);
  expect(posts).toHaveLength(1);
});

test("AC-8 Tên việc được cắt khoảng trắng hai đầu", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  await addTask(page, "  Họp 1-1  ");
  await expectSavedTask(page, "Họp 1-1");
  expect(await apiTitles(page.request)).toEqual(["Họp 1-1"]);
});

test("AC-8 Tên việc đúng 200 ký tự lưu đủ và không tràn khỏi sticky", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  const long = "abcdefghij".repeat(20);
  await addTask(page, long);
  await expectSavedTask(page, long);
  expect(await apiTitles(page.request)).toEqual([long]);
  await page.reload();
  await expectSavedTask(page, long);
  const overflow = await sticky(page).evaluate((root) => {
    const box = root.getBoundingClientRect();
    const rows = Array.from(root.querySelectorAll('[data-testid="todo-task"]'));
    const scrollers = [root, ...Array.from(root.querySelectorAll("*"))].filter(
      (el) => el === root || /(auto|scroll)/.test(getComputedStyle(el).overflowX),
    );
    return {
      rowsOutside: rows.filter((r) => r.getBoundingClientRect().right > box.right + 1).length,
      scrollingSideways: scrollers.filter((el) => el.tagName !== "INPUT" && el.scrollWidth > el.clientWidth + 1).length,
    };
  });
  expect(overflow).toEqual({ rowsOutside: 0, scrollingSideways: 0 });
});

test("AC-8 Tên việc 201 ký tự bị từ chối, chữ còn nguyên", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  const posts = taskPosts(page);
  const tooLong = "a".repeat(201);
  await addTask(page, tooLong);
  await expect(page.getByTestId("todo-quick-add-error")).toHaveText("Tên việc tối đa 200 ký tự, đang có 201.");
  await expect(quickAdd(page)).toHaveValue(tooLong);
  await expect(tasks(page)).toHaveCount(0);
  expect(posts).toHaveLength(0);
});

test("AC-8 Hai việc trùng tên là bình thường", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  await addTask(page, "Gọi lại");
  await addTask(page, "Gọi lại");
  await expect(sticky(page).locator('[data-testid="todo-task"][data-state="open"]')).toHaveCount(2, T10);
  await page.reload();
  await expectTitles(sticky(page), ["Gọi lại", "Gọi lại"]);
});

test("AC-8 Thẻ HTML, chữ Nhật và URL hiện nguyên văn", async ({ page, harness: _harness }) => {
  await firstSticky(page);
  const raw = "<b>x</b> 日本語 https://a.b";
  await addTask(page, raw);
  await expectSavedTask(page, raw);
  await page.reload();
  await expectSavedTask(page, raw);
  await expect(sticky(page).locator("b")).toHaveCount(0);
  await expect(sticky(page).locator("a")).toHaveCount(1);
  await expect(sticky(page).locator("a")).toHaveAttribute("href", "https://a.b");
});

test("AC-9 Tạo sticky", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  const add = page.getByTestId("todo-add-sticky");
  const form = page.getByTestId("todo-sticky-form");
  const posts = stickyPosts(page);

  await add.click();
  await expect(form).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("todo-sticky-name")).toBeFocused();
  for (const [i, color] of COLOR_NAMES.entries()) await expect(colorRadios(page).nth(i)).toHaveAccessibleName(color);
  expect(await checkedColorIndex(page), "không chọn sẵn màu đã dùng").toBeGreaterThan(0);

  await page.getByTestId("todo-sticky-cancel").click();
  await expect(form).toHaveCount(0);
  await expect(add).toBeFocused();
  await expect(stickies(page)).toHaveCount(1);
  expect(posts).toHaveLength(0);

  await add.click();
  const color = await nextColorByArrow(page);
  await expect(page.getByTestId("todo-sticky-color-name")).toHaveText(`Màu: ${COLOR_NAMES[color]}`);
  await page.getByTestId("todo-sticky-name").fill("Dự án");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(stickies(page)).toHaveCount(2, T10);
  await expect(stickies(page).nth(0)).toContainText(STICKY);
  await expect(stickies(page).nth(1)).toContainText("Dự án");
  await expect(stickies(page).nth(1)).toHaveAttribute("data-color", String(color + 1));
  await expect(quickAdd(page, "Dự án")).toBeFocused();
  await page.reload();
  await expect(stickies(page)).toHaveCount(2, T10);
  await expect(stickies(page).nth(1)).toContainText("Dự án");
  await expect(stickies(page).nth(1)).toHaveAttribute("data-color", String(color + 1));
});

test("AC-9 Màu ít được dùng nhất được chọn sẵn", async ({ page, harness: _harness }) => {
  for (const color of [1, 2, 3, 5, 6]) await apiSticky(page.request, `Chủ đề ${color}`, color);
  await openBoard(page);
  await page.getByTestId("todo-add-sticky").click();
  await expect(colorRadios(page).nth(3)).toBeChecked();
});

test("AC-10 Tên sticky không hợp lệ giữ form, chữ và màu", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  await page.getByTestId("todo-add-sticky").click();
  const color = await nextColorByArrow(page);
  const name = page.getByTestId("todo-sticky-name");
  const error = page.getByTestId("todo-sticky-form-error");

  for (const c of [
    { value: "", error: ERR_NAME_EMPTY },
    { value: "a".repeat(41), error: "Tên sticky tối đa 40 ký tự, đang có 41." },
    { value: "  việc CHUNG ", error: /^Đã có sticky “.*”\. Hãy đặt tên khác\.$/ },
  ]) {
    await name.fill(c.value);
    await page.getByTestId("todo-sticky-submit").click();
    await expect(error).toHaveText(c.error, T10);
    await expect(page.getByTestId("todo-sticky-form")).toBeVisible();
    await expect(name).toHaveValue(c.value);
    await expect(colorRadios(page).nth(color)).toBeChecked();
    await expect(stickies(page)).toHaveCount(1);
  }
  expect(await apiBoard(page.request)).toHaveLength(1);
});

test("AC-10 Server lỗi lúc tạo sticky rồi gửi lại chỉ có một sticky", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  await page.getByTestId("todo-add-sticky").click();
  await on(page, STICKIES_API, "POST", respond500);
  const name = page.getByTestId("todo-sticky-name");
  await name.fill("Dự án");
  await page.getByTestId("todo-sticky-submit").click();
  await expect(page.getByTestId("todo-sticky-form-error")).toHaveText(ERR_STICKY_SERVER, T10);
  await expect(name).toHaveValue("Dự án");
  await expect(stickies(page)).toHaveCount(1);

  await page.unroute(STICKIES_API);
  await page.getByTestId("todo-sticky-submit").click();
  await expect(stickies(page)).toHaveCount(2, T10);
  await page.reload();
  await expect(stickies(page)).toHaveCount(2, T10);
  await expect(sticky(page, "Dự án")).toHaveCount(1);
});

test("AC-10 Bấm gửi hai lần liền chỉ tạo một sticky", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  await page.getByTestId("todo-add-sticky").click();
  await on(page, STICKIES_API, "POST", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.getByTestId("todo-sticky-name").fill("Dự án");
  await page.getByTestId("todo-sticky-submit").dblclick();
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(page.getByTestId("todo-sticky-form")).toHaveCount(0, T10);
  await expect(sticky(page, "Dự án")).toHaveCount(1, T10);
  await page.reload();
  await expect(stickies(page)).toHaveCount(2, T10);
});

test("AC-10 Đủ 20 sticky thì không thêm được nữa", async ({ page, harness: _harness }) => {
  for (let i = 1; i <= 19; i++) await apiSticky(page.request, `Chủ đề ${i}`, ((i - 1) % 6) + 1);
  await openBoard(page);
  const add = page.getByTestId("todo-add-sticky");
  await expect(add).toBeEnabled();
  await add.click();
  await page.getByTestId("todo-sticky-name").fill("Chủ đề 20");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(stickies(page)).toHaveCount(20, T10);
  await expect(add).toBeDisabled();
  await expect(page.getByTestId("todo-sticky-limit")).toHaveText(STICKY_LIMIT);
});

/** Chữ tên việc trên dòng (hoặc phần tử bọc nó trong dòng) có gạch ngang. */
const struck = (page: Page, title: string) =>
  task(page, title)
    .getByText(title, { exact: true })
    .evaluate((el) => {
      for (let e: Element | null = el; e && e.getAttribute("data-testid") !== "todo-sticky"; e = e.parentElement) {
        if (getComputedStyle(e).textDecorationLine.includes("line-through")) return true;
      }
      return false;
    });

async function stickyWithAbc(api: APIRequestContext) {
  const id = await apiSticky(api, STICKY, 1);
  for (const title of ["Việc A", "Việc B", "Việc C"]) await apiTask(api, id, title);
}
async function expectDone(page: Page, title: string) {
  await expect(task(page, title)).toHaveAttribute("data-state", "done", T10);
  await expect(toggle(page, title)).toBeChecked();
}
async function expectOpen(page: Page, title: string) {
  await expect(task(page, title)).toHaveAttribute("data-state", "open", T10);
  await expect(toggle(page, title)).not.toBeChecked();
}
const apiDone = async (api: APIRequestContext, title: string) =>
  (await apiBoard(api)).flatMap((s) => s.tasks).find((t) => t.title === title)!.doneAt !== null;

test("AC-11 Tick xong và bỏ tick", async ({ page, harness }) => {
  await stickyWithAbc(page.request);
  await openBoard(page);
  await expect(openCount(page)).toHaveText("3 chưa xong");

  // Bằng chuột.
  await harness.setClock("2026-12-01T04:00:00Z");
  await toggle(page, "Việc A").click();
  await expectDone(page, "Việc A");
  await expectTitles(sticky(page), ["Việc B", "Việc C", "Việc A"]);
  await expect(sticky(page)).toContainText("Đã xong (1)");
  expect(await struck(page, "Việc A")).toBe(true);
  expect(await struck(page, "Việc B")).toBe(false);
  await expect(openCount(page)).toHaveText("2 chưa xong");
  await expect(toggle(page, "Việc A")).toBeFocused();
  await expect.poll(() => apiDone(page.request, "Việc A"), T10).toBe(true);

  // Bỏ tick: về đúng chỗ cũ.
  await toggle(page, "Việc A").press("Space");
  await expectOpen(page, "Việc A");
  await expectTitles(sticky(page), ["Việc A", "Việc B", "Việc C"]);
  await expect(openCount(page)).toHaveText("3 chưa xong");
  await expect(toggle(page, "Việc A")).toBeFocused();
  await expect.poll(() => apiDone(page.request, "Việc A"), T10).toBe(false);

  // Bằng phím Space; việc xong gần nhất đứng đầu phần "Đã xong".
  await harness.setClock("2026-12-01T05:00:00Z");
  await toggle(page, "Việc A").press("Space");
  await expectDone(page, "Việc A");
  await expect(toggle(page, "Việc A")).toBeFocused();
  await expect.poll(() => apiDone(page.request, "Việc A"), T10).toBe(true);
  await harness.setClock("2026-12-01T06:00:00Z");
  await toggle(page, "Việc B").click();
  await expectDone(page, "Việc B");
  await expectTitles(sticky(page), ["Việc C", "Việc B", "Việc A"]);
  await expect.poll(() => apiDone(page.request, "Việc B"), T10).toBe(true);

  await page.reload();
  await expectDone(page, "Việc B");
  await expectDone(page, "Việc A");
  await expectOpen(page, "Việc C");
  await expectTitles(sticky(page), ["Việc C", "Việc B", "Việc A"]);
  await expect(openCount(page)).toHaveText("1 chưa xong");
});

test("AC-12 Tick thất bại trả việc về chưa xong và báo lỗi", async ({ page, harness: _harness }) => {
  await stickyWithAbc(page.request);
  await openBoard(page);
  await quickAdd(page).fill("đang gõ dở");
  await on(page, DONE_API, "PUT", respond500);
  await toggle(page, "Việc A").click();
  const error = sticky(page).getByTestId("todo-tick-error");
  await expect(error).toHaveText("Chưa cập nhật được “Việc A”. Hãy tick lại.", T10);
  await expectOpen(page, "Việc A");
  await expectTitles(sticky(page), ["Việc A", "Việc B", "Việc C"]);
  await expect(quickAdd(page)).toHaveValue("đang gõ dở");

  await page.unroute(DONE_API);
  await toggle(page, "Việc B").click();
  await expectDone(page, "Việc B");
  await expect(error).toHaveCount(0);
  await expect(quickAdd(page)).toHaveValue("đang gõ dở");
});

test("AC-12 Tick rồi bỏ tick liền nhau khi server chậm: lần bấm cuối thắng", async ({ page, harness: _harness }) => {
  await stickyWithAbc(page.request);
  await openBoard(page);
  let first: Route | undefined;
  let puts = 0;
  let answered = 0;
  page.on("response", (r) => {
    if (r.request().method() === "PUT" && /\/api\/todo\/tasks\/[^/]+\/done$/.test(new URL(r.url()).pathname)) answered++;
  });
  await on(page, DONE_API, "PUT", async (route) => {
    if (++puts === 1) first = route;
    else await route.continue();
  });

  await toggle(page, "Việc A").click();
  await expectDone(page, "Việc A");
  await toggle(page, "Việc A").click();
  await expectOpen(page, "Việc A");
  await expect.poll(() => first !== undefined, T10).toBe(true);
  await first!.continue();

  // Hai câu trả lời: lần tick, rồi lần bỏ tick gửi sau đó.
  await expect.poll(() => answered, T10).toBeGreaterThanOrEqual(2);
  await expectOpen(page, "Việc A");
  await expect.poll(() => apiDone(page.request, "Việc A"), T10).toBe(false);
  await page.reload();
  await expectOpen(page, "Việc A");
});

test("AC-13 Sticky nhiều việc không phá cái nhìn bao quát", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const names = ["Việc chung", "Dự án", "Cá nhân", "Chờ phản hồi"];
  const ids: number[] = [];
  for (const [i, name] of names.entries()) ids.push(await apiSticky(page.request, name, i + 1));
  const title = (i: number) => `Việc số ${i}${" cần xem lại cùng cả nhóm".repeat(i % 5)}`;
  for (let i = 1; i <= 60; i++) await apiTask(page.request, ids[0]!, title(i));
  await openBoard(page);
  await expect(sticky(page).getByTestId("todo-task")).toHaveCount(60, T10);

  for (const name of names) await expect(stickies(page).getByText(name, { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(quickAdd(page)).toBeInViewport({ ratio: 1 });
  await expect(task(page, title(60))).not.toBeInViewport();

  await addTask(page, "Việc mới ghi");
  await expectSavedTask(page, "Việc mới ghi");
  await expect(task(page, "Việc mới ghi")).toBeInViewport({ ratio: 0.9 });
  // Cuộn bên trong sticky: tên bốn sticky và ô ghi nhanh vẫn ở nguyên trong khung nhìn.
  for (const name of names) await expect(stickies(page).getByText(name, { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(quickAdd(page)).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 720, height: 800 });
  await expect
    .poll(() =>
      todoPage(page).evaluate((el) => {
        let worst = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        for (let e: Element | null = el; e; e = e.parentElement) {
          if (e !== document.documentElement && e.clientWidth > 0) worst = Math.max(worst, e.scrollWidth - e.clientWidth);
        }
        return worst;
      }),
    )
    .toBeLessThanOrEqual(1);
});

test("AC-13 Sticky đủ 200 việc chưa xong thì từ chối ghi thêm, không mất chữ", async ({ page, harness: _harness }) => {
  const id = await apiSticky(page.request, STICKY, 1);
  for (let i = 1; i <= 199; i++) await apiTask(page.request, id, `Việc số ${i}`);
  await openBoard(page);
  await addTask(page, "Việc thứ 200");
  await expectSavedTask(page, "Việc thứ 200");

  await addTask(page, "Việc thứ 201");
  await expect(page.getByTestId("todo-quick-add-error")).toHaveText(TASK_LIMIT, T10);
  await expect(quickAdd(page)).toHaveValue("Việc thứ 201");
  await expect(sticky(page).getByTestId("todo-task")).toHaveCount(200);
  expect(await apiTitles(page.request)).toHaveLength(200);
});

/** Hai tab cùng phiên, cả hai đã mở bảng và kênh đẩy đã nối. */
async function twoTabs(page: Page, context: BrowserContext, harness: Harness): Promise<Page> {
  await apiSticky(page.request, STICKY, 1);
  await openBoard(page);
  const second = await context.newPage();
  await openBoard(second);
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
  return second;
}

test("AC-14 Tab thứ hai hiện theo tab thứ nhất mà không tải lại, chữ đang gõ còn nguyên", async ({ page, context, harness }) => {
  const tab2 = await twoTabs(page, context, harness);
  await tab2.evaluate(() => {
    (window as unknown as { __noReload: boolean }).__noReload = true;
  });
  await quickAdd(tab2).fill("đang gõ dở ở tab 2");

  await page.getByTestId("todo-add-sticky").click();
  await page.getByTestId("todo-sticky-name").fill("Dự án");
  await page.getByTestId("todo-sticky-name").press("Enter");
  await expect(sticky(tab2, "Dự án")).toHaveCount(1, T10);

  await addTask(page, "Việc từ tab 1");
  await expectSavedTask(tab2, "Việc từ tab 1");
  await toggle(page, "Việc từ tab 1").click();
  await expectDone(tab2, "Việc từ tab 1");

  await expect(quickAdd(tab2)).toHaveValue("đang gõ dở ở tab 2");
  expect(await tab2.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
});

test("AC-14 Hai tab cùng ghi việc vào một sticky thì cả hai đều có đủ", async ({ page, context, harness }) => {
  const tab2 = await twoTabs(page, context, harness);
  const gate1 = await hold(page, TASKS_API, "POST");
  const gate2 = await hold(tab2, TASKS_API, "POST");
  await addTask(page, "Việc của tab một");
  await addTask(tab2, "Việc của tab hai");
  await gate1.arrived(1);
  await gate2.arrived(1);
  await Promise.all([gate1.release(), gate2.release()]);

  for (const p of [page, tab2]) {
    await expectSavedTask(p, "Việc của tab một");
    await expectSavedTask(p, "Việc của tab hai");
    await expect(tasks(p)).toHaveCount(2);
  }
});

test("AC-15 Bảng riêng từng người", async ({ page, context, baseURL, harness, browser }) => {
  await createMember(harness, MAI, [{ tool: "todo" }]);
  await createMember(harness, AN, [{ tool: "todo" }]);
  await actAs(harness, context, baseURL!, MAI);
  const stickyId = await apiSticky(page.request, "Bảng S của Mai", 1);
  const taskId = await apiTask(page.request, stickyId, "Việc T của Mai");
  const maiBefore = await apiBoard(page.request);

  const anCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, anCtx, baseURL!, AN);
  const an = await anCtx.newPage();
  await openBoard(an, "empty");
  await expect(an.getByTestId("todo-intro")).toBeVisible();
  await expect(stickies(an)).toHaveCount(0);
  await expect(an.locator("body")).not.toContainText("của Mai");

  const adminCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, adminCtx, baseURL!, "fake-user");
  const admin = await adminCtx.newPage();
  await openBoard(admin, "empty");
  await expect(admin.locator("body")).not.toContainText("của Mai");

  const read = async (res: { status(): number; text(): Promise<string> }) => ({ status: res.status(), body: await res.text() });
  const post = async (id: number) =>
    read(await an.request.post(`/api/todo/stickies/${id}/tasks`, { data: { title: "Chen vào", clientKey: clientKey() } }));
  const put = async (id: number) => read(await an.request.put(`/api/todo/tasks/${id}/done`, { data: { done: true } }));
  const foreignSticky = await post(stickyId);
  expect(foreignSticky.status).toBe(404);
  expect(foreignSticky).toEqual(await post(999_999));
  const foreignTask = await put(taskId);
  expect(foreignTask.status).toBe(404);
  expect(foreignTask).toEqual(await put(999_999));
  expect(await apiBoard(page.request)).toEqual(maiBefore);

  // Thao tác của Mai không làm tab của An tải lại bảng; tab thứ hai của Mai là đối chứng rằng tín hiệu đã phát.
  await openBoard(page);
  await expect
    .poll(async () => (await harness.pushConnections()).map((c) => c.username).filter((u) => u === MAI || u === AN).sort(), T10)
    .toEqual(expect.arrayContaining([AN, MAI]));
  const anReads = recordRequests(an, "GET", /^\/api\/todo\/board$/);
  // Cửa sổ lắng ban đầu: lượt đọc do kênh đẩy vừa nối (nếu có) xảy ra trước khi đếm.
  await an.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 1500)));
  const settled = anReads.length;
  await apiTask(page.request, stickyId, "Việc mới của Mai");
  await expectSavedTask(page, "Việc mới của Mai");
  await an.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 2000)));
  expect(anReads.length, "tab của An không tải lại bảng").toBe(settled);
  await anCtx.close();
  await adminCtx.close();
});

test("AC-16 Member chưa được cấp Todo bị chặn", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, AN, [{ tool: "translator", projects: ["org:fake/1"] }]);
  await actAs(harness, context, baseURL!, AN);
  await page.goto("/");
  await expect(page.getByTestId("nav-inbox")).toBeVisible(T10);
  await expect(page.locator('li[data-tool="todo"]')).toHaveCount(0);
  await expect(page.getByTestId("nav-todo-board")).toHaveCount(0);

  await page.goto(URL_TODO);
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", "todo");
  await expect(noAccess).toContainText("Bạn chưa được cấp quyền dùng Todo.");
  await expect(todoPage(page)).toHaveCount(0);

  const key = clientKey();
  for (const res of [
    await page.request.get("/api/todo/board"),
    await page.request.post("/api/todo/stickies", { data: { name: "x", color: 1, clientKey: key } }),
    await page.request.post("/api/todo/stickies/1/tasks", { data: { title: "x", clientKey: key } }),
    await page.request.put("/api/todo/tasks/1/done", { data: { done: true } }),
  ]) {
    expect(res.status(), res.url()).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  }
});

test("AC-16 Form Link mời có ô Cho dùng Todo chưa tick, không có danh sách project", async ({ page, harness: _harness }) => {
  await page.goto("/admin/invites");
  await expect(page.getByTestId("invite-form")).toBeVisible(T10);
  const set = page.locator('[data-testid="invite-tool"][data-tool="todo"]');
  await expect(set.getByRole("checkbox", { name: "Cho dùng Todo" })).not.toBeChecked(T10);
  await expect(set.getByTestId("invite-project-option")).toHaveCount(0);
});

test("AC-16 Admin cấp Todo trong Sửa quyền, member được đưa tới bảng của mình", async ({ page, harness, browser, baseURL }) => {
  await createMember(harness, MAI, []);
  const maiCtx = await browser.newContext({ baseURL: baseURL! });
  await actAs(harness, maiCtx, baseURL!, MAI);
  const mai = await maiCtx.newPage();
  await mai.goto("/");
  await expect(mai.getByTestId("no-access-page")).toBeVisible(T10);

  await page.goto("/admin/members");
  const row = page
    .getByTestId("member-row")
    .filter({ has: page.getByTestId("member-username").filter({ hasText: new RegExp(`^${MAI}$`) }) });
  await row.getByTestId("member-actions").click();
  await row.getByTestId("member-edit-access").click();
  const option = row.getByTestId("member-access-editor").locator('[data-testid="member-access-tool-option"][data-tool="todo"]');
  await expect(option).toContainText("Cho dùng Todo", T10);
  await expect(option.getByRole("checkbox")).not.toBeChecked();
  await expect(option.getByTestId("member-access-project-option")).toHaveCount(0);
  await option.getByRole("checkbox").check();
  await row.getByTestId("member-access-save").click();
  await expect(row.getByTestId("member-access")).toContainText("Todo", T10);

  await mai.goto("/");
  await expect(mai).toHaveURL(/\/todo$/, T10);
  await expect(todoPage(mai)).toHaveAttribute("data-state", "empty", T10);
  await mai.keyboard.type(STICKY);
  await mai.keyboard.press("Enter");
  await addTask(mai, "Việc đầu của mai");
  await expectSavedTask(mai, "Việc đầu của mai");
  await maiCtx.close();
});

test("AC-17 Không tải được bảng lần đầu, Thử lại thì bảng hiện", async ({ page, harness: _harness }) => {
  await apiSticky(page.request, STICKY, 1);
  await on(page, BOARD_API, "GET", respond500);
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", "error", T15);
  const error = page.getByTestId("todo-load-error");
  await expect(error).toContainText("Không tải được bảng việc");
  await expect(error).toContainText("Có thể do mất mạng hoặc Bridge Tools đang tắt. Hãy thử lại sau ít phút.");
  await expect(page.getByTestId("todo-load-retry")).toHaveText("Thử lại");
  await expect(page.getByTestId("todo-intro")).toHaveCount(0);
  await expect(page.getByTestId("todo-sticky-form")).toHaveCount(0);
  await expect(page.getByTestId("todo-add-sticky")).toBeHidden();

  await page.unroute(BOARD_API);
  await page.getByTestId("todo-load-retry").click();
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(sticky(page)).toHaveCount(1);
  await expect(error).toHaveCount(0);
});

test("AC-17 Lỗi ở lần làm mới sau thì giữ bảng đang có, chỉ báo nhỏ", async ({ page, harness }) => {
  const id = await apiSticky(page.request, STICKY, 1);
  await apiTask(page.request, id, "Việc đang hiện");
  await openBoard(page);
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === "fake-user"), T10).toBe(true);
  await on(page, BOARD_API, "GET", respond500);
  // Thay đổi từ nơi khác làm trang đọc lại bảng.
  await apiTask(page.request, id, "Việc ghi từ nơi khác");

  await expect(page.getByTestId("todo-refresh-error")).toHaveText("Chưa cập nhật được bảng, sẽ tự thử lại.", T15);
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready");
  await expectSavedTask(page, "Việc đang hiện");
  await expect(quickAdd(page)).toBeVisible();
  await expect(page.getByTestId("todo-load-error")).toHaveCount(0);
});
