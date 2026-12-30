// @story: 204
import { test, expect, type Harness, type JiraIssueSeed, type JiraWorklogSeed } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page, Route } from "@playwright/test";

/**
 * Chuyển ngày worklog đã log trên Jira (204): tick dòng ở trang Worklog theo ngày (`worklog-day-row-select`, `worklog-day-select-all`),
 * nút `worklog-day-move-open`, hộp `worklog-day-move-dialog` (`data-state` = choose | moving | result), câu xanh `worklog-day-moved`.
 * AC-13: hộp log lên Jira (096) khi trình duyệt mất mạng thì báo lỗi ngay và không tự gửi lại khi có mạng.
 *
 * Jira giả: `setJiraWorklogs` (dữ liệu, `visibility`), `setJiraWorklogEdits` (lỗi của từng lần đọc/sửa một worklog, `applied` = đã sửa
 * rồi mới lỗi), `jiraWorklogEdits()` (mọi lần sửa). "Đổi ở nơi khác" = đặt lại dữ liệu Jira giả khi hộp đang mở. Mất mạng tới app
 * dựng bằng `page.route`.
 *
 * Trình duyệt ở America/Los_Angeles (như 090–097): lúc 2026-12-29T03:00:00Z trình duyệt còn ở ngày 28/12, nên trang nào tính
 * "hôm nay" theo máy người dùng sẽ sai.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const T20 = { timeout: 20_000 };
const TOOL = "worklog-assistant";
const DAY_PATH = "/worklog-assistant/day";
const API = "/api/worklog-assistant";
const LOG_API = `${API}/log-batch`;
const WORKLOGS_API = `${API}/worklogs`;
const MOVE_API = `${WORKLOGS_API}/move`;

// ---- Dữ liệu giả ----

const JIRA_URL = "https://jira.e2e.test";
/** Đồng hồ server: 10:00 thứ Ba 29/12/2026 giờ VN. */
const NOW = "2026-12-29T03:00:00Z";
const TODAY = "2026-12-29";

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = "mai";
const PASSWORD = "mat-khau-thanh-vien-1";

const SM1_URL = `${JIRA_URL}/browse/SM-1`;
const YESTERDAY = "2026-12-28";
const FRIDAY = "2026-12-25";
const LAST_TUESDAY = "2026-12-22";

const T_ADMIN = "e2e-pat-admin-0123456789abcdefGHIJ";
const J_ADMIN = { key: "admin.k", name: "admin.jira-zq", displayName: "Admin Le (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
const AN_AUTHOR = { key: "an.k", name: "an.jira-zq" };
const ADMIN_AUTHOR = { key: J_ADMIN.key, name: J_ADMIN.name };
const ADMIN = "fake-user";

const SUMMARY: Record<string, string> = {
  "SM-1": "ログイン機能の改善",
  "SM-2": "定例ミーティング",
  "SM-3": "検索画面の不具合対応",
  "SM-20": "リリース準備と受け入れテスト",
};

interface Wl extends JiraWorklogSeed {
  issue: string;
}
function wl(id: string, issue: string, date: string, hm: string, seconds: number, comment?: string, extra: Partial<JiraWorklogSeed> = {}): Wl {
  return { id, issue, author: MAI_AUTHOR, started: `${date}T${hm}:00.000+0700`, timeSpentSeconds: seconds, ...(comment !== undefined ? { comment } : {}), ...extra };
}
/** Worklog W của Background: SM-1, 09:15 ngày 29/12, 1h30, "Sửa form". */
const W = wl("40001", "SM-1", TODAY, "09:15", 5400, "Sửa form");
/** Cùng W, đang ở `date`. */
const wAt = (date: string): Wl => ({ ...W, started: `${date}T09:15:00.000+0700` });
const W2 = wl("40002", "SM-2", TODAY, "11:00", 3600, "朝会と進捗の共有");
const W3 = wl("40003", "SM-3", TODAY, "13:00", 7200, "検索条件が保存されない不具合を修正");
const W4 = wl("40004", "SM-20", TODAY, "15:00", 1800);
const W5 = wl("40005", "SM-1", TODAY, "16:00", 1800, "レビュー対応");
/** Worklog có sẵn của 28/12: 2h 30m. */
const Y = wl("40101", "SM-20", YESTERDAY, "17:00", 9000, "受け入れテスト");
/** Ngày 29/12: năm worklog, 5h 30m (W + W2 + W3 = 4h 30m); ngày 28/12: 2h 30m. */
const BASE: Wl[] = [W, W2, W3, W4, W5, Y];
const TODAY_IDS = [W, W2, W3, W4, W5].map((w) => w.id!);
const THREE = [W.id!, W2.id!, W3.id!];

function issuesOf(worklogs: Wl[]): JiraIssueSeed[] {
  const keys = [...new Set(["SM-1", ...worklogs.map((w) => w.issue)])];
  return keys.map((key) => ({ key, summary: SUMMARY[key]!, worklogs: worklogs.filter((w) => w.issue === key).map(({ issue: _issue, ...w }) => w) }));
}
const setData = (harness: Harness, worklogs: Wl[], token: string = T_MAI) => harness.setJiraWorklogs({ token, issues: issuesOf(worklogs) });
/** Thân lần sửa mong đợi trên Jira: chỉ `started`, giữ giờ bắt đầu của `w`. */
const editTo = (date: string, w: Wl = W) => ({ issueKey: w.issue, worklogId: w.id, body: { started: `${date}${w.started.slice(10)}` }, asKey: J_MAI.key });
/** Thân `POST /worklogs/move` mong đợi của web. */
const moveBody = (w: Wl, toDate: string = YESTERDAY) => ({ worklogId: w.id, issueKey: w.issue, fromDate: TODAY, toDate });

// ---- Copy (mục UI của spec 204) ----

const TITLE = "Chuyển ngày worklog trên Jira";
const RANGE_HINT = "Chọn được từ 29/11/2026 tới hôm nay.";
const DATE_OUT = "Chọn ngày từ 29/11/2026 tới hôm nay, 29/12/2026.";
const DATE_SAME = "Worklog đang ở ngày này rồi. Chọn ngày khác.";
const KEEP_NOTE = "Tool sửa thẳng trên Jira. Số giờ, mô tả và giờ bắt đầu giữ nguyên.";
const movingNote = (n: number, of: number) =>
  `Đang chuyển ${n}/${of} sang hôm qua, 28/12. Mỗi worklog có thể mất tới 40 giây. Đừng đóng trang: các worklog sau sẽ không được chuyển.`;
const titleMoved = (n: number, of: number) => `Đã chuyển ${n}/${of} worklog sang hôm qua, 28/12`;
const TITLE_UNSURE = "Chưa rõ Jira đã chuyển chưa";
const UNSURE_OLD = "Vừa đọc lại thì vẫn ở hôm nay, 29/12. Chuyển lại được, không sinh thêm worklog.";
const UNSURE_UNREAD = "Bấm Đọc lại để xem nó đang ở ngày nào.";
const STOP_UNSURE = "Kết nối bị ngắt giữa chừng, chưa rõ Jira đã chuyển chưa.";
const STOP_APP = "Không nhận được trả lời từ app, chưa rõ Jira đã chuyển chưa.";

// ---- Given ----

async function api(request: APIRequestContext, method: string, url: string, data?: unknown): Promise<unknown> {
  const res = await request.fetch(url, data === undefined ? { method } : { method, headers: { "content-type": "application/json" }, data });
  const text = await res.text();
  expect(res.status(), `${method} ${url}: ${text}`).toBeLessThan(300);
  return text === "" ? undefined : JSON.parse(text);
}

/** 10:00 thứ Ba 29/12, địa chỉ Jira đã đặt, mai đã kết nối Jira, có ticket SM-1. `page` mang phiên mai. */
async function readyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string, linkAt: string = NOW) {
  await harness.setClock(NOW);
  await api(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.createAccount({ username: MAI, password: PASSWORD, role: "member" });
  await harness.setAccess(MAI, [{ tool: TOOL }]);
  const session = await harness.createSession(MAI);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  await harness.setJiraWorklogs({ token: T_MAI, issues: [{ key: "SM-1", summary: "ログイン機能の改善", worklogs: [] }] });
  await harness.setClock(linkAt);
  await api(page.request, "PUT", `${API}/connection`, { token: T_MAI });
  await harness.setClock(NOW);
}

async function openDay(page: Page) {
  await page.goto(DAY_PATH);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "empty", T10);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-date", TODAY);
}

// ---- Chuyển ngày: Given ----

/** Background của spec, rồi Jira có `data`. */
async function givenWorklogs(harness: Harness, page: Page, context: BrowserContext, baseURL: string, data: Wl[] = BASE, linkAt: string = NOW) {
  await readyMai(harness, page, context, baseURL, linkAt);
  await setData(harness, data);
}

// ---- Locator ----

const dayPage = (page: Page) => page.getByTestId("worklog-day");
const rows = (page: Page) => page.getByTestId("worklog-day-row");
const row = (page: Page, id: string = W.id!) => page.locator(`[data-testid="worklog-day-row"][data-worklog-id="${id}"]`);
const box = (page: Page, id: string = W.id!) => row(page, id).getByTestId("worklog-day-row-select");
const selectAll = (page: Page) => page.getByTestId("worklog-day-select-all");
const selection = (page: Page) => page.getByTestId("worklog-day-selection");
const openButton = (page: Page) => page.getByTestId("worklog-day-move-open");
const total = (page: Page) => page.getByTestId("worklog-day-total");
const movedNote = (page: Page) => page.getByTestId("worklog-day-moved");
const movedLink = (page: Page) => page.getByTestId("worklog-day-moved-link");

const dialog = (page: Page) => page.getByTestId("worklog-day-move-dialog");
const part = (page: Page, name: string) => dialog(page).getByTestId(`worklog-day-move-${name}`);
const line = (page: Page, id: string = W.id!) => dialog(page).locator(`[data-testid="worklog-day-move-line"][data-worklog-id="${id}"]`);
const inLine = (page: Page, id: string, name: string) => line(page, id).getByTestId(`worklog-day-move-${name}`);
const hint = (page: Page, id: string) => inLine(page, id, "hint");

// ---- Thao tác ----

/** Mở trang ngày và chờ bảng worklog hiện. */
async function openReady(page: Page, date?: string) {
  await page.goto(date === undefined ? DAY_PATH : `${DAY_PATH}?date=${date}`);
  await expect(dayPage(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(dayPage(page)).toHaveAttribute("data-date", date ?? TODAY);
  await expect(rows(page).first()).toBeVisible();
}
async function select(page: Page, ...ids: string[]) {
  for (const id of ids) await box(page, id).check();
}
async function expectState(page: Page, state: "choose" | "moving" | "result") {
  await expect(dialog(page)).toHaveAttribute("data-state", state, T10);
}
/** Tick các dòng rồi mở hộp. */
async function openMove(page: Page, ids: string[] = [W.id!]) {
  await select(page, ...ids);
  await openButton(page).click();
  await expect(dialog(page)).toBeVisible(T10);
  await expectState(page, "choose");
}
/** Chọn ngày đích trong hộp: hôm qua, hôm nay, hoặc một ngày `YYYY-MM-DD` qua "Ngày khác". */
async function chooseDay(page: Page, day: "yesterday" | "today" | (string & {})) {
  if (day === "yesterday" || day === "today") {
    await part(page, `to-${day}`).click();
    return;
  }
  await part(page, "to-other").click();
  await part(page, "date").fill(day);
}
/** Tick, mở hộp, chọn hôm qua (chưa xác nhận). */
async function pickYesterday(page: Page, ids: string[] = [W.id!]) {
  await openMove(page, ids);
  await chooseDay(page, "yesterday");
  await expect(part(page, "confirm")).toHaveText(`Chuyển ${ids.length} worklog sang Thứ Hai, 28/12`);
}
async function moveToYesterday(page: Page, ids: string[] = [W.id!]) {
  await pickYesterday(page, ids);
  await part(page, "confirm").click();
}
async function expectTotal(page: Page, text: string) {
  await expect(total(page)).toHaveText(`${text} đã log`, T10);
}
/** Hộp tự đóng, câu xanh ở trang nói số worklog, tổng giờ và ngày đích. */
async function expectDone(page: Page, count: number, hours: string, to = "hôm qua, 28/12") {
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(movedNote(page)).toContainText(`Đã chuyển ${count} worklog, ${hours}, sang ${to}.`, T10);
  await expect(movedNote(page)).toHaveAttribute("data-count", String(count));
  await expect(movedLink(page)).toHaveText(to);
}
async function expectLine(page: Page, id: string, status: "waiting" | "moving" | "moved" | "check" | "failed" | "uncertain" | "not_sent", label: string) {
  await expect(line(page, id)).toHaveAttribute("data-status", status, T10);
  await expect(inLine(page, id, "status")).toHaveText(label);
}
/** Dòng không xong: câu lý do ngay ở dòng, kèm link mở ticket. */
async function expectReason(page: Page, w: Wl, sentence: string) {
  await expect(inLine(page, w.id!, "reason")).toContainText(sentence);
  await expect(inLine(page, w.id!, "jira")).toContainText(`Mở ${w.issue} trên Jira`);
  await expect(inLine(page, w.id!, "jira")).toHaveAttribute("href", `${JIRA_URL}/browse/${w.issue}`);
}
/** Dòng chưa gửi hoặc dính lỗi chung: không câu, không link. */
async function expectBare(page: Page, id: string) {
  await expect(inLine(page, id, "reason")).toHaveCount(0);
  await expect(inLine(page, id, "jira")).toHaveCount(0);
}
/** Màn kết quả chỉ có nút Đóng, không nút chính. */
async function expectOnlyClose(page: Page) {
  await expect(part(page, "cancel")).toHaveText("Đóng");
  for (const name of ["confirm", "retry", "reread", "connect"]) await expect(part(page, name), name).toHaveCount(0);
}

// ---- Mạng giữa trình duyệt và app ----

const isWorklogs = (url: URL) => url.pathname === WORKLOGS_API;
const isWorklogsOf = (url: URL, date: string) => isWorklogs(url) && url.searchParams.get("date") === date;
/** Đọc worklog khớp `match` không tới được app, cho tới khi gọi hàm trả về. */
async function breakReads(page: Page, match: (url: URL) => boolean = isWorklogs) {
  const handler = (route: Route) => route.abort("connectionreset");
  await page.route(match, handler);
  return () => page.unroute(match, handler);
}
/** Giữ mọi request khớp `match` tới khi `release()`. */
async function hold(page: Page, match: (url: URL) => boolean) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const held: string[] = [];
  await page.route(match, async (route) => {
    held.push(route.request().url());
    await gate;
    await route.continue();
  });
  return { held, release };
}
/** Giữ từng lệnh chuyển; `next()` cho lệnh cũ nhất đang giữ đi tiếp. */
async function gateMoves(page: Page) {
  const held: Route[] = [];
  let released = 0;
  await page.route(`**${MOVE_API}`, (route) => {
    held.push(route);
  });
  return {
    sent: () => held.length,
    async next() {
      await expect.poll(() => held.length).toBeGreaterThan(released);
      await held[released++]!.continue();
    },
  };
}
/** Lệnh chuyển thứ `nth` tới được app (đã xử lý xong) rồi mới mất phản hồi. */
async function loseMoveResponse(page: Page, nth = 1) {
  let n = 0;
  await page.route(`**${MOVE_API}`, async (route) => {
    if (++n !== nth) return route.continue();
    await route.fetch();
    await route.abort("connectionreset");
  });
}
/** Thân mọi lệnh chuyển trang gửi, theo thứ tự. */
function movePosts(page: Page): unknown[] {
  const bodies: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === MOVE_API) bodies.push(r.postDataJSON());
  });
  return bodies;
}
/** Đếm lần trang đọc worklog khớp `match`. */
function countReads(page: Page, match: (url: URL) => boolean): () => number {
  let n = 0;
  page.on("request", (r) => {
    if (r.method() === "GET" && match(new URL(r.url()))) n++;
  });
  return () => n;
}
/** Chờ đủ lâu cho một request thừa (nếu có) kịp gửi: app giả trả lời trong vài ms, request kế tiếp gửi ngay sau đó. */
const settleRequests = (page: Page) => page.waitForTimeout(1_500);
const isToday = (url: URL) => isWorklogs(url) && [null, TODAY].includes(url.searchParams.get("date"));

// ---- Đo màn ----

/** Vị trí bảng trong trang (không phụ thuộc cuộn). */
const tableTop = (page: Page) => page.getByTestId("worklog-day-list").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
async function fits(target: Locator, width: number, label: string) {
  const b = await target.boundingBox();
  expect(b, label).not.toBeNull();
  expect(b!.x, `${label}: mép trái`).toBeGreaterThanOrEqual(0);
  expect(b!.x + b!.width, `${label}: mép phải`).toBeLessThanOrEqual(width);
}
async function noOverflow(target: Locator, label: string) {
  expect(await target.evaluate((el) => el.scrollWidth - el.clientWidth), label).toBeLessThanOrEqual(0);
}
/** Nhấn `key` tới khi `target` có focus (tối đa `max` lần). */
async function pressUntilFocused(page: Page, key: "Tab" | "Shift+Tab", target: Locator, max = 8) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  await expect(target, `${key} tối đa ${max} lần`).toBeFocused();
}

// ---- AC-1 ----

test("AC-1 Chuyển sang ngày khác", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  const posts = movePosts(page);
  await openReady(page);
  await expectTotal(page, "5h 30m");

  await pickYesterday(page);
  const reread = await hold(page, isToday);
  await part(page, "confirm").click();

  // Dòng rời trang và tổng trừ ngay, không đợi đọc lại Jira.
  await expectDone(page, 1, "1h 30m");
  await expect(row(page)).toHaveCount(0);
  await expectTotal(page, "4h");
  await expect.poll(() => reread.held.length, { message: "trang đọc lại ngày đang xem" }).toBe(1);
  reread.release();
  await expect(rows(page)).toHaveCount(4);
  await expectTotal(page, "4h");

  // Sửa đúng worklog cũ một lần, chỉ đổi ngày; không tạo thêm.
  expect(posts).toEqual([moveBody(W)]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY)]);
  expect(await harness.jiraWorklogWrites()).toBe(0);

  await movedLink(page).click();
  await expect(dayPage(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expectTotal(page, "4h");
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page).getByTestId("worklog-day-row-start")).toHaveText("09:15");
  await expect(row(page).getByTestId("worklog-day-row-duration")).toHaveText("1h 30m");
  await expect(row(page).getByTestId("worklog-day-row-description")).toHaveText("Sửa form");
  await expect(row(page).getByTestId("worklog-day-row-issue")).toHaveText("SM-1");
});

test("AC-1 Lời nhắc ngày thiếu tính lại sau khi chuyển", async ({ page, context, baseURL, harness }) => {
  // Kết nối từ 28/12 nên chỉ 28/12 được đếm; 28/12 đủ 7h nhờ W.
  await harness.setReminderAutoRefresh(true);
  const rest = wl("40102", "SM-2", YESTERDAY, "13:00", 19800, "定例ミーティング");
  await givenWorklogs(harness, page, context, baseURL!, [wAt(YESTERDAY), W2, rest], "2026-12-28T03:00:00Z");
  await openReady(page, YESTERDAY);
  await expectTotal(page, "7h");
  await expect.poll(() => harness.reminderRefreshes(), T20).toBeGreaterThan(0);
  const badge = page.getByTestId("app-sidebar").getByTestId("nav-worklog-day").getByTestId("worklog-short-days-badge");
  await expect(badge).toHaveCount(0);

  await openMove(page);
  // Ngày đang xem là hôm qua: chỉ còn nút hôm nay.
  await expect(part(page, "to-yesterday")).toHaveCount(0);
  await expect(part(page, "to-today")).toContainText("Hôm nay");
  await expect(part(page, "to-today")).toContainText("29/12");
  await chooseDay(page, "today");
  await part(page, "confirm").click();

  await expectDone(page, 1, "1h 30m", "hôm nay, 29/12");
  await expectTotal(page, "5h 30m");
  await expect(badge).toHaveText("1", T20);
});

// ---- AC-2 ----

test("AC-2 Phải xác nhận", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  const posts = movePosts(page);
  await openReady(page);
  await openMove(page);

  await expect(part(page, "title")).toHaveText(TITLE);
  await expect(part(page, "title")).toBeFocused();
  for (const t of ["1 worklog", "1h 30m", "Thứ Ba, 29/12/2026", "Hôm nay"]) await expect(part(page, "from")).toContainText(t);
  for (const t of ["SM-1", "1h 30m", "Sửa form"]) await expect(line(page)).toContainText(t);
  await expect(dialog(page)).toContainText("Chuyển sang ngày nào?");
  await expect(dialog(page)).toContainText(KEEP_NOTE);
  // Không chọn sẵn ngày; không có nút cho ngày đang xem; ô ngày chưa hiện.
  await expect(part(page, "to-yesterday")).toContainText("Hôm qua");
  await expect(part(page, "to-yesterday")).toContainText("28/12");
  await expect(part(page, "to-yesterday")).toHaveAttribute("aria-pressed", "false");
  await expect(part(page, "to-other")).toContainText("Ngày khác");
  await expect(part(page, "to-other")).toContainText("Chọn ngày");
  await expect(part(page, "to-today")).toHaveCount(0);
  await expect(part(page, "date")).toBeHidden();
  await expect(part(page, "target")).toHaveCount(0);
  await expect(part(page, "confirm")).toHaveText("Chuyển");
  await expect(part(page, "confirm")).toBeDisabled();
  await expect(part(page, "cancel")).toHaveText("Huỷ");

  // Bấm ngày chỉ là chọn.
  await chooseDay(page, "yesterday");
  await expect(part(page, "to-yesterday")).toHaveAttribute("aria-pressed", "true");
  await expect(part(page, "confirm")).toHaveText("Chuyển 1 worklog sang Thứ Hai, 28/12");
  await expect(part(page, "confirm")).toBeEnabled();
  await expect(part(page, "target")).toContainText("Chuyển xong thành 4h.", T10);
  expect(posts).toEqual([]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);

  await part(page, "cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(openButton(page)).toBeFocused();
  await expect(box(page)).toBeChecked();
  await expect(rows(page)).toHaveCount(5);
  await expectTotal(page, "5h 30m");
  await expect(movedNote(page)).toHaveCount(0);
  expect(posts).toEqual([]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);
});

test("AC-9 Bị từ chối trước khi tới Jira", async ({ page, context, baseURL, harness }) => {
  // Ngày sau hôm nay, ngày trước khoảng chọn và ngày trùng ngày đang có: không xác nhận được.
  await givenWorklogs(harness, page, context, baseURL!);
  const posts = movePosts(page);
  await openReady(page);
  await openMove(page);
  const date = part(page, "date");
  await expect(date).toBeHidden();
  await part(page, "to-other").click();
  await expect(date).toBeVisible();
  await expect(part(page, "to-other")).toHaveAttribute("aria-pressed", "true");
  await expect(dialog(page)).toContainText(RANGE_HINT);
  await expect(date).toHaveAttribute("min", "2026-11-29");
  await expect(date).toHaveAttribute("max", TODAY);

  for (const [value, error] of [
    ["2026-11-28", DATE_OUT],
    ["2026-12-30", DATE_OUT],
    [TODAY, DATE_SAME],
  ] as const) {
    await date.fill(value);
    await expect(part(page, "date-error"), value).toHaveText(error);
    await expect(part(page, "confirm"), value).toBeDisabled();
  }

  // Quay lại "Hôm qua" thì ô ngày và câu lỗi mất.
  await chooseDay(page, "yesterday");
  await expect(date).toBeHidden();
  await expect(part(page, "date-error")).toHaveCount(0);

  await chooseDay(page, LAST_TUESDAY);
  await expect(part(page, "to-yesterday")).toHaveAttribute("aria-pressed", "false");
  await expect(part(page, "date-error")).toHaveCount(0);
  await expect(part(page, "confirm")).toHaveText("Chuyển 1 worklog sang Thứ Ba, 22/12");
  expect(posts).toEqual([]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);

  await part(page, "confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(movedLink(page)).toContainText("22/12");
  expect(posts).toEqual([moveBody(W, LAST_TUESDAY)]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(LAST_TUESDAY)]);
});

test("AC-9 Đang có một lần chuyển khác chưa xong: chờ người dùng bấm Đọc lại", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  await pickYesterday(page);
  await expect(part(page, "target")).toContainText("Chuyển xong thành 4h.", T10);
  // Harness không giữ được một lần chuyển đang chạy trong app: trả đúng response của hợp đồng API.
  await page.route(`**${MOVE_API}`, (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "move_in_progress" }) }));
  const reads = countReads(page, (url) => isWorklogsOf(url, YESTERDAY));
  await part(page, "confirm").click();

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(TITLE_UNSURE);
  await expect(part(page, "stopped")).toContainText("Một lần chuyển khác của bạn chưa xong, có thể ở tab khác. Đợi một lát rồi bấm Đọc lại.");
  await expectLine(page, W.id!, "uncertain", "Chưa rõ");
  await expectReason(page, W, UNSURE_UNREAD);
  await expect(part(page, "reread")).toHaveText("Đọc lại");
  await expect(part(page, "reread")).toBeEnabled();
  await expect(part(page, "retry")).toHaveCount(0);
  expect(reads(), "không tự đọc lại").toBe(0);

  await part(page, "reread").click();
  await expect(inLine(page, W.id!, "reason")).toContainText(UNSURE_OLD, T10);
  await expect(part(page, "retry")).toHaveText("Chuyển lại 1 worklog");
  await expect(part(page, "stopped")).toHaveCount(0);
  expect(reads()).toBeGreaterThan(0);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);
});

// ---- AC-3 ----

test("AC-3 Chỉ worklog của chính mình", async ({ page, context, baseURL, browser, harness }) => {
  const an = wl("40009", "SM-1", TODAY, "10:00", 3600, "Review của an", { author: AN_AUTHOR });
  await givenWorklogs(harness, page, context, baseURL!, [W, W2, an]);
  await openReady(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId("worklog-day-row-select")).toHaveCount(2);
  await expect(row(page, an.id!)).toHaveCount(0);
  await selectAll(page).check();
  await expect(selection(page)).toHaveAttribute("data-count", "2");

  // Admin của tool, đã kết nối Jira bằng tài khoản của mình, thấy cùng dữ liệu: chỉ chọn được worklog của admin.
  const own = wl("40010", "SM-1", TODAY, "16:00", 1800, "Kiểm tra cấu hình", { author: ADMIN_AUTHOR });
  await harness.setJiraMyself({ token: T_ADMIN, user: J_ADMIN });
  await setData(harness, [W, W2, an, own], T_ADMIN);
  const session = await harness.createSession(ADMIN);
  const adminContext = await browser.newContext({ baseURL: baseURL!, timezoneId: BROWSER_TZ });
  await adminContext.addCookies([{ name: session.cookieName, value: session.token, url: baseURL! }]);
  const admin = await adminContext.newPage();
  await api(admin.request, "PUT", `${API}/connection`, { token: T_ADMIN });
  await openReady(admin);
  await expect(rows(admin)).toHaveCount(1);
  await expect(admin.getByTestId("worklog-day-row-select")).toHaveCount(1);
  await expect(box(admin, own.id!)).toBeVisible();
  await expect(box(admin, W.id!)).toHaveCount(0);
  await adminContext.close();
});

// ---- AC-5, AC-7, AC-8, AC-10 (một worklog) ----

test("AC-5 Jira từ chối", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ status: 400, errorMessages: ["この期間の作業ログは締め切られています。"] }] });
  await openReady(page);
  await moveToYesterday(page);

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText("Chưa chuyển được worklog");
  await expect(part(page, "title")).toBeFocused();
  await expectLine(page, W.id!, "failed", "Chưa chuyển");
  await expectReason(page, W, "Jira báo: この期間の作業ログは締め切られています。");
  await expect(part(page, "stopped")).toHaveCount(0);
  await expectOnlyClose(page);

  await part(page, "cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(movedNote(page)).toHaveCount(0);
  await expect(box(page)).toBeChecked();
  await expectTotal(page, "5h 30m");
});

test("AC-7 Jira nhận mà không đổi ngày", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ ok: true, keepStarted: true }] });
  await openReady(page);
  await moveToYesterday(page);

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText("Chưa chuyển được worklog");
  await expectLine(page, W.id!, "failed", "Chưa chuyển");
  await expectReason(page, W, "Jira nhận lệnh nhưng không đổi ngày. Đổi ngày trên Jira.");
  await expectOnlyClose(page);
  await expect(movedNote(page)).toHaveCount(0);
  await expect(row(page)).toHaveCount(1);
  await expectTotal(page, "5h 30m");
});

test("AC-8 Màn đã cũ: worklog đang ở ngày thứ ba thì không sửa gì", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  await pickYesterday(page);
  await setData(harness, [wAt(FRIDAY), W2, Y]);
  await part(page, "confirm").click();

  await expectState(page, "result");
  await expectLine(page, W.id!, "failed", "Chưa chuyển");
  // Dòng này có link "Xem ngày" thay cho link mở Jira.
  await expect(inLine(page, W.id!, "reason")).toContainText("Jira đang ghi ở Thứ Sáu, 25/12, có thể vừa được sửa ở nơi khác.");
  await expectOnlyClose(page);
  // Đã đọc lại ngày đang xem.
  await expect(row(page)).toHaveCount(0, T10);
  await expectTotal(page, "1h");
  await expect(movedNote(page)).toHaveCount(0);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);

  await expect(inLine(page, W.id!, "go")).toHaveText("Xem ngày 25/12");
  await inLine(page, W.id!, "go").click();
  await expect(dayPage(page)).toHaveAttribute("data-date", FRIDAY, T10);
  await expect(dialog(page)).toHaveCount(0);
  await expect(row(page)).toHaveCount(1);
});

test("AC-8 Màn đã cũ: worklog đã bị xoá thì nói rõ và đọc lại", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  await pickYesterday(page);
  await setData(harness, [W2, Y]);
  await part(page, "confirm").click();

  await expectState(page, "result");
  await expectLine(page, W.id!, "failed", "Chưa chuyển");
  await expectReason(page, W, "Không tìm thấy trên Jira: có thể đã bị xoá, hoặc bạn không còn quyền xem.");
  await expectOnlyClose(page);
  await expect(row(page)).toHaveCount(0, T10);
  await expectTotal(page, "1h");
  await part(page, "cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(selection(page)).toHaveCount(0);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);
});

test("AC-8 Worklog đã ở đúng ngày đích thì coi như xong", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  await pickYesterday(page);
  await setData(harness, [wAt(YESTERDAY), W2, Y]);
  await part(page, "confirm").click();

  await expectDone(page, 1, "1h 30m");
  await expect(row(page)).toHaveCount(0, T10);
  await expectTotal(page, "1h");
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);
});

test("AC-10 Worklog giới hạn người xem", async ({ page, context, baseURL, harness }) => {
  const restricted: Wl = { ...W, visibility: { type: "group", value: "jira-developers" } };
  await givenWorklogs(harness, page, context, baseURL!, [restricted, W2, Y]);
  await openReady(page);
  await moveToYesterday(page);

  await expectState(page, "result");
  await expectLine(page, W.id!, "failed", "Chưa chuyển");
  await expectReason(page, W, "Chỉ một nhóm được xem worklog này; chuyển bằng tool có thể làm mất giới hạn đó. Đổi ngày trên Jira.");
  await expectOnlyClose(page);
  await expect(row(page)).toHaveCount(1);
  await expect(movedNote(page)).toHaveCount(0);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);
});

// ---- AC-6 ----

test("AC-6 Mất phản hồi của Jira nhưng đọc lại thấy đã đổi ngày: báo đã chuyển", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ unreachable: "timeout", applied: true }] });
  await openReady(page);
  await moveToYesterday(page);
  await expectDone(page, 1, "1h 30m");
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY)]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
});

test("AC-6 Đọc lại vẫn thấy ngày cũ: chưa rõ, chuyển lại không sinh worklog thứ hai", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ unreachable: "timeout" }] });
  await openReady(page);
  await moveToYesterday(page);

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(TITLE_UNSURE);
  await expect(part(page, "stopped")).toContainText(STOP_UNSURE);
  await expectLine(page, W.id!, "uncertain", "Chưa rõ");
  await expectReason(page, W, UNSURE_OLD);
  await expect(part(page, "retry")).toHaveText("Chuyển lại 1 worklog");
  await expect(part(page, "reread")).toHaveCount(0);
  await expect(movedNote(page)).toHaveCount(0);

  await part(page, "retry").click();
  await expectDone(page, 1, "1h 30m");
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY), editTo(YESTERDAY)]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
  await movedLink(page).click();
  await expect(dayPage(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(row(page)).toHaveCount(1);
  await expectTotal(page, "4h");
});

/** Lần sửa mất phản hồi, server không đọc lại được và trình duyệt cũng chưa đọc được: còn lại nút "Đọc lại". */
async function uncertainUnread(harness: Harness, page: Page, applied: boolean) {
  await harness.setJiraWorklogEdits({
    token: T_MAI,
    reads: [{ ok: true }, { unreachable: "timeout" }],
    steps: [applied ? { unreachable: "timeout", applied: true } : { unreachable: "timeout" }],
  });
  await openReady(page);
  await pickYesterday(page);
  await expect(part(page, "target")).toContainText("Chuyển xong thành 4h.", T10);
  const restore = await breakReads(page);
  await part(page, "confirm").click();

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(TITLE_UNSURE);
  await expectLine(page, W.id!, "uncertain", "Chưa rõ");
  await expectReason(page, W, UNSURE_UNREAD);
  await expect(part(page, "reread")).toHaveText("Đọc lại", T10);
  await expect(part(page, "reread")).toBeEnabled();
  await expect(part(page, "retry")).toHaveCount(0);
  await expect(movedNote(page)).toHaveCount(0);
  return restore;
}

test("AC-6 Không đọc lại được: bấm Đọc lại thấy ở ngày đích thì báo đã chuyển", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  const restore = await uncertainUnread(harness, page, true);
  await restore();
  await part(page, "reread").click();
  await expectDone(page, 1, "1h 30m");
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY)]);
});

test("AC-6 Không đọc lại được: bấm Đọc lại thấy vẫn ở ngày cũ thì cho Chuyển lại", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  const restore = await uncertainUnread(harness, page, false);
  await restore();
  await part(page, "reread").click();
  await expect(inLine(page, W.id!, "reason")).toContainText(UNSURE_OLD, T10);
  await expect(part(page, "stopped")).toHaveCount(0);
  await expect(part(page, "retry")).toHaveText("Chuyển lại 1 worklog");
  await expect(movedNote(page)).toHaveCount(0);

  await part(page, "retry").click();
  await expectDone(page, 1, "1h 30m");
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY), editTo(YESTERDAY)]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
});

test("AC-6 Mất trả lời từ app: tự đọc lại, thấy đã chuyển thì báo đã chuyển, không gửi lần hai", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await loseMoveResponse(page);
  const posts = movePosts(page);
  await openReady(page);
  await pickYesterday(page);
  await expect(part(page, "target")).toContainText("Chuyển xong thành 4h.", T10);
  const reads = await hold(page, isWorklogs);
  await part(page, "confirm").click();

  await expectState(page, "result");
  await expect(part(page, "reread")).toHaveText("Đang đọc lại…", T10);
  await expect(part(page, "reread")).toBeDisabled();
  await expect(part(page, "stopped")).toContainText(STOP_APP);
  await expect(dialog(page)).not.toContainText("Chưa chuyển");
  reads.release();

  await expectDone(page, 1, "1h 30m");
  expect(posts).toEqual([moveBody(W)]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY)]);
});

test("AC-6 Trình duyệt mất mạng lúc bấm chuyển: báo chưa rõ ngay, có mạng lại không tự gửi", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  await pickYesterday(page, [W.id!, W2.id!]);
  await expect(part(page, "target")).toContainText("Chuyển xong thành", T10);
  await context.setOffline(true);
  await part(page, "confirm").click();

  await expect(dialog(page)).toHaveAttribute("data-state", "result", { timeout: 5_000 });
  await expectLine(page, W.id!, "uncertain", "Chưa rõ");
  await expectLine(page, W2.id!, "not_sent", "Chưa gửi");
  await expect(part(page, "reread")).toHaveText("Đọc lại", T10);

  // Lệnh bị giữ (nếu có) được gửi ngay ở sự kiện `online`, nên 3 giây không thấy request nào là đủ.
  const resent = page.waitForRequest((q) => q.method() === "POST" && new URL(q.url()).pathname === MOVE_API, { timeout: 3_000 }).then(
    () => true,
    () => false,
  );
  await context.setOffline(false);
  expect(await resent, "có mạng lại thì không tự gửi").toBe(false);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);

  await part(page, "reread").click();
  await expect(inLine(page, W.id!, "reason")).toContainText(UNSURE_OLD, T10);
  await part(page, "retry").click();
  await expectDone(page, 2, "2h 30m");
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY, W), editTo(YESTERDAY, W2)]);
});

// ---- AC-11 ----

test("AC-11 Mất trả lời từ app mà Jira đổi thêm số giờ: đọc lại vẫn phải nhắc", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ ok: true, timeSpentSeconds: 3600 }] });
  await loseMoveResponse(page);
  await openReady(page);
  const reads = countReads(page, isToday);
  await moveToYesterday(page);

  await expectLine(page, W.id!, "check", "Đã chuyển, xem lại");
  await expect(inLine(page, W.id!, "old-time")).toContainText("Số giờ: 1h 30m");
  await expectOnlyClose(page);
  await expect(row(page)).toHaveCount(0);
  await settleRequests(page);
  expect(reads(), "đọc lại dòng và đọc lại trang, mỗi việc một lần").toBe(2);
});

test("AC-11 Jira đổi thêm thứ khác", async ({ page, context, baseURL, harness }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await givenWorklogs(harness, page, context, baseURL!);
  // Dòng một: Jira đổi cả giờ lẫn mô tả; dòng hai: chỉ đổi giờ.
  await harness.setJiraWorklogEdits({
    token: T_MAI,
    steps: [{ ok: true, timeSpentSeconds: 3600, comment: "自動で書き換えられた説明" }, { ok: true, timeSpentSeconds: 1800 }],
  });
  await openReady(page);
  await moveToYesterday(page, [W.id!, W2.id!]);

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(titleMoved(2, 2));
  const why = (what: string) => `Jira đổi luôn ${what}. Mở Jira xem lại; nếu sai thì chép lại bản cũ dưới đây. Đóng hộp là mất bản cũ này.`;
  await expectLine(page, W.id!, "check", "Đã chuyển, xem lại");
  await expectReason(page, W, why("số giờ và mô tả"));
  await expect(inLine(page, W.id!, "old")).toContainText("Trước khi chuyển");
  await expect(inLine(page, W.id!, "old-time")).toContainText("Số giờ: 1h 30m");
  await expect(inLine(page, W.id!, "old-description")).toContainText("Sửa form");
  await expectLine(page, W2.id!, "check", "Đã chuyển, xem lại");
  await expectReason(page, W2, why("số giờ"));
  await expect(inLine(page, W2.id!, "old-time")).toContainText("Số giờ: 1h");
  await expect(inLine(page, W2.id!, "old-description")).toHaveCount(0);
  await expect(inLine(page, W2.id!, "copy")).toHaveCount(0);
  await expectOnlyClose(page);

  // Bản cũ còn đó sau khi trang đã đọc lại; Esc không đóng.
  await expect(row(page)).toHaveCount(0, T10);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await expect(inLine(page, W.id!, "old-description")).toContainText("Sửa form");

  await expect(inLine(page, W.id!, "copy")).toHaveText("Chép mô tả");
  await inLine(page, W.id!, "copy").click();
  await expect(dialog(page)).toContainText("Đã chép.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Sửa form");

  await part(page, "cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(movedNote(page)).toContainText("Đã chuyển 2 worklog, 2h 30m, sang hôm qua, 28/12.");
});

// ---- AC-14 ----

test("AC-14 Chọn nhiều worklog, chuyển một lần", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  const posts = movePosts(page);
  await openReady(page);
  await expect(rows(page)).toHaveCount(5);
  await expect(box(page)).toHaveAccessibleName("Chọn SM-1, Sửa form");
  await expect(openButton(page)).toHaveCount(0);

  // Tick không theo thứ tự; lệnh vẫn gửi theo thứ tự của bảng.
  await select(page, W3.id!, W.id!, W2.id!);
  for (const id of THREE) await expect(row(page, id)).toHaveAttribute("data-selected", "true");
  await expect(row(page, W4.id!)).not.toHaveAttribute("data-selected", "true");
  await expect(selection(page)).toContainText("Đã chọn 3 worklog, 4h 30m");
  await openButton(page).click();
  await expectState(page, "choose");
  for (const t of ["3 worklog", "4h 30m", "Thứ Ba, 29/12/2026"]) await expect(part(page, "from")).toContainText(t);
  await expect(part(page, "line")).toHaveCount(3);
  // Không có mô tả thì dùng tiêu đề ticket (W3 có mô tả).
  await expect(line(page, W3.id!)).toContainText("検索条件が保存されない不具合を修正");
  await chooseDay(page, "yesterday");
  await expect(part(page, "confirm")).toHaveText("Chuyển 3 worklog sang Thứ Hai, 28/12");
  expect(posts).toEqual([]);
  const reads = countReads(page, isToday);
  await part(page, "confirm").click();

  await expectDone(page, 3, "4h 30m");
  await expect(rows(page)).toHaveCount(2);
  await expectTotal(page, "1h");
  await expect(selection(page)).toHaveCount(0);
  await expect(box(page, W4.id!)).not.toBeChecked();
  await expect(box(page, W5.id!)).not.toBeChecked();
  expect(posts).toEqual([moveBody(W), moveBody(W2), moveBody(W3)]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY, W), editTo(YESTERDAY, W2), editTo(YESTERDAY, W3)]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
  await expect.poll(reads, { message: "đọc lại trang sau cả lô" }).toBeGreaterThan(0);
  await settleRequests(page);
  expect(reads(), "đọc lại trang đúng một lần").toBe(1);
});

test("AC-14 Chọn tất cả: ba trạng thái", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  const all = selectAll(page);
  await expect(all).toHaveAccessibleName("Chọn tất cả worklog");
  await expect(all).not.toBeChecked();
  await expect(all).toHaveJSProperty("indeterminate", false);

  await box(page, W2.id!).check();
  await expect(all).toHaveJSProperty("indeterminate", true);
  await expect(selection(page)).toHaveAttribute("data-count", "1");

  // Đang chọn một phần: bấm là chọn hết.
  await all.click();
  await expect(all).toBeChecked();
  await expect(all).toHaveJSProperty("indeterminate", false);
  for (const id of TODAY_IDS) await expect(box(page, id)).toBeChecked();
  await expect(selection(page)).toContainText("Đã chọn 5 worklog, 5h 30m");

  await all.click();
  await expect(all).not.toBeChecked();
  for (const id of TODAY_IDS) await expect(box(page, id)).not.toBeChecked();
  await expect(selection(page)).toHaveCount(0);
  await expect(openButton(page)).toHaveCount(0);

  for (const id of TODAY_IDS) await box(page, id).check();
  await expect(all).toBeChecked();
});

test("AC-14 Thanh đã chọn thay chỗ Làm mới, bảng không nhảy; đổi ngày thì mất chọn", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  for (const size of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await openReady(page);
    const label = `${size.width}px`;
    await expect(page.getByTestId("worklog-day-refresh")).toBeVisible();
    const before = await tableTop(page);

    await select(page, ...THREE);
    await expect(selection(page)).toContainText("Đã chọn 3 worklog, 4h 30m");
    await expect(page.getByRole("status").filter({ hasText: "Đã chọn 3 worklog" })).toBeVisible();
    await expect(openButton(page)).toHaveText("Chuyển ngày…");
    await expect(page.getByTestId("worklog-day-refresh")).toHaveCount(0);
    await expect(page.getByTestId("worklog-day-read-at")).toHaveCount(0);
    expect(Math.abs((await tableTop(page)) - before), `${label}: bảng không nhảy khi có chọn`).toBeLessThanOrEqual(1);
    await fits(openButton(page), size.width, `${label}: nút Chuyển ngày`);
    await noOverflow(page.locator("html"), `${label}: trang`);

    for (const id of THREE) await box(page, id).uncheck();
    await expect(selection(page)).toHaveCount(0);
    await expect(openButton(page)).toHaveCount(0);
    await expect(page.getByTestId("worklog-day-refresh")).toBeVisible();
    expect(Math.abs((await tableTop(page)) - before), `${label}: bảng không nhảy khi bỏ chọn`).toBeLessThanOrEqual(1);
  }

  await select(page, ...THREE);
  await page.getByTestId("worklog-day-prev").click();
  await expect(dayPage(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(row(page, Y.id!)).toBeVisible(T10);
  await expect(selection(page)).toHaveCount(0);
  await page.getByTestId("worklog-day-today").click();
  await expect(dayPage(page)).toHaveAttribute("data-date", TODAY, T10);
  await expect(rows(page)).toHaveCount(5, T10);
  for (const id of THREE) await expect(box(page, id)).not.toBeChecked();
  await expect(selection(page)).toHaveCount(0);
});

test("AC-14 Lúc đang chuyển: thấy đang tới cái thứ mấy, không đóng được hộp", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  const moves = await gateMoves(page);
  await openReady(page);
  await moveToYesterday(page, THREE);

  await expectState(page, "moving");
  await expect(part(page, "title")).toBeFocused();
  await expect(part(page, "progress")).toContainText(movingNote(1, 3));
  await expect(part(page, "confirm")).toHaveText("Đang chuyển 1/3…");
  await expect(part(page, "confirm")).toBeDisabled();
  await expect(part(page, "cancel")).toHaveCount(0);
  await expectLine(page, W.id!, "moving", "Đang chuyển…");
  await expectLine(page, W2.id!, "waiting", "Đang chờ");
  await expectLine(page, W3.id!, "waiting", "Đang chờ");
  expect(moves.sent(), "gửi tuần tự").toBe(1);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(dialog(page)).toBeVisible();
  await expectState(page, "moving");

  await moves.next();
  await expect(part(page, "progress")).toContainText(movingNote(2, 3), T10);
  await expectLine(page, W.id!, "moved", "Đã chuyển");
  await expectLine(page, W2.id!, "moving", "Đang chuyển…");
  await expectLine(page, W3.id!, "waiting", "Đang chờ");
  expect(moves.sent()).toBe(2);
  await moves.next();
  await expect(part(page, "confirm")).toHaveText("Đang chuyển 3/3…", T10);
  await moves.next();
  await expectDone(page, 3, "4h 30m");
});

test("AC-14 Rời trang giữa lúc chuyển: các worklog chưa tới lượt không được gửi", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  const moves = await gateMoves(page);
  await page.goto("/worklog-assistant/calendar");
  await page.getByTestId("nav-worklog-day").click();
  await expect(rows(page).first()).toBeVisible(T10);
  await moveToYesterday(page, THREE);
  await expectState(page, "moving");
  await expect.poll(() => moves.sent()).toBe(1);

  await page.goBack();
  await expect(page.getByTestId("nav-worklog-calendar")).toHaveAttribute("aria-current", "page", T10);
  await moves.next();
  await expect.poll(async () => (await harness.jiraWorklogEdits()).edits.length).toBe(1);
  await settleRequests(page);
  expect(moves.sent(), "dòng hai, ba không được gửi").toBe(1);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY, W)]);
});

test("AC-14 Ngày đích: trống, có sẵn; đọc chậm hay không đọc được thì không chặn", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  await openMove(page, THREE);
  await chooseDay(page, "yesterday");
  await expect(part(page, "target")).toContainText("Hôm qua đang có 1 worklog, 2h 30m. Chuyển xong thành 7h.", T10);
  await expect(part(page, "same")).toHaveCount(0);
  await expect(dialog(page).getByTestId("worklog-day-move-hint")).toHaveCount(0);

  await chooseDay(page, LAST_TUESDAY);
  await expect(part(page, "target")).toContainText("Ngày này chưa có worklog nào. Chuyển xong thành 4h 30m.", T10);
  // Mở lại trang để hộp đọc ngày đích từ đầu, không dùng bản đã đọc.
  await openReady(page);
  const slow = await hold(page, (url) => isWorklogsOf(url, YESTERDAY));
  await breakReads(page, (url) => isWorklogsOf(url, FRIDAY));
  await openMove(page, THREE);
  await chooseDay(page, FRIDAY);
  await expect(part(page, "target")).toContainText("Không xem được ngày này có gì trên Jira. Vẫn chuyển được; tool không nhắc được nếu trùng.", T10);
  await expect(part(page, "confirm")).toBeEnabled();

  await chooseDay(page, "yesterday");
  await expect(part(page, "target")).toContainText("Đang xem hôm qua có gì trên Jira…");
  await expect(part(page, "confirm")).toBeEnabled();
  // Hôm qua vẫn đang đọc dở: bấm chuyển luôn.
  await part(page, "confirm").click();
  await expectDone(page, 3, "4h 30m");
  slow.release();
});

test("AC-14 Ngày đích: nhắc ở dòng khi giống hệt, chồng giờ, cùng ticket", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!, [
    W,
    W2,
    W3,
    // Hôm qua: bản giống hệt W (cũng cùng ticket và chồng giờ: chỉ nhắc "giống hệt"); SM-20 chồng giờ W2; SM-3 cùng ticket W3.
    wl("41001", "SM-1", YESTERDAY, "09:15", 5400, "Sửa form"),
    wl("41002", "SM-20", YESTERDAY, "11:00", 5400, "手順書の確認"),
    wl("41003", "SM-3", YESTERDAY, "17:00", 3600, "調査"),
    // 22/12: hai worklog cùng chồng giờ W.
    wl("41004", "SM-20", LAST_TUESDAY, "09:00", 3600, "環境構築"),
    wl("41005", "SM-20", LAST_TUESDAY, "10:00", 1800, "打ち合わせ"),
  ]);
  await openReady(page);
  await openMove(page, THREE);
  await chooseDay(page, "yesterday");

  await expect(part(page, "same")).toContainText("1 worklog có thể đã log bù rồi: chuyển sang là bị log hai lần.", T10);
  await expect(part(page, "target")).toContainText("Hôm qua đang có 3 worklog, 4h. Chuyển xong thành 8h 30m.");
  await expect(hint(page, W.id!)).toHaveCount(1);
  await expect(hint(page, W.id!)).toHaveAttribute("data-kind", "same");
  await expect(hint(page, W.id!)).toHaveText("Hôm qua đã có worklog giống hệt, lúc 09:15.");
  await expect(hint(page, W2.id!)).toHaveAttribute("data-kind", "overlap");
  await expect(hint(page, W2.id!)).toHaveText("Trùng giờ với SM-20, 11:00–12:30.");
  await expect(hint(page, W3.id!)).toHaveAttribute("data-kind", "ticket");
  await expect(hint(page, W3.id!)).toHaveText("Hôm qua đã có SM-3: 1h.");
  await expect(part(page, "confirm")).toBeEnabled();

  await chooseDay(page, LAST_TUESDAY);
  await expect(hint(page, W.id!)).toHaveText("Trùng giờ với SM-20 và 1 worklog khác.", T10);
  await expect(part(page, "same")).toHaveCount(0);
  await expect(hint(page, W2.id!)).toHaveCount(0);
  await expect(part(page, "confirm")).toBeEnabled();
});

// ---- AC-15 ----

test("AC-15 Một worklog bị từ chối thì các worklog sau vẫn chạy", async ({ page, context, baseURL, harness }) => {
  const restricted: Wl = { ...W4, visibility: { type: "role", value: "Developers" } };
  await givenWorklogs(harness, page, context, baseURL!, [W, W2, W3, restricted, W5, Y]);
  // W4 bị chặn trước bước sửa nên không dùng bước nào.
  await harness.setJiraWorklogEdits({
    token: T_MAI,
    steps: [{ ok: true }, { status: 400, errorMessages: ["この課題はクローズされています。"] }, { ok: true, keepStarted: true }, { ok: true }],
  });
  const posts = movePosts(page);
  await openReady(page);
  await selectAll(page).check();
  await openButton(page).click();
  await chooseDay(page, "yesterday");
  await part(page, "confirm").click();

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(titleMoved(2, 5));
  await expect(part(page, "title")).toBeFocused();
  await expectLine(page, W.id!, "moved", "Đã chuyển");
  await expectLine(page, W2.id!, "failed", "Chưa chuyển");
  await expectReason(page, W2, "Jira báo: この課題はクローズされています。");
  await expectLine(page, W3.id!, "failed", "Chưa chuyển");
  await expectReason(page, W3, "Jira nhận lệnh nhưng không đổi ngày. Đổi ngày trên Jira.");
  await expectLine(page, W4.id!, "failed", "Chưa chuyển");
  await expectReason(page, W4, "Chỉ một nhóm được xem worklog này");
  await expectLine(page, W5.id!, "moved", "Đã chuyển");
  await expect(part(page, "stopped")).toHaveCount(0);
  await expectOnlyClose(page);
  expect(posts).toHaveLength(5);

  await part(page, "cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(movedNote(page)).toContainText("Đã chuyển 2 worklog, 2h, sang hôm qua, 28/12. Còn 3 worklog chưa chuyển, vẫn đang được chọn.");
  await expect(rows(page)).toHaveCount(3, T10);
  await expectTotal(page, "3h 30m");
  for (const id of [W2.id!, W3.id!, W4.id!]) await expect(box(page, id)).toBeChecked();
  await expect(selection(page)).toContainText("Đã chọn 3 worklog, 3h 30m");
});

// ---- AC-16 ----

test("AC-16 Lỗi chung thì dừng: Jira không tới được, chuyển lại chỉ gửi các worklog được phép", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  // Dòng một: lỗi riêng (không gửi lại). Dòng hai: không tới được Jira → dừng.
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ status: 400 }, { unreachable: "refused" }] });
  const posts = movePosts(page);
  await openReady(page);
  await moveToYesterday(page, THREE);

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText("Chưa chuyển được worklog nào");
  await expect(part(page, "stopped")).toContainText("Tool đã dừng ở SM-2");
  await expect(part(page, "stopped")).toContainText("Không kết nối được tới Jira. Thử lại sau.");
  await expectReason(page, W, "Jira không nói lý do. Ticket có thể đã đóng hoặc kỳ này đã khoá.");
  await expectLine(page, W2.id!, "failed", "Chưa chuyển");
  await expectBare(page, W2.id!);
  await expectLine(page, W3.id!, "not_sent", "Chưa gửi");
  await expectBare(page, W3.id!);
  expect(posts, "dòng ba không được gửi").toEqual([moveBody(W), moveBody(W2)]);
  await expect(part(page, "retry")).toHaveText("Chuyển lại 2 worklog");

  await part(page, "retry").click();
  await expect(part(page, "title")).toHaveText(titleMoved(2, 3), T10);
  await expectLine(page, W.id!, "failed", "Chưa chuyển");
  await expectLine(page, W2.id!, "moved", "Đã chuyển");
  await expectLine(page, W3.id!, "moved", "Đã chuyển");
  await expect(part(page, "stopped")).toHaveCount(0);
  await expectOnlyClose(page);
  expect(posts.slice(2)).toEqual([moveBody(W2), moveBody(W3)]);
});

test("AC-16 Lỗi chung thì dừng: token hỏng, dẫn sang trang Kết nối Jira", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ ok: true }, { status: 401 }] });
  const posts = movePosts(page);
  await openReady(page);
  await moveToYesterday(page, THREE);

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(titleMoved(1, 3));
  await expect(part(page, "stopped")).toContainText("Cần nhập lại token Jira");
  await expect(part(page, "stopped")).toContainText("Token Jira đã lưu của bạn không dùng được nữa. Nhập lại token rồi chuyển lại.");
  await expectLine(page, W.id!, "moved", "Đã chuyển");
  await expectLine(page, W2.id!, "failed", "Chưa chuyển");
  await expectBare(page, W2.id!);
  await expectLine(page, W3.id!, "not_sent", "Chưa gửi");
  await expect(part(page, "retry")).toHaveCount(0);
  expect(posts).toEqual([moveBody(W), moveBody(W2)]);

  await expect(part(page, "connect")).toHaveText("Mở trang Kết nối Jira");
  await part(page, "connect").click();
  await expect(page).toHaveURL(/\/worklog-assistant\/?$/);
  await expect(dialog(page)).toHaveCount(0);
});

test("AC-16 Lỗi chung thì dừng: Jira trả lỗi máy chủ, đọc thấy ngày cũ thì chuyển lại được", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ ok: true }, { status: 500 }] });
  const posts = movePosts(page);
  await openReady(page);
  await moveToYesterday(page, THREE);

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(titleMoved(1, 3));
  await expect(part(page, "stopped")).toContainText("Tool đã dừng ở SM-2");
  await expect(part(page, "stopped")).toContainText("Jira trả lỗi 500. Thử lại sau.");
  await expectLine(page, W2.id!, "uncertain", "Chưa rõ");
  await expectReason(page, W2, UNSURE_OLD);
  await expectLine(page, W3.id!, "not_sent", "Chưa gửi");
  expect(posts).toHaveLength(2);
  await expect(part(page, "retry")).toHaveText("Chuyển lại 2 worklog");

  await part(page, "retry").click();
  await expectDone(page, 3, "4h 30m");
  expect(posts.slice(2)).toEqual([moveBody(W2), moveBody(W3)]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
});

test("AC-16 Lỗi chung thì dừng: mất trả lời từ app, phải đọc lại trước khi gửi tiếp", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await loseMoveResponse(page, 2);
  const posts = movePosts(page);
  await openReady(page);
  await pickYesterday(page, THREE);
  await expect(part(page, "target")).toContainText("Chuyển xong thành 7h.", T10);
  const restore = await breakReads(page);
  await part(page, "confirm").click();

  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText(titleMoved(1, 3));
  await expect(part(page, "stopped")).toContainText("Tool đã dừng ở SM-2");
  await expect(part(page, "stopped")).toContainText(STOP_APP);
  await expectLine(page, W2.id!, "uncertain", "Chưa rõ");
  await expectReason(page, W2, UNSURE_UNREAD);
  await expectLine(page, W3.id!, "not_sent", "Chưa gửi");
  await expect(part(page, "reread")).toHaveText("Đọc lại", T10);
  await expect(part(page, "reread")).toBeEnabled();
  await expect(part(page, "retry")).toHaveCount(0);
  expect(posts).toEqual([moveBody(W), moveBody(W2)]);

  await restore();
  await part(page, "reread").click();
  await expectLine(page, W2.id!, "moved", "Đã chuyển");
  await expect(part(page, "stopped")).toHaveCount(0);
  await expect(part(page, "retry")).toHaveText("Chuyển lại 1 worklog");
  await part(page, "retry").click();

  await expectDone(page, 3, "4h 30m");
  expect(posts.slice(2)).toEqual([moveBody(W3)]);
  expect((await harness.jiraWorklogEdits()).edits).toEqual([editTo(YESTERDAY, W), editTo(YESTERDAY, W2), editTo(YESTERDAY, W3)]);
});

test("AC-16 Đang tự đọc lại mà đóng hộp: worklog đã chuyển rời trang ngay, không còn được chọn", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await loseMoveResponse(page, 2);
  await openReady(page);
  await pickYesterday(page, THREE);
  await expect(part(page, "target")).toContainText("Chuyển xong thành 7h.", T10);
  const reads = await hold(page, isWorklogs);
  await part(page, "confirm").click();
  await expect(part(page, "reread")).toHaveText("Đang đọc lại…", T10);

  await part(page, "cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(row(page)).toHaveCount(0);
  await expectTotal(page, "4h");
  await expect(selection(page)).toHaveAttribute("data-count", "2");
  reads.release();
  // Dòng hai thật ra đã chuyển: đọc lại xong thì cũng rời trang.
  await expect(row(page, W2.id!)).toHaveCount(0, T10);
  await expect(row(page, W3.id!)).toHaveCount(1);
});

// ---- Bàn phím, màn hẹp ----

test("AC-14 Làm được cả bằng bàn phím", async ({ page, context, baseURL, harness }) => {
  await givenWorklogs(harness, page, context, baseURL!);
  await openReady(page);
  await page.getByTestId("worklog-day-refresh").focus();
  await pressUntilFocused(page, "Tab", selectAll(page));
  await pressUntilFocused(page, "Tab", box(page));
  await page.keyboard.press("Space");
  await expect(box(page)).toBeChecked();
  await expect(box(page)).toBeFocused();
  await pressUntilFocused(page, "Shift+Tab", openButton(page));

  await page.keyboard.press("Enter");
  await expectState(page, "choose");
  await expect(part(page, "title")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(openButton(page)).toBeFocused();
  expect((await harness.jiraWorklogEdits()).edits).toEqual([]);

  await page.keyboard.press("Enter");
  await expectState(page, "choose");
  await pressUntilFocused(page, "Tab", part(page, "to-yesterday"));
  await page.keyboard.press("Space");
  await expect(part(page, "to-yesterday")).toHaveAttribute("aria-pressed", "true");
  await pressUntilFocused(page, "Tab", part(page, "confirm"));
  await page.keyboard.press("Enter");
  await expectDone(page, 1, "1h 30m");
});

test("AC-14 Màn 390px: chọn, hộp và kết quả nằm gọn, không tràn ngang", async ({ page, context, baseURL, harness }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await givenWorklogs(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, steps: [{ ok: true }, { status: 400, errorMessages: ["この期間の作業ログは締め切られています。"] }] });
  await openReady(page);
  await select(page, ...THREE);
  await noOverflow(page.locator("html"), "trang");
  await noOverflow(page.getByTestId("worklog-day-list").locator(".."), "khung bảng");

  await openButton(page).click();
  await chooseDay(page, LAST_TUESDAY);
  await fits(dialog(page), 390, "hộp");
  await noOverflow(dialog(page), "hộp chọn ngày");
  await fits(part(page, "date"), 390, "ô ngày");
  await chooseDay(page, "yesterday");
  await expect(part(page, "target")).toContainText("Chuyển xong thành 7h.", T10);
  await noOverflow(dialog(page), "hộp có ngày đích");
  await fits(part(page, "confirm"), 390, "nút chính");
  await fits(part(page, "cancel"), 390, "nút Huỷ");

  await part(page, "confirm").click();
  await expectState(page, "result");
  await noOverflow(dialog(page), "hộp kết quả");
  await fits(inLine(page, W2.id!, "jira"), 390, "link Jira");
  await fits(part(page, "cancel"), 390, "nút Đóng");
  await part(page, "cancel").click();
  await fits(movedNote(page), 390, "câu đã chuyển");
  await noOverflow(page.locator("html"), "trang sau khi chuyển");
});

// ---- AC-13 (hộp log lên Jira, 096) ----

test("AC-13 Mất mạng lúc bấm log", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await api(page.request, "PUT", `${API}/rules`, {
    baseVersion: null,
    rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] } }],
  });
  await api(page.request, "PUT", `${API}/drafts/${TODAY}`, {
    baseVersion: 0,
    entries: [{ id: null, logTicket: "SM-1", workRef: null, durationMinutes: 45, description: "ログイン画面のレビュー" }],
  });
  const logDialog = page.getByTestId("worklog-log-dialog");
  const confirm = logDialog.getByTestId("worklog-log-confirm");
  const openLog = async () => {
    await openDay(page);
    await page.getByTestId("worklog-day-drafts-log").click();
    await expect(logDialog).toHaveAttribute("data-state", "ready", T10);
    await expect(confirm).toBeEnabled();
  };
  await openLog();

  await context.setOffline(true);
  await confirm.click();
  // Báo lỗi ngay, không treo ở "đang log".
  await expect(logDialog).toHaveAttribute("data-state", "error", { timeout: 5_000 });
  await expect(logDialog.getByTestId("worklog-log-notice")).toContainText("Không nhận được kết quả từ app");

  // Có mạng lại: lệnh bị giữ (nếu có) được gửi ngay ở sự kiện `online`, nên 3 giây không thấy request nào là đủ.
  const resent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === LOG_API, { timeout: 3_000 }).then(
    () => true,
    () => false,
  );
  await context.setOffline(false);
  expect(await resent, "có mạng lại thì không tự gửi").toBe(false);
  expect(await harness.jiraWrites()).toEqual([]);

  // mai bấm lại thì mới ghi.
  await openLog();
  await confirm.click();
  await expect(logDialog).toHaveAttribute("data-state", "done", T10);
  expect(await harness.jiraWrites()).toHaveLength(1);
});
