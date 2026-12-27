// @story: 196
// Số việc chưa xong của Hôm nay ở mục "Todo" của menu (AC-1 … AC-11).
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Request, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const DESKTOP = { width: 1280, height: 800 };
const INBOX = "/";
const WORKLOG = "/worklog-assistant/day";
const ACCOUNT = "/account";
const URL_TODO = "/todo";

const COUNT_PATH = "/api/todo/today/open-count";
const BOARD_PATH = "/api/todo/board";
const COUNT_API = `**${COUNT_PATH}`;
const BOARD_API = `**${BOARD_PATH}`;
const DONE_API = "**/api/todo/tasks/*/done";
const TODAY_API = "**/api/todo/today/item";

const STICKY = "Việc chung";
const OTHER = "Dự án";
const A = "Việc A";
const B = "Việc B";
const C = "Việc C";
const D = "Việc D";
const PASSWORD = "mat-khau-thanh-vien-1";
const MAI = "mai";
const AN = "an";
const BINH = "binh";

// Ngày VN: 28/11/2026 Thứ Bảy, 01/12 Thứ Ba (hôm nay), 02/12 Thứ Tư.
const PAST = "2026-11-28";
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";

const described = (n: number) => `Hôm nay còn ${n} việc chưa xong`;

test.use({ viewport: DESKTOP });

// ---- Dữ liệu "Given" qua API thật của app fake ----

let keySeq = 0;
const clientKey = () => (Date.now().toString(16) + (++keySeq).toString(16).padStart(8, "0")).padStart(32, "0");

/** Đặt đồng hồ server về `hhmm` giờ VN của `day`. */
const setVn = (harness: Harness, day: string, hhmm = "10:00") => harness.setClock(new Date(`${day}T${hhmm}:00+07:00`).toISOString());

async function apiSticky(api: APIRequestContext, name: string): Promise<number> {
  const res = await api.post("/api/todo/stickies", { data: { name, color: 1, clientKey: clientKey() } });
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
  const json = (res.headers()["content-type"] ?? "").includes("application/json");
  expect(res.ok() && json, `PUT ${path} ${JSON.stringify(data)}: ${res.status()}`).toBe(true);
}
const apiSetDone = (api: APIRequestContext, taskId: number, done = true) => apiPut(api, `/api/todo/tasks/${taskId}/done`, { done });
const apiDeleteTask = (api: APIRequestContext, taskId: number) => apiPut(api, `/api/todo/tasks/${taskId}/deleted`, { deleted: true });
const apiDeleteSticky = (api: APIRequestContext, id: number) => apiPut(api, `/api/todo/stickies/${id}/deleted`, { deleted: true });
/** Đưa vào (hay bỏ khỏi) Hôm nay của `day`; `day` là ngày hiện tại của đồng hồ server, hoặc ngày kế hoạch. */
const apiChoose = (api: APIRequestContext, day: string, taskId: number, chosen = true) =>
  apiPut(api, "/api/todo/today/item", { day, item: { kind: "task", id: taskId }, chosen });
async function chooseAll(api: APIRequestContext, day: string, ids: number[]) {
  for (const id of ids) await apiChoose(api, day, id);
}
/** Gieo việc cho ngày `planDay` lúc đồng hồ đứng ở ngày đó rồi trả đồng hồ về `today` (như kế hoạch đã lên từ trước). */
async function seedPlan(api: APIRequestContext, harness: Harness, planDay: string, ids: number[], today: string, hhmm = "10:00") {
  await setVn(harness, planDay);
  await chooseAll(api, planDay, ids);
  await setVn(harness, today, hhmm);
}
async function seed(api: APIRequestContext, titles: string[], name: string = STICKY) {
  const stickyId = await apiSticky(api, name);
  const ids: number[] = [];
  for (const title of titles) ids.push(await apiTask(api, stickyId, title));
  return { stickyId, ids };
}
/** `titles` trong một sticky, tất cả ở Hôm nay của DAY1. */
async function seedToday(api: APIRequestContext, titles: string[] = [A, B, C]) {
  const seeded = await seed(api, titles);
  await chooseAll(api, DAY1, seeded.ids);
  return seeded;
}

async function createMember(harness: Harness, username: string, tool = "todo") {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, [{ tool }]);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const s = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
}
/** Một cảnh báo thật ở "Tình trạng": một chu kỳ poll lỗi đăng nhập GitHub. */
async function oneStatusAlert(harness: Harness) {
  await harness.failGitHub(1, "not_authenticated");
  expect((await harness.runPoll()).status).toBe("FAIL");
}

// ---- Locator ----

const sidebar = (page: Page) => page.getByTestId("app-sidebar");
const navCount = (page: Page) => page.getByTestId("todo-nav-count");
const todoLink = (page: Page) => page.getByTestId("nav-todo-board");
const todoPage = (page: Page) => page.getByTestId("todo-page");
const task = (page: Page, title: string) => page.getByTestId("todo-task").filter({ has: page.getByText(title, { exact: true }) });
const toggle = (page: Page, title: string) => task(page, title).getByTestId("todo-task-toggle");
const taskMore = (page: Page, title: string) => task(page, title).getByTestId("todo-task-actions");
const taskMenu = (page: Page) => page.getByTestId("todo-task-action-row");
const items = (page: Page) => page.getByTestId("todo-today-item");
const item = (page: Page, title: string) =>
  items(page).filter({ has: page.getByText(title, { exact: true }).and(page.locator(':not([data-testid="todo-today-topic"])')) });
const openItems = (page: Page) => page.locator('[data-testid="todo-today-item"][data-state="open"]');
const itemMore = (page: Page, title: string) => item(page, title).getByTestId("todo-today-actions");
const planItems = (page: Page) => page.getByTestId("todo-plan-item");
const stickyMore = (page: Page, name: string) =>
  page
    .getByTestId("todo-sticky")
    .filter({ has: page.getByRole("textbox", { name: `Ghi việc vào ${name}`, exact: true }) })
    .getByTestId("todo-sticky-actions");

// ---- Khẳng định và thao tác như người dùng ----

async function expectCount(target: Page, n: number) {
  if (n === 0) {
    await expect(navCount(target)).toHaveCount(0, T10);
    await expect(todoLink(target)).toHaveAccessibleDescription("", T10);
    return;
  }
  await expect(navCount(target)).toHaveText(String(n), T10);
  await expect(todoLink(target)).toHaveAccessibleDescription(described(n), T10);
}
/** Số ở menu bằng số việc chưa xong đang thấy trong dải. */
async function expectMatchesStrip(page: Page, n: number) {
  await expect(openItems(page)).toHaveCount(n, T10);
  await expectCount(page, n);
}
async function openBoard(page: Page) {
  await page.goto(URL_TODO);
  await expect(todoPage(page)).toHaveAttribute("data-state", "ready", T10);
}
/** Như khi tab hiện lại: trang đọc lại dữ liệu ngay. */
const tabShown = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));

/** Bấm một mục của menu ⋯ vừa mở, chờ hết bận. */
async function press(button: Locator) {
  await expect(button).toBeVisible(T10);
  await expect(button).not.toHaveAttribute("aria-disabled", "true", T10);
  await button.click();
}
async function fromTaskMenu(page: Page, title: string, button: (menu: Locator) => Locator) {
  await taskMore(page, title).click();
  await press(button(taskMenu(page)));
}
const addToday = (page: Page, title: string) => fromTaskMenu(page, title, (menu) => menu.getByTestId("todo-task-today"));
async function removeFromStrip(page: Page, title: string) {
  await itemMore(page, title).click();
  await press(page.getByTestId("todo-today-remove"));
}
async function deleteSticky(page: Page, name: string) {
  await stickyMore(page, name).click();
  await press(page.getByTestId("todo-sticky-action-row").getByTestId("todo-sticky-delete"));
}
const undo = (page: Page) => press(page.getByTestId("todo-undo-action"));

// ---- Request, lỗi và trễ ----

/** Đường dẫn các request của trang tới `/api/todo/`. */
function todoRequests(page: Page) {
  const seen: Array<{ method: string; path: string }> = [];
  page.on("request", (r: Request) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/todo/")) seen.push({ method: r.method(), path });
  });
  return {
    counts: () => seen.filter((r) => r.method === "GET" && r.path === COUNT_PATH).length,
    boards: () => seen.filter((r) => r.method === "GET" && r.path === BOARD_PATH).length,
    all: () => seen.length,
  };
}
/** Theo dõi request `/api/*` của trang; `wait` chờ tới khi không còn cái nào đang bay trong 1,5 giây (bỏ luồng đẩy). */
function apiActivity(page: Page) {
  const inflight = new Set<Request>();
  let last = Date.now();
  const isApi = (r: Request) => /\/api\/(?!events(\?|$))/.test(r.url());
  page.on("request", (r) => {
    if (!isApi(r)) return;
    inflight.add(r);
    last = Date.now();
  });
  const end = (r: Request) => {
    if (inflight.delete(r)) last = Date.now();
  };
  page.on("requestfinished", end);
  page.on("requestfailed", end);
  return {
    wait: () => expect.poll(() => inflight.size === 0 && Date.now() - last >= 1_500, T15).toBe(true),
  };
}
async function on(page: Page, url: string, method: string, handler: (route: Route) => unknown) {
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await handler(route);
  });
}
/** Giữ mọi request khớp tới khi `release`; sau đó trả lời bằng `answer`. */
async function gate(page: Page, url: string, answer: (route: Route) => unknown = (route) => route.continue()) {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  const state = { held: 0, release: open };
  await on(page, url, "PUT", async (route) => {
    state.held += 1;
    await opened;
    await answer(route);
  });
  return state;
}
const respond500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) });
const dropRequest = (route: Route) => route.abort("connectionfailed");
/** Làm hỏng lượt đọc số; `seen()` là số lượt đã bị làm hỏng. */
async function breakCount(page: Page, answer: (route: Route) => unknown) {
  let seen = 0;
  await on(page, COUNT_API, "GET", async (route) => {
    seen += 1;
    await answer(route);
  });
  return { seen: () => seen, mend: () => page.unroute(COUNT_API) };
}
/** Mở một trang khác `/todo` và chờ câu trả lời đếm của nó. */
async function gotoAndCount(page: Page, url: string): Promise<unknown> {
  const counted = page.waitForResponse((r) => new URL(r.url()).pathname === COUNT_PATH, T10);
  await page.goto(url);
  return (await counted).json();
}
/** Ghi lại mọi giá trị số ở menu từ lúc này (`null` = không có số). Sống qua chuyển trang trong app. */
async function watchCount(page: Page) {
  await page.evaluate(() => {
    const seen: Array<string | null> = [];
    const read = () => seen.push(document.querySelector('[data-testid="todo-nav-count"]')?.textContent ?? null);
    read();
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true });
    (window as unknown as { seenNavCounts: Array<string | null> }).seenNavCounts = seen;
  });
  return async () => [...new Set(await page.evaluate(() => (window as unknown as { seenNavCounts: Array<string | null> }).seenNavCounts))];
}
const connected = (harness: Harness, username = "fake-user") =>
  expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === username), T10).toBe(true);
/** Vị trí dọc và độ cao của mọi mục, tiêu đề nhóm trong menu. */
const menuRows = (page: Page) =>
  sidebar(page)
    .locator("nav")
    .locator("a, button")
    .evaluateAll((els) => els.map((el) => [el.getAttribute("data-testid"), Math.round(el.getBoundingClientRect().top), Math.round(el.getBoundingClientRect().height)]));

test.beforeEach(async ({ harness }) => {
  await setVn(harness, DAY1);
});

// ---- AC-1 ----

test("AC-1 Thấy số từ mọi trang", async ({ page, harness }) => {
  await oneStatusAlert(harness);
  await seedToday(page.request);
  const requests = todoRequests(page);

  for (const url of [INBOX, WORKLOG, ACCOUNT]) {
    await test.step(url, async () => {
      await page.goto(url);
      await expectCount(page, 3);
      await expect(sidebar(page).getByRole("link", { name: "Todo", exact: true })).toBeVisible();
      await expect(todoLink(page).getByTestId("todo-nav-count")).toBeVisible();
    });
  }
  expect(requests.boards(), "chưa đọc bảng lần nào").toBe(0);

  // Không phải màu cảnh báo: khác nền với cảnh báo thật ở "Tình trạng".
  const background = (l: Locator) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(page.getByTestId("nav-status-alert")).toBeVisible(T10);
  expect(await background(navCount(page))).not.toBe(await background(page.getByTestId("nav-status-alert")));
  // Không nhận focus, không tự đọc lên khi đổi.
  await expect(navCount(page)).toHaveAttribute("aria-hidden", "true");
  expect(
    await navCount(page).evaluate((el) => ({
      focusable: el.matches("a, button, input, [tabindex]"),
      live: el.closest('[aria-live], [role="status"], [role="alert"]') !== null,
    })),
  ).toEqual({ focusable: false, live: false });
});

test("AC-1 Có hay không có số thì mục Todo cao như nhau, các mục khác không đổi chỗ", async ({ page }) => {
  const { ids } = await seed(page.request, [A, B, C]);
  const activity = apiActivity(page);
  await page.goto(ACCOUNT);
  await expect(todoLink(page)).toBeVisible(T10);
  await activity.wait();
  await expectCount(page, 0);
  const without = await menuRows(page);

  await chooseAll(page.request, DAY1, ids);
  await page.reload();
  await expectCount(page, 3);
  await expect.poll(() => menuRows(page), T10).toEqual(without);
});

// ---- AC-2 ----

const EMPTY_CASES: Array<{ label: string; given: (api: APIRequestContext, harness: Harness) => Promise<void> }> = [
  { label: "chưa có sticky nào", given: async () => {} },
  { label: "có việc nhưng chưa chọn cho hôm nay", given: async (api) => void (await seed(api, [A, B])) },
  {
    label: "mọi việc Hôm nay đã xong",
    given: async (api) => {
      const { ids } = await seedToday(api, [A, B]);
      for (const id of ids) await apiSetDone(api, id);
    },
  },
  {
    label: "chỉ có việc hôm trước chưa xong",
    given: async (api, harness) => {
      const { ids } = await seed(api, [A, B]);
      await seedPlan(api, harness, PAST, ids, DAY1);
    },
  },
  {
    label: "chỉ có kế hoạch ngày mai",
    given: async (api, harness) => {
      const { ids } = await seed(api, [A, B]);
      await seedPlan(api, harness, DAY2, ids, DAY1);
    },
  },
];

for (const { label, given } of EMPTY_CASES) {
  test(`AC-2 Không còn việc thì không có số (${label})`, async ({ page, harness }) => {
    await given(page.request, harness);
    expect(await gotoAndCount(page, ACCOUNT)).toEqual({ openCount: 0 });
    await expect(todoLink(page)).toBeVisible();
    await expectCount(page, 0);

    // Đối chứng: chọn một việc cho hôm nay thì số hiện.
    const { ids } = await seed(page.request, ["Việc đối chứng"], OTHER);
    await chooseAll(page.request, DAY1, ids);
    await page.reload();
    await expectCount(page, 1);
  });
}

// ---- AC-3 ----

test("AC-3 Ở trang Todo, số đổi cùng lúc với dải: tick, bỏ tick, đưa vào, bỏ ra khi server chưa trả lời", async ({ page }) => {
  await seedToday(page.request);
  await seed(page.request, [D], OTHER);
  await openBoard(page);
  await expectMatchesStrip(page, 3);

  const tick = await gate(page, DONE_API);
  await toggle(page, A).click();
  await expect.poll(() => tick.held, T10).toBeGreaterThan(0);
  await expectMatchesStrip(page, 2);
  await toggle(page, A).click();
  await expectMatchesStrip(page, 3);
  tick.release();
  await expectMatchesStrip(page, 3);

  const today = await gate(page, TODAY_API);
  await addToday(page, D);
  await expect.poll(() => today.held, T10).toBe(1);
  await expectMatchesStrip(page, 4);
  today.release();
  await expectMatchesStrip(page, 4);
  await page.unroute(TODAY_API);

  const remove = await gate(page, TODAY_API);
  await removeFromStrip(page, B);
  await expect.poll(() => remove.held, T10).toBe(1);
  await expectMatchesStrip(page, 3);
  remove.release();
  await expectMatchesStrip(page, 3);
});

for (const { label, url, act, optimistic } of [
  { label: "tick", url: DONE_API, act: (page: Page) => toggle(page, A).click(), optimistic: 2 },
  { label: "đưa vào Hôm nay", url: TODAY_API, act: (page: Page) => addToday(page, D), optimistic: 4 },
  { label: "bỏ khỏi Hôm nay", url: TODAY_API, act: (page: Page) => removeFromStrip(page, B), optimistic: 2 },
]) {
  test(`AC-3 Lệnh lỗi thì số và dải cùng về như trước (${label})`, async ({ page }) => {
    await seedToday(page.request);
    await seed(page.request, [D], OTHER);
    await openBoard(page);
    await expectMatchesStrip(page, 3);

    const held = await gate(page, url, respond500);
    await act(page);
    await expect.poll(() => held.held, T10).toBeGreaterThan(0);
    await expectMatchesStrip(page, optimistic);
    held.release();
    await expectMatchesStrip(page, 3);
  });
}

test("AC-3 Xoá việc, xoá sticky, hoàn tác thì số vẫn bằng số việc chưa xong trong dải", async ({ page }) => {
  await seedToday(page.request, [A, B]);
  const other = await seed(page.request, [C, D], OTHER);
  await chooseAll(page.request, DAY1, other.ids);
  await openBoard(page);
  await expectMatchesStrip(page, 4);

  await fromTaskMenu(page, A, (menu) => menu.getByTestId("todo-task-delete"));
  await expectMatchesStrip(page, 3);
  await undo(page);
  await expectMatchesStrip(page, 4);

  await deleteSticky(page, OTHER);
  await expectMatchesStrip(page, 2);
  await undo(page);
  await expectMatchesStrip(page, 4);

  // Tick hết thì số mất.
  for (const [i, title] of [A, B, C, D].entries()) {
    await toggle(page, title).click();
    await expectMatchesStrip(page, 3 - i);
  }
});

test("AC-3 Đổi thứ tự, đổi tên, đưa vào hay bỏ khỏi kế hoạch ngày mai không đổi số", async ({ page }) => {
  await seedToday(page.request);
  await seed(page.request, [D], OTHER);
  await openBoard(page);
  await expectMatchesStrip(page, 3);
  const seen = await watchCount(page);

  await fromTaskMenu(page, A, (menu) => menu.getByRole("button", { name: "Xuống", exact: true }));
  await expect(page.getByTestId("todo-task").first()).toContainText(B, T10);
  await itemMore(page, A).click();
  await press(page.getByTestId("todo-today-down"));
  await expect(items(page).first()).toContainText(B, T10);

  await fromTaskMenu(page, C, (menu) => menu.getByTestId("todo-task-rename"));
  await page.getByTestId("todo-task-edit-input").fill("Việc C đổi tên");
  await page.getByTestId("todo-task-edit-input").press("Enter");
  await expect(item(page, "Việc C đổi tên")).toBeVisible(T10);

  await fromTaskMenu(page, D, (menu) => menu.getByTestId("todo-task-plan"));
  await expect(planItems(page)).toHaveCount(1, T10);
  await fromTaskMenu(page, D, (menu) => menu.getByTestId("todo-task-plan"));
  await expect(planItems(page)).toHaveCount(0, T10);

  await expectMatchesStrip(page, 3);
  expect(await seen()).toEqual(["3"]);
});

// ---- AC-4 ----

for (const { label, answer, settled } of [
  { label: "server trả lời xong số vẫn 2", answer: (route: Route) => route.continue(), settled: 2 },
  { label: "lần tick đó lỗi thì số về 3", answer: respond500, settled: 3 },
]) {
  test(`AC-4 Rời trang Todo (${label})`, async ({ page }) => {
    await seedToday(page.request);
    await openBoard(page);
    await expectMatchesStrip(page, 3);

    const tick = await gate(page, DONE_API, answer);
    await toggle(page, A).click();
    await expect.poll(() => tick.held, T10).toBeGreaterThan(0);
    await expectCount(page, 2);
    const seen = await watchCount(page);

    await page.getByTestId("nav-inbox").click();
    await expect(todoPage(page)).toHaveCount(0, T10);
    await expectCount(page, 2);
    expect(await seen(), "không lúc nào hiện lại 3").not.toContain("3");

    const answered = page.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith("/done"), T10);
    tick.release();
    await answered;
    await expectCount(page, settled);
    if (settled === 2) expect(await seen(), "không lúc nào hiện lại 3").not.toContain("3");
  });
}

// ---- AC-5 ----

test("AC-5 Tab khác", async ({ page, context, harness }) => {
  // `page` là tab 2 (Inbox), `board` là tab 1 (/todo).
  await seedToday(page.request, [A, C]);
  const other = await seed(page.request, [B], OTHER);
  await chooseAll(page.request, DAY1, other.ids);
  await seed(page.request, [D], "Chờ chọn");
  await page.goto(INBOX);
  await expectCount(page, 3);
  await connected(harness);

  const board = await context.newPage();
  await openBoard(board);
  await expectMatchesStrip(board, 3);

  // Mỗi lần chờ ngắn hơn chu kỳ đọc lại 60 giây: chỉ kênh đẩy mới kịp.
  await toggle(board, A).click();
  await expectCount(page, 2);
  await addToday(board, D);
  await expectCount(page, 3);
  await deleteSticky(board, OTHER);
  await expectCount(page, 2);
  await undo(board);
  await expectCount(page, 3);
});

// ---- AC-6 ----

/** Thứ Ba 23:50, đang ở Inbox, A, B, C ở Hôm nay; `planned` việc đầu đã có trong kế hoạch Thứ Tư. */
async function openBeforeMidnight(page: Page, harness: Harness, planned: number) {
  const { ids } = await seed(page.request, [A, B, C]);
  await seedPlan(page.request, harness, DAY2, ids.slice(0, planned), DAY1, "23:50");
  await chooseAll(page.request, DAY1, ids);
  await page.goto(INBOX);
  await expectCount(page, 3);
}

for (const mode of [
  { label: "trong khoảng 60 giây", install: true, reread: (page: Page) => page.clock.fastForward(61_000) },
  { label: "khi tab hiện lại", install: false, reread: tabShown },
]) {
  for (const { planned, what } of [
    { planned: 2, what: "số thành 2" },
    { planned: 0, what: "không có kế hoạch thì số mất" },
  ]) {
    test(`AC-6 Qua nửa đêm khi ở trang khác: ${what} (${mode.label})`, async ({ page, harness }) => {
      if (mode.install) await page.clock.install();
      await openBeforeMidnight(page, harness, planned);
      await setVn(harness, DAY2, "00:01");
      await mode.reread(page);
      await expectCount(page, planned);
    });
  }
}

test.describe("AC-6 trình duyệt đặt múi giờ khác", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("AC-6 Ngày tính theo server", async ({ page, harness }) => {
    await page.clock.setFixedTime(new Date("2027-03-17T12:00:00Z"));
    await openBeforeMidnight(page, harness, 2);
    await setVn(harness, DAY2, "00:01");
    await tabShown(page);
    await expectCount(page, 2);
  });
});

// ---- AC-7 ----

test("AC-7 Đếm đúng như dải", async ({ page }) => {
  const api = page.request;
  const main = await seed(api, ["A chưa xong", "B đã xong", "C đã xoá", "F bỏ khỏi Hôm nay", "Gốc bị xoá", "Gốc còn lại"]);
  const [a, b, c, f, deletedRoot, keptRoot] = main.ids as [number, number, number, number, number, number];
  const gone = await seed(api, ["D thuộc sticky đã xoá"], OTHER);
  const e = await apiTask(api, await apiOpen(api, deletedRoot), "E việc con của gốc đã xoá");
  const g = await apiTask(api, await apiOpen(api, keptRoot), "G việc con chưa xong");
  await chooseAll(api, DAY1, [a, b, c, gone.ids[0]!, e, f, g]);
  await apiSetDone(api, b);
  await apiDeleteTask(api, c);
  await apiDeleteSticky(api, gone.stickyId);
  await apiDeleteTask(api, deletedRoot);
  await apiChoose(api, DAY1, f, false);

  expect(await gotoAndCount(page, ACCOUNT)).toEqual({ openCount: 2 });
  await expectCount(page, 2);
  await openBoard(page);
  await expectMatchesStrip(page, 2);
  await expect(item(page, "A chưa xong")).toHaveAttribute("data-state", "open");
  await expect(item(page, "G việc con chưa xong")).toHaveAttribute("data-state", "open");
});

test("AC-7 Việc lên kế hoạch hôm trước mà xong sớm thì không tính; bỏ tick trong ngày thì tính lại", async ({ page, harness }) => {
  const { ids } = await seed(page.request, [A, B]);
  await seedPlan(page.request, harness, DAY1, ids, PAST);
  await apiSetDone(page.request, ids[0]!);
  await setVn(harness, DAY1);

  await page.goto(ACCOUNT);
  await expectCount(page, 1);
  await apiSetDone(page.request, ids[0]!, false);
  await page.reload();
  await expectCount(page, 2);
});

test("AC-7 Việc gốc và việc con cùng ở Hôm nay thì tính hai", async ({ page }) => {
  const { ids } = await seed(page.request, ["Việc gốc"]);
  const child = await apiTask(page.request, await apiOpen(page.request, ids[0]!), "Việc con");
  await chooseAll(page.request, DAY1, [ids[0]!, child]);

  await page.goto(ACCOUNT);
  await expectCount(page, 2);
  await openBoard(page);
  await expectMatchesStrip(page, 2);
});

// ---- AC-8 ----

test("AC-8 Không được cấp Todo: không có mục, không request, API 403; chưa đăng nhập 401", async ({ page, context, baseURL, harness, browser }) => {
  await createMember(harness, AN, "worklog-assistant");
  await seedToday(page.request);
  const owner = await page.request.get(COUNT_PATH);
  expect(owner.status()).toBe(200);
  expect(await owner.json()).toEqual({ openCount: 3 });

  await actAs(harness, context, baseURL!, AN);
  const requests = todoRequests(page);
  const activity = apiActivity(page);
  for (const url of [WORKLOG, ACCOUNT]) {
    await page.goto(url);
    await expect(page.getByTestId("sidebar-user")).toHaveText(AN, T10);
    await activity.wait();
    await expect(todoLink(page)).toHaveCount(0);
    await expect(navCount(page)).toHaveCount(0);
  }
  expect(requests.all(), "không request nào tới /api/todo/").toBe(0);
  expect((await page.request.get(COUNT_PATH)).status()).toBe(403);

  const anonymous = await browser.newContext({ baseURL: baseURL! });
  expect((await anonymous.request.get(COUNT_PATH)).status()).toBe(401);
  await anonymous.close();
});

test("AC-8 Đổi người trong cùng tab không thấy số của người trước", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI);
  await createMember(harness, BINH);
  await actAs(harness, context, baseURL!, MAI);
  await seedToday(page.request);
  await openBoard(page);
  await expectCount(page, 3);
  expect(await gotoAndCount(page, ACCOUNT)).toEqual({ openCount: 3 });
  await expectCount(page, 3);

  await page.getByTestId("sidebar-logout").click();
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  const seen = await watchCount(page);
  await page.getByLabel("Username").fill(BINH);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("sidebar-user")).toHaveText(BINH, T10);
  const activity = apiActivity(page);
  await page.getByTestId("sidebar-account").click();
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  await activity.wait();
  await expectCount(page, 0);
  expect(await seen(), "Bình không lúc nào thấy số").toEqual([null]);

  const own = await page.request.get(COUNT_PATH);
  expect(own.status()).toBe(200);
  expect(await own.json()).toEqual({ openCount: 0 });
});

// ---- AC-9 ----

for (const { label, answer } of [
  { label: "trả 500", answer: respond500 },
  { label: "mất mạng", answer: dropRequest },
]) {
  test(`AC-9 API ${label} từ đầu: không số, không báo lỗi, menu vẫn dùng được`, async ({ page }) => {
    await seedToday(page.request);
    const broken = await breakCount(page, answer);
    await page.goto(INBOX);
    await expect.poll(broken.seen, T10).toBeGreaterThan(0);
    await expect(todoLink(page)).toBeVisible();
    await expectCount(page, 0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    for (const id of ["nav-inbox", "nav-backlog", "nav-todo-board"]) await expect(page.getByTestId(id)).toBeEnabled();
    await page.getByTestId("nav-backlog").click();
    await expect(page.getByTestId("nav-backlog")).toHaveAttribute("aria-current", "page", T10);

    await broken.mend();
    await tabShown(page);
    await expectCount(page, 3);
  });
}

for (const mode of [
  { label: "trong khoảng 60 giây", install: true, reread: (page: Page) => page.clock.fastForward(61_000) },
  { label: "khi tab hiện lại", install: false, reread: tabShown },
]) {
  test(`AC-9 Lần đọc lại lỗi thì giữ số, trả lời lại được thì số đúng (${mode.label})`, async ({ page, harness }) => {
    if (mode.install) await page.clock.install();
    // Sang Thứ Tư số đúng là 2; đổi ngày không phát gì qua kênh đẩy.
    await openBeforeMidnight(page, harness, 2);

    const broken = await breakCount(page, respond500);
    await setVn(harness, DAY2, "00:01");
    await mode.reread(page);
    await expect.poll(broken.seen, T10).toBeGreaterThan(0);
    await expectCount(page, 3);
    await expect(page.getByRole("alert")).toHaveCount(0);

    await broken.mend();
    await mode.reread(page);
    await expectCount(page, 2);
  });
}

test("AC-9 Trang Todo không tải được bảng: báo lỗi của trang, menu vẫn dùng được và giữ số", async ({ page }) => {
  await seedToday(page.request);
  await page.goto(INBOX);
  await expectCount(page, 3);

  await on(page, BOARD_API, "GET", respond500);
  await todoLink(page).click();
  await expect(todoPage(page)).toHaveAttribute("data-state", "error", T15);
  await expect(page.getByTestId("todo-load-error")).toBeVisible();
  await expectCount(page, 3);
  await page.getByTestId("nav-inbox").click();
  await expect(page.getByTestId("nav-inbox")).toHaveAttribute("aria-current", "page", T10);
  await expectCount(page, 3);
});

// ---- AC-10 ----

test("AC-10 Menu thu gọn, màn hẹp, số hai chữ số", async ({ page }) => {
  const titles = Array.from({ length: 20 }, (_, i) => `Việc ${String(i + 1).padStart(2, "0")}`);
  await seedToday(page.request, titles);
  await page.goto(INBOX);
  await expectCount(page, 20);

  await page.getByRole("button", { name: "Thu gọn menu" }).click();
  await expect(page.getByRole("button", { name: "Mở rộng menu" })).toBeVisible(T10);
  await expect.poll(async () => Math.round((await sidebar(page).boundingBox())!.width), T10).toBe(64);
  await expectCount(page, 20);
  await expect(navCount(page)).toBeInViewport({ ratio: 1 });
  const fit = await navCount(page).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const link = el.closest("a")!.getBoundingClientRect();
    // Bốn điểm sát mép trong của huy hiệu đều trúng chính nó: không bị hộp cuộn cắt, không bị che.
    const points: Array<[number, number]> = [
      [box.left + 3, box.top + box.height / 2],
      [box.right - 3, box.top + box.height / 2],
      [box.left + box.width / 2, box.top + 2],
      [box.left + box.width / 2, box.bottom - 2],
    ];
    const style = getComputedStyle(el);
    // `pointer-events: none` thì `elementFromPoint` bỏ qua, không kết luận được gì từ nó.
    const hit = style.pointerEvents === "none" || points.every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
    return {
      whole: hit && el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
      corner: box.left + box.width / 2 > link.left + link.width / 2 && box.top + box.height / 2 < link.top + link.height / 2,
    };
  });
  expect(fit).toEqual({ whole: true, corner: true });

  await page.setViewportSize({ width: 375, height: 667 });
  const open = page.getByTestId("nav-open");
  await expect(open).toBeVisible(T10);
  await expect(open).toHaveAccessibleDescription("");
  await expect(navCount(page)).toBeHidden();
  await open.click();
  const drawer = page.getByTestId("nav-drawer");
  await expect(drawer.getByTestId("nav-todo-board").getByTestId("todo-nav-count")).toBeVisible(T10);
  await expectCount(page, 20);
});

// ---- AC-11 ----

test("AC-11 Trang khác /todo: một request đếm mỗi chu kỳ, không đọc bảng", async ({ page, harness }) => {
  await page.clock.install();
  await seedToday(page.request);
  const requests = todoRequests(page);
  const activity = apiActivity(page);
  await page.goto(INBOX);
  await expectCount(page, 3);
  await connected(harness);
  await activity.wait();
  expect([requests.counts(), requests.boards()]).toEqual([1, 0]);

  await page.clock.fastForward(61_000);
  await expect.poll(requests.counts, T10).toBe(2);
  await activity.wait();
  expect([requests.counts(), requests.boards()]).toEqual([2, 0]);
});

test("AC-11 Mở thẳng /todo: chỉ đọc bảng, không có request đếm, kể cả sau khi tick và đưa vào Hôm nay", async ({ page, harness }) => {
  await page.clock.install();
  await seedToday(page.request);
  await seed(page.request, [D], OTHER);
  const requests = todoRequests(page);
  const activity = apiActivity(page);
  await openBoard(page);
  await expectMatchesStrip(page, 3);
  await connected(harness);

  await toggle(page, A).click();
  await expectMatchesStrip(page, 2);
  await addToday(page, D);
  await expectMatchesStrip(page, 3);
  await activity.wait();

  // Một chu kỳ đọc lại: bảng được đọc, số thì không.
  const before = requests.boards();
  await page.clock.fastForward(61_000);
  await expect.poll(requests.boards, T10).toBeGreaterThan(before);
  await activity.wait();
  expect(requests.counts()).toBe(0);
});
