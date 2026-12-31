// @story: 096
import {
  test,
  expect,
  type Harness,
  type JiraIssueSeed,
  type JiraWriteRecord,
  type WorklogAiStep,
} from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Request, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Kiểm, xác nhận, log hàng loạt (096): nút "Log ngày này lên Jira" trên bảng ngày của trang `/worklog-assistant/chat?date=` (095),
 * hộp xác nhận (`worklog-log-dialog`, `data-state` = checking | ready | logging | done | error) với tóm tắt, ô chọn ngày, bảng
 * ticket, dòng nháp + mã chặn/cảnh báo, kết quả theo dòng; "log đi" trong chat mở cùng hộp. API `GET /log-batch/preview`,
 * `POST /log-batch`.
 *
 * Jira giả (096 mục "Harness"): `setJiraIssues` (tập ticket + kịch bản đọc ticket), `setJiraWrites` (kịch bản ghi worklog),
 * `jiraWrites()` (bản ghi mọi lần ghi: khoá ticket, thân JSON nguyên văn, query, key `myself` của token), `jiraIssueReads()`,
 * `jiraWorklogWrites()`. Worklog fake tạo ra xuất hiện trong `listWorklogs` của token (khối "Đã log trên Jira", trang ngày).
 * Không có Jira thật; token là chuỗi giả.
 *
 * Nháp đặt bằng `PUT /drafts/:date` (095) với phiên của người dùng, nên `entryId` tất định sau `/reset` (1, 2, … theo thứ tự PUT).
 * Thứ tự và nội dung lần ghi đọc qua `jiraWrites()`, không qua UI.
 *
 * Trình duyệt ở America/Los_Angeles (như 090–095, 101): lúc 2026-12-11T03:00:00Z trình duyệt đang ở 19:00 ngày 10/12. "Hôm nay",
 * ngày của `started` và giờ "Đã log" theo giờ VN của server.
 *
 * Mọi locator trong hộp đi qua testid (strict mode): nhiều dòng/kết quả có chữ giống nhau, so chữ bằng `toHaveText`/`toContainText`
 * trên phần tử đã khoanh, không dùng `getByText` không exact.
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const DAY_URL = "/worklog-assistant/day";
const CHAT_URL = "/worklog-assistant/chat";
const API = "/api/worklog-assistant";
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const CONNECTION_API = `${API}/connection`;
const PREVIEW_API = `${API}/log-batch/preview`;
const LOG_API = `${API}/log-batch`;
const chatUrl = (date: string) => `${CHAT_URL}?date=${date}`;
const previewUrl = (dates: string[]) => `${PREVIEW_API}?dates=${dates.join(",")}`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
const JIRA_HOST = "jira.e2e.test";
const browse = (key: string) => `${JIRA_URL}/browse/${key}`;
/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";
const YESTERDAY = "2026-12-10";
const TOMORROW = "2026-12-12";
const TODAY_LABEL = "Thứ Sáu, 11/12/2026";
const YESTERDAY_LABEL = "Thứ Năm, 10/12/2026";
/** "Log đi": 31 ngày tới hôm nay của server (11/11 … 11/12/2026). */
const LAST_31_DAYS = Array.from({ length: 31 }, (_, i) => new Date(Date.UTC(2026, 10, 11 + i)).toISOString().slice(0, 10));

const AI_BASE_URL = "https://litellm.corp-test.local";
const AI_HOST = "litellm.corp-test.local";
/** Key AI giả (không bao giờ là key thật). */
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const AN_AI = { token: "sk-an-0123456789abcdefANKK", model: "claude-an-test" };

/** PAT giả, không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_AN = "e2e-pat-an-0123456789abcdefANJR";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "an.k", name: "an.jira-zq", displayName: "An Tran (Jira)" };
/** Người Jira khác (AC-5, AC-8). */
const J_KHAC = { key: "khac.k", name: "khac.jira-zq", displayName: "Khac Pham (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };

/** Response của hai route không được chứa: token AI, base URL AI, PAT, định danh Jira (cả của người khác), chữ aiOrigin. */
const SECRETS = [
  MAI_AI.token,
  AN_AI.token,
  "0123456789abcdef",
  AI_BASE_URL,
  AI_HOST,
  T_MAI,
  T_AN,
  J_MAI.key,
  J_MAI.name,
  J_MAI.displayName,
  J_KHAC.key,
  J_KHAC.name,
  "aiOrigin",
];

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Jira của mai: SM-1 "Sao Mai dev", SM-2 "Sao Mai họp" (chưa có worklog), SM-7 một worklog 2h của mai ngày 11/12. */
const MAI_JIRA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "Sao Mai dev", worklogs: [] },
  { key: "SM-2", summary: "Sao Mai họp", worklogs: [] },
  { key: "SM-7", summary: "Log work Sao Mai", worklogs: [{ id: "20001", author: MAI_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 }] },
];

/** Bộ rule của mai (phiên bản 1): "Sao Mai" kiểu B, ticket mặc định SM-1, "họp" → SM-2, mẫu `sao-mai/{tên}#{số}`. */
const SAO_MAI_RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  },
];

// ---- Nháp (thân PUT /drafts/:date của 095) ----

interface DraftLine {
  logTicket: string | null;
  durationMinutes: number | null;
  description: string;
}
const line = (logTicket: string | null, durationMinutes: number | null, description: string): DraftLine => ({ logTicket, durationMinutes, description });
/** D11: nháp 11/12 phiên bản 1 (entryId 1, 2). */
const D11: DraftLine[] = [line("SM-1", 90, "Sửa form đăng nhập sao-mai/web#12"), line("SM-2", 60, "Họp daily")];

// ---- Copy chính xác (mục UI của spec, UI-3, GATE 2) ----

const BOARD_LOG = "Log ngày này lên Jira";
const LOG_REQUEST_TEXT = "Mình mở hộp xác nhận để bạn kiểm rồi log lên Jira.";
const TITLE = "Log lên Jira";
const TITLE_DONE = "Kết quả log lên Jira";
const SUMMARY = (n: number, dur: string, days?: number) => `Sẽ log ${n} dòng · ${dur}${days && days > 1 ? ` trong ${days} ngày` : ""}`;
const SUMMARY_NONE_BLOCKED = "Không có dòng bị chặn.";
const SUMMARY_BLOCKED = (k: number) => `${k} dòng bị chặn: ở lại nháp để sửa.`;
const DAY_STATS = (n: number, dur: string) => `${n} dòng · ${dur}`;
const IRREVERSIBLE = "Ghi lên Jira không hoàn tác được trong tool. Jira có thể gửi email cho người theo dõi ticket.";
const CONFIRM = (n: number) => `Log ${n} dòng lên Jira`;
const EMPTY_ALL_BLOCKED = "Mọi dòng đều bị chặn: sửa ở bảng nháp rồi log lại.";
const BLOCK_LABEL = {
  ticket_missing: "Thiếu ticket log",
  duration_missing: "Thiếu giờ",
  ticket_not_found: "Jira không thấy ticket",
} as const;
const WARN_OUTSIDE = "Ngoài bộ rule";
const RESULT_SUMMARY = (x: number, n: number) => `Đã log ${x}/${n} dòng.`;
const STATUS = { logged: "Đã log", failed: "Lỗi", uncertain: "Không rõ đã ghi chưa", not_attempted: "Chưa log" } as const;
const OPEN_ON_JIRA = "Mở trên Jira";
const WORKLOG_ID = (id: string) => `Worklog #${id}`;
const CHECK_DAY = "Kiểm tra lại trên Jira: ngày khác dự kiến.";
const CHECK_AUTHOR = "Kiểm tra lại trên Jira: tác giả khác dự kiến.";
const ERR_REJECTED = "Jira từ chối ghi dòng này.";
const ERR_FORBIDDEN = "Bạn không có quyền log vào ticket này trên Jira.";
const JIRA_SAYS = (m: string) => `Jira báo: ${m}`;
const UNCERTAIN_TIMEOUT = "Jira không trả lời trong 10 giây.";
const UNCERTAIN_HINT = "Xem khối Đã log trên Jira trước khi log lại dòng này.";
const NOT_ATTEMPTED = "Lô dừng trước dòng này; dòng vẫn ở nháp.";
const STOPPED_TITLE = "Lô đã dừng";
const STOPPED_UNCERTAIN =
  "Không rõ Jira đã ghi dòng vừa gửi hay chưa nên app không ghi tiếp. Xem khối Đã log trên Jira trước khi log lại các dòng còn lại.";
const NOTICE_NOT_CONNECTED = {
  title: "Chưa kết nối Jira",
  body: "Kết nối Jira bằng Personal Access Token của chính bạn để log work. Nháp vẫn giữ nguyên.",
};
const NOTICE_IDENTITY_CHANGED = {
  title: "Cần nhập lại token Jira",
  body: "Token Jira hiện thuộc một tài khoản Jira khác tài khoản đã liên kết. Nhập lại token ở trang Kết nối Jira rồi log lại. Chưa có gì được ghi lên Jira.",
};
const NOTICE_DRAFT_CHANGED = { title: "Nháp vừa đổi ở nơi khác: kiểm lại", body: "Chưa có gì được ghi lên Jira. Hộp đã kiểm lại theo nháp mới nhất." };
const CONNECT_LINK = "Mở trang Kết nối Jira";
const BOARD_TOTAL = (d: string) => `Tổng: ${d}`;

// ---- Dựng trạng thái "Given" (như 073, 089–095) ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
/** Thay phiên trong context (và `page.request`) bằng phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Context request riêng mang phiên của `username` (không đụng cookie của page). */
async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}` } });
}

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: Pick<APIResponse, "status" | "text"> | Response): Promise<Body> {
  // 204 không có thân; Chromium có lúc không trả được thân của response 204 quan sát qua trang.
  const text = res.status() === 204 ? "" : await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json };
}
async function send(api: APIRequestContext, method: string, url: string, data?: unknown): Promise<Body> {
  if (data === undefined) return bodyOf(await api.fetch(url, { method }));
  return bodyOf(await api.fetch(url, { method, headers: { "content-type": "application/json" }, data }));
}
function expectStatus(body: Body, status: number, label: string) {
  expect(body.status, `${label}: ${body.text}`).toBe(status);
}

/** Admin đặt địa chỉ Jira (088). */
async function seedJiraUrl(adminApi: APIRequestContext) {
  expectStatus(await send(adminApi, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL }), 200, "seed địa chỉ Jira");
}
/** Admin đặt base URL AI của app (068/073). */
async function seedAiBaseUrl(adminApi: APIRequestContext) {
  expectStatus(await send(adminApi, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL }), 200, "seed base URL AI");
}
/** Người dùng lưu key AI của chính mình (073). */
async function seedUserAiKey(api: APIRequestContext, key: { token: string; model: string }) {
  expectStatus(await send(api, "PUT", "/api/account/ai-key", key), 200, "seed key AI cá nhân");
}
/** Người dùng kết nối Jira bằng PAT giả (089). */
async function connectJira(api: APIRequestContext, token: string) {
  expectStatus(await send(api, "PUT", CONNECTION_API, { token }), 200, "seed kết nối Jira");
}
/** Bộ rule đầu tiên của người dùng (093), phiên bản 1. */
async function seedRules(api: APIRequestContext) {
  expectStatus(await send(api, "PUT", RULES_API, { baseVersion: null, rows: SAO_MAI_RULES }), 200, "seed bộ rule");
}
/** Đặt nháp một ngày bằng API thật (095); trả phiên bản mới. */
async function seedDraft(api: APIRequestContext, date: string, baseVersion: number, lines: DraftLine[]): Promise<number> {
  const body = await send(api, "PUT", `${DRAFTS_API}/${date}`, {
    baseVersion,
    entries: lines.map((l) => ({ id: null, logTicket: l.logTicket, workRef: null, durationMinutes: l.durationMinutes, description: l.description })),
  });
  expectStatus(body, 200, `seed nháp ${date}`);
  return (body.json as { version: number }).version;
}

/**
 * Given chung: đồng hồ NOW; admin (phiên của `page`) đặt địa chỉ Jira và base URL AI; bảng `myself` của T_MAI, T_AN;
 * member mai, an (chỉ Worklog Assistant), khach (chỉ translator). `page` vẫn mang phiên admin.
 */
async function standard(harness: Harness, page: Page) {
  await harness.setClock(NOW);
  await seedJiraUrl(page.request);
  await seedAiBaseUrl(page.request);
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.setJiraMyself({ token: T_AN, user: J_AN });
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
}
/** `page` chuyển sang mai; mai có key AI, Jira kết nối (SM-1, SM-2, SM-7), bộ rule phiên bản 1; nháp tuỳ chọn. */
async function asReadyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string, drafts: Array<[string, DraftLine[]]> = []) {
  await actAs(harness, context, baseURL, MAI);
  await seedUserAiKey(page.request, MAI_AI);
  await connectJira(page.request, T_MAI);
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  await seedRules(page.request);
  for (const [date, lines] of drafts) expect(await seedDraft(page.request, date, 0, lines), `nháp ${date} phiên bản 1`).toBe(1);
}

// ---- API đọc ----

interface DraftEntryDto {
  id: number;
  date: string;
  logTicket: string | null;
  workRef: string | null;
  durationMinutes: number | null;
  description: string;
  ticketSource: "rules" | "user" | "outside" | null;
  fromAi: boolean;
}
interface DraftDayDto {
  date: string;
  today: string;
  version: number;
  entries: DraftEntryDto[];
}
async function draftsOf(api: APIRequestContext, date: string): Promise<DraftDayDto> {
  const body = await bodyOf(await api.get(`${DRAFTS_API}?date=${date}`));
  expectStatus(body, 200, `GET /drafts?date=${date}`);
  return body.json as DraftDayDto;
}
/** Nháp của ngày: phiên bản và `[id, logTicket, durationMinutes, description]` của từng dòng theo thứ tự. */
async function expectDraft(api: APIRequestContext, date: string, version: number, lines: Array<[number, string | null, number | null, string]>) {
  const day = await draftsOf(api, date);
  expect(day.version, `phiên bản nháp ${date}`).toBe(version);
  expect(
    day.entries.map((e) => [e.id, e.logTicket, e.durationMinutes, e.description]),
    `dòng nháp ${date}`,
  ).toEqual(lines);
}
const d11Lines = (): Array<[number, string | null, number | null, string]> => [
  [1, "SM-1", 90, D11[0]!.description],
  [2, "SM-2", 60, D11[1]!.description],
];
function expectNoSecrets(text: string, label: string, secrets: string[] = SECRETS) {
  for (const s of secrets) expect(text, `${label} chứa ${s}`).not.toContain(s);
}
/** Thân lần ghi mong đợi (đúng ba khoá, không `author`). */
const write = (issueKey: string, started: string, minutes: number, comment: string, asKey: string = J_MAI.key): JiraWriteRecord => ({
  issueKey,
  body: { comment, started, timeSpentSeconds: minutes * 60 },
  query: "",
  asKey,
});

// ---- Tương tác như người dùng ----

const pathOf = (url: string) => new URL(url).pathname;
const isApi = (method: string, path: string) => (r: Response) => r.request().method() === method && pathOf(r.url()) === path;
/** Chạy `action` và trả response `method path` mà trang gửi do nó (cùng thân request đã gửi). */
async function waitFor(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<{ body: Body; sent: unknown; url: string }> {
  const resP = page.waitForResponse(isApi(method, path), T10);
  await action();
  const res = await resP;
  const raw = res.request().postData();
  return { body: await bodyOf(res), sent: raw ? JSON.parse(raw) : undefined, url: res.url() };
}
/** Ghi lại mọi `POST /log-batch` mà trang gửi. */
function recordLogPosts(page: Page): Request[] {
  const posts: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && pathOf(r.url()) === LOG_API) posts.push(r);
  });
  return posts;
}

const chatMain = (page: Page) => page.getByTestId("worklog-chat");
const board = (page: Page) => page.getByTestId("worklog-board");
const boardLog = (page: Page) => page.getByTestId("worklog-board-log");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const dialog = (page: Page) => page.getByTestId("worklog-log-dialog");
const summaryOf = (page: Page) => dialog(page).getByTestId("worklog-log-summary");
const confirmBtn = (page: Page) => dialog(page).getByTestId("worklog-log-confirm");
const dayRow = (page: Page, date: string) => dialog(page).locator(`[data-testid="worklog-log-day"][data-date="${date}"]`);
const ticketRow = (page: Page, key: string) => dialog(page).locator(`[data-testid="worklog-log-ticket"][data-ticket="${key}"]`);
const lineRow = (page: Page, entryId: number) => dialog(page).locator(`[data-testid="worklog-log-line"][data-entry-id="${entryId}"]`);
const resultRow = (page: Page, entryId: number) => dialog(page).locator(`[data-testid="worklog-log-result"][data-entry-id="${entryId}"]`);
const noticeOf = (page: Page) => dialog(page).getByTestId("worklog-log-notice");

/** 201 (D-7): dòng nháp mặc định ở dạng đọc; bấm bút thì mới có ô. Dòng đang mở thì thôi (bấm bút lần nữa là đóng). */
async function openRow(row: Locator) {
  if ((await row.getAttribute("data-mode")) !== "edit") await row.getByTestId("worklog-board-entry-edit").click();
  await expect(row).toHaveAttribute("data-mode", "edit");
}
/** 201 (D-8): nháp tự lưu, không còn nút Lưu. */
const saveState = (page: Page) => page.getByTestId("worklog-board-save-state");
async function expectSaved(page: Page) {
  await expect(saveState(page)).toHaveAttribute("data-state", "saved", T10);
}
/** 201: bảng tự đọc tiêu đề ticket. Chờ xong `rows` dòng có ticket rồi mới đếm lần đọc của riêng hộp log. */
async function boardTitlesRead(page: Page, rows: number) {
  await expect(page.getByTestId("worklog-board-title")).toHaveCount(rows, T10);
  await expect(page.locator('[data-testid="worklog-board-title"][data-status="loading"]')).toHaveCount(0, T10);
}

/** Mở trang chat ngày `date` và chờ khung chat + bảng nháp + khối Đã log tải xong. */
async function openChat(page: Page, date: string = TODAY) {
  await page.goto(chatUrl(date));
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
/** Bấm "Log ngày này lên Jira"; trả response preview mà hộp gọi. */
async function openLogFromBoard(page: Page): Promise<Body> {
  await expect(boardLog(page)).toHaveText(BOARD_LOG);
  await expect(boardLog(page)).toBeEnabled(T10);
  const { body } = await waitFor(page, "GET", PREVIEW_API, () => boardLog(page).click());
  await expect(dialog(page)).toBeVisible(T10);
  return body;
}
async function expectDialogState(page: Page, state: "checking" | "ready" | "logging" | "done" | "error") {
  await expect(dialog(page)).toHaveAttribute("data-state", state, T10);
}
/** Bấm nút chính của hộp; trả response `POST /log-batch` và thân đã gửi. */
async function clickConfirm(page: Page) {
  await expect(confirmBtn(page)).toBeEnabled(T10);
  return waitFor(page, "POST", LOG_API, () => confirmBtn(page).click());
}
/** Bấm "Đóng" ở kết quả; hộp biến mất. */
async function closeDialog(page: Page) {
  await dialog(page).getByTestId("worklog-log-close").click();
  await expect(dialog(page)).toHaveCount(0, T10);
}
async function expectSummary(page: Page, want: { loggable: number; blocked: number; text: string; sub: string }) {
  const s = summaryOf(page);
  await expect(s).toHaveAttribute("data-loggable", String(want.loggable), T10);
  await expect(s).toHaveAttribute("data-blocked", String(want.blocked));
  await expect(s).toContainText(want.text);
  await expect(s).toContainText(want.sub);
}
/** `warnings` vắng = không kiểm cảnh báo của dòng (vd. dòng không ticket: spec không chốt có `outside_rules` hay không). */
async function expectLine(page: Page, entryId: number, want: { blocks: string[]; warnings?: string[] }) {
  const row = lineRow(page, entryId);
  await expect(row, `dòng ${entryId}`).toHaveCount(1);
  await expect(row).toHaveAttribute("data-blocked", String(want.blocks.length > 0));
  const blocks = row.getByTestId("worklog-log-block");
  await expect(blocks).toHaveCount(want.blocks.length);
  for (const [i, code] of want.blocks.entries()) {
    await expect(blocks.nth(i)).toHaveAttribute("data-code", code);
    const label = BLOCK_LABEL[code as keyof typeof BLOCK_LABEL];
    if (label) await expect(blocks.nth(i)).toHaveText(label);
  }
  if (want.warnings === undefined) return;
  const warnings = row.getByTestId("worklog-log-warning");
  await expect(warnings).toHaveCount(want.warnings.length);
  for (const [i, code] of want.warnings.entries()) {
    await expect(warnings.nth(i)).toHaveAttribute("data-code", code);
    if (code === "outside_rules") await expect(warnings.nth(i)).toHaveText(WARN_OUTSIDE);
  }
}
async function expectResultSummary(page: Page, logged: number, total: number) {
  const s = dialog(page).getByTestId("worklog-log-result-summary");
  await expect(s).toHaveAttribute("data-logged", String(logged), T10);
  await expect(s).toHaveAttribute("data-total", String(total));
  await expect(s).toContainText(RESULT_SUMMARY(logged, total));
}
/** Dòng kết quả "Đã log": link issue (tab mới), "Worklog #id", cảnh báo đọc lại (nếu có). */
async function expectLogged(page: Page, entryId: number, ticket: string, worklogId: string, warnings: Array<"check_day" | "check_author"> = []) {
  const row = resultRow(page, entryId);
  await expect(row, `kết quả dòng ${entryId}`).toHaveCount(1);
  await expect(row).toHaveAttribute("data-status", "logged");
  await expect(row.getByTestId("worklog-log-result-status")).toHaveText(STATUS.logged);
  const link = row.getByTestId("worklog-log-result-link");
  await expect(link).toContainText(OPEN_ON_JIRA);
  await expect(link).toHaveAttribute("href", browse(ticket));
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(row.getByTestId("worklog-log-result-id")).toHaveText(WORKLOG_ID(worklogId));
  await expect(row.getByTestId("worklog-log-result-error")).toHaveCount(0);
  const warn = row.getByTestId("worklog-log-result-warning");
  await expect(warn).toHaveCount(warnings.length);
  for (const [i, code] of warnings.entries()) {
    await expect(warn.nth(i)).toHaveAttribute("data-code", code);
    await expect(warn.nth(i)).toHaveText(code === "check_day" ? CHECK_DAY : CHECK_AUTHOR);
  }
}
async function expectNotLogged(page: Page, entryId: number, status: "failed" | "uncertain" | "not_attempted") {
  const row = resultRow(page, entryId);
  await expect(row, `kết quả dòng ${entryId}`).toHaveCount(1);
  await expect(row).toHaveAttribute("data-status", status);
  await expect(row.getByTestId("worklog-log-result-status")).toHaveText(STATUS[status]);
  await expect(row.getByTestId("worklog-log-result-link")).toHaveCount(0);
  await expect(row.getByTestId("worklog-log-result-id")).toHaveCount(0);
  return row;
}
/** Notice lỗi trong hộp (`data-state=error` hoặc vùng alert ở `ready`). */
async function expectNotice(page: Page, want: { error: string; reason?: string; title: string; body: string; connectLink?: boolean }) {
  const n = noticeOf(page);
  await expect(n).toBeVisible(T10);
  await expect(n).toHaveAttribute("data-error", want.error);
  if (want.reason) await expect(n).toHaveAttribute("data-reason", want.reason);
  await expect(n).toContainText(want.title);
  await expect(n).toContainText(want.body);
  const link = dialog(page).getByTestId("worklog-log-connect-link");
  if (want.connectLink) {
    await expect(link).toHaveText(CONNECT_LINK);
    await expect(link).toHaveAttribute("href", HOME_URL);
  } else {
    await expect(link).toHaveCount(0);
  }
}

// ---------------------------------------------------------------------------

test("AC-1 Log một ngày từ bảng ngày: hộp tóm tắt, ghi đúng, kết quả theo dòng", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, D11]]);
  const myselfBefore = await harness.jiraMyselfCalls();

  await openChat(page, TODAY);
  await expect(dialog(page)).toHaveCount(0);
  await boardTitlesRead(page, 2);
  const readsBeforeDialog = await harness.jiraIssueReads();
  const preview = await openLogFromBoard(page);
  expectStatus(preview, 200, "GET /log-batch/preview");

  // Hộp ở `ready`: tiêu đề, tóm tắt, ngày, ticket, dòng, câu không hoàn tác.
  await expectDialogState(page, "ready");
  await expect(dialog(page).getByTestId("worklog-log-title")).toHaveText(TITLE);
  await expectSummary(page, { loggable: 2, blocked: 0, text: SUMMARY(2, "2h 30m"), sub: SUMMARY_NONE_BLOCKED });
  await expect(dialog(page).getByTestId("worklog-log-day")).toHaveCount(1);
  const day = dayRow(page, TODAY);
  await expect(day).toHaveAttribute("data-selected", "true");
  await expect(day).toHaveAttribute("data-minutes", "150");
  await expect(day).toContainText(TODAY_LABEL);
  await expect(day).toContainText(DAY_STATS(2, "2h 30m"));
  await expect(day.getByRole("checkbox")).toBeChecked();
  await expect(dialog(page).getByTestId("worklog-log-ticket")).toHaveCount(2);
  for (const t of [
    { key: "SM-1", summary: "Sao Mai dev", minutes: 90, dur: "1h 30m" },
    { key: "SM-2", summary: "Sao Mai họp", minutes: 60, dur: "1h" },
  ]) {
    const row = ticketRow(page, t.key);
    await expect(row, `ticket ${t.key}`).toHaveCount(1);
    await expect(row).toHaveAttribute("data-lines", "1");
    await expect(row).toHaveAttribute("data-minutes", String(t.minutes));
    await expect(row).toContainText(t.key);
    await expect(row).toContainText(t.summary);
    await expect(row).toContainText(t.dur);
  }
  await expect(dialog(page).getByTestId("worklog-log-line")).toHaveCount(2);
  await expectLine(page, 1, { blocks: [], warnings: [] });
  await expectLine(page, 2, { blocks: [], warnings: [] });
  await expect(dialog(page).getByTestId("worklog-log-irreversible")).toContainText(IRREVERSIBLE);
  await expect(confirmBtn(page)).toHaveText(CONFIRM(2));
  await expect(dialog(page).getByTestId("worklog-log-cancel")).toBeVisible();

  // Xem trước: đọc 2 ticket, không ghi, không gọi myself.
  expect(await harness.jiraWrites()).toEqual([]);
  expect(await harness.jiraWorklogWrites()).toBe(0);
  expect((await harness.jiraIssueReads()) - readsBeforeDialog).toBe(2);
  expect(await harness.jiraMyselfCalls()).toBe(myselfBefore);

  // Xác nhận.
  const { body: res, sent } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  expect(sent).toEqual({ days: [{ date: TODAY, version: 1 }], entryIds: [1, 2], starts: [{ entryId: 1, startTime: "11:00" }, { entryId: 2, startTime: "12:30" }] });
  await expectDialogState(page, "done");
  await expect(dialog(page).getByTestId("worklog-log-title")).toHaveText(TITLE_DONE);
  await expectResultSummary(page, 2, 2);
  await expect(dialog(page).getByTestId("worklog-log-result")).toHaveCount(2);
  await expectLogged(page, 1, "SM-1", "700001");
  await expectLogged(page, 2, "SM-2", "700002");
  await expect(dialog(page).getByTestId("worklog-log-stopped")).toHaveCount(0);
  await expect(dialog(page).getByTestId("worklog-log-line")).toHaveCount(0);

  expect(await harness.jiraWrites()).toEqual([
    write("SM-1", "2026-12-11T11:00:00.000+0700", 90, "Sửa form đăng nhập sao-mai/web#12"),
    write("SM-2", "2026-12-11T12:30:00.000+0700", 60, "Họp daily"),
  ]);
  expect(await harness.jiraWorklogWrites()).toBe(2);
  expect(await harness.jiraMyselfCalls()).toBe(myselfBefore + 1);
  expect(res.json).toMatchObject({
    stopped: null,
    results: [
      { entryId: 1, date: TODAY, logTicket: "SM-1", status: "logged", worklogId: "700001", issueUrl: browse("SM-1") },
      { entryId: 2, date: TODAY, logTicket: "SM-2", status: "logged", worklogId: "700002", issueUrl: browse("SM-2") },
    ],
    days: [{ date: TODAY, version: 2 }],
  });

  // Đóng hộp: bảng Nháp trống; Đã log có SM-7 2h, SM-1 1h 30m, SM-2 1h; tổng 4h 30m.
  await closeDialog(page);
  await expect(page.getByTestId("worklog-board-draft-empty")).toBeVisible(T10);
  await expect(entries(page)).toHaveCount(0);
  const logged = page.getByTestId("worklog-board-logged-row");
  await expect(logged).toHaveCount(3, T10);
  for (const r of [
    { key: "SM-7", start: "09:00", dur: "2h" },
    { key: "SM-1", start: "11:00", dur: "1h 30m" },
    { key: "SM-2", start: "12:30", dur: "1h" },
  ]) {
    const row = logged.filter({ hasText: r.key });
    await expect(row, `Đã log ${r.key}`).toHaveCount(1);
    await expect(row).toContainText(r.start);
    await expect(row).toContainText(r.dur);
  }
  await expect(page.getByTestId("worklog-board-total")).toContainText(BOARD_TOTAL("4h 30m"), T10);
  await expect(page.getByTestId("worklog-board-total")).toHaveAttribute("data-logged-seconds", "16200");
  await expect(page.getByTestId("worklog-board-total")).toHaveAttribute("data-draft-minutes", "0");
  await expect(boardLog(page)).toBeDisabled();

  const after = await draftsOf(page.request, TODAY);
  expect(after).toMatchObject({ date: TODAY, version: 2, entries: [] });

  // Trang Worklog theo ngày (090) thấy worklog vừa ghi.
  await page.goto(`${DAY_URL}?date=${TODAY}`);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-day-total")).toHaveText("4h 30m đã log", T10);
  await expect(page.getByTestId("worklog-day-total")).toHaveAttribute("data-seconds", "16200");
});

test("AC-2 Kiểm bằng code chặn dòng; chỉ dòng hợp lệ được log", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const AC2: DraftLine[] = [
    line("SM-1", 60, "Sửa form sao-mai/web#12"), // 1
    line("SM-1", 30, ""), // 2: không description
    line("SM-1", null, "sao-mai/web#13"), // 3: không giờ
    line(null, 30, "Review"), // 4: không ticket
    line("SM-2", 30, "Họp khách"), // 5: ticket theo loại việc
    line("QQ-5", 45, "Việc ngoài"), // 6: ngoài bộ rule, có trên Jira giả
    line("SM-404", 15, "sao-mai/web#14"), // 7: Jira giả trả 404
  ];
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, AC2]]);
  await harness.setJiraIssues({ token: T_MAI, issues: [{ key: "QQ-5", summary: "Việc ngoài bộ rule" }] });

  await openChat(page, TODAY);
  await boardTitlesRead(page, 6);
  const readsBeforeDialog = await harness.jiraIssueReads();
  expectStatus(await openLogFromBoard(page), 200, "GET /log-batch/preview");
  await expectDialogState(page, "ready");
  await expect(dialog(page).getByTestId("worklog-log-line")).toHaveCount(7);
  await expectLine(page, 1, { blocks: [], warnings: [] });
  await expectLine(page, 2, { blocks: ["description_missing"], warnings: [] });
  await expectLine(page, 3, { blocks: ["duration_missing"], warnings: [] });
  await expectLine(page, 4, { blocks: ["ticket_missing"] });
  await expectLine(page, 5, { blocks: [], warnings: [] });
  await expectLine(page, 6, { blocks: [], warnings: ["outside_rules"] });
  const l7 = lineRow(page, 7);
  await expect(l7).toHaveAttribute("data-blocked", "true");
  await expect(l7.locator('[data-testid="worklog-log-block"][data-code="ticket_not_found"]')).toHaveText(BLOCK_LABEL.ticket_not_found);

  await expectSummary(page, { loggable: 3, blocked: 4, text: SUMMARY(3, "2h 15m"), sub: SUMMARY_BLOCKED(4) });
  await expect(dayRow(page, TODAY)).toHaveAttribute("data-minutes", "135");
  await expect(confirmBtn(page)).toHaveText(CONFIRM(3));
  await expect(dialog(page).getByTestId("worklog-log-ticket")).toHaveCount(3);
  await expect(ticketRow(page, "SM-404")).toHaveCount(0);
  // Mỗi ticket của dòng chưa bị chặn bằng code đọc đúng một lần: SM-1, SM-2, QQ-5, SM-404.
  expect((await harness.jiraIssueReads()) - readsBeforeDialog).toBe(4);
  expect(await harness.jiraWrites()).toEqual([]);

  const { body: res, sent } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  expect((sent as { entryIds: number[] }).entryIds).toEqual([1, 5, 6]);
  await expectDialogState(page, "done");
  await expectResultSummary(page, 3, 3);
  await expectLogged(page, 1, "SM-1", "700001");
  await expectLogged(page, 5, "SM-2", "700002");
  await expectLogged(page, 6, "QQ-5", "700003");
  expect(await harness.jiraWrites()).toEqual([
    write("SM-1", "2026-12-11T11:00:00.000+0700", 60, "Sửa form sao-mai/web#12"),
    write("SM-2", "2026-12-11T12:00:00.000+0700", 30, "Họp khách"),
    write("QQ-5", "2026-12-11T12:30:00.000+0700", 45, "Việc ngoài"),
  ]);

  // Bảng Nháp còn đúng dòng 2, 3, 4, 7, nội dung không đổi.
  await closeDialog(page);
  await expect(entries(page)).toHaveCount(4, T10);
  await expect(entries(page).nth(0)).toHaveAttribute("data-entry-id", "2");
  await expect(entries(page).nth(3)).toHaveAttribute("data-entry-id", "7");
  const remaining = await draftsOf(page.request, TODAY);
  expect(remaining.entries.map((e) => [e.id, e.logTicket, e.durationMinutes, e.description])).toEqual([
    [2, "SM-1", 30, ""],
    [3, "SM-1", null, "sao-mai/web#13"],
    [4, null, 30, "Review"],
    [7, "SM-404", 15, "sao-mai/web#14"],
  ]);

  // Chỉ còn dòng bị chặn: nút xác nhận vô hiệu; server chặn lines_blocked.
  expectStatus(await openLogFromBoard(page), 200, "GET /log-batch/preview (lần 2)");
  await expectDialogState(page, "ready");
  await expect(summaryOf(page)).toHaveAttribute("data-loggable", "0");
  await expect(summaryOf(page)).toHaveAttribute("data-blocked", "4");
  await expect(confirmBtn(page)).toBeDisabled();
  const empty = dialog(page).getByTestId("worklog-log-empty");
  await expect(empty).toHaveAttribute("data-reason", "all_blocked");
  await expect(empty).toHaveText(EMPTY_ALL_BLOCKED);
  const blocked = await send(page.request, "POST", LOG_API, { days: [{ date: TODAY, version: remaining.version }], entryIds: [2] });
  expectStatus(blocked, 422, "POST /log-batch dòng bị chặn");
  expect(blocked.json).toEqual({ error: "lines_blocked", entryIds: [2] });
  expect(await harness.jiraWorklogWrites()).toBe(3);
  await expectDraft(page.request, TODAY, remaining.version, [
    [2, "SM-1", 30, ""],
    [3, "SM-1", null, "sao-mai/web#13"],
    [4, null, 30, "Review"],
    [7, "SM-404", 15, "sao-mai/web#14"],
  ]);
});

test("AC-3 Lỗi Jira theo dòng: dòng lỗi ở lại nháp, sửa rồi log lại", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const AC3: DraftLine[] = [line("SM-1", 60, "a sao-mai/web#1"), line("SM-1", 30, "b sao-mai/web#2"), line("SM-2", 30, "Họp")];
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, AC3]]);
  const LOCKED = "Ticket đang ở kỳ đã khoá";
  await harness.setJiraWrites({
    token: T_MAI,
    steps: [{ ok: true }, { status: 400, errorMessages: [LOCKED] }],
    perIssue: { "SM-2": { status: 403 } },
  });

  await openChat(page, TODAY);
  await openLogFromBoard(page);
  await expectDialogState(page, "ready");
  await expect(confirmBtn(page)).toHaveText(CONFIRM(3));
  const { body: res } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  await expectDialogState(page, "done");

  await expectLogged(page, 1, "SM-1", "700001");
  const r2 = await expectNotLogged(page, 2, "failed");
  const e2 = r2.getByTestId("worklog-log-result-error");
  await expect(e2).toHaveAttribute("data-kind", "rejected");
  await expect(e2).toContainText(ERR_REJECTED);
  await expect(r2.getByTestId("worklog-log-result-message")).toHaveText(JIRA_SAYS(LOCKED));
  const r3 = await expectNotLogged(page, 3, "failed");
  const e3 = r3.getByTestId("worklog-log-result-error");
  await expect(e3).toHaveAttribute("data-kind", "forbidden");
  await expect(e3).toContainText(ERR_FORBIDDEN);
  await expectResultSummary(page, 1, 3);
  await expect(dialog(page).getByTestId("worklog-log-stopped")).toHaveCount(0);
  expect(res.json).toMatchObject({
    stopped: null,
    results: [
      { entryId: 1, status: "logged" },
      { entryId: 2, status: "failed", error: { kind: "rejected", status: 400, messages: [LOCKED] } },
      { entryId: 3, status: "failed", error: { kind: "forbidden" } },
    ],
  });
  expect((await harness.jiraWrites()).map((w) => w.issueKey)).toEqual(["SM-1", "SM-1", "SM-2"]);

  // Nháp còn dòng 2 và 3; phiên bản tăng đúng 1.
  await expectDraft(page.request, TODAY, 2, [
    [2, "SM-1", 30, "b sao-mai/web#2"],
    [3, "SM-2", 30, "Họp"],
  ]);

  // Jira giả cho mọi lần ghi thành công; mở lại hộp và log lại: chỉ dòng 2, 3 được ghi.
  await harness.setJiraWrites({ token: T_MAI, steps: [] });
  await closeDialog(page);
  await expect(entries(page)).toHaveCount(2, T10);
  await openLogFromBoard(page);
  await expectDialogState(page, "ready");
  await expectSummary(page, { loggable: 2, blocked: 0, text: SUMMARY(2, "1h"), sub: SUMMARY_NONE_BLOCKED });
  const again = await clickConfirm(page);
  expectStatus(again.body, 200, "POST /log-batch (log lại)");
  expect(again.sent).toEqual({ days: [{ date: TODAY, version: 2 }], entryIds: [2, 3], starts: [{ entryId: 2, startTime: "12:00" }, { entryId: 3, startTime: "12:30" }] });
  await expectDialogState(page, "done");
  await expectResultSummary(page, 2, 2);
  await expectLogged(page, 2, "SM-1", "700002");
  await expectLogged(page, 3, "SM-2", "700003");
  const writes = await harness.jiraWrites();
  expect(writes).toHaveLength(5);
  expect(writes.slice(3)).toEqual([
    write("SM-1", "2026-12-11T12:00:00.000+0700", 30, "b sao-mai/web#2"),
    write("SM-2", "2026-12-11T12:30:00.000+0700", 30, "Họp"),
  ]);
  expect((await draftsOf(page.request, TODAY)).entries).toEqual([]);
});

test("AC-4 Mất kết nối giữa lô: dừng, không rõ đã ghi chưa, không ghi tiếp", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  const AC4: DraftLine[] = [line("SM-1", 60, "a sao-mai/web#1"), line("SM-1", 30, "b sao-mai/web#2"), line("SM-2", 30, "Họp")];
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, AC4]]);
  await harness.setJiraWrites({ token: T_MAI, steps: [{ ok: true }, { unreachable: "timeout" }] });

  await openChat(page, TODAY);
  await expect(page.getByTestId("worklog-board-logged-row")).toHaveCount(1, T10);
  await openLogFromBoard(page);
  await expectDialogState(page, "ready");
  const readsBefore = await harness.jiraWorklogReads();

  const { body: res } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  await expectDialogState(page, "done");
  await expectLogged(page, 1, "SM-1", "700001");
  const r2 = await expectNotLogged(page, 2, "uncertain");
  const e2 = r2.getByTestId("worklog-log-result-error");
  await expect(e2).toHaveAttribute("data-kind", "unreachable");
  await expect(e2).toContainText(UNCERTAIN_TIMEOUT);
  await expect(e2).toContainText(UNCERTAIN_HINT);
  const r3 = await expectNotLogged(page, 3, "not_attempted");
  await expect(r3).toContainText(NOT_ATTEMPTED);
  const stopped = dialog(page).getByTestId("worklog-log-stopped");
  await expect(stopped).toHaveAttribute("data-reason", "uncertain");
  await expect(stopped).toContainText(STOPPED_TITLE);
  await expect(stopped).toContainText(STOPPED_UNCERTAIN);
  await expectResultSummary(page, 1, 3);
  // Lô dừng vì "không rõ": không có "Kiểm lại dòng còn lại" (UI-6).
  await expect(dialog(page).getByTestId("worklog-log-recheck")).toHaveCount(0);
  expect(res.json).toMatchObject({
    stopped: "uncertain",
    results: [
      { entryId: 1, status: "logged" },
      { entryId: 2, status: "uncertain", error: { kind: "unreachable", reason: "timeout" } },
      { entryId: 3, status: "not_attempted" },
    ],
  });

  // Đúng 2 lần ghi (không có lần thứ ba); nháp còn dòng 2 và 3; khối Đã log được đọc lại một lần.
  expect((await harness.jiraWrites()).map((w) => w.issueKey)).toEqual(["SM-1", "SM-1"]);
  expect(await harness.jiraWorklogWrites()).toBe(2);
  await expectDraft(page.request, TODAY, 2, [
    [2, "SM-1", 30, "b sao-mai/web#2"],
    [3, "SM-2", 30, "Họp"],
  ]);
  await expect.poll(() => harness.jiraWorklogReads(), T10).toBe(readsBefore + 1);
  await closeDialog(page);
  await expect(page.getByTestId("worklog-board-logged-row")).toHaveCount(2, T10);
  await expect(entries(page)).toHaveCount(2, T10);
  expect(await harness.jiraWorklogReads()).toBe(readsBefore + 1);
});

test("AC-5 Kiểm lại định danh trước mỗi lô", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, D11]]);

  await openChat(page, TODAY);
  await openLogFromBoard(page);
  await expectDialogState(page, "ready");

  // PAT của mai giờ thuộc tài khoản Jira khác.
  await harness.setJiraMyself({ token: T_MAI, user: J_KHAC });
  const { body: res } = await clickConfirm(page);
  expectStatus(res, 409, "POST /log-batch (định danh đổi)");
  expect(res.json).toEqual({ error: "needs_reentry", reason: "identity_changed" });
  await expectDialogState(page, "error");
  await expectNotice(page, { error: "needs_reentry", reason: "identity_changed", ...NOTICE_IDENTITY_CHANGED, connectLink: true });
  await expect(confirmBtn(page)).toHaveCount(0);
  expect(await harness.jiraWorklogWrites()).toBe(0);
  const conn = await send(page.request, "GET", CONNECTION_API);
  expectStatus(conn, 200, "GET /connection");
  expect(conn.json).toMatchObject({ state: "needs_reentry", reason: "identity_changed" });
  await expectDraft(page.request, TODAY, 1, d11Lines());

  // an (đã kết nối, nháp 11/12 một dòng): myself unreachable "refused" rồi 401.
  await actAs(harness, context, baseURL!, AN);
  await connectJira(page.request, T_AN);
  await harness.setJiraIssues({ token: T_AN, issues: [{ key: "AB-1", summary: "Việc A" }] });
  expect(await seedDraft(page.request, TODAY, 0, [line("AB-1", 60, "Việc A")])).toBe(1);
  const anBody = { days: [{ date: TODAY, version: 1 }], entryIds: [3] };

  await harness.setJiraMyself({ token: T_AN, unreachable: "refused" });
  const refused = await send(page.request, "POST", LOG_API, anBody);
  expectStatus(refused, 422, "POST /log-batch (myself refused)");
  expect(refused.json).toEqual({ error: "identity_check_failed", check: { kind: "unreachable", reason: "refused" } });
  expect(await harness.jiraWorklogWrites()).toBe(0);
  expect((await send(page.request, "GET", CONNECTION_API)).json).toMatchObject({ state: "connected" });

  await harness.setJiraMyself({ token: T_AN, status: 401 });
  const unauthorized = await send(page.request, "POST", LOG_API, anBody);
  expectStatus(unauthorized, 409, "POST /log-batch (myself 401)");
  expect(unauthorized.json).toMatchObject({ error: "needs_reentry" });
  expect(await harness.jiraWorklogWrites()).toBe(0);
  expect((await send(page.request, "GET", CONNECTION_API)).json).toMatchObject({ state: "needs_reentry", reason: "jira_rejected" });
  await expectDraft(page.request, TODAY, 1, [[3, "AB-1", 60, "Việc A"]]);
});

test("AC-6 Chống bấm hai lần và lô dựa trên nháp cũ", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, D11]]);

  // Nháp cũ: tab A mở hộp ở phiên bản 1; tab B sửa dòng 2 thành 45 phút và lưu (phiên bản 2).
  const tabA = page;
  await openChat(tabA, TODAY);
  await openLogFromBoard(tabA);
  await expectDialogState(tabA, "ready");
  await expectSummary(tabA, { loggable: 2, blocked: 0, text: SUMMARY(2, "2h 30m"), sub: SUMMARY_NONE_BLOCKED });

  const tabB = await context.newPage();
  await openChat(tabB, TODAY);
  await expect(entries(tabB)).toHaveCount(2, T10);
  await openRow(entries(tabB).nth(1));
  const saved = await waitFor(tabB, "PUT", `${DRAFTS_API}/${TODAY}`, () => entries(tabB).nth(1).getByTestId("worklog-board-entry-duration").fill("45m"));
  expectStatus(saved.body, 200, "tab B lưu nháp");
  expect((saved.body.json as { version: number }).version).toBe(2);
  await expectSaved(tabB);
  await tabB.close();

  // Tab A xác nhận: 409 draft_changed, Notice, hộp tự kiểm lại theo nháp mới.
  await tabA.bringToFront();
  const recheck = tabA.waitForResponse(isApi("GET", PREVIEW_API), T10);
  const stale = await clickConfirm(tabA);
  expect(stale.sent).toEqual({ days: [{ date: TODAY, version: 1 }], entryIds: [1, 2], starts: [{ entryId: 1, startTime: "11:00" }, { entryId: 2, startTime: "12:30" }] });
  expectStatus(stale.body, 409, "POST /log-batch (nháp cũ)");
  expect(stale.body.json).toEqual({ error: "draft_changed", dates: [TODAY] });
  expect((await recheck).status()).toBe(200);
  await expectDialogState(tabA, "ready");
  await expectNotice(tabA, { error: "draft_changed", ...NOTICE_DRAFT_CHANGED });
  await expectSummary(tabA, { loggable: 2, blocked: 0, text: SUMMARY(2, "2h 15m"), sub: SUMMARY_NONE_BLOCKED });
  expect(await harness.jiraWorklogWrites()).toBe(0);

  const api = await send(tabA.request, "POST", LOG_API, { days: [{ date: TODAY, version: 1 }], entryIds: [1, 2] });
  expectStatus(api, 409, "POST /log-batch version 1");
  expect(api.json).toEqual({ error: "draft_changed", dates: [TODAY] });
  expect(await harness.jiraWorklogWrites()).toBe(0);

  // Bấm hai lần liên tiếp: một request, Jira giả ghi đúng 2 lần, kết quả hiện một lần.
  await dialog(tabA).getByTestId("worklog-log-cancel").click();
  await expect(dialog(tabA)).toHaveCount(0, T10);
  await openLogFromBoard(tabA);
  await expectDialogState(tabA, "ready");
  await expect(confirmBtn(tabA)).toHaveText(CONFIRM(2));
  const posts = recordLogPosts(tabA);
  const twice = await waitFor(tabA, "POST", LOG_API, () => confirmBtn(tabA).dblclick());
  expectStatus(twice.body, 200, "POST /log-batch (bấm hai lần)");
  expect(twice.sent).toEqual({ days: [{ date: TODAY, version: 2 }], entryIds: [1, 2], starts: [{ entryId: 1, startTime: "11:00" }, { entryId: 2, startTime: "12:30" }] });
  await expectDialogState(tabA, "done");
  await expect(dialog(tabA).getByTestId("worklog-log-result-summary")).toHaveCount(1);
  await expect(dialog(tabA).getByTestId("worklog-log-result")).toHaveCount(2);
  await expectResultSummary(tabA, 2, 2);
  expect(posts, "một POST /log-batch").toHaveLength(1);
  expect(await harness.jiraWrites()).toEqual([
    write("SM-1", "2026-12-11T11:00:00.000+0700", 90, "Sửa form đăng nhập sao-mai/web#12"),
    write("SM-2", "2026-12-11T12:30:00.000+0700", 45, "Họp daily"),
  ]);

  // Gửi lại đúng thân của lô vừa thành công: 409 draft_changed, không ghi gì.
  const replay = await send(tabA.request, "POST", LOG_API, twice.sent);
  expectStatus(replay, 409, "POST /log-batch (gửi lại)");
  expect(replay.json).toEqual({ error: "draft_changed", dates: [TODAY] });
  expect(await harness.jiraWorklogWrites()).toBe(2);
});

test("AC-7 \"Log đi\" trong chat mở hộp cho các ngày có nháp; bỏ chọn ngày để log một ngày", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!, [
    [TODAY, D11],
    [YESTERDAY, [line("SM-1", 30, "c sao-mai/web#3")]],
  ]);
  const AI_TEXT = "chuoi-ai-log-di-ZQ";
  const LOG_REQUEST: WorklogAiStep = { output: { kind: "log_request", message: AI_TEXT, operations: [], question: null } };
  await harness.setWorklogAi([LOG_REQUEST]);

  await openChat(page, TODAY);
  await expect(dialog(page)).toHaveCount(0);
  const previewP = page.waitForResponse(isApi("GET", PREVIEW_API), T10);
  await page.getByTestId("worklog-chat-input").fill("log đi");
  const { body: turn } = await waitFor(page, "POST", CHAT_MESSAGES_API, () => page.getByTestId("worklog-chat-send").click());
  expectStatus(turn, 200, "POST /chat/messages (log đi)");
  expect(turn.json).toMatchObject({ focusDate: null, changedDates: [] });
  const preview = await previewP;
  expect(preview.status()).toBe(200);
  expect(new URL(preview.url()).searchParams.get("dates")!.split(",").sort()).toEqual(LAST_31_DAYS);

  // Tin AI là câu cố định của code, không bảng; nháp không đổi.
  const ai = page.locator('[data-testid="worklog-chat-message"][data-role="assistant"]').last();
  await expect(ai).toHaveAttribute("data-kind", "log_request");
  await expect(ai).toContainText(LOG_REQUEST_TEXT);
  await expect(ai.getByTestId("worklog-chat-table")).toHaveCount(0);
  await expect(page.getByText(AI_TEXT)).toHaveCount(0);

  // Hộp mở với hai ngày có nháp, cả hai được chọn.
  await expectDialogState(page, "ready");
  await expect(dialog(page).getByTestId("worklog-log-day")).toHaveCount(2);
  for (const d of [
    { date: YESTERDAY, label: YESTERDAY_LABEL, minutes: 30 },
    { date: TODAY, label: TODAY_LABEL, minutes: 150 },
  ]) {
    const row = dayRow(page, d.date);
    await expect(row, `ngày ${d.date}`).toHaveAttribute("data-selected", "true");
    await expect(row).toHaveAttribute("data-minutes", String(d.minutes));
    await expect(row).toContainText(d.label);
  }
  await expectSummary(page, { loggable: 3, blocked: 0, text: SUMMARY(3, "3h", 2), sub: SUMMARY_NONE_BLOCKED });
  await expectDraft(page.request, TODAY, 1, d11Lines());
  await expectDraft(page.request, YESTERDAY, 1, [[3, "SM-1", 30, "c sao-mai/web#3"]]);

  // Bỏ chọn 11/12: tóm tắt 1 dòng, 30m (tính lại ở web).
  await dayRow(page, TODAY).getByRole("checkbox", { name: TODAY_LABEL }).uncheck();
  await expect(dayRow(page, TODAY)).toHaveAttribute("data-selected", "false");
  await expectSummary(page, { loggable: 1, blocked: 0, text: SUMMARY(1, "30m"), sub: SUMMARY_NONE_BLOCKED });
  await expect(confirmBtn(page)).toHaveText(CONFIRM(1));
  await expect(lineRow(page, 1)).toHaveCount(0);
  await expect(lineRow(page, 3)).toHaveCount(1);
  await expect(dialog(page).getByTestId("worklog-log-ticket")).toHaveCount(1);
  await expect(ticketRow(page, "SM-1")).toHaveAttribute("data-minutes", "30");

  const { body: res, sent } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch (một ngày)");
  expect((sent as { entryIds: number[] }).entryIds).toEqual([3]);
  expect((sent as { days: unknown[] }).days).toContainEqual({ date: YESTERDAY, version: 1 });
  await expectDialogState(page, "done");
  await expectResultSummary(page, 1, 1);
  await expectLogged(page, 3, "SM-1", "700001");
  expect(await harness.jiraWrites()).toEqual([write("SM-1", "2026-12-10T09:00:00.000+0700", 30, "c sao-mai/web#3")]);
  await expectDraft(page.request, TODAY, 1, d11Lines());
  expect((await draftsOf(page.request, YESTERDAY)).entries).toEqual([]);
  expect((await harness.worklogAiCalls()).calls).toBe(1);

  // Tải lại trang chat: hộp không tự mở.
  await page.reload();
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
  await expect(entries(page)).toHaveCount(2, T10);
  await expect(dialog(page)).toHaveCount(0);
});

test("AC-8 Đọc lại response của lần ghi: lệch ngày hoặc tác giả thì cảnh báo", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, D11]]);
  await harness.setJiraWrites({
    token: T_MAI,
    steps: [],
    perIssue: {
      "SM-1": { ok: true, startedOverride: "2026-12-10T23:30:00.000+0700" },
      "SM-2": { ok: true, authorOverride: { key: J_KHAC.key, name: J_KHAC.name } },
    },
  });

  await openChat(page, TODAY);
  await openLogFromBoard(page);
  await expectDialogState(page, "ready");
  const { body: res } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch");
  await expectDialogState(page, "done");
  await expectResultSummary(page, 2, 2);
  await expectLogged(page, 1, "SM-1", "700001", ["check_day"]);
  await expectLogged(page, 2, "SM-2", "700002", ["check_author"]);
  expect(res.json).toMatchObject({
    results: [
      { entryId: 1, status: "logged", warnings: ["check_day"] },
      { entryId: 2, status: "logged", warnings: ["check_author"] },
    ],
  });
  // Thân gửi đi vẫn đúng giờ VN của dòng; response lệch chỉ sinh cảnh báo.
  expect(await harness.jiraWrites()).toEqual([
    write("SM-1", "2026-12-11T11:00:00.000+0700", 90, "Sửa form đăng nhập sao-mai/web#12"),
    write("SM-2", "2026-12-11T12:30:00.000+0700", 60, "Họp daily"),
  ]);
  // Jira đã tạo: không log lại, nháp trống.
  expect((await draftsOf(page.request, TODAY)).entries).toEqual([]);
});

test("AC-9 Điều kiện trước: chưa kết nối, cần nhập lại, chưa có bộ rule; còn chữ chưa lưu thì bấm Log lưu rồi mở hộp", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  // mai có D11 (entryId 1, 2) — dùng ở phần bảng bẩn cuối test.
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, D11]]);

  // an: nháp 11/12 một dòng AB-1 (entryId 3), chưa kết nối Jira, chưa có bộ rule.
  await actAs(harness, context, baseURL!, AN);
  await seedUserAiKey(page.request, AN_AI);
  expect(await seedDraft(page.request, TODAY, 0, [line("AB-1", 60, "Việc A")])).toBe(1);
  await openChat(page, TODAY);
  await openLogFromBoard(page);
  await expectDialogState(page, "error");
  await expectNotice(page, { error: "not_connected", ...NOTICE_NOT_CONNECTED, connectLink: true });
  await expect(confirmBtn(page)).toHaveCount(0);
  const notConnected = await send(page.request, "GET", previewUrl([TODAY]));
  expectStatus(notConnected, 409, "GET /log-batch/preview (chưa kết nối)");
  expect(notConnected.json).toEqual({ error: "not_connected" });
  expect(await harness.jiraIssueReads()).toBe(0);

  // an kết nối Jira (AB-1 có trên Jira giả của an): dòng chỉ có cảnh báo Ngoài bộ rule; ghi đúng 1 lần bằng PAT của an.
  await connectJira(page.request, T_AN);
  await harness.setJiraIssues({ token: T_AN, issues: [{ key: "AB-1", summary: "Việc A" }] });
  await dialog(page).getByTestId("worklog-log-close").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await openLogFromBoard(page);
  await expectDialogState(page, "ready");
  await expectLine(page, 3, { blocks: [], warnings: ["outside_rules"] });
  await expectSummary(page, { loggable: 1, blocked: 0, text: SUMMARY(1, "1h"), sub: SUMMARY_NONE_BLOCKED });
  const { body: res } = await clickConfirm(page);
  expectStatus(res, 200, "POST /log-batch (an)");
  await expectDialogState(page, "done");
  await expectLogged(page, 3, "AB-1", "700001");
  expect(await harness.jiraWrites()).toEqual([write("AB-1", "2026-12-11T09:00:00.000+0700", 60, "Việc A", J_AN.key)]);
  await closeDialog(page);

  // mai: còn chữ chưa lưu → nút log không khoá; bấm thì lưu xong mới mở hộp. Ngày tương lai không mở được.
  await actAs(harness, context, baseURL!, MAI);
  await openChat(page, TODAY);
  await expect(entries(page)).toHaveCount(2, T10);
  await expect(boardLog(page)).toBeEnabled();
  await expect(page.getByTestId("worklog-board-log-hint")).toHaveCount(0);
  await openRow(entries(page).nth(0));
  await entries(page).nth(0).getByTestId("worklog-board-entry-duration").fill("2h");
  await expect(boardLog(page)).toBeEnabled();
  await expect(page.getByTestId("worklog-board-log-hint")).toHaveCount(0);
  await boardLog(page).click();
  await expectDialogState(page, "ready");
  // Hộp kiểm trên nháp vừa lưu: 2h + 1h.
  await expect(dayRow(page, TODAY)).toHaveAttribute("data-minutes", "180");
  await dialog(page).getByTestId("worklog-log-cancel").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expectSaved(page);
  const future = await send(page.request, "GET", previewUrl([TOMORROW]));
  expectStatus(future, 400, "GET /log-batch/preview ngày tương lai");
  expect(future.json).toEqual({ error: "invalid_date" });
  await expectDraft(page.request, TODAY, 2, [
    [1, "SM-1", 120, "Sửa form đăng nhập sao-mai/web#12"],
    [2, "SM-2", 60, "Họp daily"],
  ]);
  expect(await harness.jiraWorklogWrites()).toBe(1);
});

test("AC-10 Quyền và riêng tư", async ({ page, context, baseURL, harness, playwright }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!, [[TODAY, D11]]);
  // Thêm một dòng do AI tạo (có aiOrigin trong DB) ngày 10/12: entryId 3.
  await harness.setWorklogAi([
    {
      output: {
        kind: "operations",
        message: "Mình đã thêm 1 dòng.",
        operations: [
          { op: "add", entryId: null, entry: { date: YESTERDAY, logTicket: "SM-1", workRef: "sao-mai/web#3", durationMinutes: 30, description: "c sao-mai/web#3" } },
        ],
      },
    },
  ]);
  expectStatus(await send(page.request, "POST", CHAT_MESSAGES_API, { text: "hôm qua sửa sao-mai/web#3 30 phút", boardDate: YESTERDAY }), 200, "seed lượt chat");
  const maiApi = await requestAs(playwright, harness, baseURL!, MAI);

  // an (đã kết nối Jira) gửi lô với entryId của mai: 400 invalid_input, không gọi Jira.
  const anApi = await requestAs(playwright, harness, baseURL!, AN);
  await connectJira(anApi, T_AN);
  const myselfBefore = await harness.jiraMyselfCalls();
  const foreign = await send(anApi, "POST", LOG_API, { days: [{ date: TODAY, version: 0 }], entryIds: [1] });
  expectStatus(foreign, 400, "POST /log-batch của an với dòng của mai");
  expect(foreign.json).toEqual({ error: "invalid_input" });
  expect(await harness.jiraWorklogWrites()).toBe(0);
  expect(await harness.jiraIssueReads()).toBe(0);
  expect(await harness.jiraMyselfCalls()).toBe(myselfBefore);
  await expectDraft(maiApi, TODAY, 1, d11Lines());

  // khach (không cấp tool): 403 cho cả hai route.
  const khachApi = await requestAs(playwright, harness, baseURL!, KHACH);
  expectStatus(await send(khachApi, "GET", previewUrl([TODAY])), 403, "khach GET /log-batch/preview");
  expectStatus(await send(khachApi, "POST", LOG_API, { days: [{ date: TODAY, version: 1 }], entryIds: [1] }), 403, "khach POST /log-batch");
  expect(await harness.jiraWorklogWrites()).toBe(0);

  // Response của hai route (mai): không PAT, định danh Jira, tác giả worklog, aiOrigin, base URL AI; địa chỉ Jira chỉ trong issueUrl.
  const previewRes = await maiApi.get(previewUrl([YESTERDAY, TODAY]));
  const preview = await bodyOf(previewRes);
  expectStatus(preview, 200, "mai GET /log-batch/preview");
  expect(previewRes.headers()["cache-control"], "preview no-store").toContain("no-store");
  expectNoSecrets(preview.text, "GET /log-batch/preview");
  expect(preview.text, "preview không có địa chỉ Jira").not.toContain(JIRA_HOST);
  const days = (preview.json as { days: Array<{ date: string; version: number }> }).days;
  expect(days).toEqual([
    expect.objectContaining({ date: YESTERDAY, version: 1 }),
    expect.objectContaining({ date: TODAY, version: 1 }),
  ]);
  expect((preview.json as { lines: Array<{ entryId: number }> }).lines.map((l) => l.entryId)).toEqual([3, 1, 2]);

  const logRes = await maiApi.fetch(LOG_API, {
    method: "POST",
    headers: { "content-type": "application/json" },
    data: { days: days.map((d) => ({ date: d.date, version: d.version })), entryIds: [3, 1, 2] },
  });
  const logged = await bodyOf(logRes);
  expectStatus(logged, 200, "mai POST /log-batch");
  expect(logRes.headers()["cache-control"], "log-batch no-store").toContain("no-store");
  expectNoSecrets(logged.text, "POST /log-batch");
  const results = (logged.json as { results: Array<{ status: string; logTicket: string; issueUrl?: string }> }).results;
  expect(results.map((r) => r.status)).toEqual(["logged", "logged", "logged"]);
  let rest = logged.text;
  for (const r of results) {
    expect(r.issueUrl).toBe(browse(r.logTicket));
    rest = rest.split(JSON.stringify(r.issueUrl)).join('""');
  }
  expect(rest, "địa chỉ Jira chỉ có trong issueUrl").not.toContain(JIRA_HOST);
  expect(await harness.jiraWorklogWrites()).toBe(3);

  // Lỗi của route cũng không lộ gì.
  expectNoSecrets(foreign.text, "lỗi POST /log-batch");
  await maiApi.dispose();
  await anApi.dispose();
  await khachApi.dispose();
});
