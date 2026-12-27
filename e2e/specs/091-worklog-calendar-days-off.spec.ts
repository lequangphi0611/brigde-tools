// @story: 091
import { test, expect, type Harness, type JiraIssueSeed, type JiraWorklogSeed } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Page, Request, Response } from "@playwright/test";

/**
 * Mọi trình duyệt của file này ở múi giờ America/Los_Angeles (như 090): lúc 2026-12-11T03:00:00Z trình duyệt đang ở 19:00
 * ngày 10/12, nên trang nào lấy "hôm nay", tháng hiện tại hay thứ trong tuần theo trình duyệt thay vì server (D-1, D-7) sẽ lệch.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const T20 = { timeout: 20_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const DAY_URL = "/worklog-assistant/day";
const CAL_URL = "/worklog-assistant/calendar";
const API = "/api/worklog-assistant";
const CALENDAR_API = `${API}/calendar`;
const DAYS_OFF_API = `${API}/days-off`;
const WORKLOGS_API = `${API}/worklogs`;

// ---- Dữ liệu giả của spec (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** Đồng hồ server mặc định: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";
/** Hôm nay + 366 ngày (D-1, `CALENDAR_MAX_AHEAD_DAYS`). */
const MAX_DATE = "2027-12-12";

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
const T_ADMIN = "e2e-pat-admin-0123456789abcdefGHIJ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" };
const J_ADMIN = { key: "JIRAUSER10199", name: "admin.jira-zq", displayName: "Admin Le (Jira)" };

/** Token, định danh Jira, tên hiển thị Jira: không bao giờ có trong response lịch hay HTML. */
const SECRETS = [T_MAI, T_AN, T_ADMIN, "0123456789abcdef", "JIRAUSER101", J_MAI.name, J_AN.name, J_ADMIN.name, J_MAI.displayName, J_AN.displayName, J_ADMIN.displayName];

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const ADMIN = "fake-user";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
const AN_AUTHOR = { key: J_AN.key, name: J_AN.name };
const ADMIN_AUTHOR = { key: J_ADMIN.key, name: J_ADMIN.name };

function wl(id: string, author: JiraWorklogSeed["author"], started: string, timeSpentSeconds: number): JiraWorklogSeed {
  return { id, author, started, timeSpentSeconds };
}
const pad2 = (n: number) => String(n).padStart(2, "0");

/** Summary của ticket (spec không đặt; chỉ để kiểm response lịch không lộ chúng, AC-14). */
const SUMMARY = { "CAL-1": "Lịch họp tuần với khách", "CAL-2": "Báo cáo tiến độ tháng", "CAL-3": "Chuẩn bị sprint mới", "OPS-7": "Log work chung" } as const;
const ISSUE_KEYS = Object.keys(SUMMARY);

/** DATA_CAL của spec (T_MAI, `jqlOffsetMinutes` mặc định). */
const DATA_CAL: JiraIssueSeed[] = [
  { key: "CAL-3", summary: SUMMARY["CAL-3"], worklogs: [wl("50001", MAI_AUTHOR, "2026-11-30T23:30:00.000+0700", 3600)] },
  {
    key: "CAL-1",
    summary: SUMMARY["CAL-1"],
    worklogs: [
      wl("50002", MAI_AUTHOR, "2026-12-01T09:00:00.000+0700", 25200),
      wl("50004", MAI_AUTHOR, "2026-12-05T10:00:00.000+0700", 7200),
      wl("50005", MAI_AUTHOR, "2026-12-07T09:00:00.000+0700", 14400),
      wl("50010", MAI_AUTHOR, "2026-12-10T09:00:00.000+0700", 27000),
      wl("50011", MAI_AUTHOR, "2026-12-11T09:00:00.000+0700", 10800),
      wl("50012", MAI_AUTHOR, "2026-12-12T00:30:00.000+0700", 1800),
    ],
  },
  {
    key: "CAL-2",
    summary: SUMMARY["CAL-2"],
    worklogs: [
      wl("50003", MAI_AUTHOR, "2026-12-02T09:00:00.000+0700", 25140),
      wl("50008", MAI_AUTHOR, "2026-12-08T09:00:00.000+0700", 14400),
      wl("50009", MAI_AUTHOR, "2026-12-08T23:30:00.000+0700", 10800),
    ],
  },
  {
    key: "OPS-7",
    summary: SUMMARY["OPS-7"],
    worklogs: [wl("50006", MAI_AUTHOR, "2026-12-07T14:00:00.000+0700", 14400), wl("50007", AN_AUTHOR, "2026-12-07T08:00:00.000+0700", 28800)],
  },
];

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const H1 = "Lịch worklog";
const CAL_LINK = "Xem lịch";
const TZ_NOTE = "Ngày tính theo giờ Việt Nam (UTC+7).";
const LOADING = "Đang đọc worklog từ Jira… Có thể mất tới 30 giây.";
const REFRESH = "Làm mới";
const REFRESHING = "Đang làm mới…";
const RETRY = "Thử lại";
const WEEK_FALLBACK = "Xem theo tuần";
const BACK_CURRENT = "Về tháng này";
const CONNECT_LINK = "Mở trang Kết nối Jira";
const NO_SHORT = "Không có ngày thiếu";
const FUTURE_NOTE = "Kỳ này chưa tới nên app không đọc Jira. Bạn vẫn đánh dấu nghỉ trước được.";
const NO_CALENDAR_LINE = "Chưa có lịch của kỳ này: app chỉ tính tổng khi đọc đủ worklog từ Jira.";
const LEGEND_RULE = "Ngày thiếu: ngày làm việc (Thứ Hai đến Thứ Sáu) đã qua có tổng dưới 7 giờ. Không tính thứ Bảy, Chủ Nhật, ngày nghỉ, hôm nay và ngày chưa tới.";
const WEEK_NOTE = "Tổng tuần chỉ cộng các ngày trong tháng đang xem.";
const INVALID = {
  title: "Kỳ không hợp lệ",
  body: "Tháng hoặc tuần trên địa chỉ trang sai dạng, không có thật hoặc nằm ngoài khoảng xem được: từ 01/01/2000 tới 12/12/2027.",
};
type ConnReason = "unset" | "not_connected" | "needs_reentry";
const NOTICE: Record<ConnReason, { title: string; body: string }> = {
  unset: { title: "Chưa đặt địa chỉ Jira", body: "Admin cần đặt địa chỉ Jira của công ty trước khi app đọc được worklog của bạn." },
  not_connected: { title: "Chưa kết nối Jira", body: "Kết nối Jira bằng Personal Access Token của chính bạn để xem lịch worklog." },
  needs_reentry: {
    title: "Cần nhập lại token Jira",
    body: "Token Jira đã lưu của bạn không dùng được nữa: có thể đã hết hạn, bị thu hồi, hoặc địa chỉ Jira đã đổi. Nhập lại token ở trang Kết nối Jira để xem lịch worklog.",
  },
};
/** Bảng câu lỗi của 090 (giữ nguyên ở 091), trừ `too_many_issues` (câu mới của 091). */
const ERR = {
  http429: { title: "Jira đang giới hạn số yêu cầu (429)", body: "Đợi ít phút rồi thử lại." },
  timeout: { title: "Không kết nối được tới Jira", body: "Jira phản hồi quá chậm, chưa đọc xong worklog trong 30 giây. Thử lại sau; nếu vẫn lỗi, báo admin." },
  tooManyIssues: {
    title: "Quá nhiều ticket để đọc",
    body: "Bạn có worklog trên hơn 50 ticket trong kỳ này (kể cả một ngày trước và sau), vượt giới hạn app đọc một lần. Báo admin.",
  },
};
const STATUS_LABEL: Record<string, string> = { short: "Thiếu", ok: "Đủ", day_off: "Nghỉ", today: "Hôm nay", weekend: "Cuối tuần" };
const WEEKDAY_NAME = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

// ---- Dựng trạng thái "Given" (như 090) ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: BROWSER_TZ });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}
async function seedJiraUrl(adminApi: APIRequestContext) {
  const res = await adminApi.fetch(`${API}/admin/jira`, { method: "PUT", headers: { "content-type": "application/json" }, data: { baseUrl: JIRA_URL } });
  expect(res.status(), "seed địa chỉ Jira").toBe(200);
}
async function seedMyself(harness: Harness) {
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.setJiraMyself({ token: T_AN, user: J_AN });
  await harness.setJiraMyself({ token: T_ADMIN, user: J_ADMIN });
}
async function connectViaApi(api: APIRequestContext, token: string) {
  const res = await api.fetch(`${API}/connection`, { method: "PUT", headers: { "content-type": "application/json" }, data: { token } });
  expect(res.status(), `seed kết nối: ${await res.text()}`).toBe(200);
}
async function memberIdOf(adminApi: APIRequestContext, username: string): Promise<number> {
  const res = await adminApi.get("/api/admin/members");
  expect(res.status()).toBe(200);
  const { members } = (await res.json()) as { members: Array<{ id: number; username: string }> };
  const m = members.find((x) => x.username === username);
  expect(m, `có tài khoản ${username}`).toBeTruthy();
  return m!.id;
}
/** Given chung: đồng hồ server, địa chỉ Jira, bảng `myself`, member mai (chỉ Worklog Assistant). `page` vẫn mang phiên admin. */
async function standard(harness: Harness, page: Page, clock: string = NOW) {
  await harness.setClock(clock);
  await seedJiraUrl(page.request);
  await seedMyself(harness);
  await createMember(harness, MAI, WORKLOG_ONLY);
}
/** `page` sang phiên mai, mai kết nối bằng T_MAI, dữ liệu DATA_CAL. */
async function asConnectedMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string, data: JiraIssueSeed[] = DATA_CAL) {
  await actAs(harness, context, baseURL, MAI);
  await connectViaApi(page.request, T_MAI);
  await harness.setJiraWorklogs({ token: T_MAI, issues: data });
}

// ---- API và response ----

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: Pick<APIResponse, "status" | "text"> | Response): Promise<Body> {
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json };
}
const pathOf = (url: string) => new URL(url).pathname;
const isCalendarGetReq = (r: Request) => r.method() === "GET" && pathOf(r.url()) === CALENDAR_API;
const isCalendarGet = (r: Response) => isCalendarGetReq(r.request());
const isWorklogsGet = (r: Response) => r.request().method() === "GET" && pathOf(r.url()) === WORKLOGS_API;
const isDayOffWrite = (r: Response) => ["PUT", "DELETE"].includes(r.request().method()) && pathOf(r.url()).startsWith(`${DAYS_OFF_API}/`);

/** Chạy `action` và trả response `GET /api/worklog-assistant/calendar` mà trang gửi do nó. */
async function calBy(page: Page, action: () => Promise<unknown>): Promise<Body> {
  const resP = page.waitForResponse(isCalendarGet, T20);
  await action();
  return bodyOf(await resP);
}
async function openCal(page: Page, query = ""): Promise<Body> {
  return calBy(page, () => page.goto(`${CAL_URL}${query}`));
}
async function dayOffBy(page: Page, action: () => Promise<unknown>): Promise<Body> {
  const resP = page.waitForResponse(isDayOffWrite, T10);
  await action();
  return bodyOf(await resP);
}
async function getCalendar(api: APIRequestContext, query = ""): Promise<Body> {
  return bodyOf(await api.get(`${CALENDAR_API}${query}`));
}
async function putDayOff(api: APIRequestContext, date: string, data?: unknown): Promise<Body> {
  const opts: Parameters<APIRequestContext["fetch"]>[1] = data === undefined ? { method: "PUT" } : { method: "PUT", headers: { "content-type": "application/json" }, data };
  return bodyOf(await api.fetch(`${DAYS_OFF_API}/${date}`, opts));
}
async function deleteDayOff(api: APIRequestContext, date: string): Promise<Body> {
  return bodyOf(await api.fetch(`${DAYS_OFF_API}/${date}`, { method: "DELETE" }));
}
/** Đếm mọi `GET /calendar` trang gửi từ lúc gọi (để khẳng định "không đọc lại"). */
function countCalendarGets(page: Page): { readonly n: number } {
  const box = { n: 0 };
  page.on("request", (r) => {
    if (isCalendarGetReq(r)) box.n += 1;
  });
  return box;
}
/** Một request đi sau mọi request mà thao tác trước có thể đã gây ra: chờ nó xong rồi mới đếm. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await fetch("/api/health");
  });
}
function expectNoSecrets(text: string, label: string) {
  for (const s of SECRETS) expect(text, `${label} chứa ${s}`).not.toContain(s);
}

/**
 * Giữ lần `GET /calendar` kế tiếp của trang ở trình duyệt tới khi gọi hàm trả về (để thấy trạng thái "đang đọc").
 * Request chỉ tới server (và Jira giả) sau khi thả.
 */
async function holdNextCalendarRead(page: Page): Promise<() => void> {
  let open!: () => void;
  const gate = new Promise<void>((r) => {
    open = r;
  });
  await page.route(
    (url) => url.pathname === CALENDAR_API,
    async (route) => {
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  return () => open();
}

// ---- Dữ liệu mong đợi ----

type CalStatus = "weekend" | "future" | "today" | "short" | "ok" | "day_off";
const utcDayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const isWeekend = (date: string) => [0, 6].includes(utcDayOf(date));
const ddmmyyyy = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
const dayName = (date: string) => `${WEEKDAY_NAME[utcDayOf(date)]}, ${ddmmyyyy(date)}`;
/** Như `formatWorklogDuration` của 090. */
function dur(seconds: number): string {
  const total = Math.floor(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0 && m === 0) return "0h";
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

interface CellWant {
  status: CalStatus;
  /** `null` = ngày tương lai (không có tổng). */
  seconds: number | null;
  dayOff?: boolean;
}
/** "Kết quả tháng 12/2026" của spec với DATA_CAL, đồng hồ mặc định, không ngày nghỉ. */
const DEC_PAST: Record<string, CellWant> = {
  "2026-12-01": { status: "ok", seconds: 25200 },
  "2026-12-02": { status: "short", seconds: 25140 },
  "2026-12-03": { status: "short", seconds: 0 },
  "2026-12-04": { status: "short", seconds: 0 },
  "2026-12-05": { status: "weekend", seconds: 7200 },
  "2026-12-06": { status: "weekend", seconds: 0 },
  "2026-12-07": { status: "ok", seconds: 28800 },
  "2026-12-08": { status: "ok", seconds: 25200 },
  "2026-12-09": { status: "short", seconds: 0 },
  "2026-12-10": { status: "ok", seconds: 27000 },
  "2026-12-11": { status: "today", seconds: 10800 },
};
function datesOfMonth(year: number, month: number): string[] {
  const n = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${year}-${pad2(month)}-${pad2(i + 1)}`);
}
const DEC_DATES = datesOfMonth(2026, 12);
function decWant(date: string): CellWant {
  return DEC_PAST[date] ?? { status: isWeekend(date) ? "weekend" : "future", seconds: null };
}

const cellOf = (page: Page, date: string) => page.locator(`[data-testid="worklog-calendar-day"][data-date="${date}"]`);
const calPage = (page: Page) => page.getByTestId("worklog-calendar");

/** Một ô ngày: trạng thái, tổng, nhãn, link, nút Nghỉ (mục UI "Ô"). */
async function expectCell(page: Page, date: string, want: CellWant) {
  const c = cellOf(page, date);
  const dayOff = want.dayOff ?? false;
  await expect(c, date).toHaveCount(1);
  await expect(c, date).toHaveAttribute("data-status", want.status);
  await expect(c, date).toHaveAttribute("data-day-off", String(dayOff));
  const total = c.getByTestId("worklog-calendar-day-total");
  if (want.seconds === null) {
    await expect(c, date).not.toHaveAttribute("data-seconds", /.*/);
    await expect(total, date).toHaveCount(0);
  } else {
    await expect(c, date).toHaveAttribute("data-seconds", String(want.seconds));
    await expect(total, date).toHaveText(dur(want.seconds));
  }
  // Nhãn hiện khi ngày ≤ hôm nay hoặc ngày là Nghỉ (GATE 2 làm rõ 3).
  const status = c.getByTestId("worklog-calendar-day-status");
  const label = want.seconds !== null || want.status === "day_off" ? STATUS_LABEL[want.status]! : null;
  if (label === null) await expect(status, date).toHaveCount(0);
  else await expect(status, date).toHaveText(label);
  // Ngày ≤ hôm nay (có tổng) là link tới trang ngày; ngày tương lai không link.
  const link = c.getByTestId("worklog-calendar-day-link");
  if (want.seconds === null) await expect(link, date).toHaveCount(0);
  else {
    await expect(link, date).toHaveAttribute("href", `${DAY_URL}?date=${date}`);
    await expect(link, date).toHaveAttribute("aria-label", `${dayName(date)}, ${dur(want.seconds)}, ${label}`);
  }
  // Nút Nghỉ ở mọi ngày làm việc, không ở T7/CN; anh em của link, không lồng trong link.
  const toggle = c.getByTestId("worklog-calendar-day-off-toggle");
  if (isWeekend(date)) await expect(toggle, date).toHaveCount(0);
  else {
    const text = dayOff ? "Bỏ nghỉ" : "Đánh dấu nghỉ";
    await expect(toggle, date).toHaveText(text);
    await expect(toggle, date).toHaveAttribute("aria-label", `${text}: ${dayName(date)}`);
    await expect(link.getByTestId("worklog-calendar-day-off-toggle"), date).toHaveCount(0);
  }
}
async function expectState(page: Page, state: string) {
  await expect(calPage(page)).toHaveAttribute("data-state", state, T20);
}
async function expectReady(page: Page, view: "month" | "week", from: string, to: string) {
  await expectState(page, "ready");
  await expect(calPage(page)).toHaveAttribute("data-view", view);
  await expect(calPage(page)).toHaveAttribute("data-from", from);
  await expect(calPage(page)).toHaveAttribute("data-to", to);
}
async function expectLabel(page: Page, label: string) {
  await expect(page.getByTestId("worklog-calendar-label")).toHaveText(label);
  await expect(page.getByRole("heading", { level: 2, name: label, exact: true })).toBeVisible();
}
async function expectTotal(page: Page, seconds: number) {
  const total = page.getByTestId("worklog-calendar-total");
  await expect(total).toHaveText(`Tổng: ${dur(seconds)}`);
  await expect(total).toHaveAttribute("data-seconds", String(seconds));
}
async function expectShortCount(page: Page, n: number) {
  const el = page.getByTestId("worklog-calendar-short-count");
  await expect(el).toHaveText(n === 0 ? NO_SHORT : `${n} ngày thiếu`);
  await expect(el).toHaveAttribute("data-count", String(n));
}
/** Không lưới, không tổng, không ô ngày (lỗi, Notice). */
async function expectNoCalendar(page: Page) {
  await expect(page.getByTestId("worklog-calendar-grid")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-day")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-total")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-short-count")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-week-total")).toHaveCount(0);
}
async function expectConnNotice(page: Page, reason: ConnReason) {
  await expectState(page, reason);
  const notice = page.getByTestId("worklog-calendar-notice");
  await expect(notice).toHaveAttribute("data-reason", reason);
  await expect(notice).toContainText(NOTICE[reason].title);
  await expect(notice).toContainText(NOTICE[reason].body);
  const link = page.getByTestId("worklog-calendar-connect-link");
  await expect(link).toHaveText(CONNECT_LINK);
  await expect(link).toHaveAttribute("href", HOME_URL);
  await expect(page.getByTestId("worklog-calendar-bar")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-error")).toHaveCount(0);
  await expectNoCalendar(page);
}
async function expectBrowserTz(page: Page) {
  expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(BROWSER_TZ);
}
const allToggles = (page: Page) => page.getByTestId("worklog-calendar-day-off-toggle");
/** Mọi nút Nghỉ đang hiện cùng vô hiệu (`true`) hoặc cùng bật (`false`). */
async function expectAllTogglesDisabled(page: Page, disabled: boolean) {
  await expect(allToggles(page).first()).toBeVisible();
  await expect
    .poll(() => allToggles(page).evaluateAll((els, want) => els.length > 0 && els.every((e) => (e as HTMLButtonElement).disabled === want), disabled), T10)
    .toBe(true);
}
async function expectBarDisabled(page: Page) {
  for (const id of ["view-month", "view-week", "prev", "next"]) await expect(page.getByTestId(`worklog-calendar-${id}`), id).toBeDisabled();
  // (192) Nút về kỳ hiện tại chỉ hiện khi bấm được.
  await expect(page.getByTestId("worklog-calendar-current")).toHaveCount(0);
}
/** Bấm nút Nghỉ / Bỏ nghỉ của ô và trả response PUT/DELETE. */
async function toggleDayOff(page: Page, date: string): Promise<Body> {
  return dayOffBy(page, () => cellOf(page, date).getByTestId("worklog-calendar-day-off-toggle").click());
}

const DTO_KEYS = ["days", "from", "maxDate", "read", "to", "today", "totalSeconds", "view", "weeks"];
const DAY_KEYS = ["baseStatus", "date", "dayOff", "status", "totalSeconds", "weekday"];
type CalendarDto = {
  view: string;
  from: string;
  to: string;
  today: string;
  maxDate: string;
  read: { readAt: string; readTime: string } | null;
  totalSeconds: number | null;
  weeks: Array<{ from: string; to: string; totalSeconds: number | null }>;
  days: Array<{ date: string; weekday: number; totalSeconds: number | null; dayOff: boolean; baseStatus: string; status: string }>;
};
function calendarDto(body: Body): CalendarDto {
  expect(body.status, body.text).toBe(200);
  expectNoSecrets(body.text, `GET ${CALENDAR_API}`);
  const dto = body.json as CalendarDto;
  expect(Object.keys(dto).sort(), "chỉ các trường của D-6").toEqual(DTO_KEYS);
  for (const d of dto.days) expect(Object.keys(d).sort(), `ngày ${d.date}: chỉ các trường của D-6`).toEqual(DAY_KEYS);
  return dto;
}

// ---------------------------------------------------------------------------

test("AC-1 Mở lịch tháng từ trang ngày", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  // Trang ngày của 090 có link "Xem lịch" ngoài h2 nhãn ngày.
  await calByDay(page);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "ready", T10);
  const link = page.getByTestId("worklog-day-calendar-link");
  await expect(link).toHaveText(CAL_LINK);
  await expect(link).toHaveAttribute("href", `${CAL_URL}?month=2026-12`);
  await expect(page.getByTestId("worklog-day-bar").getByTestId("worklog-day-calendar-link")).toHaveCount(1);
  await expect(page.getByTestId("worklog-day-label").getByTestId("worklog-day-calendar-link")).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(1);

  const res = await calBy(page, () => link.click());
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?month=2026-12$/, T10);
  await expectBrowserTz(page);
  await expect(page.getByRole("heading", { level: 1, name: H1 })).toBeVisible();
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectLabel(page, "Tháng 12/2026");
  await expect(page.getByTestId("worklog-calendar-view-month")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("worklog-calendar-view-week")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("group", { name: "Chế độ xem lịch" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Chọn kỳ xem lịch" })).toBeVisible();
  await expect(page.getByTestId("worklog-calendar-tz-note")).toHaveText(TZ_NOTE);
  const prev = page.getByTestId("worklog-calendar-prev");
  await expect(prev).toHaveText(/Tháng trước/);
  await expect(prev).toHaveAttribute("aria-label", "Tháng trước: Tháng 11/2026");
  await expect(page.getByTestId("worklog-calendar-next")).toHaveAttribute("aria-label", "Tháng sau: Tháng 1/2027");
  await expect(page.getByTestId("worklog-calendar-current")).toHaveCount(0);

  // (192) Nav: lịch có mục riêng và sáng ở trang lịch.
  await expect(page.getByTestId("nav-worklog-calendar")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-worklog-day")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-worklog-home")).not.toHaveAttribute("aria-current", "page");
  await expect
    .poll(
      () =>
        page
          .getByTestId("app-sidebar")
          .locator('[data-testid^="nav-worklog-"]')
          .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))),
      T10,
    )
    .toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules"]);

  // Lưới: 5 hàng tuần (cắt theo tháng), 31 ô ngày; 30/11 và 01–03/01 không phải ô ngày.
  const grid = page.getByTestId("worklog-calendar-grid");
  await expect(grid).toBeVisible();
  await expect(page.getByRole("table", { name: "Tháng 12/2026" })).toBeVisible();
  for (const name of ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật", "Tổng tuần"]) {
    await expect(page.getByRole("columnheader", { name, exact: true }), name).toBeVisible();
  }
  const weeks = page.getByTestId("worklog-calendar-week");
  await expect(weeks).toHaveCount(5);
  expect(await weeks.evaluateAll((els) => els.map((e) => e.getAttribute("data-from")))).toEqual(["2026-12-01", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  await expect(page.getByTestId("worklog-calendar-day")).toHaveCount(31);
  for (const out of ["2026-11-30", "2027-01-01", "2027-01-02", "2027-01-03"]) await expect(cellOf(page, out), out).toHaveCount(0);
  for (const date of DEC_DATES) await expectCell(page, date, decWant(date));
  await expect(allToggles(page)).toHaveCount(23);
  await expect(page.getByRole("link", { name: "Thứ Tư, 02/12/2026, 6h 59m, Thiếu", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Đánh dấu nghỉ: Thứ Năm, 03/12/2026", exact: true })).toBeVisible();

  // Tổng tuần: chỉ hai tuần đầu có tổng.
  const w1 = weeks.nth(0).getByTestId("worklog-calendar-week-total");
  await expect(w1).toHaveText("15h 59m");
  await expect(w1).toHaveAttribute("data-seconds", "57540");
  const w2 = weeks.nth(1).getByTestId("worklog-calendar-week-total");
  await expect(w2).toHaveText("25h 30m");
  await expect(w2).toHaveAttribute("data-seconds", "91800");
  for (const i of [2, 3, 4]) await expect(weeks.nth(i).getByTestId("worklog-calendar-week-total"), `tuần ${i}`).toHaveCount(0);

  // Tóm tắt. Worklog của an (07/12) và worklog 12/12 không được tính.
  await expectTotal(page, 149340);
  await expect(page.getByTestId("worklog-calendar-total")).toHaveText("Tổng: 41h 29m");
  await expectShortCount(page, 4);
  await expect(page.getByTestId("worklog-calendar-read-at")).toHaveText("Cập nhật lúc 10:00");
  await expect(page.getByTestId("worklog-calendar-refresh")).toHaveText(REFRESH);
  await expect(page.getByTestId("worklog-calendar-future-note")).toHaveCount(0);
  const legend = page.getByTestId("worklog-calendar-legend");
  await expect(legend).toContainText(LEGEND_RULE);
  await expect(page.getByRole("list", { name: "Chú giải trạng thái ngày" })).toBeVisible();
  await expect(page.getByTestId("worklog-calendar-week-note")).toHaveText(WEEK_NOTE);

  // Response mà trang nhận.
  const dto = calendarDto(res);
  expect(dto).toMatchObject({ view: "month", from: "2026-12-01", to: "2026-12-31", today: TODAY, maxDate: MAX_DATE, totalSeconds: 149340 });
  expect(dto.read).toMatchObject({ readTime: "10:00" });
  expect(typeof dto.read?.readAt).toBe("string");
  expect(dto.days).toHaveLength(31);
  expect(dto.weeks).toEqual([
    { from: "2026-12-01", to: "2026-12-06", totalSeconds: 57540 },
    { from: "2026-12-07", to: "2026-12-13", totalSeconds: 91800 },
    { from: "2026-12-14", to: "2026-12-20", totalSeconds: null },
    { from: "2026-12-21", to: "2026-12-27", totalSeconds: null },
    { from: "2026-12-28", to: "2026-12-31", totalSeconds: null },
  ]);
  dto.days.forEach((d, i) => {
    const date = DEC_DATES[i]!;
    const w = decWant(date);
    const weekday = utcDayOf(date) === 0 ? 7 : utcDayOf(date);
    expect(d, date).toEqual({ date, weekday, totalSeconds: w.seconds, dayOff: false, baseStatus: w.status, status: w.status });
  });
  expect(await harness.jiraWorklogReads()).toBe(2);
});

/** Mở trang ngày của 090 (hôm nay) và chờ lần đọc worklog của nó. */
async function calByDay(page: Page) {
  const resP = page.waitForResponse(isWorklogsGet, T10);
  await page.goto(DAY_URL);
  await resP;
}

test("AC-2 Luật ngày thiếu", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  const res = await openCal(page, "?month=2026-12");
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  // Đúng 7h là Đủ, 6h 59m là Thiếu.
  await expectCell(page, "2026-12-01", { status: "ok", seconds: 25200 });
  await expect(cellOf(page, "2026-12-01").getByTestId("worklog-calendar-day-status")).toHaveText("Đủ");
  await expectCell(page, "2026-12-02", { status: "short", seconds: 25140 });
  await expect(cellOf(page, "2026-12-02").getByTestId("worklog-calendar-day-total")).toHaveText("6h 59m");
  // T7/CN không bao giờ thiếu hay đủ.
  await expectCell(page, "2026-12-05", { status: "weekend", seconds: 7200 });
  await expect(cellOf(page, "2026-12-05").getByTestId("worklog-calendar-day-status")).toHaveText("Cuối tuần");
  await expectCell(page, "2026-12-06", { status: "weekend", seconds: 0 });
  // Worklog 23:30 kéo qua nửa đêm tính cả cho 08/12.
  await expectCell(page, "2026-12-08", { status: "ok", seconds: 25200 });
  await expect(cellOf(page, "2026-12-08").getByTestId("worklog-calendar-day-total")).toHaveText("7h");
  await expectCell(page, "2026-12-09", { status: "short", seconds: 0 });
  // Hôm nay không tính thiếu.
  await expectCell(page, "2026-12-11", { status: "today", seconds: 10800 });
  await expect(cellOf(page, "2026-12-11").getByTestId("worklog-calendar-day-status")).toHaveText("Hôm nay");

  const dto = calendarDto(res);
  const day = (date: string) => dto.days.find((d) => d.date === date);
  expect(day("2026-12-01")).toMatchObject({ baseStatus: "ok", status: "ok", totalSeconds: 25200 });
  expect(day("2026-12-02")).toMatchObject({ baseStatus: "short", status: "short", totalSeconds: 25140 });
  expect(day("2026-12-05")).toMatchObject({ weekday: 6, baseStatus: "weekend", status: "weekend", totalSeconds: 7200 });
  expect(day("2026-12-06")).toMatchObject({ weekday: 7, baseStatus: "weekend", status: "weekend", totalSeconds: 0 });
  expect(day("2026-12-11")).toMatchObject({ weekday: 5, baseStatus: "today", status: "today", totalSeconds: 10800 });
  expect(day("2026-12-12")).toEqual({ date: "2026-12-12", weekday: 6, totalSeconds: null, dayOff: false, baseStatus: "weekend", status: "weekend" });
  expect(day("2026-12-14")).toEqual({ date: "2026-12-14", weekday: 1, totalSeconds: null, dayOff: false, baseStatus: "future", status: "future" });
  expect(await harness.jiraWorklogReads()).toBe(1);
});

test("AC-3 Đánh dấu và bỏ đánh dấu ngày nghỉ", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await openCal(page, "?month=2026-12");
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectShortCount(page, 4);
  expect(await harness.jiraWorklogReads()).toBe(1);
  const gets = countCalendarGets(page);

  // Nghỉ 04/12.
  const marked = await toggleDayOff(page, "2026-12-04");
  expect(marked.status, marked.text).toBe(200);
  expect(marked.json).toEqual({ date: "2026-12-04", dayOff: true });
  await expectCell(page, "2026-12-04", { status: "day_off", seconds: 0, dayOff: true });
  await expect(page.getByRole("link", { name: "Thứ Sáu, 04/12/2026, 0h, Nghỉ", exact: true })).toBeVisible();
  await expectShortCount(page, 3);
  await expectTotal(page, 149340);
  await expect(page.getByTestId("worklog-calendar-week").nth(0).getByTestId("worklog-calendar-week-total")).toHaveAttribute("data-seconds", "57540");
  await expect(page.getByTestId("worklog-calendar-read-at")).toHaveText("Cập nhật lúc 10:00");
  await expect(page.getByTestId("worklog-calendar-day-off-error")).toHaveCount(0);
  await settle(page);
  expect(gets.n, "bấm Nghỉ không đọc lại lịch").toBe(0);
  expect(await harness.jiraWorklogReads()).toBe(1);

  // Tải lại: ngày nghỉ đã lưu.
  await calBy(page, () => page.reload());
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectCell(page, "2026-12-04", { status: "day_off", seconds: 0, dayOff: true });
  await expectShortCount(page, 3);
  expect(await harness.jiraWorklogReads()).toBe(2);
  const getsAfterReload = gets.n;

  // Bỏ nghỉ 04/12.
  const unmarked = await toggleDayOff(page, "2026-12-04");
  expect(unmarked.status, unmarked.text).toBe(200);
  expect(unmarked.json).toEqual({ date: "2026-12-04", dayOff: false });
  await expectCell(page, "2026-12-04", { status: "short", seconds: 0 });
  await expectShortCount(page, 4);
  await expectTotal(page, 149340);

  // Nghỉ thắng Đủ và Hôm nay; tổng giữ nguyên.
  expect((await toggleDayOff(page, "2026-12-01")).json).toEqual({ date: "2026-12-01", dayOff: true });
  await expectCell(page, "2026-12-01", { status: "day_off", seconds: 25200, dayOff: true });
  await expect(cellOf(page, "2026-12-01").getByTestId("worklog-calendar-day-total")).toHaveText("7h");
  expect((await toggleDayOff(page, TODAY)).json).toEqual({ date: TODAY, dayOff: true });
  await expectCell(page, TODAY, { status: "day_off", seconds: 10800, dayOff: true });
  await expectShortCount(page, 4);
  await expectTotal(page, 149340);
  await settle(page);
  expect(gets.n, "bỏ/đánh dấu nghỉ không đọc lại lịch").toBe(getsAfterReload);
  expect(await harness.jiraWorklogReads()).toBe(2);

  // T7/CN không có nút Nghỉ; API từ chối.
  await expect(cellOf(page, "2026-12-05").getByTestId("worklog-calendar-day-off-toggle")).toHaveCount(0);
  await expect(cellOf(page, "2026-12-06").getByTestId("worklog-calendar-day-off-toggle")).toHaveCount(0);
  const weekend = await putDayOff(page.request, "2026-12-05");
  expect(weekend.status, weekend.text).toBe(400);
  expect(weekend.json).toEqual({ error: "not_a_workday" });
  const weekendDel = await deleteDayOff(page.request, "2026-12-06");
  expect(weekendDel.status, weekendDel.text).toBe(400);
  expect(weekendDel.json).toEqual({ error: "not_a_workday" });

  // Idempotent: PUT hai lần, DELETE ngày chưa nghỉ; thân `{}` cũng được.
  for (const r of [await putDayOff(page.request, "2026-12-07"), await putDayOff(page.request, "2026-12-07", {})]) {
    expect(r.status, r.text).toBe(200);
    expect(r.json).toEqual({ date: "2026-12-07", dayOff: true });
  }
  const notOff = await deleteDayOff(page.request, "2026-12-09");
  expect(notOff.status, notOff.text).toBe(200);
  expect(notOff.json).toEqual({ date: "2026-12-09", dayOff: false });

  // Tải lại: 01/12, 07/12, 11/12 nghỉ; 04/12, 09/12 thiếu.
  const again = calendarDto(await calBy(page, () => page.reload()));
  await expectCell(page, "2026-12-01", { status: "day_off", seconds: 25200, dayOff: true });
  await expectCell(page, "2026-12-04", { status: "short", seconds: 0 });
  await expectCell(page, "2026-12-07", { status: "day_off", seconds: 28800, dayOff: true });
  await expectCell(page, "2026-12-09", { status: "short", seconds: 0 });
  await expectCell(page, TODAY, { status: "day_off", seconds: 10800, dayOff: true });
  await expectShortCount(page, 4);
  expect(again.days.find((d) => d.date === "2026-12-01")).toMatchObject({ dayOff: true, baseStatus: "ok", status: "day_off" });
  expect(again.days.find((d) => d.date === TODAY)).toMatchObject({ dayOff: true, baseStatus: "today", status: "day_off" });
  expect(await harness.jiraWorklogReads()).toBe(3);
});

test("AC-4 Ngày nghỉ là của từng người", async ({ page, context, baseURL, browser, harness }) => {
  await standard(harness, page);
  await createMember(harness, AN, WORKLOG_ONLY);
  const anId = await memberIdOf(page.request, AN);
  await harness.setJiraWorklogs({ token: T_AN, issues: [] });

  const an = await pageAs(browser, harness, baseURL!, AN);
  await connectViaApi(an.page.request, T_AN);
  const anMark = await putDayOff(an.page.request, "2026-12-03");
  expect(anMark.status, anMark.text).toBe(200);
  expect(anMark.json).toEqual({ date: "2026-12-03", dayOff: true });

  await asConnectedMai(harness, page, context, baseURL!);
  await openCal(page, "?month=2026-12");
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectCell(page, "2026-12-03", { status: "short", seconds: 0 });
  await expectShortCount(page, 4);

  // Không nhận định danh người được sửa.
  const byId = await putDayOff(page.request, "2026-12-03", { userId: anId });
  expect(byId.status, byId.text).toBe(400);
  expect(byId.json).toEqual({ error: "invalid_input" });

  // Ngày nghỉ của an không đổi; của mai vẫn không có.
  const anCal = calendarDto(await getCalendar(an.page.request, "?month=2026-12"));
  expect(anCal.days.find((d) => d.date === "2026-12-03")).toMatchObject({ dayOff: true, status: "day_off" });
  expect(anCal.days.filter((d) => d.dayOff).map((d) => d.date)).toEqual(["2026-12-03"]);
  const maiCal = calendarDto(await getCalendar(page.request, "?month=2026-12"));
  expect(maiCal.days.filter((d) => d.dayOff)).toEqual([]);
  await an.ctx.close();
});

test("AC-5 Bấm một ngày mở trang ngày của 090", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await openCal(page, "?month=2026-12");
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expect(cellOf(page, "2026-12-12").getByRole("link")).toHaveCount(0);
  await expect(cellOf(page, "2026-12-14").getByRole("link")).toHaveCount(0);

  const resP = page.waitForResponse(isWorklogsGet, T10);
  await page.getByRole("link", { name: "Thứ Hai, 07/12/2026, 8h, Đủ", exact: true }).click();
  const res = await bodyOf(await resP);
  await expect(page).toHaveURL(/\/worklog-assistant\/day\?date=2026-12-07$/, T10);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-date", "2026-12-07");
  await expect(page.getByTestId("worklog-day-total")).toHaveText("8h đã log");
  const rows = page.getByTestId("worklog-day-row");
  await expect(rows).toHaveCount(2);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-worklog-id")))).toEqual(["50005", "50006"]);
  expect(res.json).toMatchObject({ date: "2026-12-07", totalSeconds: 28800 });
  // Link "Xem lịch" của trang ngày về tháng của ngày đang xem.
  await expect(page.getByTestId("worklog-day-calendar-link")).toHaveAttribute("href", `${CAL_URL}?month=2026-12`);
  expect(await harness.jiraWorklogReads()).toBe(2);
});

test("AC-6 Chuyển tháng, tháng tương lai, đánh dấu nghỉ trước", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await openCal(page, "?month=2026-12");
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  expect(await harness.jiraWorklogReads()).toBe(1);

  // Tháng trước: tháng 11/2026 đã qua, 21 ngày làm việc đều thiếu.
  const nov = calendarDto(await calBy(page, () => page.getByTestId("worklog-calendar-prev").click()));
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?month=2026-11$/, T10);
  await expectReady(page, "month", "2026-11-01", "2026-11-30");
  await expectLabel(page, "Tháng 11/2026");
  await expectCell(page, "2026-11-30", { status: "short", seconds: 3600 });
  await expect(cellOf(page, "2026-11-30").getByTestId("worklog-calendar-day-total")).toHaveText("1h");
  const novDates = datesOfMonth(2026, 11);
  for (const date of novDates) await expectCell(page, date, date === "2026-11-30" ? { status: "short", seconds: 3600 } : { status: isWeekend(date) ? "weekend" : "short", seconds: 0 });
  expect(novDates.filter((d) => !isWeekend(d))).toHaveLength(21);
  await expectTotal(page, 3600);
  await expectShortCount(page, 21);
  await expect(page.getByTestId("worklog-calendar-current")).toBeEnabled();
  expect(nov).toMatchObject({ view: "month", from: "2026-11-01", to: "2026-11-30", today: TODAY, totalSeconds: 3600 });
  expect(await harness.jiraWorklogReads()).toBe(2);

  // Tháng sau hai lần: 12/2026 (đọc), rồi 1/2027 (toàn tương lai, không đọc Jira).
  await calBy(page, () => page.getByTestId("worklog-calendar-next").click());
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?month=2026-12$/, T10);
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  expect(await harness.jiraWorklogReads()).toBe(3);
  const jan = calendarDto(await calBy(page, () => page.getByTestId("worklog-calendar-next").click()));
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?month=2027-01$/, T10);
  await expectReady(page, "month", "2027-01-01", "2027-01-31");
  await expectLabel(page, "Tháng 1/2027");
  await expect(page.getByTestId("worklog-calendar-prev")).toHaveAttribute("aria-label", "Tháng trước: Tháng 12/2026");
  for (const date of datesOfMonth(2027, 1)) await expectCell(page, date, { status: isWeekend(date) ? "weekend" : "future", seconds: null });
  await expect(page.getByTestId("worklog-calendar-day-total")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-day-link")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-future-note")).toHaveText(FUTURE_NOTE);
  for (const id of ["total", "short-count", "read-at", "refresh", "week-total"]) await expect(page.getByTestId(`worklog-calendar-${id}`), id).toHaveCount(0);
  expect(jan).toMatchObject({ view: "month", from: "2027-01-01", to: "2027-01-31", today: TODAY, maxDate: MAX_DATE, read: null, totalSeconds: null });
  expect(jan.weeks.every((w) => w.totalSeconds === null)).toBe(true);
  expect(await harness.jiraWorklogReads()).toBe(3);

  // Nghỉ trước 04/01/2027 (Thứ Hai).
  const gets = countCalendarGets(page);
  const marked = await toggleDayOff(page, "2027-01-04");
  expect(marked.json).toEqual({ date: "2027-01-04", dayOff: true });
  await expectCell(page, "2027-01-04", { status: "day_off", seconds: null, dayOff: true });
  await expect(cellOf(page, "2027-01-04").getByTestId("worklog-calendar-day-status")).toHaveText("Nghỉ");
  await settle(page);
  expect(gets.n).toBe(0);
  await calBy(page, () => page.reload());
  await expectReady(page, "month", "2027-01-01", "2027-01-31");
  await expectCell(page, "2027-01-04", { status: "day_off", seconds: null, dayOff: true });
  expect(await harness.jiraWorklogReads()).toBe(3);

  // Tháng này: bỏ tham số.
  await calBy(page, () => page.getByTestId("worklog-calendar-current").click());
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar$/, T10);
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectLabel(page, "Tháng 12/2026");
  await expect(page.getByTestId("worklog-calendar-current")).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(4);

  // Tháng chứa maxDate xem được; Tháng sau vô hiệu ở đó.
  await openCal(page, "?month=2027-12");
  await expectReady(page, "month", "2027-12-01", "2027-12-31");
  await expectLabel(page, "Tháng 12/2027");
  await expect(page.getByTestId("worklog-calendar-next")).toBeDisabled();
  await expect(page.getByTestId("worklog-calendar-next")).not.toHaveAttribute("aria-label", /.*/);
  await expect(page.getByTestId("worklog-calendar-prev")).toBeEnabled();
  await expect(page.getByTestId("worklog-calendar-current")).toBeEnabled();
  expect(await harness.jiraWorklogReads()).toBe(4);
});

test("AC-7 Xem theo tuần", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await openCal(page, "?month=2026-12");
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  expect(await harness.jiraWorklogReads()).toBe(1);

  // Tháng → Tuần: tuần chứa hôm nay.
  const week = calendarDto(await calBy(page, () => page.getByTestId("worklog-calendar-view-week").click()));
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?week=2026-12-11$/, T10);
  await expectReady(page, "week", "2026-12-07", "2026-12-13");
  await expect(page.getByTestId("worklog-calendar-view-week")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("worklog-calendar-view-month")).toHaveAttribute("aria-pressed", "false");
  await expectLabel(page, "07/12 – 13/12/2026");
  await expect(page.getByTestId("worklog-calendar-prev")).toHaveText(/Tuần trước/);
  await expect(page.getByTestId("worklog-calendar-prev")).toHaveAttribute("aria-label", "Tuần trước: 30/11 – 06/12/2026");
  await expect(page.getByTestId("worklog-calendar-next")).toHaveAttribute("aria-label", "Tuần sau: 14/12 – 20/12/2026");
  await expect(page.getByTestId("worklog-calendar-current")).toHaveCount(0);
  await expect(page.getByTestId("worklog-calendar-week")).toHaveCount(1);
  await expect(page.getByTestId("worklog-calendar-day")).toHaveCount(7);
  for (const date of ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]) await expectCell(page, date, decWant(date));
  await expectTotal(page, 91800);
  await expect(page.getByTestId("worklog-calendar-total")).toHaveText("Tổng: 25h 30m");
  await expectShortCount(page, 1);
  await expect(page.getByTestId("worklog-calendar-week-total")).toHaveAttribute("data-seconds", "91800");
  await expect(page.getByTestId("worklog-calendar-week-note")).toHaveCount(0);
  expect(week).toMatchObject({ view: "week", from: "2026-12-07", to: "2026-12-13", today: TODAY, totalSeconds: 91800 });
  expect(week.days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  expect(await harness.jiraWorklogReads()).toBe(2);

  // Tuần trước: vắt tháng, 30/11 là ô ngày của tuần.
  await calBy(page, () => page.getByTestId("worklog-calendar-prev").click());
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?week=\d{4}-\d{2}-\d{2}$/, T10);
  await expectReady(page, "week", "2026-11-30", "2026-12-06");
  await expectLabel(page, "30/11 – 06/12/2026");
  await expectCell(page, "2026-11-30", { status: "short", seconds: 3600 });
  for (const date of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]) await expectCell(page, date, decWant(date));
  await expectTotal(page, 61140);
  await expect(page.getByTestId("worklog-calendar-total")).toHaveText("Tổng: 16h 59m");
  await expectShortCount(page, 4);
  await expect(page.getByTestId("worklog-calendar-current")).toBeEnabled();
  expect(await harness.jiraWorklogReads()).toBe(3);

  const api = calendarDto(await getCalendar(page.request, "?week=2026-12-03"));
  expect(api).toMatchObject({ view: "week", from: "2026-11-30", to: "2026-12-06", totalSeconds: 61140 });
  expect(await harness.jiraWorklogReads()).toBe(4);

  // Tuần → Tháng: tuần đã qua, ngày neo là 06/12.
  await calBy(page, () => page.getByTestId("worklog-calendar-view-month").click());
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?month=2026-12$/, T10);
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectLabel(page, "Tháng 12/2026");
  expect(await harness.jiraWorklogReads()).toBe(5);

  // Tuần vắt năm.
  await openCal(page, "?week=2026-12-31");
  await expectReady(page, "week", "2026-12-28", "2027-01-03");
  await expectLabel(page, "28/12/2026 – 03/01/2027");
  await expect(page.getByTestId("worklog-calendar-day")).toHaveCount(7);
  expect(await harness.jiraWorklogReads()).toBe(5);
});

test("AC-8 Tháng quá nhiều ticket → đường thoát theo tuần", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  // 51 ticket, mỗi ticket một worklog 1h của mai: BIG-1…BIG-30 rải 01–04/12, BIG-31…BIG-51 rải 07–11/12.
  const big: JiraIssueSeed[] = Array.from({ length: 51 }, (_, i) => {
    const day = i < 30 ? 1 + (i % 4) : 7 + ((i - 30) % 5);
    return { key: `BIG-${i + 1}`, worklogs: [wl(String(60001 + i), MAI_AUTHOR, `2026-12-${pad2(day)}T${pad2(8 + (i % 9))}:00:00.000+0700`, 3600)] };
  });
  await asConnectedMai(harness, page, context, baseURL!, big);

  const res = await openCal(page, "?month=2026-12");
  expect(res.status, res.text).toBe(422);
  expect(res.json).toEqual({ error: "jira_read_failed", read: { kind: "too_many_issues" }, today: TODAY, maxDate: MAX_DATE });
  expectNoSecrets(res.text, "422 too_many_issues");
  await expectState(page, "error");
  await expect(calPage(page)).toHaveAttribute("data-view", "month");
  await expect(calPage(page)).not.toHaveAttribute("data-from", /.*/);
  await expectLabel(page, "Tháng 12/2026");
  const err = page.getByTestId("worklog-calendar-error");
  await expect(err).toHaveAttribute("data-kind", "too_many_issues");
  await expect(err).toHaveAttribute("role", "alert");
  await expect(err).toContainText(ERR.tooManyIssues.title);
  await expect(err).toContainText(ERR.tooManyIssues.body);
  await expect(err).toContainText(NO_CALENDAR_LINE);
  await expect(page.getByTestId("worklog-calendar-retry")).toHaveText(RETRY);
  const fallback = page.getByTestId("worklog-calendar-week-fallback");
  await expect(fallback).toHaveText(WEEK_FALLBACK);
  await expect(fallback).toHaveAttribute("href", `${CAL_URL}?week=${TODAY}`);
  await expectNoCalendar(page);
  expect(await harness.jiraWorklogReads()).toBe(1);

  const week = calendarDto(await calBy(page, () => fallback.click()));
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?week=2026-12-11$/, T10);
  await expectReady(page, "week", "2026-12-07", "2026-12-13");
  await expect(page.getByTestId("worklog-calendar-view-week")).toHaveAttribute("aria-pressed", "true");
  await expectTotal(page, 75600);
  await expect(page.getByTestId("worklog-calendar-total")).toHaveText("Tổng: 21h");
  await expect(page.getByTestId("worklog-calendar-error")).toHaveCount(0);
  expect(week.totalSeconds).toBe(75600);
  expect(await harness.jiraWorklogReads()).toBe(2);
});

test("AC-9 Lỗi đọc Jira không bao giờ cho lịch một phần", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  // 429.
  await harness.setJiraWorklogs({ token: T_MAI, status: 429 });
  const r429 = await openCal(page, "?month=2026-12");
  expect(r429.status, r429.text).toBe(422);
  expect(r429.json).toEqual({ error: "jira_read_failed", read: { kind: "http", status: 429 }, today: TODAY, maxDate: MAX_DATE });
  await expectState(page, "error");
  const err = page.getByTestId("worklog-calendar-error");
  await expect(err).toHaveAttribute("data-kind", "http");
  await expect(err).toHaveAttribute("data-status", "429");
  await expect(err).not.toHaveAttribute("data-reason", /.*/);
  await expect(err).toContainText(ERR.http429.title);
  await expect(err).toContainText(ERR.http429.body);
  await expect(err).toContainText(NO_CALENDAR_LINE);
  await expect(page.getByTestId("worklog-calendar-week-fallback")).toHaveCount(0);
  await expectNoCalendar(page);
  expect(await harness.jiraWorklogReads()).toBe(1);
  const again = await calBy(page, () => page.getByTestId("worklog-calendar-retry").click());
  expect(again.status).toBe(422);
  await expectState(page, "error");
  await expectNoCalendar(page);
  expect(await harness.jiraWorklogReads()).toBe(2);

  // Timeout: có "Xem theo tuần" ở chế độ Tháng.
  await harness.setJiraWorklogs({ token: T_MAI, unreachable: "timeout" });
  const rTimeout = await calBy(page, () => page.getByTestId("worklog-calendar-retry").click());
  expect(rTimeout.json).toEqual({ error: "jira_read_failed", read: { kind: "unreachable", reason: "timeout" }, today: TODAY, maxDate: MAX_DATE });
  await expect(err).toHaveAttribute("data-kind", "unreachable");
  await expect(err).toHaveAttribute("data-reason", "timeout");
  await expect(err).not.toHaveAttribute("data-status", /.*/);
  await expect(err).toContainText(ERR.timeout.title);
  await expect(err).toContainText(ERR.timeout.body);
  await expect(page.getByTestId("worklog-calendar-week-fallback")).toHaveAttribute("href", `${CAL_URL}?week=${TODAY}`);
  await expectNoCalendar(page);
  expect(await harness.jiraWorklogReads()).toBe(3);

  // Timeout ở chế độ Tuần: chỉ Thử lại.
  await calBy(page, () => page.getByTestId("worklog-calendar-week-fallback").click());
  await expectState(page, "error");
  await expect(calPage(page)).toHaveAttribute("data-view", "week");
  await expect(page.getByTestId("worklog-calendar-retry")).toHaveText(RETRY);
  await expect(page.getByTestId("worklog-calendar-week-fallback")).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(4);

  // 401: thành cần nhập lại; lần mở sau 409, không gọi Jira.
  await harness.setJiraWorklogs({ token: T_MAI, status: 401 });
  const r401 = await openCal(page, "?month=2026-12");
  expect(r401.status, r401.text).toBe(422);
  expect(r401.json).toEqual({ error: "jira_read_failed", read: { kind: "unauthorized" }, today: TODAY, maxDate: MAX_DATE });
  expectNoSecrets(r401.text, "422 unauthorized");
  await expectConnNotice(page, "needs_reentry");
  expect(await harness.jiraWorklogReads()).toBe(5);
  const next = await openCal(page, "?month=2026-12");
  expect(next.status, next.text).toBe(409);
  expect(next.json).toEqual({ error: "needs_reentry" });
  await expectConnNotice(page, "needs_reentry");
  expect(await harness.jiraWorklogReads()).toBe(5);
});

test("AC-10 Chưa đặt địa chỉ / chưa kết nối / cần nhập lại", async ({ page, context, baseURL, browser, harness }) => {
  await harness.setClock(NOW);
  await seedMyself(harness);
  await createMember(harness, MAI, WORKLOG_ONLY);
  await actAs(harness, context, baseURL!, MAI);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_CAL });

  async function check(reason: ConnReason, error: string) {
    for (const q of ["", "?month=2027-01"]) {
      const res = await openCal(page, q);
      expect(res.status, `${reason} ${q}: ${res.text}`).toBe(409);
      expect(res.json, `${reason} ${q}`).toEqual({ error });
      await expectConnNotice(page, reason);
      const api = await getCalendar(page.request, q);
      expect(api.status, `${reason} ${q}`).toBe(409);
      expect(api.json).toEqual({ error });
    }
  }

  await check("unset", "jira_url_not_set");

  const admin = await pageAs(browser, harness, baseURL!, ADMIN);
  await seedJiraUrl(admin.page.request);
  await admin.ctx.close();
  await check("not_connected", "not_connected");
  await page.getByTestId("worklog-calendar-connect-link").click();
  await expect(page).toHaveURL(/\/worklog-assistant$/, T10);
  await expect(page.getByTestId("worklog-home")).toBeVisible(T10);

  // Token đã lưu không dùng được nữa (như 090 AC-8: khoá chủ mất).
  await connectViaApi(page.request, T_MAI);
  await harness.setAiMasterKey("lost");
  await check("needs_reentry", "needs_reentry");

  expect(await harness.jiraWorklogReads()).toBe(0);
});

test("AC-11 Kỳ không hợp lệ", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  for (const q of ["?month=2026-13", "?month=1999-12", "?month=2028-01", "?week=2026-02-30", "?week=2000-01-01"]) {
    const res = await openCal(page, q);
    expect(res.status, `${q}: ${res.text}`).toBe(400);
    expect(res.json, q).toEqual({ error: "invalid_period", today: TODAY, maxDate: MAX_DATE });
    await expectState(page, "invalid_period");
    await expect(calPage(page), q).toHaveAttribute("data-view", q.startsWith("?week") ? "week" : "month");
    await expect(page).toHaveURL(new RegExp(`/worklog-assistant/calendar\\${q}$`));
    const notice = page.getByTestId("worklog-calendar-invalid");
    await expect(notice, q).toContainText(INVALID.title);
    await expect(notice, q).toContainText(INVALID.body);
    const back = page.getByTestId("worklog-calendar-back-current");
    await expect(back, q).toHaveText(BACK_CURRENT);
    await expect(back, q).toHaveAttribute("href", CAL_URL);
    await expect(page.getByTestId("worklog-calendar-bar"), q).toHaveCount(0);
    await expectNoCalendar(page);

    const api = await getCalendar(page.request, q);
    expect(api.status, q).toBe(400);
    expect(api.json, q).toEqual({ error: "invalid_period", today: TODAY, maxDate: MAX_DATE });
  }
  expect(await harness.jiraWorklogReads()).toBe(0);

  for (const q of ["?month=2026-12&week=2026-12-07", "?month=2026-12&month=2026-11", "?userId=1", "?month=2026-12&userId=1"]) {
    const api = await getCalendar(page.request, q);
    expect(api.status, `${q}: ${api.text}`).toBe(400);
    expect(api.json, q).toEqual({ error: "invalid_input" });
  }
  for (const date of ["2027-12-13", "1999-12-31", "2026-02-30"]) {
    for (const r of [await putDayOff(page.request, date), await deleteDayOff(page.request, date)]) {
      expect(r.status, `${date}: ${r.text}`).toBe(400);
      expect(r.json, date).toEqual({ error: "invalid_date", today: TODAY, maxDate: MAX_DATE });
    }
  }
  const badBody = await putDayOff(page.request, "2026-12-03", { note: "phép" });
  expect(badBody.status, badBody.text).toBe(400);
  expect(badBody.json).toEqual({ error: "invalid_input" });
  // Biên còn nhận: maxDate là Chủ Nhật nên ngày làm việc cuối là 10/12/2027.
  const lastOk = await putDayOff(page.request, "2027-12-10");
  expect(lastOk.status, lastOk.text).toBe(200);
  expect(lastOk.json).toEqual({ date: "2027-12-10", dayOff: true });
  expect(await harness.jiraWorklogReads()).toBe(0);

  // "Về tháng này".
  await calBy(page, () => page.getByTestId("worklog-calendar-back-current").click());
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar$/, T10);
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  expect(await harness.jiraWorklogReads()).toBe(1);
});

test("AC-12 Đọc Jira đúng một lần mỗi lần cần", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  // Mở trang: đang đọc → mọi nút kỳ, chế độ vô hiệu; không lưới.
  let release = await holdNextCalendarRead(page);
  let resP = page.waitForResponse(isCalendarGet, T20);
  await page.goto(CAL_URL);
  await expectState(page, "loading");
  const loading = page.getByTestId("worklog-calendar-loading");
  await expect(loading).toHaveText(LOADING);
  await expect(loading).toHaveAttribute("role", "status");
  await expect(loading).toHaveAttribute("aria-busy", "true");
  await expectBarDisabled(page);
  await expect(page.getByTestId("worklog-calendar-label")).toHaveText("Tháng này");
  await expectNoCalendar(page);
  release();
  await resP;
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectAllTogglesDisabled(page, false);
  expect(await harness.jiraWorklogReads()).toBe(1);

  // Làm mới: giữ lưới cũ, nút "Đang làm mới…", thanh kỳ và mọi nút Nghỉ vô hiệu.
  await harness.setJiraWorklogs({ token: T_MAI, issues: [...DATA_CAL, { key: "CAL-9", worklogs: [wl("50099", MAI_AUTHOR, "2026-12-09T09:00:00.000+0700", 25200)] }] });
  await harness.setClock("2026-12-11T04:15:00Z");
  release = await holdNextCalendarRead(page);
  resP = page.waitForResponse(isCalendarGet, T20);
  await page.getByTestId("worklog-calendar-refresh").click();
  const refresh = page.getByTestId("worklog-calendar-refresh");
  await expect(refresh).toHaveText(REFRESHING);
  await expect(refresh).toBeDisabled();
  await expect(refresh).toHaveAttribute("aria-busy", "true");
  await expectState(page, "ready");
  await expect(page.getByTestId("worklog-calendar-grid")).toBeVisible();
  await expect(page.getByTestId("worklog-calendar-day")).toHaveCount(31);
  await expectTotal(page, 149340);
  await expectShortCount(page, 4);
  await expect(page.getByTestId("worklog-calendar-read-at")).toHaveText("Cập nhật lúc 10:00");
  await expectBarDisabled(page);
  await expectAllTogglesDisabled(page, true);
  release();
  await resP;
  await expect(refresh).toHaveText(REFRESH);
  await expectCell(page, "2026-12-09", { status: "ok", seconds: 25200 });
  await expectTotal(page, 174540);
  await expectShortCount(page, 3);
  await expect(page.getByTestId("worklog-calendar-read-at")).toHaveText("Cập nhật lúc 11:15");
  await expectAllTogglesDisabled(page, false);
  expect(await harness.jiraWorklogReads()).toBe(2);

  // Đổi kỳ, đổi chế độ: mỗi lần đúng một lần đọc.
  await calBy(page, () => page.getByTestId("worklog-calendar-prev").click());
  await expectReady(page, "month", "2026-11-01", "2026-11-30");
  expect(await harness.jiraWorklogReads()).toBe(3);
  await calBy(page, () => page.getByTestId("worklog-calendar-current").click());
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  expect(await harness.jiraWorklogReads()).toBe(4);
  await calBy(page, () => page.getByTestId("worklog-calendar-view-week").click());
  await expectReady(page, "week", "2026-12-07", "2026-12-13");
  expect(await harness.jiraWorklogReads()).toBe(5);
  await calBy(page, () => page.getByTestId("worklog-calendar-view-month").click());
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  expect(await harness.jiraWorklogReads()).toBe(6);

  // Thử lại: đúng một lần đọc.
  await harness.setJiraWorklogs({ token: T_MAI, status: 503 });
  await calBy(page, () => page.getByTestId("worklog-calendar-refresh").click());
  await expectState(page, "error");
  await expectNoCalendar(page);
  expect(await harness.jiraWorklogReads()).toBe(7);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_CAL });
  await calBy(page, () => page.getByTestId("worklog-calendar-retry").click());
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectTotal(page, 149340);
  expect(await harness.jiraWorklogReads()).toBe(8);

  // Đang lưu một ngày: chỉ nút đó vô hiệu.
  const gets = countCalendarGets(page);
  let seenSaving!: () => void;
  const savingSeen = new Promise<void>((r) => {
    seenSaving = r;
  });
  await page.route(
    (url) => url.pathname === `${DAYS_OFF_API}/2026-12-03`,
    async (route) => {
      await savingSeen;
      await route.continue();
    },
    { times: 1 },
  );
  const saveP = page.waitForResponse(isDayOffWrite, T10);
  const t03 = cellOf(page, "2026-12-03").getByTestId("worklog-calendar-day-off-toggle");
  await t03.click();
  await expect(t03).toBeDisabled();
  await expect(t03).toHaveAttribute("aria-busy", "true");
  await expect(t03).toHaveText("Đánh dấu nghỉ");
  await expect(cellOf(page, "2026-12-04").getByTestId("worklog-calendar-day-off-toggle")).toBeEnabled();
  seenSaving();
  await saveP;
  await expectCell(page, "2026-12-03", { status: "day_off", seconds: 0, dayOff: true });
  await toggleDayOff(page, "2026-12-03");
  await expectCell(page, "2026-12-03", { status: "short", seconds: 0 });

  // Focus lại cửa sổ: không đọc.
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  // Luồng đẩy 052 mất rồi nối lại: không đọc.
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === MAI), T20).toBe(true);
  await harness.dropPushConnections();
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === MAI), T20).toBe(true);
  await settle(page);
  expect(gets.n, "không đọc lại lịch khi focus, lưu ngày nghỉ hay nối lại luồng đẩy").toBe(0);
  await expectTotal(page, 149340);
  expect(await harness.jiraWorklogReads()).toBe(8);
});

test("AC-13 \"Hôm nay\" và tháng hiện tại theo giờ VN của server", async ({ page, context, baseURL, harness }) => {
  // 00:30 ngày 01/12/2026 giờ VN = 09:30 ngày 30/11 ở Los Angeles.
  await standard(harness, page, "2026-11-30T17:30:00Z");
  await asConnectedMai(harness, page, context, baseURL!);

  const res = await openCal(page);
  await expectBrowserTz(page);
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar$/);
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expectLabel(page, "Tháng 12/2026");
  await expect(page.getByTestId("worklog-calendar-current")).toHaveCount(0);
  await expectCell(page, "2026-12-01", { status: "today", seconds: 25200 });
  await expect(cellOf(page, "2026-12-01").getByTestId("worklog-calendar-day-status")).toHaveText("Hôm nay");
  for (const date of DEC_DATES.slice(1)) await expectCell(page, date, { status: isWeekend(date) ? "weekend" : "future", seconds: null });
  await expectTotal(page, 25200);
  await expectShortCount(page, 0);
  await expect(page.getByTestId("worklog-calendar-read-at")).toHaveText("Cập nhật lúc 00:30");
  const dto = calendarDto(res);
  expect(dto).toMatchObject({ view: "month", from: "2026-12-01", to: "2026-12-31", today: "2026-12-01", maxDate: "2027-12-02", totalSeconds: 25200 });
  expect(dto.read).toMatchObject({ readTime: "00:30" });
  const api = calendarDto(await getCalendar(page.request));
  expect(api.today).toBe("2026-12-01");
  expect(api.from).toBe("2026-12-01");
});

test("AC-14 Quyền và không lộ dữ liệu", async ({ page, baseURL, browser, harness }) => {
  await standard(harness, page);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);

  // khach: chỉ được cấp translator.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  for (const r of [
    await getCalendar(khach.page.request),
    await getCalendar(khach.page.request, "?month=2026-12"),
    await putDayOff(khach.page.request, "2026-12-03"),
    await deleteDayOff(khach.page.request, "2026-12-03"),
  ]) {
    expect(r.status, r.text).toBe(403);
    expect(r.json).toEqual({ error: "forbidden" });
  }
  await khach.page.goto(CAL_URL);
  const noAccess = khach.page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(noAccess).toHaveAttribute("data-reason", "tool");
  await expect(khach.page).toHaveURL(/\/worklog-assistant\/calendar$/);
  await expect(khach.page.getByTestId("worklog-calendar")).toHaveCount(0);
  await khach.ctx.close();

  // mai: response lịch không có bí mật, địa chỉ Jira, khoá ticket hay summary; mai nghỉ 03/12.
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_CAL });
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectViaApi(mai.page.request, T_MAI);
  expect((await putDayOff(mai.page.request, "2026-12-03")).status).toBe(200);
  const maiRes = await openCal(mai.page, "?month=2026-12");
  await expectReady(mai.page, "month", "2026-12-01", "2026-12-31");
  await expectCell(mai.page, "2026-12-03", { status: "day_off", seconds: 0, dayOff: true });
  calendarDto(maiRes);
  for (const leak of ["jira.e2e.test", ...ISSUE_KEYS, ...Object.values(SUMMARY), "author"]) {
    expect(maiRes.text, `response lịch chứa ${leak}`).not.toContain(leak);
  }
  const html = await mai.page.content();
  expectNoSecrets(html, "HTML trang lịch của mai");
  for (const leak of [...ISSUE_KEYS, ...Object.values(SUMMARY)]) expect(html, `HTML trang lịch chứa ${leak}`).not.toContain(leak);
  await mai.ctx.close();
  const readsBeforeAdmin = await harness.jiraWorklogReads();

  // Admin: lịch và ngày nghỉ của chính admin (token admin), không thấy ngày nghỉ của mai.
  await connectViaApi(page.request, T_ADMIN);
  await harness.setJiraWorklogs({
    token: T_ADMIN,
    issues: [
      {
        key: "ADM-3",
        summary: "Họp kế hoạch",
        worklogs: [wl("40001", ADMIN_AUTHOR, "2026-12-11T14:00:00.000+0700", 3600), wl("40002", MAI_AUTHOR, "2026-12-11T15:00:00.000+0700", 1800)],
      },
    ],
  });
  const adminRes = calendarDto(await openCal(page));
  await expectReady(page, "month", "2026-12-01", "2026-12-31");
  await expect(page.getByTestId("nav-worklog-calendar")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-worklog-jira-settings")).toBeVisible();
  await expectCell(page, "2026-12-03", { status: "short", seconds: 0 });
  await expectCell(page, "2026-12-01", { status: "short", seconds: 0 });
  await expectCell(page, TODAY, { status: "today", seconds: 3600 });
  await expectTotal(page, 3600);
  await expectShortCount(page, 8);
  expect(adminRes.days.filter((d) => d.dayOff)).toEqual([]);
  expect(await harness.jiraWorklogReads()).toBe(readsBeforeAdmin + 1);

  // Admin đánh dấu nghỉ chỉ cho chính mình.
  await toggleDayOff(page, "2026-12-10");
  await expectCell(page, "2026-12-10", { status: "day_off", seconds: 0, dayOff: true });
  await expectShortCount(page, 7);
  const mai2 = await pageAs(browser, harness, baseURL!, MAI);
  const maiAfter = calendarDto(await getCalendar(mai2.page.request, "?month=2026-12"));
  expect(maiAfter.days.filter((d) => d.dayOff).map((d) => d.date)).toEqual(["2026-12-03"]);
  await mai2.ctx.close();
});
