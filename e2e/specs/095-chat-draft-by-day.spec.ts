// @story: 095
import { test, expect, type Harness, type JiraIssueSeed, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Request, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Chat → thao tác trên nháp theo ngày (095): trang `/worklog-assistant/chat?date=` (khung chat + bảng ngày Đã log / Nháp), link
 * "Soạn bằng chat" trên trang Worklog theo ngày (090), API `/api/worklog-assistant/chat`, `/chat/messages`, `/chat/new`, `/drafts`.
 *
 * Mọi trình duyệt của file này ở múi giờ America/Los_Angeles (như 090–094): lúc 2026-12-11T03:00:00Z trình duyệt đang ở 19:00
 * ngày 10/12. Giờ tin chat ("10:00"), "hôm nay" của bảng ngày theo giờ VN của server: trang nào dùng múi giờ trình duyệt sẽ lệch.
 *
 * AI giả qua harness mới `POST|GET /__test__/worklog-assistant/ai` (D-10): `harness.setWorklogAi(steps)` (mỗi lần gọi model lấy một
 * bước), `harness.worklogAiCalls()` (`calls`, `lastModel` = model của key người gửi). Bước AI giả trả ngay, không có chờ thật.
 * Key AI như e2e 073 (admin đặt base URL, người dùng lưu key của mình); Jira như e2e 090; bộ rule như e2e 093/094 — luôn bằng API
 * thật với phiên của chính người dùng. Một lượt chat dùng làm "Given" cũng gửi bằng API thật `POST /chat/messages`.
 *
 * Bảng nháp có nhiều dòng lặp lại (cùng nhãn): mọi locator trong dòng đi qua testid `worklog-board-entry` (strict mode).
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const DAY_URL = "/worklog-assistant/day";
const CHAT_URL = "/worklog-assistant/chat";
const RULES_URL = "/worklog-assistant/rules";
const AI_KEY_URL = "/account/ai-key";
const API = "/api/worklog-assistant";
const CHAT_API = `${API}/chat`;
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const CHAT_NEW_API = `${API}/chat/new`;
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const chatUrl = (date: string) => `${CHAT_URL}?date=${date}`;
const draftsGet = (date: string) => `${DRAFTS_API}?date=${date}`;
const draftsPut = (date: string) => `${DRAFTS_API}/${date}`;

// ---- Dữ liệu giả của spec (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** Đồng hồ server mặc định: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const NOW_ISO = "2026-12-11T03:00:00.000Z";
const TODAY = "2026-12-11";
const YESTERDAY = "2026-12-10";
const TOMORROW = "2026-12-12";
/** AC-9: hơn 7 ngày sau tin cuối (gửi lúc NOW). */
const AFTER_7_DAYS = "2026-12-18T03:00:01Z";

const AI_BASE_URL = "https://litellm.corp-test.local";
const AI_HOST = "litellm.corp-test.local";
/** Key AI giả (không bao giờ là key thật). */
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const AN_AI = { token: "sk-an-0123456789abcdefANKK", model: "claude-an-test" };

/** PAT giả, không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };

/** "Không chứa bí mật": token AI, base URL AI, PAT, định danh Jira. */
const SECRETS = [MAI_AI.token, AN_AI.token, "0123456789abcdef", AI_BASE_URL, AI_HOST, T_MAI, J_MAI.key, J_MAI.name, J_MAI.displayName];
/** Response của các route chat/nháp còn không được chứa địa chỉ Jira (link ticket chỉ có ở `GET /worklogs` của 090). */
const API_SECRETS = [...SECRETS, JIRA_URL, "jira.e2e.test"];

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Jira: một worklog 2h của mai trên SM-7 ngày 11/12. */
const MAI_LOGGED: JiraIssueSeed[] = [
  { key: "SM-7", summary: "Log work Sao Mai", worklogs: [{ id: "20001", author: MAI_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 }] },
];

/** Bộ rule của mai (phiên bản 1): dự án "Sao Mai" kiểu B, ticket log mặc định SM-1, ticket họp SM-2. */
const SAO_MAI_RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  },
];

// ---- Đầu ra AI giả (schema D-4: mọi khoá bắt buộc, giá trị có thể null) ----

interface EntryOut {
  date: string;
  logTicket: string | null;
  workRef: string | null;
  durationMinutes: number | null;
  description: string;
}
const entry = (date: string, logTicket: string | null, workRef: string | null, durationMinutes: number | null, description: string): EntryOut => ({
  date,
  logTicket,
  workRef,
  durationMinutes,
  description,
});
const add = (e: EntryOut) => ({ op: "add", entryId: null, entry: e });
const update = (entryId: number, e: EntryOut) => ({ op: "update", entryId, entry: e });
const del = (entryId: number) => ({ op: "delete", entryId, entry: null });
const ops = (message: string, operations: unknown[]): WorklogAiStep => ({ output: { kind: "operations", message, operations } });
const said = (kind: "clarify" | "off_topic" | "question" | "log_request", message: string): WorklogAiStep => ({ output: { kind, message, operations: [] } });

const OPS_1_MESSAGE = "Mình đã thêm 2 dòng.";
const OPS_1 = ops(OPS_1_MESSAGE, [
  add(entry(TODAY, "SM-1", "sao-mai/web#12", 90, "Sửa form đăng nhập")),
  add(entry(TODAY, "XY-9", null, null, "Review PR")),
]);
const AC1_TEXT = "sáng sửa form đăng nhập sao-mai/web#12 1h30, chiều review PR XY-9";

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const TOPBAR = "Soạn log";
const DAY_CHAT_LINK = "Soạn log";
const NEW_CHAT = "Chat mới";
const CHAT_LOG_LABEL = "Tin chat";
const RULE_LINE = (v: number) => `Theo bộ rule đang dùng, phiên bản ${v}`;
const RULE_LINK = "Xem bộ rule";
const NO_RULES = {
  title: "Chưa có bộ rule log work",
  body: "AI vẫn soạn được nháp nhưng chưa biết dự án nào log vào ticket nào, nên khi log, dòng nào cũng có nhãn Ngoài bộ rule. Bạn vẫn log được.",
  link: "Mở Bộ rule log work",
};
const INTRO = "Kể những việc bạn đã làm, nhiều tin cũng được. AI chuyển thành các dòng nháp log work theo bộ rule đang dùng; bạn sửa tiếp ở bảng bên cạnh. Chưa có gì được ghi lên Jira.";
const META_USER = (hm: string) => `Bạn · ${hm}`;
const META_AI = (hm: string) => `Trợ lý AI · ${hm}`;
const FIXED = {
  off_topic: "Mình chỉ giúp soạn log work từ lời kể của bạn.",
  question: "Mình chưa trả lời được câu này. Mình trả lời được: worklog bạn đã log trên Jira theo ngày, tuần, tháng, ticket hoặc dự án (kèm tổng giờ); ngày thiếu giờ; dự án nào log vào ticket nào và instruction của bộ rule.",
  log_request: "Mình mở hộp xác nhận để bạn kiểm rồi log lên Jira.",
} as const;
const TABLE_COLUMNS = ["Ngày", "Ticket log", "Giờ", "Description", "Trạng thái"];
const STATUS_DRAFT = "Nháp";
const STATUS_DELETED = "Đã xoá";
const MISSING = "Thiếu giờ";
const OUTSIDE = "Ngoài bộ rule";
const FROM_AI = "Từ AI";
const TABLE_TOTAL = (ddmm: string, total: string, logged: string, draft: string) => `Tổng ${ddmm}: ${total} (đã log ${logged} + nháp ${draft})`;
const TABLE_TOTAL_NO_LOGGED = (ddmm: string, draft: string) => `Tổng ${ddmm}: nháp ${draft}, chưa gồm giờ đã log`;
const SNAPSHOT = (hm: string) => `Chụp lúc ${hm}, không tự cập nhật.`;
const TABLE_LABEL = (hm: string) => `Thay đổi nháp lúc ${hm}`;
const OPEN_DRAFT = "Xem nháp hiện tại";
const COMPOSER_LABEL = "Kể việc bạn đã làm";
const SEND = "Gửi";
const COUNT = (n: number) => (n > 2000 ? `${n} / 2000 · quá ${n - 2000}` : `${n} / 2000`);
const NEW_DIALOG = {
  title: "Bắt đầu chat mới?",
  body: "Tin hiện tại sẽ không hiện ở đây nữa và AI quên những gì đã kể trong đó. Nháp các ngày giữ nguyên.",
};
const AI_NOTICE = {
  key_not_set: {
    title: "Chưa có key AI của bạn",
    body: "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI để bắt đầu, hoặc báo admin.",
  },
  key_needs_reentry: { title: "Cần nhập lại key AI", body: "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI để chat tiếp." },
  base_url_not_set: { title: "AI chưa được cài cho app", body: "Admin chưa đặt địa chỉ LiteLLM của app nên chưa chat được. Báo admin." },
  key_rejected: {
    title: "AI từ chối key của bạn",
    body: "Key AI của bạn bị từ chối, có thể đã hết hạn hoặc bị thu hồi. Kiểm tra hoặc thay key ở trang Key AI rồi gửi lại.",
  },
} as const;
const AI_KEY_LINK = "Mở trang Key AI";
const TURN_ERROR = {
  timeout: "AI chưa trả lời trong 60 giây nên chưa đổi gì. Gửi lại, hoặc kể ngắn hơn.",
  rate_limited: "AI đang giới hạn số yêu cầu của key bạn. Đợi ít phút rồi gửi lại.",
  unreachable: "Không kết nối được tới AI. Thử lại sau; nếu vẫn lỗi, báo admin.",
  bad_output: "AI trả kết quả không dùng được nên chưa đổi gì trong nháp. Gửi lại, hoặc nói rõ hơn.",
  future_date: (ddmm: string) => `AI định ghi vào ngày chưa tới (${ddmm}) nên chưa đổi gì. Nói rõ ngày rồi gửi lại.`,
} as const;
const BOARD_TOTAL = (d: string) => `Tổng: ${d}`;
const BOARD_DETAIL = (logged: string, draft: string, missing = 0) =>
  `Đã log ${logged} · Nháp ${draft}${missing > 0 ? ` · ${missing} dòng thiếu giờ chưa tính` : ""}`;
const BOARD_ONLY_DRAFT = "Chỉ gồm nháp, chưa gồm giờ đã log.";
const DRAFT_EMPTY = "Chưa có dòng nháp nào cho ngày này. Kể việc ở khung chat, hoặc bấm Thêm dòng.";
const CONFLICT = {
  title: "Nháp ngày này vừa được lưu ở nơi khác",
  body: (v: number) => `Bản trên app là phiên bản ${v}. Thay đổi ở đây chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.`,
  reload: "Tải bản mới nhất",
};
const ERR_DURATION_CLIENT = "Giờ không đúng dạng: gõ vd 1.5, 1h30 hoặc 45m (1 phút tới 24h).";
const ERR_TICKET = "Ticket không đúng dạng khoá Jira, vd ABC-123.";
const NO_TICKET = "Chưa có ticket";
const JIRA_NOT_CONNECTED = { title: "Chưa kết nối Jira", body: "Kết nối Jira bằng Personal Access Token của chính bạn để xem worklog theo ngày." };
const CONNECT_LINK = "Mở trang Kết nối Jira";

// ---- Dựng trạng thái "Given" (như 073, 090–094) ----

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

/** Admin đặt địa chỉ Jira (088). `adminApi` mang phiên admin. */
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
  expectStatus(await send(api, "PUT", `${API}/connection`, { token }), 200, "seed kết nối Jira");
}
/** Bộ rule đầu tiên của người dùng (093, thân 093), phiên bản 1. */
async function seedRules(api: APIRequestContext) {
  expectStatus(await send(api, "PUT", RULES_API, { baseVersion: null, rows: SAO_MAI_RULES }), 200, "seed bộ rule");
}
/** Một lượt chat thật qua API (dùng làm "Given"); `step` là bước AI giả của lượt đó. */
async function seedTurn(harness: Harness, api: APIRequestContext, text: string, step: WorklogAiStep, boardDate = TODAY): Promise<Body> {
  await harness.setWorklogAi([step]);
  const body = await send(api, "POST", CHAT_MESSAGES_API, { text, boardDate });
  expectStatus(body, 200, `seed lượt chat "${text}"`);
  return body;
}

/**
 * Given chung: đồng hồ NOW; admin (phiên của `page`) đặt địa chỉ Jira và (tuỳ chọn) base URL AI; bảng `myself` của T_MAI;
 * member mai, an (chỉ Worklog Assistant), khach (chỉ translator). `page` vẫn mang phiên admin.
 */
async function standard(harness: Harness, page: Page, opts: { aiBaseUrl?: boolean } = {}) {
  await harness.setClock(NOW);
  await seedJiraUrl(page.request);
  if (opts.aiBaseUrl !== false) await seedAiBaseUrl(page.request);
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
}
/** `page` chuyển sang mai; mai có key AI, Jira kết nối (SM-7 2h ngày 11/12), bộ rule phiên bản 1. */
async function asReadyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await actAs(harness, context, baseURL, MAI);
  await seedUserAiKey(page.request, MAI_AI);
  await connectJira(page.request, T_MAI);
  await harness.setJiraWorklogs({ token: T_MAI, issues: MAI_LOGGED });
  await seedRules(page.request);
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
const dto = (
  id: number,
  date: string,
  logTicket: string | null,
  workRef: string | null,
  durationMinutes: number | null,
  description: string,
  ticketSource: DraftEntryDto["ticketSource"],
  fromAi: boolean,
): DraftEntryDto => ({ id, date, logTicket, workRef, durationMinutes, description, ticketSource, fromAi });
/** Hai dòng của AC-1 (entryId 1, 2). */
const AC1_ENTRIES = [
  dto(1, TODAY, "SM-1", "sao-mai/web#12", 90, "Sửa form đăng nhập", "rules", true),
  dto(2, TODAY, "XY-9", null, null, "Review PR", "user", true),
];

/** `GET /drafts?date=` 200: no-store, không có `aiOrigin`. */
async function draftsOf(api: APIRequestContext, date: string): Promise<DraftDayDto> {
  const res = await api.get(draftsGet(date));
  const body = await bodyOf(res);
  expectStatus(body, 200, `GET ${draftsGet(date)}`);
  expect(res.headers()["cache-control"], `GET ${draftsGet(date)}`).toContain("no-store");
  expect(body.text, "DraftEntryDto không có aiOrigin").not.toContain("aiOrigin");
  return body.json as DraftDayDto;
}
async function expectDrafts(api: APIRequestContext, date: string, version: number, entries: DraftEntryDto[]) {
  expect(await draftsOf(api, date)).toEqual({ date, today: TODAY, version, entries });
}
async function expectDraftVersion(api: APIRequestContext, date: string, version: number) {
  expect((await draftsOf(api, date)).version, `phiên bản nháp ${date}`).toBe(version);
}
/** `GET /chat` 200 (no-store). */
async function chatOf(api: APIRequestContext): Promise<{ ai: string; ruleSet: unknown; messages: Array<Record<string, unknown>> }> {
  const res = await api.get(CHAT_API);
  const body = await bodyOf(res);
  expectStatus(body, 200, `GET ${CHAT_API}`);
  expect(res.headers()["cache-control"], `GET ${CHAT_API}`).toContain("no-store");
  return body.json as { ai: string; ruleSet: unknown; messages: Array<Record<string, unknown>> };
}
function expectNoSecrets(text: string, label: string, secrets: string[] = API_SECRETS) {
  for (const s of secrets) expect(text, `${label} chứa ${s}`).not.toContain(s);
}

// ---- Tương tác như người dùng ----

const pathOf = (url: string) => new URL(url).pathname;
const isApi = (method: string, path: string) => (r: Response) => r.request().method() === method && pathOf(r.url()) === path;
/** Chạy `action` và trả response `method path` mà trang gửi do nó. */
async function waitFor(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<{ body: Body; sent: unknown }> {
  const resP = page.waitForResponse(isApi(method, path), T10);
  await action();
  const res = await resP;
  const raw = res.request().postData();
  return { body: await bodyOf(res), sent: raw ? JSON.parse(raw) : undefined };
}
/** Ghi lại mọi request ghi (không phải GET) tới API chat/nháp mà trang gửi. */
function recordWrites(page: Page): Request[] {
  const writes: Request[] = [];
  page.on("request", (r) => {
    const p = pathOf(r.url());
    if (r.method() !== "GET" && (p.startsWith(DRAFTS_API) || p.startsWith(CHAT_API))) writes.push(r);
  });
  return writes;
}

const chatMain = (page: Page) => page.getByTestId("worklog-chat");
const messagesOf = (page: Page) => page.getByTestId("worklog-chat-message");
const assistantMessages = (page: Page) => page.locator('[data-testid="worklog-chat-message"][data-role="assistant"]');
const chatInput = (page: Page) => page.getByTestId("worklog-chat-input");
const sendBtn = (page: Page) => page.getByTestId("worklog-chat-send");
const board = (page: Page) => page.getByTestId("worklog-board");
const entries = (page: Page) => page.getByTestId("worklog-board-entry");
const entryAt = (page: Page, i: number) => entries(page).nth(i);
const boardTotal = (page: Page) => page.getByTestId("worklog-board-total");

/** Mở trang chat (có hoặc không có `?date=`) và chờ khung chat + bảng nháp tải xong. */
async function openChat(page: Page, date?: string) {
  await page.goto(date ? chatUrl(date) : CHAT_URL);
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-date", date ?? TODAY, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
/** Gõ `text` vào ô soạn rồi gửi (bấm "Gửi" hoặc Enter); trả response `POST /chat/messages`. */
async function sendChat(page: Page, text: string, how: "click" | "enter" = "click"): Promise<Body> {
  await chatInput(page).fill(text);
  await expect(sendBtn(page)).toBeEnabled();
  const { body } = await waitFor(page, "POST", CHAT_MESSAGES_API, () => (how === "click" ? sendBtn(page).click() : chatInput(page).press("Enter")));
  return body;
}
/** Bấm "Gửi" lại với chữ đang giữ trong ô soạn. */
async function resend(page: Page): Promise<Body> {
  await expect(sendBtn(page)).toBeEnabled(T10);
  return (await waitFor(page, "POST", CHAT_MESSAGES_API, () => sendBtn(page).click())).body;
}
/** Lỗi lượt: đúng mã + câu, chữ vẫn trong ô soạn, khung chat có đúng `messageCount` tin. */
async function expectTurnError(page: Page, want: { error: string; reason?: string; text: string; input: string; messageCount: number }) {
  const err = page.getByTestId("worklog-chat-error");
  await expect(err).toBeVisible(T10);
  await expect(err).toHaveAttribute("data-error", want.error);
  if (want.reason) await expect(err).toHaveAttribute("data-reason", want.reason);
  else await expect(err).not.toHaveAttribute("data-reason", /.+/);
  await expect(err).toContainText(want.text);
  await expect(chatInput(page)).toHaveValue(want.input);
  await expect(messagesOf(page)).toHaveCount(want.messageCount);
}
async function expectMessage(msg: Locator, want: { role: "user" | "assistant"; kind?: string; meta: string; text: string }) {
  await expect(msg).toHaveAttribute("data-role", want.role);
  if (want.kind) await expect(msg).toHaveAttribute("data-kind", want.kind);
  await expect(msg).toHaveAttribute("data-message-id", /^\d+$/);
  await expect(msg).toContainText(want.meta);
  await expect(msg).toContainText(want.text);
}
interface TableRowWant {
  change: "added" | "updated" | "deleted";
  entryId: number;
  ticketSource?: "rules" | "user" | "outside";
  status: string;
  cells: string[];
}
async function expectTableRow(table: Locator, want: TableRowWant) {
  const row = table.locator(`[data-testid="worklog-chat-table-row"][data-entry-id="${want.entryId}"]`);
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute("data-change", want.change);
  if (want.ticketSource) await expect(row).toHaveAttribute("data-ticket-source", want.ticketSource);
  else await expect(row).not.toHaveAttribute("data-ticket-source", /.+/);
  await expect(row.getByTestId("worklog-chat-table-status")).toHaveText(want.status);
  for (const c of want.cells) await expect(row, `ô "${c}"`).toContainText(c);
}
async function expectTableTotal(table: Locator, want: { date: string; draftMinutes: number; loggedSeconds: number | null; text: string }) {
  const total = table.locator(`[data-testid="worklog-chat-table-total"][data-date="${want.date}"]`);
  await expect(total).toHaveCount(1);
  await expect(total).toHaveAttribute("data-draft-minutes", String(want.draftMinutes));
  if (want.loggedSeconds === null) await expect(total).not.toHaveAttribute("data-logged-seconds", /.*/);
  else await expect(total).toHaveAttribute("data-logged-seconds", String(want.loggedSeconds));
  await expect(total).toContainText(want.text);
}
/** Tổng của bảng ngày (đã log + nháp, do code tính). `loggedSeconds` null = chưa đọc được đã log. */
async function expectBoardTotal(page: Page, want: { text: string; loggedSeconds: number | null; draftMinutes: number; detail: string }) {
  await expect(boardTotal(page)).toHaveAttribute("data-draft-minutes", String(want.draftMinutes), T10);
  if (want.loggedSeconds === null) await expect(boardTotal(page)).not.toHaveAttribute("data-logged-seconds", /.*/);
  else await expect(boardTotal(page)).toHaveAttribute("data-logged-seconds", String(want.loggedSeconds), T10);
  await expect(boardTotal(page)).toContainText(BOARD_TOTAL(want.text));
  await expect(page.getByTestId("worklog-board-total-detail")).toContainText(want.detail);
}
interface EntryWant {
  id: string;
  ticket: string;
  duration: string;
  description: string;
  ticketSource: "rules" | "user" | "outside" | null;
  fromAi: boolean;
}
async function expectEntry(page: Page, i: number, want: EntryWant) {
  const e = entryAt(page, i);
  await expect(e, `dòng nháp ${i + 1}`).toHaveAttribute("data-entry-id", want.id);
  await expect(e).toHaveAttribute("data-from-ai", String(want.fromAi));
  if (want.ticketSource) await expect(e).toHaveAttribute("data-ticket-source", want.ticketSource);
  else await expect(e).not.toHaveAttribute("data-ticket-source", /.+/);
  await expect(e).toHaveAttribute("role", "group");
  await expect(e).toHaveAccessibleName(new RegExp(`^Dòng ${i + 1}`));
  // 201 AC-10: dạng đọc, không có ô nhập.
  await expect(e).toHaveAttribute("data-mode", "read");
  if (want.ticket === "") await expect(e.getByTestId("worklog-board-entry-missing-ticket")).toContainText(NO_TICKET);
  else {
    await expect(e.getByTestId("worklog-board-entry-ticket-text")).toHaveText(want.ticket);
    await expect(e.getByTestId("worklog-board-entry-missing-ticket")).toHaveCount(0);
  }
  // 192 AC-28: không còn ô Tham chiếu, cũng không nhắc tham chiếu.
  await expect(e).not.toContainText("Description chưa có");
  if (want.duration !== "") await expect(e.getByTestId("worklog-board-entry-duration-text")).toHaveText(want.duration);
  await expect(e.getByTestId("worklog-board-entry-description-text")).toHaveText(want.description);
  if (want.duration === "") await expect(e.getByTestId("worklog-board-entry-missing-duration")).toHaveText(MISSING);
  else await expect(e.getByTestId("worklog-board-entry-missing-duration")).toHaveCount(0);
  if (want.ticketSource === "outside") await expect(e.getByTestId("worklog-board-entry-outside")).toHaveText(OUTSIDE);
  else await expect(e.getByTestId("worklog-board-entry-outside")).toHaveCount(0);
  if (want.fromAi) await expect(e).toContainText(FROM_AI);
}
const AC1_BOARD: EntryWant[] = [
  { id: "1", ticket: "SM-1", duration: "1h 30m", description: "Sửa form đăng nhập", ticketSource: "rules", fromAi: true },
  { id: "2", ticket: "XY-9", duration: "", description: "Review PR", ticketSource: "user", fromAi: true },
];
async function expectBoardEntries(page: Page, want: EntryWant[]) {
  await expect(entries(page)).toHaveCount(want.length, T10);
  for (const [i, w] of want.entries()) await expectEntry(page, i, w);
}
/** 201 (D-7): dòng nháp mặc định ở dạng đọc; bấm bút thì mới có ô. Dòng đang mở thì thôi (bấm bút lần nữa là đóng). */
async function openRow(row: Locator) {
  if ((await row.getAttribute("data-mode")) !== "edit") await row.getByTestId("worklog-board-entry-edit").click();
  await expect(row).toHaveAttribute("data-mode", "edit");
}
/** Bấm "Xong" nếu đang có dòng mở (mỗi lúc nhiều nhất một). */
async function closeRows(page: Page) {
  const done = page.getByTestId("worklog-board-entry-done");
  if ((await done.count()) > 0) await done.click();
  await expect(done).toHaveCount(0);
}
/** 201 (D-8): nháp tự lưu, không còn nút Lưu. */
const saveState = (page: Page) => page.getByTestId("worklog-board-save-state");
async function expectSaved(page: Page) {
  await expect(saveState(page)).toHaveAttribute("data-state", "saved", T10);
}
/** Notice key AI phía trên ô soạn. */
async function expectAiNotice(page: Page, reason: keyof typeof AI_NOTICE, withKeyLink: boolean) {
  const notice = page.getByTestId("worklog-chat-ai-notice");
  await expect(notice).toBeVisible(T10);
  await expect(notice).toHaveAttribute("data-reason", reason);
  await expect(notice).toContainText(AI_NOTICE[reason].title);
  await expect(notice).toContainText(AI_NOTICE[reason].body);
  const link = page.getByTestId("worklog-chat-ai-key-link");
  if (withKeyLink) {
    await expect(link).toHaveText(AI_KEY_LINK);
    await expect(link).toHaveAttribute("href", AI_KEY_URL);
  } else {
    await expect(link).toHaveCount(0);
  }
}
/** HTML của trang không chứa bí mật (kể cả thuộc tính `value` của ô nhập). Địa chỉ Jira được phép trong link ticket của khối Đã log. */
async function expectNoSecretsInHtml(page: Page, label: string) {
  expectNoSecrets(await page.content(), `HTML ${label}`, SECRETS);
}

// ---------------------------------------------------------------------------

test("AC-1 Kể việc → AI thêm dòng nháp, bảng ngày và tổng cập nhật", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await harness.setWorklogAi([OPS_1]);
  const myselfBefore = await harness.jiraMyselfCalls();

  // Trang Worklog theo ngày: link "Soạn log" trong thanh ngày.
  await page.goto(DAY_URL);
  await expect(page.getByTestId("worklog-day")).toHaveAttribute("data-state", "ready", T10);
  const link = page.getByTestId("worklog-day-bar").getByTestId("worklog-day-chat-link");
  await expect(link).toHaveText(DAY_CHAT_LINK);
  await expect(link).toHaveAttribute("href", chatUrl(TODAY));
  await link.click();

  await expect(page).toHaveURL(/\/worklog-assistant\/chat\?date=2026-12-11$/, T10);
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(chatMain(page)).toHaveAttribute("data-date", TODAY);
  await expect(page.getByText(TOPBAR, { exact: true }).first()).toBeVisible();
  // Không mục sidebar mới; "Worklog theo ngày" sáng ở trang này.
  await expect(page.getByTestId("nav-worklog-day")).toHaveAttribute("aria-current", "page");
  const navIds = () =>
    page
      .getByTestId("app-sidebar")
      .locator('[data-testid^="nav-worklog-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  await expect.poll(navIds, T10).toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules"]);

  // Dòng bộ rule đang dùng.
  const ruleLine = page.getByTestId("worklog-chat-rule-set");
  await expect(ruleLine).toHaveAttribute("data-version", "1");
  await expect(ruleLine).toContainText(RULE_LINE(1));
  await expect(ruleLine.getByRole("link", { name: RULE_LINK })).toHaveAttribute("href", RULES_URL);
  await expect(page.getByTestId("worklog-chat-no-rules")).toHaveCount(0);

  // Chưa có tin: khối giới thiệu, "Chat mới" vô hiệu.
  await expect(page.getByRole("log", { name: CHAT_LOG_LABEL })).toBeVisible();
  await expect(page.getByTestId("worklog-chat-empty")).toContainText(INTRO);
  await expect(messagesOf(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-chat-new")).toHaveText(NEW_CHAT);
  await expect(page.getByTestId("worklog-chat-new")).toBeDisabled();
  await expect(page.getByLabel(COMPOSER_LABEL)).toBeVisible();
  await expect(sendBtn(page)).toHaveText(SEND);

  // Bảng ngày: Đã log SM-7 2h (link Jira), nháp trống, tổng 2h.
  await expect(board(page)).toHaveAttribute("data-date", TODAY);
  await expect(page.getByTestId("worklog-board-next")).toBeDisabled();
  const logged = page.getByTestId("worklog-board-logged-row");
  await expect(logged).toHaveCount(1, T10);
  await expect(logged).toContainText("09:00");
  await expect(logged).toContainText("SM-7");
  await expect(logged).toContainText("2h");
  const jiraLink = logged.getByRole("link");
  await expect(jiraLink).toHaveAttribute("href", `${JIRA_URL}/browse/SM-7`);
  await expect(jiraLink).toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("worklog-board-draft-empty")).toHaveText(DRAFT_EMPTY);
  await expect(entries(page)).toHaveCount(0);
  await expectBoardTotal(page, { text: "2h", loggedSeconds: 7200, draftMinutes: 0, detail: BOARD_DETAIL("2h", "0h") });

  // Gửi tin.
  const readsBefore = await harness.jiraWorklogReads();
  const res = await sendChat(page, AC1_TEXT);
  expectStatus(res, 200, "POST /chat/messages");
  expectNoSecrets(res.text, "POST /chat/messages");
  expect(res.text).not.toContain("aiOrigin");
  const out = res.json as { messages: Array<Record<string, unknown>>; focusDate: unknown; changedDates: unknown };
  expect(out.focusDate).toBe(TODAY);
  expect(out.changedDates).toEqual([TODAY]);
  expect(out.messages).toHaveLength(2);
  expect(out.messages[0]).toMatchObject({ role: "user", text: AC1_TEXT, createdTime: "10:00" });
  expect(out.messages[1]).toMatchObject({ role: "assistant", text: OPS_1_MESSAGE, createdTime: "10:00", kind: "operations", focusDate: TODAY });
  expect(new Date(String(out.messages[0]!.createdAt)).toISOString()).toBe(NOW_ISO);

  // Khung chat: tin của mai + tin AI kèm bảng trong chat.
  await expect(chatInput(page)).toHaveValue("");
  await expect(messagesOf(page)).toHaveCount(2, T10);
  await expect(page.getByTestId("worklog-chat-empty")).toHaveCount(0);
  await expectMessage(messagesOf(page).nth(0), { role: "user", meta: META_USER("10:00"), text: AC1_TEXT });
  const ai = messagesOf(page).nth(1);
  await expectMessage(ai, { role: "assistant", kind: "operations", meta: META_AI("10:00"), text: OPS_1_MESSAGE });
  const table = ai.getByTestId("worklog-chat-table");
  await expect(table).toBeVisible();
  await expect(ai.getByRole("table", { name: TABLE_LABEL("10:00") })).toBeVisible();
  expect((await ai.getByRole("columnheader").allTextContents()).map((t) => t.trim())).toEqual(TABLE_COLUMNS);
  await expect(table.getByTestId("worklog-chat-table-row")).toHaveCount(2);
  await expectTableRow(table, { change: "added", entryId: 1, ticketSource: "rules", status: STATUS_DRAFT, cells: ["11/12", "SM-1", "1h 30m", "Sửa form đăng nhập"] });
  await expectTableRow(table, { change: "added", entryId: 2, ticketSource: "user", status: STATUS_DRAFT, cells: ["11/12", "XY-9", MISSING, "Review PR"] });
  await expectTableTotal(table, { date: TODAY, draftMinutes: 90, loggedSeconds: 7200, text: TABLE_TOTAL("11/12", "3h 30m", "2h", "1h 30m") });
  await expect(ai).toContainText(SNAPSHOT("10:00"));
  const openDraft = ai.getByTestId("worklog-chat-table-open-draft");
  await expect(openDraft).toHaveText(OPEN_DRAFT);
  await expect(openDraft).toHaveAttribute("href", chatUrl(TODAY));
  await expect(page.getByTestId("worklog-chat-new")).toBeEnabled();

  // Bảng Nháp: 2 dòng theo thứ tự; tổng 3h 30m (dòng thiếu giờ không cộng).
  await expectBoardEntries(page, AC1_BOARD);
  await expect(page.getByTestId("worklog-board-draft-empty")).toHaveCount(0);
  await expectBoardTotal(page, { text: "3h 30m", loggedSeconds: 7200, draftMinutes: 90, detail: BOARD_DETAIL("2h", "1h 30m", 1) });

  // AI giả gọi đúng một lần, bằng key của chính mai.
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: MAI_AI.model });
  // API: nháp phiên bản 1, không aiOrigin.
  await expectDrafts(page.request, TODAY, 1, AC1_ENTRIES);
  const chat = await chatOf(page.request);
  expect(chat.ai).toBe("ready");
  expect(chat.ruleSet).toEqual({ ruleSetId: 1, version: 1 });
  expect(chat.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  // Jira: lượt chat đọc worklog của ngày đang xem đúng một lần; không gọi gì khác (không ghi).
  expect(await harness.jiraWorklogReads()).toBe(readsBefore + 1);
  expect(await harness.jiraCalls()).toBe(0);
  expect(await harness.jiraMyselfCalls()).toBe(myselfBefore);
  await expectNoSecretsInHtml(page, "trang chat");
});

test("AC-2 Ticket ngoài bộ rule bị đánh dấu; bảng nhảy tới ngày AI vừa chạm", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);
  await openChat(page, TODAY);
  await expect(messagesOf(page)).toHaveCount(2, T10);
  await expectBoardEntries(page, AC1_BOARD);

  await harness.setWorklogAi([ops("Mình đã thêm 1 dòng cho hôm qua.", [add(entry(YESTERDAY, "QQ-5", null, 60, "Họp khách hàng"))])]);
  const res = await sendChat(page, "hôm qua họp khách 1h");
  expectStatus(res, 200, "POST /chat/messages");
  expect(res.json).toMatchObject({ focusDate: YESTERDAY, changedDates: [YESTERDAY] });

  // Bảng ngày nhảy tới 10/12.
  await expect(page).toHaveURL(/\/worklog-assistant\/chat\?date=2026-12-10$/, T10);
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  await expect(chatMain(page)).toHaveAttribute("data-date", YESTERDAY);
  await expectBoardEntries(page, [{ id: "3", ticket: "QQ-5", duration: "1h", description: "Họp khách hàng", ticketSource: "outside", fromAi: true }]);
  await expect(boardTotal(page)).toHaveAttribute("data-draft-minutes", "60");

  // Bảng trong chat của tin AI mới: dòng 10/12 ngoài bộ rule, Tổng 10/12 chưa gồm giờ đã log.
  await expect(messagesOf(page)).toHaveCount(4, T10);
  const ai = messagesOf(page).nth(3);
  await expect(ai).toHaveAttribute("data-kind", "operations");
  const table = ai.getByTestId("worklog-chat-table");
  await expect(table.getByTestId("worklog-chat-table-row")).toHaveCount(1);
  await expectTableRow(table, { change: "added", entryId: 3, ticketSource: "outside", status: STATUS_DRAFT, cells: ["10/12", "QQ-5", OUTSIDE, "1h", "Họp khách hàng"] });
  await expectTableTotal(table, { date: YESTERDAY, draftMinutes: 60, loggedSeconds: null, text: TABLE_TOTAL_NO_LOGGED("10/12", "1h") });
  await expect(ai.getByTestId("worklog-chat-table-open-draft")).toHaveAttribute("href", chatUrl(YESTERDAY));
  // Bảng trong chat của tin cũ vẫn là ảnh chụp ngày 11/12.
  await expectTableTotal(messagesOf(page).nth(1).getByTestId("worklog-chat-table"), {
    date: TODAY,
    draftMinutes: 90,
    loggedSeconds: 7200,
    text: TABLE_TOTAL("11/12", "3h 30m", "2h", "1h 30m"),
  });

  // Nháp 11/12 không đổi; nháp 10/12 phiên bản 1.
  await expectDrafts(page.request, TODAY, 1, AC1_ENTRIES);
  await expectDrafts(page.request, YESTERDAY, 1, [dto(3, YESTERDAY, "QQ-5", null, 60, "Họp khách hàng", "outside", true)]);
});

test("AC-3 Sửa và xoá bằng chat", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);
  await expectDrafts(page.request, TODAY, 1, AC1_ENTRIES);
  await openChat(page, TODAY);
  await expectBoardEntries(page, AC1_BOARD);

  await harness.setWorklogAi([ops("Mình đã sửa 1 dòng và xoá 1 dòng.", [update(2, entry(TODAY, "XY-9", null, 30, "Review PR đăng nhập")), del(1)])]);
  const res = await sendChat(page, "review PR mất 30 phút, bỏ dòng sửa form");
  expectStatus(res, 200, "POST /chat/messages");
  expect(res.json).toMatchObject({ focusDate: TODAY, changedDates: [TODAY] });
  await expect(page).toHaveURL(/\/worklog-assistant\/chat\?date=2026-12-11$/);

  // Bảng trong chat: dòng "updated" (Nháp) và dòng "deleted" (Đã xoá).
  await expect(messagesOf(page)).toHaveCount(4, T10);
  const table = messagesOf(page).nth(3).getByTestId("worklog-chat-table");
  await expect(table.getByTestId("worklog-chat-table-row")).toHaveCount(2);
  await expectTableRow(table, { change: "updated", entryId: 2, status: STATUS_DRAFT, cells: ["11/12", "XY-9", "30m", "Review PR đăng nhập"], ticketSource: "user" });
  await expectTableRow(table, { change: "deleted", entryId: 1, status: STATUS_DELETED, cells: ["11/12", "SM-1"], ticketSource: "rules" });
  await expectTableTotal(table, { date: TODAY, draftMinutes: 30, loggedSeconds: 7200, text: TABLE_TOTAL("11/12", "2h 30m", "2h", "30m") });

  // Bảng Nháp còn 1 dòng XY-9 30 phút; tổng 2h 30m; phiên bản 2.
  await expectBoardEntries(page, [{ id: "2", ticket: "XY-9", duration: "30m", description: "Review PR đăng nhập", ticketSource: "user", fromAi: true }]);
  await expectBoardTotal(page, { text: "2h 30m", loggedSeconds: 7200, draftMinutes: 30, detail: BOARD_DETAIL("2h", "30m") });
  await expectDrafts(page.request, TODAY, 2, [dto(2, TODAY, "XY-9", null, 30, "Review PR đăng nhập", "user", true)]);
  expect((await harness.worklogAiCalls()).calls).toBe(2);
});

test("AC-4 Hỏi lại, lạc đề, câu hỏi, \"log đi\": không đổi nháp", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);
  await openChat(page, TODAY);
  await expect(messagesOf(page)).toHaveCount(2, T10);

  const CLARIFY = "Bạn làm việc này mấy giờ?";
  // Chữ của AI cho ba kind cuối không bao giờ hiện (code dùng câu cố định).
  const AI_X = "chuoi-ai-lac-de-QX";
  const AI_Y = "chuoi-ai-cau-hoi-QY";
  const AI_Z = "chuoi-ai-log-di-QZ";
  await harness.setWorklogAi([said("clarify", CLARIFY), said("off_topic", AI_X), said("question", AI_Y), said("log_request", AI_Z)]);
  const writes = recordWrites(page);

  // Shift+Enter xuống dòng, không gửi.
  await chatInput(page).fill("sửa form");
  await chatInput(page).press("Shift+Enter");
  await expect(chatInput(page)).toHaveValue(/sửa form\n/);
  expect(writes, "Shift+Enter không gửi").toHaveLength(0);

  const sends: Array<{ text: string; kind: string; shown: string; how: "click" | "enter" }> = [
    { text: "sửa form đăng nhập", kind: "clarify", shown: CLARIFY, how: "enter" },
    { text: "hôm nay trời đẹp nhỉ", kind: "off_topic", shown: FIXED.off_topic, how: "click" },
    { text: "tuần này tôi log bao nhiêu giờ?", kind: "question", shown: FIXED.question, how: "click" },
    { text: "log đi", kind: "log_request", shown: FIXED.log_request, how: "click" },
  ];
  for (const [i, s] of sends.entries()) {
    const res = await sendChat(page, s.text, s.how);
    expectStatus(res, 200, `POST /chat/messages (${s.kind})`);
    expect(res.json).toMatchObject({ focusDate: null, changedDates: [] });
    await expect(chatInput(page)).toHaveValue("");
    await expect(messagesOf(page)).toHaveCount(4 + 2 * i, T10);
    const ai = messagesOf(page).nth(3 + 2 * i);
    await expectMessage(messagesOf(page).nth(2 + 2 * i), { role: "user", meta: META_USER("10:00"), text: s.text });
    await expectMessage(ai, { role: "assistant", kind: s.kind, meta: META_AI("10:00"), text: s.shown });
    await expect(ai.getByTestId("worklog-chat-table")).toHaveCount(0);
  }
  for (const hidden of [AI_X, AI_Y, AI_Z]) await expect(page.getByText(hidden)).toHaveCount(0);
  expectNoSecrets(JSON.stringify((await chatOf(page.request)).messages), "GET /chat", [AI_X, AI_Y, AI_Z]);

  // Chỉ tin AI của lượt Given có bảng; nháp vẫn phiên bản 1.
  await expect(page.getByTestId("worklog-chat-table")).toHaveCount(1);
  await expect(assistantMessages(page)).toHaveCount(5);
  await expectBoardEntries(page, AC1_BOARD);
  await expectDrafts(page.request, TODAY, 1, AC1_ENTRIES);
  expect((await harness.worklogAiCalls()).calls).toBe(5);
});

test("AC-5 Code chặn kết quả AI không dùng được", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);
  await openChat(page, TODAY);
  await expect(messagesOf(page)).toHaveCount(2, T10);

  // Ngày tương lai.
  await harness.setWorklogAi([ops("Mình đã thêm 1 dòng.", [add(entry(TOMORROW, "SM-1", null, 60, "Việc ngày mai"))])]);
  const TEXT = "mai làm tiếp form đăng nhập 1h";
  const future = await sendChat(page, TEXT);
  expectStatus(future, 422, "future_date");
  expect(future.json).toEqual({ error: "future_date", dates: [TOMORROW] });
  await expectTurnError(page, { error: "future_date", text: TURN_ERROR.future_date("12/12"), input: TEXT, messageCount: 2 });
  await expectDrafts(page.request, TODAY, 1, AC1_ENTRIES);
  await expectBoardEntries(page, AC1_BOARD);

  // Ba đầu ra không dùng được: entryId lạ, thời lượng 0, thiếu operations → bỏ cả lượt (bad_output).
  await harness.setWorklogAi([
    ops("Mình đã sửa.", [update(99, entry(TODAY, "SM-1", null, 30, "Không có dòng này"))]),
    ops("Mình đã thêm.", [add(entry(TODAY, "SM-1", null, 0, "Không giờ"))]),
    { output: { kind: "operations" } },
  ]);
  for (const label of ["entryId 99", "durationMinutes 0", "thiếu operations"]) {
    const res = await resend(page);
    expectStatus(res, 502, label);
    expect(res.json, label).toEqual({ error: "ai_failed", reason: "bad_output" });
    await expectTurnError(page, { error: "ai_failed", reason: "bad_output", text: TURN_ERROR.bad_output, input: TEXT, messageCount: 2 });
  }
  await expectDrafts(page.request, TODAY, 1, AC1_ENTRIES);
  expect((await harness.worklogAiCalls()).calls).toBe(5);

  // Quá 2000 ký tự: bộ đếm báo quá, "Gửi" vô hiệu; API 400 message_too_long, không gọi AI.
  const count = page.getByTestId("worklog-chat-count");
  await chatInput(page).fill("a".repeat(2000));
  await expect(count).toHaveText(COUNT(2000));
  await expect(count).toHaveAttribute("data-count", "2000");
  await expect(count).not.toHaveAttribute("data-over", "true");
  await expect(sendBtn(page)).toBeEnabled();
  await chatInput(page).fill("a".repeat(2001));
  await expect(count).toHaveText(COUNT(2001));
  await expect(count).toHaveAttribute("data-count", "2001");
  await expect(count).toHaveAttribute("data-over", "true");
  await expect(sendBtn(page)).toBeDisabled();
  const tooLong = await send(page.request, "POST", CHAT_MESSAGES_API, { text: "a".repeat(2001), boardDate: TODAY });
  expectStatus(tooLong, 400, "message_too_long");
  expect(tooLong.json).toEqual({ error: "message_too_long", max: 2000 });
  expect((await harness.worklogAiCalls()).calls).toBe(5);
  await expectDraftVersion(page.request, TODAY, 1);
  expect((await chatOf(page.request)).messages).toHaveLength(2);
});

test("AC-6 Thiếu key AI hoặc AI lỗi (quy ước 073 D-10)", async ({ page, context, baseURL, harness }) => {
  // Admin chưa đặt base URL AI; mai vẫn lưu được key (073).
  await standard(harness, page, { aiBaseUrl: false });
  await actAs(harness, context, baseURL!, MAI);
  await seedUserAiKey(page.request, MAI_AI);

  await openChat(page);
  await expectAiNotice(page, "base_url_not_set", false);
  await expect(chatInput(page)).toBeDisabled();
  await expect(sendBtn(page)).toBeDisabled();
  expect((await chatOf(page.request)).ai).toBe("base_url_not_set");
  const noBase = await send(page.request, "POST", CHAT_MESSAGES_API, { text: "sửa form 1h", boardDate: TODAY });
  expectStatus(noBase, 409, "ai_unavailable base_url_not_set");
  expect(noBase.json).toEqual({ error: "ai_unavailable", reason: "base_url_not_set" });
  await expectNoSecretsInHtml(page, "base_url_not_set");

  // Admin đặt base URL; an chưa lưu key AI.
  await actAs(harness, context, baseURL!, "fake-user");
  await seedAiBaseUrl(page.request);
  await actAs(harness, context, baseURL!, AN);
  await openChat(page);
  await expectAiNotice(page, "key_not_set", true);
  await expect(chatInput(page)).toBeDisabled();
  await expect(sendBtn(page)).toBeDisabled();
  const noKey = await send(page.request, "POST", CHAT_MESSAGES_API, { text: "sửa form 1h", boardDate: TODAY });
  expectStatus(noKey, 409, "ai_unavailable key_not_set");
  expect(noKey.json).toEqual({ error: "ai_unavailable", reason: "key_not_set" });
  expect((await harness.worklogAiCalls()).calls).toBe(0);

  // mai có key: bốn lỗi AI liên tiếp.
  await actAs(harness, context, baseURL!, MAI);
  await harness.setWorklogAi([{ fail: "key_rejected" }, { fail: "timeout" }, { fail: "rate_limited" }, { fail: "unreachable" }]);
  await openChat(page);
  await expect(page.getByTestId("worklog-chat-ai-notice")).toHaveCount(0);
  const TEXT = "sáng sửa form đăng nhập 1h";
  const rejected = await sendChat(page, TEXT);
  expectStatus(rejected, 502, "key_rejected");
  expect(rejected.json).toEqual({ error: "ai_failed", reason: "key_rejected" });
  await expectAiNotice(page, "key_rejected", true);
  await expect(chatInput(page)).toHaveValue(TEXT);
  await expect(chatInput(page)).toBeEnabled();
  await expect(messagesOf(page)).toHaveCount(0);
  for (const reason of ["timeout", "rate_limited", "unreachable"] as const) {
    const res = await resend(page);
    expectStatus(res, 502, reason);
    expect(res.json, reason).toEqual({ error: "ai_failed", reason });
    await expectTurnError(page, { error: "ai_failed", reason, text: TURN_ERROR[reason], input: TEXT, messageCount: 0 });
  }
  await expect(page.getByTestId("worklog-chat-empty")).toBeVisible();
  expect(await harness.worklogAiCalls()).toEqual({ calls: 4, lastModel: MAI_AI.model });
  await expectDrafts(page.request, TODAY, 0, []);
  expect((await chatOf(page.request)).messages).toEqual([]);

  // Khoá chủ của Kho bí mật AI mất → key của mai cần nhập lại.
  await harness.setAiMasterKey("lost");
  await openChat(page);
  await expectAiNotice(page, "key_needs_reentry", true);
  await expect(chatInput(page)).toBeDisabled();
  await expect(sendBtn(page)).toBeDisabled();
  const reentry = await send(page.request, "POST", CHAT_MESSAGES_API, { text: TEXT, boardDate: TODAY });
  expectStatus(reentry, 409, "ai_unavailable key_needs_reentry");
  expect(reentry.json).toEqual({ error: "ai_unavailable", reason: "key_needs_reentry" });
  expect((await harness.worklogAiCalls()).calls).toBe(4);
  await expectNoSecretsInHtml(page, "key_needs_reentry");
});

test("AC-7 Sửa tay nháp trên bảng ngày: tự lưu, hoàn tác từng dòng, lưu rồi mới làm tiếp", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);
  await openChat(page, TODAY);
  await expectBoardEntries(page, AC1_BOARD);
  const writes = recordWrites(page);
  const savedEntries = async () => (await draftsOf(page.request, TODAY)).entries;
  const durationOf2 = async () => (await savedEntries())[1]!.durationMinutes;
  const durationAt = (i: number) => entryAt(page, i).getByTestId("worklog-board-entry-duration");

  // Còn chữ chưa lưu không khoá "Gửi" hay đổi ngày; ngừng gõ là tự lưu, dòng vẫn mở.
  await chatInput(page).fill("kể thêm một việc");
  await expect(sendBtn(page)).toBeEnabled();
  await openRow(entryAt(page, 1));
  await durationAt(1).fill("1,5");
  await expect(sendBtn(page)).toBeEnabled();
  await expect(page.getByTestId("worklog-chat-blocked")).toHaveCount(0);
  await expect(page.getByTestId("worklog-board-prev")).toBeEnabled();
  await expect.poll(durationOf2, T10).toBe(90);
  await expectSaved(page);
  await expect(entryAt(page, 1)).toHaveAttribute("data-mode", "edit");

  // Đóng dòng đã sửa: "Hoàn tác" trả dòng về như trước và lưu lại.
  await closeRows(page);
  const undo = page.getByTestId("worklog-board-undo");
  await expect(undo).toHaveAccessibleName("Hoàn tác sửa dòng 2");
  await undo.click();
  await expect.poll(savedEntries, T10).toEqual(AC1_ENTRIES);
  await expectSaved(page);
  await expectBoardEntries(page, AC1_BOARD);

  // Đổi ngày khi còn chữ chưa lưu: lưu xong mới chuyển.
  await openRow(entryAt(page, 1));
  await durationAt(1).fill("2h");
  await page.getByTestId("worklog-board-prev").click();
  await expect(board(page)).toHaveAttribute("data-date", YESTERDAY, T10);
  expect(await durationOf2(), "đã lưu trước khi đổi ngày").toBe(120);
  await page.getByTestId("worklog-board-next").click();
  await expect(board(page)).toHaveAttribute("data-date", TODAY, T10);

  // "Gửi" khi còn chữ chưa lưu: PUT xong mới gửi lượt chat.
  await harness.setWorklogAi([said("clarify", "Việc nào vậy?")]);
  await openRow(entryAt(page, 1));
  const beforeSend = writes.length;
  await durationAt(1).fill("3h");
  expectStatus(await sendChat(page, "kể thêm một việc"), 200, "POST /chat/messages");
  expect(writes.slice(beforeSend).map((r) => r.method())).toEqual(["PUT", "POST"]);
  expect(await durationOf2()).toBe(180);

  // Sửa: giờ XY-9 "1,5", ticket dòng 1 "sm-2", thêm dòng (ticket trống, "45m", "Họp daily"); tổng live cập nhật khi gõ.
  await openRow(entryAt(page, 1));
  await durationAt(1).fill("1,5");
  await openRow(entryAt(page, 0));
  await entryAt(page, 0).getByTestId("worklog-board-entry-ticket").fill("sm-2");
  await page.getByTestId("worklog-board-add").click();
  await expect(entries(page)).toHaveCount(3);
  const added = entryAt(page, 2);
  await expect(added).toHaveAttribute("data-entry-id", "new");
  await expect(added).toHaveAttribute("data-from-ai", "false");
  await expect(added).toHaveAttribute("data-mode", "edit");
  await added.getByTestId("worklog-board-entry-duration").fill("45m");
  await added.getByTestId("worklog-board-entry-description").fill("Họp daily");
  await expectBoardTotal(page, { text: "5h 45m", loggedSeconds: 7200, draftMinutes: 225, detail: BOARD_DETAIL("2h", "3h 45m") });
  await closeRows(page);

  const AFTER_SAVE = [
    dto(1, TODAY, "SM-2", "sao-mai/web#12", 90, "Sửa form đăng nhập", "rules", true),
    dto(2, TODAY, "XY-9", null, 90, "Review PR", "user", true),
    dto(3, TODAY, null, null, 45, "Họp daily", null, false),
  ];
  await expect.poll(savedEntries, T10).toEqual(AFTER_SAVE);
  await expectSaved(page);
  await expect(page.getByTestId("worklog-board-conflict")).toHaveCount(0);
  // Lần lưu đầu tiên có dòng mới gửi nó với id null.
  const bodies = writes.filter((r) => r.method() === "PUT").map((r) => r.postDataJSON() as { entries: Array<{ id: number | null }> });
  expect(bodies.find((b) => b.entries.length === 3)!.entries.map((e) => e.id)).toEqual([1, 2, null]);
  await expectBoardEntries(page, [
    { id: "1", ticket: "SM-2", duration: "1h 30m", description: "Sửa form đăng nhập", ticketSource: "rules", fromAi: true },
    { id: "2", ticket: "XY-9", duration: "1h 30m", description: "Review PR", ticketSource: "user", fromAi: true },
    { id: "3", ticket: "", duration: "45m", description: "Họp daily", ticketSource: null, fromAi: false },
  ]);
  await expectBoardTotal(page, { text: "5h 45m", loggedSeconds: 7200, draftMinutes: 225, detail: BOARD_DETAIL("2h", "3h 45m") });
  const versionSaved = (await draftsOf(page.request, TODAY)).version;

  // Ô Giờ sai (phía client): lỗi dưới đúng ô khi rời ô; bảng nói chưa lưu được, không gửi request.
  const writesBefore = writes.length;
  await openRow(entryAt(page, 0));
  const duration0 = durationAt(0);
  await duration0.fill("abc");
  await duration0.press("Tab");
  await expect(duration0).toHaveAttribute("aria-invalid", "true");
  const durErr = entryAt(page, 0).getByTestId("worklog-board-entry-error");
  await expect(durErr).toHaveCount(1);
  await expect(durErr).toHaveText(ERR_DURATION_CLIENT);
  await expect(entryAt(page, 1).getByTestId("worklog-board-entry-error")).toHaveCount(0);
  await expect(saveState(page)).toHaveAttribute("data-state", "failed", T10);
  await expect(saveState(page)).toContainText("Chưa lưu: dòng 1 sai giờ");
  await closeRows(page);
  await expect(saveState(page)).toHaveAttribute("data-state", "failed");
  expect(writes.length, "còn lỗi ô Giờ thì không gửi request").toBe(writesBefore);
  // Sửa đúng thì lưu lại được.
  await openRow(entryAt(page, 0));
  await duration0.fill("1h 30m");
  await closeRows(page);
  await expectSaved(page);

  // Ticket "SM 2": server trả 400 invalid_draft, lỗi dưới ô Ticket; phiên bản không đổi.
  await openRow(entryAt(page, 0));
  const ticket0 = entryAt(page, 0).getByTestId("worklog-board-entry-ticket");
  await ticket0.fill("SM 2");
  const bad = await waitFor(page, "PUT", draftsPut(TODAY), () => ticket0.press("Tab"));
  expectStatus(bad.body, 400, "invalid_draft");
  const badJson = bad.body.json as { error: string; issues: Array<{ path: unknown; code: string }> };
  expect(badJson.error).toBe("invalid_draft");
  expect(badJson.issues).toHaveLength(1);
  expect(badJson.issues[0]!.code).toBe("invalid_ticket");
  expect(badJson.issues[0]!.path).toBeTruthy();
  const tErr = entryAt(page, 0).getByTestId("worklog-board-entry-error");
  await expect(tErr).toHaveAttribute("data-code", "invalid_ticket");
  await expect(tErr).toHaveText(ERR_TICKET);
  await expect(ticket0).toHaveAttribute("aria-invalid", "true");
  await expect(ticket0).toHaveValue("SM 2");
  await expect(saveState(page)).toContainText("Chưa lưu: dòng 1 sai mã ticket");
  await expectDraftVersion(page.request, TODAY, versionSaved);
  const apiBad = await send(page.request, "PUT", draftsPut(TODAY), {
    baseVersion: versionSaved,
    entries: [{ id: 1, logTicket: "SM 2", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form đăng nhập" }],
  });
  expectStatus(apiBad, 400, "API invalid_draft");
  expect((apiBad.json as { error: string; issues: Array<{ code: string }> }).issues.map((i) => i.code)).toEqual(["invalid_ticket"]);
  await expectDraftVersion(page.request, TODAY, versionSaved);
  await ticket0.fill("SM-2");
  await closeRows(page);
  await expectSaved(page);

  // Ngày tương lai: API 400 invalid_date; bảng ngày không cho chọn ngày sau hôm nay.
  await expect(page.getByTestId("worklog-board-next")).toBeDisabled();
  const getFuture = await send(page.request, "GET", draftsGet(TOMORROW));
  expectStatus(getFuture, 400, "GET /drafts tương lai");
  expect(getFuture.json).toEqual({ error: "invalid_date" });
  const putFuture = await send(page.request, "PUT", draftsPut(TOMORROW), { baseVersion: 0, entries: [] });
  expectStatus(putFuture, 400, "PUT /drafts tương lai");
  expect(putFuture.json).toEqual({ error: "invalid_date" });
});

test("AC-8 Phiên bản nháp chặn ghi đè giữa hai tab", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);

  const tabA = page;
  const tabB = await context.newPage();
  await openChat(tabA, TODAY);
  await openChat(tabB, TODAY);
  await expectBoardEntries(tabA, AC1_BOARD);
  await expectBoardEntries(tabB, AC1_BOARD);

  // Tab B (từ phiên bản 1) sửa description dòng 1, chưa lưu: con trỏ đứng trong ô mã ticket thì chưa lưu gì (D-8).
  await openRow(entryAt(tabB, 0));
  const descB = entryAt(tabB, 0).getByTestId("worklog-board-entry-description");
  const ticketB = entryAt(tabB, 0).getByTestId("worklog-board-entry-ticket");
  await descB.fill("Sửa form đăng nhập (tab B)");
  await ticketB.focus();
  await expect(saveState(tabB)).toHaveAttribute("data-state", "editing");

  // Tab A sửa giờ dòng 2, tự lưu: phiên bản 2.
  await openRow(entryAt(tabA, 1));
  const a = await waitFor(tabA, "PUT", draftsPut(TODAY), () => entryAt(tabA, 1).getByTestId("worklog-board-entry-duration").fill("2h"));
  expectStatus(a.body, 200, "tab A lưu");
  expect((a.body.json as { version: number }).version).toBe(2);

  // Tab B rời ô ticket, tự lưu: 409 version_conflict, form giữ nguyên, nháp là bản của tab A.
  const b = await waitFor(tabB, "PUT", draftsPut(TODAY), () => ticketB.press("Tab"));
  expect((b.sent as { baseVersion: unknown }).baseVersion).toBe(1);
  expectStatus(b.body, 409, "tab B lưu");
  expect(b.body.json).toEqual({ error: "version_conflict", current: { version: 2 } });
  const conflict = tabB.getByTestId("worklog-board-conflict");
  await expect(conflict).toBeVisible(T10);
  await expect(conflict).toHaveAttribute("data-current-version", "2");
  await expect(conflict).toContainText(CONFLICT.title);
  await expect(conflict).toContainText(CONFLICT.body(2));
  await expect(descB).toHaveValue("Sửa form đăng nhập (tab B)");
  await expect(entryAt(tabB, 1).getByTestId("worklog-board-entry-missing-duration")).toHaveText(MISSING);
  await expect(saveState(tabB)).toHaveAttribute("data-state", "conflict");
  const AFTER_A = [AC1_ENTRIES[0]!, dto(2, TODAY, "XY-9", null, 120, "Review PR", "user", true)];
  await expectDrafts(page.request, TODAY, 2, AFTER_A);

  // "Tải bản mới nhất": form tab B là phiên bản 2.
  const reload = tabB.getByTestId("worklog-board-reload");
  await expect(reload).toHaveText(CONFLICT.reload);
  await reload.click();
  await expect(conflict).toHaveCount(0, T10);
  await expectSaved(tabB);
  await closeRows(tabB);
  await expectBoardEntries(tabB, [AC1_BOARD[0]!, { ...AC1_BOARD[1]!, duration: "2h" }]);
  await expectDrafts(page.request, TODAY, 2, AFTER_A);
});

test("AC-9 Luồng chat liên tục, Chat mới, tự xoá sau 7 ngày", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  // Hai lượt thành công (4 tin); rồi nháp được sửa tay sau đó (phiên bản 3).
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);
  const TURN2 = "review PR mất 30 phút";
  await seedTurn(harness, page.request, TURN2, ops("Mình đã sửa 1 dòng.", [update(2, entry(TODAY, "XY-9", null, 30, "Review PR"))]));
  const manual = await send(page.request, "PUT", draftsPut(TODAY), {
    baseVersion: 2,
    entries: [
      { id: 1, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 45, description: "Sửa form đăng nhập" },
      { id: 2, logTicket: "XY-9", workRef: null, durationMinutes: 30, description: "Review PR" },
    ],
  });
  expectStatus(manual, 200, "sửa tay nháp");
  const DRAFTS_V3 = [dto(1, TODAY, "SM-1", "sao-mai/web#12", 45, "Sửa form đăng nhập", "rules", true), dto(2, TODAY, "XY-9", null, 30, "Review PR", "user", true)];
  await expectDrafts(page.request, TODAY, 3, DRAFTS_V3);

  // Tải lại trang: 4 tin theo thứ tự; bảng trong chat của tin cũ giữ số liệu lúc chụp.
  await openChat(page, TODAY);
  await expect(messagesOf(page)).toHaveCount(4, T10);
  expect(await messagesOf(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-role")))).toEqual(["user", "assistant", "user", "assistant"]);
  await expectMessage(messagesOf(page).nth(0), { role: "user", meta: META_USER("10:00"), text: AC1_TEXT });
  await expectMessage(messagesOf(page).nth(2), { role: "user", meta: META_USER("10:00"), text: TURN2 });
  const t1 = messagesOf(page).nth(1).getByTestId("worklog-chat-table");
  const t2 = messagesOf(page).nth(3).getByTestId("worklog-chat-table");
  await expectTableRow(t1, { change: "added", entryId: 1, ticketSource: "rules", status: STATUS_DRAFT, cells: ["SM-1", "1h 30m"] });
  await expectTableTotal(t1, { date: TODAY, draftMinutes: 90, loggedSeconds: 7200, text: TABLE_TOTAL("11/12", "3h 30m", "2h", "1h 30m") });
  await expectTableRow(t2, { change: "updated", entryId: 2, ticketSource: "user", status: STATUS_DRAFT, cells: ["XY-9", "30m"] });
  await expectTableTotal(t2, { date: TODAY, draftMinutes: 120, loggedSeconds: 7200, text: TABLE_TOTAL("11/12", "4h", "2h", "2h") });
  // Bảng ngày theo nháp hiện tại.
  await expectBoardTotal(page, { text: "3h 15m", loggedSeconds: 7200, draftMinutes: 75, detail: BOARD_DETAIL("2h", "1h 15m") });

  // "Chat mới": hộp xác nhận; Huỷ không đổi gì.
  const newBtn = page.getByTestId("worklog-chat-new");
  await expect(newBtn).toBeEnabled();
  await newBtn.click();
  const dialog = page.getByTestId("worklog-chat-new-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(NEW_DIALOG.title);
  await expect(dialog).toContainText(NEW_DIALOG.body);
  await page.getByTestId("worklog-chat-new-cancel").click();
  await expect(dialog).toHaveCount(0);
  await expect(messagesOf(page)).toHaveCount(4);

  await newBtn.click();
  const confirm = page.getByTestId("worklog-chat-new-confirm");
  await expect(confirm).toHaveText(NEW_CHAT);
  const started = await waitFor(page, "POST", CHAT_NEW_API, () => confirm.click());
  expectStatus(started.body, 200, "POST /chat/new");
  expect(started.body.json).toEqual({ messages: [] });
  await expect(messagesOf(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-chat-empty")).toBeVisible();
  await expect(newBtn).toBeDisabled();
  expect((await chatOf(page.request)).messages).toEqual([]);
  await expectDrafts(page.request, TODAY, 3, DRAFTS_V3);
  await expectBoardEntries(page, [
    { id: "1", ticket: "SM-1", duration: "45m", description: "Sửa form đăng nhập", ticketSource: "rules", fromAi: true },
    { id: "2", ticket: "XY-9", duration: "30m", description: "Review PR", ticketSource: "user", fromAi: true },
  ]);

  // Một tin trong luồng mới: đúng 2 tin.
  await harness.setWorklogAi([said("clarify", "Bạn làm việc này mấy giờ?")]);
  const res = await sendChat(page, "chiều họp");
  expectStatus(res, 200, "POST /chat/messages");
  await expect(messagesOf(page)).toHaveCount(2, T10);
  await expectMessage(messagesOf(page).nth(0), { role: "user", meta: META_USER("10:00"), text: "chiều họp" });
  await expectMessage(messagesOf(page).nth(1), { role: "assistant", kind: "clarify", meta: META_AI("10:00"), text: "Bạn làm việc này mấy giờ?" });
  expect((await chatOf(page.request)).messages).toHaveLength(2);

  // Hơn 7 ngày sau: tin tự xoá, nháp còn.
  await harness.setClock(AFTER_7_DAYS);
  await page.goto(chatUrl(TODAY));
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-chat-empty")).toBeVisible(T10);
  await expect(messagesOf(page)).toHaveCount(0);
  expect((await chatOf(page.request)).messages).toEqual([]);
  const after = await draftsOf(page.request, TODAY);
  expect(after).toEqual({ date: TODAY, today: "2026-12-18", version: 3, entries: DRAFTS_V3 });
});

test("AC-10 Quyền, riêng tư, Jira chưa kết nối, chưa có bộ rule", async ({ page, context, baseURL, harness, playwright }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await seedTurn(harness, page.request, AC1_TEXT, OPS_1);
  // Context request riêng của mai: `page.request` đổi theo phiên của page (sẽ chuyển sang an).
  const maiApi = await requestAs(playwright, harness, baseURL!, MAI);
  const maiTexts: Array<[string, string]> = [];
  maiTexts.push(["mai GET /chat", JSON.stringify(await chatOf(maiApi))]);
  maiTexts.push(["mai GET /drafts", JSON.stringify(await draftsOf(maiApi, TODAY))]);
  await openChat(page, TODAY);
  await expectNoSecretsInHtml(page, "trang chat của mai");

  // an: có key AI, chưa kết nối Jira, chưa có bộ rule.
  await actAs(harness, context, baseURL!, AN);
  await seedUserAiKey(page.request, AN_AI);
  await openChat(page, TODAY);
  const notice = page.getByTestId("worklog-board-logged-notice");
  await expect(notice).toHaveAttribute("data-reason", "not_connected", T10);
  await expect(notice).toContainText(JIRA_NOT_CONNECTED.title);
  await expect(notice).toContainText(JIRA_NOT_CONNECTED.body);
  const connect = page.getByTestId("worklog-board-connect-link");
  await expect(connect).toHaveText(CONNECT_LINK);
  await expect(connect).toHaveAttribute("href", HOME_URL);
  await expect(page.getByTestId("worklog-board-logged-row")).toHaveCount(0);
  const noRules = page.getByTestId("worklog-chat-no-rules");
  await expect(noRules).toContainText(NO_RULES.title);
  await expect(noRules).toContainText(NO_RULES.body);
  await expect(noRules.getByRole("link", { name: NO_RULES.link })).toHaveAttribute("href", RULES_URL);
  await expect(page.getByTestId("worklog-chat-rule-set")).toHaveCount(0);
  // Không thấy nháp hay tin của mai.
  await expect(messagesOf(page)).toHaveCount(0);
  await expect(page.getByTestId("worklog-chat-empty")).toBeVisible();
  await expect(entries(page)).toHaveCount(0);
  await expect(page.getByText(AC1_TEXT)).toHaveCount(0);
  const anApi = page.request;
  const anChat = await chatOf(anApi);
  expect(anChat).toEqual({ ai: "ready", ruleSet: null, messages: [] });
  await expectDrafts(anApi, TODAY, 0, []);
  await expectBoardTotal(page, { text: "0h", loggedSeconds: null, draftMinutes: 0, detail: BOARD_ONLY_DRAFT });

  // an gửi một tin: AB-1 ngoài bộ rule (không có bộ rule, AB-1 không có trong tin); tổng chưa gồm giờ đã log.
  await harness.setWorklogAi([ops("Mình đã thêm 1 dòng.", [add(entry(TODAY, "AB-1", null, 60, "Việc A"))])]);
  const res = await sendChat(page, "sáng làm việc A 1 tiếng");
  expectStatus(res, 200, "an POST /chat/messages");
  expect(await harness.worklogAiCalls()).toEqual({ calls: 2, lastModel: AN_AI.model });
  await expect(messagesOf(page)).toHaveCount(2, T10);
  const table = messagesOf(page).nth(1).getByTestId("worklog-chat-table");
  await expectTableRow(table, { change: "added", entryId: 3, ticketSource: "outside", status: STATUS_DRAFT, cells: ["AB-1", OUTSIDE, "1h", "Việc A"] });
  await expectTableTotal(table, { date: TODAY, draftMinutes: 60, loggedSeconds: null, text: TABLE_TOTAL_NO_LOGGED("11/12", "1h") });
  await expectBoardEntries(page, [{ id: "3", ticket: "AB-1", duration: "1h", description: "Việc A", ticketSource: "outside", fromAi: true }]);
  await expectBoardTotal(page, { text: "1h", loggedSeconds: null, draftMinutes: 60, detail: BOARD_ONLY_DRAFT });
  await expectNoSecretsInHtml(page, "trang chat của an");

  // an không sửa được dòng của mai.
  const foreign = await send(anApi, "PUT", draftsPut(TODAY), {
    baseVersion: 1,
    entries: [{ id: 1, logTicket: "SM-1", workRef: null, durationMinutes: 30, description: "Dòng của mai" }],
  });
  expectStatus(foreign, 400, "an PUT /drafts với dòng của mai");
  const fj = foreign.json as { error: string; issues: Array<{ code: string }> };
  expect(fj.error).toBe("invalid_draft");
  expect(fj.issues.map((i) => i.code)).toEqual(["unknown_entry"]);
  await expectDrafts(maiApi, TODAY, 1, AC1_ENTRIES);
  await expectDrafts(anApi, TODAY, 1, [dto(3, TODAY, "AB-1", null, 60, "Việc A", "outside", true)]);

  // khach (không được cấp tool): 403.
  const khachApi = await requestAs(playwright, harness, baseURL!, KHACH);
  try {
    const forbidden: Array<[string, Body]> = [
      ["GET /chat", await send(khachApi, "GET", CHAT_API)],
      ["POST /chat/messages", await send(khachApi, "POST", CHAT_MESSAGES_API, { text: "sửa form 1h", boardDate: TODAY })],
      ["POST /chat/new", await send(khachApi, "POST", CHAT_NEW_API, {})],
      ["GET /drafts", await send(khachApi, "GET", draftsGet(TODAY))],
      ["PUT /drafts", await send(khachApi, "PUT", draftsPut(TODAY), { baseVersion: 0, entries: [] })],
    ];
    for (const [label, body] of forbidden) expectStatus(body, 403, `khach ${label}`);
  } finally {
    await khachApi.dispose();
  }
  expect((await harness.worklogAiCalls()).calls).toBe(2);

  // Không response nào chứa token AI, base URL AI, PAT, địa chỉ Jira.
  const anTexts: Array<[string, string]> = [
    ["an POST /chat/messages", res.text],
    ["an GET /chat", JSON.stringify(await chatOf(anApi))],
    ["an GET /drafts", JSON.stringify(await draftsOf(anApi, TODAY))],
    ["an PUT /drafts", foreign.text],
  ];
  for (const [label, text] of [...maiTexts, ...anTexts]) {
    expectNoSecrets(text, label);
    expect(text, label).not.toContain("aiOrigin");
  }
  await maiApi.dispose();
});
