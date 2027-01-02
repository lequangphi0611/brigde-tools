// @story: 205
import { test, expect, type Harness, type JiraIssueSeed, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Hẹn giờ tự log nháp (205): lịch ở `/worklog-assistant` (khối `worklog-auto-log-*`) và phần nhìn trước ở bảng nháp
 * (`worklog-board-auto-log`). App fake không có bộ hẹn giờ: muốn biết điều gì lên Jira thì chuyển đồng hồ rồi `harness.runAutoLog()`.
 *
 * Trình duyệt ở America/Los_Angeles: lúc NOW trình duyệt còn ở tối 28/12, nên màn nào tính "hôm nay", "mai" theo máy sẽ sai.
 */
test.use({ timezoneId: "America/Los_Angeles" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_PATH = "/worklog-assistant";
const chatUrl = (date: string) => `${HOME_PATH}/chat?date=${date}`;
const API = "/api/worklog-assistant";
const SCHEDULE_API = `${API}/auto-log/schedule`;

// ---- Dữ liệu giả ----

/** 14:00 thứ Ba 29/12/2026 giờ VN. */
const NOW = "2026-12-29T07:00:00Z";
/** 10:10 thứ Tư 30/12 giờ VN: đã qua giờ hẹn của nháp 29/12. */
const AFTER_DUE = "2026-12-30T03:10:00Z";
/** 14:00 thứ Sáu 25/12 giờ VN. */
const FRIDAY_NOW = "2026-12-25T07:00:00Z";
const TODAY = "2026-12-29";
const YESTERDAY = "2026-12-28";
const SATURDAY = "2026-12-26";
const FRIDAY = "2026-12-25";
const OLDER = "2026-12-24";

const JIRA_URL = "https://jira.e2e.test";
const AI_BASE_URL = "https://litellm.corp-test.local";
const MAI = "mai";
const PASSWORD = "mat-khau-thanh-vien-1";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

/** XY-9 có trên Jira nhưng không thuộc bộ rule. */
const MAI_JIRA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "ログイン機能の改善", worklogs: [] },
  { key: "SM-2", summary: "定例ミーティング", worklogs: [] },
  { key: "XY-9", summary: "社内勉強会の準備", worklogs: [] },
];
/** Jira đã có một worklog của mai ở SM-2 ngày 29/12. */
const jiraWithLogged = (seconds: number): JiraIssueSeed[] =>
  MAI_JIRA.map((i) => (i.key === "SM-2" ? { ...i, worklogs: [{ author: { key: J_MAI.key, name: J_MAI.name }, started: `${TODAY}T09:00:00.000+0700`, timeSpentSeconds: seconds }] } : i));
const RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  },
];

interface Line {
  logTicket: string;
  durationMinutes: number | null;
  description: string;
}
const line = (logTicket: string, durationMinutes: number | null, description: string): Line => ({ logTicket, durationMinutes, description });
const LOGIN = "ログイン画面の不具合を修正";
const MEETING = "朝会と仕様の確認";
const REVIEW = "プルリクエストのレビュー";
const DOCS = "設計書の更新";

const PREFILL_DAYS = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" }));

// ---- Copy (mục UI của spec 205) ----

const CONSENT = "Tới giờ, app ghi nháp lên Jira bằng token của bạn, kể cả khi bạn không ngồi máy. Dòng thiếu thông tin, ngoài bộ rule hoặc có thể trùng thì ở lại.";
const PREFILL_LINE = "T2 tới T6, lúc 10:00 ngày làm việc kế tiếp, khi ngày đủ 6h";
const TOKEN_NOTE = "Bật tự log thì app cũng dùng token này để ghi lên Jira khi bạn không ngồi máy.";
const OFF = "Tự log: tắt";
const PASSED = "Qua giờ tự log, hãy log tay";
const PASSED_WHY = "bạn bật tự log, đổi giờ hoặc thêm dòng sau giờ đó";
const HINT = "Lần sau để app tự log?";
const STAY_LABELS = /Ngoài bộ rule|Có thể trùng|Chồng giờ|Đang giữ/;

// ---- Given ----

async function api(request: APIRequestContext, method: string, url: string, data?: unknown): Promise<any> {
  const res = await request.fetch(url, data === undefined ? { method } : { method, headers: { "content-type": "application/json" }, data });
  const text = await res.text();
  expect(res.status(), `${method} ${url}: ${text}`).toBeLessThan(300);
  return text === "" ? undefined : JSON.parse(text);
}

interface DraftEntry {
  id: number;
  logTicket: string | null;
  workRef: string | null;
  durationMinutes: number | null;
  description: string;
  held?: boolean;
}
const draftsOf = async (request: APIRequestContext, date: string): Promise<{ version: number; entries: DraftEntry[] }> => api(request, "GET", `${API}/drafts?date=${date}`);
/** Thêm dòng vào nháp một ngày (dòng đã có giữ nguyên). */
async function addLines(request: APIRequestContext, date: string, lines: Line[]) {
  const day = await draftsOf(request, date);
  await api(request, "PUT", `${API}/drafts/${date}`, {
    baseVersion: day.version,
    entries: [
      ...day.entries.map((e) => ({ id: e.id, logTicket: e.logTicket, workRef: e.workRef, durationMinutes: e.durationMinutes, description: e.description })),
      ...lines.map((l) => ({ id: null, workRef: null, ...l })),
    ],
  });
}
const scheduleOf = (request: APIRequestContext) => api(request, "GET", SCHEDULE_API);
const enable = (request: APIRequestContext, days = PREFILL_DAYS, thresholdMinutes = 360) => api(request, "PUT", SCHEDULE_API, { enabled: true, days, thresholdMinutes });

async function signIn(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, [{ tool: TOOL }]);
}
/** Mai: key AI, Jira đã kết nối, bộ rule (trừ khi `rules: false`), lịch chưa đặt; `page` mang phiên mai. */
async function readyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string, opts: { now?: string; rules?: boolean } = {}) {
  await harness.setClock(opts.now ?? NOW);
  await api(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await api(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL });
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await createMember(harness, MAI);
  await signIn(harness, context, baseURL, MAI);
  await api(page.request, "PUT", "/api/account/ai-key", { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" });
  await api(page.request, "PUT", `${API}/connection`, { token: T_MAI });
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  if (opts.rules !== false) await api(page.request, "PUT", `${API}/rules`, { baseVersion: null, rows: RULES });
}
async function newPageAs(browser: Browser, harness: Harness, baseURL: string, username: string) {
  const context = await browser.newContext({ baseURL, timezoneId: "America/Los_Angeles" });
  await signIn(harness, context, baseURL, username);
  return { context, page: await context.newPage() };
}

// ---- Locator ----

const board = (page: Page) => page.getByTestId("worklog-board");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
/** Chỉ dùng cho dòng ở dạng đọc: ở dạng sửa mô tả nằm trong ô nhập, lọc theo chữ không còn khớp (khi đó dùng `entries(page).nth`). */
const entryWith = (page: Page, description: string) => entries(page).filter({ hasText: description });
const auto = (page: Page) => page.getByTestId("worklog-board-auto-log");
const autoPart = (page: Page, part: string) => page.getByTestId(`worklog-board-auto-log-${part}`);
const detail = (page: Page) => autoPart(page, "detail");
const stays = (page: Page) => page.getByTestId("worklog-board-entry-stay");
const settings = (page: Page) => page.getByTestId("worklog-auto-log-settings");
const part = (page: Page, name: string) => page.getByTestId(`worklog-auto-log-${name}`);
const weekday = (page: Page, n: number) => page.locator(`[data-testid="worklog-auto-log-day"][data-weekday="${n}"]`);
const boardButton = (page: Page, name: string) => board(page).getByRole("button", { name, exact: true });

// ---- Thao tác ----

async function openBoard(page: Page, date: string = TODAY) {
  await page.goto(chatUrl(date));
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
async function openSettings(page: Page) {
  await page.goto(HOME_PATH);
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
  await expect(settings(page)).toBeVisible(T10);
}
async function expectBoardState(page: Page, state: string, text?: string) {
  await expect(auto(page)).toHaveAttribute("data-state", state, T10);
  if (text !== undefined) await expect(autoPart(page, "text")).toHaveText(text, T10);
}
/** Dạng sửa của dòng (201): bấm bút thì mới có ô và các nút của dòng. */
async function openRow(row: Locator) {
  if ((await row.getAttribute("data-mode")) !== "edit") await row.getByTestId("worklog-board-entry-edit").click();
  await expect(row).toHaveAttribute("data-mode", "edit");
}
/** "ngày làm việc kế tiếp" / "cùng ngày": ô chọn hoặc nhóm nút, spec không nói dạng nào. */
async function chooseWhen(control: Locator, label: string) {
  await expect(control).toBeVisible();
  if ((await control.evaluate((el) => el.tagName)) === "SELECT") await control.selectOption({ label });
  else await control.getByRole("radio", { name: label, exact: true }).or(control.getByRole("button", { name: label, exact: true })).click();
}
/** Thêm "Giờ riêng cho một ngày" cho thứ `label`. */
async function addException(page: Page, label: string, time: string, when: string) {
  await part(page, "exception-add").click();
  const row = part(page, "exception").last();
  await row
    .getByRole("combobox")
    .filter({ has: page.locator("option", { hasText: label }) })
    .selectOption({ label });
  await row.getByTestId("worklog-auto-log-exception-time").fill(time);
  await chooseWhen(row.getByTestId("worklog-auto-log-exception-when"), when);
}
async function saveThreshold(page: Page, value: string) {
  await part(page, "threshold").fill(value);
  // Ngoài khoảng: báo ngay khi gõ hoặc khi bấm Lưu đều được.
  if (await part(page, "save").isEnabled()) await part(page, "save").click();
}

// ---- 205 ----

test("205 AC-1 Mặc định tắt; bật tại chỗ ở bảng nháp với giờ điền sẵn và lời đồng ý", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 180, LOGIN), line("SM-2", 180, MEETING)]);
  await openBoard(page);

  await expectBoardState(page, "off", OFF);
  await expect(page.getByTestId("worklog-board-log")).toBeEnabled();

  await expect(autoPart(page, "enable")).toHaveText("Bật");
  await autoPart(page, "enable").click();
  await expect(page.getByText(PREFILL_LINE)).toBeVisible();
  await expect(page.getByText(CONSENT)).toBeVisible();
  await expect(part(page, "on")).toHaveText("Bật tự log");
  expect((await scheduleOf(page.request)).enabled, "mới mở lời đồng ý thì chưa bật").toBe(false);

  await part(page, "on").click();
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 2/2 dòng");
  const saved = await scheduleOf(page.request);
  expect(saved).toMatchObject({ enabled: true, thresholdMinutes: 360, days: PREFILL_DAYS });
});

test("205 AC-1 Muốn giờ khác thì sang phần đặt hẹn", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await openBoard(page);
  await boardButton(page, "Bật").click();
  await autoPart(page, "settings").click();

  await expect(page).toHaveURL(new RegExp(`${HOME_PATH}(#.*)?$`), T10);
  await expect(settings(page)).toHaveAttribute("data-state", "first", T10);
  await expect(part(page, "consent")).toHaveText(CONSENT);
  for (const n of [1, 2, 3, 4, 5]) await expect(weekday(page, n)).toHaveAttribute("aria-pressed", "true");
  for (const n of [6, 7]) await expect(weekday(page, n)).toHaveAttribute("aria-pressed", "false");
  await expect(part(page, "time")).toHaveValue("10:00");
  await expect(part(page, "threshold")).toHaveValue("6h");
  expect((await scheduleOf(page.request)).everEnabled).toBe(false);
});

test("205 AC-1, AC-12 Bật ở bảng nháp mà app không trả lời: nói chưa bật được, giữ khung bật, thử lại được", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 360, LOGIN)]);
  await openBoard(page);
  await expectBoardState(page, "off", OFF);
  await autoPart(page, "enable").click();

  await page.route(`**${SCHEDULE_API}`, (route) => (route.request().method() === "PUT" ? route.abort("connectionreset") : route.continue()));
  await part(page, "on").click();
  await expectBoardState(page, "off", "Chưa bật được");
  await expect(page.getByText(PREFILL_LINE)).toBeVisible();
  await expect(page.getByText(CONSENT)).toBeVisible();
  await expect(part(page, "on")).toHaveText("Thử lại");
  expect((await scheduleOf(page.request)).enabled).toBe(false);

  await page.unroute(`**${SCHEDULE_API}`);
  await part(page, "on").click();
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 1/1 dòng");
  expect((await scheduleOf(page.request)).enabled).toBe(true);
});

test("205 AC-2 Lưu ở tab cũ không bật lại lịch vừa tắt ở nơi khác", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await enable(page.request);
  // Tab này không được báo về thay đổi ở nơi khác.
  await harness.refusePush(true);
  await openSettings(page);
  await part(page, "edit").click();
  await api(page.request, "PUT", SCHEDULE_API, { enabled: false });

  await part(page, "time").fill("11:30");
  await part(page, "save").click();
  await expect(settings(page)).toHaveAttribute("data-state", "off", T10);
  const saved = await scheduleOf(page.request);
  expect(saved.enabled).toBe(false);
  expect(saved.days).toEqual(PREFILL_DAYS.map((d) => ({ ...d, time: "11:30" })));
});

test("205 AC-2 Đặt hẹn cho nhiều ngày một lần, thấy lần kế tiếp, tắt và bật lại giữ nguyên giờ", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await openSettings(page);

  await addException(page, "Thứ Năm", "18:00", "cùng ngày");
  await part(page, "on").click();

  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  await expect(part(page, "summary")).toContainText("T2 tới T6, lúc 10:00 ngày làm việc kế tiếp, đủ 6h.");
  await expect(part(page, "summary")).toContainText("T5: 18:00 cùng ngày.");
  await expect(part(page, "next")).toContainText("Lần tới 10:00 mai, cho nháp 29/12");
  const days = PREFILL_DAYS.map((d) => (d.weekday === 4 ? { weekday: 4, time: "18:00", when: "same_day" } : d));
  expect((await scheduleOf(page.request)).days).toEqual(days);

  // Mở lại form: giờ chung và giờ riêng dựng đúng như đã lưu.
  await part(page, "edit").click();
  await expect(part(page, "time")).toHaveValue("10:00");
  await expect(part(page, "exception")).toHaveCount(1);
  await expect(part(page, "exception")).toHaveAttribute("data-weekday", "4");
  await expect(part(page, "exception-time")).toHaveValue("18:00");
  await weekday(page, 6).click();
  await expect(settings(page)).toHaveAttribute("data-state", "dirty");
  await part(page, "cancel").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on");
  expect((await scheduleOf(page.request)).days, "Huỷ thì không đổi").toEqual(days);

  // Một thao tác tắt hết.
  await part(page, "switch").click();
  await expect(settings(page)).toHaveAttribute("data-state", "off", T10);
  await expect(settings(page)).toContainText("Đang tắt");
  await expect.poll(async () => (await scheduleOf(page.request)).enabled).toBe(false);

  await page.reload();
  await expect(settings(page)).toHaveAttribute("data-state", "off", T10);
  // Bật lại bằng công tắc; lời đồng ý hiện sẵn ở đó vì đây lại là lần cho phép ghi Jira.
  await expect(part(page, "consent")).toHaveText(CONSENT);
  await part(page, "switch").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  await expect(settings(page)).toContainText("Đang bật");
  expect(await scheduleOf(page.request)).toMatchObject({ enabled: true, days, thresholdMinutes: 360 });
});

test("205 AC-3 Nháp thứ Sáu hẹn sang thứ Hai, đánh dấu nghỉ thì sang thứ Ba; thứ Bảy không tự log", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!, { now: FRIDAY_NOW });
  await addLines(page.request, FRIDAY, [line("SM-1", 180, LOGIN), line("SM-2", 180, MEETING)]);
  await enable(page.request);

  await openBoard(page, FRIDAY);
  await expectBoardState(page, "ready", "Tự log 10:00 T2 28/12 · 2/2 dòng");

  await api(page.request, "PUT", `${API}/days-off/${YESTERDAY}`);
  await openBoard(page, FRIDAY);
  await expectBoardState(page, "ready", "Tự log 10:00 T3 29/12 · 2/2 dòng");

  await harness.setClock(NOW);
  await openBoard(page, SATURDAY);
  await expectBoardState(page, "day_off", "Thứ Bảy không tự log");
  await boardButton(page, "Đổi").or(board(page).getByRole("link", { name: "Đổi", exact: true })).click();
  await expect(settings(page)).toBeVisible(T10);
});

test("205 AC-4 Đúng ngưỡng là đủ; giữ lại dòng 1h thì còn thiếu và tới giờ không log dòng nào", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({ token: T_MAI, issues: jiraWithLogged(3600) });
  await addLines(page.request, TODAY, [line("SM-1", 240, LOGIN), line("SM-1", 60, REVIEW)]);
  await enable(page.request);
  await openBoard(page);

  await expectBoardState(page, "ready", "Tự log 10:00 mai · 2/2 dòng");
  await autoPart(page, "toggle").click();
  await expect(detail(page)).toContainText("6h, cần 6h");

  const row = entries(page).nth(1);
  await openRow(row);
  await row.getByTestId("worklog-board-entry-hold").click();
  await expectBoardState(page, "below_threshold", "Còn thiếu 1h để tự log");

  await harness.setClock(AFTER_DUE);
  await harness.runAutoLog();
  expect(await harness.jiraWrites()).toEqual([]);
});

test("205 AC-4 Ngưỡng sửa được từ 30m tới 12h; ngoài khoảng thì không lưu và nói rõ khoảng", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await enable(page.request);
  await openSettings(page);
  await part(page, "edit").click();

  for (const bad of ["13h", "15m"]) {
    await saveThreshold(page, bad);
    await expect(part(page, "threshold-error")).toHaveText("Từ 30m tới 12h.");
    expect((await scheduleOf(page.request)).thresholdMinutes).toBe(360);
  }
  for (const [value, minutes] of [["30m", 30], ["12h", 720]] as const) {
    if ((await part(page, "edit").count()) > 0 && (await part(page, "threshold").count()) === 0) await part(page, "edit").click();
    await saveThreshold(page, value);
    await expect.poll(async () => (await scheduleOf(page.request)).thresholdMinutes).toBe(minutes);
    await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  }
});

test("205 AC-5 Chưa kết nối Jira thì không có form, dẫn tới chỗ nhập token", async ({ page, context, baseURL, harness }) => {
  await harness.setClock(NOW);
  await api(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await createMember(harness, MAI);
  await signIn(harness, context, baseURL!, MAI);

  await openSettings(page);
  await expect(settings(page)).toHaveAttribute("data-state", "not_connected");
  await expect(settings(page)).toContainText("Kết nối Jira trước để bật.");
  await expect(part(page, "form")).toHaveCount(0);
  await expect(part(page, "on")).toHaveCount(0);
  await expect(part(page, "connect-link")).toHaveText("Tới chỗ nhập token");
  await part(page, "connect-link").click();
  await expect(page.getByTestId("worklog-jira-token-input")).toBeInViewport();

  await page.goto(chatUrl(TODAY));
  await expectBoardState(page, "off", "Kết nối Jira trước để bật");
  await expect(boardButton(page, "Bật")).toHaveCount(0);
  await autoPart(page, "connect").click();
  await expect(page.getByTestId("worklog-jira-token-form")).toBeVisible(T10);
});

test("205 AC-5 Mất kết nối Jira: giờ đã đặt còn nguyên, nói sẽ không tự log", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 360, LOGIN)]);
  await enable(page.request);
  await api(page.request, "DELETE", `${API}/connection`, {});

  await openSettings(page);
  await expect(settings(page)).toHaveAttribute("data-state", "connection_lost");
  await expect(settings(page)).toContainText("Tạm dừng: mất kết nối Jira");
  await expect(settings(page).getByText("Kết nối lại", { exact: true })).toBeVisible();
  await expect(part(page, "summary")).toContainText("T2 tới T6, lúc 10:00 ngày làm việc kế tiếp, đủ 6h.");

  await openBoard(page);
  await expectBoardState(page, "connection_lost", "Tự log tạm dừng: mất kết nối Jira");
  await expect(autoPart(page, "connect")).toHaveText("Kết nối lại");
  await autoPart(page, "connect").click();
  await expect(page.getByTestId("worklog-jira-token-form")).toBeVisible(T10);

  await api(page.request, "PUT", `${API}/connection`, { token: T_MAI });
  await openBoard(page);
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 1/1 dòng");
});

test("205 AC-6 Giờ tự log cùng ngày sớm hơn hoặc trùng giờ nhắc thì báo, vẫn lưu được", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await api(page.request, "PUT", `${API}/reminder/times`, { times: ["17:30", "19:00"] });
  await openSettings(page);
  await expect(page.getByRole("heading", { level: 2, name: "Nhắc log work", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Tự log lên Jira", exact: true })).toBeVisible();

  const warning = part(page, "before-reminder");
  await expect(warning, "ngày làm việc kế tiếp thì không báo").toHaveCount(0);
  await addException(page, "Thứ Năm", "17:00", "cùng ngày");
  await expect(warning).toHaveText("T5 tự log trước giờ nhắc 17:30.");
  await part(page, "exception-time").fill("18:00");
  await expect(warning).toHaveCount(0);
  await part(page, "exception-time").fill("17:30");
  await expect(warning).toHaveText("T5 tự log đúng giờ nhắc 17:30.");

  await part(page, "on").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  expect((await scheduleOf(page.request)).days).toContainEqual({ weekday: 4, time: "17:30", when: "same_day" });
});

test("205 AC-7 Bảng nháp nói trước giờ, số dòng, ngày ghi, tổng giờ, và đổi theo khi sửa hoặc xoá dòng", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 180, LOGIN), line("SM-2", 120, MEETING), line("SM-1", 120, REVIEW), line("SM-1", null, DOCS)]);
  await enable(page.request);
  await openBoard(page);

  await expectBoardState(page, "ready", "Tự log 10:00 mai · 3/4 dòng");
  // Dòng sẽ log không lặp lại gì; lý do đã hiện sẵn (thiếu giờ) không gắn thêm nhãn.
  for (const d of [LOGIN, MEETING, REVIEW]) await expect(entryWith(page, d).getByTestId("worklog-board-entry-stay")).toHaveCount(0);
  await expect(entryWith(page, DOCS)).not.toContainText(STAY_LABELS);

  // Mở chi tiết bằng bàn phím.
  await autoPart(page, "toggle").press("Enter");
  for (const text of ["10:00 Thứ Tư, 30/12", "còn 20 giờ", "Thứ Ba, 29/12", "7h, cần 6h"]) await expect(detail(page)).toContainText(text);
  await expect(page.getByTestId("worklog-board-hold-day")).toHaveText("Giữ lại cả ngày");
  await expect(autoPart(page, "settings")).toHaveText("Đổi giờ");

  const docs = entries(page).nth(3);
  await openRow(docs);
  await docs.getByTestId("worklog-board-entry-duration").fill("1h");
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 4/4 dòng");

  const review = entries(page).nth(2);
  await openRow(review);
  await review.getByTestId("worklog-board-entry-delete").click();
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 3/3 dòng");
});

test("205 AC-7 Dòng ở lại có lý do ngay tại dòng: ngoài bộ rule, có thể trùng", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({ token: T_MAI, issues: jiraWithLogged(7200) });
  await addLines(page.request, TODAY, [line("SM-1", 240, LOGIN), line("SM-2", 120, MEETING), line("XY-9", 60, DOCS)]);
  await enable(page.request);
  await openBoard(page);

  await expectBoardState(page, "ready", "Tự log 10:00 mai · 1/3 dòng");
  const stayOf = (description: string) => entryWith(page, description).getByTestId("worklog-board-entry-stay");
  await expect(stayOf(MEETING)).toHaveAttribute("data-reasons", /possible_duplicate/);
  await expect(entryWith(page, MEETING)).toContainText("Có thể trùng");
  await expect(stayOf(DOCS)).toHaveAttribute("data-reasons", /outside_rules/);
  await expect(entryWith(page, DOCS)).toContainText("Ngoài bộ rule");
  await expect(stayOf(LOGIN)).toHaveCount(0);
});

test("205 AC-7 Chưa có bộ rule: một câu chung và lối tới Bộ rule, không lặp ở từng dòng", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!, { rules: false });
  await addLines(page.request, TODAY, [line("SM-1", 240, LOGIN), line("SM-2", 180, MEETING)]);
  await enable(page.request);
  await openBoard(page);

  await expectBoardState(page, "no_rules", "Cần bộ rule mới tự log được");
  await expect(entries(page)).toHaveCount(2);
  for (const d of [LOGIN, MEETING]) await expect(entryWith(page, d)).not.toContainText(STAY_LABELS);
  await expect(autoPart(page, "rules")).toHaveText("Mở Bộ rule");
  await autoPart(page, "rules").click();
  await expect(page).toHaveURL(/\/worklog-assistant\/rules/, T10);
});

test("205 AC-8 Đang kiểm với Jira thì nói đang kiểm, xong mới kết luận", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 360, LOGIN)]);
  await enable(page.request);

  // Giữ mọi lần đọc Jira do bảng gây ra; lần nhìn trước không `check` (không đọc Jira) vẫn đi.
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const held = async (route: import("@playwright/test").Route) => {
    await gate;
    await route.continue();
  };
  await page.route(`**${API}/worklogs?*`, held);
  await page.route(`**${API}/ticket-titles?*`, held);
  await page.route(`**${API}/auto-log/preview?*check=*`, held);

  await openBoard(page);
  await expectBoardState(page, "checking", "Tự log 10:00 mai · đang kiểm…");
  release();
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 1/1 dòng");
});

test("205 AC-8 Jira lỗi: vẫn nói giờ hẹn và lý do đã biết, không nói chắc, cho kiểm lại", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 360, LOGIN), line("XY-9", 60, DOCS)]);
  await enable(page.request);
  await harness.setJiraWorklogs({ token: T_MAI, unreachable: "timeout" });
  await openBoard(page);

  await expectBoardState(page, "unchecked", "Tự log 10:00 mai · chưa đọc được Jira");
  await expect(entryWith(page, DOCS)).toContainText("Ngoài bộ rule");
  await expect(autoPart(page, "recheck")).toHaveText("Kiểm lại");

  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  await autoPart(page, "recheck").click();
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 1/2 dòng");
});

test("205 AC-9 Giữ lại một dòng: còn giữ sau tải lại, sửa, nhờ AI sửa, chuyển ngày; log tay vẫn có; không tự log", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 240, LOGIN), line("SM-2", 180, MEETING), line("SM-1", 60, REVIEW)]);
  await enable(page.request);
  await openBoard(page);
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 3/3 dòng");

  const row = entries(page).nth(2);
  await openRow(row);
  await expect(row.getByTestId("worklog-board-entry-hold")).toHaveText("Giữ lại");
  await row.getByTestId("worklog-board-entry-hold").click();
  await expect(row.getByTestId("worklog-board-entry-hold")).toHaveText("Bỏ giữ");
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 2/3 dòng");

  await page.reload();
  await expect(entryWith(page, REVIEW)).toContainText("Đang giữ", T10);

  // Sửa tay.
  await openRow(entries(page).nth(2));
  const edited = `${REVIEW}（2件）`;
  await entries(page).nth(2).getByTestId("worklog-board-entry-description").fill(edited);
  await expect.poll(async () => (await draftsOf(page.request, TODAY)).entries.map((e) => [e.description, e.held === true]), T10).toContainEqual([edited, true]);

  // Nhờ AI sửa.
  const reviewId = (await draftsOf(page.request, TODAY)).entries.find((e) => e.description === edited)!.id;
  const byAi = `${REVIEW}と修正依頼`;
  const step: WorklogAiStep = {
    output: { kind: "operations", message: "Đã sửa 1 dòng.", operations: [{ op: "update", entryId: reviewId, entry: { date: TODAY, workRef: null, ...line("SM-1", 60, byAi) } }] },
  };
  await harness.setWorklogAi([step]);
  await api(page.request, "POST", `${API}/chat/messages`, { text: "sửa mô tả dòng review", boardDate: TODAY });
  await openBoard(page);
  await expect(entryWith(page, byAi)).toContainText("Đang giữ", T10);

  // Chuyển ngày.
  await api(page.request, "POST", `${API}/drafts/move`, { fromDate: TODAY, toDate: YESTERDAY, entryIds: [reviewId] });
  await openBoard(page, YESTERDAY);
  await expect(entryWith(page, byAi)).toContainText("Đang giữ", T10);
  await api(page.request, "POST", `${API}/drafts/move`, { fromDate: YESTERDAY, toDate: TODAY, entryIds: [reviewId] });

  // Log tay không bị ảnh hưởng.
  await openBoard(page);
  await page.getByTestId("worklog-board-log").click();
  const dialog = page.getByTestId("worklog-log-dialog");
  await expect(dialog).toHaveAttribute("data-state", "ready", T10);
  await expect(dialog.locator(`[data-testid="worklog-log-line"][data-entry-id="${reviewId}"]`)).toHaveAttribute("data-blocked", "false");
  // Nhắc là đang giữ, chỉ ở đúng dòng đó.
  await expect(dialog.getByTestId("worklog-log-held")).toHaveCount(1);
  await expect(dialog.locator(`[data-testid="worklog-log-line"][data-entry-id="${reviewId}"]`).getByTestId("worklog-log-held")).toHaveText("Đang giữ");
  await expect(dialog.getByTestId("worklog-log-confirm")).toHaveText("Log 3 dòng lên Jira");

  await harness.setClock(AFTER_DUE);
  await harness.runAutoLog();
  expect((await harness.jiraWrites()).map((w) => w.issueKey).sort()).toEqual(["SM-1", "SM-2"]);
  await expect.poll(async () => (await draftsOf(page.request, TODAY)).entries.map((e) => e.description)).toEqual([byAi]);
});

test("205 AC-9 Giữ lại lúc đang gõ dở rồi xoá và Hoàn tác: dòng vẫn đang giữ", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 360, LOGIN), line("SM-1", 60, REVIEW)]);
  await enable(page.request);
  await openBoard(page);
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 2/2 dòng");

  // App đã nhận "Giữ lại" nhưng câu trả lời tới sau khi người dùng đã gõ tiếp.
  let release!: () => void;
  let received!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const arrived = new Promise<void>((r) => (received = r));
  await page.route(`**${API}/drafts/hold`, async (route) => {
    const response = await route.fetch();
    received();
    await gate;
    await route.fulfill({ response });
  });
  const row = entries(page).nth(1);
  await openRow(row);
  await row.getByTestId("worklog-board-entry-hold").click();
  await arrived;
  const edited = `${REVIEW}（追記）`;
  await row.getByTestId("worklog-board-entry-description").fill(edited);
  release();

  // Nút giữ mở lại = bảng đã nhận xong câu trả lời. Xoá và Hoàn tác ngay, không đợi chữ vừa gõ tự lưu.
  await expect(row.getByTestId("worklog-board-entry-hold")).toBeEnabled();
  await row.getByTestId("worklog-board-entry-delete").click();
  await page.getByTestId("worklog-board-undo").click();

  const saved = async () => (await draftsOf(page.request, TODAY)).entries.map((e) => [e.description, e.held === true]);
  await expect.poll(saved, T10).toEqual([[LOGIN, false], [edited, true]]);
  await expect(page.getByTestId("worklog-board-save-state")).toHaveAttribute("data-state", "saved", T10);
  await openBoard(page);
  await expect(entryWith(page, edited)).toContainText("Đang giữ", T10);
});

test("205 AC-9 Giữ lại cả ngày bằng một thao tác, rồi bỏ giữ", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 240, LOGIN), line("SM-2", 180, MEETING)]);
  await enable(page.request);
  await openBoard(page);
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 2/2 dòng");

  await autoPart(page, "toggle").click();
  await page.getByTestId("worklog-board-hold-day").click();
  await expectBoardState(page, "all_held", "Đang giữ lại cả ngày");
  for (const d of [LOGIN, MEETING]) await expect(entryWith(page, d)).toContainText("Đang giữ");
  await expect.poll(async () => (await draftsOf(page.request, TODAY)).entries.map((e) => e.held === true)).toEqual([true, true]);

  await boardButton(page, "Bỏ giữ").click();
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 2/2 dòng");
  for (const d of [LOGIN, MEETING]) await expect(entryWith(page, d)).not.toContainText("Đang giữ");
});

test("205 AC-10 Bật sau giờ hẹn: nháp đã qua giờ phải log tay, kể cả nháp cũ và dòng thêm sau", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, YESTERDAY, [line("SM-1", 360, LOGIN)]);
  await addLines(page.request, OLDER, [line("SM-1", 360, REVIEW)]);
  await enable(page.request);

  await openBoard(page, YESTERDAY);
  await expectBoardState(page, "passed", PASSED);
  await autoPart(page, "toggle").click();
  await expect(detail(page)).toContainText("10:00 Thứ Ba, 29/12");
  await expect(detail(page)).toContainText(PASSED_WHY);
  await expect(autoPart(page, "settings")).toHaveText("Đổi giờ");

  await openBoard(page, OLDER);
  await expectBoardState(page, "passed", PASSED);

  await addLines(page.request, YESTERDAY, [line("SM-2", 60, MEETING)]);
  await openBoard(page, YESTERDAY);
  await expectBoardState(page, "passed", PASSED);
  await expect(page.getByTestId("worklog-board-log")).toBeEnabled();

  await harness.runAutoLog();
  expect(await harness.jiraWrites()).toEqual([]);
});

test("205 AC-10 Đổi giờ làm giờ hẹn rơi vào quá khứ thì không log lúc lưu; giờ còn ở tương lai thì theo giờ mới", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 360, LOGIN)]);
  await enable(page.request);
  await openSettings(page);

  await part(page, "edit").click();
  await part(page, "time").fill("13:00");
  await chooseWhen(part(page, "when"), "cùng ngày");
  await part(page, "save").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  await harness.runAutoLog();
  expect(await harness.jiraWrites()).toEqual([]);
  await openBoard(page);
  await expectBoardState(page, "passed", PASSED);

  await openSettings(page);
  await part(page, "edit").click();
  await part(page, "time").fill("18:00");
  await part(page, "save").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  await openBoard(page);
  await expectBoardState(page, "ready");
  await expect(autoPart(page, "text")).toContainText("18:00");
});

test("205 AC-11 Dòng do tool tự để ngày được tự log như dòng khác", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await enable(page.request);
  await openBoard(page);
  // Nháp trống: chỉ nói giờ hẹn (spec chưa có câu).
  await expectBoardState(page, "empty");
  await expect(autoPart(page, "text")).toContainText("10:00");

  await harness.setWorklogAi([
    { output: { kind: "operations", message: "Đã thêm 1 dòng.", operations: [{ op: "add", entryId: null, entry: { date: TODAY, workRef: null, dateQuote: null, ...line("SM-1", 360, LOGIN) } }] } },
  ]);
  await page.getByTestId("worklog-chat-input").fill("làm SM-1 6 tiếng");
  await page.getByTestId("worklog-chat-send").click();
  await expect(entries(page)).toHaveCount(1, T10);

  await expectBoardState(page, "ready", "Tự log 10:00 mai · 1/1 dòng");
  await autoPart(page, "toggle").click();
  await expect(detail(page)).toContainText("Thứ Ba, 29/12");

  await harness.setClock(AFTER_DUE);
  await harness.runAutoLog();
  const writes = await harness.jiraWrites();
  expect(writes.map((w) => w.issueKey)).toEqual(["SM-1"]);
  expect((writes[0]!.body as { started: string }).started.startsWith(TODAY)).toBe(true);
});

test("205 AC-12 Lưu hẹn mà app không trả lời: nói chưa lưu, giữ lựa chọn, thử lại được", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await enable(page.request);
  await openSettings(page);
  await part(page, "edit").click();
  await part(page, "time").fill("11:15");
  await weekday(page, 6).click();

  await page.route(`**${SCHEDULE_API}`, (route) => (route.request().method() === "PUT" ? route.abort("connectionreset") : route.continue()));
  await part(page, "save").click();
  await expect(part(page, "save-error")).toHaveText("Chưa lưu được, bấm Lưu để thử lại.", T10);
  await expect(part(page, "time")).toHaveValue("11:15");
  await expect(weekday(page, 6)).toHaveAttribute("aria-pressed", "true");
  expect((await scheduleOf(page.request)).days, "hẹn cũ còn hiệu lực").toEqual(PREFILL_DAYS);

  await page.unroute(`**${SCHEDULE_API}`);
  await part(page, "save").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  await expect(part(page, "save-error")).toHaveCount(0);
  expect((await scheduleOf(page.request)).days).toContainEqual({ weekday: 6, time: "11:15", when: "next_workday" });
});

test("205 AC-12 Không tải được hẹn thì nói không biết, không im lặng như đang tắt", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, TODAY, [line("SM-1", 360, LOGIN)]);
  await enable(page.request);
  const AUTO_LOG = `**${API}/auto-log/**`;
  await page.route(AUTO_LOG, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) }));

  await openBoard(page);
  await expectBoardState(page, "load_error", "Không tải được giờ tự log");
  await expect(autoPart(page, "reload")).toHaveText("Tải lại");
  await openSettings(page);
  await expect(settings(page)).toHaveAttribute("data-state", "load_error", T10);
  await expect(settings(page)).toContainText("Không tải được giờ tự log");

  await page.unroute(AUTO_LOG);
  await part(page, "retry").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);
  await openBoard(page);
  await expectBoardState(page, "ready", "Tự log 10:00 mai · 1/1 dòng");
});

test("205 AC-13 Hẹn của riêng từng người; chỗ nhập token và chỗ bật đều nói app sẽ dùng token", async ({ page, context, baseURL, browser, harness }) => {
  // `page` đang là phiên admin cho tới khi readyMai đổi sang mai.
  const adminCookies = await context.cookies();
  await readyMai(harness, page, context, baseURL!);
  await openSettings(page);
  await expect(part(page, "consent")).toHaveText(CONSENT);
  await part(page, "on").click();
  await expect(settings(page)).toHaveAttribute("data-state", "on", T10);

  await createMember(harness, "lan");
  const lan = await newPageAs(browser, harness, baseURL!, "lan");
  await openSettings(lan.page);
  await expect(lan.page.getByTestId("worklog-jira-token-auto-log-note")).toHaveText(TOKEN_NOTE);
  await expect(settings(lan.page)).toHaveAttribute("data-state", "not_connected");
  await expect(part(lan.page, "summary")).toHaveCount(0);
  await lan.context.close();

  // Admin chỉ thấy hẹn của chính mình (chưa đặt gì).
  await context.clearCookies();
  if (adminCookies.length > 0) await context.addCookies(adminCookies);
  else await signIn(harness, context, baseURL!, "admin");
  await openSettings(page);
  await expect(part(page, "summary")).toHaveCount(0);
  expect((await scheduleOf(page.request)).everEnabled).toBe(false);
});

test("205 AC-14 Gợi ý một lần khi còn nháp ngày trước; bật từ gợi ý thì nháp cũ vẫn log tay", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, YESTERDAY, [line("SM-1", 360, LOGIN)]);
  await openBoard(page);

  await expect(part(page, "hint")).toContainText(`Nháp 28/12 chưa log. ${HINT}`, T10);
  await expect(page.getByText(OFF, { exact: true })).toBeHidden();
  await expect(page.getByTestId("worklog-pending-drafts")).toHaveCount(0);

  await part(page, "hint-enable").click();
  await expect(page.getByText(PREFILL_LINE)).toBeVisible();
  await expect(page.getByText(CONSENT)).toBeVisible();
  await part(page, "on").click();
  await expect(part(page, "hint")).toHaveCount(0, T10);
  await openBoard(page, YESTERDAY);
  await expectBoardState(page, "passed", PASSED);
});

test("205 AC-14 Gợi ý nằm trong thanh nhiều ngày; bấm Không hiện nữa thì không hiện lại ở máy nào", async ({ page, context, baseURL, browser, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await addLines(page.request, YESTERDAY, [line("SM-1", 360, LOGIN)]);
  await addLines(page.request, OLDER, [line("SM-1", 60, REVIEW)]);
  await openBoard(page);

  const bar = page.getByTestId("worklog-pending-drafts");
  await expect(bar.getByTestId("worklog-auto-log-hint")).toContainText(HINT, T10);
  await expect(part(page, "hint")).toHaveCount(1);
  await expect(part(page, "hint-enable")).toHaveText("Bật tự log");
  await expect(part(page, "hint-dismiss")).toHaveText("Không hiện nữa");
  await expect(page.getByText(OFF, { exact: true })).toBeHidden();

  await part(page, "hint-dismiss").click();
  await expect(part(page, "hint")).toHaveCount(0, T10);
  await expectBoardState(page, "off", OFF);
  await expect(bar).toBeVisible();

  await page.reload();
  await expectBoardState(page, "off", OFF);
  await expect(part(page, "hint")).toHaveCount(0);

  const other = await newPageAs(browser, harness, baseURL!, MAI);
  await openBoard(other.page);
  await expectBoardState(other.page, "off", OFF);
  await expect(other.page.getByTestId("worklog-pending-drafts")).toBeVisible(T10);
  await expect(part(other.page, "hint")).toHaveCount(0);
  await other.context.close();
});
