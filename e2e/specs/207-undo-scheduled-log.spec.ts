// @story: 207
import { test, expect, type Harness, type JiraIssueSeed, type JiraWorklogSeed } from "../support/harness";
import type { APIRequestContext, Browser, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Hoàn tác lần tự log vừa rồi (207): link `worklog-auto-log-banner-undo`, nút `worklog-day-auto-log-undo`, hộp
 * `worklog-undo-dialog` (`data-state` = confirm | running | result | error). Lần tự log dựng như 206; Jira giả chỉnh bằng
 * `setJiraWorklogEdits({ deletes })`, lần xoá đọc bằng `harness.jiraWorklogDeletes()`. App đánh số worklog nó tạo từ 700001.
 *
 * AC-7, AC-9 và `batch_in_progress` thật, `deadline`, `storage`, `interrupted` khoá ở unit.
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
const UNDO_API = `**${API}/auto-log/results/undo`;

// ---- Dữ liệu giả ----

/** 14:00 thứ Ba 29/12/2026 giờ VN. */
const NOW = "2026-12-29T07:00:00Z";
/** 10:00 thứ Tư 30/12 giờ VN: giờ hẹn của nháp 29/12, cũng là lúc lần tự log xong. */
const DUE = "2026-12-30T03:00:00Z";
/** 10:20 thứ Tư 30/12 giờ VN. */
const AFTER = "2026-12-30T03:20:00Z";
/** 10:00 thứ Năm 31/12 giờ VN. */
const NEXT_DUE = "2026-12-31T03:00:00Z";
/** Đúng 7 ngày kể từ lúc tự log xong, và một phút sau đó. */
const DAY_7 = "2027-01-06T03:00:00Z";
const PAST_DAY_7 = "2027-01-06T03:01:00Z";
/** 14:00 thứ Sáu 25/12 và 10:00 thứ Hai 28/12 giờ VN. */
const FRIDAY_NOW = "2026-12-25T07:00:00Z";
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
const AUTHOR = { key: J_MAI.key, name: J_MAI.name };

const MAI_JIRA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "ログイン機能の改善", worklogs: [] },
  { key: "SM-2", summary: "定例ミーティング", worklogs: [] },
];
/** Worklog mai tự ghi từ trước, cùng ngày cùng ticket SM-2, 1h từ 07:00. */
const OWN_WORKLOG: JiraWorklogSeed = { id: "555001", author: AUTHOR, started: `${TUE}T07:00:00.000+0700`, timeSpentSeconds: 3600 };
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
  workRef?: string;
}
const line = (logTicket: string | null, durationMinutes: number | null, description: string): Line => ({ logTicket, durationMinutes, description });
const LOGIN = "ログイン画面の不具合を修正";
const MEETING = "朝会と仕様の確認";
const REVIEW = "プルリクエストのレビュー";
const DOCS = "設計書の更新";
const STUDY = "勉強会の資料作成";
/** Ba dòng sạch, tổng 6h (Background của spec). */
const SIX_H = [line("SM-1", 180, LOGIN), line("SM-2", 120, MEETING), line("SM-1", 60, REVIEW)];

const PREFILL_DAYS = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" }));
const WEEKEND_DAYS = [5, 6, 7].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" }));

// ---- Copy (mục UI của spec 207) ----

const CONFIRM_TITLE = "Hoàn tác lần tự log T3 29/12?";
const REST_TITLE = "Hoàn tác phần còn lại?";
const CONFIRM_TEXT = "Xoá trên Jira rồi không lấy lại được. Các dòng về nháp và được giữ lại.";
const confirmAll = (n: number) => `Xoá ${n} worklog trên Jira`;
const confirmRest = (n: number) => `Xoá ${n} worklog còn lại trên Jira`;
const AGAIN = "Hoàn tác tiếp";
const ALL_UNDONE = "Đã hoàn tác 3 dòng tự log";
const BANNER_6H = "Đã tự log T3 29/12: 3 dòng, 6h";
const UNCERTAIN_TITLE = "Chưa rõ đã ghi chưa";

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
async function runAt(harness: Harness, now: string) {
  await harness.setClock(now);
  await harness.runAutoLog();
}

interface LoggedOptions {
  lines?: Line[];
  /** Jira có sẵn `OWN_WORKLOG` trước khi tự log. */
  own?: boolean;
  /** Kịch bản ghi theo ticket của lần tự log (Jira ghi lệch ngày, lệch người). */
  perIssue?: Parameters<Harness["setJiraWrites"]>[0]["perIssue"];
}
/** Background: app đã tự log nháp 29/12 lúc 10:00 ngày 30/12 (ba dòng), bây giờ 10:20. */
async function autoLogged(harness: Harness, page: Page, context: BrowserContext, baseURL: string, opts: LoggedOptions = {}) {
  await readyMai(harness, page, context, baseURL);
  if (opts.own) await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA.map((i) => (i.key === "SM-2" ? { ...i, worklogs: [OWN_WORKLOG] } : i)) });
  await enable(page.request);
  await addLines(page.request, TUE, opts.lines ?? SIX_H);
  if (opts.perIssue) await harness.setJiraWrites({ token: T_MAI, steps: [], perIssue: opts.perIssue });
  await runAt(harness, DUE);
  await harness.setClock(AFTER);
  expect(await resultOf(page.request, TUE)).toMatchObject({ loggedLines: 3, loggedMinutes: 360 });
}

/**
 * Jira sau khi ai đó đụng vào các worklog app vừa tạo: dựng lại đúng dữ liệu từ các lần ghi, `change` đổi (hoặc bỏ, khi trả `null`)
 * worklog của một mô tả.
 */
async function changeOnJira(harness: Harness, change: Record<string, (w: JiraWorklogSeed) => JiraWorklogSeed | null>) {
  const created = (await harness.jiraWrites()).map((w, i) => {
    const body = w.body as { started: string; timeSpentSeconds: number; comment: string };
    const seed: JiraWorklogSeed = { id: String(700001 + i), author: AUTHOR, started: body.started, timeSpentSeconds: body.timeSpentSeconds, comment: body.comment };
    const edit = change[body.comment];
    return { issueKey: w.issueKey, worklog: edit ? edit(seed) : seed };
  });
  await harness.setJiraWorklogs({
    token: T_MAI,
    issues: MAI_JIRA.map((i) => ({ ...i, worklogs: created.flatMap((c) => (c.issueKey === i.key && c.worklog !== null ? [c.worklog] : [])) })),
  });
}
const restrict = (w: JiraWorklogSeed): JiraWorklogSeed => ({ ...w, visibility: { type: "role", value: "Developers" } });

/** Máy khác: context trình duyệt mới, cùng người dùng. */
async function newPageAs(browser: Browser, harness: Harness, baseURL: string) {
  const context = await browser.newContext({ baseURL, timezoneId: "America/Los_Angeles" });
  await signIn(harness, context, baseURL, MAI);
  return { context, page: await context.newPage() };
}

// ---- Locator ----

const banner = (page: Page) => page.getByTestId("worklog-auto-log-banner");
const bannerLink = (page: Page) => page.getByTestId("worklog-auto-log-banner-link");
const bannerUndo = (page: Page) => page.getByTestId("worklog-auto-log-banner-undo");
const dayResult = (page: Page) => page.getByTestId("worklog-day-auto-log");
const dayUndo = (page: Page) => page.getByTestId("worklog-day-auto-log-undo");
const dayRows = (page: Page) => page.getByTestId("worklog-day-row");
const dayTotal = (page: Page) => page.getByTestId("worklog-day-total");
const board = (page: Page) => page.getByTestId("worklog-board");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const autoText = (page: Page) => page.getByTestId("worklog-board-auto-log-text");
const uncertainBlocks = (page: Page) => page.getByTestId("worklog-board-entry-uncertain");

const dialog = (page: Page) => page.getByTestId("worklog-undo-dialog");
const part = (page: Page, name: string) => dialog(page).getByTestId(`worklog-undo-${name}`);
const closeButton = (page: Page) => dialog(page).getByRole("button", { name: "Đóng", exact: true });
const dialogLines = (page: Page) => part(page, "line");
const lineOf = (page: Page, description: string) => dialogLines(page).filter({ hasText: description });

// ---- Thao tác và kiểm ----

async function openBoard(page: Page, date: string = TUE) {
  await page.goto(chatUrl(date));
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
async function openDay(page: Page, date: string = TUE) {
  await page.goto(dayUrl(date));
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", /^(ready|empty)$/, T10);
}
/** Log tay cả ngày qua hộp log, rồi đóng hộp. */
async function logByHand(page: Page, date: string = TUE) {
  await openBoard(page, date);
  await page.getByTestId("worklog-board-log").click();
  const log = page.getByTestId("worklog-log-dialog");
  await expect(log).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("worklog-log-confirm").click();
  await expect(log).toHaveAttribute("data-state", "done", T10);
  await page.getByTestId("worklog-log-close").click();
  await expect(log).toHaveCount(0, T10);
}
async function expectState(page: Page, state: "confirm" | "running" | "result" | "error") {
  await expect(dialog(page)).toHaveAttribute("data-state", state, T10);
}
/** Bấm nút ở trang ngày (đang mở) rồi dừng ở bước hỏi lại. */
async function askUndo(page: Page) {
  await dayUndo(page).click();
  await expectState(page, "confirm");
}
/** Trang ngày → hỏi lại → xác nhận. */
async function undoFromDay(page: Page) {
  await openDay(page);
  await askUndo(page);
  await part(page, "confirm").click();
}
interface Row {
  status: "kept" | "failed" | "uncertain" | "not_attempted";
  reason?: "changed" | "gone" | "draft_full";
  label: "Còn trên Jira" | "Không còn trên Jira" | "Chưa rõ";
  /** Câu lý do; `""` = để trống. */
  why: string;
  ticket: string;
}
async function expectLine(page: Page, description: string, row: Row) {
  const item = lineOf(page, description);
  await expect(item).toHaveAttribute("data-status", row.status, T10);
  if (row.reason) await expect(item).toHaveAttribute("data-reason", row.reason);
  await expect(item).toContainText(row.label);
  await expect(item.getByTestId("worklog-undo-description")).toHaveText(description);
  if (row.why === "") await expect(item.getByTestId("worklog-undo-reason").filter({ hasText: /\S/ })).toHaveCount(0);
  else await expect(item.getByTestId("worklog-undo-reason")).toHaveText(row.why);
  const link = item.getByTestId("worklog-undo-jira");
  await expect(link).toContainText(row.ticket);
  await expect(link).toHaveAttribute("href", `${JIRA_URL}/browse/${row.ticket}`);
}
async function expectDayResult(page: Page, text: string) {
  await expect(dayResult(page)).toContainText(text, T10);
}
/** Focus nằm ở (hoặc trong) một trong các phần tử mang testid. */
async function expectFocusIn(page: Page, ...testIds: string[]) {
  await expect.poll(() => page.evaluate((ids) => ids.some((id) => document.activeElement?.closest(`[data-testid="${id}"]`) != null), testIds), T10).toBe(true);
}
const deletedIds = async (harness: Harness) => (await harness.jiraWorklogDeletes()).map((d) => d.worklogId);
/** Dòng trong nháp: mô tả, đang giữ, chưa rõ. */
const draftFlags = async (page: Page, date: string = TUE) => (await draftsOf(page.request, date)).entries.map((e) => [e.description, e.held === true, e.uncertain === true]);

// ---- 207 ----

test("207 AC-1 Hoàn tác hết", async ({ page, context, baseURL, harness }) => {
  // Một dòng thiếu ticket ở lại nháp, để thấy dòng trả về nằm cuối; dòng đầu có tham chiếu.
  await autoLogged(harness, page, context, baseURL!, { own: true, lines: [{ ...SIX_H[0]!, workRef: "SM-2" }, SIX_H[1]!, SIX_H[2]!, line(null, 60, DOCS)] });
  await harness.setReminderAutoRefresh(true);
  await openDay(page);
  const badge = page.getByTestId("worklog-short-days-badge");
  await expect(badge).toHaveCount(0, T10);
  await expect(dayRows(page)).toHaveCount(4, T10);
  await expect(dayTotal(page)).toHaveAttribute("data-seconds", "25200");
  await expect(page.getByTestId("worklog-day-draft-row")).toHaveCount(1);
  await expect(dayUndo(page)).toHaveText("Hoàn tác", T10);

  // Huỷ: không xoá gì.
  await askUndo(page);
  await expect(part(page, "title")).toHaveText(CONFIRM_TITLE);
  await expect(part(page, "text")).toHaveText(CONFIRM_TEXT);
  await expect(part(page, "confirm")).toHaveText(confirmAll(3));
  await expect(part(page, "cancel")).toHaveText("Huỷ");
  await part(page, "cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expectFocusIn(page, "worklog-day-auto-log-undo");
  expect(await harness.jiraWorklogDeletes()).toEqual([]);
  await expect(dayRows(page)).toHaveCount(4);

  await askUndo(page);
  await part(page, "confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  await expectFocusIn(page, "worklog-day-auto-log");
  await expect(dayResult(page), "không nhắc lại số giờ").not.toContainText("tự log,");
  await expect(dayUndo(page)).toHaveCount(0);
  // Không tải lại: worklog, tổng giờ, khối nháp và số ngày thiếu giờ đã tính lại.
  await expect(dayRows(page)).toHaveCount(1, T10);
  await expect(dayTotal(page)).toHaveAttribute("data-seconds", "3600");
  await expect(page.getByTestId("worklog-day-draft-row")).toHaveCount(4, T10);
  await expect(badge).toHaveText("1", T10);
  expect(await deletedIds(harness)).toEqual(["700001", "700002", "700003"]);
  expect((await draftsOf(page.request, TUE)).entries.map((e) => [e.description, e.logTicket, e.workRef, e.durationMinutes, e.held === true, e.uncertain === true])).toEqual([
    [DOCS, null, null, 60, false, false],
    [LOGIN, "SM-1", "SM-2", 180, true, false],
    [MEETING, "SM-2", null, 120, true, false],
    [REVIEW, "SM-1", null, 60, true, false],
  ]);

  await page.reload();
  await expectDayResult(page, ALL_UNDONE);
  await expect(dayUndo(page)).toHaveCount(0);
  await expect(dayRows(page)).toHaveCount(1, T10);
  await openBoard(page);
  await expect(autoText(page)).toHaveText(ALL_UNDONE, T10);
  await expect(entries(page)).toHaveCount(4);
  for (const [i, description] of [DOCS, LOGIN, MEETING, REVIEW].entries()) await expect(entries(page).nth(i)).toContainText(description);
  await expect(uncertainBlocks(page)).toHaveCount(0);
  expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
});

test("207 AC-2 Không tự log lại", async ({ page, context, baseURL, browser, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await openDay(page);
  // Banner chưa đóng: hoàn tác xong thì mất, ở máy này và máy khác.
  await expect(banner(page)).toContainText(BANNER_6H, T10);
  await askUndo(page);
  await part(page, "confirm").click();
  await expectDayResult(page, ALL_UNDONE);
  await expect(banner(page)).toHaveCount(0, T10);
  const other = await newPageAs(browser, harness, baseURL!);
  await openDay(other.page);
  await expectDayResult(other.page, ALL_UNDONE);
  await expect(banner(other.page)).toHaveCount(0);
  await expect(dayUndo(other.page)).toHaveCount(0);
  await other.context.close();

  await runAt(harness, NEXT_DUE);
  expect(await harness.jiraWrites(), "không tự log lại").toHaveLength(3);
  await openBoard(page);
  await expect(entries(page)).toHaveCount(3);
  for (const i of [0, 1, 2]) await expect(entries(page).nth(i).getByTestId("worklog-board-entry-stay")).toContainText("Đang giữ");

  await logByHand(page);
  expect((await harness.jiraWrites()).slice(3).map((w) => (w.body as any).comment)).toEqual([LOGIN, MEETING, REVIEW]);
  await openDay(page);
  await expectDayResult(page, ALL_UNDONE);
  await expect(dayUndo(page)).toHaveCount(0);
});

test("207 AC-2 Từ banner một ngày: sang trang ngày, hộp mở sẵn, không xoá gì trước khi xác nhận", async ({ page, context, baseURL, browser, harness }) => {
  // Lần tự log một phần: "Xem" dẫn tới bảng nháp, còn "Hoàn tác" vẫn phải sang trang ngày.
  await autoLogged(harness, page, context, baseURL!, { lines: [...SIX_H, line(null, 60, DOCS)] });
  await page.goto(HOME_PATH);
  await expect(banner(page)).toContainText("Đã tự log T3 29/12: 3 dòng, còn 1 dòng chưa log", T10);
  await expect(bannerUndo(page)).toHaveText("Hoàn tác");
  await expect(bannerLink(page)).toHaveText("Xem");
  const xem = (await bannerLink(page).boundingBox())!;
  const undo = (await bannerUndo(page).boundingBox())!;
  expect(undo.x, '"Hoàn tác" đứng sau "Xem"').toBeGreaterThan(xem.x);

  await bannerUndo(page).click();
  await expect(page).toHaveURL(new RegExp(`${DAY_PATH}\\?.*date=${TUE}`), T10);
  await expectState(page, "confirm");
  await expect(part(page, "title")).toHaveText(CONFIRM_TITLE);
  await expect(part(page, "confirm")).toHaveText(confirmAll(3));
  await expect(banner(page)).toHaveCount(0);
  expect(await harness.jiraWorklogDeletes()).toEqual([]);

  await page.reload();
  await expect(dayUndo(page)).toBeVisible(T10);
  await expect(dialog(page)).toHaveCount(0);
  expect(await harness.jiraWorklogDeletes()).toEqual([]);
  // Đã đóng như khi bấm "Xem": máy khác cũng không còn banner.
  const other = await newPageAs(browser, harness, baseURL!);
  await openDay(other.page);
  await expect(dayUndo(other.page)).toBeVisible(T10);
  await expect(banner(other.page)).toHaveCount(0);
  await other.context.close();

  await askUndo(page);
  await part(page, "confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
});

/** T6, T7, CN cùng hẹn 10:00 thứ Hai; T6 và CN được tự log, T7 thiếu giờ. */
async function scheduledWeekend(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await readyMai(harness, page, context, baseURL, FRIDAY_NOW);
  await enable(page.request, WEEKEND_DAYS);
  await addLines(page.request, FRI, [line("SM-1", 360, LOGIN), line(null, 60, DOCS)]);
  await harness.setClock("2026-12-26T07:00:00Z");
  await addLines(page.request, SAT, [line("SM-1", 300, REVIEW)]);
  await harness.setClock("2026-12-27T07:00:00Z");
  await addLines(page.request, SUN, [line("SM-1", 360, STUDY)]);
}

test("207 AC-2 Banner nhiều ngày không có Hoàn tác; hoàn tác ở trang từng ngày", async ({ page, context, baseURL, harness }) => {
  await scheduledWeekend(harness, page, context, baseURL!);
  await runAt(harness, MONDAY_DUE);
  expect(await harness.jiraWrites()).toHaveLength(2);
  await page.goto(HOME_PATH);
  await expect(banner(page)).toHaveAttribute("data-outcome", "multi", T10);
  await expect(bannerLink(page)).toHaveText("Xem");
  await expect(bannerUndo(page)).toHaveCount(0);

  await openDay(page, SUN);
  await askUndo(page);
  await expect(part(page, "title")).toHaveText("Hoàn tác lần tự log CN 27/12?");
  await expect(part(page, "confirm")).toHaveText(confirmAll(1));
  await part(page, "confirm").click();
  await expectDayResult(page, "Đã hoàn tác 1 dòng tự log");
  expect(await draftFlags(page, SUN)).toEqual([[STUDY, true, false]]);
  expect(await descriptionsOf(page.request, FRI), "ngày khác không đổi").toEqual([DOCS]);
});

interface Changed {
  name: string;
  change?: (w: JiraWorklogSeed) => JiraWorklogSeed;
  /** Jira ghi lệch ngay lúc tự log. */
  perIssue?: LoggedOptions["perIssue"];
}
const CHANGED: Changed[] = [
  { name: "giờ bắt đầu", change: (w) => ({ ...w, started: `${TUE}T06:00:00.000+0700` }) },
  { name: "ngày", change: (w) => ({ ...w, started: w.started.replace(TUE, MON) }) },
  { name: "số giờ", change: (w) => ({ ...w, timeSpentSeconds: w.timeSpentSeconds + 1800 }) },
  { name: "mô tả", change: (w) => ({ ...w, comment: `${String(w.comment)} !画面.png!` }) },
  { name: "giới hạn người xem", change: restrict },
  { name: "Jira ghi lệch ngày từ đầu", perIssue: { "SM-2": { ok: true, startedOverride: `${MON}T09:00:00.000+0700` } } },
  { name: "Jira ghi lệch người từ đầu", perIssue: { "SM-2": { ok: true, authorOverride: { key: "bot.k", name: "bot" } } } },
];

for (const c of CHANGED) {
  test(`207 AC-3 Worklog đã khác thì để yên (${c.name})`, async ({ page, context, baseURL, harness }) => {
    await autoLogged(harness, page, context, baseURL!, c.perIssue ? { perIssue: c.perIssue } : {});
    if (c.change) await changeOnJira(harness, { [MEETING]: c.change });

    await undoFromDay(page);
    await expectState(page, "result");
    await expect(part(page, "title")).toHaveText("Đã hoàn tác 2/3 dòng");
    await expect(dialogLines(page)).toHaveCount(1);
    await expectLine(page, MEETING, { status: "kept", reason: "changed", label: "Còn trên Jira", why: "Đã sửa trên Jira nên app để nguyên.", ticket: "SM-2" });
    await expect(part(page, "again")).toHaveCount(0);
    expect(await deletedIds(harness), "worklog đã khác không bị gửi lệnh xoá").toEqual(["700001", "700003"]);
    expect(await descriptionsOf(page.request, TUE)).toEqual([LOGIN, REVIEW]);

    await closeButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expectDayResult(page, "Đã hoàn tác 2/3 dòng tự log");
    await expect(dayUndo(page)).toHaveText(AGAIN);
    await expectFocusIn(page, "worklog-day-auto-log", "worklog-day-auto-log-undo");
  });
}

test("207 AC-3 Chuyển ngày worklog bằng tool thì vẫn hoàn tác được, dòng về nháp của ngày mới", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await openDay(page);
  await expect(dayRows(page)).toHaveCount(3, T10);
  await page.locator('[data-testid="worklog-day-row"][data-worklog-id="700002"]').getByTestId("worklog-day-row-select").check();
  await page.getByTestId("worklog-day-move-open").click();
  await page.getByTestId("worklog-day-move-to-today").click();
  await page.getByTestId("worklog-day-move-confirm").click();
  await expect(page.getByTestId("worklog-day-moved")).toContainText("Đã chuyển 1 worklog", T10);

  await undoFromDay(page);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  expect(await deletedIds(harness)).toEqual(["700001", "700002", "700003"]);
  expect(await descriptionsOf(page.request, TUE)).toEqual([LOGIN, REVIEW]);
  expect(await draftFlags(page, WED)).toEqual([[MEETING, true, false]]);
  await openBoard(page, WED);
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page).nth(0)).toContainText(MEETING);
});

test("207 AC-4 Không có gì để xoá, hoặc nháp đã đầy", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  // LOGIN đã bị xoá trên Jira; nháp còn đúng một chỗ: MEETING vào được, REVIEW thì không.
  await changeOnJira(harness, { [LOGIN]: () => null });
  await addLines(page.request, TUE, Array.from({ length: 29 }, (_, i) => line(null, 15, `メモ ${i + 1}`)));

  await undoFromDay(page);
  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText("Đã hoàn tác 1/3 dòng");
  await expect(dialogLines(page)).toHaveCount(2);
  await expectLine(page, LOGIN, { status: "kept", reason: "gone", label: "Không còn trên Jira", why: "Đã bị xoá từ trước.", ticket: "SM-1" });
  await expectLine(page, REVIEW, { status: "kept", reason: "draft_full", label: "Còn trên Jira", why: "Nháp 29/12 đã đủ 30 dòng.", ticket: "SM-1" });
  expect(await deletedIds(harness)).toEqual(["700002"]);
  const after = await descriptionsOf(page.request, TUE);
  expect(after).toHaveLength(30);
  expect(after).not.toContain(LOGIN);
  expect(after.at(-1)).toBe(MEETING);
  await closeButton(page).click();
  await expectDayResult(page, "Đã hoàn tác 1/3 dòng tự log");
});

const SAYS = "この作業ログを削除する権限がありません";

test("207 AC-5 Jira từ chối: nói câu của Jira, Hoàn tác tiếp chỉ thử phần còn lại", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, deletes: [{ ok: true }, { status: 403, errorMessages: [SAYS] }] });

  await undoFromDay(page);
  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText("Đã hoàn tác 2/3 dòng");
  await expect(dialogLines(page)).toHaveCount(1);
  await expectLine(page, MEETING, { status: "failed", label: "Còn trên Jira", why: `Jira báo: ${SAYS}`, ticket: "SM-2" });
  await expect(part(page, "again")).toHaveCount(0);
  expect(await descriptionsOf(page.request, TUE)).toEqual([LOGIN, REVIEW]);
  await closeButton(page).click();
  await expectDayResult(page, "Đã hoàn tác 2/3 dòng tự log");

  // Ở trang ngày thì qua bước hỏi lại.
  await expect(dayUndo(page)).toHaveText(AGAIN);
  await askUndo(page);
  await expect(part(page, "title")).toHaveText(REST_TITLE);
  await expect(part(page, "text")).toHaveText(CONFIRM_TEXT);
  await expect(part(page, "confirm")).toHaveText(confirmRest(1));
  await expect(part(page, "cancel")).toHaveText("Huỷ");
  await part(page, "confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  await expect(dayUndo(page)).toHaveCount(0);
  expect(await deletedIds(harness)).toEqual(["700001", "700002", "700003", "700002"]);
  expect(await descriptionsOf(page.request, TUE)).toEqual([LOGIN, REVIEW, MEETING]);
});

test("207 AC-5 Jira không cho xoá dòng nào: lần sau từ trang ngày hỏi lại từ đầu", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  const forbidden = { status: 403 } as const;
  await harness.setJiraWorklogEdits({ token: T_MAI, deletes: [forbidden, forbidden, forbidden] });

  await undoFromDay(page);
  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText("Chưa hoàn tác được dòng nào");
  await expect(dialogLines(page)).toHaveCount(3);
  // Hai dòng cùng ticket SM-1 phân biệt bằng mô tả.
  for (const [description, ticket] of [[LOGIN, "SM-1"], [MEETING, "SM-2"], [REVIEW, "SM-1"]] as const) {
    await expectLine(page, description, { status: "failed", label: "Còn trên Jira", why: "Jira không cho xoá worklog này.", ticket });
  }
  expect((await draftsOf(page.request, TUE)).entries).toEqual([]);

  // App không dừng giữa chừng: hộp chỉ có "Đóng"; thử lại từ trang ngày.
  await expect(part(page, "again")).toHaveCount(0);
  await closeButton(page).click();
  await expect(dayUndo(page)).toHaveText("Hoàn tác");
  await askUndo(page);
  await expect(part(page, "confirm")).toHaveText(confirmAll(3));
  await part(page, "confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  expect(await harness.jiraWorklogDeletes()).toHaveLength(6);
});

interface Halt {
  name: string;
  script: Omit<Parameters<Harness["setJiraWorklogEdits"]>[0], "token">;
  sentence: string;
  deletes: number;
}
const HALTS: Halt[] = [
  { name: "token hỏng", script: { deletes: [{ ok: true }, { status: 401 }] }, sentence: "Token Jira không dùng được nữa, app đã dừng.", deletes: 2 },
  { name: "Jira không trả lời trước khi xoá", script: { reads: [{ ok: true }, { unreachable: "timeout" }] }, sentence: "Jira đang không dùng được, app đã dừng.", deletes: 1 },
];

for (const h of HALTS) {
  test(`207 AC-5 App dừng, không gửi gì thêm (${h.name})`, async ({ page, context, baseURL, harness }) => {
    await autoLogged(harness, page, context, baseURL!);
    await harness.setJiraWorklogEdits({ token: T_MAI, ...h.script });

    await undoFromDay(page);
    await expectState(page, "result");
    await expect(part(page, "title")).toHaveText("Đã hoàn tác 1/3 dòng");
    await expect(dialog(page)).toContainText(h.sentence);
    await expect(dialogLines(page)).toHaveCount(2);
    await expectLine(page, MEETING, { status: "failed", label: "Còn trên Jira", why: "", ticket: "SM-2" });
    await expectLine(page, REVIEW, { status: "not_attempted", label: "Còn trên Jira", why: "", ticket: "SM-1" });
    await expect(closeButton(page)).toBeVisible();
    expect(await harness.jiraWorklogDeletes()).toHaveLength(h.deletes);
    expect(await descriptionsOf(page.request, TUE)).toEqual([LOGIN]);

    if (h.name === "token hỏng") {
      await expect(part(page, "again")).toHaveCount(0);
      await expect(part(page, "connect")).toHaveText("Kết nối lại");
      await part(page, "connect").click();
      await expect(page).toHaveURL(new RegExp(`${HOME_PATH}(#.*)?$`), T10);
      await expect(page.getByTestId("worklog-jira-connection")).toBeVisible(T10);
    } else {
      // Trong hộp kết quả, "Hoàn tác tiếp" chạy luôn.
      await expect(part(page, "again")).toHaveText(AGAIN);
      await part(page, "again").click();
      await expect(dialog(page)).toHaveCount(0, T10);
      await expectDayResult(page, ALL_UNDONE);
      expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
      expect(await descriptionsOf(page.request, TUE)).toEqual([LOGIN, MEETING, REVIEW]);
    }
  });
}

/** Lệnh xoá thứ hai (MEETING) mất trả lời, worklog còn đó; hộp kết quả đang mở. */
async function undoLeavingUncertain(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await autoLogged(harness, page, context, baseURL);
  await harness.setJiraWorklogEdits({ token: T_MAI, deletes: [{ ok: true }, { unreachable: "timeout" }] });
  await undoFromDay(page);
  await expectState(page, "result");
}

test("207 AC-6 Chưa rõ đã xoá hay chưa: nói chưa rõ, dòng nháp mang dấu, Hoàn tác tiếp giải quyết được", async ({ page, context, baseURL, harness }) => {
  await undoLeavingUncertain(harness, page, context, baseURL!);
  await expect(part(page, "title")).toHaveText("Chưa rõ SM-2 đã xoá trên Jira chưa");
  await expect(dialog(page)).toContainText("Đã hoàn tác 1/3 dòng, app đã dừng.");
  await expect(dialogLines(page)).toHaveCount(2);
  await expectLine(page, MEETING, { status: "uncertain", label: "Chưa rõ", why: "Đã về nháp. Hoàn tác tiếp để kiểm lại.", ticket: "SM-2" });
  await expect(lineOf(page, MEETING)).not.toContainText("Đã hoàn tác");
  await expectLine(page, REVIEW, { status: "not_attempted", label: "Còn trên Jira", why: "", ticket: "SM-1" });
  await expect(part(page, "again")).toHaveText(AGAIN);
  expect(await draftFlags(page)).toEqual([[LOGIN, true, false], [MEETING, true, true]]);

  await closeButton(page).click();
  await expectDayResult(page, "Đã hoàn tác 1/3 dòng tự log, 1 dòng chưa rõ");
  await openBoard(page);
  await expect(autoText(page)).toHaveText("Đã hoàn tác 1/3 dòng tự log, 1 dòng chưa rõ", T10);
  const row = entries(page).filter({ hasText: MEETING });
  await expect(row.getByTestId("worklog-board-entry-uncertain")).toContainText(UNCERTAIN_TITLE);
  await expect(row.getByTestId("worklog-board-entry-uncertain-logged")).toHaveText("Đã có, xoá khỏi nháp");
  await expect(row.getByTestId("worklog-board-entry-uncertain-not-logged")).toHaveText("Chưa có, giữ để log");
  await expect(uncertainBlocks(page)).toHaveCount(1);
  expect(await harness.jiraWorklogDeletes(), "app không tự gửi lại lệnh xoá").toHaveLength(2);

  await undoFromDay(page);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  expect(await deletedIds(harness)).toEqual(["700001", "700002", "700002", "700003"]);
  expect(await draftFlags(page)).toEqual([[LOGIN, true, false], [MEETING, true, false], [REVIEW, true, false]]);
  await openBoard(page);
  await expect(entries(page)).toHaveCount(3);
  await expect(uncertainBlocks(page)).toHaveCount(0);
});

test("207 AC-6 Chưa rõ ngay dòng đầu; worklog hoá ra đã mất thì Hoàn tác tiếp bỏ dấu, không gửi lại", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, deletes: [{ unreachable: "timeout" }] });
  await undoFromDay(page);
  await expectState(page, "result");
  await expect(part(page, "title")).toHaveText("Chưa rõ SM-1 đã xoá trên Jira chưa");
  await expect(dialog(page)).toContainText("Đã hoàn tác 0/3 dòng, app đã dừng.");
  await closeButton(page).click();
  await expectDayResult(page, "Hoàn tác: 1 dòng chưa rõ");
  await expect(dayResult(page)).not.toContainText("Đã hoàn tác");
  await expect(dayUndo(page)).toHaveText(AGAIN);

  await changeOnJira(harness, { [LOGIN]: () => null });
  await undoFromDay(page);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  expect(await deletedIds(harness)).toEqual(["700001", "700002", "700003"]);
  expect(await draftFlags(page)).toEqual([[LOGIN, true, false], [MEETING, true, false], [REVIEW, true, false]]);
});

test("207 AC-6 Mất trả lời mà Jira đã xoá, ticket vẫn xem được: tính là đã hoàn tác", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await harness.setJiraWorklogEdits({ token: T_MAI, deletes: [{ unreachable: "timeout", applied: true }] });
  await undoFromDay(page);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
  expect(await draftFlags(page)).toEqual([[LOGIN, true, false], [MEETING, true, false], [REVIEW, true, false]]);
});

const DECIDED = [
  { choice: "worklog-board-entry-uncertain-logged", name: "Đã có, xoá khỏi nháp", draft: [LOGIN, REVIEW] },
  { choice: "worklog-board-entry-uncertain-not-logged", name: "Chưa có, giữ để log", draft: [LOGIN, MEETING, REVIEW] },
];
for (const d of DECIDED) {
  test(`207 AC-6 Mai đã tự quyết dòng chưa rõ (${d.name}) thì hoàn tác không đụng tới nữa`, async ({ page, context, baseURL, harness }) => {
    await undoLeavingUncertain(harness, page, context, baseURL!);
    await openBoard(page);
    await page.getByTestId(d.choice).click();
    await expect(uncertainBlocks(page)).toHaveCount(0, T10);
    await expect.poll(async () => (await draftsOf(page.request, TUE)).entries.some((e) => e.uncertain === true), T10).toBe(false);

    await undoFromDay(page);
    await expect(dialog(page)).toHaveCount(0, T10);
    await expectDayResult(page, "Đã hoàn tác 2/3 dòng tự log");
    await expect(dayUndo(page)).toHaveCount(0);
    expect(await deletedIds(harness)).toEqual(["700001", "700002", "700003"]);
    expect(await descriptionsOf(page.request, TUE)).toEqual(d.draft);
  });
}

for (const d of DECIDED) {
  test(`207 AC-6 Chưa dòng nào hoàn tác, mai tự quyết dòng chưa rõ (${d.name}): hoàn tác tiếp chỉ nói và xoá phần còn lại`, async ({ page, context, baseURL, harness }) => {
    await autoLogged(harness, page, context, baseURL!);
    await harness.setJiraWorklogEdits({ token: T_MAI, deletes: [{ unreachable: "timeout" }] });
    await undoFromDay(page);
    await expectState(page, "result");
    await openBoard(page);
    await page.getByTestId(d.choice).click();
    await expect(uncertainBlocks(page)).toHaveCount(0, T10);
    await expect.poll(async () => (await draftsOf(page.request, TUE)).entries.some((e) => e.uncertain === true), T10).toBe(false);

    await openDay(page);
    await expect(dayUndo(page)).toHaveText(AGAIN, T10);
    await askUndo(page);
    await expect(part(page, "title")).toHaveText(REST_TITLE);
    await expect(part(page, "confirm")).toHaveText(confirmRest(2));
    await part(page, "confirm").click();
    await expect(dialog(page)).toHaveCount(0, T10);
    await expectDayResult(page, "Đã hoàn tác 2/3 dòng tự log");
    expect(await deletedIds(harness)).toEqual(["700001", "700002", "700003"]);
  });
}

test("207 AC-8 Log tay không có nút Hoàn tác; hoàn tác chỉ xoá phần app tự log", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!, { lines: [...SIX_H, line(null, 60, DOCS)] });
  // Mai gán ticket cho dòng còn lại rồi log tay; ngày 30/12 cũng chỉ log tay.
  const day = await draftsOf(page.request, TUE);
  await api(page.request, "PUT", `${API}/drafts/${TUE}`, { baseVersion: day.version, entries: [{ id: day.entries[0]!.id, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: DOCS }] });
  await logByHand(page);
  await addLines(page.request, WED, [line("SM-1", 60, STUDY)]);
  await logByHand(page, WED);
  await openDay(page, WED);
  await expect(dayRows(page)).toHaveCount(1, T10);
  await expect(dayResult(page)).toHaveCount(0);
  await expect(dayUndo(page)).toHaveCount(0);

  await openDay(page);
  await askUndo(page);
  await expect(part(page, "confirm")).toHaveText(confirmAll(3));
  await part(page, "confirm").click();
  await expectDayResult(page, ALL_UNDONE);
  await expect(dayRows(page)).toHaveCount(1, T10);
  expect(await deletedIds(harness)).toEqual(["700001", "700002", "700003"]);
});

test("207 AC-8 Trong 7 ngày; quá hạn thì nói rõ rồi không còn nút", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await harness.setClock(DAY_7);
  await openDay(page);
  await expect(bannerUndo(page)).toBeVisible(T10);
  await askUndo(page);

  await harness.setClock(PAST_DAY_7);
  await part(page, "confirm").click();
  await expectState(page, "error");
  await expect(part(page, "title")).toHaveText("Chưa hoàn tác được");
  await expect(dialog(page)).toContainText("Đã quá 7 ngày. Cần thì xoá trên Jira.");
  await closeButton(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await harness.jiraWorklogDeletes()).toEqual([]);

  await page.reload();
  await expect(dayResult(page)).toContainText("3 dòng, 6h", T10);
  await expect(dayUndo(page)).toHaveCount(0);
  await expect(banner(page)).toContainText(BANNER_6H, T10);
  await expect(bannerUndo(page)).toHaveCount(0);
});

const BAD_ADDRESS = "Địa chỉ Jira có thể chưa đúng. Báo admin.";
interface Refusal {
  name: string;
  /** Đổi tình huống lúc hộp đang hỏi lại. */
  before: (harness: Harness, page: Page) => Promise<unknown>;
  sentence: string;
  button: "Kết nối lại" | "Thử lại" | "Đóng";
  /** Bấm "Thử lại" sau khi gỡ lỗi thì chạy được. */
  fix?: (harness: Harness, page: Page) => Promise<unknown>;
}
const REFUSALS: Refusal[] = [
  { name: "token hỏng", before: (h) => h.setJiraMyself({ token: T_MAI, status: 401 }), sentence: "Token Jira không dùng được nữa.", button: "Kết nối lại" },
  { name: "tài khoản khác", before: (h) => h.setJiraMyself({ token: T_MAI, user: { key: "khac.k", name: "khac" } }), sentence: "Token Jira đang thuộc tài khoản khác.", button: "Kết nối lại" },
  { name: "chưa kết nối", before: (_h, page) => api(page.request, "DELETE", `${API}/connection`, {}), sentence: "Chưa kết nối Jira.", button: "Kết nối lại" },
  {
    name: "Jira không trả lời",
    before: (h) => h.setJiraMyself({ token: T_MAI, unreachable: "timeout" }),
    sentence: "Jira đang không dùng được. Thử lại sau.",
    button: "Thử lại",
    fix: (h) => h.setJiraMyself({ token: T_MAI, user: J_MAI }),
  },
  { name: "Jira chuyển hướng", before: (h) => h.setJiraMyself({ token: T_MAI, redirect: 302 }), sentence: BAD_ADDRESS, button: "Đóng" },
  { name: "không phải Jira", before: (h) => h.setJiraMyself({ token: T_MAI, notJira: true }), sentence: BAD_ADDRESS, button: "Đóng" },
  {
    // Cổng một lô không giữ được từ e2e (Jira giả không treo): giả đúng câu trả lời 409 ở trình duyệt.
    name: "đang log ở nơi khác",
    before: (_h, page) => page.route(UNDO_API, (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "batch_in_progress" }) })),
    sentence: "Đang log hoặc hoàn tác ở nơi khác. Đợi một lát rồi thử lại.",
    button: "Thử lại",
    fix: (_h, page) => page.unroute(UNDO_API),
  },
  {
    name: "app lỗi",
    before: (_h, page) => page.route(UNDO_API, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal" }) })),
    sentence: "App gặp lỗi. Tải lại trang rồi thử lại.",
    button: "Đóng",
  },
];

for (const r of REFUSALS) {
  test(`207 AC-8 Chưa hoàn tác được, không xoá gì (${r.name})`, async ({ page, context, baseURL, harness }) => {
    await autoLogged(harness, page, context, baseURL!);
    await openDay(page);
    await askUndo(page);
    await r.before(harness, page);
    await part(page, "confirm").click();

    await expectState(page, "error");
    await expect(part(page, "title")).toHaveText("Chưa hoàn tác được");
    await expect(dialog(page)).toContainText(r.sentence);
    const action = r.button === "Đóng" ? closeButton(page) : part(page, r.button === "Thử lại" ? "retry" : "connect");
    await expect(action).toHaveText(r.button);
    expect(await harness.jiraWorklogDeletes()).toEqual([]);
    expect((await draftsOf(page.request, TUE)).entries).toEqual([]);

    if (r.fix) {
      await r.fix(harness, page);
      await action.click();
      await expect(dialog(page)).toHaveCount(0, T10);
      await expectDayResult(page, ALL_UNDONE);
      expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
    }
  });
}

test("207 AC-8 Máy khác đã hoàn tác hết: không còn dòng nào để hoàn tác", async ({ page, context, baseURL, browser, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await openDay(page);
  await askUndo(page);
  const other = await newPageAs(browser, harness, baseURL!);
  await undoFromDay(other.page);
  await expectDayResult(other.page, ALL_UNDONE);
  await other.context.close();

  await part(page, "confirm").click();
  await expectState(page, "error");
  await expect(dialog(page)).toContainText("Không còn dòng nào để hoàn tác.");
  await closeButton(page).click();
  // Đóng hộp là trang đã tự làm mới, không cần tải lại.
  await expectDayResult(page, ALL_UNDONE);
  await expect(dayUndo(page)).toHaveCount(0);
  await expect(dayRows(page)).toHaveCount(0, T10);
  await page.reload();
  await expectDayResult(page, ALL_UNDONE);
  expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
});

test("207 AC-5 Đang chạy: không nút, Escape không đóng", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await openDay(page);
  await askUndo(page);
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(UNDO_API, async (route) => {
    await released;
    await route.continue();
  });
  await part(page, "confirm").click();

  await expectState(page, "running");
  await expect(dialog(page)).toContainText("Đang hoàn tác…");
  await expect(part(page, "progress")).toContainText("Có thể mất tới 2 phút. Đóng trang thì app vẫn làm tiếp.");
  await expect(dialog(page).getByRole("button")).toHaveCount(0);
  await expect(dialog(page).getByRole("link")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expectState(page, "running");

  release();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
});

test("207 AC-6 Mất kết nối với app lúc đang gọi: nói chưa rõ, Xem lại không gọi hoàn tác lần nữa", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await openDay(page);
  await askUndo(page);
  let calls = 0;
  // Server làm xong, trả lời không tới trình duyệt.
  await page.route(UNDO_API, async (route) => {
    calls += 1;
    await route.fetch();
    await route.abort("connectionreset");
  });
  await part(page, "confirm").click();

  await expect(part(page, "title")).toHaveText("Chưa rõ đã hoàn tác chưa", T10);
  await expect(dialog(page)).toContainText("Mất kết nối với app. App có thể vẫn đang làm.");
  await dialog(page).getByRole("button", { name: "Xem lại", exact: true }).click();
  await expectDayResult(page, ALL_UNDONE);
  expect(calls).toBe(1);
  expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
});

/** Mọi nút và link trong hộp nằm trọn trong khung, hộp không cuộn ngang. */
async function expectFits(page: Page, width: number) {
  const controls: Locator[] = [...(await dialog(page).getByRole("button").all()), ...(await dialog(page).getByRole("link").all())];
  expect(controls.length).toBeGreaterThan(0);
  for (const control of [dialog(page), ...controls]) {
    const box = (await control.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
}

test("207 AC-1 Hộp dùng được ở khung hẹp; Escape đóng ở bước hỏi lại", async ({ page, context, baseURL, harness }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  const LONG = "ログイン画面の不具合を修正し、関連するテストと設計書もあわせて更新した".repeat(4);
  await autoLogged(harness, page, context, baseURL!, { lines: [line("SM-1", 180, LONG), SIX_H[1]!, SIX_H[2]!] });
  await openDay(page);
  await askUndo(page);
  await expectFits(page, 360);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expectFocusIn(page, "worklog-day-auto-log-undo");
  expect(await harness.jiraWorklogDeletes()).toEqual([]);

  await changeOnJira(harness, { [LONG]: restrict });
  await askUndo(page);
  await part(page, "confirm").click();
  await expectState(page, "result");
  const description = lineOf(page, LONG).getByTestId("worklog-undo-description");
  await expect(description).toBeVisible();
  // Mô tả dài bị cắt còn một dòng.
  expect((await description.boundingBox())!.height).toBeLessThan(32);
  await expectFits(page, 360);
});

test("207 Bảng nháp nói app đã dừng nên còn dòng chưa log; trang ngày giữ câu cũ", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await enable(page.request);
  await addLines(page.request, TUE, SIX_H);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ ok: true }, { unreachable: "timeout" }] });
  await runAt(harness, DUE);
  await harness.setClock(AFTER);
  expect(await resultOf(page.request, TUE)).toMatchObject({ outcome: "uncertain", stopped: "uncertain", loggedLines: 1, leftLines: 1 });

  await openDay(page);
  await expectDayResult(page, "Đã tự log 1 dòng, 1 dòng chưa rõ");
  await expect(dayResult(page)).not.toContainText("app đã dừng");
  await openBoard(page);
  await expect(autoText(page)).toHaveText("Đã tự log 1 dòng, 1 dòng chưa rõ, app đã dừng nên còn dòng chưa log", T10);

  // Đã hoàn tác dòng nào thì không thêm câu đó.
  await undoFromDay(page);
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, "Đã hoàn tác 1 dòng tự log");
  await openBoard(page);
  await expect(autoText(page)).toContainText("Đã hoàn tác 1 dòng tự log", T10);
  await expect(autoText(page)).not.toContainText("app đã dừng");
});

/** Đi trong app bằng thanh bên, không tải lại trang: dữ liệu đã đọc còn trong bộ nhớ trình duyệt. */
const goByNav = (page: Page, testId: string) => page.getByTestId(testId).click();

test("207 AC-5 Đang chạy mà rời trang bằng Back rồi quay lại: hộp không kẹt, chỉ một lời gọi", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await page.goto(HOME_PATH);
  await bannerLink(page).click();
  await expect(dayRows(page)).toHaveCount(3, T10);
  let calls = 0;
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(UNDO_API, async (route) => {
    calls += 1;
    await released;
    await route.continue();
  });
  await askUndo(page);
  await part(page, "confirm").click();
  await expectState(page, "running");
  await expect.poll(() => calls, T10).toBe(1);

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${HOME_PATH}$`), T10);
  await expect(dialog(page)).toHaveCount(0);
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`${DAY_PATH}\\?.*date=${TUE}`), T10);
  await expect(dayUndo(page).or(dialog(page)).first()).toBeVisible(T10);
  if ((await dialog(page).count()) === 0) await dayUndo(page).click();
  // Hộp có thể hỏi lại hoặc vào thẳng trạng thái đang chạy.
  await expect(dialog(page)).toHaveAttribute("data-state", /^(confirm|running)$/, T10);
  if ((await dialog(page).getAttribute("data-state")) === "confirm") await part(page, "confirm").click();

  release();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectDayResult(page, ALL_UNDONE);
  await expect(dayUndo(page)).toHaveCount(0);
  await expect(dayRows(page)).toHaveCount(0, T10);
  expect(calls).toBe(1);
  expect(await harness.jiraWorklogDeletes()).toHaveLength(3);
});

test("207 AC-1 Đổi sang 29/12, mở hộp rồi Back: hộp đóng, không xoá gì", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  await openDay(page, WED);
  await page.getByTestId("worklog-day-prev").click();
  await expect(page).toHaveURL(new RegExp(`date=${TUE}`), T10);
  await askUndo(page);

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`date=${WED}`), T10);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-date", WED, T10);
  await expect(dialog(page)).toHaveCount(0);
  expect(await harness.jiraWorklogDeletes()).toEqual([]);
});

test("207 AC-2 Trang ngày mở từ trước giờ hẹn, app tự log, bấm Hoàn tác ở banner: hộp mở", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await enable(page.request);
  await addLines(page.request, TUE, SIX_H);
  // Đồng hồ trình duyệt giả để đi qua nhịp hỏi 60 giây mà không phải đợi.
  await page.clock.install();
  await openDay(page);
  await expect(page.getByTestId("worklog-day-draft-row")).toHaveCount(3, T10);
  await expect(dayResult(page)).toHaveCount(0);
  await goByNav(page, "nav-worklog-rules");
  await expect(page).toHaveURL(new RegExp(`${HOME_PATH}/rules`), T10);

  await runAt(harness, DUE);
  await harness.setClock(AFTER);
  expect(await harness.jiraWrites()).toHaveLength(3);
  await page.clock.fastForward("01:01");
  await bannerUndo(page).click();

  await expect(page).toHaveURL(new RegExp(`${DAY_PATH}\\?.*date=${TUE}`), T10);
  await expectState(page, "confirm");
  await expect(part(page, "title")).toHaveText(CONFIRM_TITLE);
  await expect(part(page, "confirm")).toHaveText(confirmAll(3));
  expect(await harness.jiraWorklogDeletes()).toEqual([]);
});

test("207 AC-1 Tab khác đang mở trang ngày tự cập nhật worklog, tổng giờ và khối nháp", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!, { own: true, lines: [...SIX_H, line(null, 60, DOCS)] });
  const other = await context.newPage();
  await other.clock.install();
  await openDay(other);
  await expect(dayRows(other)).toHaveCount(4, T10);
  await expect(dayTotal(other)).toHaveAttribute("data-seconds", "25200");
  await expect(other.getByTestId("worklog-day-draft-row")).toHaveCount(1);
  await expect(banner(other)).toBeVisible(T10);

  await undoFromDay(page);
  await expectDayResult(page, ALL_UNDONE);

  await other.clock.fastForward("01:01");
  await expect(dayRows(other)).toHaveCount(1, T10);
  await expect(dayTotal(other)).toHaveAttribute("data-seconds", "3600");
  await expect(other.getByTestId("worklog-day-draft-row")).toHaveCount(4, T10);
  await expectDayResult(other, ALL_UNDONE);
  await expect(dayUndo(other)).toHaveCount(0);
});

test("207 AC-1 Đang gõ dở ở bảng nháp tab khác lúc hoàn tác: chữ còn nguyên, dòng trả về không mất", async ({ page, context, baseURL, harness }) => {
  await autoLogged(harness, page, context, baseURL!);
  const other = await context.newPage();
  await openBoard(other);
  await expect(entries(other)).toHaveCount(0);

  // Lần tự lưu của dòng đang gõ bị giữ lại trên đường đi, tới sau khi hoàn tác xong.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await other.route(`**${API}/drafts/${TUE}`, async (route) => {
    if (route.request().method() === "PUT" && !held) {
      held = true;
      await released;
    }
    await route.continue();
  });
  await other.getByTestId("worklog-board-add").click();
  const added = entries(other).last();
  await added.getByTestId("worklog-board-entry-ticket").fill("SM-1");
  await added.getByTestId("worklog-board-entry-duration").fill("30m");
  await added.getByTestId("worklog-board-entry-description").fill(DOCS);
  await expect.poll(() => held, T10).toBe(true);

  await undoFromDay(page);
  await expectDayResult(page, ALL_UNDONE);
  release();

  const all = [DOCS, LOGIN, MEETING, REVIEW].sort();
  await expect.poll(async () => (await descriptionsOf(page.request, TUE)).sort(), T10).toEqual(all);
  await expect(entries(other)).toHaveCount(4, T10);
  await expect(other.getByTestId("worklog-board-conflict")).toHaveCount(0);
  await expect(other.getByTestId("worklog-board-save-state")).toHaveAttribute("data-state", "saved", T10);
  await other.reload();
  await expect(entries(other)).toHaveCount(4, T10);
});
