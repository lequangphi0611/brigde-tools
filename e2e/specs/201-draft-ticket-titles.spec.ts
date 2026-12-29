// @story: 201
import { test, expect, type Harness, type JiraIssueRef } from "../support/harness";
import type { APIRequestContext, BrowserContext, Page, Request, Route } from "@playwright/test";

/**
 * Bảng nháp hiện tiêu đề ticket, dòng ở dạng đọc, bấm bút mới sửa, nháp tự lưu và có Hoàn tác (201), trang
 * `/worklog-assistant/chat?date=`.
 *
 * Harness sẵn có, không thêm gì: `setJiraIssues` (ticket + kịch bản đọc), `jiraIssueReads()`, `jiraWrites()`, `setWorklogAi`.
 * "Jira chậm", "app không phản hồi" và giữ một lần lưu dựng bằng `page.route`. Thời gian chờ tự lưu điều khiển bằng `page.clock`
 * (dừng đồng hồ rồi `runFor`), không khoá số mili giây. Khối "Đã log" để trống (không worklog nào), để số lần đọc ticket chỉ đến
 * từ bảng nháp và hộp log. AC-8 khoá bằng unit (bảng của spec 201).
 */
test.use({ timezoneId: "America/Los_Angeles" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_PATH = "/worklog-assistant";
const API = "/api/worklog-assistant";
const DRAFTS_API = `${API}/drafts`;
const TITLES_API = `${API}/ticket-titles`;
const CHAT_MESSAGES_API = `${API}/chat/messages`;

// ---- Dữ liệu giả ----

/** Đồng hồ server: 10:00 thứ Ba 29/12/2026 giờ VN. */
const NOW = "2026-12-29T03:00:00Z";
const TODAY = "2026-12-29";
const YESTERDAY = "2026-12-28";
const JIRA_URL = "https://jira.e2e.test";
const AI_BASE_URL = "https://litellm.corp-test.local";
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = "mai";
const PASSWORD = "mat-khau-thanh-vien-1";

const TITLE_1 = "Sửa form đăng nhập";
const TITLE_2 = "Họp tuần";
const TITLE_3 = "Rà soát bảo mật";
const issue = (key: string, summary: string): JiraIssueRef => ({ key, summary });
const SM1 = issue("SM-1", TITLE_1);
const SM2 = issue("SM-2", TITLE_2);
const SM3 = issue("SM-3", TITLE_3);

interface Line {
  logTicket: string | null;
  durationMinutes: number | null;
  description: string;
}
const line = (logTicket: string | null, durationMinutes: number | null, description: string): Line => ({ logTicket, durationMinutes, description });
const A = line("SM-1", 60, "ログイン画面の不具合を修正");
const B = line("SM-2", 30, "週次の定例ミーティング");
const C = line("SM-1", 120, "プルリクエストのレビュー対応");
const D = line(null, 15, "問い合わせへの返信");
/** Id theo thứ tự tạo sau `/reset`: A = 1, B = 2, C = 3, D = 4. */
const BACKGROUND = [A, B, C, D];

// ---- Copy (mục UI của spec 201) ----

const LOADING = "Đang đọc tiêu đề…";
const NOT_FOUND = "Không tìm thấy trên Jira hoặc bạn không có quyền xem.";
const FORBIDDEN = "Jira từ chối cho bạn xem ticket này.";
const UNCHECKED = "Chưa đọc được tiêu đề.";
const RETRY_2 = "Đọc lại 2 ticket";
const RETRY_DONE = "Đã đọc xong tiêu đề ticket.";
const RETRY_STILL = "Vẫn chưa đọc được tiêu đề của 2 ticket.";
const CHANGING = (from: string) => `Đổi từ ${from}. Rời ô thì đọc tiêu đề mới.`;
const COUNT = (key: string, n: number, total: string) => `${key} có ${n} dòng, tổng ${total}`;
const NOT_CONNECTED_TITLE = "Chưa kết nối Jira";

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
  durationMinutes: number | null;
  description: string;
}
interface DraftDay {
  version: number;
  entries: DraftEntry[];
}
interface PutBody {
  baseVersion: number;
  entries: Array<Omit<DraftEntry, "id"> & { id: number | null }>;
}
const draftsOf = async (request: APIRequestContext) => (await api(request, "GET", `${DRAFTS_API}?date=${TODAY}`)) as DraftDay;
const rowsOf = (day: DraftDay) => day.entries.map((e) => [e.id, e.logTicket, e.durationMinutes, e.description]);
const contentOf = (day: DraftDay) => day.entries.map((e) => [e.logTicket, e.durationMinutes, e.description]);
const content = (lines: Line[]) => lines.map((l) => [l.logTicket, l.durationMinutes, l.description]);

const putDraft = (request: APIRequestContext, date: string, baseVersion: number, lines: Line[]) =>
  api(request, "PUT", `${DRAFTS_API}/${date}`, { baseVersion, entries: lines.map((l) => ({ id: null, workRef: null, ...l })) });

const connectJira = (page: Page) => api(page.request, "PUT", `${API}/connection`, { token: T_MAI });

/** Mai dùng được Worklog Assistant, nháp hôm nay đã lưu; `page` mang phiên mai. */
async function given(
  harness: Harness,
  page: Page,
  context: BrowserContext,
  baseURL: string,
  opts: { lines?: Line[]; issues?: JiraIssueRef[]; connected?: boolean } = {},
) {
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
  if (opts.connected !== false) await connectJira(page);
  await harness.setJiraIssues({ token: T_MAI, issues: opts.issues ?? [SM1, SM2] });
  await putDraft(page.request, TODAY, 0, opts.lines ?? BACKGROUND);
}

// ---- Locator ----

const board = (page: Page) => page.getByTestId("worklog-board");
const draft = (page: Page) => page.getByTestId("worklog-board-draft");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const entryOf = (page: Page, id: number | "new") => page.locator(`[data-testid="worklog-board-entry"][data-entry-id="${id}"]`);
const part = (page: Page, id: number | "new", name: string) => entryOf(page, id).getByTestId(`worklog-board-entry-${name}`);
const ticketInput = (page: Page, id: number | "new") => part(page, id, "ticket");
const durationInput = (page: Page, id: number | "new") => part(page, id, "duration");
const descriptionInput = (page: Page, id: number | "new") => part(page, id, "description");
const titleIn = (page: Page, id: number) => entryOf(page, id).getByTestId("worklog-board-title");
const retryButton = (page: Page) => page.getByTestId("worklog-board-title-retry").first();
const pen = (page: Page, no: number) => page.getByRole("button", { name: `Sửa dòng ${no}`, exact: true });
const trash = (page: Page, no: number) => page.getByRole("button", { name: `Xoá dòng ${no}`, exact: true });
const addButton = (page: Page) => page.getByTestId("worklog-board-add");
const saveState = (page: Page) => page.getByTestId("worklog-board-save-state");
const undoButton = (page: Page) => page.getByTestId("worklog-board-undo");
const logButton = (page: Page) => page.getByTestId("worklog-board-log");
const logDialog = (page: Page) => page.getByTestId("worklog-log-dialog");

// ---- Thao tác ----

const pathOf = (url: string) => new URL(url).pathname;
const isDraftPut = (r: Request) => r.method() === "PUT" && pathOf(r.url()) === `${DRAFTS_API}/${TODAY}`;

/** Ghi lại `keys` của mọi lần trang hỏi tiêu đề. */
function recordTitleRequests(page: Page): string[][] {
  const asked: string[][] = [];
  page.on("request", (r: Request) => {
    if (r.method() === "GET" && pathOf(r.url()) === TITLES_API) asked.push((new URL(r.url()).searchParams.get("keys") ?? "").split(","));
  });
  return asked;
}
/** Ghi lại thân mọi lần trang gửi `PUT /drafts/:hôm nay`. */
function recordPuts(page: Page): PutBody[] {
  const puts: PutBody[] = [];
  page.on("request", (r: Request) => {
    if (isDraftPut(r)) puts.push(r.postDataJSON() as PutBody);
  });
  return puts;
}

async function expectBoardReady(page: Page, date: string = TODAY) {
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(draft(page)).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
/** `clock: true` cài đồng hồ giả của trình duyệt (vẫn chạy tới khi `pauseClock`). */
async function openBoard(page: Page, opts: { clock?: boolean } = {}) {
  if (opts.clock === true) await page.clock.install({ time: new Date(NOW) });
  await page.goto(`${HOME_PATH}/chat?date=${TODAY}`);
  await expectBoardReady(page);
}
async function pauseClock(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1_000);
}
/** Cho đồng hồ trang chạy `ms` rồi đợi một lượt qua lại với trang, để mọi request đã phát ra được ghi nhận. */
async function elapse(page: Page, ms: number) {
  await page.clock.runFor(ms);
  await page.evaluate(() => 0);
}

/** Bấm bút dòng thứ `no` (id mặc định trùng số dòng), đợi dòng mở. */
async function openRow(page: Page, no: number, id: number = no) {
  await pen(page, no).click();
  await expect(entryOf(page, id)).toHaveAttribute("data-mode", "edit", T10);
  await expect(ticketInput(page, id)).toBeFocused();
}
async function closeRow(page: Page, id: number) {
  await part(page, id, "done").click();
  await expect(entryOf(page, id)).toHaveAttribute("data-mode", "read", T10);
}
async function expectServer(page: Page, expected: Array<Array<string | number | null>>) {
  await expect.poll(async () => contentOf(await draftsOf(page.request)), T10).toEqual(expected);
}
async function expectSaved(page: Page) {
  await expect(saveState(page)).toHaveAttribute("data-state", "saved", T10);
}
async function expectTitle(page: Page, id: number, title: string) {
  await expect(titleIn(page, id)).toHaveAttribute("data-status", "ok", T10);
  await expect(titleIn(page, id)).toHaveText(title);
}
async function expectNoTitle(page: Page, id: number, status: "not_found" | "forbidden" | "unchecked", text: string) {
  await expect(titleIn(page, id)).toHaveAttribute("data-status", status, T10);
  await expect(titleIn(page, id)).toContainText(text);
}
/** Thứ tự dòng đang hiện (theo id) và tên "Dòng N". */
async function expectOrder(page: Page, ids: number[]) {
  await expect(entries(page)).toHaveCount(ids.length, T10);
  for (const [i, id] of ids.entries()) {
    await expect(entries(page).nth(i), `dòng đứng thứ ${i + 1}`).toHaveAttribute("data-entry-id", String(id));
    await expect(entries(page).nth(i)).toHaveAccessibleName(new RegExp(`^Dòng ${i + 1}(,|$)`));
  }
}

// ---------------------------------------------------------------------------
// Tiêu đề ticket
// ---------------------------------------------------------------------------

test("AC-1 Thấy title của ticket", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const asked = recordTitleRequests(page);
  const before = await harness.jiraIssueReads();

  await openBoard(page);
  await expectTitle(page, 1, TITLE_1);
  await expectTitle(page, 2, TITLE_2);
  await expectTitle(page, 3, TITLE_1);
  await expect(titleIn(page, 1)).toHaveAttribute("data-ticket", "SM-1");
  await expect(titleIn(page, 2)).toHaveAttribute("data-ticket", "SM-2");
  await expect(titleIn(page, 4)).toHaveCount(0);

  expect((await harness.jiraIssueReads()) - before, "mỗi ticket đọc một lần").toBe(2);
  expect(asked.flat().sort()).toEqual(["SM-1", "SM-2"]);
});

test("AC-2 Ticket có nhiều dòng thì nói ra, thứ tự giữ nguyên", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await openBoard(page);
  await expectTitle(page, 1, TITLE_1);

  await expectOrder(page, [1, 2, 3, 4]);
  for (const id of [1, 3]) await expect(part(page, id, "ticket-count")).toHaveText(COUNT("SM-1", 2, "3h"));
  for (const id of [2, 4]) await expect(part(page, id, "ticket-count")).toHaveCount(0);

  // Log lên Jira: vẫn hai worklog SM-1 riêng, đúng giờ và mô tả từng dòng.
  await logButton(page).click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await logDialog(page).getByTestId("worklog-log-confirm").click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "done", T10);
  const writes = (await harness.jiraWrites()).map((w) => {
    const body = w.body as { comment: string; timeSpentSeconds: number };
    return [w.issueKey, body.timeSpentSeconds, body.comment];
  });
  expect(writes).toEqual([
    ["SM-1", 3600, A.description],
    ["SM-2", 1800, B.description],
    ["SM-1", 7200, C.description],
  ]);
});

test("AC-2 Ticket có nhiều dòng thì nói ra, thứ tự giữ nguyên: câu đếm theo ô đang hiện", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await openBoard(page);
  const countA = part(page, 1, "ticket-count");
  await expect(countA).toHaveText(COUNT("SM-1", 2, "3h"), T10);

  await openRow(page, 3);
  await durationInput(page, 3).fill("");
  await expect(countA).toHaveText(`${COUNT("SM-1", 2, "1h")} (1 dòng thiếu giờ chưa tính)`);
  await durationInput(page, 3).fill("30m");
  await expect(countA).toHaveText(COUNT("SM-1", 2, "1h 30m"));
  // Ô ticket đang là mã khác thì dòng đó không còn được đếm.
  await ticketInput(page, 3).fill("SM-9");
  await expect(countA).toHaveCount(0);
  await ticketInput(page, 3).fill("SM-1");
  await expect(countA).toHaveText(COUNT("SM-1", 2, "1h 30m"));

  // Dòng mới chưa lưu không tính.
  await closeRow(page, 3);
  await addButton(page).click();
  await ticketInput(page, "new").fill("SM-1");
  await expect(countA).toHaveText(COUNT("SM-1", 2, "1h 30m"));
});

test("AC-3 Bảng không chờ Jira", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const held: Route[] = [];
  let holding = true;
  await page.route(
    (url) => url.pathname === TITLES_API,
    async (route) => {
      if (holding) held.push(route);
      else await route.continue();
    },
  );

  await openBoard(page);
  await expect.poll(() => held.length, T10).toBe(1);
  for (const id of [1, 2, 3]) {
    await expect(titleIn(page, id)).toHaveAttribute("data-status", "loading");
    await expect(titleIn(page, id)).toHaveText(LOADING);
  }
  await expect(entries(page)).toHaveCount(4);
  await expect(logButton(page)).toBeEnabled();
  const edited = "ログイン画面の不具合を修正しました";
  await openRow(page, 1);
  await descriptionInput(page, 1).fill(edited);
  await closeRow(page, 1);
  await expectServer(page, content([{ ...A, description: edited }, B, C, D]));
  await logButton(page).click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("worklog-log-cancel").click();
  await expect(logDialog(page)).toHaveCount(0);

  holding = false;
  for (const route of held) await route.continue();
  await expectTitle(page, 1, TITLE_1);
  await expectTitle(page, 2, TITLE_2);
});

test("AC-4 Ticket không xem được", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, {
    lines: [A, line("XX-9", 30, "別プロジェクトの調査"), line("SM-3", 45, "権限設定の確認"), B],
    issues: [SM1, SM2, SM3],
  });
  await harness.setJiraIssues({ token: T_MAI, script: { key: "XX-9", status: 404 } });
  await harness.setJiraIssues({ token: T_MAI, script: { key: "SM-3", status: 403 } });

  await openBoard(page);
  await expectNoTitle(page, 2, "not_found", NOT_FOUND);
  await expectNoTitle(page, 3, "forbidden", FORBIDDEN);
  await expectTitle(page, 1, TITLE_1);
  await expectTitle(page, 4, TITLE_2);
  await expect(page.getByTestId("worklog-board-title-retry")).toHaveCount(0);
  for (const no of [1, 2, 3, 4]) {
    await expect(pen(page, no)).toBeEnabled();
    await expect(trash(page, no)).toBeEnabled();
  }
  await openRow(page, 2);
  await expect(durationInput(page, 2)).toBeEditable();
  await expect(logButton(page)).toBeEnabled();
});

test("AC-4 Ticket không xem được: ticket đã có kết quả không bị hỏi lại", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, {
    lines: [A, line("XX-9", 30, "別プロジェクトの調査"), line("SM-3", 45, "権限設定の確認"), C],
    issues: [SM1, SM3],
  });
  await harness.setJiraIssues({ token: T_MAI, script: { key: "XX-9", status: 404 } });
  await harness.setJiraIssues({ token: T_MAI, script: { key: "SM-3", status: 403 } });
  const asked = recordTitleRequests(page);

  await openBoard(page, { clock: true });
  await expectTitle(page, 1, TITLE_1);
  await expectNoTitle(page, 2, "not_found", NOT_FOUND);
  await expectNoTitle(page, 3, "forbidden", FORBIDDEN);
  const requests = asked.length;
  const reads = await harness.jiraIssueReads();

  // Dựng lại bảng nhiều cách: để yên, sửa rồi lưu, sang ngày khác rồi quay lại (không tải lại trang).
  await elapse(page, 60_000);
  await openRow(page, 1);
  await descriptionInput(page, 1).fill("ログイン画面の修正");
  await closeRow(page, 1);
  await expect.poll(async () => (await draftsOf(page.request)).entries[0]!.description, T10).toBe("ログイン画面の修正");
  await page.getByTestId("worklog-board-prev").click();
  await expect(page.getByTestId("worklog-board-draft-empty")).toBeVisible(T10);
  await page.getByTestId("worklog-board-next").click();
  await expectBoardReady(page);
  await expectTitle(page, 1, TITLE_1);
  await expectNoTitle(page, 2, "not_found", NOT_FOUND);
  await expectNoTitle(page, 3, "forbidden", FORBIDDEN);
  await elapse(page, 60_000);

  expect(asked.length, "không hỏi thêm lần nào").toBe(requests);
  expect(await harness.jiraIssueReads()).toBe(reads);
});

test("AC-5 Jira hỏng giữa chừng", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, {
    lines: [A, line("XX-9", 30, "別プロジェクトの調査"), B, line("SM-3", 45, "権限設定の確認")],
    issues: [SM1, SM2, SM3],
  });
  await harness.setJiraIssues({ token: T_MAI, script: { key: "XX-9", status: 404 } });
  await harness.setJiraIssues({ token: T_MAI, script: { key: "SM-2", status: 500 } });
  const asked = recordTitleRequests(page);

  await openBoard(page, { clock: true });
  await expectTitle(page, 1, TITLE_1);
  await expectNoTitle(page, 3, "unchecked", UNCHECKED);
  await expectNoTitle(page, 4, "unchecked", UNCHECKED);
  await expect(titleIn(page, 3)).not.toContainText(NOT_FOUND);
  await expect(titleIn(page, 4)).not.toContainText(NOT_FOUND);
  await expect(retryButton(page)).toHaveText(RETRY_2);
  // Để yên thì không tự hỏi lại.
  const first = asked.length;
  await elapse(page, 60_000);
  expect(asked.length, "không có vòng lặp hỏi lại").toBe(first);

  // Sửa, lưu và mở hộp log vẫn được.
  await openRow(page, 1);
  await descriptionInput(page, 1).fill("ログイン画面の修正");
  await closeRow(page, 1);
  await expect.poll(async () => (await draftsOf(page.request)).entries[0]!.description, T10).toBe("ログイン画面の修正");
  await logButton(page).click();
  await expect(logDialog(page)).toBeVisible(T10);
  await expect(logDialog(page)).not.toHaveAttribute("data-state", "checking", T10);
  await page.keyboard.press("Escape");
  await expect(logDialog(page)).toHaveCount(0);

  await page.evaluate(() => {
    (window as unknown as { notReloaded?: boolean }).notReloaded = true;
  });
  // Jira còn hỏng: bấm đọc lại thì nói vẫn chưa đọc được.
  await expectNoTitle(page, 3, "unchecked", UNCHECKED);
  await retryButton(page).click();
  await expect(page.getByTestId("worklog-board-title-status")).toHaveText(RETRY_STILL, T10);
  await expect(retryButton(page)).toHaveText(RETRY_2);

  // Jira hồi (đặt lại ticket là bỏ kịch bản lỗi).
  await harness.setJiraIssues({ token: T_MAI, issues: [SM2] });
  const requests = asked.length;
  await retryButton(page).click();
  await expectTitle(page, 3, TITLE_2);
  await expectTitle(page, 4, TITLE_3);
  await expectTitle(page, 1, TITLE_1);
  await expect(page.getByTestId("worklog-board-title-retry")).toHaveCount(0);
  await expect(page.getByTestId("worklog-board-title-status")).toHaveText(RETRY_DONE);
  expect(await page.evaluate(() => (window as unknown as { notReloaded?: boolean }).notReloaded), "không tải lại trang").toBe(true);
  expect(asked.slice(requests).flat().sort(), "đọc lại hỏi ticket chưa đọc được và ticket không xem được, không hỏi ticket đã có tiêu đề").toEqual([
    "SM-2",
    "SM-3",
    "XX-9",
  ]);
});

test("AC-6 Chưa kết nối Jira, hoặc token cần nhập lại: chưa kết nối", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, { connected: false });

  await openBoard(page);
  await expect(page.getByTestId("worklog-board-logged-notice")).toHaveAttribute("data-reason", "not_connected", T10);
  for (const [id, key] of [[1, "SM-1"], [2, "SM-2"], [3, "SM-1"]] as const) await expect(part(page, id, "ticket-text")).toHaveText(key);
  await expect(page.getByTestId("worklog-board-title")).toHaveCount(0);
  await expect(board(page).getByText(NOT_CONNECTED_TITLE)).toHaveCount(1);
  await openRow(page, 1);
  await descriptionInput(page, 1).fill("ログイン画面の修正");
  await closeRow(page, 1);
  await expectServer(page, content([{ ...A, description: "ログイン画面の修正" }, B, C, D]));
  await expectSaved(page);
  await expect(page.getByTestId("worklog-board-title")).toHaveCount(0);
  await expect(board(page).getByText(NOT_CONNECTED_TITLE)).toHaveCount(1);

  // Kết nối xong thì cùng bảng đó có tiêu đề.
  await connectJira(page);
  await page.reload();
  await expectBoardReady(page);
  await expectTitle(page, 1, TITLE_1);
  await expectTitle(page, 2, TITLE_2);
});

test("AC-6 Chưa kết nối Jira, hoặc token cần nhập lại: token bị Jira từ chối", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  // Khối "Đã log" đọc được, chỉ lần đọc ticket bị 401: trang phải đọc lại khối đó để thông báo hiện ra.
  await harness.setJiraIssues({ token: T_MAI, script: { key: "SM-1", status: 401 } });

  await openBoard(page);
  const notice = page.getByTestId("worklog-board-logged-notice");
  await expect(notice).toHaveAttribute("data-reason", "needs_reentry", T10);
  await expect(notice).toHaveCount(1);
  await expect(board(page).getByRole("link", { name: "Mở trang Kết nối Jira" })).toHaveCount(1);
  await expect(page.getByTestId("worklog-board-title")).toHaveCount(0);
  await expect(entries(page)).toHaveCount(4);
  await openRow(page, 1);
  await descriptionInput(page, 1).fill("ログイン画面の修正");
  await closeRow(page, 1);
  await expectServer(page, content([{ ...A, description: "ログイン画面の修正" }, B, C, D]));
});

test("AC-7 Chỉ là cách hiển thị", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await harness.setWorklogAi([{ output: { kind: "off_topic", message: "Mình chỉ giúp soạn log work.", operations: [] } }]);
  const original = await draftsOf(page.request);
  const puts = recordPuts(page);

  await openBoard(page, { clock: true });
  await expectTitle(page, 1, TITLE_1);
  await expectTitle(page, 2, TITLE_2);
  await expect(part(page, 1, "ticket-count")).toHaveText(COUNT("SM-1", 2, "3h"));
  await elapse(page, 10_000);
  expect(puts, "tiêu đề và câu đếm không làm nháp thành đã sửa").toEqual([]);
  await expectSaved(page);
  await expect(undoButton(page)).toHaveCount(0);
  expect(await draftsOf(page.request), "đọc tiêu đề không ghi vào nháp").toEqual(original);

  // Lượt chat không mang tiêu đề ticket; không lần ghi Jira nào.
  const chat = page.waitForRequest((r) => r.method() === "POST" && pathOf(r.url()) === CHAT_MESSAGES_API, T10);
  await page.getByTestId("worklog-chat-input").fill("今日の作業を確認して");
  await page.getByTestId("worklog-chat-send").click();
  const body = (await chat).postData() ?? "";
  for (const title of [TITLE_1, TITLE_2]) expect(body).not.toContain(title);
  expect(puts).toEqual([]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
});

test("AC-9 Đang sửa mã ticket", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, { issues: [SM1, SM2, SM3] });
  const asked = recordTitleRequests(page);
  const puts = recordPuts(page);
  await openBoard(page, { clock: true });
  await expectTitle(page, 1, TITLE_1);
  await expectTitle(page, 2, TITLE_2);
  const requests = asked.length;
  const reads = await harness.jiraIssueReads();
  const changing = part(page, 2, "changing");

  await openRow(page, 2);
  await pauseClock(page);
  // "SM-1" gõ dở của "SM-12" vẫn là mã đúng dạng: chưa được lưu, chưa được hỏi.
  await ticketInput(page, 2).fill("");
  await ticketInput(page, 2).pressSequentially("SM-1");
  await elapse(page, 10_000);
  expect(puts, "đang đứng trong ô mã thì chưa lưu").toEqual([]);
  expect(asked.length, "đang gõ không hỏi tiêu đề").toBe(requests);
  expect(await harness.jiraIssueReads(), "đang gõ không đọc Jira").toBe(reads);
  await expect(changing).toHaveAttribute("data-from", "SM-2");
  await expect(changing).toHaveText(CHANGING("SM-2"));
  await expect(entryOf(page, 2)).not.toContainText(TITLE_2);
  await expect(ticketInput(page, 2)).toBeFocused();

  // Rời ô: lưu, đọc tiêu đề mới, chỉ hỏi đúng ticket mới.
  await ticketInput(page, 2).fill("SM-3");
  await durationInput(page, 2).focus();
  await page.clock.resume();
  await expectTitle(page, 2, TITLE_3);
  await expect(titleIn(page, 2)).toHaveAttribute("data-ticket", "SM-3");
  await expect(changing).toHaveCount(0);
  await expectServer(page, content([A, { ...B, logTicket: "SM-3" }, C, D]));
  expect(puts.map((p) => p.entries[1]!.logTicket)).toEqual(["SM-3"]);
  expect(asked.slice(requests)).toEqual([["SM-3"]]);

  // Đóng dòng cũng lưu; câu đếm tính theo mã mới, ticket đã có tiêu đề không hỏi lại.
  await ticketInput(page, 2).fill("SM-1");
  await closeRow(page, 2);
  await expectServer(page, content([A, { ...B, logTicket: "SM-1" }, C, D]));
  await expectTitle(page, 2, TITLE_1);
  for (const id of [1, 2, 3]) await expect(part(page, id, "ticket-count")).toHaveText(COUNT("SM-1", 3, "3h 30m"));
  await expectOrder(page, [1, 2, 3, 4]);
  expect(asked.length).toBe(requests + 1);
});

// ---------------------------------------------------------------------------
// Dạng đọc, dạng sửa
// ---------------------------------------------------------------------------

test("AC-10 Dòng nháp để đọc, không phải form", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, { lines: [A, B, line("SM-2", null, ""), D] });
  await openBoard(page);
  await expectTitle(page, 1, TITLE_1);
  await page.mouse.move(0, 0);

  await expect(draft(page).getByRole("textbox")).toHaveCount(0);
  for (const id of [1, 2, 3, 4]) await expect(entryOf(page, id)).toHaveAttribute("data-mode", "read");
  await expect(part(page, 1, "ticket-text")).toHaveText("SM-1");
  await expect(part(page, 1, "duration-text")).toHaveText("1h");
  await expect(part(page, 1, "description-text")).toHaveText(A.description);
  await expect(part(page, 3, "missing-duration")).toBeVisible();
  await expect(part(page, 3, "description-text")).toHaveText("Chưa có description");
  await expect(part(page, 4, "missing-ticket")).toHaveText("Chưa có ticket");

  // Bút và xoá thấy được khi không rê chuột vào dòng.
  for (const no of [1, 2, 3, 4]) {
    for (const button of [pen(page, no), trash(page, no)]) {
      await expect(button).toBeVisible();
      const opacity = await button.evaluate((el) => {
        let value = 1;
        for (let node: Element | null = el; node !== null; node = node.parentElement) value *= Number(getComputedStyle(node).opacity);
        return value;
      });
      expect(opacity).toBeGreaterThan(0.5);
    }
  }

  // Dòng bị lần kiểm trước chặn vẫn nói rõ ở dạng đọc.
  await logButton(page).click();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await page.getByTestId("worklog-log-cancel").click();
  await expect(logDialog(page)).toHaveCount(0);
  await expect(entryOf(page, 4)).toHaveAttribute("data-mode", "read");
  await expect(part(page, 4, "check")).toContainText("Thiếu ticket log");

  // Xoá ngay từ dạng đọc, có Hoàn tác.
  await trash(page, 2).click();
  await expect(entries(page)).toHaveCount(3, T10);
  await expect(undoButton(page)).toHaveAccessibleName("Hoàn tác xoá SM-2");
  await expectServer(page, content([A, line("SM-2", null, ""), D]));
});

test("AC-10 Dòng nháp để đọc, không phải form: ngoài bộ rule", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, { lines: [A] });
  // Ticket AI tự đặt, câu chat không nhắc và không có bộ rule: nguồn "ngoài bộ rule".
  await harness.setWorklogAi([
    {
      output: {
        kind: "operations",
        message: "Mình đã thêm 1 dòng.",
        operations: [{ op: "add", entryId: null, entry: { date: TODAY, logTicket: "SM-2", workRef: null, durationMinutes: 30, description: "朝会" } }],
      },
    },
  ]);
  await openBoard(page);
  await page.getByTestId("worklog-chat-input").fill("朝会30分");
  await page.getByTestId("worklog-chat-send").click();
  await expect(entries(page)).toHaveCount(2, T10);
  await expect(entries(page).nth(1)).toHaveAttribute("data-mode", "read");
  await expect(entries(page).nth(1).getByTestId("worklog-board-entry-outside")).toHaveText("Ngoài bộ rule");
});

test("AC-11 Bấm bút thì sửa ngay tại chỗ", async ({ page, context, baseURL, harness }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await given(harness, page, context, baseURL!);
  await openBoard(page);
  await expectTitle(page, 1, TITLE_1);
  await expect(page.getByTestId("worklog-board-logged-empty")).toBeVisible(T10);

  const topOfA = async () => (await entryOf(page, 1).boundingBox())!.y;
  const before = await topOfA();
  await expect(pen(page, 2)).toHaveAttribute("aria-expanded", "false");
  await openRow(page, 2);
  await expect(pen(page, 2)).toHaveAttribute("aria-expanded", "true");
  for (const input of [ticketInput(page, 2), durationInput(page, 2), descriptionInput(page, 2)]) await expect(input).toBeVisible();
  await expect(page.getByRole("button", { name: "Chuyển ngày dòng 2", exact: true })).toBeVisible();
  await expect(draft(page).locator('[data-testid="worklog-board-entry"][data-mode="edit"]')).toHaveCount(1);
  await expect(draft(page).getByRole("textbox")).toHaveCount(3);
  await expect.poll(async () => Math.abs((await topOfA()) - before)).toBeLessThanOrEqual(1);

  // Bấm bút dòng khác: dòng này đóng, chữ còn và được lưu.
  const edited = "定例ミーティングと議事録";
  await descriptionInput(page, 2).fill(edited);
  await openRow(page, 3);
  await expect(entryOf(page, 2)).toHaveAttribute("data-mode", "read");
  await expect(part(page, 2, "description-text")).toHaveText(edited);
  await expectServer(page, content([A, { ...B, description: edited }, C, D]));

  // "Xong", Escape, bấm lại bút: đóng, giữ chữ, focus về bút.
  await descriptionInput(page, 3).fill("レビュー対応(2件)");
  await closeRow(page, 3);
  await expect(part(page, 3, "description-text")).toHaveText("レビュー対応(2件)");
  await expect(pen(page, 3)).toBeFocused();

  await openRow(page, 1);
  await durationInput(page, 1).fill("1h30");
  await page.keyboard.press("Escape");
  await expect(entryOf(page, 1)).toHaveAttribute("data-mode", "read");
  await expect(part(page, 1, "duration-text")).toContainText("1h");
  await expect(part(page, 1, "duration-text")).toContainText("30");
  await expect(pen(page, 1)).toBeFocused();

  await openRow(page, 2);
  await pen(page, 2).click();
  await expect(entryOf(page, 2)).toHaveAttribute("data-mode", "read");
  await expectServer(page, content([{ ...A, durationMinutes: 90 }, { ...B, description: edited }, { ...C, description: "レビュー対応(2件)" }, D]));
});

test("AC-11 Bấm bút thì sửa ngay tại chỗ: Enter và bộ gõ tiếng Nhật", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await openBoard(page);
  const url = page.url();

  for (const field of [ticketInput, durationInput]) {
    await openRow(page, 2);
    await field(page, 2).press("Enter");
    await expect(entryOf(page, 2)).toHaveAttribute("data-mode", "read");
    await expect(pen(page, 2)).toBeFocused();
  }
  expect(page.url()).toBe(url);

  // Đang ghép chữ (IME) thì Enter, Escape không đóng dòng.
  await openRow(page, 2);
  for (const key of ["Enter", "Escape"]) await ticketInput(page, 2).dispatchEvent("keydown", { key, keyCode: 229, isComposing: true, bubbles: true, cancelable: true });
  await expect(entryOf(page, 2)).toHaveAttribute("data-mode", "edit");

  await descriptionInput(page, 2).fill("一行目");
  await descriptionInput(page, 2).press("End");
  await descriptionInput(page, 2).press("Enter");
  await descriptionInput(page, 2).pressSequentially("二行目");
  await expect(descriptionInput(page, 2)).toHaveValue("一行目\n二行目");
  await expect(entryOf(page, 2)).toHaveAttribute("data-mode", "edit");
});

test("AC-11 Bấm bút thì sửa ngay tại chỗ: giảm chuyển động thì không có transition", async ({ page, context, baseURL, harness }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await given(harness, page, context, baseURL!);
  await openBoard(page);
  await expect(pen(page, 2)).toBeVisible(T10);
  await draft(page).evaluate((root) => {
    const seen: string[] = [];
    (window as unknown as { moved: string[] }).moved = seen;
    root.addEventListener("transitionrun", (e) => {
      const name = (e as TransitionEvent).propertyName;
      if (name === "height" || name === "opacity") seen.push(name);
    });
  });
  const moved = () =>
    page.evaluate(
      () => new Promise<string[]>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve((window as unknown as { moved: string[] }).moved)))),
    );

  await openRow(page, 2);
  expect(await moved(), "mở dòng").toEqual([]);
  await openRow(page, 3);
  expect(await moved(), "đổi dòng").toEqual([]);
  await closeRow(page, 3);
  expect(await moved(), "đóng dòng").toEqual([]);
});

test("AC-11 Bấm bút thì sửa ngay tại chỗ: focus sau khi xoá", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, { lines: [A, B, C] });
  await openBoard(page);

  await trash(page, 2).click();
  await expect(entries(page)).toHaveCount(2, T10);
  await expect(pen(page, 2), "bút của dòng kế").toBeFocused();
  await trash(page, 2).click();
  await expect(entries(page)).toHaveCount(1, T10);
  await expect(pen(page, 1), "bút của dòng trước").toBeFocused();
  await trash(page, 1).click();
  await expect(entries(page)).toHaveCount(0, T10);
  await expect(addButton(page)).toBeFocused();
});

// ---------------------------------------------------------------------------
// Tự lưu
// ---------------------------------------------------------------------------

test("AC-12 Tự lưu nháp", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const puts = recordPuts(page);
  await openBoard(page, { clock: true });
  await expectSaved(page);
  await expect(page.getByTestId("worklog-board-save")).toHaveCount(0);
  await expect(page.getByTestId("worklog-board-discard")).toHaveCount(0);

  await openRow(page, 1);
  await pauseClock(page);
  await descriptionInput(page, 1).fill("");
  // Còn đang gõ (nghỉ ngắn giữa các chữ) thì chưa lưu.
  for (const ch of "画面を修正") {
    await descriptionInput(page, 1).pressSequentially(ch);
    await elapse(page, 500);
  }
  expect(puts, "không lưu khi đang gõ").toEqual([]);
  await expect(saveState(page)).toHaveAttribute("data-state", "editing");
  await elapse(page, 5_000);
  await page.clock.resume();
  await expectServer(page, content([{ ...A, description: "画面を修正" }, B, C, D]));
  await expectSaved(page);
  await expect(saveState(page)).toContainText("Đã lưu");
  expect(puts).toHaveLength(1);

  // Ô giờ cũng tự lưu.
  await pauseClock(page);
  await durationInput(page, 1).fill("45m");
  await elapse(page, 5_000);
  await page.clock.resume();
  await expectServer(page, content([{ ...A, durationMinutes: 45, description: "画面を修正" }, B, C, D]));
  await expectSaved(page);
  expect(puts).toHaveLength(2);
  await expect(entryOf(page, 1)).toHaveAttribute("data-mode", "edit");
});

test("AC-12 Tự lưu nháp: lưu xong khi còn đang gõ thì chữ, con trỏ và dòng đang mở không đổi", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const puts = recordPuts(page);
  const held: Route[] = [];
  await page.route(
    (url) => url.pathname === `${DRAFTS_API}/${TODAY}`,
    async (route) => {
      if (route.request().method() === "PUT" && held.length === 0) held.push(route);
      else await route.continue();
    },
  );
  await openBoard(page, { clock: true });
  await openRow(page, 1);
  await pauseClock(page);

  const description = descriptionInput(page, 1);
  await description.fill("画面を修正");
  await elapse(page, 3_000);
  expect(held).toHaveLength(1);
  await expect(saveState(page)).toHaveAttribute("data-state", "saving");

  // Gõ tiếp (có khoảng trắng cuối) rồi đặt con trỏ giữa câu trong lúc lần lưu đầu chưa về.
  await description.press("End");
  await description.pressSequentially("した ");
  await description.press("ArrowLeft");
  await description.press("ArrowLeft");
  const typed = "画面を修正した ";
  const caret = () => description.evaluate((el) => [(el as HTMLTextAreaElement).selectionStart, (el as HTMLTextAreaElement).selectionEnd]);
  const at = await caret();
  await elapse(page, 5_000);
  expect(puts, "hai lần lưu không chạy chồng").toHaveLength(1);

  const firstResponse = page.waitForResponse((r) => isDraftPut(r.request()), T10);
  await held[0]!.continue();
  const first = (await (await firstResponse).json()) as { version: number };
  await page.clock.resume();
  await expect.poll(() => puts.length, T10).toBe(2);
  await expectSaved(page);
  await expect(description).toHaveValue(typed);
  await expect(description).toBeFocused();
  expect(await caret()).toEqual(at);
  await expect(entryOf(page, 1)).toHaveAttribute("data-mode", "edit");
  expect(puts[1]!.baseVersion, "lần lưu sau dùng phiên bản mới").toBeGreaterThan(puts[0]!.baseVersion);
  expect(puts[1]!.baseVersion).toBe(first.version);
});

test("AC-12 Tự lưu nháp: ô sai thì nói lỗi, sửa đúng thì tự lưu lại", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const puts = recordPuts(page);
  await openBoard(page, { clock: true });
  await openRow(page, 2);
  await pauseClock(page);

  await durationInput(page, 2).fill("abc");
  await elapse(page, 10_000);
  expect(puts, "giờ sai thì không gửi").toEqual([]);
  await expect(saveState(page)).toHaveAttribute("data-state", "failed");
  await expect(saveState(page)).toHaveText("Chưa lưu: dòng 2 sai giờ");
  await expect(part(page, 2, "error")).toBeVisible();
  await page.clock.resume();
  await closeRow(page, 2);
  await expect(part(page, 2, "error")).toBeVisible();

  const go = page.getByTestId("worklog-board-first-error");
  await expect(go).toHaveText("Tới dòng 2");
  await go.click();
  await expect(entryOf(page, 2)).toHaveAttribute("data-mode", "edit", T10);
  await expect(durationInput(page, 2)).toBeFocused();
  await durationInput(page, 2).fill("45m");
  await expectServer(page, content([A, { ...B, durationMinutes: 45 }, C, D]));
  await expectSaved(page);
  await expect(part(page, 2, "error")).toHaveCount(0);
  await expect(go).toHaveCount(0);

  // Mã ticket sai dạng: báo khi rời ô.
  await ticketInput(page, 2).fill("abc");
  await durationInput(page, 2).focus();
  await expect(saveState(page)).toHaveText("Chưa lưu: dòng 2 sai mã ticket", T10);
  await ticketInput(page, 2).fill("SM-1");
  await durationInput(page, 2).focus();
  await expectServer(page, content([A, { ...B, logTicket: "SM-1", durationMinutes: 45 }, C, D]));
  await expectSaved(page);
});

test("AC-12 Tự lưu nháp: app không phản hồi thì chữ còn nguyên, có nút thử lại", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  let down = true;
  await page.route(
    (url) => url.pathname === `${DRAFTS_API}/${TODAY}`,
    async (route) => {
      if (down && route.request().method() === "PUT") await route.abort("connectionrefused");
      else await route.continue();
    },
  );
  await openBoard(page);
  await openRow(page, 1);
  const edited = "画面を修正しました";
  await descriptionInput(page, 1).fill(edited);

  await expect(saveState(page)).toHaveAttribute("data-state", "failed", T10);
  await expect(saveState(page)).toHaveText("Chưa lưu: app không phản hồi");
  await expect(descriptionInput(page, 1)).toHaveValue(edited);
  await closeRow(page, 1);
  await expect(part(page, 1, "description-text")).toHaveText(edited);
  await expect(part(page, 1, "unsaved")).toHaveText("Chưa lưu");

  down = false;
  await page.getByTestId("worklog-board-save-retry").click();
  await expectServer(page, content([{ ...A, description: edited }, B, C, D]));
  await expectSaved(page);
  await expect(part(page, 1, "unsaved")).toHaveCount(0);
  await expect(page.getByText("Đã lưu được nháp.", { exact: true })).toBeAttached();
});

test("AC-12 Tự lưu nháp: nháp đã đổi ở nơi khác thì không đè, cho tải bản mới nhất", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const puts = recordPuts(page);
  await openBoard(page, { clock: true });
  await openRow(page, 1);
  await pauseClock(page);
  await descriptionInput(page, 1).fill("この画面で入力した内容");

  const elsewhere = line("SM-2", 15, "別のタブで追加した内容");
  await putDraft(page.request, TODAY, (await draftsOf(page.request)).version, [elsewhere]);
  await elapse(page, 5_000);
  await page.clock.resume();

  await expect(page.getByTestId("worklog-board-conflict")).toBeVisible(T10);
  await expect(saveState(page)).toHaveAttribute("data-state", "conflict");
  await expect(descriptionInput(page, 1)).toHaveValue("この画面で入力した内容");
  const sent = puts.length;
  await pauseClock(page);
  await descriptionInput(page, 1).fill("続けて入力した内容");
  await elapse(page, 10_000);
  expect(puts.length, "đang xung đột thì không gửi nữa").toBe(sent);
  await page.clock.resume();
  expect(contentOf(await draftsOf(page.request))).toEqual(content([elsewhere]));

  await page.getByTestId("worklog-board-reload").click();
  await expect(entries(page)).toHaveCount(1, T10);
  await expect(entries(page).getByTestId("worklog-board-entry-description-text")).toHaveText(elsewhere.description);
  await expectSaved(page);
});

test("AC-12 Tự lưu nháp: bấm Log hay chuyển ngày khi còn chữ chưa lưu thì lưu xong mới làm tiếp", async ({ page, context, baseURL, harness }) => {
  test.slow();
  await given(harness, page, context, baseURL!);
  await putDraft(page.request, YESTERDAY, 0, [line("SM-2", 30, "昨日の朝会")]);
  await harness.setWorklogAi([{ output: { kind: "off_topic", message: "Mình chỉ giúp soạn log work.", operations: [] } }]);
  const puts = recordPuts(page);
  const posts: number[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && pathOf(r.url()) === CHAT_MESSAGES_API) posts.push(puts.length);
  });
  await openBoard(page, { clock: true });
  await expect(page.getByTestId("worklog-pending-log")).toBeVisible(T10);

  let edited = "";
  const type = async (text: string) => {
    edited = text;
    // Lưu rồi làm tiếp có thể để dòng còn mở: bấm bút lần nữa sẽ đóng nó.
    if ((await entryOf(page, 1).getAttribute("data-mode")) !== "edit") await openRow(page, 1);
    await pauseClock(page);
    await descriptionInput(page, 1).fill(text);
  };
  const savedOnce = async (before: number) => {
    await expectServer(page, content([{ ...A, description: edited }, B, C, D]));
    await elapse(page, 10_000);
    expect(puts.length - before, "lưu đúng một lần").toBe(1);
  };

  // Log ngày này: giữ lần lưu để thấy hộp chỉ mở sau khi lưu xong.
  const held: Route[] = [];
  let holding = true;
  await page.route(
    (url) => url.pathname === `${DRAFTS_API}/${TODAY}`,
    async (route) => {
      if (holding && route.request().method() === "PUT") held.push(route);
      else await route.continue();
    },
  );
  await type("ログ前の追記");
  await logButton(page).click();
  await page.clock.resume();
  await expect.poll(() => held.length, T10).toBe(1);
  await expect(logButton(page)).toContainText("Đang lưu nháp…");
  await expect(logDialog(page)).toHaveCount(0);
  holding = false;
  await held[0]!.continue();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logDialog(page)).toContainText(edited);
  await savedOnce(0);
  await page.getByTestId("worklog-log-cancel").click();
  await expect(logDialog(page)).toHaveCount(0);

  // Log các ngày.
  let before = puts.length;
  await type("全日ログ前の追記");
  await page.getByTestId("worklog-pending-log").click();
  await page.clock.resume();
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logDialog(page)).toContainText(edited);
  await savedOnce(before);
  await page.getByTestId("worklog-log-cancel").click();
  await expect(logDialog(page)).toHaveCount(0);

  // Chuyển ngày từ dòng đang sửa.
  before = puts.length;
  await type("移動前の追記");
  await part(page, 1, "move").click();
  await page.clock.resume();
  await expect(page.getByTestId("worklog-move-line").first()).toBeVisible(T10);
  await expect(page.locator('[data-testid="worklog-move-line"][data-entry-id="1"]')).toContainText(edited);
  await savedOnce(before);
  await page.getByTestId("worklog-move-back").click();
  await expect(page.getByTestId("worklog-move-line")).toHaveCount(0);

  // Gửi chat: lưu trước, rồi mới gửi.
  before = puts.length;
  await type("送信前の追記");
  await page.getByTestId("worklog-chat-input").fill("今日の作業を確認して");
  await page.getByTestId("worklog-chat-send").click();
  await page.clock.resume();
  await expect(page.getByTestId("worklog-chat-message").filter({ hasText: "Mình chỉ giúp soạn log work." })).toBeVisible(T10);
  expect(posts, "gửi đúng một lần, sau khi đã gửi lệnh lưu").toEqual([before + 1]);
  await savedOnce(before);

  // Đổi ngày.
  before = puts.length;
  await type("日付変更前の追記");
  await page.getByTestId("worklog-board-prev").click();
  await page.clock.resume();
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await savedOnce(before);
  await page.getByTestId("worklog-board-next").click();
  await expectBoardReady(page);

  // Rời trang trong app.
  before = puts.length;
  await type("移動する前の追記");
  await page.getByTestId("nav-worklog-rules").click();
  await page.clock.resume();
  await expect(page.getByTestId("worklog-rules")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-leave-dialog")).toHaveCount(0);
  await savedOnce(before);
});

test("AC-12 Tự lưu nháp: lưu không được thì dừng và nói lý do", async ({ page, context, baseURL, harness }) => {
  test.slow();
  await given(harness, page, context, baseURL!);
  await putDraft(page.request, YESTERDAY, 0, [line("SM-2", 30, "昨日の朝会")]);
  const puts = recordPuts(page);
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && pathOf(r.url()) === CHAT_MESSAGES_API) posts.push(r.url());
  });
  await openBoard(page);
  await openRow(page, 2);
  await durationInput(page, 2).fill("abc");

  const actions: Array<{ name: string; run: () => Promise<void>; says: string }> = [
    { name: "Log", run: () => logButton(page).click(), says: "Chưa log: dòng 2 sai giờ" },
    { name: "Chuyển ngày", run: () => page.getByTestId("worklog-board-move").click(), says: "Chưa chuyển: dòng 2 sai giờ" },
    { name: "Log các ngày", run: () => page.getByTestId("worklog-pending-log").click(), says: "dòng 2 sai giờ" },
    { name: "Đổi ngày", run: () => page.getByTestId("worklog-board-prev").click(), says: "dòng 2 sai giờ" },
    {
      name: "Gửi chat",
      run: async () => {
        await page.getByTestId("worklog-chat-input").fill("今日の作業を確認して");
        await page.getByTestId("worklog-chat-send").click();
      },
      says: "dòng 2 sai giờ",
    },
  ];
  for (const action of actions) {
    // Đóng dòng trước để thấy dòng sai tự mở lại.
    await closeRow(page, 2);
    await action.run();
    await expect(entryOf(page, 2), action.name).toHaveAttribute("data-mode", "edit", T10);
    await expect(durationInput(page, 2), action.name).toBeFocused();
    await expect(saveState(page), action.name).toContainText(action.says);
    await expect(logDialog(page)).toHaveCount(0);
    await expect(page.getByTestId("worklog-move-line")).toHaveCount(0);
    await expect(board(page)).toHaveAttribute("data-date", TODAY);
  }
  expect(posts).toEqual([]);
  expect(puts).toEqual([]);
  await expect(page.getByTestId("worklog-chat-input")).toHaveValue("今日の作業を確認して");

  // Rời trang trong app thì hỏi.
  await page.getByTestId("nav-worklog-rules").click();
  await expect(page.getByTestId("worklog-leave-dialog")).toBeVisible(T10);
  await page.getByRole("button", { name: "Ở lại" }).click();
  await expect(durationInput(page, 2)).toHaveValue("abc");
});

test("AC-12 Tự lưu nháp: app không phản hồi thì bấm Log không mở hộp", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await page.route(
    (url) => url.pathname === `${DRAFTS_API}/${TODAY}`,
    async (route) => {
      if (route.request().method() === "PUT") await route.abort("connectionrefused");
      else await route.continue();
    },
  );
  await openBoard(page);
  await openRow(page, 1);
  await descriptionInput(page, 1).fill("画面を修正しました");
  await logButton(page).click();
  await expect(saveState(page)).toHaveAttribute("data-state", "failed", T10);
  await expect(saveState(page)).toContainText("app không phản hồi");
  await expect(logDialog(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-board-save-retry")).toBeVisible();
});

test("AC-12 Tự lưu nháp: \"log đi\" khi còn chữ chưa lưu thì lưu xong mới mở hộp", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await harness.setWorklogAi([{ output: { kind: "log_request", message: "Mình mở hộp xác nhận.", operations: [] } }]);
  const turn = await holdTurn(page);
  await openBoard(page);
  await page.getByTestId("worklog-chat-input").fill("log đi");
  await page.getByTestId("worklog-chat-send").click();
  await expect.poll(turn.answered, T10).toBe(true);
  await openRow(page, 1);
  const edited = "ログ前に書き足した内容";
  await descriptionInput(page, 1).fill(edited);
  turn.release();

  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(logDialog(page)).toContainText(edited);
  await expect(page.getByTestId("worklog-chat-log-blocked")).toHaveCount(0);
  await expectServer(page, content([{ ...A, description: edited }, B, C, D]));
});

/** Giữ câu trả lời của lượt chat ở trình duyệt: server đã xử lý xong, trang chưa nhận. */
async function holdTurn(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let answered = false;
  await page.route(`**${CHAT_MESSAGES_API}`, async (route) => {
    const response = await route.fetch();
    answered = true;
    await held;
    await route.fulfill({ response });
  });
  return { release: () => release(), answered: () => answered };
}

for (const sameDay of [false, true]) {
  test(`AC-12 Tự lưu nháp: đang chờ AI thì hoãn tự lưu, AI ${sameDay ? "đổi ngày đang mở thì không đè" : "trả lời xong thì lưu tiếp"}`, async ({
    page,
    context,
    baseURL,
    harness,
  }) => {
    await given(harness, page, context, baseURL!);
    await harness.setWorklogAi([
      {
        output: {
          kind: "operations",
          message: "Mình đã thêm 1 dòng.",
          operations: [
            { op: "add", entryId: null, entry: { date: sameDay ? TODAY : YESTERDAY, logTicket: "SM-2", workRef: null, durationMinutes: 30, description: "朝会" } },
          ],
        },
      },
    ]);
    const puts = recordPuts(page);
    const turn = await holdTurn(page);
    await openBoard(page, { clock: true });
    await page.getByTestId("worklog-chat-input").fill("朝会30分");
    await page.getByTestId("worklog-chat-send").click();
    await expect.poll(turn.answered, T10).toBe(true);

    await openRow(page, 2);
    await pauseClock(page);
    await descriptionInput(page, 2).fill("入力中のメモ");
    await elapse(page, 10_000);
    expect(puts, "đang chờ AI thì chưa lưu").toEqual([]);
    await expect(saveState(page)).toHaveAttribute("data-state", "waiting");
    // Log và Chuyển ngày khoá vì đang chờ AI; câu nhắc là mô tả truy cập của nút Log.
    await expect(logButton(page)).toBeDisabled();
    await expect(page.getByTestId("worklog-board-move")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Chuyển ngày dòng 2", exact: true })).toBeDisabled();
    const hint = page.getByTestId("worklog-board-log-hint");
    await expect(hint).toHaveAttribute("data-reason", "chat_pending");
    const hintId = (await hint.getAttribute("id"))!;
    expect(((await logButton(page).getAttribute("aria-describedby")) ?? "").split(" ")).toContain(hintId);

    turn.release();
    await page.clock.resume();
    await expect(page.getByTestId("worklog-chat-message").filter({ hasText: "Mình đã thêm 1 dòng." })).toBeVisible(T10);
    await expect(entryOf(page, 2)).toHaveAttribute("data-mode", "edit");
    await expect(descriptionInput(page, 2)).toHaveValue("入力中のメモ");
    await expect(board(page)).toHaveAttribute("data-date", TODAY);
    await expect(logButton(page)).toBeEnabled();
    await expect(page.getByTestId("worklog-board-log-hint")).toHaveCount(0);
    if (sameDay) {
      await expect(page.getByTestId("worklog-board-conflict")).toBeVisible(T10);
      expect((await draftsOf(page.request)).entries[1]!.description, "không đè").toBe(B.description);
    } else {
      await expectServer(page, content([A, { ...B, description: "入力中のメモ" }, C, D]));
      await expectSaved(page);
      await expect(descriptionInput(page, 2)).toHaveValue("入力中のメモ");
    }
  });
}

// ---------------------------------------------------------------------------
// Hoàn tác, thêm dòng
// ---------------------------------------------------------------------------

test("AC-12 Tự lưu nháp: dạng đọc hiện giá trị đã chuẩn hoá sau khi lưu", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await openBoard(page);
  await openRow(page, 4);
  await ticketInput(page, 4).fill("sm-2");
  await durationInput(page, 4).fill("1,5");
  await closeRow(page, 4);
  await expectServer(page, content([A, B, C, { ...D, logTicket: "SM-2", durationMinutes: 90 }]));
  await expectSaved(page);
  await expect(part(page, 4, "ticket-text")).toHaveText("SM-2");
  await expect(part(page, 4, "duration-text")).toHaveText("1h 30m");
});

/** Ghi `changed` của mọi response `PUT /drafts/:hôm nay`. */
function recordChanged(page: Page): boolean[] {
  const changed: boolean[] = [];
  page.on("response", (r) => {
    if (isDraftPut(r.request()) && r.status() === 200) void r.json().then((body) => changed.push((body as { changed: boolean }).changed));
  });
  return changed;
}

test("AC-14 Lỡ tay thì lấy lại được: sửa hay hoàn tác về đúng chữ đã lưu thì không tạo thay đổi thừa", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const changed = recordChanged(page);
  const original = await draftsOf(page.request);
  await openBoard(page, { clock: true });

  // Gõ rồi tự xoá về đúng chữ cũ trước khi tới lúc lưu.
  await openRow(page, 1);
  await pauseClock(page);
  await descriptionInput(page, 1).fill("書きかけ");
  await descriptionInput(page, 1).fill(A.description);
  await elapse(page, 10_000);
  await page.clock.resume();
  await closeRow(page, 1);
  await expectSaved(page);
  expect(changed, "không lần lưu nào đổi nháp").not.toContain(true);
  expect(await draftsOf(page.request)).toEqual(original);

  // Hoàn tác một lần sửa đã lưu: về đúng bản cũ, sau đó mở rồi đóng không ghi thêm gì.
  await openRow(page, 1);
  await descriptionInput(page, 1).fill("上書きした内容");
  await closeRow(page, 1);
  await expectServer(page, content([{ ...A, description: "上書きした内容" }, B, C, D]));
  await undoButton(page).click();
  await expectServer(page, content(BACKGROUND));
  await expectSaved(page);
  const restored = await draftsOf(page.request);
  const writes = changed.filter(Boolean).length;
  await openRow(page, 1);
  await pauseClock(page);
  await elapse(page, 10_000);
  await page.clock.resume();
  await closeRow(page, 1);
  await expectSaved(page);
  expect(changed.filter(Boolean).length).toBe(writes);
  expect(await draftsOf(page.request)).toEqual(restored);
});

test("AC-14 Lỡ tay thì lấy lại được", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!, { issues: [SM1, SM2, SM3] });
  await openBoard(page);
  const original = await draftsOf(page.request);

  await openRow(page, 2);
  await ticketInput(page, 2).fill("SM-3");
  await durationInput(page, 2).fill("2h");
  await descriptionInput(page, 2).fill("上書きしてしまった内容");
  await closeRow(page, 2);
  await expectServer(page, content([A, line("SM-3", 120, "上書きしてしまった内容"), C, D]));
  await expectSaved(page);
  await expect(undoButton(page)).toHaveAccessibleName("Hoàn tác sửa dòng 2");

  await undoButton(page).click();
  await expect(part(page, 2, "ticket-text")).toHaveText("SM-2");
  await expect(part(page, 2, "duration-text")).toHaveText("30m");
  await expect(part(page, 2, "description-text")).toHaveText(B.description);
  await expectOrder(page, [1, 2, 3, 4]);
  await expect.poll(async () => rowsOf(await draftsOf(page.request)), T10).toEqual(rowsOf(original));
  await expect(undoButton(page)).toHaveCount(0);

  // Hoàn tác mất khi làm việc khác.
  await openRow(page, 1);
  await durationInput(page, 1).fill("2h");
  await closeRow(page, 1);
  await expect(undoButton(page)).toBeVisible(T10);
  await addButton(page).click();
  await expect(undoButton(page)).toHaveCount(0);
});

test("AC-14 Lỡ tay thì lấy lại được: hoàn tác xoá", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await openBoard(page);

  await trash(page, 2).click();
  await expect(entries(page)).toHaveCount(3, T10);
  await expectServer(page, content([A, C, D]));
  await expect(undoButton(page)).toHaveAccessibleName("Hoàn tác xoá SM-2");
  await expect(page.getByText("Đã xoá dòng 2. Có nút Hoàn tác ở cuối bảng.", { exact: true })).toBeAttached();
  await undoButton(page).click();
  await expect(entries(page)).toHaveCount(4, T10);
  await expectServer(page, content([A, B, C, D]));
  await expect(entries(page).nth(1).getByTestId("worklog-board-entry-ticket-text")).toHaveText("SM-2");
  await expect(entries(page).nth(1).getByTestId("worklog-board-entry-duration-text")).toHaveText("30m");
  await expect(entries(page).nth(1).getByTestId("worklog-board-entry-description-text")).toHaveText(B.description);
  await expect(page.getByText("Đã hoàn tác xoá SM-2.", { exact: true })).toBeAttached();

  // Dòng chưa có ticket được gọi theo số dòng.
  await trash(page, 4).click();
  await expect(undoButton(page)).toHaveAccessibleName("Hoàn tác xoá dòng 4");
  await expectServer(page, content([A, B, C]));
  await undoButton(page).click();
  await expectServer(page, content([A, B, C, D]));
});

test("AC-14 Lỡ tay thì lấy lại được: double-click vào xoá chỉ xoá một dòng", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  await openBoard(page, { clock: true });
  await expectTitle(page, 1, TITLE_1);

  await trash(page, 2).dblclick();
  await expect(entries(page)).toHaveCount(3, T10);
  await elapse(page, 5_000);
  await expectOrder(page, [1, 3, 4]);
  await expectServer(page, content([A, C, D]));
  await expect(undoButton(page)).toHaveAccessibleName("Hoàn tác xoá SM-2");
});

test("AC-13 Thêm dòng", async ({ page, context, baseURL, harness }) => {
  await given(harness, page, context, baseURL!);
  const puts = recordPuts(page);
  await openBoard(page, { clock: true });
  await openRow(page, 1);

  await addButton(page).click();
  const last = entries(page).last();
  await expect(entries(page)).toHaveCount(5);
  await expect(last).toHaveAttribute("data-entry-id", "new");
  await expect(last).toHaveAttribute("data-mode", "edit");
  await expect(last.getByTestId("worklog-board-entry-ticket")).toBeFocused(T10);
  await expect(entryOf(page, 1)).toHaveAttribute("data-mode", "read");

  // Dòng mới còn trống hoàn toàn thì chưa lưu.
  await pauseClock(page);
  await elapse(page, 10_000);
  expect(puts).toEqual([]);
  expect((await draftsOf(page.request)).entries).toHaveLength(4);

  // Được lưu trong khi đang mở: không mất focus, không đóng, lần sau không thành dòng thứ hai.
  const description = last.getByTestId("worklog-board-entry-description");
  await description.fill("新しい作業");
  await elapse(page, 5_000);
  await page.clock.resume();
  await expect(last).toHaveAttribute("data-entry-id", "5", T10);
  await expect(last).toHaveAttribute("data-mode", "edit");
  await expect(description).toBeFocused();
  await expect(description).toHaveValue("新しい作業");
  await description.press("End");
  await description.pressSequentially("の続き");
  await expectServer(page, content([A, B, C, D, line(null, null, "新しい作業の続き")]));
  expect(puts.at(-1)!.entries.map((e) => e.id)).toEqual([1, 2, 3, 4, 5]);
});
