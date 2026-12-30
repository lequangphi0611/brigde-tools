// @story: 206
import { test, expect, type Harness, type JiraIssueSeed } from "../support/harness";
import type { APIRequestContext, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Tự log tới giờ hẹn và báo kết quả (206): banner `worklog-auto-log-banner`, kết quả ở trang ngày (`worklog-day-auto-log`),
 * bảng nháp lúc tới giờ và dòng chưa rõ (`worklog-board-entry-uncertain*`). App fake không có bộ hẹn giờ: đặt lịch trước giờ hẹn,
 * soạn nháp, chuyển đồng hồ rồi `harness.runAutoLog()`. Mỗi test kiểm trạng thái server trước, rồi mới kiểm màn.
 *
 * Trình duyệt ở America/Los_Angeles: màn nào tính ngày, giờ theo máy sẽ sai.
 */
test.use({ timezoneId: "America/Los_Angeles" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_PATH = "/worklog-assistant";
const DAY_PATH = `${HOME_PATH}/day`;
const dayUrl = (date: string) => `${DAY_PATH}?date=${date}`;
const chatUrl = (date: string) => `${HOME_PATH}/chat?date=${date}`;
const API = "/api/worklog-assistant";

// ---- Dữ liệu giả ----

/** 14:00 thứ Hai 28/12/2026 giờ VN. */
const MONDAY_NOW = "2026-12-28T07:00:00Z";
/** 14:00 thứ Ba 29/12 giờ VN. */
const NOW = "2026-12-29T07:00:00Z";
/** 10:00 thứ Tư 30/12 giờ VN: đúng giờ hẹn của nháp 29/12. */
const DUE = "2026-12-30T03:00:00Z";
/** 10:00 thứ Năm 31/12 giờ VN. */
const NEXT_DUE = "2026-12-31T03:00:00Z";
/** 14:00 thứ Sáu 25/12 giờ VN. */
const FRIDAY_NOW = "2026-12-25T07:00:00Z";
/** 10:00 thứ Hai 28/12 giờ VN: giờ hẹn chung của T6, T7, CN. */
const MONDAY_DUE = "2026-12-28T03:00:00Z";

const MON = "2026-12-28";
const TUE = "2026-12-29";
const WED = "2026-12-30";
const FRI = "2026-12-25";
const SAT = "2026-12-26";
const SUN = "2026-12-27";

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
/**
 * Jira đã có một worklog của mai ở SM-2, từ 07:00 để 8h vẫn còn chỗ xếp giờ cho dòng mới (app xếp giờ bắt đầu muộn nhất 16:00,
 * không còn chỗ thì dòng là "Chồng giờ" và không tự log).
 */
const jiraWithLogged = (date: string, seconds: number): JiraIssueSeed[] =>
  MAI_JIRA.map((i) => (i.key === "SM-2" ? { ...i, worklogs: [{ author: { key: J_MAI.key, name: J_MAI.name }, started: `${date}T07:00:00.000+0700`, timeSpentSeconds: seconds }] } : i));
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
  logTicket: string | null;
  durationMinutes: number | null;
  description: string;
  held?: true;
}
const line = (logTicket: string | null, durationMinutes: number | null, description: string): Line => ({ logTicket, durationMinutes, description });
const LOGIN = "ログイン画面の不具合を修正";
const MEETING = "朝会と仕様の確認";
const REVIEW = "プルリクエストのレビュー";
const DOCS = "設計書の更新";
const STUDY = "勉強会の資料作成";
/** Ba dòng sạch, tổng 7h. */
const CLEAN_7H = [line("SM-1", 240, LOGIN), line("SM-2", 120, MEETING), line("SM-1", 60, REVIEW)];

const PREFILL_DAYS = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" }));
/** Chỉ nháp thứ Ba: dời đồng hồ quá một ngày không kéo thêm ngày nháp khác vào. */
const TUESDAY_ONLY = [{ weekday: 2, time: "10:00", when: "next_workday" }];
const WEEKEND_DAYS = [5, 6, 7].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" }));

// ---- Copy (mục UI của spec 206) ----

const CLOSE_LABEL = "Đóng kết quả tự log";
const REMIND_NOW = "Đến giờ log work.";
const UNCERTAIN_TITLE = "Chưa rõ đã ghi chưa";
const UNCERTAIN_WHY = "Mất kết nối khi đang gửi, app không tự gửi lại.";
const REJECTED = "Jira từ chối ghi dòng này.";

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
  uncertain?: boolean;
}
const draftsOf = async (request: APIRequestContext, date: string): Promise<{ version: number; entries: DraftEntry[] }> => api(request, "GET", `${API}/drafts?date=${date}`);
const descriptionsOf = async (request: APIRequestContext, date: string) => (await draftsOf(request, date)).entries.map((e) => e.description);
/** Thêm dòng vào nháp một ngày chưa có dòng nào. */
async function addLines(request: APIRequestContext, date: string, lines: Line[]) {
  const day = await draftsOf(request, date);
  await api(request, "PUT", `${API}/drafts/${date}`, { baseVersion: day.version, entries: lines.map((l) => ({ id: null, workRef: null, ...l })) });
}
const enable = (request: APIRequestContext, days = PREFILL_DAYS) => api(request, "PUT", `${API}/auto-log/schedule`, { enabled: true, days, thresholdMinutes: 360 });
/** Kết quả server đã lưu cho một ngày nháp (`null` khi không có gì để báo). */
const resultOf = async (request: APIRequestContext, date: string): Promise<any> => (await api(request, "GET", `${API}/auto-log/result?date=${date}`)).result;

async function signIn(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Mai: key AI, Jira đã kết nối, bộ rule, lịch chưa đặt; `page` mang phiên mai. */
async function readyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string, now: string = NOW) {
  await harness.setClock(now);
  await api(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await api(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL });
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.createAccount({ username: MAI, password: PASSWORD, role: "member" });
  await harness.setAccess(MAI, [{ tool: TOOL }]);
  await signIn(harness, context, baseURL, MAI);
  await api(page.request, "PUT", "/api/account/ai-key", { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" });
  await api(page.request, "PUT", `${API}/connection`, { token: T_MAI });
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  await api(page.request, "PUT", `${API}/rules`, { baseVersion: null, rows: RULES });
}
/** Mai đã hẹn giờ và có nháp 29/12; đồng hồ vẫn ở 14:00 thứ Ba. */
async function scheduledTuesday(harness: Harness, page: Page, context: BrowserContext, baseURL: string, lines: Line[] = CLEAN_7H, days = PREFILL_DAYS) {
  await readyMai(harness, page, context, baseURL);
  await enable(page.request, days);
  await addLines(page.request, TUE, lines);
}
async function runAt(harness: Harness, now: string) {
  await harness.setClock(now);
  await harness.runAutoLog();
}
/** Máy khác: context trình duyệt mới, cùng người dùng. */
async function newPageAs(browser: Browser, harness: Harness, baseURL: string) {
  const context = await browser.newContext({ baseURL, timezoneId: "America/Los_Angeles" });
  await signIn(harness, context, baseURL, MAI);
  return { context, page: await context.newPage() };
}

type NotifyRecord = { title: string; body: string };
/** Thay `window.Notification` (đã cấp quyền) bằng lớp ghi lại mọi thông báo được tạo, như e2e 092. */
async function stubNotifications(context: BrowserContext): Promise<NotifyRecord[]> {
  const log: NotifyRecord[] = [];
  await context.exposeFunction("__e2eNotifyLog", (rec: NotifyRecord) => {
    log.push(rec);
  });
  await context.grantPermissions(["notifications"]);
  await context.addInitScript(() => {
    const w = window as unknown as { __e2eNotifyLog: (r: unknown) => Promise<void> };
    class E2ENotification extends EventTarget {
      static get permission() {
        return "granted";
      }
      static requestPermission() {
        return Promise.resolve("granted");
      }
      onclick: unknown = null;
      constructor(title: string, options?: { body?: string }) {
        super();
        void w.__e2eNotifyLog({ title, body: options?.body ?? "" });
      }
      close() {}
    }
    Object.defineProperty(window, "Notification", { configurable: true, writable: true, value: E2ENotification });
  });
  return log;
}

// ---- Locator ----

const banner = (page: Page) => page.getByTestId("worklog-auto-log-banner");
const bannerLink = (page: Page) => page.getByTestId("worklog-auto-log-banner-link");
const bannerClose = (page: Page) => page.getByTestId("worklog-auto-log-banner-close");
const dayResult = (page: Page) => page.getByTestId("worklog-day-auto-log");
const board = (page: Page) => page.getByTestId("worklog-board");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
/** Chỉ dùng cho dòng ở dạng đọc. */
const entryWith = (page: Page, description: string) => entries(page).filter({ hasText: description });
const auto = (page: Page) => page.getByTestId("worklog-board-auto-log");
const autoText = (page: Page) => page.getByTestId("worklog-board-auto-log-text");
const uncertainBlocks = (page: Page) => page.getByTestId("worklog-board-entry-uncertain");
const saveState = (page: Page) => page.getByTestId("worklog-board-save-state");

// ---- Thao tác ----

async function openBoard(page: Page, date: string = TUE) {
  await page.goto(chatUrl(date));
  await expectOnBoard(page, date);
}
async function expectOnBoard(page: Page, date: string) {
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
async function openDay(page: Page, date: string = TUE) {
  await page.goto(dayUrl(date));
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", /^(ready|empty)$/, T10);
}
async function expectBanner(page: Page, outcome: string, text: string, link: string) {
  await expect(banner(page)).toHaveAttribute("data-outcome", outcome, T10);
  await expect(banner(page)).toHaveCount(1);
  await expect(banner(page)).toContainText(text);
  await expect(bannerLink(page)).toHaveText(link);
}
async function expectDayResult(page: Page, outcome: string, text: string) {
  await expect(dayResult(page)).toHaveAttribute("data-outcome", outcome, T10);
  await expect(dayResult(page)).toContainText(text);
}
async function openRow(row: Locator) {
  if ((await row.getAttribute("data-mode")) !== "edit") await row.getByTestId("worklog-board-entry-edit").click();
  await expect(row).toHaveAttribute("data-mode", "edit");
}
/** Log tay cả ngày qua hộp log, rồi đóng hộp. */
async function logByHand(page: Page) {
  await openBoard(page);
  await page.getByTestId("worklog-board-log").click();
  const dialog = page.getByTestId("worklog-log-dialog");
  await expect(dialog).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("worklog-log-confirm").click();
  await expect(dialog).toHaveAttribute("data-state", "done", T10);
  await page.getByTestId("worklog-log-close").click();
  await expect(dialog).toHaveCount(0, T10);
}

// ---- 206 ----

test("206 AC-1 Log đủ", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setReminderAutoRefresh(true);
  await harness.setClock(DUE);
  // Trước khi tự log: badge đếm đúng một ngày thiếu giờ (29/12).
  await page.goto(HOME_PATH);
  const badge = page.getByTestId("worklog-short-days-badge");
  await expect(badge).toHaveText("1", T10);

  await harness.runAutoLog();
  const writes = await harness.jiraWrites();
  expect(writes.map((w) => [w.issueKey, (w.body as any).timeSpentSeconds, (w.body as any).comment])).toEqual([
    ["SM-1", 14_400, LOGIN],
    ["SM-2", 7_200, MEETING],
    ["SM-1", 3_600, REVIEW],
  ]);
  for (const w of writes) expect((w.body as any).started).toMatch(new RegExp(`^${TUE}T`));
  expect((await draftsOf(page.request, TUE)).entries).toEqual([]);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "logged", loggedLines: 3, loggedMinutes: 420, late: false });

  await page.reload();
  await expectBanner(page, "logged", "Đã tự log T3 29/12: 3 dòng, 7h", "Xem");
  await expect(bannerClose(page)).toHaveAccessibleName(CLOSE_LABEL);
  await expect(badge).toHaveCount(0, T10);

  await bannerLink(page).click();
  await expect(page).toHaveURL(new RegExp(`${DAY_PATH}\\?date=${TUE}`), T10);
  await expectDayResult(page, "logged", "Tự log 10:00 T4 30/12: 3 dòng, 7h");
  await expect(page.getByTestId("worklog-day-total")).toHaveAttribute("data-seconds", "25200");
  await expect(page.getByTestId("worklog-day-row")).toHaveCount(3);
});

test("206 AC-2 Log một phần", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!, [...CLEAN_7H, line(null, 60, DOCS), { ...line("SM-1", 30, STUDY), held: true }]);
  await runAt(harness, DUE);
  expect(await harness.jiraWrites()).toHaveLength(3);
  expect(await descriptionsOf(page.request, TUE)).toEqual([DOCS, STUDY]);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "partial", loggedLines: 3, leftLines: 2 });

  await page.goto(HOME_PATH);
  await expectBanner(page, "partial", "Đã tự log T3 29/12: 3 dòng, còn 2 dòng chưa log", "Xem");
  await bannerLink(page).click();
  await expectOnBoard(page, TUE);
  await expect(auto(page)).toHaveAttribute("data-state", "done", T10);
  await expect(auto(page)).toHaveAttribute("data-outcome", "partial");
  await expect(entries(page)).toHaveCount(2);
  await expect(entryWith(page, DOCS).getByTestId("worklog-board-entry-missing-ticket")).toBeVisible();
  await expect(entryWith(page, STUDY).getByTestId("worklog-board-entry-stay")).toContainText("Đang giữ");

  await openDay(page);
  await expectDayResult(page, "partial", "Tự log 10:00 T4 30/12: 3 dòng, 7h");
});

test("206 AC-2 Jira trả về sai ngày: vẫn tính đã log, kèm lời nhắc kiểm", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setJiraWrites({ token: T_MAI, steps: [], perIssue: { "SM-2": { ok: true, startedOverride: `${MON}T09:00:00.000+0700` } } });
  await runAt(harness, DUE);
  expect((await draftsOf(page.request, TUE)).entries).toEqual([]);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "logged", loggedLines: 3, checkLines: 1, checks: [{ issueKey: "SM-2", checks: ["day"] }] });

  await page.goto(HOME_PATH);
  await expectBanner(page, "logged", "Đã tự log T3 29/12: 3 dòng, 1 dòng cần kiểm", "Xem");
  await openDay(page);
  await expectDayResult(page, "logged", "Đã tự log 3 dòng, SM-2 lệch ngày trên Jira");
});

const THRESHOLD_CASES = [
  { name: "1h + 5h: đúng 6h là đủ", logged: 3600, lines: [line("SM-1", 300, LOGIN)], writes: 1, outcome: "logged", banner: "Đã tự log T3 29/12: 1 dòng, 5h" },
  { name: "0h + 5h30 + 2h khác: còn thiếu 30m", logged: 0, lines: [line("SM-1", 330, LOGIN), line(null, 120, DOCS)], writes: 0, outcome: "below_threshold", banner: "Chưa tự log T3 29/12: còn thiếu 30m" },
  { name: "8h + 1h: vẫn log dòng sạch", logged: 28_800, lines: [line("SM-1", 60, LOGIN)], writes: 1, outcome: "logged", banner: "Đã tự log T3 29/12: 1 dòng, 1h" },
  { name: "8h + 0h + 2h khác: không dòng nào sạch", logged: 28_800, lines: [line(null, 60, DOCS), line("XY-9", 60, STUDY)], writes: 0, outcome: "no_clean_line", banner: "Chưa tự log T3 29/12: 2 dòng cần xem" },
] as const;

for (const c of THRESHOLD_CASES) {
  test(`206 AC-3 So với ngưỡng (${c.name})`, async ({ page, context, baseURL, harness }) => {
    await readyMai(harness, page, context, baseURL!);
    if (c.logged > 0) await harness.setJiraWorklogs({ token: T_MAI, issues: jiraWithLogged(TUE, c.logged) });
    await enable(page.request);
    await addLines(page.request, TUE, [...c.lines]);
    await runAt(harness, DUE);
    expect(await harness.jiraWrites()).toHaveLength(c.writes);
    expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: c.outcome });

    await page.goto(HOME_PATH);
    await expectBanner(page, c.outcome, c.banner, "Xem");
    await bannerLink(page).click();
    if (c.writes > 0) {
      await expect(page).toHaveURL(new RegExp(`${DAY_PATH}\\?date=${TUE}`), T10);
    } else {
      await expectOnBoard(page, TUE);
      await expect(entries(page)).toHaveCount(c.lines.length);
    }
  });
}

test("206 AC-4 Nháp trống: nhắc ngày còn thiếu; ngày đã đủ và ngày đánh dấu nghỉ thì không", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!, "2026-12-27T07:00:00Z");
  // 28/12 đánh dấu nghỉ, 25/12 (vì thế hẹn 10:00 thứ Ba) và 29/12 đã log đủ 6h, 30/12 mới log 1h; không ngày nào có nháp.
  const seed = jiraWithLogged(TUE, 21_600).map((i) =>
    i.key === "SM-1"
      ? { ...i, worklogs: [[FRI, 21_600] as const, [WED, 3_600] as const].map(([date, timeSpentSeconds]) => ({ author: { key: J_MAI.key, name: J_MAI.name }, started: `${date}T09:00:00.000+0700`, timeSpentSeconds })) }
      : i,
  );
  await harness.setJiraWorklogs({ token: T_MAI, issues: seed });
  await enable(page.request);
  await api(page.request, "PUT", `${API}/days-off/${MON}`);
  await runAt(harness, "2026-12-29T03:00:00Z");
  await runAt(harness, DUE);
  await runAt(harness, NEXT_DUE);
  expect(await harness.jiraWrites()).toEqual([]);
  expect(await resultOf(page.request, FRI)).toBeNull();
  expect(await resultOf(page.request, MON)).toBeNull();
  expect(await resultOf(page.request, TUE)).toBeNull();
  expect(await resultOf(page.request, WED)).toMatchObject({ outcome: "empty_draft", missingMinutes: 300 });

  await page.goto(HOME_PATH);
  // Không phải banner gộp: các ngày kia không được nhắc.
  await expectBanner(page, "empty_draft", "Chưa tự log T4 30/12: chưa có nháp, thiếu 5h", "Soạn log");
  await bannerLink(page).click();
  await expectOnBoard(page, WED);
});

test("206 AC-5 App tắt lúc tới giờ: chạy lại trong 24 giờ thì log bù", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!, CLEAN_7H, TUESDAY_ONLY);
  // Lần chạy đầu tiên là 13:20 thứ Tư.
  await runAt(harness, "2026-12-30T06:20:00Z");
  expect(await harness.jiraWrites()).toHaveLength(3);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "logged", late: true });

  await page.goto(HOME_PATH);
  await expectBanner(page, "logged", "Đã tự log muộn T3 29/12: 3 dòng, 7h", "Xem");
  await openDay(page);
  await expectDayResult(page, "logged", "Tự log muộn 13:20 T4 30/12: 3 dòng, 7h");
});

test("206 AC-5 App tắt lúc tới giờ: quá 24 giờ thì không log, báo lỡ hẹn", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!, CLEAN_7H, TUESDAY_ONLY);
  await runAt(harness, "2026-12-31T03:30:00Z");
  expect(await harness.jiraWrites()).toEqual([]);
  expect((await draftsOf(page.request, TUE)).entries).toHaveLength(3);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "missed", late: true });

  await page.goto(HOME_PATH);
  await expectBanner(page, "missed", "Chưa tự log T3 29/12: app tắt quá 24 giờ", "Xem");
  await bannerLink(page).click();
  await expectOnBoard(page, TUE);
  await expect(entries(page)).toHaveCount(3);
  await expect(page.getByTestId("worklog-board-log")).toBeEnabled();
  await openDay(page);
  await expectDayResult(page, "missed", "Không tự log: app tắt quá 24 giờ");
});

test("206 AC-6 Nháp vừa lưu thì đợi; giữ lại dòng trong lúc đợi có hiệu lực ngay", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await enable(page.request);
  // Lưu lúc 09:58 thứ Tư.
  await harness.setClock("2026-12-30T02:58:00Z");
  await addLines(page.request, TUE, [line("SM-1", 240, LOGIN), line("SM-2", 180, MEETING), line("SM-1", 60, REVIEW)]);
  await runAt(harness, DUE);
  expect(await harness.jiraWrites()).toEqual([]);

  await openBoard(page);
  await expect(auto(page)).toHaveAttribute("data-state", "waiting_idle", T10);
  await expect(autoText(page)).toHaveText("Tới giờ, đợi bạn sửa xong");
  await page.getByTestId("worklog-board-auto-log-toggle").click();
  const detail = page.getByTestId("worklog-board-auto-log-detail");
  await expect(detail).toContainText("sau 5 phút không có thay đổi");
  await expect(detail).toContainText("Thứ Ba, 29/12");
  await expect(page.getByTestId("worklog-board-hold-day")).toHaveText("Giữ lại cả ngày");

  const row = entries(page).nth(2);
  await openRow(row);
  await row.getByTestId("worklog-board-entry-hold").click();
  await expect.poll(async () => (await draftsOf(page.request, TUE)).entries[2]?.held, T10).toBe(true);
  await runAt(harness, "2026-12-30T03:06:00Z");
  expect((await harness.jiraWrites()).map((w) => (w.body as any).comment)).toEqual([LOGIN, MEETING]);

  await page.goto(HOME_PATH);
  await expectBanner(page, "partial", "Đã tự log T3 29/12: 2 dòng, còn 1 dòng chưa log", "Xem");
});

test("206 AC-6 App log xong lúc bảng nháp đang mở: bỏ dòng đã log, giữ dòng vừa gõ thêm", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setClock(DUE);
  await openBoard(page);
  await expect(entries(page)).toHaveCount(3);

  // Lần tự lưu của dòng mới bị giữ lại trên đường đi, tới sau khi app đã log xong.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route(`**${API}/drafts/${TUE}`, async (route) => {
    if (route.request().method() === "PUT" && !held) {
      held = true;
      await released;
    }
    await route.continue();
  });
  await page.getByTestId("worklog-board-add").click();
  const added = entries(page).last();
  await added.getByTestId("worklog-board-entry-ticket").fill("SM-1");
  await added.getByTestId("worklog-board-entry-duration").fill("30m");
  await added.getByTestId("worklog-board-entry-description").fill(DOCS);
  await expect.poll(() => held, T10).toBe(true);

  await harness.runAutoLog();
  expect(await harness.jiraWrites()).toHaveLength(3);
  release();

  await expect(entries(page)).toHaveCount(1, T10);
  await expect(page.getByTestId("worklog-board-conflict")).toHaveCount(0);
  await expect(saveState(page)).toHaveAttribute("data-state", "saved", T10);
  await expect.poll(() => descriptionsOf(page.request, TUE), T10).toEqual([DOCS]);
});

test("206 AC-6 Bảng nháp đang mở, không gõ gì: app log xong thì dòng tự biến, khối Đã log và tổng có dòng mới", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setClock(DUE);
  await openBoard(page);
  await expect(entries(page)).toHaveCount(3);
  const loggedRows = page.getByTestId("worklog-board-logged-row");
  await expect(page.getByTestId("worklog-board-logged-empty")).toBeVisible(T10);

  await harness.runAutoLog();
  expect(await harness.jiraWrites()).toHaveLength(3);

  await expect(entries(page)).toHaveCount(0, T10);
  await expect(loggedRows).toHaveCount(3, T10);
  const total = page.getByTestId("worklog-board-total");
  await expect(total).toHaveAttribute("data-logged-seconds", "25200", T10);
  await expect(total).toHaveAttribute("data-draft-minutes", "0");
  await expect(page.getByTestId("worklog-board-conflict")).toHaveCount(0);
});

test("206 AC-6 Dòng đang sửa dở mà app log bản đã lưu: bỏ dòng, nói rõ, không ghi lại", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setClock(DUE);
  await openBoard(page);
  await expect(entries(page)).toHaveCount(3);

  // Lần tự lưu của chữ đang sửa bị giữ lại trên đường đi, tới sau khi app đã log xong.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route(`**${API}/drafts/${TUE}`, async (route) => {
    if (route.request().method() === "PUT" && !held) {
      held = true;
      await released;
    }
    await route.continue();
  });
  const row = entries(page).nth(1);
  await openRow(row);
  await row.getByTestId("worklog-board-entry-description").fill(DOCS);
  await expect.poll(() => held, T10).toBe(true);

  await harness.runAutoLog();
  release();

  await expect(saveState(page)).toContainText("Dòng 2 đã log theo bản đã lưu", T10);
  await expect(entries(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-board-conflict")).toHaveCount(0);
  await page.reload();
  await expectOnBoard(page, TUE);
  await expect(entries(page)).toHaveCount(0);
  expect((await draftsOf(page.request, TUE)).entries).toEqual([]);
  expect((await harness.jiraWrites()).map((w) => (w.body as any).comment), "không ghi trùng").toEqual([LOGIN, MEETING, REVIEW]);
});

test("206 AC-6 Ô sai chưa lưu được: cảnh báo trước, tới giờ log bản đã lưu", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await openBoard(page);
  const row = entries(page).nth(1);
  await openRow(row);
  await row.getByTestId("worklog-board-entry-duration").fill("abc");
  await row.getByTestId("worklog-board-entry-duration").blur();
  await expect(row.getByTestId("worklog-board-entry-error")).toBeVisible(T10);

  await expect(auto(page)).toHaveAttribute("data-state", "unsaved_error", T10);
  await expect(autoText(page)).toHaveText("Dòng 2 chưa lưu, sẽ log bản cũ");
  await runAt(harness, DUE);
  expect((await harness.jiraWrites()).map((w) => (w.body as any).timeSpentSeconds)).toEqual([14_400, 7_200, 3_600]);
});

test("206 AC-7 Không dùng được kết nối Jira; kết nối lại thì ngày đã lỡ log tay, ngày sau tự log", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await api(page.request, "DELETE", `${API}/connection`, {});
  await runAt(harness, DUE);
  expect(await harness.jiraWrites()).toEqual([]);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "connection" });

  await page.goto(dayUrl(TUE));
  await expectBanner(page, "connection", "Chưa tự log T3 29/12: mất kết nối Jira", "Kết nối lại");
  await bannerLink(page).click();
  await expect(page.getByTestId("worklog-jira-token-form")).toBeVisible(T10);

  await api(page.request, "PUT", `${API}/connection`, { token: T_MAI });
  await addLines(page.request, WED, [line("SM-1", 360, STUDY)]);
  await runAt(harness, NEXT_DUE);
  expect((await harness.jiraWrites()).map((w) => (w.body as any).comment)).toEqual([STUDY]);
  expect((await draftsOf(page.request, TUE)).entries).toHaveLength(3);
  await openDay(page);
  await expectDayResult(page, "connection", "Không tự log: mất kết nối Jira");
});

test("206 AC-8 Jira không trả lời: thử lại mỗi 10 phút trong 1 giờ rồi báo", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setJiraWorklogs({ token: T_MAI, unreachable: "timeout" });
  await runAt(harness, DUE);
  await openBoard(page);
  await expect(auto(page)).toHaveAttribute("data-state", "retrying", T10);
  await expect(autoText(page)).toHaveText("Jira chưa trả lời, thử lại 10:10");

  for (const minute of ["03:10", "03:20", "03:30", "03:40", "03:50", "04:00"]) await runAt(harness, `${WED}T${minute}:00Z`);
  expect(await harness.jiraWrites()).toEqual([]);
  expect((await draftsOf(page.request, TUE)).entries).toHaveLength(3);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "jira_error" });

  await page.goto(HOME_PATH);
  await expectBanner(page, "jira_error", "Chưa tự log T3 29/12: Jira không trả lời", "Xem");
  await bannerLink(page).click();
  await expectOnBoard(page, TUE);
  await expect(autoText(page)).toHaveText("Không tự log: Jira không trả lời", T10);
});

test("206 AC-8 Jira từ chối riêng một dòng: dòng khác vẫn log, dòng đó ở lại kèm câu của Jira", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  const SAYS = "この課題には作業ログを追加できません";
  await harness.setJiraWrites({ token: T_MAI, steps: [], perIssue: { "SM-2": { status: 400, errorMessages: [SAYS] } } });
  await runAt(harness, DUE);
  expect(await descriptionsOf(page.request, TUE)).toEqual([MEETING]);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "partial", loggedLines: 2, leftLines: 1 });

  await page.goto(HOME_PATH);
  await expectBanner(page, "partial", "Đã tự log T3 29/12: 2 dòng, còn 1 dòng chưa log", "Xem");
  await bannerLink(page).click();
  await expectOnBoard(page, TUE);
  const row = entryWith(page, MEETING);
  await expect(row).toContainText(REJECTED, T10);
  await expect(row).toContainText(SAYS);
});

test("206 AC-8 Jira mất kết nối sau khi đã ghi một dòng: dừng, nói đã log và còn mấy dòng", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ ok: true }, { status: 401 }] });
  await runAt(harness, DUE);
  await runAt(harness, "2026-12-30T03:10:00Z");
  expect((await harness.jiraWrites()).map((w) => (w.body as any).comment), "không thử lại").toEqual([LOGIN, MEETING]);
  expect(await descriptionsOf(page.request, TUE)).toEqual([MEETING, REVIEW]);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "partial", stopped: "unauthorized", loggedLines: 1, leftLines: 2 });

  await page.goto(HOME_PATH);
  await expectBanner(page, "partial", "Đã tự log T3 29/12: 1 dòng, còn 2 dòng chưa log", "Xem");
  await openBoard(page);
  await expect(autoText(page)).toHaveText("Đã tự log 1 dòng rồi mất kết nối Jira", T10);
  await page.goto(dayUrl(TUE));
  await expectDayResult(page, "partial", "Đã tự log 1 dòng rồi mất kết nối Jira");
});

/** Tự log mà dòng thứ hai (MEETING, SM-2) mất kết nối khi đang gửi. */
async function autoLogLeavingUncertain(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await scheduledTuesday(harness, page, context, baseURL);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ ok: true }, { unreachable: "timeout" }] });
  await runAt(harness, DUE);
  const day = await draftsOf(page.request, TUE);
  expect(day.entries.map((e) => [e.description, e.uncertain === true])).toEqual([
    [MEETING, true],
    [REVIEW, false],
  ]);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "uncertain", loggedLines: 1, uncertainLines: 1 });
}
async function expectUncertain(page: Page, description: string, ticket: string) {
  const block = entryWith(page, description).getByTestId("worklog-board-entry-uncertain");
  await expect(block).toContainText(UNCERTAIN_TITLE, T10);
  await expect(block).toContainText(UNCERTAIN_WHY);
  const link = entryWith(page, description).getByTestId("worklog-board-entry-uncertain-jira");
  await expect(link).toHaveText(`Mở ${ticket} trên Jira`);
  await expect(link).toHaveAttribute("href", `${JIRA_URL}/browse/${ticket}`);
  await expect(entryWith(page, description).getByTestId("worklog-board-entry-uncertain-logged")).toHaveText("Đã có, xoá khỏi nháp");
  await expect(entryWith(page, description).getByTestId("worklog-board-entry-uncertain-not-logged")).toHaveText("Chưa có, giữ để log");
  await expect(uncertainBlocks(page)).toHaveCount(1);
}

test("206 AC-9 Dòng chưa rõ do tự log: dấu còn sau tải lại và sửa; Đã có thì xoá khỏi nháp", async ({ page, context, baseURL, harness }) => {
  await autoLogLeavingUncertain(harness, page, context, baseURL!);

  await page.goto(HOME_PATH);
  await expectBanner(page, "uncertain", "Đã tự log T3 29/12: 1 dòng, 1 dòng chưa rõ", "Xem");
  await bannerLink(page).click();
  await expectOnBoard(page, TUE);
  await expectUncertain(page, MEETING, "SM-2");
  await page.reload();
  await expectOnBoard(page, TUE);
  await expectUncertain(page, MEETING, "SM-2");

  const row = entries(page).nth(0);
  await openRow(row);
  await row.getByTestId("worklog-board-entry-description").fill(STUDY);
  await expect.poll(() => descriptionsOf(page.request, TUE), T10).toEqual([STUDY, REVIEW]);
  await page.reload();
  await expectOnBoard(page, TUE);
  await expectUncertain(page, STUDY, "SM-2");
  await runAt(harness, NEXT_DUE);
  expect(await harness.jiraWrites(), "không tự gửi lại").toHaveLength(2);

  await openDay(page);
  await expectDayResult(page, "uncertain", "Đã tự log 1 dòng, 1 dòng chưa rõ");
  await openBoard(page);
  await page.getByTestId("worklog-board-entry-uncertain-logged").click();
  await expect(entries(page)).toHaveCount(1, T10);
  await expect.poll(() => descriptionsOf(page.request, TUE), T10).toEqual([REVIEW]);
});

test("206 AC-9 Xoá dòng chưa rõ rồi Hoàn tác thì dấu vẫn còn; Chưa có thì dùng tiếp như dòng thường", async ({ page, context, baseURL, harness }) => {
  await autoLogLeavingUncertain(harness, page, context, baseURL!);
  await openBoard(page);
  await expectUncertain(page, MEETING, "SM-2");

  await entryWith(page, MEETING).getByTestId("worklog-board-entry-delete").click();
  await expect.poll(() => descriptionsOf(page.request, TUE), T10).toEqual([REVIEW]);
  await page.getByTestId("worklog-board-undo").click();
  await expect.poll(() => descriptionsOf(page.request, TUE), T10).toEqual([MEETING, REVIEW]);
  await page.reload();
  await expectOnBoard(page, TUE);
  await expectUncertain(page, MEETING, "SM-2");

  await page.getByTestId("worklog-board-entry-uncertain-not-logged").click();
  await expect(uncertainBlocks(page)).toHaveCount(0, T10);
  await expect(entries(page)).toHaveCount(2);
  await expect.poll(async () => (await draftsOf(page.request, TUE)).entries.some((e) => e.uncertain === true), T10).toBe(false);
  await page.reload();
  await expectOnBoard(page, TUE);
  await expect(entries(page)).toHaveCount(2);
  await expect(uncertainBlocks(page)).toHaveCount(0);
});

test("206 AC-9 Dòng chưa rõ do log tay: dấu còn sau tải lại, app không tự log dòng đó", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!, [line("SM-1", 360, LOGIN)]);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ unreachable: "timeout" }] });
  await logByHand(page);
  expect((await draftsOf(page.request, TUE)).entries.map((e) => e.uncertain)).toEqual([true]);
  await runAt(harness, DUE);
  expect(await harness.jiraWrites()).toHaveLength(1);

  await openBoard(page);
  await expectUncertain(page, LOGIN, "SM-1");
});

test("206 AC-9 Đổi ticket hay chuyển ngày dòng chưa rõ: dấu và link ticket đã gửi vẫn còn, không tự gửi lại", async ({ page, context, baseURL, harness }) => {
  await autoLogLeavingUncertain(harness, page, context, baseURL!);
  // Ngày đích có sẵn một dòng sạch đủ ngưỡng, để tới giờ hẹn của ngày đó app thật sự ghi.
  await addLines(page.request, WED, [line("SM-1", 360, STUDY)]);
  await openBoard(page);

  const row = entries(page).nth(0);
  await openRow(row);
  await row.getByTestId("worklog-board-entry-ticket").fill("SM-1");
  await row.getByTestId("worklog-board-entry-ticket").blur();
  await expect.poll(async () => (await draftsOf(page.request, TUE)).entries[0]?.logTicket, T10).toBe("SM-1");
  await page.reload();
  await expectOnBoard(page, TUE);
  await expectUncertain(page, MEETING, "SM-2");

  await openRow(entries(page).nth(0));
  await page.getByRole("button", { name: "Chuyển ngày dòng 1", exact: true }).click();
  await page.getByTestId("worklog-move-to-today").click();
  await expect.poll(() => descriptionsOf(page.request, WED), T10).toEqual([STUDY, MEETING]);
  await openBoard(page, WED);
  await expectUncertain(page, MEETING, "SM-2");

  await runAt(harness, NEXT_DUE);
  expect((await harness.jiraWrites()).map((w) => (w.body as any).comment)).toEqual([LOGIN, MEETING, STUDY]);
  expect(await descriptionsOf(page.request, WED)).toEqual([MEETING]);
  await page.reload();
  await expectOnBoard(page, WED);
  await expectUncertain(page, MEETING, "SM-2");
});

test("206 AC-9 Hộp log tay nói rõ dòng chưa rõ; log tay thành công thì dấu và dòng hết", async ({ page, context, baseURL, harness }) => {
  await autoLogLeavingUncertain(harness, page, context, baseURL!);
  await openBoard(page);
  await page.getByTestId("worklog-board-log").click();
  const dialog = page.getByTestId("worklog-log-dialog");
  await expect(dialog).toHaveAttribute("data-state", "ready", T10);
  const uncertainLine = dialog.getByTestId("worklog-log-line").filter({ hasText: MEETING });
  await expect(uncertainLine).toContainText(UNCERTAIN_TITLE);
  await expect(dialog.getByTestId("worklog-log-line").filter({ hasText: REVIEW })).not.toContainText(UNCERTAIN_TITLE);
  await expect(dialog.getByText("1 dòng chưa rõ đã ghi chưa (SM-2), kiểm trên Jira trước khi log.", { exact: true })).toBeVisible();

  await page.getByTestId("worklog-log-confirm").click();
  await expect(dialog).toHaveAttribute("data-state", "done", T10);
  await page.getByTestId("worklog-log-close").click();
  await expect(entries(page)).toHaveCount(0, T10);
  await expect(uncertainBlocks(page)).toHaveCount(0);
  expect((await draftsOf(page.request, TUE)).entries).toEqual([]);
  expect((await harness.jiraWrites()).map((w) => (w.body as any).comment)).toEqual([LOGIN, MEETING, MEETING, REVIEW]);
});

test("206 AC-10 Không ghi hai lần: đã log tay hết thì tới giờ không ghi thêm", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await harness.setClock("2026-12-30T02:00:00Z");
  await logByHand(page);
  expect(await harness.jiraWrites()).toHaveLength(3);
  await runAt(harness, DUE);
  expect(await harness.jiraWrites()).toHaveLength(3);
  expect(await resultOf(page.request, TUE)).toBeNull();

  // Ngày sau vẫn tự log, và là kết quả duy nhất được báo.
  await addLines(page.request, WED, [line("SM-1", 360, STUDY)]);
  await runAt(harness, NEXT_DUE);
  expect(await harness.jiraWrites()).toHaveLength(4);
  await page.goto(HOME_PATH);
  await expectBanner(page, "logged", "Đã tự log T4 30/12: 1 dòng, 6h", "Xem");
  await openDay(page);
  await expect(page.getByTestId("worklog-day-row")).toHaveCount(3, T10);
  await expect(dayResult(page)).toHaveCount(0);
});

test("206 AC-10 Mỗi ngày nháp chỉ một lần chạy có kết quả; phần còn lại log tay", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!, [...CLEAN_7H, line(null, 60, DOCS)]);
  await runAt(harness, DUE);
  const [left] = (await draftsOf(page.request, TUE)).entries;
  await api(page.request, "PUT", `${API}/drafts/${TUE}`, {
    baseVersion: (await draftsOf(page.request, TUE)).version,
    entries: [{ id: left!.id, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: DOCS }],
  });
  await runAt(harness, "2026-12-30T03:30:00Z");
  expect(await harness.jiraWrites()).toHaveLength(3);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "partial", loggedLines: 3 });

  await openDay(page);
  await expectDayResult(page, "partial", "Tự log 10:00 T4 30/12: 3 dòng, 7h");
  await openBoard(page);
  await expect(entries(page)).toHaveCount(1);
  await expect(page.getByTestId("worklog-board-log")).toBeEnabled();
});

test("206 AC-11 Banner ở mọi trang và mọi máy, còn tới khi đóng; trang ngày giữ kết quả", async ({ page, context, baseURL, browser, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await runAt(harness, DUE);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "logged" });
  const TEXT = "Đã tự log T3 29/12: 3 dòng, 7h";

  for (const path of [HOME_PATH, `${HOME_PATH}/calendar`, `${HOME_PATH}/rules`, chatUrl(TUE), dayUrl(TUE)]) {
    await page.goto(path);
    await expectBanner(page, "logged", TEXT, "Xem");
  }
  const other = await newPageAs(browser, harness, baseURL!);
  await other.page.goto(HOME_PATH);
  await expectBanner(other.page, "logged", TEXT, "Xem");

  // Hôm sau mở lại vẫn còn.
  await harness.setClock(NEXT_DUE);
  await page.goto(HOME_PATH);
  await expectBanner(page, "logged", TEXT, "Xem");

  await page.getByRole("button", { name: CLOSE_LABEL, exact: true }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(async () => (await api(page.request, "GET", `${API}/reminder`)).autoLogResults ?? [], T10).toEqual([]);
  await openDay(page);
  await expectDayResult(page, "logged", "Tự log 10:00 T4 30/12: 3 dòng, 7h");
  await expect(banner(page)).toHaveCount(0);
  await openDay(other.page);
  await expectDayResult(other.page, "logged", "Tự log 10:00 T4 30/12: 3 dòng, 7h");
  await expect(banner(other.page)).toHaveCount(0);
  await other.context.close();
});

test("206 AC-11 Tab đang mở sẵn ở máy khác tự mất banner sau khi đóng ở máy này", async ({ page, context, baseURL, browser, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await runAt(harness, DUE);
  await page.goto(HOME_PATH);
  const TEXT = "Đã tự log T3 29/12: 3 dòng, 7h";
  await expectBanner(page, "logged", TEXT, "Xem");

  const other = await newPageAs(browser, harness, baseURL!);
  // Đồng hồ trình duyệt giả để đi qua nhịp hỏi 60 giây mà không phải đợi.
  await other.page.clock.install();
  await other.page.goto(HOME_PATH);
  await expectBanner(other.page, "logged", TEXT, "Xem");

  await bannerClose(page).click();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(async () => (await api(page.request, "GET", `${API}/reminder`)).autoLogResults ?? [], T10).toEqual([]);

  await other.page.clock.fastForward("01:01");
  await expect(banner(other.page)).toHaveCount(0, T10);
  await other.context.close();
});

test("206 AC-11 Bấm lối vào của banner thì không hiện lại ở máy khác", async ({ page, context, baseURL, browser, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!);
  await runAt(harness, DUE);
  await page.goto(HOME_PATH);
  await expectBanner(page, "logged", "Đã tự log T3 29/12: 3 dòng, 7h", "Xem");
  await bannerLink(page).click();
  await expectDayResult(page, "logged", "3 dòng, 7h");
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(async () => (await api(page.request, "GET", `${API}/reminder`)).autoLogResults ?? [], T10).toEqual([]);

  const other = await newPageAs(browser, harness, baseURL!);
  await openDay(other.page);
  await expectDayResult(other.page, "logged", "3 dòng, 7h");
  await expect(banner(other.page)).toHaveCount(0);
  await other.context.close();
});

test("206 AC-11 Trùng giờ nhắc thì chỉ một banner", async ({ page, context, baseURL, harness }) => {
  await scheduledTuesday(harness, page, context, baseURL!, [...CLEAN_7H, line(null, 60, DOCS)]);
  await api(page.request, "PUT", `${API}/reminder/times`, { times: ["10:00"] });
  await runAt(harness, DUE);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "partial" });

  await page.goto(HOME_PATH);
  await expectBanner(page, "partial", "Đã tự log T3 29/12: 3 dòng, còn 1 dòng chưa log", "Xem");
  const merged = page.getByTestId("worklog-reminder-banner-merged");
  await expect(merged).toContainText(REMIND_NOW);
  await expect(banner(page).getByTestId("worklog-reminder-banner-merged")).toHaveCount(1);
  await expect(page.getByTestId("worklog-reminder-banner")).toHaveCount(0);
});

test("206 AC-11 Đã cho phép thông báo thì có thêm thông báo trình duyệt, không toast Windows", async ({ page, context, baseURL, harness }) => {
  const notified = await stubNotifications(context);
  await scheduledTuesday(harness, page, context, baseURL!);
  await runAt(harness, DUE);
  await page.goto(HOME_PATH);
  const TEXT = "Đã tự log T3 29/12: 3 dòng, 7h";
  await expectBanner(page, "logged", TEXT, "Xem");
  await expect.poll(() => notified.map((n) => `${n.title} ${n.body}`), T10).toEqual([expect.stringContaining(TEXT)]);
  expect(await harness.toasts()).toEqual([]);
});

/** T6, T7, CN cùng hẹn 10:00 thứ Hai. `friday` có một dòng sạch 6h và một dòng thiếu ticket; T7 thiếu giờ; CN đủ. */
async function scheduledWeekend(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await readyMai(harness, page, context, baseURL, FRIDAY_NOW);
  await enable(page.request, WEEKEND_DAYS);
  await addLines(page.request, FRI, [line("SM-1", 360, LOGIN), line(null, 60, DOCS)]);
  await harness.setClock("2026-12-26T07:00:00Z");
  await addLines(page.request, SAT, [line("SM-1", 300, REVIEW)]);
  await harness.setClock("2026-12-27T07:00:00Z");
  await addLines(page.request, SUN, [line("SM-1", 360, STUDY)]);
}

test("206 AC-12 Nhiều ngày cùng giờ hẹn: mỗi ngày xét riêng, một banner gộp", async ({ page, context, baseURL, harness }) => {
  await scheduledWeekend(harness, page, context, baseURL!);
  await runAt(harness, MONDAY_DUE);
  expect((await harness.jiraWrites()).map((w) => (w.body as any).comment)).toEqual([LOGIN, STUDY]);
  expect(await resultOf(page.request, FRI)).toMatchObject({ outcome: "partial" });
  expect(await resultOf(page.request, SAT)).toMatchObject({ outcome: "below_threshold" });
  expect(await resultOf(page.request, SUN)).toMatchObject({ outcome: "logged" });

  await page.goto(HOME_PATH);
  await expectBanner(page, "multi", "Tự log 3 ngày, cần xem T6 25/12, T7 26/12", "Xem");
  await bannerLink(page).click();
  await expectOnBoard(page, FRI);
  // Banner gộp: đóng là đóng cả ba ngày.
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(async () => (await api(page.request, "GET", `${API}/reminder`)).autoLogResults ?? [], T10).toEqual([]);
  await openDay(page, SAT);
  await expectDayResult(page, "below_threshold", "Không tự log: còn thiếu 1h");
});

test("206 AC-12 Lỗi chung ở một ngày thì các ngày sau không gửi và được báo cùng lý do", async ({ page, context, baseURL, harness }) => {
  await scheduledWeekend(harness, page, context, baseURL!);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ status: 401 }] });
  await runAt(harness, MONDAY_DUE);
  expect(await harness.jiraWrites()).toHaveLength(1);
  for (const date of [FRI, SAT, SUN]) expect(await resultOf(page.request, date), date).toMatchObject({ outcome: "connection" });

  await page.goto(HOME_PATH);
  await expectBanner(page, "multi", "Chưa tự log 3 ngày: mất kết nối Jira", "Kết nối lại");
});
