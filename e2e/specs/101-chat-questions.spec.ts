// @story: 101
import { test, expect, type Harness, type JiraIssueSeed, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Hỏi đáp trong chat (101): tin AI loại `question` trong khung chat của trang `/worklog-assistant/chat?date=` (095). AI giả chỉ
 * phân loại + rút tham số (khoá `question` của đầu ra, D-1); code đọc Jira / bộ rule / ngày nghỉ và dựng câu trả lời bằng mẫu câu
 * (D-4, copy chốt ở UI-3). Chữ `message` của AI không bao giờ hiện cho `question`.
 *
 * Harness có sẵn (D-10, không endpoint mới): `setWorklogAi` / `worklogAiCalls` (095), `setJiraWorklogs` / `jiraWorklogReads` (090),
 * `setClock`. Ngày nghỉ, nháp, bộ rule, key AI, kết nối Jira: API thật với phiên của chính người dùng (như e2e 090–095).
 *
 * Trình duyệt ở America/Los_Angeles (như 090–095): "hôm nay", giờ tin và cột "Bắt đầu" phải theo giờ VN của server.
 * Đếm `jiraWorklogReads` sau khi khối Đã log của bảng ngày đọc xong (trang đọc một lần khi mở). Lượt câu hỏi worklogs/short_days
 * hợp lệ: +2 (prompt 095 + câu trả lời); rule / other_person / unsupported / lỗi tham số: +1 (chỉ prompt); chưa kết nối Jira: +0.
 *
 * Câu trả lời nhiều dòng (pre-wrap): so nguyên văn bằng `text` của tin AI trong response `POST /chat/messages` (dòng nối bằng "\n"),
 * và so trên trang bằng `toContainText` của `worklog-chat-answer` (Playwright gộp khoảng trắng).
 */
const BROWSER_TZ = "America/Los_Angeles";
test.use({ timezoneId: BROWSER_TZ });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const CHAT_URL = "/worklog-assistant/chat";
const RULES_URL = "/worklog-assistant/rules";
const CALENDAR_URL = "/worklog-assistant/calendar";
const API = "/api/worklog-assistant";
const CHAT_API = `${API}/chat`;
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const CHAT_NEW_API = `${API}/chat/new`;
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const DAYS_OFF_API = `${API}/days-off`;
const chatUrl = (date: string) => `${CHAT_URL}?date=${date}`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria) ----

const JIRA_URL = "https://jira.e2e.test";
/** 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";

const AI_BASE_URL = "https://litellm.corp-test.local";
const AI_HOST = "litellm.corp-test.local";
/** Key AI giả (không bao giờ là key thật). */
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const AN_AI = { token: "sk-an-0123456789abcdefANKK", model: "claude-an-test" };

/** PAT giả, không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };

/** Response/HTML không được chứa: token AI, base URL AI, PAT, định danh Jira. (Địa chỉ Jira được phép: link ticket trong bảng.) */
const SECRETS = [MAI_AI.token, AN_AI.token, "0123456789abcdef", AI_BASE_URL, AI_HOST, T_MAI, J_MAI.key, J_MAI.name, J_MAI.displayName];

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

const SUMMARY = {
  "SM-1": "Log work Sao Mai",
  "XY-9": "Review hệ thống XY",
  "HA-3": "Bảo trì Hải Âu",
  "SM-7": "Sprint 12 Sao Mai",
} as const;
const wl = (id: string, date: string, hm: string, seconds: number) => ({
  id,
  author: MAI_AUTHOR,
  started: `${date}T${hm}:00.000+0700`,
  timeSpentSeconds: seconds,
});
/** **W**: SM-1 7h 07/12 (T2), XY-9 3h 08/12 (T3), HA-3 1h30 09/12 (T4), SM-7 2h 11/12 (T6); không gì ngày 10/12; mọi worklog log tay trên Jira. */
const W: JiraIssueSeed[] = [
  { key: "SM-1", summary: SUMMARY["SM-1"], worklogs: [wl("30001", "2026-12-07", "09:00", 25_200)] },
  { key: "XY-9", summary: SUMMARY["XY-9"], worklogs: [wl("30002", "2026-12-08", "13:30", 10_800)] },
  { key: "HA-3", summary: SUMMARY["HA-3"], worklogs: [wl("30003", "2026-12-09", "08:15", 5_400)] },
  { key: "SM-7", summary: SUMMARY["SM-7"], worklogs: [wl("30004", "2026-12-11", "09:00", 7_200)] },
];
/** AC-7: W + SM-7 1h ngày 10/12. */
const W_PLUS: JiraIssueSeed[] = W.map((i) => (i.key === "SM-7" ? { ...i, worklogs: [wl("30005", "2026-12-10", "14:00", 3_600), ...i.worklogs] } : i));

/** Bộ rule của mai (phiên bản 1). Mỗi dòng phải có ít nhất một mẫu tham chiếu (093): Hải Âu dùng "HA-{số}". */
const MAI_RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] },
    referencePatterns: ["sao-mai/web#{số}"],
  },
  {
    project: "Hải Âu",
    kind: "A",
    defaultLogTicket: null,
    workTypeTickets: [],
    signals: { jiraPrefixes: ["HA"], repos: [], keywords: [] },
    referencePatterns: ["HA-{số}"],
  },
];
const INSTRUCTION = "Description bắt đầu bằng động từ.";
/** Nháp 11/12 của mai: một dòng SM-1 1h30 (phiên bản 1). */
const MAI_DRAFT = { id: null, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form đăng nhập" };

// ---- Đầu ra AI giả (D-1) ----

type QType = "worklogs" | "short_days" | "rule" | "other_person" | "unsupported";
const Q = (type: QType, from: string | null, to: string | null, ticket: string | null, project: string | null, message: string): WorklogAiStep => ({
  output: { kind: "question", message, operations: [], question: { type, from, to, ticket, project } },
});

// ---- Copy chính xác (UI-3, GATE 2) ----

const lines = (...ls: string[]) => ls.join("\n");
const SHORT_NOTE = "Tính ngày T2–T6 dưới 7h, trừ ngày nghỉ bạn đã đánh dấu và hôm nay.";
const ANSWER = {
  ac1: "Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 13h 30m trên Jira, 4 worklog.",
  ac7: "Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 14h 30m trên Jira, 5 worklog.",
  byTicket: "Từ 01/12 (T3) tới 11/12 (T6, hôm nay): bạn đã log 2h trên Jira, 1 worklog trên ticket SM-7.",
  byProject: "Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 9h trên Jira, 2 worklog thuộc dự án Sao Mai (theo bộ rule: ticket SM-1, SM-2; tiền tố SM).",
  none: "Ngày 10/12 (T5): bạn chưa log worklog nào trên Jira.",
  projectNotFound: "Bộ rule đang dùng không có dự án khớp tên bạn hỏi. Các dự án: Sao Mai, Hải Âu.",
  shortDays: lines(
    "Từ 07/12 (T2) tới 11/12 (T6, hôm nay): có 2 ngày thiếu giờ.",
    "- 08/12 (T3): đã log 3h, thiếu 4h",
    "- 10/12 (T5): đã log 0h, thiếu 7h",
    SHORT_NOTE,
  ),
  ruleDetail: lines(
    "Dự án Sao Mai (kiểu B), bộ rule phiên bản 1:",
    "- Ticket log mặc định: SM-1",
    "- Ticket theo loại việc: họp → SM-2",
    "- Mẫu tham chiếu: sao-mai/web#{số}",
    "- Nhận diện: tiền tố SM",
    "Instruction của bộ rule (áp cho mọi dự án):",
    INSTRUCTION,
  ),
  ruleList: lines(
    "Bộ rule đang dùng (phiên bản 1) có 2 dự án:",
    "- Sao Mai (kiểu B): log vào SM-1",
    "- Hải Âu (kiểu A): chưa đặt ticket mặc định",
    "Hỏi tên một dự án để xem chi tiết.",
  ),
  noRuleSet: "Bạn chưa có bộ rule log work đang dùng.",
  otherPerson: "Mình chỉ trả lời về worklog và bộ rule của chính bạn, không xem được của người khác.",
  unsupported:
    "Mình chưa trả lời được câu này. Mình trả lời được: worklog bạn đã log trên Jira theo ngày, tuần, tháng, ticket hoặc dự án (kèm tổng giờ); ngày thiếu giờ; dự án nào log vào ticket nào, mẫu tham chiếu và instruction của bộ rule.",
  rangeTooLong: "Mỗi câu hỏi xem được tối đa 31 ngày. Hỏi theo tháng hoặc khoảng ngắn hơn.",
  rangeFuture: "Khoảng ngày bạn hỏi chưa tới nên chưa có worklog.",
  ticketInvalid: "Mã ticket trong câu hỏi không đúng dạng khoá Jira (vd ABC-123).",
  notConnected: "Bạn chưa kết nối Jira nên chưa đọc được worklog.",
  jiraReadFailed: "Không đọc được worklog từ Jira lúc này. Hỏi lại sau ít phút.",
} as const;
const LINK = {
  rules: { text: "Mở Bộ rule log work", href: RULES_URL },
  jira_connection: { text: "Mở trang Kết nối Jira", href: HOME_URL },
  calendar: { text: "Mở Lịch worklog", href: CALENDAR_URL },
} as const;
type LinkKind = keyof typeof LINK;
const LOGGED_COLUMNS = ["Ngày", "Bắt đầu", "Ticket log", "Giờ", "Tiêu đề ticket", "Trạng thái"];
const LOGGED_STATUS = "Đã log";
const LOGGED_TABLE_LABEL = (hm: string) => `Worklog đã log trên Jira, chụp lúc ${hm}`;
const LOGGED_TOTAL = (d: string, n: number) => `Tổng: ${d} (${n} worklog)`;
const SNAPSHOT = (hm: string) => `Chụp lúc ${hm}, không tự cập nhật.`;
const META_USER = (hm: string) => `Bạn · ${hm}`;
const META_AI = (hm: string) => `Trợ lý AI · ${hm}`;
const NEW_CHAT = "Chat mới";

// ---- Dựng trạng thái "Given" (như 095) ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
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
  // 204 không có thân; không đọc thân 204 (Chromium có lúc không trả được qua trang).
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
function expectNoSecrets(text: string, label: string, secrets: readonly string[] = SECRETS) {
  for (const s of secrets) expect(text, `${label} chứa ${s}`).not.toContain(s);
}

/**
 * Given chung: đồng hồ NOW; admin (phiên của `page`) đặt địa chỉ Jira và base URL AI; bảng `myself` của T_MAI; member mai, an
 * (chỉ Worklog Assistant), khach (chỉ translator). `page` vẫn mang phiên admin.
 */
async function standard(harness: Harness, page: Page) {
  await harness.setClock(NOW);
  expectStatus(await send(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL }), 200, "seed địa chỉ Jira");
  expectStatus(await send(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL }), 200, "seed base URL AI");
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
}
async function seedUserAiKey(api: APIRequestContext, key: { token: string; model: string }) {
  expectStatus(await send(api, "PUT", "/api/account/ai-key", key), 200, "seed key AI cá nhân");
}
/**
 * `page` chuyển sang mai: key AI, Jira kết nối với dữ liệu W, nghỉ 09/12, bộ rule phiên bản 1 (Sao Mai, Hải Âu, instruction),
 * nháp 11/12 một dòng SM-1 1h30 (phiên bản 1).
 */
async function asReadyMai(harness: Harness, page: Page, context: BrowserContext, baseURL: string) {
  await actAs(harness, context, baseURL, MAI);
  const api = page.request;
  await seedUserAiKey(api, MAI_AI);
  expectStatus(await send(api, "PUT", `${API}/connection`, { token: T_MAI }), 200, "seed kết nối Jira");
  await harness.setJiraWorklogs({ token: T_MAI, issues: W });
  expectStatus(await send(api, "PUT", `${DAYS_OFF_API}/2026-12-09`), 200, "seed ngày nghỉ 09/12");
  const rules = await send(api, "PUT", RULES_API, { baseVersion: null, rows: MAI_RULES, instruction: INSTRUCTION });
  expectStatus(rules, 200, "seed bộ rule");
  expect((rules.json as { ruleSet?: { version?: unknown } }).ruleSet?.version, "bộ rule phiên bản 1").toBe(1);
  const draft = await send(api, "PUT", `${DRAFTS_API}/${TODAY}`, { baseVersion: 0, entries: [MAI_DRAFT] });
  expectStatus(draft, 200, "seed nháp 11/12");
  expect((draft.json as { version?: unknown }).version, "nháp 11/12 phiên bản 1").toBe(1);
}

// ---- API đọc ----

interface DraftDayDto {
  date: string;
  version: number;
  entries: Array<{ id: number; logTicket: string | null; durationMinutes: number | null; description: string }>;
}
async function draftsOf(api: APIRequestContext, date: string): Promise<DraftDayDto> {
  const body = await bodyOf(await api.get(`${DRAFTS_API}?date=${date}`));
  expectStatus(body, 200, `GET /drafts?date=${date}`);
  return body.json as DraftDayDto;
}
/** Nháp 11/12 của mai vẫn đúng như Given: phiên bản 1, một dòng SM-1 1h30. */
async function expectMaiDraftUnchanged(api: APIRequestContext) {
  const d = await draftsOf(api, TODAY);
  expect(d.version, "nháp 11/12 vẫn phiên bản 1").toBe(1);
  expect(d.entries.map((e) => ({ logTicket: e.logTicket, durationMinutes: e.durationMinutes, description: e.description }))).toEqual([
    { logTicket: MAI_DRAFT.logTicket, durationMinutes: MAI_DRAFT.durationMinutes, description: MAI_DRAFT.description },
  ]);
}
async function chatOf(api: APIRequestContext): Promise<{ text: string; messages: Array<Record<string, unknown>> }> {
  const body = await bodyOf(await api.get(CHAT_API));
  expectStatus(body, 200, `GET ${CHAT_API}`);
  return { text: body.text, messages: (body.json as { messages: Array<Record<string, unknown>> }).messages };
}

// ---- Tương tác như người dùng ----

const pathOf = (url: string) => new URL(url).pathname;
const isApi = (method: string, path: string) => (r: Response) => r.request().method() === method && pathOf(r.url()) === path;

const chatMain = (page: Page) => page.getByTestId("worklog-chat");
const messagesOf = (page: Page) => page.getByTestId("worklog-chat-message");
const chatInput = (page: Page) => page.getByTestId("worklog-chat-input");
const sendBtn = (page: Page) => page.getByTestId("worklog-chat-send");
const board = (page: Page) => page.getByTestId("worklog-board");

/** Mở trang chat ngày `date` và chờ khung chat + bảng ngày tải xong (kể cả khối Đã log khi `loggedRows` cho trước). */
async function openChat(page: Page, date: string, loggedRows?: number) {
  await page.goto(chatUrl(date));
  await expect(chatMain(page)).toHaveAttribute("data-state", "ready", T10);
  await expect(board(page)).toHaveAttribute("data-date", date, T10);
  await expect(page.getByTestId("worklog-board-draft")).toBeVisible(T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
  if (loggedRows !== undefined) await expect(page.getByTestId("worklog-board-logged-row")).toHaveCount(loggedRows, T10);
}

interface Turn {
  body: Body;
  /** Tin AI của lượt (tin cuối trong khung chat). */
  ai: Locator;
  answer: Locator;
  /** `text` của tin AI trong response (chữ câu trả lời nguyên văn của server). */
  text: string;
  answerDto: Record<string, unknown> | undefined;
}
/**
 * Gõ câu hỏi, bấm "Gửi"; lượt phải thành công (200, kind question, không điều hướng ngày, không đổi nháp), ô soạn trống, khung chat
 * có thêm đúng 2 tin (`expectedCount` = tổng số tin sau lượt). Trả tin AI mới và `worklog-chat-answer` của nó.
 */
async function ask(page: Page, question: string, expectedCount: number): Promise<Turn> {
  await chatInput(page).fill(question);
  await expect(sendBtn(page)).toBeEnabled();
  const resP = page.waitForResponse(isApi("POST", CHAT_MESSAGES_API), T10);
  await sendBtn(page).click();
  const body = await bodyOf(await resP);
  expectStatus(body, 200, `POST /chat/messages "${question}"`);
  const out = body.json as { messages: Array<Record<string, unknown>>; focusDate: unknown; changedDates: unknown };
  expect(out.focusDate, "câu hỏi không chạm ngày nào").toBeNull();
  expect(out.changedDates, "câu hỏi không đổi nháp").toEqual([]);
  expect(out.messages).toHaveLength(2);
  expect(out.messages[0]).toMatchObject({ role: "user", text: question, createdTime: "10:00" });
  expect(out.messages[1]).toMatchObject({ role: "assistant", kind: "question", createdTime: "10:00", focusDate: null });

  await expect(chatInput(page)).toHaveValue("", T10);
  await expect(messagesOf(page)).toHaveCount(expectedCount, T10);
  await expect(page.getByTestId("worklog-chat-error")).toHaveCount(0);
  const user = messagesOf(page).nth(expectedCount - 2);
  await expect(user).toHaveAttribute("data-role", "user");
  await expect(user).toContainText(META_USER("10:00"));
  await expect(user).toContainText(question);
  const ai = messagesOf(page).nth(expectedCount - 1);
  await expect(ai).toHaveAttribute("data-role", "assistant");
  await expect(ai).toHaveAttribute("data-kind", "question");
  await expect(ai).toContainText(META_AI("10:00"));
  const answer = ai.getByTestId("worklog-chat-answer");
  await expect(answer).toHaveCount(1);
  // Tin câu hỏi không có bảng nháp 095.
  await expect(ai.locator('[data-testid^="worklog-chat-table"]')).toHaveCount(0);
  return {
    body,
    ai,
    answer,
    text: String(out.messages[1]!.text),
    answerDto: out.messages[1]!.answer as Record<string, unknown> | undefined,
  };
}

interface AnswerWant {
  type: QType;
  status: string;
  reason?: string;
  text: string;
  link: LinkKind | null;
  table: boolean;
}
/** Thuộc tính + chữ nguyên văn (response) + chữ trên trang + link + có/không bảng của một câu trả lời. */
async function expectAnswer(turn: Turn, want: AnswerWant) {
  expect(turn.text, "chữ câu trả lời (nguyên văn)").toBe(want.text);
  expect(turn.answerDto, "DTO có answer").toMatchObject({ type: want.type, status: want.status, link: want.link });
  const a = turn.answer;
  await expect(a).toHaveAttribute("data-question-type", want.type);
  await expect(a).toHaveAttribute("data-status", want.status);
  if (want.reason) await expect(a).toHaveAttribute("data-reason", want.reason);
  else await expect(a).not.toHaveAttribute("data-reason", /.*/);
  await expect(a).toContainText(want.text);
  const link = a.getByTestId("worklog-chat-answer-link");
  if (want.link) {
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("data-link", want.link);
    await expect(link).toHaveText(LINK[want.link].text);
    await expect(link).toHaveAttribute("href", LINK[want.link].href);
  } else {
    await expect(link).toHaveCount(0);
  }
  await expect(a.getByTestId("worklog-chat-logged-table")).toHaveCount(want.table ? 1 : 0);
  if (!want.table) await expect(a.getByTestId("worklog-chat-logged-total")).toHaveCount(0);
}

interface LoggedRowWant {
  date: string;
  ddmm: string;
  start: string;
  key: keyof typeof SUMMARY;
  seconds: number;
  duration: string;
}
const ROW = {
  sm1: { date: "2026-12-07", ddmm: "07/12", start: "09:00", key: "SM-1", seconds: 25_200, duration: "7h" },
  xy9: { date: "2026-12-08", ddmm: "08/12", start: "13:30", key: "XY-9", seconds: 10_800, duration: "3h" },
  ha3: { date: "2026-12-09", ddmm: "09/12", start: "08:15", key: "HA-3", seconds: 5_400, duration: "1h 30m" },
  sm7a: { date: "2026-12-10", ddmm: "10/12", start: "14:00", key: "SM-7", seconds: 3_600, duration: "1h" },
  sm7: { date: "2026-12-11", ddmm: "11/12", start: "09:00", key: "SM-7", seconds: 7_200, duration: "2h" },
} satisfies Record<string, LoggedRowWant>;

/** Bảng worklog đã log (chỉ xem) trong tin AI: cột, dòng theo thứ tự, link Jira, "Đã log", dòng Tổng, chân "Chụp lúc". */
async function expectLoggedTable(turnAi: Locator, rows: LoggedRowWant[], total: { seconds: number; text: string }) {
  const table = turnAi.getByTestId("worklog-chat-logged-table");
  await expect(table).toBeVisible();
  await expect(turnAi.getByRole("table", { name: LOGGED_TABLE_LABEL("10:00") })).toBeVisible();
  expect((await table.getByRole("columnheader").allTextContents()).map((t) => t.trim())).toEqual(LOGGED_COLUMNS);
  const rowEls = table.getByTestId("worklog-chat-logged-row");
  await expect(rowEls).toHaveCount(rows.length);
  const attrs = await rowEls.evaluateAll((els) =>
    els.map((e) => ({ date: e.getAttribute("data-date"), key: e.getAttribute("data-issue-key"), seconds: e.getAttribute("data-seconds") })),
  );
  expect(attrs, "thứ tự dòng (ngày rồi giờ bắt đầu)").toEqual(rows.map((r) => ({ date: r.date, key: r.key, seconds: String(r.seconds) })));
  for (const [i, r] of rows.entries()) {
    const row = rowEls.nth(i);
    for (const c of [r.ddmm, r.start, r.key, r.duration, SUMMARY[r.key]]) await expect(row, `dòng ${i + 1} ô "${c}"`).toContainText(c);
    await expect(row.getByTestId("worklog-chat-logged-status")).toHaveText(LOGGED_STATUS);
    const link = row.getByRole("link");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName(r.key);
    await expect(link).toHaveAttribute("href", `${JIRA_URL}/browse/${r.key}`);
    await expect(link).toHaveAttribute("target", "_blank");
  }
  const totalEl = turnAi.getByTestId("worklog-chat-logged-total");
  await expect(totalEl).toHaveCount(1);
  await expect(totalEl).toHaveAttribute("data-total-seconds", String(total.seconds));
  await expect(totalEl).toHaveAttribute("data-count", String(rows.length));
  await expect(totalEl).toContainText(LOGGED_TOTAL(total.text, rows.length));
  await expect(turnAi.getByTestId("worklog-chat-logged-truncated")).toHaveCount(0);
  await expect(turnAi).toContainText(SNAPSHOT("10:00"));
  await expect(turnAi.getByTestId("worklog-chat-table-open-draft")).toHaveCount(0);
}

// ---------------------------------------------------------------------------

test("AC-1 Hỏi worklog tuần này: code đọc Jira, trả lời bằng mẫu câu và bảng chỉ xem", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await openChat(page, TODAY, 1);
  await expect(messagesOf(page)).toHaveCount(0);

  await harness.setWorklogAi([Q("worklogs", "2026-12-07", "2026-12-13", null, null, "Bạn đã log 99h")]);
  const readsBefore = await harness.jiraWorklogReads();
  const turn = await ask(page, "tuần này tôi log bao nhiêu giờ?", 2);

  await expectAnswer(turn, { type: "worklogs", status: "answered", text: ANSWER.ac1, link: null, table: true });
  expect(turn.answerDto).toMatchObject({ range: { from: "2026-12-07", to: TODAY } });
  await expect(page.getByText("99h")).toHaveCount(0);
  expect(turn.body.text, "response không mang chữ AI").not.toContain("99h");
  // Bảng 4 dòng, tổng 13h 30m = 48 600 giây (nháp 1h30 của 11/12 không cộng).
  await expectLoggedTable(turn.ai, [ROW.sm1, ROW.xy9, ROW.ha3, ROW.sm7], { seconds: 48_600, text: "13h 30m" });

  // Bảng ngày giữ ngày 11/12; nháp không đổi.
  await expect(page).toHaveURL(/\/worklog-assistant\/chat\?date=2026-12-11$/);
  await expect(board(page)).toHaveAttribute("data-date", TODAY);
  await expect(page.getByTestId("worklog-board-entry")).toHaveCount(1);
  await expectMaiDraftUnchanged(page.request);
  // Một lần gọi AI bằng key của mai; Jira đọc đúng 2 lần (prompt + câu trả lời), không ghi.
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: MAI_AI.model });
  expect(await harness.jiraWorklogReads()).toBe(readsBefore + 2);
  expect(await harness.jiraCalls()).toBe(0);

  // Tải lại: câu trả lời giữ nguyên; GET /chat không có chữ AI, không bí mật.
  const chat = await chatOf(page.request);
  expect(chat.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  expect(chat.messages[1]).toMatchObject({ kind: "question", text: ANSWER.ac1 });
  expect(chat.text).not.toContain("99h");
  expectNoSecrets(chat.text, "GET /chat");
  expectNoSecrets(turn.body.text, "POST /chat/messages");
  expectNoSecrets(await page.content(), "HTML trang chat");
});

test("AC-2 Lọc theo ticket và theo dự án; một ngày; dự án không có", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await openChat(page, TODAY, 1);
  await harness.setWorklogAi([
    Q("worklogs", "2026-12-01", "2026-12-11", "sm-7", null, ""),
    Q("worklogs", "2026-12-07", "2026-12-11", null, "sao mai", ""),
    Q("worklogs", "2026-12-10", "2026-12-10", null, null, ""),
    Q("worklogs", null, null, null, "Biển Xanh", ""),
  ]);

  // Câu 1: lọc theo ticket (khoá chuẩn hoá chữ hoa).
  let reads = await harness.jiraWorklogReads();
  const t1 = await ask(page, "từ đầu tháng tôi log gì trên SM-7?", 2);
  await expectAnswer(t1, { type: "worklogs", status: "answered", text: ANSWER.byTicket, link: null, table: true });
  await expectLoggedTable(t1.ai, [ROW.sm7], { seconds: 7_200, text: "2h" });
  expect(await harness.jiraWorklogReads()).toBe(reads + 2);

  // Câu 2: lọc theo dự án trong bộ rule (ticket SM-1, SM-2 hoặc tiền tố SM): SM-1 và SM-7, không XY-9, HA-3.
  reads = await harness.jiraWorklogReads();
  const t2 = await ask(page, "tuần này dự án Sao Mai tôi log bao nhiêu?", 4);
  await expectAnswer(t2, { type: "worklogs", status: "answered", text: ANSWER.byProject, link: null, table: true });
  await expectLoggedTable(t2.ai, [ROW.sm1, ROW.sm7], { seconds: 32_400, text: "9h" });
  for (const k of ["XY-9", "HA-3"]) await expect(t2.ai.locator(`[data-testid="worklog-chat-logged-row"][data-issue-key="${k}"]`)).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(reads + 2);

  // Câu 3: một ngày không có worklog: chỉ chữ.
  reads = await harness.jiraWorklogReads();
  const t3 = await ask(page, "hôm qua tôi log được gì không?", 6);
  await expectAnswer(t3, { type: "worklogs", status: "answered", text: ANSWER.none, link: null, table: false });
  expect(await harness.jiraWorklogReads()).toBe(reads + 2);

  // Câu 4: dự án không có trong bộ rule: không đọc Jira cho câu trả lời.
  reads = await harness.jiraWorklogReads();
  const t4 = await ask(page, "dự án Biển Xanh log bao nhiêu rồi?", 8);
  await expectAnswer(t4, { type: "worklogs", status: "project_not_found", text: ANSWER.projectNotFound, link: "rules", table: false });
  expect(await harness.jiraWorklogReads()).toBe(reads + 1);

  expect((await harness.worklogAiCalls()).calls).toBe(4);
  await expectMaiDraftUnchanged(page.request);
});

test("AC-3 Hỏi ngày thiếu giờ: ngưỡng 7h, ngày nghỉ, hôm nay", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await openChat(page, TODAY, 1);
  await harness.setWorklogAi([Q("short_days", "2026-12-07", "2026-12-13", null, null, "Bạn thiếu 5 ngày")]);
  const reads = await harness.jiraWorklogReads();

  const turn = await ask(page, "tuần này tôi thiếu ngày nào?", 2);
  // 07/12 đúng 7h, 09/12 nghỉ, 11/12 hôm nay: không có trong danh sách (chữ so nguyên văn).
  await expectAnswer(turn, { type: "short_days", status: "answered", text: ANSWER.shortDays, link: "calendar", table: false });
  for (const l of ["- 08/12 (T3): đã log 3h, thiếu 4h", "- 10/12 (T5): đã log 0h, thiếu 7h", SHORT_NOTE]) await expect(turn.answer).toContainText(l);
  for (const absent of ["5 ngày", "- 07/12", "- 09/12", "- 11/12"]) await expect(turn.answer).not.toContainText(absent);
  await expect(page.getByText("Bạn thiếu 5 ngày")).toHaveCount(0);

  expect(await harness.jiraWorklogReads()).toBe(reads + 2);
  await expectMaiDraftUnchanged(page.request);
});

test("AC-4 Hỏi bộ rule: dự án log vào ticket nào, format ra sao; không đọc Jira", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await openChat(page, TODAY, 1);
  await harness.setWorklogAi([Q("rule", null, null, null, "sao mai", ""), Q("rule", null, null, null, null, "")]);

  let reads = await harness.jiraWorklogReads();
  const t1 = await ask(page, "dự án Sao Mai log vào ticket nào, format sao?", 2);
  await expectAnswer(t1, { type: "rule", status: "answered", text: ANSWER.ruleDetail, link: "rules", table: false });
  for (const l of ["Ticket log mặc định: SM-1", "họp → SM-2", "Mẫu tham chiếu: sao-mai/web#{số}", "tiền tố SM", INSTRUCTION]) await expect(t1.answer).toContainText(l);
  expect(await harness.jiraWorklogReads(), "rule: chỉ lần đọc của prompt").toBe(reads + 1);

  reads = await harness.jiraWorklogReads();
  const t2 = await ask(page, "bộ rule của tôi có những dự án nào?", 4);
  await expectAnswer(t2, { type: "rule", status: "answered", text: ANSWER.ruleList, link: "rules", table: false });
  await expect(t2.answer).toContainText("có 2 dự án");
  await expect(t2.answer).toContainText("- Hải Âu (kiểu A): chưa đặt ticket mặc định");
  expect(await harness.jiraWorklogReads(), "rule: chỉ lần đọc của prompt").toBe(reads + 1);

  // an: có key AI, chưa có bộ rule (chưa kết nối Jira).
  await actAs(harness, context, baseURL!, AN);
  await seedUserAiKey(page.request, AN_AI);
  await openChat(page, TODAY);
  await expect(messagesOf(page)).toHaveCount(0);
  await harness.setWorklogAi([Q("rule", null, null, null, "Sao Mai", "")]);
  const t3 = await ask(page, "dự án Sao Mai log vào đâu?", 2);
  await expectAnswer(t3, { type: "rule", status: "no_rule_set", text: ANSWER.noRuleSet, link: "rules", table: false });
  // an không thấy bộ rule của mai.
  await expect(t3.answer).not.toContainText("SM-1");
  expect(await harness.worklogAiCalls()).toEqual({ calls: 3, lastModel: AN_AI.model });
});

test("AC-5 Hỏi về người khác, câu không hỗ trợ, khoảng ngày không dùng được", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await openChat(page, TODAY, 1);
  const AI_X = "chuoi-ai-khong-ho-tro-QX";
  const AI_Y = "chuoi-ai-thieu-khoa-QY";
  await harness.setWorklogAi([
    Q("other_person", "2026-12-07", "2026-12-11", null, null, "An log 40h"),
    Q("unsupported", null, null, null, null, AI_X),
    { output: { kind: "question", message: AI_Y, operations: [] } },
    Q("worklogs", "2026-10-01", "2026-12-11", null, null, ""),
    Q("worklogs", "2026-12-14", "2026-12-18", null, null, ""),
    Q("worklogs", "2026-12-07", "2026-12-11", "SM 7", null, ""),
  ]);
  const reads = await harness.jiraWorklogReads();

  const cases: Array<{ q: string; type: QType; status: string; text: string }> = [
    { q: "tuần này An log bao nhiêu giờ?", type: "other_person", status: "answered", text: ANSWER.otherPerson },
    { q: "viết giúp tôi email xin nghỉ", type: "unsupported", status: "answered", text: ANSWER.unsupported },
    { q: "tôi có được tăng lương không?", type: "unsupported", status: "answered", text: ANSWER.unsupported },
    { q: "từ tháng 10 tới giờ tôi log bao nhiêu?", type: "worklogs", status: "range_too_long", text: ANSWER.rangeTooLong },
    { q: "tuần sau tôi log bao nhiêu?", type: "worklogs", status: "range_future", text: ANSWER.rangeFuture },
    { q: "tuần này tôi log gì trên SM 7?", type: "worklogs", status: "ticket_invalid", text: ANSWER.ticketInvalid },
  ];
  for (const [i, c] of cases.entries()) {
    const turn = await ask(page, c.q, 2 * (i + 1));
    await expectAnswer(turn, { type: c.type, status: c.status, text: c.text, link: null, table: false });
  }
  await expect(page.getByText("40h")).toHaveCount(0);
  for (const hidden of [AI_X, AI_Y]) await expect(page.getByText(hidden)).toHaveCount(0);

  // Sáu lượt được lưu (12 tin); mỗi lượt chỉ đọc Jira cho prompt; nháp không đổi.
  const chat = await chatOf(page.request);
  expect(chat.messages).toHaveLength(12);
  for (const hidden of ["40h", AI_X, AI_Y]) expect(chat.text, `GET /chat chứa ${hidden}`).not.toContain(hidden);
  expect(await harness.jiraWorklogReads()).toBe(reads + 6);
  expect((await harness.worklogAiCalls()).calls).toBe(6);
  await expect(page.getByTestId("worklog-chat-logged-table")).toHaveCount(0);
  await expectMaiDraftUnchanged(page.request);
});

test("AC-6 Chỉ dữ liệu của chính người hỏi; Jira chưa kết nối hoặc lỗi", async ({ page, context, baseURL, harness, playwright }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  const MAI_SEEDED_Q = "câu hỏi riêng của mai QM";
  // mai đã có một lượt câu hỏi (dữ liệu của mai trong khung chat của mai).
  await harness.setWorklogAi([Q("worklogs", "2026-12-07", "2026-12-11", null, null, "")]);
  expectStatus(await send(page.request, "POST", CHAT_MESSAGES_API, { text: MAI_SEEDED_Q, boardDate: TODAY }), 200, "seed lượt của mai");

  // an: có key AI, chưa kết nối Jira.
  await actAs(harness, context, baseURL!, AN);
  await seedUserAiKey(page.request, AN_AI);
  await openChat(page, TODAY);
  await expect(messagesOf(page)).toHaveCount(0);
  await harness.setWorklogAi([Q("worklogs", "2026-12-07", "2026-12-11", null, null, "")]);
  let reads = await harness.jiraWorklogReads();
  const tAn = await ask(page, "tuần này tôi log bao nhiêu?", 2);
  await expectAnswer(tAn, { type: "worklogs", status: "jira_unavailable", reason: "not_connected", text: ANSWER.notConnected, link: "jira_connection", table: false });
  expect(await harness.jiraWorklogReads(), "chưa kết nối Jira: không đọc").toBe(reads);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 2, lastModel: AN_AI.model });
  // Không thấy worklog hay tin của mai.
  for (const k of [...Object.keys(SUMMARY), MAI_SEEDED_Q]) await expect(page.getByText(k)).toHaveCount(0);
  const anChat = await chatOf(page.request);
  expect(anChat.messages).toHaveLength(2);
  expect(anChat.messages[1]).toMatchObject({ kind: "question", text: ANSWER.notConnected });
  for (const k of [...Object.keys(SUMMARY), MAI_SEEDED_Q, JIRA_URL]) expect(anChat.text, `GET /chat của an chứa ${k}`).not.toContain(k);

  // mai: Jira trả lỗi 500.
  await actAs(harness, context, baseURL!, MAI);
  await harness.setJiraWorklogs({ token: T_MAI, status: 500 });
  await openChat(page, TODAY);
  await expect(messagesOf(page)).toHaveCount(2, T10);
  await harness.setWorklogAi([Q("short_days", null, null, null, null, "")]);
  reads = await harness.jiraWorklogReads();
  const tMai = await ask(page, "tuần này thiếu ngày nào?", 4);
  await expectAnswer(tMai, { type: "short_days", status: "jira_unavailable", reason: "jira_read_failed", text: ANSWER.jiraReadFailed, link: null, table: false });
  expect(await harness.jiraWorklogReads()).toBe(reads + 2);
  const maiChat = await chatOf(page.request);
  expect(maiChat.messages).toHaveLength(4);
  expect(maiChat.messages[3]).toMatchObject({ kind: "question", text: ANSWER.jiraReadFailed });
  expectNoSecrets(maiChat.text, "GET /chat của mai");
  await expectMaiDraftUnchanged(page.request);

  // khach (không được cấp tool): 403.
  const khachApi = await requestAs(playwright, harness, baseURL!, KHACH);
  try {
    expectStatus(await send(khachApi, "POST", CHAT_MESSAGES_API, { text: "tuần này tôi log bao nhiêu?", boardDate: TODAY }), 403, "khach POST /chat/messages");
  } finally {
    await khachApi.dispose();
  }
  expect((await harness.worklogAiCalls()).calls).toBe(3);
});

test("AC-7 Câu trả lời là ảnh chụp, giữ qua tải lại, theo luồng chat của 095", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await asReadyMai(harness, page, context, baseURL!);
  await openChat(page, TODAY, 1);
  await harness.setWorklogAi([Q("worklogs", "2026-12-07", "2026-12-13", null, null, "")]);
  const first = await ask(page, "tuần này tôi log bao nhiêu giờ?", 2);
  await expectAnswer(first, { type: "worklogs", status: "answered", text: ANSWER.ac1, link: null, table: true });

  // Jira có thêm SM-7 1h ngày 10/12; tải lại: tin cũ vẫn là ảnh chụp lúc 10:00.
  await harness.setJiraWorklogs({ token: T_MAI, issues: W_PLUS });
  await openChat(page, TODAY, 1);
  await expect(messagesOf(page)).toHaveCount(2, T10);
  const old = messagesOf(page).nth(1);
  await expect(old).toHaveAttribute("data-kind", "question");
  await expect(old.getByTestId("worklog-chat-answer")).toContainText(ANSWER.ac1);
  await expectLoggedTable(old, [ROW.sm1, ROW.xy9, ROW.ha3, ROW.sm7], { seconds: 48_600, text: "13h 30m" });

  // Hỏi lại: đọc Jira mới, 5 worklog, 14h 30m.
  await harness.setWorklogAi([Q("worklogs", "2026-12-07", "2026-12-13", null, null, "")]);
  const again = await ask(page, "tuần này tôi log bao nhiêu giờ?", 4);
  await expectAnswer(again, { type: "worklogs", status: "answered", text: ANSWER.ac7, link: null, table: true });
  await expectLoggedTable(again.ai, [ROW.sm1, ROW.xy9, ROW.ha3, ROW.sm7a, ROW.sm7], { seconds: 52_200, text: "14h 30m" });
  // Tin cũ không đổi.
  await expect(messagesOf(page).nth(1).getByTestId("worklog-chat-logged-total")).toHaveAttribute("data-total-seconds", "48600");

  // "Chat mới": khung chat trống; nháp không đổi.
  const newBtn = page.getByTestId("worklog-chat-new");
  await expect(newBtn).toBeEnabled();
  await newBtn.click();
  const confirm = page.getByTestId("worklog-chat-new-confirm");
  await expect(confirm).toHaveText(NEW_CHAT);
  const resP = page.waitForResponse(isApi("POST", CHAT_NEW_API), T10);
  await confirm.click();
  expectStatus(await bodyOf(await resP), 200, "POST /chat/new");
  await expect(messagesOf(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-chat-empty")).toBeVisible();
  expect((await chatOf(page.request)).messages).toEqual([]);
  await expectMaiDraftUnchanged(page.request);
  await expect(page.getByTestId("worklog-board-entry")).toHaveCount(1);
});
