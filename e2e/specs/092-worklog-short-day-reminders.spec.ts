// @story: 092
import { test, expect, type Harness, type JiraIssueSeed, type JiraWorklogSeed } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Page, Request, Response, Route } from "@playwright/test";

/**
 * Mọi trình duyệt của file này ở múi giờ America/Los_Angeles (như 090, 091): lúc 2026-12-11T03:00:00Z trình duyệt đang ở 19:00
 * ngày 10/12. Mốc nhắc, "hôm nay", cửa sổ đếm và nhãn ngày đều theo giờ VN của đồng hồ server (D-2, D-8): trang nào dùng đồng
 * hồ hay múi giờ trình duyệt sẽ lệch.
 *
 * Thời gian không bao giờ chờ thật: hạn 30 phút, mốc nhắc, sang ngày đi bằng `harness.setClock` (đồng hồ server; route này còn
 * phát mọi chủ đề 052 tới mọi tab đang mở); poll 60 giây và nhịp 1,5 giây của tiêu đề tab đi bằng `page.clock` của Playwright;
 * tab ẩn giả lập bằng `visibilityState` + sự kiện `visibilitychange`. Thông báo trình duyệt được thay bằng một lớp ghi lại lời
 * gọi (`context.addInitScript`), vì Chromium headless không hiện thông báo thật.
 *
 * Harness 092 (D-11): `setReminderAutoRefresh(on)`, `reminderState()` / `reminderRefreshes()`. Tự đếm **tắt** sau mỗi `reset`;
 * mọi test bật nó trong `standard()` trừ khi nói khác. `worklogReads` chỉ đếm sau khi `reminderRefreshes()` đã tăng.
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
const REMINDER_API = `${API}/reminder`;
const TIMES_API = `${API}/reminder/times`;
const DAYS_OFF_API = `${API}/days-off`;
const WORKLOGS_API = `${API}/worklogs`;
const CALENDAR_API = `${API}/calendar`;

// ---- Dữ liệu giả của spec (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** mai lưu PAT lúc này → `linkedAt` 15/09/2026. */
const LINK_AT = "2026-09-15T03:00:00Z";
/** Đồng hồ server mặc định: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_MAI2 = "e2e-pat-mai2-0123456789abcdefMNOP";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
const T_ADMIN = "e2e-pat-admin-0123456789abcdefGHIJ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" };
const J_ADMIN = { key: "JIRAUSER10199", name: "admin.jira-zq", displayName: "Admin Le (Jira)" };

/** Token, định danh Jira, tên hiển thị Jira, địa chỉ Jira: không bao giờ có trong response nhắc (AC-12). */
const SECRETS = [
  T_MAI,
  T_MAI2,
  T_AN,
  T_ADMIN,
  "0123456789abcdef",
  "JIRAUSER101",
  J_MAI.name,
  J_AN.name,
  J_ADMIN.name,
  J_MAI.displayName,
  J_AN.displayName,
  J_ADMIN.displayName,
  "jira.e2e.test",
];

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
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

/** Summary của ticket (chỉ để kiểm response nhắc không lộ chúng, AC-12). */
const SUMMARY = { "CAL-1": "Lịch họp tuần với khách", "CAL-2": "Báo cáo tiến độ tháng", "CAL-3": "Chuẩn bị sprint mới", "OPS-7": "Log work chung" } as const;
const ISSUE_KEYS = [...Object.keys(SUMMARY), "CAL-9", "CAL-10", "ADM-3"];

/** DATA_CAL của 091 (T_MAI), không đổi. */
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
/** AC-1: thêm worklog tháng 10/2026 của mai (ngoài cửa sổ đếm): không làm đổi số. */
const DATA_CAL_WITH_OCT: JiraIssueSeed[] = [...DATA_CAL, { key: "CAL-10", worklogs: [wl("50100", MAI_AUTHOR, "2026-10-15T09:00:00.000+0700", 28800)] }];
/** AC-4: CAL-9 của mai ngày 09/12/2026 8h. */
const CAL_9: JiraIssueSeed = { key: "CAL-9", worklogs: [wl("50200", MAI_AUTHOR, "2026-12-09T09:00:00.000+0700", 28800)] };
/** AC-4: thêm 7h mỗi ngày 02–04/12 (trên CAL-9). */
const CAL_9_PLUS: JiraIssueSeed = {
  key: "CAL-9",
  worklogs: [
    wl("50200", MAI_AUTHOR, "2026-12-09T09:00:00.000+0700", 28800),
    wl("50201", MAI_AUTHOR, "2026-12-02T13:00:00.000+0700", 25200),
    wl("50202", MAI_AUTHOR, "2026-12-03T09:00:00.000+0700", 25200),
    wl("50203", MAI_AUTHOR, "2026-12-04T09:00:00.000+0700", 25200),
  ],
};
/**
 * AC-6 (a): 51 ticket ứng viên trong cửa sổ tháng 11 (mỗi ticket một worklog 1h của mai trên ngày 02–21/11) → khoảng đầu
 * `too_many_issues`; dữ liệu tháng 12 bình thường (DATA_CAL). Không ticket BIG nào nằm trong cửa sổ JQL của khoảng tháng 12.
 */
const BIG_NOV: JiraIssueSeed[] = Array.from({ length: 51 }, (_, i) => ({
  key: `BIG-${i + 1}`,
  worklogs: [wl(String(70001 + i), MAI_AUTHOR, `2026-11-${pad2(2 + (i % 20))}T09:00:00.000+0700`, 3600)],
}));

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const DESC = (n: number, from: string) => `${n} ngày thiếu giờ, tính từ ${ddmmyyyy(from)}`;
const THIEU_LOG = "Thiếu log";
const BANNER_REGION = "Nhắc log work";
const BANNER_DUE = (time: string) => `Đến giờ log work (${time}).`;
const BANNER_SHORT = (n: number) => `Bạn còn ${n} ngày thiếu giờ.`;
const BANNER_DAY_LINK = "Mở worklog hôm nay";
const BANNER_CAL_LINK = "Xem lịch";
const BANNER_CLOSE = "Đóng";
const BANNER_CLOSE_LABEL = (time: string) => `Đóng nhắc log work ${time}`;
const SETTINGS = {
  title: "Nhắc log work",
  desc: "Đến mỗi giờ đã đặt, mọi trang của app hiện banner nhắc bạn log work, kèm số ngày còn thiếu giờ. Đặt tối đa 5 giờ.",
  listTitle: "Giờ nhắc",
  empty: "Chưa có giờ nhắc nào, nên app chưa hiện banner nhắc.",
  removeLabel: (time: string) => `Xoá giờ nhắc ${time}`,
  inputLabel: "Thêm giờ nhắc",
  add: "Thêm giờ",
  tzNote: "Giờ Việt Nam (UTC+7).",
  full: "Đã đủ 5 giờ nhắc. Xoá một giờ để thêm giờ khác.",
  saved: "Đã lưu giờ nhắc.",
  duplicate: (time: string) => `Giờ ${time} đã có trong danh sách.`,
};
const NOTIFY = {
  title: "Thông báo trình duyệt",
  default: "Trình duyệt hiện thông báo đúng giờ nhắc, kể cả khi tab của app đang ẩn. Bấm nút rồi chọn Cho phép trong hộp hỏi của trình duyệt.",
  enable: "Bật thông báo trình duyệt",
  grantedLabel: "Đang bật",
  granted: "Trình duyệt hiện thông báo trong 5 phút sau mỗi giờ nhắc, khi có ít nhất một tab của app đang mở.",
  deniedLabel: "Đã chặn",
  denied: "Trình duyệt đang chặn thông báo của trang này. Muốn bật: bấm biểu tượng bên trái thanh địa chỉ, cho phép Thông báo, rồi tải lại trang.",
  appTitle: "Worklog Assistant",
};

// ---- Dựng trạng thái "Given" (như 090, 091) ----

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
  await harness.setJiraMyself({ token: T_MAI2, user: J_MAI });
  await harness.setJiraMyself({ token: T_AN, user: J_AN });
  await harness.setJiraMyself({ token: T_ADMIN, user: J_ADMIN });
}
async function connectViaApi(api: APIRequestContext, token: string) {
  const res = await api.fetch(`${API}/connection`, { method: "PUT", headers: { "content-type": "application/json" }, data: { token } });
  expect(res.status(), `seed kết nối: ${await res.text()}`).toBe(200);
}
/** Lưu PAT lúc `at` (→ `linkedAt` = ngày VN của `at` ở lần liên kết đầu), rồi đặt đồng hồ về `then`. */
async function connectAt(harness: Harness, api: APIRequestContext, token: string, at: string, then: string) {
  await harness.setClock(at);
  await connectViaApi(api, token);
  await harness.setClock(then);
}
/**
 * Given chung: đồng hồ server, địa chỉ Jira, bảng `myself`, member mai (chỉ Worklog Assistant), tự đếm của harness bật
 * (trừ khi `auto: false`). `page` vẫn mang phiên admin. Phiên tạo lúc NOW (hạn 30 ngày) dùng được cả lúc 15/09 lẫn 12/12.
 */
async function standard(harness: Harness, page: Page, opts: { auto?: boolean } = {}) {
  await harness.setClock(NOW);
  await seedJiraUrl(page.request);
  await seedMyself(harness);
  await createMember(harness, MAI, WORKLOG_ONLY);
  if (opts.auto ?? true) await harness.setReminderAutoRefresh(true);
}
/** `page` sang phiên mai; dữ liệu Jira của T_MAI; mai lưu PAT lúc `linkAt` (mặc định 15/09/2026); đồng hồ về `now`. */
async function asConnectedMai(
  harness: Harness,
  page: Page,
  context: BrowserContext,
  baseURL: string,
  opts: { linkAt?: string; now?: string; data?: JiraIssueSeed[] } = {},
) {
  await actAs(harness, context, baseURL, MAI);
  await harness.setJiraWorklogs({ token: T_MAI, issues: opts.data ?? DATA_CAL });
  await connectAt(harness, page.request, T_MAI, opts.linkAt ?? LINK_AT, opts.now ?? NOW);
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
const isReminderGetReq = (r: Request) => r.method() === "GET" && pathOf(r.url()) === REMINDER_API;
const isReminderReq = (r: Request) => pathOf(r.url()).startsWith(REMINDER_API);
const isWorklogsGet = (r: Response) => r.request().method() === "GET" && pathOf(r.url()) === WORKLOGS_API;
const isCalendarGet = (r: Response) => r.request().method() === "GET" && pathOf(r.url()) === CALENDAR_API;
const isTimesPut = (r: Response) => r.request().method() === "PUT" && pathOf(r.url()) === TIMES_API;
const isDayOffWrite = (r: Response) => ["PUT", "DELETE"].includes(r.request().method()) && pathOf(r.url()).startsWith(`${DAYS_OFF_API}/`);

async function getReminder(api: APIRequestContext, query = ""): Promise<Body> {
  return bodyOf(await api.get(`${REMINDER_API}${query}`));
}
async function putTimes(api: APIRequestContext, data: unknown): Promise<Body> {
  return bodyOf(await api.fetch(TIMES_API, { method: "PUT", headers: { "content-type": "application/json" }, data }));
}
async function putDayOff(api: APIRequestContext, date: string): Promise<Body> {
  return bodyOf(await api.fetch(`${DAYS_OFF_API}/${date}`, { method: "PUT" }));
}
async function deleteDayOff(api: APIRequestContext, date: string): Promise<Body> {
  return bodyOf(await api.fetch(`${DAYS_OFF_API}/${date}`, { method: "DELETE" }));
}
function expectNoSecrets(text: string, label: string) {
  for (const s of SECRETS) expect(text, `${label} chứa ${s}`).not.toContain(s);
  for (const k of [...ISSUE_KEYS, ...Object.values(SUMMARY), "Họp kế hoạch", "author"]) expect(text, `${label} chứa ${k}`).not.toContain(k);
}

type ShortDays =
  | { state: "ok"; count: number; from: string | null; to: string | null; readAt: string | null; refreshing: boolean }
  | { state: "counting" }
  | { state: "error"; kind: string; refreshing: boolean }
  | { state: "unset" | "not_connected" | "needs_reentry" };
interface ReminderDto {
  today: string;
  now: string;
  times: string[];
  due: { time: string; at: string } | null;
  shortDays: ShortDays;
}
const DTO_KEYS = ["due", "now", "shortDays", "times", "today"];
const OK_KEYS = ["count", "from", "readAt", "refreshing", "state", "to"];
const ERROR_KEYS = ["kind", "refreshing", "state"];
/** 200 + chỉ các trường của D-6 + không bí mật. */
function reminderDto(body: Body): ReminderDto {
  expect(body.status, body.text).toBe(200);
  expectNoSecrets(body.text, `GET ${REMINDER_API}`);
  const dto = body.json as ReminderDto;
  expect(Object.keys(dto).sort(), "chỉ các trường của D-6").toEqual(DTO_KEYS);
  const keys = Object.keys(dto.shortDays).sort();
  if (dto.shortDays.state === "ok") expect(keys, "shortDays ok: chỉ các trường của D-6").toEqual(OK_KEYS);
  else if (dto.shortDays.state === "error") expect(keys, "shortDays error: chỉ các trường của D-6").toEqual(ERROR_KEYS);
  else expect(keys, `shortDays ${dto.shortDays.state}: chỉ state`).toEqual(["state"]);
  return dto;
}
async function reminderOf(api: APIRequestContext): Promise<ReminderDto> {
  return reminderDto(await getReminder(api));
}
/** Hỏi `GET /reminder` tới khi shortDays khớp (lần hỏi cũng là một "tab hỏi" của D-3). */
async function expectShortDays(api: APIRequestContext, want: Record<string, unknown>) {
  await expect.poll(async () => (await reminderOf(api)).shortDays, T20).toMatchObject(want);
}
async function waitRefreshes(harness: Harness, n: number) {
  await expect.poll(() => harness.reminderRefreshes(), T20).toBe(n);
}
const sameInstant = (a: string | null | undefined, b: string) => typeof a === "string" && Date.parse(a) === Date.parse(b);

/** Một request đi sau mọi request mà thao tác trước có thể đã gây ra: chờ nó xong rồi mới đếm. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await fetch("/api/health");
  });
}
/** Đếm mọi request `/api/worklog-assistant/reminder*` mà các trang của ngữ cảnh gửi. */
function recordReminderRequests(context: BrowserContext): Request[] {
  const seen: Request[] = [];
  context.on("request", (r) => {
    if (isReminderReq(r)) seen.push(r);
  });
  return seen;
}

/**
 * Ghi thân mọi response `/reminder*` gửi cho trang. Đọc ở phía Node rồi mới giao cho trang (như 089): `response.text()` lỗi hoặc treo
 * khi trang tải lại hay huỷ request giữa lúc nhận thân. Response không đọc được thì test đỏ, không bỏ qua.
 */
async function captureReminder(target: Page | BrowserContext) {
  const pending: Array<Promise<Body & { method: string }>> = [];
  const match = (url: URL) => url.pathname.startsWith(REMINDER_API);
  const handler = async (route: Route) => {
    const read = (async () => {
      const response = await route.fetch();
      return { response, body: { ...(await bodyOf(response)), method: route.request().method() } };
    })();
    const body = read.then((r) => r.body);
    body.catch(() => {}); // lỗi được báo khi đọc kết quả ở dưới
    pending.push(body);
    // Trang có thể đã tải lại hoặc huỷ request: khi đó không còn ai nhận, bỏ qua.
    await read.then(({ response }) => route.fulfill({ response })).catch(() => route.abort().catch(() => {}));
  };
  await target.route(match, handler);
  return { bodies: () => Promise.all(pending), stop: () => target.unroute(match, handler) };
}
/** Theo dõi `GET /reminder` của trang từ lúc gọi (gọi trước lần mở trang đầu, để thấy cả request đang bay). */
function trackReminderGets(page: Page) {
  let started = 0;
  const inFlight = new Set<Request>();
  page.on("request", (r) => {
    if (!isReminderGetReq(r)) return;
    started += 1;
    inFlight.add(r);
  });
  page.on("requestfinished", (r) => inFlight.delete(r));
  page.on("requestfailed", (r) => inFlight.delete(r));
  return {
    started: () => started,
    /** Chờ có lần hỏi mới sau mốc `mark` và mọi lần hỏi đã xong. */
    async idleAfter(mark: number) {
      await expect
        .poll(async () => {
          const before = started;
          await settle(page);
          return before > mark && started === before && inFlight.size === 0;
        }, T20)
        .toBe(true);
    },
  };
}

// ---- Dữ liệu mong đợi ----

const utcDayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const isWeekend = (date: string) => [0, 6].includes(utcDayOf(date));
const ddmmyyyy = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
/** 21 ngày làm việc của tháng 11/2026 (đều thiếu với DATA_CAL). */
const NOV_WORKDAYS = datesBetween("2026-11-01", "2026-11-30").filter((d) => !isWeekend(d));
/** 4 ngày thiếu của 01–10/12/2026 với DATA_CAL. */
const DEC_SHORT = ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-09"];

// ---- Tương tác như người dùng ----

const navDay = (page: Page) => page.getByTestId("app-sidebar").getByTestId("nav-worklog-day");
const badgeOf = (page: Page) => navDay(page).getByTestId("worklog-short-days-badge");
/** Badge trên mục "Worklog theo ngày" với số `n`; có `from` thì kiểm cả chữ mô tả cho trình đọc màn hình. */
async function expectBadge(page: Page, n: number, from?: string) {
  await expect(badgeOf(page)).toHaveText(String(n), T10);
  await expect(page.getByTestId("worklog-short-days-badge")).toHaveCount(1);
  if (from) await expect(navDay(page)).toHaveAccessibleDescription(DESC(n, from));
}
async function expectNoBadge(page: Page) {
  await expect(page.getByTestId("worklog-short-days-badge")).toHaveCount(0);
}
async function navIds(page: Page): Promise<Array<string | null>> {
  return page
    .getByTestId("app-sidebar")
    .locator('[data-testid^="nav-worklog-"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
}
async function openDay(page: Page, query = "") {
  const resP = page.waitForResponse(isWorklogsGet, T20);
  await page.goto(`${DAY_URL}${query}`);
  await resP;
}
async function openCal(page: Page, query: string) {
  const resP = page.waitForResponse(isCalendarGet, T20);
  await page.goto(`${CAL_URL}${query}`);
  await resP;
  await expect(page.getByTestId("worklog-calendar")).toHaveAttribute("data-state", "ready", T20);
}
async function openHome(page: Page) {
  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
}

const bannerOf = (page: Page) => page.getByTestId("worklog-reminder-banner");
/** Banner của mốc `time`; `count` = câu số ngày thiếu (null = không có câu đó). */
async function expectBanner(page: Page, time: string, count: number | null) {
  const b = bannerOf(page);
  await expect(b).toHaveAttribute("data-time", time, T20);
  await expect(b).toHaveCount(1);
  await expect(page.getByRole("region", { name: BANNER_REGION, exact: true })).toBeVisible();
  const status = b.getByRole("status");
  await expect(status).toContainText(BANNER_DUE(time));
  const short = b.getByTestId("worklog-reminder-banner-short-days");
  if (count === null) {
    await expect(short).toHaveCount(0);
    await expect(status).not.toContainText("ngày thiếu giờ");
  } else {
    await expect(short).toHaveText(BANNER_SHORT(count), T10);
    await expect(short).toHaveAttribute("data-count", String(count));
  }
  const day = b.getByTestId("worklog-reminder-banner-day-link");
  await expect(day).toHaveText(BANNER_DAY_LINK);
  await expect(day).toHaveAttribute("href", DAY_URL);
  const cal = b.getByTestId("worklog-reminder-banner-calendar-link");
  await expect(cal).toHaveText(BANNER_CAL_LINK);
  await expect(cal).toHaveAttribute("href", CAL_URL);
  const close = b.getByTestId("worklog-reminder-banner-close");
  await expect(close).toHaveText(BANNER_CLOSE);
  await expect(close).toHaveAccessibleName(BANNER_CLOSE_LABEL(time));
  // Không cướp focus, không phải alert.
  await expect(b.getByRole("alert")).toHaveCount(0);
}
async function expectNoBanner(page: Page) {
  await expect(bannerOf(page)).toHaveCount(0);
}

const settingsOf = (page: Page) => page.getByTestId("worklog-reminder-settings");
async function chipTimes(page: Page): Promise<Array<string | null>> {
  return page.getByTestId("worklog-reminder-time").evaluateAll((els) => els.map((e) => e.getAttribute("data-time")));
}
async function expectChips(page: Page, times: string[]) {
  await expect.poll(() => chipTimes(page), T10).toEqual(times);
  for (const t of times) {
    const chip = page.locator(`[data-testid="worklog-reminder-time"][data-time="${t}"]`);
    await expect(chip).toContainText(t);
    await expect(chip.getByTestId("worklog-reminder-time-remove")).toHaveAccessibleName(SETTINGS.removeLabel(t));
  }
  if (times.length === 0) await expect(page.getByTestId("worklog-reminder-empty")).toHaveText(SETTINGS.empty);
  else await expect(page.getByTestId("worklog-reminder-empty")).toHaveCount(0);
}
/** Gõ giờ vào ô "Thêm giờ nhắc", bấm "Thêm giờ"; trả response `PUT /reminder/times` mà trang gửi. */
async function addTime(page: Page, time: string): Promise<Body> {
  const input = page.getByLabel(SETTINGS.inputLabel, { exact: true });
  await input.fill(time);
  const resP = page.waitForResponse(isTimesPut, T10);
  await page.getByRole("button", { name: SETTINGS.add, exact: true }).click();
  return bodyOf(await resP);
}
async function removeTime(page: Page, time: string): Promise<Body> {
  const resP = page.waitForResponse(isTimesPut, T10);
  await page.getByRole("button", { name: SETTINGS.removeLabel(time), exact: true }).click();
  return bodyOf(await resP);
}

/** Tiêu đề gốc T0 = `<title>` của `index.html` (D-8: đọc lúc mount; app không đặt tiêu đề nào khác). */
async function originalTitle(page: Page): Promise<string> {
  const html = await (await page.request.get("/")).text();
  const m = /<title>([^<]*)<\/title>/.exec(html);
  expect(m, "index.html có <title>").toBeTruthy();
  return m![1]!;
}
/** Ghi lại mọi giá trị `document.title` từ lúc gọi (mất khi tải lại). */
async function recordTitles(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __e2eTitles: string[]; __e2eTitleObserver?: MutationObserver };
    w.__e2eTitleObserver?.disconnect();
    w.__e2eTitles = [document.title];
    w.__e2eTitleObserver = new MutationObserver(() => {
      if (w.__e2eTitles[w.__e2eTitles.length - 1] !== document.title) w.__e2eTitles.push(document.title);
    });
    w.__e2eTitleObserver.observe(document.head, { subtree: true, childList: true, characterData: true });
  });
}
async function recordedTitles(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __e2eTitles: string[] }).__e2eTitles);
}
/** Giả lập tab ẩn / hiện (như người dùng chuyển tab), không cần tab thật thứ hai. */
async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/** Một lần tạo thông báo hoặc xin quyền mà trang gọi (ghi bởi lớp thay `window.Notification`). */
type NotifyRecord = { kind: "created"; title: string; body: string | null; tag: string | null } | { kind: "request" };
/**
 * Thay `window.Notification` của mọi trang trong `context` bằng một lớp ghi lại lời gọi (constructor, `requestPermission`) và
 * trả `permission` theo kịch bản. `requestPermission` từ `default` → `granted` (người dùng bấm Cho phép). Bản ghi giữ qua tải
 * lại và qua nhiều trang (binding của ngữ cảnh). App chạy ở `http://127.0.0.1` (origin an toàn: `isSecureContext`).
 */
async function stubNotifications(context: BrowserContext, permission: "granted" | "default" | "denied"): Promise<NotifyRecord[]> {
  const log: NotifyRecord[] = [];
  await context.exposeFunction("__e2eNotifyLog", (rec: NotifyRecord) => {
    log.push(rec);
  });
  if (permission === "granted") await context.grantPermissions(["notifications"]);
  await context.addInitScript((initial: string) => {
    const w = window as unknown as { __e2eNotifyLog: (r: unknown) => Promise<void> };
    let current = initial;
    class E2ENotification extends EventTarget {
      static get permission() {
        return current;
      }
      static requestPermission(cb?: (p: string) => void) {
        void w.__e2eNotifyLog({ kind: "request" });
        if (current === "default") current = "granted";
        cb?.(current);
        return Promise.resolve(current);
      }
      onclick: unknown = null;
      onshow: unknown = null;
      onclose: unknown = null;
      onerror: unknown = null;
      readonly title: string;
      readonly body: string;
      readonly tag: string;
      constructor(title: string, options?: { body?: string; tag?: string }) {
        super();
        this.title = title;
        this.body = options?.body ?? "";
        this.tag = options?.tag ?? "";
        void w.__e2eNotifyLog({ kind: "created", title, body: options?.body ?? null, tag: options?.tag ?? null });
      }
      close() {}
    }
    Object.defineProperty(window, "Notification", { configurable: true, writable: true, value: E2ENotification });
  }, permission);
  return log;
}
const createdOf = (log: NotifyRecord[]) => log.filter((r): r is Extract<NotifyRecord, { kind: "created" }> => r.kind === "created");
const requestsOf = (log: NotifyRecord[]) => log.filter((r) => r.kind === "request").length;

// ---------------------------------------------------------------------------

test("AC-1 Badge đếm ngày thiếu từ đầu tháng trước", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!, { data: DATA_CAL_WITH_OCT });

  await openDay(page);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "ready", T10);
  await expectBadge(page, 25, "2026-11-01");
  await expect(navDay(page)).toHaveText(/Worklog theo ngày/);
  // Testid badge không bắt đầu bằng `nav-worklog-`: danh sách mục nav của 088–091 không đổi.
  await expect.poll(() => navIds(page), T10).toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules"]);

  // Một lần đọc của trang ngày + hai lần đếm (khoảng tháng 11, khoảng 01–10/12); một lần làm mới.
  await waitRefreshes(harness, 1);
  await settle(page);
  expect(await harness.jiraWorklogReads()).toBe(3);

  const dto = reminderDto(await getReminder(page.request));
  expect(dto.today).toBe(TODAY);
  expect(sameInstant(dto.now, NOW), `now ${dto.now}`).toBe(true);
  expect(dto.times).toEqual([]);
  expect(dto.due).toBeNull();
  expect(dto.shortDays).toMatchObject({ state: "ok", count: 25, from: "2026-11-01", to: "2026-12-10", refreshing: false });
  expect(sameInstant((dto.shortDays as { readAt: string | null }).readAt, NOW), "readAt = đồng hồ server lúc đếm").toBe(true);

  // Badge ở mọi trang của tool.
  const calResP = page.waitForResponse(isCalendarGet, T20);
  await page.getByTestId("worklog-day-calendar-link").click();
  await calResP;
  await expect(page).toHaveURL(/\/worklog-assistant\/calendar\?month=2026-12$/, T10);
  await expectBadge(page, 25, "2026-11-01");
  await page.getByTestId("nav-worklog-home").click();
  await expect(page).toHaveURL(/\/worklog-assistant$/, T10);
  await expectBadge(page, 25, "2026-11-01");
  await expect.poll(() => navIds(page), T10).toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules"]);
  // Lịch đọc Jira một lần cho chính nó; đếm không đọc thêm.
  await settle(page);
  expect(await harness.jiraWorklogReads()).toBe(4);
  expect(await harness.reminderRefreshes()).toBe(1);
});

test("AC-2 Từ ngày kết nối, đầu tháng, kết nối hôm nay (liên kết 03/12/2026)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!, { linkAt: "2026-12-03T03:00:00Z" });

  await openHome(page);
  await expectBadge(page, 3, "2026-12-03");
  await waitRefreshes(harness, 1);
  await settle(page);
  expect(await harness.jiraWorklogReads(), "cửa sổ [03/12, 10/12]: một lần đọc").toBe(1);
  expect((await reminderOf(page.request)).shortDays).toMatchObject({ state: "ok", count: 3, from: "2026-12-03", to: "2026-12-10" });
});

test("AC-2 Từ ngày kết nối, đầu tháng, kết nối hôm nay (hôm nay 01/12/2026)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  // 10:00 thứ Ba 01/12/2026 giờ VN (= 18:00 ngày 30/11 ở Los Angeles).
  await asConnectedMai(harness, page, context, baseURL!, { now: "2026-12-01T03:00:00Z" });

  await openHome(page);
  await expectBadge(page, 21, "2026-11-01");
  await waitRefreshes(harness, 1);
  await settle(page);
  expect(await harness.jiraWorklogReads(), "cửa sổ [01/11, 30/11]: một lần đọc").toBe(1);
  const dto = await reminderOf(page.request);
  expect(dto.today).toBe("2026-12-01");
  expect(dto.shortDays).toMatchObject({ state: "ok", count: 21, from: "2026-11-01", to: "2026-11-30", refreshing: false });
});

test("AC-2 Từ ngày kết nối, đầu tháng, kết nối hôm nay (kết nối hôm nay)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!, { linkAt: NOW, now: NOW });

  await openHome(page);
  // Cửa sổ rỗng: một lần làm mới không đọc Jira (REMINDER_COUNT result=empty).
  await waitRefreshes(harness, 1);
  await expectShortDays(page.request, { state: "ok", count: 0, from: null, to: null });
  const dto = await reminderOf(page.request);
  expect(dto.shortDays).toEqual({ state: "ok", count: 0, from: null, to: null, readAt: null, refreshing: false });
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads()).toBe(0);
});

test("AC-2 Từ ngày kết nối, đầu tháng, kết nối hôm nay (thay PAT)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await harness.setJiraWorklogs({ token: T_MAI2, issues: DATA_CAL });
  await asConnectedMai(harness, page, context, baseURL!);

  // Bản đếm của PAT cũ.
  await openHome(page);
  await expectBadge(page, 25, "2026-11-01");
  await waitRefreshes(harness, 1);
  await settle(page);
  expect(await harness.jiraWorklogReads()).toBe(2);

  // 5 phút sau (bản đếm còn trong hạn 30 phút) mai thay PAT bằng T_MAI2 (cùng người Jira): liên kết giữ nguyên.
  await harness.setClock("2026-12-11T03:05:00Z");
  await connectViaApi(page.request, T_MAI2);
  await page.reload();
  // Bản đếm của PAT cũ không được dùng lại: một lần làm mới mới, cửa sổ vẫn bắt đầu 01/11/2026.
  await waitRefreshes(harness, 2);
  await expectBadge(page, 25, "2026-11-01");
  await settle(page);
  expect(await harness.jiraWorklogReads()).toBe(4);
  expect((await reminderOf(page.request)).shortDays).toMatchObject({ state: "ok", count: 25, from: "2026-11-01", to: "2026-12-10", refreshing: false });
});

test("AC-3 Badge khớp lịch và cập nhật ngay khi đánh dấu ngày nghỉ", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  // Trang 1: lịch tháng 11 rồi tháng 12.
  await openCal(page, "?month=2026-11");
  const short = page.getByTestId("worklog-calendar-short-count");
  await expect(short).toHaveAttribute("data-count", "21");
  await expectBadge(page, 25, "2026-11-01");
  await openCal(page, "?month=2026-12");
  await expect(short).toHaveAttribute("data-count", "4");
  await expectBadge(page, 25);

  // Trang 2: trang ngày, cùng ngữ cảnh.
  const page2 = await context.newPage();
  await openDay(page2);
  await expectBadge(page2, 25);
  await waitRefreshes(harness, 1);
  await settle(page);
  await settle(page2);
  const reads = await harness.jiraWorklogReads();

  // Trang 1 bấm Nghỉ 04/12: badge cả hai trang thành 24, trang 2 không tải lại.
  const marked = page.waitForResponse(isDayOffWrite, T10);
  await page.getByRole("button", { name: "Đánh dấu nghỉ: Thứ Sáu, 04/12/2026", exact: true }).click();
  expect((await marked).status()).toBe(200);
  await expectBadge(page, 24);
  await expectBadge(page2, 24);
  await settle(page);
  await settle(page2);
  expect(await harness.jiraWorklogReads(), "đánh dấu nghỉ không đọc Jira").toBe(reads);

  // Bỏ nghỉ: về 25 ở cả hai trang.
  const unmarked = page.waitForResponse(isDayOffWrite, T10);
  await page.getByRole("button", { name: "Bỏ nghỉ: Thứ Sáu, 04/12/2026", exact: true }).click();
  expect((await unmarked).status()).toBe(200);
  await expectBadge(page, 25);
  await expectBadge(page2, 25);
  await settle(page);
  await settle(page2);
  expect(await harness.jiraWorklogReads()).toBe(reads);
  expect(await harness.reminderRefreshes()).toBe(1);
  await page2.close();
});

test("AC-4 Làm mới trang ngày hay lịch sau khi log tay trên Jira cập nhật badge mà không đọc thêm", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await openDay(page);
  await expectBadge(page, 25, "2026-11-01");
  await waitRefreshes(harness, 1);
  await settle(page);
  expect(await harness.jiraWorklogReads()).toBe(3);

  // mai log tay 8h ngày 09/12 trên Jira rồi mở trang ngày 09/12.
  await harness.setJiraWorklogs({ token: T_MAI, issues: [...DATA_CAL, CAL_9] });
  await openDay(page, "?date=2026-12-09");
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-day-total")).toHaveText("8h đã log");
  await expectBadge(page, 24);
  await settle(page);
  expect(await harness.jiraWorklogReads(), "chỉ lần đọc của trang ngày").toBe(4);

  // Thêm 7h mỗi ngày 02–04/12 rồi mở lịch tháng 12.
  await harness.setJiraWorklogs({ token: T_MAI, issues: [...DATA_CAL, CAL_9_PLUS] });
  await openCal(page, "?month=2026-12");
  await expect(page.getByTestId("worklog-calendar-short-count")).toHaveAttribute("data-count", "0");
  await expectBadge(page, 21, "2026-11-01");
  await settle(page);
  expect(await harness.jiraWorklogReads(), "chỉ lần đọc của lịch").toBe(5);
  expect(await harness.reminderRefreshes(), "vá bản đếm, không làm mới").toBe(1);
});

test("AC-5 Chi phí đọc Jira có trần, không phụ thuộc số tab", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page, { auto: false });
  await asConnectedMai(harness, page, context, baseURL!);

  // Sau reset tự đếm tắt (AC-18): chưa có bản đếm thì mở trang không đọc Jira, không badge.
  expect(await harness.reminderState()).toEqual({ autoRefresh: false, refreshes: 0 });
  await openHome(page);
  expect((await reminderOf(page.request)).shortDays).toEqual({ state: "counting" });
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads()).toBe(0);
  expect(await harness.reminderRefreshes()).toBe(0);

  // Bật tự đếm; mở cùng lúc ba trang (lịch tháng tương lai không đọc Jira).
  await harness.setReminderAutoRefresh(true);
  const page2 = await context.newPage();
  const page3 = await context.newPage();
  const pages = [page, page2, page3];
  await Promise.all([page.goto(HOME_URL), page2.goto(`${CAL_URL}?month=2027-01`), page3.goto(HOME_URL)]);
  for (const p of pages) await expectBadge(p, 25, "2026-11-01");
  await waitRefreshes(harness, 1);
  for (const p of pages) await settle(p);
  expect(await harness.jiraWorklogReads(), "một lần làm mới chung cho ba trang").toBe(2);

  // Tải lại cả ba, chuyển trang, focus lại cửa sổ, luồng đẩy nối lại, đồng hồ tiến 29 phút: không đọc thêm.
  await Promise.all(pages.map((p) => p.reload()));
  for (const p of pages) await expectBadge(p, 25);
  await page2.getByTestId("nav-worklog-home").click();
  await expect(page2).toHaveURL(/\/worklog-assistant$/, T10);
  await page3.goto(`${CAL_URL}?month=2027-01`);
  await expectBadge(page3, 25);
  for (const p of pages) {
    await p.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
  }
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === MAI), T20).toBe(true);
  await harness.dropPushConnections();
  await expect.poll(async () => (await harness.pushConnections()).some((c) => c.username === MAI), T20).toBe(true);
  await harness.setClock("2026-12-11T03:29:00Z");
  for (const p of pages) await settle(p);
  await page.reload();
  await expectBadge(page, 25);
  await settle(page);
  expect(await harness.jiraWorklogReads(), "trong hạn 30 phút không đọc lại").toBe(2);
  expect(await harness.reminderRefreshes()).toBe(1);

  // 31 phút sau lần đếm: một lần làm mới chung; badge giữ "25" trong lúc làm mới (không biến mất).
  for (const p of [page, page2]) {
    await expectBadge(p, 25);
    await p.evaluate(() => {
      const w = window as unknown as { __e2eBadgeSeen: Array<string | null> };
      w.__e2eBadgeSeen = [];
      const check = () => {
        const el = document.querySelector('[data-testid="worklog-short-days-badge"]');
        const text = el ? (el.textContent ?? "").trim() : null;
        if (w.__e2eBadgeSeen[w.__e2eBadgeSeen.length - 1] !== text) w.__e2eBadgeSeen.push(text);
      };
      check();
      new MutationObserver(check).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
  }
  const captured = await captureReminder(context);
  await harness.setClock("2026-12-11T03:31:00Z");
  await page3.reload();
  await waitRefreshes(harness, 2);
  for (const p of pages) await expectBadge(p, 25);
  for (const p of pages) await settle(p);
  await captured.stop();
  expect(await harness.jiraWorklogReads(), "đúng một lần làm mới (hai khoảng)").toBe(4);
  for (const p of [page, page2]) {
    expect(await p.evaluate(() => (window as unknown as { __e2eBadgeSeen: Array<string | null> }).__e2eBadgeSeen), "badge không biến mất, không đổi số").toEqual(["25"]);
  }
  const answers = (await captured.bodies()).filter((b) => b.method === "GET").map((b) => b.json as ReminderDto | undefined);
  expect(answers.length, "các tab hỏi lại sau khi bản đếm cũ").toBeGreaterThan(0);
  for (const a of answers) expect(a?.shortDays, "trong lúc làm mới vẫn trả số cũ").toMatchObject({ state: "ok", count: 25 });
  expect(
    answers.some((a) => a?.shortDays.state === "ok" && a.shortDays.refreshing),
    "lần hỏi khởi động làm mới trả refreshing: true kèm số cũ",
  ).toBe(true);

  // Sang 08:00 thứ Bảy 12/12/2026: cửa sổ [01/11, 11/12]; 11/12 có 3h nay là ngày thiếu → 26.
  await harness.setClock("2026-12-12T01:00:00Z");
  await page.reload();
  await waitRefreshes(harness, 3);
  for (const p of pages) await expectBadge(p, 26, "2026-11-01");
  for (const p of pages) await settle(p);
  expect(await harness.jiraWorklogReads()).toBe(6);
  const dto = await reminderOf(page.request);
  expect(dto.today).toBe("2026-12-12");
  expect(dto.shortDays).toMatchObject({ state: "ok", count: 26, from: "2026-11-01", to: "2026-12-11", refreshing: false });
  await page2.close();
  await page3.close();
});

test("AC-6 Lỗi đọc thì không badge, không đếm một phần", async ({ page, context, baseURL, browser, harness }) => {
  // Given riêng: chưa đặt địa chỉ Jira lúc đầu.
  await harness.setClock(NOW);
  await seedMyself(harness);
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await harness.setReminderAutoRefresh(true);

  // Chưa đặt địa chỉ Jira: không badge, API "unset", không đọc Jira.
  const an = await pageAs(browser, harness, baseURL!, AN);
  expect((await reminderOf(an.page.request)).shortDays).toEqual({ state: "unset" });
  await an.page.goto(HOME_URL);
  await expect(an.page.getByTestId("worklog-home")).toBeVisible(T10);
  await settle(an.page);
  await expectNoBadge(an.page);
  // Đã đặt địa chỉ, an chưa lưu PAT: "not_connected".
  await seedJiraUrl(page.request);
  expect((await reminderOf(an.page.request)).shortDays).toEqual({ state: "not_connected" });
  await openHome(an.page);
  await settle(an.page);
  await expectNoBadge(an.page);
  await an.ctx.close();
  expect(await harness.jiraWorklogReads()).toBe(0);
  expect(await harness.reminderRefreshes()).toBe(0);

  await asConnectedMai(harness, page, context, baseURL!, { data: [...BIG_NOV, ...DATA_CAL] });

  // (a) 51 ticket ứng viên trong tháng 11: khoảng đầu too_many_issues, khoảng tháng 12 không được đọc.
  await openHome(page);
  await waitRefreshes(harness, 1);
  await expectShortDays(page.request, { state: "error", kind: "too_many_issues" });
  expect((await reminderOf(page.request)).shortDays).toEqual({ state: "error", kind: "too_many_issues", refreshing: false });
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads(), "dừng ở khoảng lỗi").toBe(1);

  // Trong 30 phút: tải lại không đọc Jira lần nào.
  await harness.setClock("2026-12-11T03:29:00Z");
  await page.reload();
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads()).toBe(1);
  expect(await harness.reminderRefreshes()).toBe(1);

  // (b) 429, 31 phút sau lần đếm: một lần làm mới mới.
  await harness.setJiraWorklogs({ token: T_MAI, status: 429 });
  await harness.setClock("2026-12-11T03:31:00Z");
  await page.reload();
  await waitRefreshes(harness, 2);
  await expectShortDays(page.request, { state: "error", kind: "http", refreshing: false });
  expect((await reminderOf(page.request)).shortDays).toEqual({ state: "error", kind: "http", refreshing: false });
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads()).toBe(2);
  await harness.setClock("2026-12-11T04:00:00Z");
  await page.reload();
  await settle(page);
  expect(await harness.jiraWorklogReads(), "lỗi giữ 30 phút").toBe(2);

  // (c) Jira không phản hồi (timeout).
  await harness.setJiraWorklogs({ token: T_MAI, unreachable: "timeout" });
  await harness.setClock("2026-12-11T04:02:00Z");
  await page.reload();
  await waitRefreshes(harness, 3);
  await expectShortDays(page.request, { state: "error", kind: "unreachable", refreshing: false });
  expect((await reminderOf(page.request)).shortDays).toEqual({ state: "error", kind: "unreachable", refreshing: false });
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads()).toBe(3);

  // (d) Jira từ chối token (401): cần nhập lại; lần hỏi sau không đọc Jira.
  await harness.setJiraWorklogs({ token: T_MAI, status: 401 });
  await harness.setClock("2026-12-11T04:33:00Z");
  await page.reload();
  await waitRefreshes(harness, 4);
  await expectShortDays(page.request, { state: "needs_reentry" });
  expect((await reminderOf(page.request)).shortDays).toEqual({ state: "needs_reentry" });
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads()).toBe(4);
  await harness.setClock("2026-12-11T05:10:00Z");
  await page.goto(HOME_URL);
  const conn = page.getByTestId("worklog-jira-connection");
  await expect(conn).toHaveAttribute("data-state", "needs_reentry", T10);
  expect((await reminderOf(page.request)).shortDays).toEqual({ state: "needs_reentry" });
  await settle(page);
  await expectNoBadge(page);
  expect(await harness.jiraWorklogReads(), "needs_reentry không đọc Jira").toBe(4);
  expect(await harness.reminderRefreshes()).toBe(4);
});

test("AC-7 Tiêu đề tab", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page, { auto: false });
  await asConnectedMai(harness, page, context, baseURL!);
  await page.clock.install();
  const T0 = await originalTitle(page);
  const N = (n: number) => `(${n}) ${T0}`;

  // Chưa có bản đếm (counting): tiêu đề gốc.
  await openDay(page);
  expect((await reminderOf(page.request)).shortDays).toEqual({ state: "counting" });
  await settle(page);
  await expect(page).toHaveTitle(T0);

  // Có bản đếm 25, tab hiện: "(25) T0" tĩnh trong 4 giây.
  await harness.setReminderAutoRefresh(true);
  await page.reload();
  await expectBadge(page, 25);
  await expect(page).toHaveTitle(N(25), T10);
  await recordTitles(page);
  for (let i = 0; i < 4; i += 1) {
    await page.clock.runFor(1000);
    await settle(page);
  }
  await expect(page).toHaveTitle(N(25));
  expect(await recordedTitles(page), "tab hiện: không nhấp nháy").toEqual([N(25)]);

  // Tab ẩn: trong 4 giây có lúc "(25) Thiếu log", có lúc "(25) T0".
  await recordTitles(page);
  await setHidden(page, true);
  await page.clock.runFor(1600);
  await expect.poll(() => recordedTitles(page), T10).toContain(`(25) ${THIEU_LOG}`);
  await page.clock.runFor(1600);
  await expect
    .poll(async () => {
      const t = await recordedTitles(page);
      return t.slice(t.indexOf(`(25) ${THIEU_LOG}`) + 1).includes(N(25));
    }, T10)
    .toBe(true);
  for (const t of await recordedTitles(page)) expect([N(25), `(25) ${THIEU_LOG}`], `tiêu đề lạ khi tab ẩn: ${t}`).toContain(t);

  // Tab hiện lại: về "(25) T0".
  await setHidden(page, false);
  await expect(page).toHaveTitle(N(25), T10);
  await recordTitles(page);
  await page.clock.runFor(3200);
  await settle(page);
  expect(await recordedTitles(page), "tab hiện lại: hết nhấp nháy").toEqual([N(25)]);

  // Đánh dấu nghỉ đủ để còn 0 ngày thiếu (qua API): tiêu đề gốc, không badge.
  for (const d of [...NOV_WORKDAYS, ...DEC_SHORT]) expect((await putDayOff(page.request, d)).status, d).toBe(200);
  await expect(page).toHaveTitle(T0, T10);
  await expectNoBadge(page);
  expect((await reminderOf(page.request)).shortDays).toMatchObject({ state: "ok", count: 0 });

  // Bỏ nghỉ một ngày: "(1) T0"; đăng xuất: tiêu đề gốc.
  expect((await deleteDayOff(page.request, "2026-12-09")).status).toBe(200);
  await expectBadge(page, 1, "2026-11-01");
  await expect(page).toHaveTitle(N(1), T10);
  await page.getByTestId("sidebar-logout").click();
  await expect(page).toHaveURL(/\/login/, T10);
  await expect(page).toHaveTitle(T0, T10);
});

test("AC-8 Đặt giờ nhắc", async ({ page, context, baseURL, browser, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  await openHome(page);
  const settings = settingsOf(page);
  await expect(settings).toHaveAttribute("data-state", "ready", T10);
  await expect(settings.getByRole("heading", { level: 2, name: SETTINGS.title, exact: true })).toBeVisible();
  await expect(settings).toContainText(SETTINGS.desc);
  await expect(settings.getByRole("heading", { level: 3, name: SETTINGS.listTitle, exact: true })).toBeVisible();
  await expect(page.getByTestId("worklog-reminder-tz-note")).toHaveText(SETTINGS.tzNote);
  await expectChips(page, []);
  await expect(settings.getByRole("heading", { level: 3, name: NOTIFY.title, exact: true })).toBeVisible();
  // Các khối 088/089 trên trang không đổi; khối nhắc nằm sau khối kết nối.
  await expect(page.getByTestId("worklog-jira-connection")).toHaveAttribute("data-state", "connected");
  const after = await page.evaluate(() => {
    const conn = document.querySelector('[data-testid="worklog-jira-connection"]');
    const rem = document.querySelector('[data-testid="worklog-reminder-settings"]');
    return !!conn && !!rem && !conn.contains(rem) && (conn.compareDocumentPosition(rem) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  expect(after, "khối Nhắc log work sau khối Kết nối Jira").toBe(true);
  await waitRefreshes(harness, 1);
  await settle(page);
  const reads = await harness.jiraWorklogReads();

  // Thêm 17:30 rồi 09:00: danh sách tăng dần.
  const r1 = await addTime(page, "17:30");
  expect(r1.status, r1.text).toBe(200);
  expect(r1.json).toEqual({ times: ["17:30"] });
  await expectChips(page, ["17:30"]);
  await expect(page.getByTestId("worklog-reminder-saved-note")).toHaveText(SETTINGS.saved);
  await expect(page.getByLabel(SETTINGS.inputLabel, { exact: true })).toHaveValue("");
  const r2 = await addTime(page, "09:00");
  expect(r2.json).toEqual({ times: ["09:00", "17:30"] });
  expectNoSecrets(r2.text, `PUT ${TIMES_API}`);
  await expectChips(page, ["09:00", "17:30"]);
  await expect(settings).toHaveAttribute("data-state", "ready");

  await page.reload();
  await expect(settingsOf(page)).toHaveAttribute("data-state", "ready", T10);
  await expectChips(page, ["09:00", "17:30"]);
  expect((await reminderOf(page.request)).times).toEqual(["09:00", "17:30"]);

  // Thêm 09:00 lần nữa: lỗi trùng giờ, danh sách đã lưu không đổi.
  const dup = await addTime(page, "09:00");
  expect(dup.status, dup.text).toBe(400);
  expect(dup.json).toEqual({ error: "duplicate_time" });
  const err = page.getByTestId("worklog-reminder-error");
  await expect(err).toHaveAttribute("data-error", "duplicate_time");
  await expect(err).toHaveAttribute("role", "alert");
  await expect(err).toHaveText(SETTINGS.duplicate("09:00"));
  await expect(settingsOf(page)).toHaveAttribute("data-state", "error");
  await expect(page.getByLabel(SETTINGS.inputLabel, { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expectChips(page, ["09:00", "17:30"]);
  expect((await reminderOf(page.request)).times).toEqual(["09:00", "17:30"]);

  // Xoá 09:00 (lưu ngay): còn 17:30; lỗi mất.
  const rm = await removeTime(page, "09:00");
  expect(rm.json).toEqual({ times: ["17:30"] });
  await expectChips(page, ["17:30"]);
  await expect(page.getByTestId("worklog-reminder-error")).toHaveCount(0);
  await expect(settingsOf(page)).toHaveAttribute("data-state", "ready");

  // Đủ 5 giờ: không thêm được giờ thứ sáu.
  for (const t of ["08:00", "23:59", "12:00", "00:00"]) expect((await addTime(page, t)).status, t).toBe(200);
  await expectChips(page, ["00:00", "08:00", "12:00", "17:30", "23:59"]);
  await expect(page.getByTestId("worklog-reminder-full")).toHaveText(SETTINGS.full);
  await expect(page.getByLabel(SETTINGS.inputLabel, { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: SETTINGS.add, exact: true })).toBeDisabled();
  const six = await putTimes(page.request, { times: ["00:00", "08:00", "12:00", "17:30", "23:59", "06:00"] });
  expect(six.status, six.text).toBe(400);
  expect(six.json).toEqual({ error: "too_many_times", max: 5 });

  // Sai dạng, khoá lạ.
  for (const [times, index] of [
    [["25:00"], 0],
    [["9:00"], 0],
    [["08:00", "09:60"], 1],
  ] as const) {
    const r = await putTimes(page.request, { times });
    expect(r.status, `${JSON.stringify(times)}: ${r.text}`).toBe(400);
    expect(r.json).toEqual({ error: "invalid_time", index });
  }
  const dupApi = await putTimes(page.request, { times: ["08:00", "08:00"] });
  expect(dupApi.status).toBe(400);
  expect(dupApi.json).toEqual({ error: "duplicate_time" });
  const extra = await putTimes(page.request, { times: [], userId: 2 });
  expect(extra.status, extra.text).toBe(400);
  expect(extra.json).toEqual({ error: "invalid_input" });
  expect((await reminderOf(page.request)).times, "PUT lỗi không đổi danh sách").toEqual(["00:00", "08:00", "12:00", "17:30", "23:59"]);

  // Giờ nhắc là của từng người.
  await createMember(harness, AN, WORKLOG_ONLY);
  const an = await pageAs(browser, harness, baseURL!, AN);
  const anPut = await putTimes(an.page.request, { times: ["07:45"] });
  expect(anPut.status, anPut.text).toBe(200);
  expect(anPut.json).toEqual({ times: ["07:45"] });
  expect((await reminderOf(an.page.request)).times).toEqual(["07:45"]);
  await an.ctx.close();
  expect((await reminderOf(page.request)).times).toEqual(["00:00", "08:00", "12:00", "17:30", "23:59"]);
  await page.reload();
  await expectChips(page, ["00:00", "08:00", "12:00", "17:30", "23:59"]);

  // Lưu giờ nhắc không đọc Jira.
  await settle(page);
  expect(await harness.jiraWorklogReads()).toBe(reads);
});

test("AC-9 Banner tới giờ", async ({ page, context, baseURL, browser, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!, { now: "2026-12-11T00:30:00Z" });
  expect((await putTimes(page.request, { times: ["09:00", "17:30"] })).status).toBe(200);
  await page.clock.install();
  const asks = trackReminderGets(page);

  // 07:30 VN: chưa tới mốc nào.
  await openDay(page);
  await expectBadge(page, 25);
  await settle(page);
  await expectNoBanner(page);
  const early = await reminderOf(page.request);
  expect(early.times).toEqual(["09:00", "17:30"]);
  expect(early.due).toBeNull();

  // 09:05 VN, tải lại: banner 09:00.
  await harness.setClock("2026-12-11T02:05:00Z");
  await page.reload();
  await expectBanner(page, "09:00", 25);
  await expectBrowserTz(page);
  const at9 = await reminderOf(page.request);
  expect(at9.due?.time).toBe("09:00");
  expect(sameInstant(at9.due?.at, "2026-12-11T02:00:00Z"), `due.at ${at9.due?.at}`).toBe(true);

  // Banner ở mọi trang; bấm "Mở worklog hôm nay".
  await openHome(page);
  await expectBanner(page, "09:00", 25);
  const dayResP = page.waitForResponse(isWorklogsGet, T20);
  await bannerOf(page).getByTestId("worklog-reminder-banner-day-link").click();
  await dayResP;
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expectBanner(page, "09:00", 25);

  // 17:31 VN, không tải lại, không có luồng đẩy: poll 60 giây đổi banner sang 17:30.
  const mark = asks.started();
  await harness.refusePush(true);
  await harness.dropPushConnections();
  await expect.poll(async () => (await harness.pushConnections()).filter((c) => c.username === MAI).length, T20).toBe(0);
  // Mất luồng đẩy thì trang tải lại một lần: chờ nó xong, nếu không tua đồng hồ làm nó quá hạn 10 giây và lần hỏi kế tới quá muộn.
  await asks.idleAfter(mark);
  await harness.setClock("2026-12-11T10:31:00Z");
  await page.clock.fastForward("01:10");
  await expectBanner(page, "17:30", 25);
  await harness.refusePush(false);
  // Tải lại cũng vậy.
  await page.reload();
  await expectBanner(page, "17:30", 25);

  // Chưa kết nối Jira mà có giờ nhắc: banner không có câu số ngày thiếu, không badge.
  await createMember(harness, AN, WORKLOG_ONLY);
  const an = await pageAs(browser, harness, baseURL!, AN);
  expect((await putTimes(an.page.request, { times: ["09:00"] })).status).toBe(200);
  await openHome(an.page);
  await expectBanner(an.page, "09:00", null);
  await expectNoBadge(an.page);
  await an.ctx.close();

  // Không có giờ nhắc: không bao giờ có banner.
  expect((await putTimes(page.request, { times: [] })).status).toBe(200);
  await expect(bannerOf(page)).toHaveCount(0, T10);
  await page.reload();
  await expectBadge(page, 25);
  await settle(page);
  await expectNoBanner(page);
  expect((await reminderOf(page.request)).due).toBeNull();
});

async function expectBrowserTz(page: Page) {
  expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(BROWSER_TZ);
}

test("AC-10 Đóng banner, banner ở mọi trang", async ({ page, context, baseURL, browser, harness }) => {
  await standard(harness, page);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
  await harness.setJiraWorklogs({ token: T_ADMIN, issues: [{ key: "ADM-3", worklogs: [wl("40001", ADMIN_AUTHOR, "2026-12-11T14:00:00.000+0700", 3600)] }] });

  // Admin (đã kết nối T_ADMIN, giờ nhắc 17:30) thấy banner trên Inbox của translator lúc 17:31 VN.
  await connectAt(harness, page.request, T_ADMIN, "2026-12-08T03:00:00Z", "2026-12-11T10:31:00Z");
  expect((await putTimes(page.request, { times: ["17:30"] })).status).toBe(200);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);
  await expectBanner(page, "17:30", 3);
  await expectBadge(page, 3, "2026-12-08");

  // Member chỉ có translator: không banner, không badge, không request tới /reminder.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  const khachReqs = recordReminderRequests(khach.ctx);
  await khach.page.goto("/");
  await expect(khach.page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);
  await settle(khach.page);
  await expectNoBanner(khach.page);
  await expectNoBadge(khach.page);
  expect(khachReqs.map((r) => r.url()), "không request tới /api/worklog-assistant/reminder").toEqual([]);
  await khach.ctx.close();

  // mai: 17:31 VN, banner 17:30 ở hai trang.
  await asConnectedMai(harness, page, context, baseURL!, { now: "2026-12-11T10:31:00Z" });
  expect((await putTimes(page.request, { times: ["09:00", "17:30"] })).status).toBe(200);
  await openDay(page);
  await expectBanner(page, "17:30", 25);
  const page2 = await context.newPage();
  await openHome(page2);
  await expectBanner(page2, "17:30", 25);

  // Đóng ở trang 1: mất ở cả hai trang; focus về h1 của trang 1; tải lại không hiện lại.
  await bannerOf(page).getByRole("button", { name: BANNER_CLOSE_LABEL("17:30"), exact: true }).click();
  await expectNoBanner(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(bannerOf(page2)).toHaveCount(0, T10);
  await page.reload();
  await expectBadge(page, 25);
  await settle(page);
  await expectNoBanner(page);
  await page2.reload();
  await expectBadge(page2, 25);
  await settle(page2);
  await expectNoBanner(page2);

  // 09:01 VN ngày hôm sau: banner 09:00 hiện lại (không tải lại).
  await harness.setClock("2026-12-12T02:01:00Z");
  await expectBanner(page, "09:00", 26);
  await expectBanner(page2, "09:00", 26);
  await page2.close();
});

test("AC-11 Web Notification chỉ khi origin an toàn và đã được cấp quyền", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const log = await stubNotifications(context, "granted");
  // 17:30:20 VN.
  await asConnectedMai(harness, page, context, baseURL!, { now: "2026-12-11T10:30:20Z" });
  expect((await putTimes(page.request, { times: ["17:30"] })).status).toBe(200);

  await openDay(page);
  expect(await page.evaluate(() => window.isSecureContext), "http://127.0.0.1 là origin an toàn").toBe(true);
  await expectBanner(page, "17:30", 25);
  await expect.poll(() => createdOf(log).length, T10).toBe(1);
  const n = createdOf(log)[0]!;
  expect(n.title).toBe(NOTIFY.appTitle);
  expect(n.body ?? "").toContain(BANNER_DUE("17:30"));
  expect(n.body ?? "", "thân không có link").not.toMatch(/https?:\/\/|\/worklog-assistant/);
  expect(n.tag).toBe(`worklog-reminder-${TODAY}-17:30`);

  // Tải lại, mở thêm trang thứ hai: không có thông báo thứ hai.
  await page.reload();
  await expectBanner(page, "17:30", 25);
  const page2 = await context.newPage();
  await openHome(page2);
  await expectBanner(page2, "17:30", 25);
  await settle(page);
  await settle(page2);
  expect(createdOf(log)).toHaveLength(1);
  expect(requestsOf(log), "không xin quyền khi tải trang").toBe(0);

  // Khối "Nhắc log work": quyền đã cấp.
  const notify = page2.getByTestId("worklog-reminder-notify");
  await expect(notify).toHaveAttribute("data-permission", "granted", T10);
  await expect(page2.getByTestId("worklog-reminder-notify-state")).toHaveText(NOTIFY.grantedLabel);
  await expect(notify).toContainText(NOTIFY.granted);
  await expect(page2.getByTestId("worklog-reminder-notify-enable")).toHaveCount(0);
  await page2.close();
});

test("AC-11 Web Notification chỉ khi origin an toàn và đã được cấp quyền (mở trang muộn)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const log = await stubNotifications(context, "granted");
  // 17:40 VN: quá 5 phút sau mốc 17:30.
  await asConnectedMai(harness, page, context, baseURL!, { now: "2026-12-11T10:40:00Z" });
  expect((await putTimes(page.request, { times: ["17:30"] })).status).toBe(200);

  await openDay(page);
  await expectBanner(page, "17:30", 25);
  await settle(page);
  await page.reload();
  await expectBanner(page, "17:30", 25);
  await settle(page);
  expect(createdOf(log), "mở app muộn: không thông báo").toEqual([]);
  expect(requestsOf(log)).toBe(0);
});

test("AC-11 Web Notification chỉ khi origin an toàn và đã được cấp quyền (quyền mặc định)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const log = await stubNotifications(context, "default");
  await asConnectedMai(harness, page, context, baseURL!);

  await openHome(page);
  await expect(settingsOf(page)).toHaveAttribute("data-state", "ready", T10);
  const notify = page.getByTestId("worklog-reminder-notify");
  await expect(notify).toHaveAttribute("data-permission", "default");
  await expect(notify).toContainText(NOTIFY.default);
  await settle(page);
  expect(requestsOf(log), "không gọi requestPermission khi tải trang").toBe(0);

  const enable = page.getByTestId("worklog-reminder-notify-enable");
  await expect(enable).toHaveText(NOTIFY.enable);
  await expect(page.getByRole("button", { name: NOTIFY.enable, exact: true })).toBeEnabled();
  await enable.click();
  await expect.poll(() => requestsOf(log), T10).toBe(1);
  await expect(notify).toHaveAttribute("data-permission", "granted", T10);
  await expect(page.getByTestId("worklog-reminder-notify-state")).toHaveText(NOTIFY.grantedLabel);
  await expect(page.getByTestId("worklog-reminder-notify-enable")).toHaveCount(0);
  await settle(page);
  expect(requestsOf(log), "đúng một lần xin quyền").toBe(1);
  expect(createdOf(log), "chưa tới giờ nhắc nào: không thông báo").toEqual([]);
});

test("AC-11 Web Notification chỉ khi origin an toàn và đã được cấp quyền (quyền bị chặn)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const log = await stubNotifications(context, "denied");
  await asConnectedMai(harness, page, context, baseURL!, { now: "2026-12-11T10:30:20Z" });
  expect((await putTimes(page.request, { times: ["17:30"] })).status).toBe(200);

  await openHome(page);
  await expectBanner(page, "17:30", 25);
  const notify = page.getByTestId("worklog-reminder-notify");
  await expect(notify).toHaveAttribute("data-permission", "denied", T10);
  await expect(page.getByTestId("worklog-reminder-notify-state")).toHaveText(NOTIFY.deniedLabel);
  await expect(notify).toContainText(NOTIFY.denied);
  await expect(page.getByTestId("worklog-reminder-notify-enable")).toHaveCount(0);
  await settle(page);
  expect(createdOf(log), "quyền bị chặn: không thông báo").toEqual([]);
  expect(requestsOf(log)).toBe(0);
});

test("AC-12 Quyền và không lộ dữ liệu", async ({ page, baseURL, browser, harness }) => {
  await standard(harness, page);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_CAL });
  await harness.setJiraWorklogs({ token: T_AN, issues: [] });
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

  // Người không được cấp tool: 403, không badge, không banner.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  for (const r of [await getReminder(khach.page.request), await putTimes(khach.page.request, { times: ["17:30"] })]) {
    expect(r.status, r.text).toBe(403);
    expect(r.json).toEqual({ error: "forbidden" });
  }
  await khach.page.goto("/");
  await expect(khach.page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);
  await settle(khach.page);
  await expectNoBadge(khach.page);
  await expectNoBanner(khach.page);
  await khach.ctx.close();

  // mai (liên kết 15/09), an (liên kết 15/09, giờ nhắc riêng), admin (liên kết 08/12).
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const an = await pageAs(browser, harness, baseURL!, AN);
  await harness.setClock(LINK_AT);
  await connectViaApi(mai.page.request, T_MAI);
  await connectViaApi(an.page.request, T_AN);
  await harness.setClock("2026-12-08T03:00:00Z");
  await connectViaApi(page.request, T_ADMIN);
  await harness.setClock(NOW);
  expect((await putTimes(an.page.request, { times: ["07:45"] })).status).toBe(200);

  // Response trang nhận (GET/PUT /reminder) không chứa bí mật, địa chỉ Jira, khoá ticket hay summary.
  const captured = await captureReminder(mai.page);
  await openHome(mai.page);
  await expectBadge(mai.page, 25, "2026-11-01");
  const put = await addTime(mai.page, "17:30");
  expect(put.status, put.text).toBe(200);
  expectNoSecrets(put.text, `PUT ${TIMES_API}`);
  await settle(mai.page);
  const bodies = await captured.bodies();
  expect(bodies.length).toBeGreaterThan(1);
  for (const b of bodies) expectNoSecrets(b.text, "response /reminder của trang");
  const maiDto = await reminderOf(mai.page.request);
  expect(maiDto.times, "mai không thấy giờ nhắc của an").toEqual(["17:30"]);
  expect(maiDto.shortDays).toMatchObject({ state: "ok", count: 25, from: "2026-11-01", to: "2026-12-10" });

  // Không nhận định danh người khác.
  for (const q of ["?userId=2", "?x=1"]) {
    const r = await getReminder(mai.page.request, q);
    expect(r.status, `${q}: ${r.text}`).toBe(400);
    expect(r.json).toEqual({ error: "invalid_input" });
  }
  // an: bản đếm và giờ nhắc của chính an.
  await openHome(an.page);
  await expectShortDays(an.page.request, { state: "ok", count: 29, from: "2026-11-01", to: "2026-12-10" });
  expect((await reminderOf(an.page.request)).times).toEqual(["07:45"]);
  await expectBadge(an.page, 29, "2026-11-01");

  // Admin: bản đếm của chính admin (token admin; worklog của mai trên ADM-3 không tính): 08, 09, 10/12 thiếu → 3.
  await openHome(page);
  await expectShortDays(page.request, { state: "ok", count: 3, from: "2026-12-08", to: "2026-12-10" });
  await expectBadge(page, 3, "2026-12-08");
  const adminDto = await reminderOf(page.request);
  expect(adminDto.times).toEqual([]);
  expectNoSecrets(JSON.stringify(adminDto), "GET /reminder của admin");
  expect((await reminderOf(mai.page.request)).shortDays).toMatchObject({ state: "ok", count: 25 });
  await mai.ctx.close();
  await an.ctx.close();
});
