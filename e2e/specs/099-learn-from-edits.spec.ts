// @story: 099
import { test, expect, type EditExampleSeed, type Harness, type JiraIssueSeed, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Học từ lần sửa (099): ví dụ sửa (câu chat gốc → bản AI soạn đầu tiên → bản đã log) ghi lúc log (096), vào prompt các lượt chat
 * sau (khoá `examples` của `content`), và khối "Ví dụ học từ lần sửa" trên trang `/worklog-assistant/rules` (094). API mới
 * `GET /api/worklog-assistant/edit-examples?ruleSetId=`, `DELETE /api/worklog-assistant/edit-examples/:id`.
 *
 * Harness 099 (D-8, `docs/architecture/testing-harness.md`): `harness.worklogAiLastExamples()` đọc khoá `lastExamples` của
 * `GET /__test__/worklog-assistant/ai` (mảng `examples` của lần gọi AI giả gần nhất); `harness.seedEditExamples(username, examples)`
 * gieo ví dụ cho một tài khoản (`POST /__test__/worklog-assistant/edit-examples`). Luồng thật (AC-1…AC-3) không gieo: chat bằng AI giả
 * (`setWorklogAi`, như 095), sửa trên bảng ngày, log bằng hộp xác nhận 096 (Jira giả ghi thành công mặc định).
 *
 * Jira giả ở flavor Server (mặc định của `setJiraServer`, như 095–098): Jira Cloud (102) không đổi gì của 099.
 *
 * Bộ rule mẫu (đầu mục AC): bộ "Chính", "Sao Mai" kiểu A, ticket mặc định SM-1, "Họp" → SM-2. Spec ghi "không mẫu tham chiếu", nhưng
 * 093 bắt buộc 1–10 mẫu, nên bộ có đúng một mẫu `SM-{số}`: với kiểu A, chính ticket log khớp mẫu thì qua kiểm `reference_missing` của
 * 096; dòng log vào SM-2 (ticket theo loại việc) được miễn. Mọi dòng log trong file này qua kiểm 096.
 *
 * Trình duyệt ở America/Los_Angeles (như 093–098): "Log lúc" (`createdTime`) và ngày worklog theo giờ VN của server.
 * Mọi locator trong thẻ ví dụ đi qua testid hoặc tên truy cập exact (strict mode: hai hàng AI soạn / Đã log có chữ giống nhau).
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const CHAT_URL = "/worklog-assistant/chat";
const RULES_URL = "/worklog-assistant/rules";
const API = "/api/worklog-assistant";
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const SETS_API = `${API}/rule-sets`;
const ACTIVE_API = `${API}/active-rule-set`;
const PREVIEW_API = `${API}/log-batch/preview`;
const LOG_API = `${API}/log-batch`;
const EXAMPLES_API = `${API}/edit-examples`;
const chatUrl = (date: string) => `${CHAT_URL}?date=${date}`;
const setUrl = (id: number) => `${RULES_URL}?set=${id}`;
const examplesUrl = (ruleSetId: number | string) => `${EXAMPLES_API}?ruleSetId=${ruleSetId}`;
const exampleUrl = (id: number | string) => `${EXAMPLES_API}/${id}`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const NOW_ISO = "2026-12-11T03:00:00.000Z";
const TODAY = "2026-12-11";
const YESTERDAY = "2026-12-10";
const LOGGED_AT_NOW = "10:00 11/12/2026";

const AI_BASE_URL = "https://litellm.corp-test.local";
/** Key AI giả (không bao giờ là key thật). */
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const LAN_AI = { token: "sk-lan-0123456789abcdefLANK", model: "claude-lan-test" };

/** PAT giả, không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

const MAI = "mai";
const LAN = "lan";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];

/** Jira của mai: SM-1, SM-2 tồn tại, chưa có worklog (không dòng nào bị cảnh báo trùng 097). */
const MAI_JIRA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "Sao Mai dev", worklogs: [] },
  { key: "SM-2", summary: "Sao Mai họp", worklogs: [] },
];

interface ProjectMapping {
  project: string;
  kind: "A" | "B";
  defaultLogTicket: string | null;
  workTypeTickets: Array<{ workType: string; ticket: string }>;
  signals: { jiraPrefixes: string[]; repos: string[]; keywords: string[] };
  referencePatterns: string[];
}
/** Bộ "Chính" phiên bản 1 (xem chú thích đầu file về mẫu `SM-{số}`). */
const SAO_MAI_RULES: ProjectMapping[] = [
  {
    project: "Sao Mai",
    kind: "A",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "Họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
    referencePatterns: ["SM-{số}"],
  },
];
/** Bộ "Phụ" của mai (AC-6) và bộ riêng của lan. */
const CORE_RULES: ProjectMapping[] = [
  {
    project: "Core API",
    kind: "A",
    defaultLogTicket: "CORE-1",
    workTypeTickets: [],
    signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] },
    referencePatterns: ["CORE-{số}"],
  },
];
const SET_MAIN = "Chính";
const SET_SIDE = "Phụ";

// ---- Đầu ra AI giả (schema 095 D-4 + khoá `question` của 101) ----

interface EntryOut {
  date: string;
  logTicket: string | null;
  workRef: string | null;
  durationMinutes: number | null;
  description: string;
}
const entry = (logTicket: string | null, workRef: string | null, durationMinutes: number | null, description: string): EntryOut => ({
  date: TODAY,
  logTicket,
  workRef,
  durationMinutes,
  description,
});
const add = (e: EntryOut) => ({ op: "add", entryId: null, entry: e });
const update = (entryId: number, e: EntryOut) => ({ op: "update", entryId, entry: e });
const ops = (message: string, operations: unknown[]): WorklogAiStep => ({ output: { kind: "operations", message, operations, question: null } });
const clarify = (message = "Bạn làm việc này mấy giờ?"): WorklogAiStep => ({ output: { kind: "clarify", message, operations: [], question: null } });

// ---- Ví dụ (dạng prompt D-6, dạng DTO D-7, dạng gieo D-8) ----

interface Fields {
  logTicket: string | null;
  workRef: string | null;
  durationMinutes: number | null;
  description: string;
}
const fields = (logTicket: string | null, workRef: string | null, durationMinutes: number | null, description: string): Fields => ({
  logTicket,
  workRef,
  durationMinutes,
  description,
});
/** Một phần tử `examples` của prompt: đúng ba khoá, không ngày, id, model hay bộ rule. */
const promptExample = (message: string, aiDraft: Fields, logged: Fields) => ({ message, aiDraft, logged });

type Field = "logTicket" | "workRef" | "durationMinutes" | "description";
const FIELDS: Field[] = ["logTicket", "workRef", "durationMinutes", "description"];

interface ExampleDto {
  id: number;
  createdAt: string;
  createdTime: string;
  date: string;
  message: string;
  aiDraft: Fields;
  logged: Fields;
  changed: Field[];
  usable: boolean;
}
interface ExamplesDto {
  max: number;
  perPrompt: number;
  examples: ExampleDto[];
}

/** AC-4/AC-5/AC-6: hai ví dụ gieo, "cũ" log lúc 15:15 10/12, "mới" log lúc 09:30 11/12 (giờ VN). */
const EX_OLD: EditExampleSeed = {
  userText: "sáng sửa form đăng nhập sao-mai/web#12 1h30",
  aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form" },
  logged: { date: YESTERDAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form đăng nhập" },
  createdAt: "2026-12-10T08:15:00.000Z",
};
const EX_OLD_TIME = "15:15 10/12/2026";
const EX_NEW: EditExampleSeed = {
  userText: "chiều họp sprint 1 tiếng",
  aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" },
  logged: { date: TODAY, logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" },
  createdAt: "2026-12-11T02:30:00.000Z",
};
const EX_NEW_TIME = "09:30 11/12/2026";
const promptOf = (s: EditExampleSeed) =>
  promptExample(
    s.userText,
    fields(s.aiEntry.logTicket, s.aiEntry.workRef, s.aiEntry.durationMinutes, s.aiEntry.description),
    fields(s.logged.logTicket, s.logged.workRef, s.logged.durationMinutes, s.logged.description),
  );

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const BLOCK_TITLE = "Ví dụ học từ lần sửa";
const COUNT = (n: number) => `${n} ví dụ của bộ này`;
const INTRO_1 =
  "Mỗi lần bạn sửa nháp của AI (bằng chat hoặc trên bảng) rồi log lên Jira, tool lưu một ví dụ: câu bạn viết, bản AI soạn và bản đã log. Khi bộ này đang được dùng, AI xem tối đa 10 ví dụ gần nhất còn dùng được của bộ để chọn ticket, viết tham chiếu và description theo cách bạn đã sửa.";
const INTRO_2 =
  "Chỉ bạn thấy các ví dụ này; chúng không được share hay copy theo bộ rule. Tool giữ 50 ví dụ gần nhất của bạn (tính mọi bộ), ví dụ cũ hơn tự xoá. Xoá một ví dụ chỉ xoá nó khỏi ví dụ học, không đụng worklog trên Jira.";
const EMPTY =
  "Chưa có ví dụ nào cho bộ này. Ví dụ xuất hiện sau khi bạn sửa nháp của AI (bằng chat hoặc trên bảng) rồi log lên Jira.";
const LOGGED_AT = (t: string) => `Log lúc ${t}`;
const WORKLOG_DAY = (ddmmyyyy: string) => `Worklog ngày ${ddmmyyyy}`;
const UNUSABLE = "Không dùng: bộ rule đã đổi ticket hoặc mẫu tham chiếu";
const YOU_WROTE = "Bạn viết";
const COLUMN: Record<Field, string> = { logTicket: "Ticket log", workRef: "Tham chiếu", durationMinutes: "Giờ", description: "Description" };
const CHANGED_LINE = (changed: Field[]) => `Đã sửa: ${changed.map((f) => COLUMN[f]).join(", ")}`;
const DELETE = "Xoá";
const DELETE_LABEL = (t: string) => `Xoá ví dụ log lúc ${t}`;
const DELETED = (t: string) => `Đã xoá ví dụ log lúc ${t}.`;
const RULES_SAVED = (v: number) => `Đã lưu phiên bản ${v}.`;
const BOARD_LOG = "Log ngày này lên Jira";
const RESULT_SUMMARY = (x: number, n: number) => `Đã log ${x}/${n} dòng.`;

// ---- Dựng trạng thái "Given" (như 095/096) ----

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, WORKLOG_ONLY);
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

/** Bộ rule đầu tiên của người dùng (thân 093) rồi đặt tên; trả id bộ (phiên bản 1, đang dùng). */
async function seedFirstSet(api: APIRequestContext, name: string, rows: ProjectMapping[]): Promise<number> {
  const body = await send(api, "PUT", RULES_API, { baseVersion: null, rows });
  expectStatus(body, 200, "seed bộ rule đầu tiên");
  const id = (body.json as { ruleSet: { id: number; version: number } }).ruleSet.id;
  expect((body.json as { ruleSet: { version: number } }).ruleSet.version).toBe(1);
  expectStatus(await send(api, "PATCH", `${SETS_API}/${id}`, { name }), 200, `đặt tên bộ "${name}"`);
  return id;
}
/** Bộ thứ hai (094: `POST /rule-sets` rồi `PUT /rules` có `ruleSetId`), chưa được dùng; trả id. */
async function seedOtherSet(api: APIRequestContext, name: string, rows: ProjectMapping[]): Promise<number> {
  const created = await send(api, "POST", SETS_API, { name });
  expectStatus(created, 201, `tạo bộ "${name}"`);
  const id = (created.json as { ruleSet: { id: number } }).ruleSet.id;
  expectStatus(await send(api, "PUT", RULES_API, { ruleSetId: id, baseVersion: null, rows }), 200, `lưu bộ "${name}"`);
  return id;
}

/**
 * Given chung: đồng hồ NOW; admin (phiên của `page`) đặt địa chỉ Jira và base URL AI; `myself` của T_MAI; member mai (chỉ Worklog
 * Assistant). Rồi `page` chuyển sang mai: key AI, Jira kết nối (SM-1, SM-2), bộ "Chính" phiên bản 1 đang dùng. Trả id bộ "Chính".
 */
async function readyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string): Promise<number> {
  await harness.setClock(NOW);
  expectStatus(await send(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL }), 200, "seed địa chỉ Jira");
  expectStatus(await send(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL }), 200, "seed base URL AI");
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await createMember(harness, MAI);
  await actAs(harness, context, baseURL, MAI);
  expectStatus(await send(page.request, "PUT", "/api/account/ai-key", MAI_AI), 200, "seed key AI của mai");
  expectStatus(await send(page.request, "PUT", `${API}/connection`, { token: T_MAI }), 200, "seed kết nối Jira của mai");
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_JIRA });
  return seedFirstSet(page.request, SET_MAIN, SAO_MAI_RULES);
}

// ---- API đọc ----

/** `GET /edit-examples?ruleSetId=` 200: no-store, không lộ `aiOrigin`, model, token. */
async function examplesOf(api: APIRequestContext, ruleSetId: number): Promise<ExamplesDto> {
  const res = await api.get(examplesUrl(ruleSetId));
  const body = await bodyOf(res);
  expectStatus(body, 200, `GET ${examplesUrl(ruleSetId)}`);
  expect(res.headers()["cache-control"], "GET /edit-examples no-store").toContain("no-store");
  for (const s of ["aiOrigin", "firstProposal", "logged_entry_id", "loggedEntryId", MAI_AI.model, MAI_AI.token, T_MAI]) {
    expect(body.text, `GET /edit-examples chứa ${s}`).not.toContain(s);
  }
  return body.json as ExamplesDto;
}

// ---- Tương tác như người dùng ----

const pathOf = (url: string) => new URL(url).pathname;
/** Chạy `action` và trả response `method path` mà trang gửi do nó. */
async function waitFor(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<Body> {
  const resP = page.waitForResponse((r) => r.request().method() === method && pathOf(r.url()) === path, T10);
  await action();
  return bodyOf(await resP);
}

const chatMain = (page: Page) => page.getByTestId("worklog-chat");
const board = (page: Page) => page.getByTestId("worklog-board");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const logDialog = (page: Page) => page.getByTestId("worklog-log-dialog");
const rulesMain = (page: Page) => page.getByTestId("worklog-rules");
const block = (page: Page) => page.getByTestId("worklog-examples");
const cards = (page: Page) => page.getByTestId("worklog-example");
const cardOf = (page: Page, id: number) => page.locator(`[data-testid="worklog-example"][data-example-id="${id}"]`);
const cell = (card: Locator, row: "ai" | "logged", field: Field) =>
  card.getByTestId(row === "ai" ? "worklog-example-ai" : "worklog-example-logged").locator(`td[data-field="${field}"]`);

/** Mở trang chat ngày `date` và chờ khung chat + bảng nháp tải xong. */
async function openChat(page: Page, date: string = TODAY) {
  await page.goto(chatUrl(date));
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
/** Gõ `text` vào ô soạn rồi bấm "Gửi"; lượt phải thành công (200). */
async function sendChat(page: Page, text: string) {
  await page.getByTestId("worklog-chat-input").fill(text);
  await expect(page.getByTestId("worklog-chat-send")).toBeEnabled(T10);
  const res = await waitFor(page, "POST", CHAT_MESSAGES_API, () => page.getByTestId("worklog-chat-send").click());
  expectStatus(res, 200, `POST /chat/messages "${text}"`);
}
/** Bấm "Lưu nháp" trên bảng ngày; lưu phải thành công. */
async function saveBoard(page: Page, date: string = TODAY) {
  const res = await waitFor(page, "PUT", `${DRAFTS_API}/${date}`, () => page.getByTestId("worklog-board-save").click());
  expectStatus(res, 200, `PUT /drafts/${date}`);
  await expect(page.getByTestId("worklog-board-dirty")).toHaveCount(0, T10);
}
/** "Log ngày này lên Jira" → hộp `ready` với `n` dòng không bị chặn → xác nhận → `done` "Đã log n/n dòng." → Đóng. */
async function logToday(page: Page, n: number) {
  const boardLog = page.getByTestId("worklog-board-log");
  await expect(boardLog).toHaveText(BOARD_LOG);
  await expect(boardLog).toBeEnabled(T10);
  const preview = await waitFor(page, "GET", PREVIEW_API, () => boardLog.click());
  expectStatus(preview, 200, "GET /log-batch/preview");
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  const summary = logDialog(page).getByTestId("worklog-log-summary");
  await expect(summary).toHaveAttribute("data-loggable", String(n));
  await expect(summary).toHaveAttribute("data-blocked", "0");
  const confirm = logDialog(page).getByTestId("worklog-log-confirm");
  await expect(confirm).toBeEnabled(T10);
  const res = await waitFor(page, "POST", LOG_API, () => confirm.click());
  expectStatus(res, 200, "POST /log-batch");
  await expect(logDialog(page)).toHaveAttribute("data-state", "done", T10);
  const result = logDialog(page).getByTestId("worklog-log-result-summary");
  await expect(result).toHaveAttribute("data-logged", String(n));
  await expect(result).toHaveAttribute("data-total", String(n));
  await expect(result).toContainText(RESULT_SUMMARY(n, n));
  await logDialog(page).getByTestId("worklog-log-close").click();
  await expect(logDialog(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-board-draft-empty")).toBeVisible(T10);
}

/** Mở trang bộ rule (`url`) và chờ khối ví dụ ra khỏi `loading` về đúng `state`. */
async function openRules(page: Page, url: string, state: "ready" | "empty") {
  await page.goto(url);
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(block(page)).toHaveAttribute("data-state", state, T10);
}
/** Khối ở `ready` với đúng `n` thẻ: tiêu đề, số đếm, giới thiệu hai đoạn; không câu trống, không lỗi. */
async function expectReadyBlock(page: Page, n: number) {
  const b = block(page);
  await expect(b).toHaveAttribute("data-state", "ready", T10);
  await expect(b).toHaveAttribute("data-count", String(n));
  await expect(b.getByRole("heading", { level: 2, name: BLOCK_TITLE, exact: true })).toBeVisible();
  const count = b.getByTestId("worklog-examples-count");
  await expect(count).toHaveText(COUNT(n));
  await expect(count).toHaveAttribute("data-count", String(n));
  await expect(b).toContainText(INTRO_1);
  await expect(b).toContainText(INTRO_2);
  await expect(b.getByTestId("worklog-examples-empty")).toHaveCount(0);
  await expect(b.getByTestId("worklog-examples-error")).toHaveCount(0);
  await expect(cards(page)).toHaveCount(n, T10);
}
/** Khối ở `empty`: câu trống, không thẻ, không số đếm. */
async function expectEmptyBlock(page: Page) {
  const b = block(page);
  await expect(b).toHaveAttribute("data-state", "empty", T10);
  await expect(b.getByRole("heading", { level: 2, name: BLOCK_TITLE, exact: true })).toBeVisible();
  await expect(b.getByTestId("worklog-examples-empty")).toHaveText(EMPTY);
  await expect(b).toContainText(INTRO_1);
  await expect(cards(page)).toHaveCount(0);
  await expect(b.getByTestId("worklog-examples-count")).toHaveCount(0);
}

const durationText = (m: number | null) => (m === null ? "—" : m % 60 === 0 ? `${m / 60}h` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`);
const cellText = (f: Field, v: Fields) => {
  if (f === "durationMinutes") return durationText(v.durationMinutes);
  const raw = v[f];
  return raw === null ? "—" : String(raw);
};
interface CardWant {
  id: number;
  usable: boolean;
  time: string;
  day: string;
  message: string;
  ai: Fields;
  logged: Fields;
  changed: Field[];
}
/** Một thẻ ví dụ: đầu thẻ, "Bạn viết" (chữ thuần), hai hàng so sánh, ô đã đổi ở cả hai hàng, dòng "Đã sửa", nút Xoá. */
async function expectCard(card: Locator, want: CardWant) {
  await expect(card).toHaveAttribute("data-example-id", String(want.id));
  await expect(card).toHaveAttribute("data-usable", String(want.usable));
  await expect(card.getByTestId("worklog-example-time")).toHaveText(LOGGED_AT(want.time));
  await expect(card.getByTestId("worklog-example-date")).toHaveText(WORKLOG_DAY(want.day));
  if (want.usable) await expect(card.getByTestId("worklog-example-unusable")).toHaveCount(0);
  else await expect(card.getByTestId("worklog-example-unusable")).toHaveText(UNUSABLE);
  await expect(card).toContainText(YOU_WROTE);
  await expect(card.getByTestId("worklog-example-message")).toHaveText(want.message);
  for (const f of FIELDS) {
    const changed = String(want.changed.includes(f));
    await expect(cell(card, "ai", f), `ô AI soạn ${f}`).toHaveAttribute("data-changed", changed);
    await expect(cell(card, "logged", f), `ô Đã log ${f}`).toHaveAttribute("data-changed", changed);
    await expect(cell(card, "ai", f), `ô AI soạn ${f}`).toContainText(cellText(f, want.ai));
    await expect(cell(card, "logged", f), `ô Đã log ${f}`).toContainText(cellText(f, want.logged));
  }
  await expect(card.getByTestId("worklog-example-changed")).toHaveText(CHANGED_LINE(want.changed));
  const del = card.getByTestId("worklog-example-delete");
  await expect(del).toHaveText(DELETE);
  await expect(card.getByRole("button", { name: DELETE_LABEL(want.time), exact: true })).toBeEnabled();
}
const cardFromSeed = (id: number, s: EditExampleSeed, time: string, usable: boolean, changed: Field[]): CardWant => ({
  id,
  usable,
  time,
  day: s.logged.date.split("-").reverse().join("/"),
  message: s.userText,
  ai: fields(s.aiEntry.logTicket, s.aiEntry.workRef, s.aiEntry.durationMinutes, s.aiEntry.description),
  logged: fields(s.logged.logTicket, s.logged.workRef, s.logged.durationMinutes, s.logged.description),
  changed,
});
/** `changed` của EX_OLD (tham chiếu + description) và EX_NEW (ticket). */
const EX_OLD_CHANGED: Field[] = ["workRef", "description"];
const EX_NEW_CHANGED: Field[] = ["logTicket"];

// ---------------------------------------------------------------------------

test("AC-1 Sửa trong bảng → ví dụ được lưu, hiện trên trang rule và vào prompt lượt sau", async ({ page, context, baseURL, harness }) => {
  const mainId = await readyMai(harness, page, context, baseURL!);
  const TEXT = "sáng fix bug sao-mai/web#12 2 tiếng";
  await harness.setWorklogAi([ops("Mình đã thêm 1 dòng.", [add(entry("SM-1", null, 120, "Fix lỗi"))]), clarify()]);

  await openChat(page, TODAY);
  await sendChat(page, TEXT);
  // Chưa có ví dụ nào: prompt vẫn có khoá `examples`, rỗng.
  expect(await harness.worklogAiLastExamples(), "lượt đầu: examples rỗng").toEqual([]);

  // Sửa trên bảng: Tham chiếu và Mô tả; Lưu; log lên Jira.
  await expect(entries(page)).toHaveCount(1, T10);
  const row = entries(page).nth(0);
  await expect(row).toHaveAttribute("data-from-ai", "true");
  await row.getByTestId("worklog-board-entry-ref").fill("sao-mai/web#12");
  await row.getByTestId("worklog-board-entry-description").fill("Fix lỗi đăng nhập");
  await saveBoard(page);
  await logToday(page, 1);
  expect((await harness.jiraWrites()).map((w) => w.issueKey), "đã ghi SM-1 lên Jira giả").toEqual(["SM-1"]);

  // Lượt chat sau: đúng một ví dụ (câu chat gốc, bản AI soạn, bản đã log), không ngày/id/model.
  await sendChat(page, "chiều họp");
  const expectedPrompt = [
    promptExample(TEXT, fields("SM-1", null, 120, "Fix lỗi"), fields("SM-1", "sao-mai/web#12", 120, "Fix lỗi đăng nhập")),
  ];
  expect(await harness.worklogAiLastExamples(), "lastExamples sau khi log").toEqual(expectedPrompt);

  // API: một ví dụ, đúng hình dạng DTO.
  const api = await examplesOf(page.request, mainId);
  expect(api).toEqual({
    max: 50,
    perPrompt: 10,
    examples: [
      {
        id: expect.any(Number) as unknown as number,
        createdAt: NOW_ISO,
        createdTime: LOGGED_AT_NOW,
        date: TODAY,
        message: TEXT,
        aiDraft: fields("SM-1", null, 120, "Fix lỗi"),
        logged: fields("SM-1", "sao-mai/web#12", 120, "Fix lỗi đăng nhập"),
        changed: ["workRef", "description"],
        usable: true,
      },
    ],
  });
  const exampleId = api.examples[0]!.id;
  expect(Number.isSafeInteger(exampleId) && exampleId > 0, "id nguyên dương").toBe(true);

  // Trang rule (bộ đang dùng): khối ready, đúng 1 thẻ, ô Tham chiếu và Description đã đổi, Ticket log và Giờ không.
  await openRules(page, RULES_URL, "ready");
  await expectReadyBlock(page, 1);
  await expectCard(cards(page).nth(0), {
    id: exampleId,
    usable: true,
    time: LOGGED_AT_NOW,
    day: "11/12/2026",
    message: TEXT,
    ai: fields("SM-1", null, 120, "Fix lỗi"),
    logged: fields("SM-1", "sao-mai/web#12", 120, "Fix lỗi đăng nhập"),
    changed: ["workRef", "description"],
  });
});

test("AC-2 Sửa bằng chat → ví dụ giữ câu chat gốc và bản AI đầu tiên", async ({ page, context, baseURL, harness }) => {
  const mainId = await readyMai(harness, page, context, baseURL!);
  const FIRST = "họp sprint 1 tiếng";
  await harness.setWorklogAi([
    ops("Mình đã thêm 1 dòng.", [add(entry("SM-1", null, 60, "Họp sprint"))]),
    ops("Mình đã sửa 1 dòng.", [update(1, entry("SM-2", null, 60, "Họp sprint"))]),
    clarify(),
  ]);

  await openChat(page, TODAY);
  await sendChat(page, FIRST);
  await sendChat(page, "họp thì log vào ticket họp");
  expect(await harness.worklogAiLastExamples(), "trước khi log: examples rỗng").toEqual([]);
  await expect(entries(page)).toHaveCount(1, T10);
  await expect(entries(page).nth(0).getByTestId("worklog-board-entry-ticket")).toHaveValue("SM-2");

  // Log nguyên dòng AI đã sửa (không sửa trên bảng).
  await logToday(page, 1);
  expect((await harness.jiraWrites()).map((w) => w.issueKey), "đã ghi SM-2 lên Jira giả").toEqual(["SM-2"]);

  await sendChat(page, "chiều review PR");
  expect(await harness.worklogAiLastExamples(), "lastExamples: câu chat gốc + bản AI đầu tiên").toEqual([
    promptExample(FIRST, fields("SM-1", null, 60, "Họp sprint"), fields("SM-2", null, 60, "Họp sprint")),
  ]);

  const api = await examplesOf(page.request, mainId);
  expect(api.examples).toHaveLength(1);
  const ex = api.examples[0]!;
  expect([ex.message, ex.aiDraft.logTicket, ex.logged.logTicket, ex.changed, ex.usable]).toEqual([FIRST, "SM-1", "SM-2", ["logTicket"], true]);

  await openRules(page, RULES_URL, "ready");
  await expectReadyBlock(page, 1);
  await expectCard(cards(page).nth(0), {
    id: ex.id,
    usable: true,
    time: LOGGED_AT_NOW,
    day: "11/12/2026",
    message: FIRST,
    ai: fields("SM-1", null, 60, "Họp sprint"),
    logged: fields("SM-2", null, 60, "Họp sprint"),
    changed: ["logTicket"],
  });
});

test("AC-3 Không lưu ví dụ khi không có gì để học", async ({ page, context, baseURL, harness }) => {
  const mainId = await readyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([ops("Mình đã thêm 1 dòng.", [add(entry("SM-1", null, 90, "Sửa form đăng nhập"))]), clarify()]);

  await openChat(page, TODAY);
  await sendChat(page, "sáng sửa form đăng nhập 1h30");
  // Dòng mai tự thêm trên bảng (không qua AI).
  await expect(entries(page)).toHaveCount(1, T10);
  await page.getByTestId("worklog-board-add").click();
  await expect(entries(page)).toHaveCount(2);
  const added = entries(page).nth(1);
  await expect(added).toHaveAttribute("data-from-ai", "false");
  await added.getByTestId("worklog-board-entry-ticket").fill("SM-2");
  await added.getByTestId("worklog-board-entry-duration").fill("30m");
  await added.getByTestId("worklog-board-entry-description").fill("Họp daily");
  await saveBoard(page);
  // Log cả hai dòng: dòng AI nguyên văn, dòng gõ tay.
  await logToday(page, 2);
  expect((await harness.jiraWrites()).map((w) => w.issueKey).sort(), "đã ghi cả hai dòng").toEqual(["SM-1", "SM-2"]);

  await sendChat(page, "chiều họp");
  expect(await harness.worklogAiLastExamples(), "không có ví dụ").toEqual([]);
  expect((await examplesOf(page.request, mainId)).examples).toEqual([]);

  await openRules(page, RULES_URL, "empty");
  await expectEmptyBlock(page);
});

test("AC-4 Xem và xoá ví dụ", async ({ page, context, baseURL, harness }) => {
  const mainId = await readyMai(harness, page, context, baseURL!);
  const [oldId, newId] = await harness.seedEditExamples(MAI, [EX_OLD, EX_NEW]);

  // Mới → cũ.
  await openRules(page, RULES_URL, "ready");
  await expectReadyBlock(page, 2);
  await expectCard(cards(page).nth(0), cardFromSeed(newId!, EX_NEW, EX_NEW_TIME, true, EX_NEW_CHANGED));
  await expectCard(cards(page).nth(1), cardFromSeed(oldId!, EX_OLD, EX_OLD_TIME, true, EX_OLD_CHANGED));

  // Xoá ví dụ "mới": không hộp xác nhận; thẻ biến mất, câu trạng thái.
  const deleted = await waitFor(page, "DELETE", exampleUrl(newId!), () =>
    cardOf(page, newId!).getByRole("button", { name: DELETE_LABEL(EX_NEW_TIME), exact: true }).click(),
  );
  expectStatus(deleted, 200, "DELETE /edit-examples/:id");
  expect(deleted.json).toEqual({ deleted: true });
  await expectReadyBlock(page, 1);
  await expect(cardOf(page, newId!)).toHaveCount(0);
  await expect(cardOf(page, oldId!)).toHaveCount(1);
  await expect(page.getByTestId("worklog-examples-status").getByTestId("worklog-examples-deleted")).toHaveText(DELETED(EX_NEW_TIME));

  // Tải lại trang: vẫn chỉ còn "cũ".
  await page.reload();
  await expect(rulesMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expectReadyBlock(page, 1);
  await expectCard(cards(page).nth(0), cardFromSeed(oldId!, EX_OLD, EX_OLD_TIME, true, EX_OLD_CHANGED));
  expect((await examplesOf(page.request, mainId)).examples.map((e) => e.id)).toEqual([oldId]);

  // Lượt chat kế tiếp: đúng ví dụ "cũ". Xoá ví dụ không ghi gì lên Jira.
  await harness.setWorklogAi([clarify()]);
  await openChat(page, TODAY);
  await sendChat(page, "chiều họp");
  expect(await harness.worklogAiLastExamples()).toEqual([promptOf(EX_OLD)]);
  expect(await harness.jiraWorklogWrites(), "xoá ví dụ không ghi Jira").toBe(0);
});

test("AC-5 Ví dụ của phiên bản có ticket/mẫu đã đổi bị loại; đổi instruction thì không", async ({ page, context, baseURL, harness }) => {
  const mainId = await readyMai(harness, page, context, baseURL!);
  const [id] = await harness.seedEditExamples(MAI, [EX_OLD]);

  // Chỉ sửa instruction → phiên bản 2; ví dụ vẫn dùng được (trên trang, ngay sau Lưu).
  await openRules(page, RULES_URL, "ready");
  await expectCard(cards(page).nth(0), cardFromSeed(id!, EX_OLD, EX_OLD_TIME, true, EX_OLD_CHANGED));
  await page.getByTestId("worklog-rules-instruction").fill("Họp: log vào ticket họp.");
  const v2 = await waitFor(page, "PUT", RULES_API, () => page.getByTestId("worklog-rules-save").click());
  expectStatus(v2, 200, "PUT /rules (instruction)");
  await expect(page.getByTestId("worklog-rules-saved")).toHaveText(RULES_SAVED(2), T10);
  await expectReadyBlock(page, 1);
  await expect(cardOf(page, id!)).toHaveAttribute("data-usable", "true");
  expect((await examplesOf(page.request, mainId)).examples.map((e) => e.usable)).toEqual([true]);

  await harness.setWorklogAi([clarify(), clarify()]);
  await openChat(page, TODAY);
  await sendChat(page, "chiều họp");
  expect(await harness.worklogAiLastExamples(), "đổi instruction: ví dụ vẫn vào prompt").toEqual([promptOf(EX_OLD)]);

  // Đổi ticket mặc định của "Sao Mai" → phiên bản 3; ví dụ bị loại, nhãn "Không dùng".
  await openRules(page, RULES_URL, "ready");
  await page.locator('[data-testid="worklog-rules-row"][data-index="0"]').getByTestId("worklog-rules-default-ticket").fill("SM-9");
  const v3 = await waitFor(page, "PUT", RULES_API, () => page.getByTestId("worklog-rules-save").click());
  expectStatus(v3, 200, "PUT /rules (ticket mặc định)");
  await expect(page.getByTestId("worklog-rules-saved")).toHaveText(RULES_SAVED(3), T10);
  await expect(cardOf(page, id!)).toHaveAttribute("data-usable", "false", T10);
  await expectCard(cards(page).nth(0), cardFromSeed(id!, EX_OLD, EX_OLD_TIME, false, EX_OLD_CHANGED));
  expect((await examplesOf(page.request, mainId)).examples.map((e) => e.usable)).toEqual([false]);

  await openChat(page, TODAY);
  await sendChat(page, "chiều review PR");
  expect(await harness.worklogAiLastExamples(), "ticket mặc định đã đổi: ví dụ bị loại").toEqual([]);

  // Tải lại trang rule: ví dụ vẫn còn (chiếm chỗ), vẫn "Không dùng".
  await openRules(page, RULES_URL, "ready");
  await expectReadyBlock(page, 1);
  await expectCard(cards(page).nth(0), cardFromSeed(id!, EX_OLD, EX_OLD_TIME, false, EX_OLD_CHANGED));
});

test("AC-6 Chỉ bộ rule đang dùng, chỉ của chính người dùng", async ({ page, context, baseURL, harness, playwright }) => {
  const mainId = await readyMai(harness, page, context, baseURL!);
  const [id] = await harness.seedEditExamples(MAI, [EX_OLD]);
  const sideId = await seedOtherSet(page.request, SET_SIDE, CORE_RULES);

  // mai chọn "Dùng bộ này" cho "Phụ" rồi gửi một tin: không ví dụ nào (ví dụ thuộc "Chính").
  await openRules(page, setUrl(sideId), "empty");
  const act = await waitFor(page, "PUT", ACTIVE_API, () => page.getByTestId("worklog-rules-set-activate").click());
  expectStatus(act, 200, "PUT /active-rule-set");
  await expect(rulesMain(page)).toHaveAttribute("data-active", "true", T10);
  await expectEmptyBlock(page);

  await harness.setWorklogAi([clarify()]);
  await openChat(page, TODAY);
  await sendChat(page, "chiều họp");
  expect(await harness.worklogAiLastExamples(), "bộ đang dùng là Phụ: không ví dụ").toEqual([]);

  // Trang rule: Phụ trống; Chính vẫn hiện ví dụ (dùng được theo phiên bản mới nhất của Chính).
  await openRules(page, setUrl(sideId), "empty");
  await expectEmptyBlock(page);
  await openRules(page, setUrl(mainId), "ready");
  await expectReadyBlock(page, 1);
  await expectCard(cards(page).nth(0), cardFromSeed(id!, EX_OLD, EX_OLD_TIME, true, EX_OLD_CHANGED));

  // lan (member được cấp tool, có key AI và bộ rule riêng) không đọc, không xoá được ví dụ của mai.
  await createMember(harness, LAN);
  const lanApi = await requestAs(playwright, harness, baseURL!, LAN);
  const maiApi = await requestAs(playwright, harness, baseURL!, MAI);
  try {
    expectStatus(await send(lanApi, "PUT", "/api/account/ai-key", LAN_AI), 200, "seed key AI của lan");
    const lanSet = await seedFirstSet(lanApi, "Của Lan", CORE_RULES);
    expect(lanSet).not.toBe(mainId);

    const get = await send(lanApi, "GET", examplesUrl(mainId));
    expectStatus(get, 404, "lan GET /edit-examples bộ của mai");
    expect(get.json).toEqual({ error: "not_found" });
    expect(get.text).not.toContain(EX_OLD.userText);
    const del = await send(lanApi, "DELETE", exampleUrl(id!));
    expectStatus(del, 404, "lan DELETE ví dụ của mai");
    expect(del.json).toEqual({ error: "not_found" });
    // Bộ của chính lan: không có ví dụ nào (không thấy của mai).
    expect((await examplesOf(lanApi, lanSet)).examples).toEqual([]);

    // Ví dụ của mai vẫn còn.
    expect((await examplesOf(maiApi, mainId)).examples.map((e) => [e.id, e.message])).toEqual([[id, EX_OLD.userText]]);

    // Lượt chat của lan: không ví dụ nào.
    await harness.setWorklogAi([clarify()]);
    const turn = await send(lanApi, "POST", CHAT_MESSAGES_API, { text: "sáng làm việc A 1 tiếng", boardDate: TODAY });
    expectStatus(turn, 200, "lan POST /chat/messages");
    expect(await harness.worklogAiCalls()).toMatchObject({ lastModel: LAN_AI.model });
    expect(await harness.worklogAiLastExamples(), "lượt chat của lan").toEqual([]);
  } finally {
    await lanApi.dispose();
    await maiApi.dispose();
  }
});
