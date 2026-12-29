// @story: 203
// @story: 202
import { test, expect, type Harness, type JiraIssueSeed, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";

/**
 * Chuyển dòng nháp, hoặc cả ngày, sang ngày khác (203), kèm ngày do tool tự để (202: AC-1, AC-2, AC-5, AC-7, AC-10).
 * Hai chỗ chuyển: bảng nháp (`/worklog-assistant/chat?date=`, Dialog `worklog-move-dialog`) và hộp xác nhận log
 * (`worklog-log-dialog`, `data-view="move"`). 203 AC-7 đã hoãn, không có test.
 *
 * Harness sẵn có, không thêm gì. Dòng ngày đoán: bước AI giả ghi `dateQuote: null` (spec 202, mục "E2e"); bước không khai
 * `dateQuote` = người dùng đã nói ngày. "Tab khác" là trang thứ hai, hoặc API nháp thật của cùng phiên (như 096/097).
 * Lỗi mạng và `batch_in_progress` của route chuyển dựng bằng `page.route` (harness không giữ được một lô log đang chạy).
 *
 * Trình duyệt ở America/Los_Angeles (như 090–097): lúc 2026-12-29T03:00:00Z trình duyệt còn ở ngày 28/12, nên trang nào tính
 * "hôm nay" theo máy người dùng sẽ sai.
 */
test.use({ timezoneId: "America/Los_Angeles" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_PATH = "/worklog-assistant";
const DAY_PATH = `${HOME_PATH}/day`;
const chatUrl = (date: string) => `${HOME_PATH}/chat?date=${date}`;
const API = "/api/worklog-assistant";
const DRAFTS_API = `${API}/drafts`;
const MOVE_API = `${DRAFTS_API}/move`;
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const PREVIEW_API = `${API}/log-batch/preview`;

// ---- Dữ liệu giả ----

/** Đồng hồ server: 10:00 thứ Ba 29/12/2026 giờ VN. */
const NOW = "2026-12-29T03:00:00Z";
const TODAY = "2026-12-29";
const YESTERDAY = "2026-12-28";
const FRIDAY = "2026-12-25";
const OLDER = "2026-12-24";
/** Ô chọn ngày: từ hôm nay lùi 30 ngày. */
const MIN_DATE = "2026-11-29";
const TODAY_LABEL = "Thứ Ba, 29/12/2026";
const YESTERDAY_LABEL = "Thứ Hai, 28/12/2026";
const OLDER_LABEL = "Thứ Năm, 24/12/2026";

const JIRA_URL = "https://jira.e2e.test";
const AI_BASE_URL = "https://litellm.corp-test.local";
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = "mai";
const PASSWORD = "mat-khau-thanh-vien-1";

const MAI_JIRA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "ログイン機能の改善", worklogs: [] },
  { key: "SM-2", summary: "定例ミーティング", worklogs: [] },
];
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
  durationMinutes: number;
  description: string;
}
const A: Line = { logTicket: "SM-1", durationMinutes: 90, description: "ログイン画面の不具合を修正" };
const B: Line = { logTicket: "SM-2", durationMinutes: 30, description: "朝会" };
const C: Line = { logTicket: "SM-1", durationMinutes: 60, description: "プルリクエストのレビュー" };
const X: Line = { logTicket: "SM-2", durationMinutes: 45, description: "定例ミーティング" };
const D: Line = { logTicket: "SM-1", durationMinutes: 15, description: "別のタブで追加した作業" };
/** Id theo thứ tự tạo sau `/reset`: A = 1, B = 2, C = 3, X = 4. */
const ID = { a: 1, b: 2, c: 3, x: 4 } as const;

// ---- Copy (mục UI của spec 203) ----

const MOVE_TITLE = "Chuyển sang ngày khác";
/** Dấu ngày đoán (202) không hiện ở màn nào (user 2026-12-29); chỉ có ở API. */
const NO_GUESS_TEXT = /tự để ngày|ngày đoán/i;
const ASK_ALL = (n: number) => `Chuyển cả ngày (${n} dòng) sang ngày nào?`;
const ASK_SOME = (n: number) => `Chuyển ${n} dòng sang ngày nào?`;
const ASK_NONE = "Chọn ít nhất một dòng để chuyển.";
const TO_YESTERDAY = "Hôm qua, 28/12";
const TO_TODAY = "Hôm nay, 29/12";
const ONE_CLICK = (n: number) => (n === 1 ? "Chuyển sang hôm qua" : `Chuyển cả ${n} dòng sang hôm qua`);
const DATE_HINT = "Chọn được từ 29/11/2026 tới hôm nay.";
const DATE_PICKED = "Sẽ chuyển sang Thứ Năm, 24/12/2026.";
const DATE_OUT = "Chọn ngày từ 29/11/2026 tới hôm nay, 29/12/2026.";
const DATE_SAME = "Các dòng đang ở ngày này rồi. Chọn ngày khác.";
const MOVED_IN_DIALOG = (n: number) => `Đã chuyển ${n} dòng sang hôm qua, 28/12. Nháp đã lưu ở ngày mới; chưa ghi gì thêm lên Jira.`;
const JOINED = (existing: number, moved: number) => `Có sẵn ${existing} dòng, sẽ log cùng ${moved} dòng vừa chuyển.`;
const NOT_JOINED = (moved: number) => `Chưa chọn ngày này: ${moved} dòng vừa chuyển sẽ không log lần này.`;
const BOARD_MOVED_ALL = "Đã chuyển 3 dòng từ hôm nay, 29/12 sang ngày này.";
const BOARD_MOVED_SOME = (n: number) => `Đã chuyển ${n} dòng sang hôm qua, 28/12.`;
const JIRA_NOTE_TITLE = "Worklog ngày 29/12 trên Jira (nếu có) không chuyển theo";
const JIRA_NOTE_BODY = "SM-1 có thể đã log lên Jira ngày 29/12. Mở Jira xem trước: nếu đã có, chuyển rồi log nữa là thành hai worklog.";
const DIALOG_STALE = ["Nháp vừa đổi ở nơi khác: kiểm lại", "Chưa dòng nào được chuyển. Hộp đã kiểm lại theo nháp mới nhất."];
const BOARD_STALE = ["Chưa dòng nào được chuyển", "Nháp vừa đổi ở nơi khác. Danh sách dưới đây là bản mới nhất: xem lại rồi chuyển."];
const TOO_MANY = ["Chưa dòng nào được chuyển", "Hôm qua, 28/12 sẽ quá 30 dòng nháp. Chọn ít dòng hơn, hoặc chọn ngày khác."];
const IN_PROGRESS = ["Chưa dòng nào được chuyển", "Một lô log khác của bạn đang chạy (có thể ở tab khác). Đợi lô đó xong rồi chuyển lại."];
const NET_DIALOG = ["Không nhận được trả lời khi chuyển ngày", "Hộp đã kiểm lại: xem các dòng đang ở ngày nào, rồi chuyển lại nếu cần."];
const NET_BOARD = ["Không nhận được trả lời từ app", "Có thể dòng đã chuyển rồi. Tải lại nháp để xem trước khi chuyển lần nữa."];
const LOCK_CHAT = "Đợi AI soạn xong rồi chuyển ngày.";

// ---- Given ----

async function api(request: APIRequestContext, method: string, url: string, data?: unknown): Promise<unknown> {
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
  dateGuessed?: boolean;
}
interface DraftDay {
  version: number;
  entries: DraftEntry[];
}
const draftsOf = async (request: APIRequestContext, date: string) => (await api(request, "GET", `${DRAFTS_API}?date=${date}`)) as DraftDay;
const descriptionsOf = async (request: APIRequestContext, date: string) => (await draftsOf(request, date)).entries.map((e) => e.description);
/** Nháp của một ngày có đúng các dòng này, đúng thứ tự. */
async function expectDay(request: APIRequestContext, date: string, lines: Line[]) {
  await expect.poll(() => descriptionsOf(request, date), { ...T10, message: `nháp ${date}` }).toEqual(lines.map((l) => l.description));
}
/** Ghi đè nháp một ngày (như "Lưu" ở tab khác): giữ `keep`, thêm `add`. */
async function saveDay(request: APIRequestContext, date: string, keep: (e: DraftEntry) => boolean, add: Line[] = []) {
  const day = await draftsOf(request, date);
  await api(request, "PUT", `${DRAFTS_API}/${date}`, {
    baseVersion: day.version,
    entries: [
      ...day.entries.filter(keep).map((e) => ({ id: e.id, logTicket: e.logTicket, workRef: e.workRef, durationMinutes: e.durationMinutes, description: e.description })),
      ...add.map((l) => ({ id: null, workRef: null, ...l })),
    ],
  });
}

/** Mai: key AI, Jira đã kết nối, bộ rule; `page` mang phiên mai. */
async function readyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await harness.setClock(NOW);
  await api(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL });
  await api(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL });
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.createAccount({ username: MAI, password: PASSWORD, role: "member" });
  await harness.setAccess(MAI, [{ tool: TOOL }]);
  const session = await harness.createSession(MAI);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  await api(page.request, "PUT", "/api/account/ai-key", MAI_AI);
  await api(page.request, "PUT", `${API}/connection`, { token: T_MAI });
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  await api(page.request, "PUT", `${API}/rules`, { baseVersion: null, rows: RULES });
}
/** Background: nháp 29/12 có A, B, C; nháp 28/12 có X. Không dòng nào ngày đoán. */
async function background(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await readyMai(harness, page, context, baseURL);
  await saveDay(page.request, TODAY, () => true, [A, B, C]);
  await saveDay(page.request, YESTERDAY, () => true, [X]);
}

// ---- AI giả ----

/** `quote` vắng = người dùng đã nói ngày; `null` = không nói (ngày đoán); chuỗi = chữ trích. */
const entryOut = (date: string, l: Line, quote?: string | null) => ({ date, workRef: null, ...l, ...(quote === undefined ? {} : { dateQuote: quote }) });
const step = (message: string, operations: unknown[]): WorklogAiStep => ({ output: { kind: "operations", message, operations } });
const add = (date: string, l: Line, quote?: string | null) => ({ op: "add", entryId: null, entry: entryOut(date, l, quote) });
/** Như Background nhưng A do một lượt chat không nói ngày (ngày đoán). */
async function backgroundGuessedA(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await readyMai(harness, page, context, baseURL);
  await harness.setWorklogAi([step("Đã thêm 3 dòng.", [add(TODAY, A, null), add(TODAY, B), add(TODAY, C)])]);
  await api(page.request, "POST", CHAT_MESSAGES_API, { text: "sửa màn đăng nhập, họp sáng, review PR", boardDate: TODAY });
  await saveDay(page.request, YESTERDAY, () => true, [X]);
}

// ---- Locator ----

const board = (page: Page) => page.getByTestId("worklog-board");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const entryOf = (page: Page, id: number) => page.locator(`[data-testid="worklog-board-entry"][data-entry-id="${id}"]`);
const draftHeading = (page: Page) => page.getByTestId("worklog-board-draft").getByRole("heading", { name: "Nháp" });
const boardMove = (page: Page) => page.getByTestId("worklog-board-move");
const entryMove = (page: Page, i: number) => page.getByRole("button", { name: `Chuyển ngày dòng ${i}`, exact: true });
const moveDialog = (page: Page) => page.getByTestId("worklog-move-dialog");
const boardMoved = (page: Page) => page.getByTestId("worklog-board-moved");

const dialog = (page: Page) => page.getByTestId("worklog-log-dialog");
const confirmBtn = (page: Page) => dialog(page).getByTestId("worklog-log-confirm");
const dayCard = (page: Page, date: string) => dialog(page).locator(`[data-testid="worklog-log-day"][data-date="${date}"]`);
const lineRow = (page: Page, id: number) => dialog(page).locator(`[data-testid="worklog-log-line"][data-entry-id="${id}"]`);
const lineMove = (page: Page, l: Line) => dialog(page).getByRole("button", { name: `Chuyển ngày ${l.logTicket}, ${l.description}`, exact: true });
const movedNote = (page: Page) => dialog(page).getByTestId("worklog-log-moved");

/** Màn chuyển: cùng testid trong hộp và trong Dialog của bảng (mỗi lúc chỉ một màn). */
const mv = (page: Page, part: string) => page.getByTestId(`worklog-move-${part}`);
const moveLine = (page: Page, id: number) => page.locator(`[data-testid="worklog-move-line"][data-entry-id="${id}"]`);
const lineCheckbox = (page: Page, id: number) => moveLine(page, id).getByRole("checkbox");
const allCheckbox = (page: Page) => page.getByRole("checkbox", { name: /Chọn cả ngày/ });

// ---- Thao tác ----

/** 201 (D-7): dòng nháp mặc định ở dạng đọc; bấm bút thì mới có ô. Dòng đang mở thì thôi (bấm bút lần nữa là đóng). */
async function openRow(row: Locator) {
  if ((await row.getAttribute("data-mode")) !== "edit") await row.getByTestId("worklog-board-entry-edit").click();
  await expect(row).toHaveAttribute("data-mode", "edit");
}
/** 201: "Chuyển ngày" của một dòng chỉ có ở dạng sửa. */
async function openEntryMove(page: Page, i: number) {
  await openRow(entries(page).nth(i - 1));
  await entryMove(page, i).click();
}

async function openBoard(page: Page, date: string = TODAY) {
  await page.goto(chatUrl(date));
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
async function expectDialogState(page: Page, state: "checking" | "ready" | "logging" | "done" | "error") {
  await expect(dialog(page)).toHaveAttribute("data-state", state, T10);
}
/** Mở hộp log từ bảng ngày đang xem. */
async function openLog(page: Page) {
  await page.getByTestId("worklog-board-log").click();
  await expectDialogState(page, "ready");
}
/** Mở hộp log cho mọi ngày còn nháp. */
async function openLogAllDays(page: Page) {
  await page.getByTestId("worklog-pending-log").click();
  await expectDialogState(page, "ready");
}
async function sendChat(page: Page, text: string) {
  await page.getByTestId("worklog-chat-input").fill(text);
  await expect(page.getByTestId("worklog-chat-send")).toBeEnabled();
  await page.getByTestId("worklog-chat-send").click();
}
async function expectTexts(target: Locator, texts: string[]) {
  for (const t of texts) await expect(target).toContainText(t, T10);
}
/** Route chuyển tới được app rồi mới mất phản hồi: dòng đã chuyển, trang không biết. */
async function loseMoveResponse(page: Page) {
  await page.route(`**${MOVE_API}`, async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });
}

// ---- 203 ----

test("203 AC-1 Chuyển một hoặc vài dòng ở bảng nháp", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  const before = await draftsOf(page.request, TODAY);
  await openBoard(page);
  await expect(entries(page)).toHaveCount(3, T10);
  for (const i of [1, 2, 3]) {
    await openRow(entries(page).nth(i - 1));
    await expect(entryMove(page, i)).toBeEnabled();
    await expect(page.getByTestId("worklog-board-entry-move")).toHaveCount(1);
  }

  await openEntryMove(page, 1);
  await expect(moveDialog(page)).toBeVisible(T10);
  await expect(mv(page, "title")).toHaveText(MOVE_TITLE);
  await expect(mv(page, "from-relative")).toContainText("Hôm nay");
  await expect(lineCheckbox(page, ID.a)).toBeChecked();
  await expect(lineCheckbox(page, ID.b)).not.toBeChecked();
  await expect(lineCheckbox(page, ID.c)).not.toBeChecked();
  await expect(allCheckbox(page)).toBeChecked({ indeterminate: true });

  // Bỏ hết thì khoá nút chuyển.
  await lineCheckbox(page, ID.a).uncheck();
  await expect(mv(page, "ask")).toHaveText(ASK_NONE);
  await expect(mv(page, "to-yesterday")).toBeDisabled();
  await lineCheckbox(page, ID.a).check();
  await lineCheckbox(page, ID.c).check();
  await expect(mv(page, "ask")).toHaveAttribute("data-count", "2");
  await expect(mv(page, "ask")).toHaveText(ASK_SOME(2));
  await expect(mv(page, "to-yesterday")).toHaveText(TO_YESTERDAY);
  await expect(mv(page, "to-today")).toHaveCount(0);
  await mv(page, "to-yesterday").click();

  await expect(moveDialog(page)).toHaveCount(0, T10);
  await expect(board(page)).toHaveAttribute("data-date", TODAY);
  await expect(boardMoved(page)).toContainText(BOARD_MOVED_SOME(2));
  await expect(entries(page)).toHaveCount(1, T10);
  await expect(entryOf(page, ID.b)).toBeVisible();
  await expect(draftHeading(page)).toBeFocused();
  await expectDay(page.request, YESTERDAY, [X, A, C]);
  await expectDay(page.request, TODAY, [B]);

  // Nội dung, ticket, giờ giữ nguyên; chưa gì lên Jira.
  const content = (e: DraftEntry) => [e.id, e.logTicket, e.durationMinutes, e.description];
  const moved = (await draftsOf(page.request, YESTERDAY)).entries.filter((e) => e.id !== ID.x);
  expect(moved.map(content)).toEqual(before.entries.filter((e) => e.id !== ID.b).map(content));
  expect(await harness.jiraWorklogWrites()).toBe(0);

  await page.getByTestId("worklog-board-moved-link").click();
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(entries(page)).toHaveCount(3, T10);
});

test("203 AC-2 Chuyển cả ngày; dòng vừa thêm ở tab khác ở lại; bảng mở ngày đích", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);

  await expect(boardMove(page)).toHaveText("Chuyển ngày…", T10);
  await boardMove(page).click();
  await expect(moveDialog(page)).toBeVisible(T10);
  await expect(allCheckbox(page)).toBeChecked();
  for (const id of [ID.a, ID.b, ID.c]) await expect(lineCheckbox(page, id)).toBeChecked();
  await expect(mv(page, "ask")).toHaveText(ASK_ALL(3));
  await expect(mv(page, "back")).toHaveText("Huỷ");

  // Huỷ thì không chuyển gì.
  await mv(page, "back").click();
  await expect(moveDialog(page)).toHaveCount(0, T10);
  await expectDay(page.request, TODAY, [A, B, C]);

  await boardMove(page).click();
  await expect(mv(page, "ask")).toHaveText(ASK_ALL(3));
  await saveDay(page.request, TODAY, () => true, [D]);
  await mv(page, "to-yesterday").click();

  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(boardMoved(page)).toContainText(BOARD_MOVED_ALL);
  await expect(entries(page)).toHaveCount(4, T10);
  await expect(draftHeading(page)).toBeFocused();
  await expectDay(page.request, YESTERDAY, [X, A, B, C]);
  await expectDay(page.request, TODAY, [D]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
});

test("203 AC-3 Hộp xác nhận nói rõ hôm nay hay hôm qua, theo ngày của server dù đồng hồ máy lệch", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await saveDay(page.request, OLDER, () => true, [D]);
  // Đồng hồ máy của mai lệch hẳn sang năm sau.
  await page.clock.setFixedTime(new Date("2027-01-03T20:00:00Z"));
  await openBoard(page);
  await openLogAllDays(page);

  const relative = (date: string) => dayCard(page, date).getByTestId("worklog-log-day-relative");
  await expect(relative(TODAY)).toHaveAttribute("data-day", "today");
  await expect(relative(TODAY)).toHaveText("Hôm nay");
  await expect(relative(YESTERDAY)).toHaveAttribute("data-day", "yesterday");
  await expect(relative(YESTERDAY)).toHaveText("Hôm qua");
  await expect(relative(OLDER)).toHaveCount(0);
  // Nhãn Hôm nay/Hôm qua nằm ngoài tên checkbox.
  for (const [date, label] of [[TODAY, TODAY_LABEL], [YESTERDAY, YESTERDAY_LABEL], [OLDER, OLDER_LABEL]] as const) {
    await expect(dayCard(page, date).getByRole("checkbox", { name: label, exact: true })).toBeChecked();
    await expect(dayCard(page, date).getByTestId("worklog-log-day-move")).toHaveText("Chuyển ngày…");
  }
  // Nút một bấm chỉ ở thẻ hôm nay.
  await expect(dialog(page).getByTestId("worklog-log-day-to-yesterday")).toHaveCount(1);
  await expect(dayCard(page, TODAY).getByTestId("worklog-log-day-to-yesterday")).toHaveText(ONE_CLICK(3));

  await dayCard(page, TODAY).getByTestId("worklog-log-day-move").click();
  await expect(mv(page, "to-yesterday")).toHaveText(TO_YESTERDAY);
  await expect(mv(page, "to-today")).toHaveCount(0);
});

test("203 AC-4 Dòng ngày đoán trông và log như mọi dòng khác", async ({ page, context, baseURL, harness }) => {
  await backgroundGuessedA(harness, page, context, baseURL!);
  await openBoard(page);
  await openLog(page);

  expect((await draftsOf(page.request, TODAY)).entries.map((e) => e.dateGuessed === true)).toEqual([true, false, false]);
  await expect(dialog(page)).not.toContainText(NO_GUESS_TEXT);
  await expect(lineRow(page, ID.a)).toHaveAttribute("data-blocked", "false");
  await expect(lineRow(page, ID.a).getByTestId("worklog-log-warning")).toHaveCount(0);

  await dayCard(page, TODAY).getByTestId("worklog-log-day-move").click();
  await expect(moveLine(page, ID.a)).toBeVisible();
  await expect(dialog(page)).not.toContainText(NO_GUESS_TEXT);
  await mv(page, "back").click();
  await expect(dialog(page)).not.toHaveAttribute("data-view", "move");

  await expect(confirmBtn(page)).toHaveText("Log 3 dòng lên Jira");
  await confirmBtn(page).click();
  await expectDialogState(page, "done");
  await expect(dialog(page).locator('[data-testid="worklog-log-result"][data-status="logged"]')).toHaveCount(3);
  expect(await harness.jiraWorklogWrites()).toBe(3);
});

test("203 AC-5 Chuyển cả ngày bằng một nút trong hộp: kiểm lại, nói dòng có sẵn, log ra Jira mang ngày mới", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openLog(page);
  await expect(dayCard(page, YESTERDAY)).toHaveCount(0);

  // Giữ lần kiểm lại để thấy thông báo còn đó trong lúc kiểm.
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(`**${PREVIEW_API}*`, async (route) => {
    await gate;
    await route.continue();
  });
  const oneClick = dayCard(page, TODAY).getByTestId("worklog-log-day-to-yesterday");
  await expect(oneClick).toHaveText(ONE_CLICK(3));
  await oneClick.click();
  await expectDialogState(page, "checking");
  await expect(movedNote(page)).toContainText(MOVED_IN_DIALOG(3));
  release();

  await expectDialogState(page, "ready");
  await expect(movedNote(page)).toHaveAttribute("data-count", "3");
  await expect(movedNote(page)).toContainText(MOVED_IN_DIALOG(3));
  await expect(dayCard(page, TODAY)).toHaveCount(0);
  await expect(dayCard(page, YESTERDAY)).toHaveAttribute("data-selected", "true");
  const joined = dayCard(page, YESTERDAY).getByTestId("worklog-log-day-joined");
  await expect(joined).toHaveAttribute("data-existing", "1");
  await expect(joined).toHaveAttribute("data-moved", "3");
  await expect(joined).toHaveText(JOINED(1, 3));
  await expect(confirmBtn(page)).toHaveText("Log 4 dòng lên Jira");
  // Bảng phía sau đang mở ngày vừa chuyển cả: nhảy theo ngày đích.
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  expect(await harness.jiraWorklogWrites()).toBe(0);

  await confirmBtn(page).click();
  await expectDialogState(page, "done");
  const writes = await harness.jiraWrites();
  expect(writes.map((w) => (w.body as { comment: string }).comment).sort()).toEqual([X, A, B, C].map((l) => l.description).sort());
  for (const w of writes) expect((w.body as { started: string }).started.slice(0, 10)).toBe(YESTERDAY);
  // Màn kết quả không có nút chuyển.
  for (const id of ["worklog-log-day-move", "worklog-log-day-to-yesterday", "worklog-log-line-move"]) {
    await expect(dialog(page).getByTestId(id)).toHaveCount(0);
  }
});

test("203 AC-5 Chuyển một dòng trong hộp: ngày đích đang bỏ chọn thì giữ bỏ chọn, mai tự chọn lại được", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openLogAllDays(page);
  await dayCard(page, YESTERDAY).getByRole("checkbox", { name: YESTERDAY_LABEL }).uncheck();
  await expect(dayCard(page, YESTERDAY)).toHaveAttribute("data-selected", "false");

  await expect(lineMove(page, A)).toBeVisible(T10);
  await lineMove(page, A).click();
  await expect(dialog(page)).toHaveAttribute("data-view", "move");
  await expectDialogState(page, "ready");
  await expect(dialog(page).getByTestId("worklog-log-title")).toHaveText(MOVE_TITLE);
  await expect(dialog(page).getByTestId("worklog-log-title")).toBeFocused();
  await expect(confirmBtn(page)).toHaveCount(0);
  await expect(mv(page, "back")).toHaveText("Quay lại");
  await expect(lineCheckbox(page, ID.a)).toBeChecked();
  await expect(lineCheckbox(page, ID.b)).not.toBeChecked();
  await mv(page, "to-yesterday").click();

  await expect(movedNote(page)).toHaveAttribute("data-count", "1", T10);
  await expectDialogState(page, "ready");
  await expect(dialog(page)).not.toHaveAttribute("data-view", "move");
  await expect(dialog(page).getByTestId("worklog-log-title")).toBeFocused();
  await expect(dayCard(page, YESTERDAY)).toHaveAttribute("data-selected", "false");
  await expect(dayCard(page, YESTERDAY).getByTestId("worklog-log-day-not-joined")).toHaveText(NOT_JOINED(1));
  await expect(dayCard(page, YESTERDAY).getByTestId("worklog-log-day-joined")).toHaveCount(0);
  await expect(confirmBtn(page)).toHaveText("Log 2 dòng lên Jira");
  await expect(dayCard(page, TODAY)).toHaveAttribute("data-lines", "2");
  await expectDay(page.request, TODAY, [B, C]);
  await expectDay(page.request, YESTERDAY, [X, A]);
  // Còn dòng ở ngày nguồn: bảng phía sau ở lại.
  await expect(board(page)).toHaveAttribute("data-date", TODAY);
  expect(await harness.jiraWorklogWrites()).toBe(0);

  await dayCard(page, YESTERDAY).getByRole("checkbox", { name: YESTERDAY_LABEL }).check();
  await expect(dayCard(page, YESTERDAY).getByTestId("worklog-log-day-joined")).toHaveText(JOINED(1, 1));
  await expect(dayCard(page, YESTERDAY).getByTestId("worklog-log-day-not-joined")).toHaveCount(0);
  await expect(confirmBtn(page)).toHaveText("Log 4 dòng lên Jira");
});

test("203 AC-5 Đang log một ngày, chuyển một dòng sang ngày khác: ngày đó không tự được chọn, dòng ở lại nháp", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openLog(page);
  await expect(dayCard(page, YESTERDAY)).toHaveCount(0);
  await lineMove(page, A).click();
  await mv(page, "to-yesterday").click();

  await expect(movedNote(page)).toHaveAttribute("data-count", "1", T10);
  await expectDialogState(page, "ready");
  await expect(dayCard(page, TODAY)).toHaveAttribute("data-selected", "true");
  await expect(dayCard(page, YESTERDAY)).toHaveAttribute("data-selected", "false");
  await expect(dayCard(page, YESTERDAY).getByTestId("worklog-log-day-not-joined")).toHaveText(NOT_JOINED(1));
  await expect(confirmBtn(page)).toHaveText("Log 2 dòng lên Jira");
  await confirmBtn(page).click();
  await expectDialogState(page, "done");
  expect(await harness.jiraWorklogWrites()).toBe(2);
  await expectDay(page.request, YESTERDAY, [X, A]);
});

test("203 AC-5 Hộp nhiều ngày, ngày đích đang được chọn: chuyển một dòng thì vẫn được chọn", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openLogAllDays(page);
  await lineMove(page, A).click();
  await mv(page, "to-yesterday").click();
  await expect(movedNote(page)).toHaveAttribute("data-count", "1", T10);
  await expectDialogState(page, "ready");
  await expect(dayCard(page, YESTERDAY)).toHaveAttribute("data-selected", "true");
  await expect(dayCard(page, YESTERDAY).getByTestId("worklog-log-day-joined")).toHaveText(JOINED(1, 1));
  await expect(confirmBtn(page)).toHaveText("Log 4 dòng lên Jira");
});

test("203 AC-5 Ngày chỉ có một dòng: nút một bấm ghi \"Chuyển sang hôm qua\"; hộp mở từ trang ngày thì trang ngày đọc lại", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await saveDay(page.request, TODAY, () => true, [A]);
  await page.goto(DAY_PATH);
  await expect(page.getByTestId("worklog-day-draft-row")).toHaveCount(1, T10);
  await page.getByTestId("worklog-day-drafts-log").click();
  await expectDialogState(page, "ready");

  const oneClick = dayCard(page, TODAY).getByTestId("worklog-log-day-to-yesterday");
  await expect(oneClick).toHaveText(ONE_CLICK(1));
  await oneClick.click();
  await expect(movedNote(page)).toHaveAttribute("data-count", "1", T10);
  await expectDialogState(page, "ready");
  // Ngày đích không có dòng sẵn: không có câu dòng đi cùng.
  await expect(dialog(page).getByTestId("worklog-log-day-joined")).toHaveCount(0);
  await page.getByTestId("worklog-log-cancel").click();
  await expect(page.getByTestId("worklog-day-draft-row")).toHaveCount(0, T10);
  await expectDay(page.request, YESTERDAY, [A]);
});

test("203 AC-6 Hộp đã cũ: tab khác vừa chuyển dòng A thì bấm log không ghi gì", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openLog(page);

  const other = await context.newPage();
  await openBoard(other);
  await entryMove(other, 1).click();
  await mv(other, "to-yesterday").click();
  await expectDay(page.request, YESTERDAY, [X, A]);
  await other.close();

  await page.bringToFront();
  await confirmBtn(page).click();
  const notice = dialog(page).getByTestId("worklog-log-notice");
  await expect(notice).toHaveAttribute("data-error", "draft_changed", T10);
  await expectDialogState(page, "ready");
  await expect(confirmBtn(page)).toHaveText("Log 2 dòng lên Jira");
  await expect(lineRow(page, ID.a)).toHaveCount(0);
  expect(await harness.jiraWorklogWrites()).toBe(0);
});

test("203 AC-8 Ô chọn ngày: giới hạn từ 29/11 tới hôm nay, không chọn ngày đang ở; ngày hợp lệ thì chuyển", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await boardMove(page).click();

  const date = mv(page, "date");
  await expect(date).toHaveAttribute("min", MIN_DATE);
  await expect(date).toHaveAttribute("max", TODAY);
  await expect(moveDialog(page)).toContainText(DATE_HINT);
  for (const [value, error] of [["2026-12-30", DATE_OUT], ["2026-11-28", DATE_OUT], [TODAY, DATE_SAME]] as const) {
    await date.fill(value);
    await expect(mv(page, "date-error")).toHaveText(error);
    await expect(mv(page, "confirm")).toBeDisabled();
  }
  await expectDay(page.request, TODAY, [A, B, C]);

  await date.fill(OLDER);
  await expect(mv(page, "date-error")).toHaveCount(0);
  await expect(mv(page, "date-picked")).toHaveText(DATE_PICKED);
  await expect(mv(page, "confirm")).toHaveText("Chuyển");
  await mv(page, "confirm").click();
  await expect(board(page)).toHaveAttribute("data-date", OLDER, T10);
  await expect(entries(page)).toHaveCount(3, T10);
  await expectDay(page.request, OLDER, [A, B, C]);
  await expectDay(page.request, TODAY, []);
});

test("203 AC-8 Từ hôm qua chỉ có nút Hôm nay", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page, YESTERDAY);
  await boardMove(page).click();
  await expect(mv(page, "from-relative")).toContainText("Hôm qua");
  await expect(mv(page, "to-yesterday")).toHaveCount(0);
  await expect(mv(page, "to-today")).toHaveText(TO_TODAY);
  await mv(page, "to-today").click();
  await expect(board(page)).toHaveAttribute("data-date", TODAY, T10);
  await expectDay(page.request, TODAY, [A, B, C, X]);
});

test("203 AC-8 Ngày đích quá 30 dòng: không dòng nào chuyển, chọn ít hơn thì chuyển được", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  const filler = Array.from({ length: 28 }, (_, i): Line => ({ logTicket: "SM-1", durationMinutes: 5, description: `テスト作業 ${i + 1}` }));
  await saveDay(page.request, YESTERDAY, () => true, filler);
  await openBoard(page);
  await boardMove(page).click();
  await lineCheckbox(page, ID.c).uncheck();
  await mv(page, "to-yesterday").click();

  await expect(mv(page, "notice")).toHaveAttribute("data-error", "too_many_entries", T10);
  await expectTexts(mv(page, "notice"), TOO_MANY);
  await expect(moveDialog(page)).toBeVisible();
  await expectDay(page.request, TODAY, [A, B, C]);
  expect((await draftsOf(page.request, YESTERDAY)).entries).toHaveLength(29);

  await lineCheckbox(page, ID.b).uncheck();
  await mv(page, "to-yesterday").click();
  await expect(moveDialog(page)).toHaveCount(0, T10);
  await expectDay(page.request, TODAY, [B, C]);
  await expect.poll(async () => (await draftsOf(page.request, YESTERDAY)).entries.length).toBe(30);
});

test("203 AC-8 Đang log lên Jira thì từ chối, ở lại màn chọn (bảng và hộp)", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await page.route(`**${MOVE_API}`, (route) => route.fulfill({ status: 409, json: { error: "batch_in_progress" } }));
  await openBoard(page);

  await boardMove(page).click();
  await mv(page, "to-yesterday").click();
  await expect(mv(page, "notice")).toHaveAttribute("data-error", "batch_in_progress", T10);
  await expectTexts(mv(page, "notice"), IN_PROGRESS);
  await expect(moveDialog(page)).toBeVisible();
  await mv(page, "back").click();

  await openLog(page);
  await dayCard(page, TODAY).getByTestId("worklog-log-day-move").click();
  await mv(page, "to-yesterday").click();
  await expect(mv(page, "notice")).toHaveAttribute("data-error", "batch_in_progress", T10);
  await expectTexts(mv(page, "notice"), IN_PROGRESS);
  await expect(dialog(page)).toHaveAttribute("data-view", "move");
  await expectDay(page.request, TODAY, [A, B, C]);
});

test("203 AC-8 Mất phản hồi khi chuyển ở bảng: khoá nút tới khi tải lại nháp", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openEntryMove(page, 1);
  await loseMoveResponse(page);
  await mv(page, "to-yesterday").click();

  await expect(mv(page, "notice")).toBeVisible(T10);
  await expectTexts(mv(page, "notice"), NET_BOARD);
  await expect(mv(page, "to-yesterday")).toBeDisabled();
  await expect(mv(page, "reload")).toHaveText("Tải lại nháp");
  await mv(page, "reload").click();
  await expect(entries(page)).toHaveCount(2, T10);
  await expect(entryOf(page, ID.a)).toHaveCount(0);
  await expectDay(page.request, YESTERDAY, [X, A]);
});

test("203 AC-8 Mất phản hồi khi chuyển trong hộp: hộp kiểm lại và bảo xem dòng đang ở đâu", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openLog(page);
  await lineMove(page, A).click();
  await loseMoveResponse(page);
  await mv(page, "to-yesterday").click();

  await expectTexts(dialog(page), NET_DIALOG);
  await expectDialogState(page, "ready");
  await expect(dialog(page)).not.toHaveAttribute("data-view", "move");
  await expect(dayCard(page, TODAY)).toHaveAttribute("data-lines", "2");
  expect(await harness.jiraWorklogWrites()).toBe(0);
});

test("203 AC-9 Bảng còn thay đổi chưa lưu thì bấm chuyển ngày lưu rồi mới mở hộp", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await expect(boardMove(page)).toBeEnabled(T10);
  const rowB = entryOf(page, ID.b);
  const descriptionB = rowB.getByTestId("worklog-board-entry-description");
  const hint = page.getByTestId("worklog-board-move-hint");

  // Nút cả ngày.
  await openRow(rowB);
  await descriptionB.fill("朝会（修正）");
  await expect(boardMove(page)).toBeEnabled();
  await expect(entryMove(page, 2)).toBeEnabled();
  await expect(hint).toHaveCount(0);
  await boardMove(page).click();
  await expect(moveLine(page, ID.b)).toContainText("朝会（修正）", T10);
  expect(await descriptionsOf(page.request, TODAY)).toContain("朝会（修正）");
  await mv(page, "back").click();
  await expect(moveDialog(page)).toHaveCount(0, T10);

  // Nút của một dòng.
  await openRow(rowB);
  await descriptionB.fill("朝会（再修正）");
  await entryMove(page, 2).click();
  await expect(moveLine(page, ID.b)).toContainText("朝会（再修正）", T10);
  expect(await descriptionsOf(page.request, TODAY)).toContain("朝会（再修正）");
});

test("203 AC-9 Đang chờ AI trả lời thì khoá nút chuyển ngày", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await harness.setWorklogAi([{ output: { kind: "clarify", message: "Việc nào vậy?", operations: [] } }]);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(`**${CHAT_MESSAGES_API}`, async (route) => {
    await gate;
    await route.continue();
  });
  await openBoard(page);
  await expect(boardMove(page)).toBeEnabled(T10);
  await openRow(entries(page).nth(0));
  await sendChat(page, "thêm việc hôm nay");

  const hint = page.getByTestId("worklog-board-move-hint");
  await expect(hint).toHaveAttribute("data-reason", "chat_pending");
  await expect(hint).toHaveText(LOCK_CHAT);
  await expect(boardMove(page)).toBeDisabled();
  await expect(entryMove(page, 1)).toBeDisabled();
  await expect(page.getByTestId("worklog-board-log")).toBeDisabled();
  release();
  await expect(boardMove(page)).toBeEnabled(T10);
  await expect(hint).toHaveCount(0);
});

/** Jira đã có một worklog giống A (SM-1, 29/12, 1h30). */
const jiraHasA = (harness: Harness) =>
  harness.setJiraWorklogs({
    token: T_MAI,
    issues: [
      {
        ...MAI_JIRA[0]!,
        worklogs: [{ id: "30001", author: { key: J_MAI.key, name: J_MAI.name }, started: `${TODAY}T09:00:00.000+0700`, timeSpentSeconds: 5400 }],
      },
      MAI_JIRA[1]!,
    ],
  });
async function expectJiraNote(page: Page) {
  await expectTexts(mv(page, "jira-note"), [JIRA_NOTE_TITLE, JIRA_NOTE_BODY]);
}

test("203 AC-10 Dòng đang cảnh báo trùng: ẩn nút một bấm, nhắc trước khi chuyển trong hộp và ở bảng", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await jiraHasA(harness);
  await openBoard(page);
  await openLog(page);
  await expect(lineRow(page, ID.a).getByTestId("worklog-log-duplicate")).toHaveCount(1);
  await expect(dayCard(page, TODAY).getByTestId("worklog-log-day-move")).toBeVisible(T10);
  await expect(dialog(page).getByTestId("worklog-log-day-to-yesterday")).toHaveCount(0);

  await dayCard(page, TODAY).getByTestId("worklog-log-day-move").click();
  await expectJiraNote(page);
  await expectDay(page.request, TODAY, [A, B, C]);
  // Lời nhắc chỉ hiện khi dòng đó đang được tick.
  await lineCheckbox(page, ID.a).uncheck();
  await expect(mv(page, "jira-note")).toHaveCount(0);

  // Đóng hộp, bảng vẫn nhớ cảnh báo của lần kiểm.
  await mv(page, "back").click();
  await page.getByTestId("worklog-log-cancel").click();
  await openEntryMove(page, 2);
  await expect(moveDialog(page)).toBeVisible(T10);
  await expect(mv(page, "jira-note")).toHaveCount(0);
  await lineCheckbox(page, ID.a).check();
  await expectJiraNote(page);
  await mv(page, "to-yesterday").click();
  await expectDay(page.request, YESTERDAY, [X, A, B]);
});

test("203 AC-10 Lần log không rõ đã ghi chưa: bảng nhắc trước khi chuyển; màn kết quả không có nút chuyển", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ unreachable: "timeout" }] });
  await openBoard(page);
  await openLog(page);
  await expect(dialog(page).getByTestId("worklog-log-line-move")).toHaveCount(3);
  await confirmBtn(page).click();
  await expectDialogState(page, "done");
  await expect(dialog(page).locator(`[data-testid="worklog-log-result"][data-entry-id="${ID.a}"]`)).toHaveAttribute("data-status", "uncertain");
  for (const id of ["worklog-log-day-move", "worklog-log-day-to-yesterday", "worklog-log-line-move"]) {
    await expect(dialog(page).getByTestId(id)).toHaveCount(0);
  }
  await page.getByTestId("worklog-log-close").click();

  await openEntryMove(page, 1);
  await expectJiraNote(page);
  await expectDay(page.request, TODAY, [A, B, C]);
});

// ---- 202 ----

test("202 AC-1 Không nói ngày thì vào hôm nay, không hỏi lại", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([step("Mình đã thêm 1 dòng.", [add(TODAY, A, null)])]);
  await openBoard(page);
  await sendChat(page, "sửa form SM-1 1h30");

  await expect(entries(page)).toHaveCount(1, T10);
  await expect(board(page)).not.toContainText(NO_GUESS_TEXT);
  const reply = page.locator('[data-testid="worklog-chat-message"][data-role="assistant"]');
  await expect(reply).toHaveCount(1);
  await expect(reply).not.toContainText(NO_GUESS_TEXT);
  await expect(reply.getByRole("button", { name: /ngày|hôm qua|hôm nay/i })).toHaveCount(0);
  expect((await draftsOf(page.request, TODAY)).entries.map((e) => e.dateGuessed)).toEqual([true]);
});

test("202 AC-2 Đang mở bảng ngày khác thì tính tới ngày đó", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([step("Mình đã thêm 1 dòng.", [add(TODAY, C, null)])]);
  await openBoard(page, FRIDAY);
  await sendChat(page, "review PR 1h");

  await expect(entries(page)).toHaveCount(1, T10);
  await expect(board(page)).toHaveAttribute("data-date", FRIDAY);
  await expect(board(page)).not.toContainText(NO_GUESS_TEXT);
  await expectDay(page.request, FRIDAY, [C]);
  expect((await draftsOf(page.request, FRIDAY)).entries.map((e) => e.dateGuessed)).toEqual([true]);
  await expectDay(page.request, TODAY, []);
});

test("202 AC-5 Chuyển ngày dòng ngày đoán: sang cuối ngày đích và hết đánh dấu", async ({ page, context, baseURL, harness }) => {
  await backgroundGuessedA(harness, page, context, baseURL!);
  await openBoard(page);
  expect((await draftsOf(page.request, TODAY)).entries.filter((e) => e.dateGuessed).map((e) => e.id)).toEqual([ID.a]);

  await openEntryMove(page, 1);
  await mv(page, "to-yesterday").click();
  await page.getByTestId("worklog-board-moved-link").click();
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(entries(page)).toHaveCount(2, T10);
  await expect(entries(page).nth(1)).toHaveAttribute("data-entry-id", String(ID.a));
  expect((await draftsOf(page.request, YESTERDAY)).entries.filter((e) => e.dateGuessed)).toEqual([]);
});

test("202 AC-7 Trả lời bằng chat \"à hôm qua nhé\"", async ({ page, context, baseURL, harness }) => {
  await readyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([
    step("Mình đã thêm 1 dòng.", [add(TODAY, A, null)]),
    step("Mình đã chuyển sang hôm qua.", [{ op: "update", entryId: 1, entry: entryOut(YESTERDAY, A, "hôm qua") }]),
  ]);
  await openBoard(page);
  await sendChat(page, "sửa form SM-1 1h30");
  await expect(entries(page)).toHaveCount(1, T10);
  expect((await draftsOf(page.request, TODAY)).entries.map((e) => e.dateGuessed)).toEqual([true]);

  await sendChat(page, "à hôm qua nhé");
  await expectDay(page.request, YESTERDAY, [A]);
  await openBoard(page, YESTERDAY);
  await expect(entries(page)).toHaveCount(1, T10);
  expect((await draftsOf(page.request, YESTERDAY)).entries.filter((e) => e.dateGuessed)).toEqual([]);
});

test("202 AC-10 Chuyển trong hộp khi dòng vừa bị xoá ở tab khác: không dòng nào đổi, hộp kiểm lại", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await openLog(page);
  await dayCard(page, TODAY).getByTestId("worklog-log-day-move").click();
  await expect(mv(page, "ask")).toHaveText(ASK_ALL(3));
  await saveDay(page.request, TODAY, (e) => e.id !== ID.a);
  await mv(page, "to-yesterday").click();

  await expectTexts(dialog(page), DIALOG_STALE);
  await expectDialogState(page, "ready");
  await expect(dialog(page)).not.toHaveAttribute("data-view", "move");
  await expect(lineRow(page, ID.a)).toHaveCount(0);
  await expect(dayCard(page, TODAY)).toHaveAttribute("data-lines", "2");
  await expectDay(page.request, TODAY, [B, C]);
  await expectDay(page.request, YESTERDAY, [X]);
});

test("202 AC-10 Chuyển ở bảng khi dòng vừa được chuyển ở tab khác: không dòng nào đổi, danh sách mới", async ({ page, context, baseURL, harness }) => {
  await background(harness, page, context, baseURL!);
  await openBoard(page);
  await boardMove(page).click();
  await expect(mv(page, "ask")).toHaveText(ASK_ALL(3));
  await api(page.request, "POST", MOVE_API, { fromDate: TODAY, toDate: YESTERDAY, entryIds: [ID.a] });
  await mv(page, "to-yesterday").click();

  await expect(mv(page, "notice")).toHaveAttribute("data-error", "draft_changed", T10);
  await expectTexts(mv(page, "notice"), BOARD_STALE);
  await expect(moveDialog(page)).toBeVisible();
  await expect(moveLine(page, ID.a)).toHaveCount(0);
  await expect(moveLine(page, ID.b)).toHaveCount(1);
  await expectDay(page.request, TODAY, [B, C]);
  await expectDay(page.request, YESTERDAY, [X, A]);
});
