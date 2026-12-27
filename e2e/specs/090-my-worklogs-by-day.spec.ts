// @story: 090
import { test, expect, type Harness, type JiraIssueSeed, type JiraWorklogSeed, type JiraWorklogsScript } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Page, Response } from "@playwright/test";

/**
 * Mọi trình duyệt của file này ở múi giờ America/Los_Angeles (AC-2, AC-3): lúc 2026-12-11T03:00:00Z trình duyệt đang ở
 * 19:00 ngày 10/12, nên trang nào lấy ngày/giờ theo múi giờ trình duyệt thay vì của server (D-1, D-7) sẽ lệch ngày.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const DAY_URL = "/worklog-assistant/day";
const API = "/api/worklog-assistant";
const WORKLOGS_API = `${API}/worklogs`;

// ---- Dữ liệu giả của spec (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** Đồng hồ server mặc định: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";

/** Token giả, không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
const T_ADMIN = "e2e-pat-admin-0123456789abcdefGHIJ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" };
const J_ADMIN = { key: "JIRAUSER10199", name: "admin.jira-zq", displayName: "Admin Le (Jira)" };

/** "Bí mật" của spec (token, định danh Jira, tên hiển thị Jira), thêm của an và admin. Địa chỉ Jira được phép trong `issueUrl` (Câu hỏi 5). */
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
/** "40 worklog của an rải 01–11/12" trên ticket kiểu B. */
const AN_SPREAD: JiraWorklogSeed[] = Array.from({ length: 40 }, (_, i) =>
  wl(String(30001 + i), AN_AUTHOR, `2026-12-${pad2(1 + (i % 11))}T${pad2(8 + (i % 9))}:30:00.000+0700`, 1800),
);
const SUMMARY_ABC = "Sửa lỗi đăng nhập";
const SUMMARY_OPS = "Log work chung";

/** DATA_MAI của spec. */
const DATA_MAI: JiraIssueSeed[] = [
  {
    key: "ABC-1",
    summary: SUMMARY_ABC,
    worklogs: [
      wl("10001", MAI_AUTHOR, "2026-12-11T09:00:00.000+0700", 7200),
      wl("10002", MAI_AUTHOR, "2026-12-11T13:00:00.000+0700", 5400),
      wl("10003", AN_AUTHOR, "2026-12-11T09:00:00.000+0700", 10800),
    ],
  },
  {
    key: "OPS-7",
    summary: SUMMARY_OPS,
    worklogs: [
      wl("10004", MAI_AUTHOR, "2026-12-11T15:00:00.000+0700", 10800),
      wl("10005", AN_AUTHOR, "2026-12-11T08:00:00.000+0700", 28800),
      wl("10006", MAI_AUTHOR, "2026-12-10T10:00:00.000+0700", 7200),
      ...AN_SPREAD,
    ],
  },
];

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const NAV_LABEL = "Worklog theo ngày";
const H1 = "Worklog của tôi";
const TODAY_MARK = "Hôm nay";
const TZ_NOTE = "Ngày tính theo giờ Việt Nam (UTC+7).";
const EMPTY = "Chưa có worklog nào trong ngày này trên Jira.";
const CONNECT_LINK = "Mở trang Kết nối Jira";
const BACK_TODAY = "Về hôm nay";
const RETRY = "Thử lại";
const REFRESH = "Làm mới";
const NO_TOTAL_LINE = "Chưa có tổng giờ của ngày này: app chỉ tính tổng khi đọc đủ worklog từ Jira.";
const INVALID = {
  title: "Ngày không hợp lệ",
  body: "Ngày trên địa chỉ trang sai dạng, không có thật hoặc ở sau hôm nay. Chỉ xem được từ 01/01/2000 tới hôm nay.",
};
type ConnReason = "unset" | "not_connected" | "needs_reentry";
const NOTICE: Record<ConnReason, { title: string; body: string }> = {
  unset: { title: "Chưa đặt địa chỉ Jira", body: "Admin cần đặt địa chỉ Jira của công ty trước khi app đọc được worklog của bạn." },
  not_connected: { title: "Chưa kết nối Jira", body: "Kết nối Jira bằng Personal Access Token của chính bạn để xem worklog theo ngày." },
  needs_reentry: {
    title: "Cần nhập lại token Jira",
    body: "Token Jira đã lưu của bạn không dùng được nữa: có thể đã hết hạn, bị thu hồi, hoặc địa chỉ Jira đã đổi. Nhập lại token ở trang Kết nối Jira để xem worklog.",
  },
};
const ADMIN_ASK = "Địa chỉ Jira của app có thể chưa đúng. Báo admin kiểm tra ở Cài đặt Jira.";

// ---- Dựng trạng thái "Given" ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
/** Thay phiên trong context bằng phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Trang riêng (browser context riêng, cùng múi giờ trình duyệt của file) đã đăng nhập bằng phiên của `username`. */
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: BROWSER_TZ });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}
/** Đặt địa chỉ Jira qua API admin của 088 (đã khoá). `api` phải mang phiên admin. */
async function seedJiraUrl(adminApi: APIRequestContext) {
  const res = await adminApi.fetch(`${API}/admin/jira`, { method: "PUT", headers: { "content-type": "application/json" }, data: { baseUrl: JIRA_URL } });
  expect(res.status(), "seed địa chỉ Jira").toBe(200);
}
/** Bảng `myself` của fake: mỗi token giả thuộc một người Jira (089 D-9; 090 D-10 dùng làm "người đang dùng"). */
async function seedMyself(harness: Harness) {
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.setJiraMyself({ token: T_AN, user: J_AN });
  await harness.setJiraMyself({ token: T_ADMIN, user: J_ADMIN });
}
/** "Given <người> đã kết nối bằng <token>": lưu qua `PUT /connection` của 089 bằng phiên của người đó. */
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

/**
 * Given chung: đồng hồ server `clock` (đặt trước khi tạo phiên), admin đã đặt `https://jira.e2e.test`, bảng `myself` chuẩn,
 * member mai (chỉ Worklog Assistant). Trang `page` vẫn mang phiên admin.
 */
async function standard(harness: Harness, page: Page, clock: string = NOW) {
  await harness.setClock(clock);
  await seedJiraUrl(page.request);
  await seedMyself(harness);
  await createMember(harness, MAI, WORKLOG_ONLY);
}
/** Chuyển `page` sang phiên của mai và kết nối mai bằng T_MAI (gọi `myself` một lần). */
async function asConnectedMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await actAs(harness, context, baseURL, MAI);
  await connectViaApi(page.request, T_MAI);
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
const isWorklogsGet = (r: Response) => r.request().method() === "GET" && new URL(r.url()).pathname === WORKLOGS_API;
/** Chạy `action` và trả response `GET /api/worklog-assistant/worklogs` mà trang gửi do nó. */
async function readBy(page: Page, action: () => Promise<unknown>): Promise<Body> {
  const resP = page.waitForResponse(isWorklogsGet, T10);
  await action();
  return bodyOf(await resP);
}
async function getWorklogs(api: APIRequestContext, query = ""): Promise<Body> {
  return bodyOf(await api.get(`${WORKLOGS_API}${query}`));
}

function expectNoSecrets(text: string, label: string) {
  for (const s of SECRETS) expect(text, `${label} chứa ${s}`).not.toContain(s);
}
const DTO_WORKLOG_KEYS = ["id", "issueKey", "issueSummary", "issueUrl", "startTime", "startedAt", "timeSpentSeconds"];
type WorklogDto = Record<string, unknown> & { startedAt: string };
/** `MyWorklogDayDto` (D-6): đúng ngày/tổng, worklog đúng thứ tự và chỉ có trường của D-6 (không tác giả, không bí mật). */
function expectDayDto(body: Body, want: { date: string; today: string; totalSeconds: number; readTime?: string; worklogs: ExpectedRow[] }) {
  expect(body.status, body.text).toBe(200);
  expectNoSecrets(body.text, `GET ${WORKLOGS_API}`);
  expect(body.text).not.toMatch(/author/i);
  const dto = body.json as { date: unknown; today: unknown; readAt: unknown; readTime: unknown; totalSeconds: unknown; worklogs: WorklogDto[] };
  expect(dto).toMatchObject({ date: want.date, today: want.today, totalSeconds: want.totalSeconds });
  expect(typeof dto.readAt).toBe("string");
  expect(dto.readTime).toMatch(/^\d{2}:\d{2}$/);
  if (want.readTime) expect(dto.readTime).toBe(want.readTime);
  expect(dto.worklogs).toHaveLength(want.worklogs.length);
  want.worklogs.forEach((w, i) => {
    const got = dto.worklogs[i]!;
    expect(Object.keys(got).sort(), `worklog ${i}: chỉ các trường của D-6`).toEqual(DTO_WORKLOG_KEYS);
    expect(got).toMatchObject({
      id: w.id,
      issueKey: w.key,
      issueSummary: w.summary,
      startTime: w.start,
      timeSpentSeconds: w.seconds,
      issueUrl: `${JIRA_URL}/browse/${w.key}`,
    });
    expect(new Date(got.startedAt).toISOString(), `worklog ${i}: startedAt`).toBe(w.startedAtUtc);
  });
}

// ---- Tương tác như người dùng ----

const dayPage = (page: Page) => page.getByTestId("worklog-day");
const totalOf = (page: Page) => page.getByTestId("worklog-day-total");
const rowsOf = (page: Page) => page.getByTestId("worklog-day-row");

async function expectState(page: Page, state: string, date?: string) {
  await expect(dayPage(page)).toHaveAttribute("data-state", state, T10);
  if (date) await expect(dayPage(page)).toHaveAttribute("data-date", date, T10);
}
/** Nhãn ngày (h2) "<Thứ>, DD/MM/YYYY", có hoặc không có nhãn "Hôm nay". */
async function expectLabel(page: Page, label: string, isToday: boolean) {
  const h2 = page.getByTestId("worklog-day-label");
  await expect(h2).toContainText(label);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${label}`) })).toBeVisible();
  if (isToday) await expect(page.getByTestId("worklog-day-today-mark")).toHaveText(TODAY_MARK);
  else await expect(page.getByTestId("worklog-day-today-mark")).toHaveCount(0);
}
async function expectTotal(page: Page, text: string, seconds: number) {
  await expect(totalOf(page)).toHaveText(`${text} đã log`);
  await expect(totalOf(page)).toHaveAttribute("data-seconds", String(seconds));
}

interface ExpectedRow {
  id: string;
  start: string;
  key: string;
  summary: string | null;
  duration: string;
  seconds: number;
  startedAtUtc: string;
}
async function expectRows(page: Page, rows: ExpectedRow[]) {
  await expect(rowsOf(page)).toHaveCount(rows.length);
  for (const [i, r] of rows.entries()) {
    const row = rowsOf(page).nth(i);
    await expect(row, `dòng ${i}`).toHaveAttribute("data-worklog-id", r.id);
    await expect(row.getByTestId("worklog-day-row-start")).toHaveText(r.start);
    const link = row.getByTestId("worklog-day-row-issue");
    await expect(link).toHaveText(r.key);
    await expect(link).toHaveAttribute("href", `${JIRA_URL}/browse/${r.key}`);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAttribute("rel", /noreferrer/);
    if (r.summary === null) await expect(row.getByTestId("worklog-day-row-summary")).toHaveCount(0);
    else await expect(row.getByTestId("worklog-day-row-summary")).toHaveText(r.summary);
    const duration = row.getByTestId("worklog-day-row-duration");
    await expect(duration).toHaveText(r.duration);
    await expect(duration).toHaveAttribute("data-seconds", String(r.seconds));
  }
}

const ROW_ABC_0900: ExpectedRow = { id: "10001", start: "09:00", key: "ABC-1", summary: SUMMARY_ABC, duration: "2h", seconds: 7200, startedAtUtc: "2026-12-11T02:00:00.000Z" };
const ROW_ABC_1300: ExpectedRow = { id: "10002", start: "13:00", key: "ABC-1", summary: SUMMARY_ABC, duration: "1h 30m", seconds: 5400, startedAtUtc: "2026-12-11T06:00:00.000Z" };
const ROW_OPS_1500: ExpectedRow = { id: "10004", start: "15:00", key: "OPS-7", summary: SUMMARY_OPS, duration: "3h", seconds: 10800, startedAtUtc: "2026-12-11T08:00:00.000Z" };
const ROW_OPS_1210: ExpectedRow = { id: "10006", start: "10:00", key: "OPS-7", summary: SUMMARY_OPS, duration: "2h", seconds: 7200, startedAtUtc: "2026-12-10T03:00:00.000Z" };
const MAI_TODAY_ROWS = [ROW_ABC_0900, ROW_ABC_1300, ROW_OPS_1500];

/** Mở trang ngày (có hoặc không có `?date=`) và trả response đọc worklog mà trang gửi. */
async function openDay(page: Page, query = ""): Promise<Body> {
  return readBy(page, () => page.goto(`${DAY_URL}${query}`));
}
/** Trang không có tổng, dòng worklog hay danh sách. */
async function expectNoTotal(page: Page) {
  await expect(totalOf(page)).toHaveCount(0);
  await expect(rowsOf(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-day-list")).toHaveCount(0);
}
/** Notice của ba trạng thái kết nối (không gọi Jira): không có thanh ngày, không có tổng, link tới trang Kết nối Jira. */
async function expectConnNotice(page: Page, reason: ConnReason) {
  await expectState(page, reason);
  const notice = page.getByTestId("worklog-day-notice");
  await expect(notice).toHaveAttribute("data-reason", reason);
  await expect(notice).toContainText(NOTICE[reason].title);
  await expect(notice).toContainText(NOTICE[reason].body);
  const link = page.getByTestId("worklog-day-connect-link");
  await expect(link).toHaveText(CONNECT_LINK);
  await expect(link).toHaveAttribute("href", HOME_URL);
  await expect(page.getByTestId("worklog-day-bar")).toHaveCount(0);
  await expect(page.getByTestId("worklog-day-error")).toHaveCount(0);
  await expectNoTotal(page);
}
async function expectApi409(api: APIRequestContext, error: string) {
  const r = await getWorklogs(api);
  expect(r.status, `${error}: ${r.text}`).toBe(409);
  expect(r.json).toEqual({ error });
}
async function expectBrowserTz(page: Page) {
  expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(BROWSER_TZ);
}

// ---------------------------------------------------------------------------

test("AC-1 Mở trang thấy tổng giờ hôm nay và worklog của chính mình", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_MAI });

  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
  const nav = page.getByTestId("app-sidebar").getByTestId("nav-worklog-day");
  await expect(nav).toHaveText(new RegExp(NAV_LABEL));
  const res = await readBy(page, () => nav.click());

  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expect(page.getByTestId("nav-worklog-day")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-worklog-home")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: H1 })).toBeVisible();
  await expectState(page, "ready", TODAY);
  await expectLabel(page, "Thứ Sáu, 11/12/2026", true);
  await expect(page.getByTestId("worklog-day-label")).toContainText("11/12/2026");
  await expect(page.getByTestId("worklog-day-label")).toContainText(TODAY_MARK);
  await expect(page.getByTestId("worklog-day-tz-note")).toHaveText(TZ_NOTE);
  await expectTotal(page, "6h 30m", 23400);
  await expect(page.getByTestId("worklog-day-read-at")).toHaveText("Cập nhật lúc 10:00");
  await expect(page.getByTestId("worklog-day-refresh")).toHaveText(REFRESH);
  await expectRows(page, MAI_TODAY_ROWS);
  // Tên truy cập của link ticket là khoá (GATE 2, làm rõ 9).
  await expect(page.getByRole("link", { name: "ABC-1", exact: true })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "OPS-7", exact: true })).toHaveCount(1);
  await expect(page.getByTestId("worklog-day-empty")).toHaveCount(0);

  expectDayDto(res, { date: TODAY, today: TODAY, totalSeconds: 23400, readTime: "10:00", worklogs: MAI_TODAY_ROWS });
  expect(await harness.jiraWorklogReads()).toBe(1);
});

test("AC-2 Ranh giới ngày theo giờ VN, không theo múi giờ trình duyệt hay hồ sơ Jira", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({
    token: T_MAI,
    jqlOffsetMinutes: 540,
    issues: [
      {
        key: "BND-1",
        summary: "Ranh giới nửa đêm",
        worklogs: [
          wl("20001", MAI_AUTHOR, "2026-12-11T00:15:00.000+0700", 1800),
          wl("20002", MAI_AUTHOR, "2026-12-10T17:30:00.000+0000", 3600),
          wl("20003", MAI_AUTHOR, "2026-12-12T00:00:00.000+0700", 600),
        ],
      },
      { key: "BND-2", summary: "Log từ hồ sơ giờ Nhật", worklogs: [wl("20004", MAI_AUTHOR, "2026-12-12T01:30:00.000+0900", 2700)] },
      { key: "BND-3", worklogs: [wl("20005", MAI_AUTHOR, "2026-12-10T23:30:00.000+0700", 3600)] },
    ],
  });

  const res11 = await openDay(page, `?date=${TODAY}`);
  await expectBrowserTz(page);
  await expectState(page, "ready", TODAY);
  await expectLabel(page, "Thứ Sáu, 11/12/2026", true);
  const rows11: ExpectedRow[] = [
    { id: "20001", start: "00:15", key: "BND-1", summary: "Ranh giới nửa đêm", duration: "30m", seconds: 1800, startedAtUtc: "2026-12-10T17:15:00.000Z" },
    { id: "20002", start: "00:30", key: "BND-1", summary: "Ranh giới nửa đêm", duration: "1h", seconds: 3600, startedAtUtc: "2026-12-10T17:30:00.000Z" },
    { id: "20004", start: "23:30", key: "BND-2", summary: "Log từ hồ sơ giờ Nhật", duration: "45m", seconds: 2700, startedAtUtc: "2026-12-11T16:30:00.000Z" },
  ];
  await expectTotal(page, "2h 15m", 8100);
  await expectRows(page, rows11);
  expectDayDto(res11, { date: TODAY, today: TODAY, totalSeconds: 8100, worklogs: rows11 });

  const res10 = await readBy(page, () => page.getByRole("button", { name: "Ngày trước: Thứ Năm, 10/12/2026" }).click());
  await expect(page).toHaveURL(/\/worklog-assistant\/day\?date=2026-12-10$/, T10);
  await expectState(page, "ready", "2026-12-10");
  await expectLabel(page, "Thứ Năm, 10/12/2026", false);
  const rows10: ExpectedRow[] = [
    { id: "20005", start: "23:30", key: "BND-3", summary: null, duration: "1h", seconds: 3600, startedAtUtc: "2026-12-10T16:30:00.000Z" },
  ];
  await expectTotal(page, "1h", 3600);
  await expectRows(page, rows10);
  expectDayDto(res10, { date: "2026-12-10", today: TODAY, totalSeconds: 3600, worklogs: rows10 });
  // Worklog 2026-12-12 00:00+0700 (id 20003) không thuộc ngày nào trong hai ngày trên.
  await expect(page.locator('[data-testid="worklog-day-row"][data-worklog-id="20003"]')).toHaveCount(0);
  expect(res11.text).not.toContain('"20003"');
  expect(await harness.jiraWorklogReads()).toBe(2);
});

test("AC-3 \"Hôm nay\" là ngày VN của đồng hồ server", async ({ page, context, baseURL, harness }) => {
  // 00:30 ngày 11/12 giờ VN = 09:30 ngày 10/12 ở Los Angeles.
  await standard(harness, page, "2026-12-10T17:30:00Z");
  await asConnectedMai(harness, page, context, baseURL!);

  const first = await openDay(page);
  await expectBrowserTz(page);
  await expectState(page, "empty", TODAY);
  await expectLabel(page, "Thứ Sáu, 11/12/2026", true);
  await expect(page.getByTestId("worklog-day-next")).toBeDisabled();
  await expect(page.getByTestId("worklog-day-today")).toHaveCount(0);
  await expect(page.getByTestId("worklog-day-prev")).toBeEnabled();
  await expect(page.getByTestId("worklog-day-picker")).toHaveAttribute("max", TODAY);
  await expect(page.getByTestId("worklog-day-read-at")).toHaveText("Cập nhật lúc 00:30");
  expect(first.status, first.text).toBe(200);
  expect(first.json).toMatchObject({ date: TODAY, today: TODAY, totalSeconds: 0, worklogs: [] });
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/);

  // 00:00 ngày 12/12 giờ VN.
  await harness.setClock("2026-12-11T17:00:00Z");
  const after = await readBy(page, () => page.getByTestId("worklog-day-refresh").click());
  await expectState(page, "empty", "2026-12-12");
  await expectLabel(page, "Thứ Bảy, 12/12/2026", true);
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/);
  await expect(page.getByTestId("worklog-day-next")).toBeDisabled();
  await expect(page.getByTestId("worklog-day-today")).toHaveCount(0);
  await expect(page.getByTestId("worklog-day-picker")).toHaveAttribute("max", "2026-12-12");
  await expect(page.getByTestId("worklog-day-read-at")).toHaveText("Cập nhật lúc 00:00");
  expect(after.json).toMatchObject({ date: "2026-12-12", today: "2026-12-12" });
});

test("AC-4 Chọn ngày", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_MAI });

  await openDay(page);
  await expectState(page, "ready", TODAY);
  await expectTotal(page, "6h 30m", 23400);
  expect(await harness.jiraWorklogReads()).toBe(1);

  // Ngày trước.
  await expect(page.getByRole("group", { name: "Chọn ngày xem worklog" })).toBeVisible();
  const prev = page.getByTestId("worklog-day-prev");
  await expect(prev).toHaveAccessibleName(/^Ngày trước/);
  await expect(prev).toHaveAttribute("aria-label", "Ngày trước: Thứ Năm, 10/12/2026");
  await readBy(page, () => prev.click());
  await expect(page).toHaveURL(/\/worklog-assistant\/day\?date=2026-12-10$/, T10);
  await expectState(page, "ready", "2026-12-10");
  await expectLabel(page, "Thứ Năm, 10/12/2026", false);
  await expectTotal(page, "2h", 7200);
  await expectRows(page, [ROW_OPS_1210]);
  expect(await harness.jiraWorklogReads()).toBe(2);

  // Ô chọn ngày.
  const picker = page.getByLabel("Chọn ngày", { exact: true });
  await expect(picker).toHaveAttribute("data-testid", "worklog-day-picker");
  await expect(picker).toHaveAttribute("type", "date");
  await expect(picker).toHaveAttribute("max", TODAY);
  await expect(picker).toHaveValue("2026-12-10");
  await readBy(page, () => picker.fill("2026-12-01"));
  await expect(page).toHaveURL(/\/worklog-assistant\/day\?date=2026-12-01$/, T10);
  await expectState(page, "empty", "2026-12-01");
  await expectLabel(page, "Thứ Ba, 01/12/2026", false);
  await expectTotal(page, "0h", 0);
  await expect(rowsOf(page)).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(3);

  // Ngày sau.
  const next = page.getByTestId("worklog-day-next");
  await expect(next).toHaveAccessibleName(/^Ngày sau/);
  await expect(next).toHaveAttribute("aria-label", "Ngày sau: Thứ Tư, 02/12/2026");
  await readBy(page, () => next.click());
  await expect(page).toHaveURL(/\/worklog-assistant\/day\?date=2026-12-02$/, T10);
  await expectState(page, "empty", "2026-12-02");
  await expectLabel(page, "Thứ Tư, 02/12/2026", false);
  expect(await harness.jiraWorklogReads()).toBe(4);

  // Hôm nay: bỏ `date` khỏi URL.
  const todayBtn = page.getByTestId("worklog-day-today");
  await expect(todayBtn).toHaveText(TODAY_MARK);
  await readBy(page, () => todayBtn.click());
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expectState(page, "ready", TODAY);
  await expectLabel(page, "Thứ Sáu, 11/12/2026", true);
  await expectTotal(page, "6h 30m", 23400);
  expect(await harness.jiraWorklogReads()).toBe(5);

  // Mở thẳng bằng địa chỉ.
  const direct = await openDay(page, "?date=2026-12-10");
  await expectState(page, "ready", "2026-12-10");
  await expectLabel(page, "Thứ Năm, 10/12/2026", false);
  await expectTotal(page, "2h", 7200);
  await expectRows(page, [ROW_OPS_1210]);
  expectDayDto(direct, { date: "2026-12-10", today: TODAY, totalSeconds: 7200, worklogs: [ROW_OPS_1210] });
  expect(await harness.jiraWorklogReads()).toBe(6);
});

test("AC-5 Ngày không có worklog", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  const res = await openDay(page);
  await expectState(page, "empty", TODAY);
  await expect(page.getByTestId("worklog-day-empty")).toHaveText(EMPTY);
  await expectTotal(page, "0h", 0);
  await expect(rowsOf(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-day-list")).toHaveCount(0);
  await expect(page.getByTestId("worklog-day-refresh")).toBeVisible();
  expect(res.status, res.text).toBe(200);
  expect(res.json).toMatchObject({ date: TODAY, today: TODAY, totalSeconds: 0, worklogs: [] });
  expect(await harness.jiraWorklogReads()).toBe(1);
});

test("AC-6 Làm mới đọc lại Jira, không cache", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_MAI });

  await openDay(page);
  await expectState(page, "ready", TODAY);
  await expectTotal(page, "6h 30m", 23400);
  await expect(page.getByTestId("worklog-day-read-at")).toHaveText("Cập nhật lúc 10:00");
  expect(await harness.jiraWorklogReads()).toBe(1);

  // Giả log tay trên Jira: thêm một worklog của mai trên ABC-1.
  const abc = DATA_MAI[0]!;
  const withManual: JiraIssueSeed[] = [
    { ...abc, worklogs: [...abc.worklogs, wl("10007", MAI_AUTHOR, "2026-12-11T16:00:00.000+0700", 1800)] },
    DATA_MAI[1]!,
  ];
  await harness.setJiraWorklogs({ token: T_MAI, issues: withManual });
  await harness.setClock("2026-12-11T04:15:00Z");
  await readBy(page, () => page.getByTestId("worklog-day-refresh").click());
  await expectTotal(page, "7h", 25200);
  const manual: ExpectedRow = { id: "10007", start: "16:00", key: "ABC-1", summary: SUMMARY_ABC, duration: "30m", seconds: 1800, startedAtUtc: "2026-12-11T09:00:00.000Z" };
  await expectRows(page, [...MAI_TODAY_ROWS, manual]);
  await expect(page.getByTestId("worklog-day-read-at")).toHaveText("Cập nhật lúc 11:15");
  await expect(page.getByTestId("worklog-day-refresh")).toHaveText(REFRESH);
  expect(await harness.jiraWorklogReads()).toBe(2);

  // Sang trang Kết nối Jira rồi quay lại: đọc lại khi mở trang.
  await page.getByTestId("nav-worklog-home").click();
  await expect(page).toHaveURL(/\/worklog-assistant$/, T10);
  await expect(page.getByTestId("worklog-home")).toBeVisible(T10);
  await readBy(page, () => page.getByTestId("nav-worklog-day").click());
  await expectState(page, "ready", TODAY);
  await expectTotal(page, "7h", 25200);
  expect(await harness.jiraWorklogReads()).toBe(3);

  // Đổi focus cửa sổ không gọi Jira.
  const reads: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === WORKLOGS_API) reads.push(r.url());
  });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  // Một request đi sau mọi request mà sự kiện trên có thể đã gây ra: chờ nó xong rồi mới đếm.
  await page.evaluate(async () => {
    await fetch("/api/health");
  });
  expect(reads, "không đọc lại worklog khi focus").toEqual([]);
  await expectTotal(page, "7h", 25200);
  expect(await harness.jiraWorklogReads()).toBe(3);
});

test("AC-7 Ngày không hợp lệ hoặc trong tương lai", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);

  for (const bad of ["2026-12-12", "2026-02-30", "hom-nay", "1999-12-31"]) {
    await page.goto(`${DAY_URL}?date=${bad}`);
    await expectState(page, "invalid_date");
    const notice = page.getByTestId("worklog-day-invalid");
    await expect(notice, bad).toContainText(INVALID.title);
    await expect(notice, bad).toContainText(INVALID.body);
    const back = page.getByTestId("worklog-day-back-today");
    await expect(back, bad).toHaveText(BACK_TODAY);
    await expect(back, bad).toHaveAttribute("href", DAY_URL);
    await expect(page.getByTestId("worklog-day-bar"), bad).toHaveCount(0);
    await expectNoTotal(page);

    const api = await getWorklogs(page.request, `?date=${bad}`);
    expect(api.status, `${bad}: ${api.text}`).toBe(400);
    expect(api.json, bad).toEqual({ error: "invalid_date", today: TODAY });
  }
  expect(await harness.jiraWorklogReads()).toBe(0);

  // "Về hôm nay" dẫn tới trang không có `date`.
  await readBy(page, () => page.getByTestId("worklog-day-back-today").click());
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expectState(page, "empty", TODAY);
  await expectTotal(page, "0h", 0);
  expect(await harness.jiraWorklogReads()).toBe(1);
});

test("AC-8 Chưa đặt địa chỉ, chưa kết nối, cần nhập lại: không gọi Jira", async ({ page, context, baseURL, browser, harness }) => {
  await harness.setClock(NOW);
  await seedMyself(harness);
  await createMember(harness, MAI, WORKLOG_ONLY);
  await actAs(harness, context, baseURL!, MAI);

  // Địa chỉ Jira chưa đặt.
  await page.goto(DAY_URL);
  await expectConnNotice(page, "unset");
  await expectApi409(page.request, "jira_url_not_set");

  // Mai chưa lưu token.
  const admin = await pageAs(browser, harness, baseURL!, ADMIN);
  await seedJiraUrl(admin.page.request);
  await admin.ctx.close();
  await page.goto(DAY_URL);
  await expectConnNotice(page, "not_connected");
  await expectApi409(page.request, "not_connected");
  await page.getByTestId("worklog-day-connect-link").click();
  await expect(page).toHaveURL(/\/worklog-assistant$/, T10);
  await expect(page.getByTestId("worklog-home")).toBeVisible(T10);

  // Mai cần nhập lại (khoá chủ mất).
  await connectViaApi(page.request, T_MAI);
  const myselfAfterConnect = await harness.jiraMyselfCalls();
  await harness.setAiMasterKey("lost");
  await page.goto(DAY_URL);
  await expectConnNotice(page, "needs_reentry");
  await expectApi409(page.request, "needs_reentry");

  expect(await harness.jiraWorklogReads()).toBe(0);
  expect(await harness.jiraMyselfCalls()).toBe(myselfAfterConnect);
});

test("AC-9 Jira từ chối token khi đọc (401)", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({ token: T_MAI, status: 401 });

  const res = await openDay(page);
  expect(res.status, res.text).toBe(422);
  expect(res.json).toEqual({ error: "jira_read_failed", read: { kind: "unauthorized" } });
  expectNoSecrets(res.text, "422 unauthorized");
  await expectConnNotice(page, "needs_reentry");

  // Trang Kết nối Jira: cần nhập lại, lý do jira_rejected (089).
  await page.goto(HOME_URL);
  const conn = page.getByTestId("worklog-jira-connection");
  await expect(conn).toHaveAttribute("data-state", "needs_reentry", T10);
  await expect(conn).toHaveAttribute("data-reason", "jira_rejected");

  // Tải lại trang Worklog theo ngày: 409, không gọi Jira nữa.
  const again = await openDay(page);
  expect(again.status, again.text).toBe(409);
  expect(again.json).toEqual({ error: "needs_reentry" });
  await expectConnNotice(page, "needs_reentry");
  expect(await harness.jiraWorklogReads()).toBe(1);
});

interface ErrorCase {
  name: string;
  /** Kịch bản `listWorklogs` của T_MAI (D-10), không kèm `token`. */
  script: { status: number } | { redirect: number } | { notJira: true } | { unreachable: "timeout" | "dns" } | { limit: "too_large" | "too_many_issues" | "too_many_worklogs" | "incomplete" };
  read: Record<string, unknown>;
  title: string;
  body: string;
}
const ERROR_CASES: ErrorCase[] = [
  {
    name: "403",
    script: { status: 403 },
    read: { kind: "forbidden" },
    title: "Jira từ chối quyền truy cập (403)",
    body: "Token có thể vẫn đúng. Đăng nhập Jira trên trình duyệt để xem tài khoản có bị khoá hoặc đang yêu cầu CAPTCHA không; nếu vẫn lỗi, báo admin.",
  },
  { name: "400", script: { status: 400 }, read: { kind: "http", status: 400 }, title: "Jira không chạy được truy vấn worklog (400)", body: "Jira này có thể không nhận cách app tìm worklog. Báo admin." },
  { name: "429", script: { status: 429 }, read: { kind: "http", status: 429 }, title: "Jira đang giới hạn số yêu cầu (429)", body: "Đợi ít phút rồi thử lại." },
  { name: "503", script: { status: 503 }, read: { kind: "http", status: 503 }, title: "Jira trả lỗi (HTTP 503)", body: "Thử lại sau; nếu vẫn lỗi, báo admin." },
  { name: "redirect 302", script: { redirect: 302 }, read: { kind: "redirect" }, title: "Jira chuyển hướng sang trang khác", body: ADMIN_ASK },
  {
    name: "notJira",
    script: { notJira: true },
    read: { kind: "not_jira" },
    title: "Phản hồi không phải của Jira",
    body: "Có phản hồi nhưng không đúng dạng của Jira, có thể là proxy hoặc một trang khác. Báo admin kiểm tra địa chỉ Jira.",
  },
  {
    name: "unreachable timeout",
    script: { unreachable: "timeout" },
    read: { kind: "unreachable", reason: "timeout" },
    title: "Không kết nối được tới Jira",
    body: "Jira phản hồi quá chậm, chưa đọc xong worklog trong 30 giây. Thử lại sau; nếu vẫn lỗi, báo admin.",
  },
  { name: "unreachable dns", script: { unreachable: "dns" }, read: { kind: "unreachable", reason: "dns" }, title: "Không kết nối được tới Jira", body: "Máy chạy app không tìm thấy tên máy của Jira. Báo admin." },
  {
    name: "too_large",
    script: { limit: "too_large" },
    read: { kind: "too_large" },
    title: "Dữ liệu worklog quá lớn để đọc",
    body: "Một ticket có quá nhiều worklog (thường là ticket log work chung của cả team), vượt giới hạn app đọc một lần. Báo admin.",
  },
  {
    name: "too_many_issues",
    script: { limit: "too_many_issues" },
    read: { kind: "too_many_issues" },
    title: "Quá nhiều ticket để đọc",
    body: "Bạn có worklog trên hơn 50 ticket trong 3 ngày quanh ngày này, vượt giới hạn app đọc một lần. Báo admin.",
  },
  {
    name: "too_many_worklogs",
    script: { limit: "too_many_worklogs" },
    read: { kind: "too_many_worklogs" },
    title: "Một ticket có quá nhiều worklog",
    body: "Một ticket có hơn 5000 worklog, vượt giới hạn app đọc một lần. Báo admin.",
  },
  {
    name: "incomplete",
    script: { limit: "incomplete" },
    read: { kind: "incomplete" },
    title: "Jira trả thiếu dữ liệu",
    body: "Jira không trả đủ worklog theo từng trang như app cần. Thử lại; nếu vẫn lỗi, báo admin.",
  },
];

test("AC-10 Lỗi Jira khác: không hiện tổng, không đổi kết nối", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asConnectedMai(harness, page, context, baseURL!);
  const myselfBefore = await harness.jiraMyselfCalls();

  let reads = 0;
  for (const [i, c] of ERROR_CASES.entries()) {
    await harness.setJiraWorklogs({ token: T_MAI, ...c.script } as JiraWorklogsScript);
    let res: Body;
    if (i === 0) {
      // Mở trang không có `date`: chưa biết ngày, chỉ ô chọn ngày bật.
      res = await openDay(page);
    } else if (c.name === "429") {
      // Mở trang có `?date=` (artboard DayError): ba nút ngày bật, ô chọn ngày không có `max`.
      res = await openDay(page, "?date=2026-12-10");
    } else {
      // Thử lại trên trang lỗi đang mở.
      const retry = page.getByTestId("worklog-day-retry");
      await expect(retry, c.name).toHaveText(RETRY);
      res = await readBy(page, () => retry.click());
    }
    reads += 1;

    expect(res.status, `${c.name}: ${res.text}`).toBe(422);
    expect(res.json, c.name).toEqual({ error: "jira_read_failed", read: c.read });
    expectNoSecrets(res.text, `${c.name}: 422`);

    await expectState(page, "error");
    const err = page.getByTestId("worklog-day-error");
    await expect(err, c.name).toHaveAttribute("data-kind", c.read.kind as string);
    if (c.read.kind === "http") await expect(err, c.name).toHaveAttribute("data-status", String(c.read.status));
    else await expect(err, c.name).not.toHaveAttribute("data-status", /.*/);
    if (c.read.kind === "unreachable") await expect(err, c.name).toHaveAttribute("data-reason", c.read.reason as string);
    else await expect(err, c.name).not.toHaveAttribute("data-reason", /.*/);
    await expect(err, c.name).toHaveAttribute("role", "alert");
    await expect(err, c.name).toContainText(c.title);
    await expect(err, c.name).toContainText(c.body);
    await expect(err, c.name).toContainText(NO_TOTAL_LINE);
    await expect(page.getByTestId("worklog-day-retry"), c.name).toHaveText(RETRY);
    await expect(page.getByTestId("worklog-day-notice"), c.name).toHaveCount(0);
    await expectNoTotal(page);

    if (i === 0) {
      await expect(page.getByTestId("worklog-day-label")).toHaveText("Hôm nay");
      await expect(page.getByTestId("worklog-day-today-mark")).toHaveCount(0);
      await expect(page.getByTestId("worklog-day-prev")).toBeDisabled();
      await expect(page.getByTestId("worklog-day-next")).toBeDisabled();
      await expect(page.getByTestId("worklog-day-today")).toBeDisabled();
      await expect(page.getByTestId("worklog-day-picker")).toBeEnabled();
    }
    if (c.name === "429") {
      await expect(page).toHaveURL(/\/worklog-assistant\/day\?date=2026-12-10$/);
      await expect(dayPage(page)).toHaveAttribute("data-date", "2026-12-10");
      await expect(page.getByTestId("worklog-day-prev")).toBeEnabled();
      await expect(page.getByTestId("worklog-day-next")).toBeEnabled();
      await expect(page.getByTestId("worklog-day-today")).toBeEnabled();
      await expect(page.getByTestId("worklog-day-picker")).toBeEnabled();
      await expect(page.getByTestId("worklog-day-picker")).not.toHaveAttribute("max", /.*/);
    }
  }
  expect(await harness.jiraWorklogReads()).toBe(reads);

  // Kết nối không đổi.
  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-jira-connection")).toHaveAttribute("data-state", "connected", T10);

  // Dữ liệu trở lại bình thường: Thử lại cho tổng.
  const back = await openDay(page);
  expect(back.status).toBe(422);
  await expectState(page, "error");
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_MAI });
  const ok = await readBy(page, () => page.getByTestId("worklog-day-retry").click());
  expect(ok.status, ok.text).toBe(200);
  await expectState(page, "ready", TODAY);
  await expectTotal(page, "6h 30m", 23400);
  await expectRows(page, MAI_TODAY_ROWS);
  await expect(page.getByTestId("worklog-day-error")).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(reads + 2);
  // Đọc worklog không gọi `myself` (D-2).
  expect(await harness.jiraMyselfCalls()).toBe(myselfBefore);
});

test("AC-11 Chỉ dữ liệu của chính người dùng, không lộ bí mật", async ({ page, context, baseURL, browser, harness }) => {
  await standard(harness, page);
  await createMember(harness, AN, WORKLOG_ONLY);
  const anId = await memberIdOf(page.request, AN);
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_MAI });
  // Dữ liệu T_AN: worklog riêng của an ngày 11/12 tổng 8h; trên cùng ticket có worklog của mai.
  await harness.setJiraWorklogs({
    token: T_AN,
    issues: [
      { ...DATA_MAI[0]!, worklogs: DATA_MAI[0]!.worklogs.filter((w) => w.author.key === J_MAI.key) },
      {
        key: "OPS-7",
        summary: SUMMARY_OPS,
        worklogs: [
          wl("10005", AN_AUTHOR, "2026-12-11T08:00:00.000+0700", 28800),
          wl("10004", MAI_AUTHOR, "2026-12-11T15:00:00.000+0700", 10800),
          wl("10006", MAI_AUTHOR, "2026-12-10T10:00:00.000+0700", 7200),
        ],
      },
    ],
  });

  const an = await pageAs(browser, harness, baseURL!, AN);
  await connectViaApi(an.page.request, T_AN);
  await asConnectedMai(harness, page, context, baseURL!);

  // mai
  const maiRes = await openDay(page);
  await expectState(page, "ready", TODAY);
  await expectTotal(page, "6h 30m", 23400);
  await expectRows(page, MAI_TODAY_ROWS);
  expectDayDto(maiRes, { date: TODAY, today: TODAY, totalSeconds: 23400, worklogs: MAI_TODAY_ROWS });
  const maiHtml = await page.content();
  expectNoSecrets(maiHtml, "HTML trang của mai");

  // an
  const anRes = await openDay(an.page);
  await expectState(an.page, "ready", TODAY);
  const anRow: ExpectedRow = { id: "10005", start: "08:00", key: "OPS-7", summary: SUMMARY_OPS, duration: "8h", seconds: 28800, startedAtUtc: "2026-12-11T01:00:00.000Z" };
  await expectTotal(an.page, "8h", 28800);
  await expectRows(an.page, [anRow]);
  expectDayDto(anRes, { date: TODAY, today: TODAY, totalSeconds: 28800, worklogs: [anRow] });
  for (const id of ["10001", "10002", "10004", "10006"]) expect(anRes.text, `an thấy worklog ${id} của mai`).not.toContain(`"${id}"`);
  expectNoSecrets(await an.page.content(), "HTML trang của an");

  // Không nhận định danh người được đọc hay tham số lặp từ request.
  const byId = await getWorklogs(page.request, `?date=${TODAY}&userId=${anId}`);
  expect(byId.status, byId.text).toBe(400);
  expect(byId.json).toEqual({ error: "invalid_input" });
  const twice = await getWorklogs(page.request, `?date=${TODAY}&date=2026-12-10`);
  expect(twice.status, twice.text).toBe(400);
  expect(twice.json).toEqual({ error: "invalid_input" });
  for (const r of [byId, twice]) expectNoSecrets(r.text, "400 invalid_input");

  await an.ctx.close();
});

test("AC-12 Quyền và admin", async ({ page, baseURL, browser, harness }) => {
  await standard(harness, page);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);

  // khach: chỉ được cấp translator.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  const forbidden = await getWorklogs(khach.page.request);
  expect(forbidden.status, forbidden.text).toBe(403);
  expect(forbidden.json).toEqual({ error: "forbidden" });
  await khach.page.goto(DAY_URL);
  const noAccess = khach.page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(noAccess).toHaveAttribute("data-reason", "tool");
  await expect(khach.page).toHaveURL(/\/worklog-assistant\/day$/);
  await expect(khach.page.getByTestId("worklog-day")).toHaveCount(0);
  await khach.ctx.close();
  expect(await harness.jiraWorklogReads()).toBe(0);

  // mai đã kết nối với DATA_MAI (để thấy admin không nhận dữ liệu của mai).
  await harness.setJiraWorklogs({ token: T_MAI, issues: DATA_MAI });
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectViaApi(mai.page.request, T_MAI);
  await mai.ctx.close();

  // Admin kết nối bằng token giả của chính admin, dữ liệu riêng (có cả một worklog của mai trên cùng ticket).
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
  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toBeVisible(T10);
  const res = await readBy(page, () => page.getByTestId("nav-worklog-day").click());
  await expectState(page, "ready", TODAY);
  const adminRow: ExpectedRow = { id: "40001", start: "14:00", key: "ADM-3", summary: "Họp kế hoạch", duration: "1h", seconds: 3600, startedAtUtc: "2026-12-11T07:00:00.000Z" };
  await expectTotal(page, "1h", 3600);
  await expectRows(page, [adminRow]);
  expectDayDto(res, { date: TODAY, today: TODAY, totalSeconds: 3600, worklogs: [adminRow] });
  expect(await harness.jiraWorklogReads()).toBe(1);
});

test("AC-13 Mục sidebar của tool", async ({ page, context, baseURL, harness }) => {
  const navIds = (p: Page) =>
    p
      .getByTestId("app-sidebar")
      .locator('[data-testid^="nav-worklog-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));

  // Admin.
  await page.goto("/");
  const group = page.getByTestId("app-sidebar").locator(`li[data-tool="${TOOL}"]`);
  await expect(group).toBeVisible(T10);
  await expect.poll(() => navIds(page), T10).toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules", "nav-worklog-jira-settings"]);
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-worklog-day")).toHaveText(/Worklog theo ngày/);
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-worklog-day")).toHaveAttribute("href", DAY_URL);
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-worklog-home")).toHaveText(/Kết nối Jira/);
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-worklog-jira-settings")).toHaveText(/Cài đặt Jira/);

  // Ở /worklog-assistant chỉ "Kết nối Jira" sáng.
  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toBeVisible(T10);
  await expect(page.getByTestId("nav-worklog-home")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-worklog-day")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-worklog-jira-settings")).not.toHaveAttribute("aria-current", "page");

  // Member mai: có Worklog theo ngày và Kết nối Jira, không có Cài đặt Jira.
  await createMember(harness, MAI, WORKLOG_ONLY);
  await actAs(harness, context, baseURL!, MAI);
  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toBeVisible(T10);
  await expect.poll(() => navIds(page), T10).toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules"]);
  await expect(page.getByTestId("nav-worklog-day")).toHaveText(/Worklog theo ngày/);
  await expect(page.getByTestId("nav-worklog-jira-settings")).toHaveCount(0);
  await expect(page.getByTestId("app-sidebar")).not.toContainText("Cài đặt Jira");
  await expect(page.getByTestId("nav-worklog-home")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-worklog-day")).not.toHaveAttribute("aria-current", "page");
});
