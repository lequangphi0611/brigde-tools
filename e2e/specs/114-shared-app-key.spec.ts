// @story: 114
import { test, expect, type Harness, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Key chung (114): người dùng chưa có key AI riêng thì tool AI của app (soạn log bằng chat 095, Cải thiện instruction 098) dùng
 * key của app; trang Key AI (`/account/ai-key`) cho biết key đang dùng (`account-ai-key-in-use`, route đọc riêng
 * `GET /api/account/ai-key/in-use`); Notice `key_not_set` đổi thân câu; Cài đặt AI nói rõ key của app là key chung.
 *
 * Không có endpoint harness mới (spec D-7): key của app seed bằng `PUT /api/admin/ai-settings/app-key` (như 073), base URL bằng
 * `PUT /api/admin/ai-settings/base-url`, AI giả bằng `setWorklogAi`, key đã dùng đọc bằng `worklogAiCalls().lastModel` (model của
 * credential của lần gọi cuối: "app-m" = key của app, "m1" = key riêng của mem1), mất khoá chủ bằng `setAiMasterKey("lost")`.
 * Jira và bộ rule như e2e 095/098, bằng API thật với phiên của chính người dùng.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const ADMIN = "fake-user";
const MEM1 = "mem1";
const PASSWORD = "mat-khau-thanh-vien-1";

const ACCOUNT_URL = "/account/ai-key";
const ACCOUNT_API = "/api/account/ai-key";
const IN_USE_API = "/api/account/ai-key/in-use";
const ADMIN_AI = "/api/admin/ai-settings";
const ADMIN_AI_URL = "/admin/ai-settings";
const API = "/api/worklog-assistant";
const CHAT_URL = "/worklog-assistant/chat";
const RULES_URL = "/worklog-assistant/rules";
const CHAT_API = `${API}/chat`;
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const REVIEW_API = `${API}/rules/instruction-review`;

// ---- Dữ liệu giả (quy ước đầu mục Acceptance criteria của spec 114) ----

const APPTOKEN = "sk-app-0123456789abcdefAAAA";
const APP_MODEL = "app-m";
const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
const USER_MODEL = "m1";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
/** "Không chứa bí mật" của spec 114. */
const SECRETS = [APPTOKEN, TOKEN1, "0123456789abcdef", URL_, HOST, "sk-…AAAA", APP_MODEL];

/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN (như 095/098). */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";

const JIRA_URL = "https://jira.e2e.test";
/** PAT giả, không bao giờ là PAT thật. */
const T_MEM1 = "e2e-pat-mem1-0123456789abcdefWXYZ";
const J_MEM1 = { key: "JIRAUSER11401", name: "mem1.jira-zq", displayName: "Mem One (Jira)" };

/** Bộ rule của mem1 (như 095): dự án "Sao Mai" kiểu B, ticket log mặc định SM-1. */
const RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
    referencePatterns: ["sao-mai/{tên}#{số}"],
  },
];
const INSTRUCTION = "Họp: log vào ticket họp, làm tròn 15 phút";

// ---- Đầu ra AI giả ----

const CHAT_TEXT = "sáng sửa form đăng nhập sao-mai/web#12 1h30";
const OPS_MESSAGE = "Mình đã thêm 1 dòng.";
const OPS_ADD: WorklogAiStep = {
  output: {
    kind: "operations",
    message: OPS_MESSAGE,
    operations: [
      { op: "add", entryId: null, entry: { date: TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form đăng nhập" } },
    ],
  },
};
const CLARIFY = (message: string): WorklogAiStep => ({ output: { kind: "clarify", message, operations: [] } });

const VAGUE = { kind: "vague", text: "\"làm tròn 15 phút\" chưa rõ làm tròn lên hay xuống.", project: null };
const REWRITE = "Họp: log vào ticket họp; làm tròn lên bội số 15 phút.";
const REVIEW_STEP: WorklogAiStep = { output: { findings: [VAGUE], rewrite: REWRITE } };

// ---- Copy chính xác (mục UI của spec 114, GATE 2) ----

const IN_USE = {
  user: {
    title: "Tool AI đang dùng key của bạn",
    body: "Các tool AI của app gọi LiteLLM bằng key bạn đã lưu bên dưới. Nếu bạn xoá key này, tool dùng key chung của app (nếu app có).",
  },
  app: {
    title: "Tool AI đang dùng key chung của app",
    body: "Bạn chưa lưu key riêng nên các tool AI của app dùng key chung của app; LiteLLM tính chi tiêu vào key của app. Lưu key riêng bên dưới thì tool chuyển sang key của bạn.",
  },
  key_not_set: {
    title: "Tool AI chưa dùng được",
    body: "Bạn chưa lưu key riêng và app chưa có key chung dùng được. Lưu key của bạn bên dưới, hoặc báo admin.",
  },
  key_needs_reentry: {
    title: "Tool AI chưa dùng được",
    body: "Key bạn đã lưu cần nhập lại, và app không dùng key chung thay cho key này. Nhập lại key bên dưới, hoặc xoá key của bạn để dùng key chung của app (nếu app có).",
  },
} as const;
type InUseWant = "user" | "app" | "key_not_set" | "key_needs_reentry";
const IN_USE_LOADING = "Đang tải key đang dùng…";
const IN_USE_ERROR = { title: "Không tải được key đang dùng", body: "Phần còn lại của trang vẫn dùng được. Kiểm tra app còn chạy rồi thử lại." };
const RETRY = "Thử lại";

/** 073 (đã khoá): giữ nguyên trong hộp xoá key cá nhân. */
const DELETE_BODY =
  "Sau khi xoá, các tool AI của app không gọi được LiteLLM bằng key của bạn nữa cho tới khi bạn lưu key mới. Key của app không bị ảnh hưởng. Không hoàn tác được: muốn dùng lại phải dán lại key.";
const DELETE_SHARED = "Trong lúc đó, các tool AI dùng key chung của app nếu app có key chung dùng được.";

const KEY_NOT_SET_TITLE = "Chưa có key AI của bạn";
const CHAT_KEY_NOT_SET_BODY = "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI để bắt đầu, hoặc báo admin.";
const RULES_KEY_NOT_SET_BODY = "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin.";
const OLD_PHRASE = "không dùng key của app";
/** 095 (đã khoá): các Notice khác giữ nguyên. */
const CHAT_KEY_NEEDS_REENTRY = { title: "Cần nhập lại key AI", body: "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI để chat tiếp." };
const CHAT_KEY_REJECTED = {
  title: "AI từ chối key của bạn",
  body: "Key AI của bạn bị từ chối, có thể đã hết hạn hoặc bị thu hồi. Kiểm tra hoặc thay key ở trang Key AI rồi gửi lại.",
};
const AI_KEY_LINK = "Mở trang Key AI";
/** 095 mục UI: câu lỗi lượt `ai_failed failed`. */
const TURN_FAILED = "Gọi AI không thành công. Gửi lại sau; nếu vẫn lỗi, báo admin.";

/** Cài đặt AI. */
const SHARED_NOTE =
  "Key này cũng là key chung: người dùng chưa lưu key AI riêng dùng nó cho các tool AI của app, và LiteLLM tính chi tiêu của họ vào key này.";
const APP_DELETE_TITLE = "Xoá key của app?";
/** 068 AC-13 (đã khoá): giữ nguyên trong hộp xoá key của app. */
const APP_DELETE_BODY =
  "Sau khi xoá, app không gọi được LiteLLM bằng key này nữa cho tới khi lưu key mới. Base URL vẫn giữ. Không hoàn tác được: muốn dùng lại phải dán lại key.";
const APP_DELETE_SHARED = "Người dùng chưa lưu key AI riêng sẽ không dùng được các tool AI của app cho tới khi app có key mới hoặc họ lưu key riêng.";

// ---- HTTP (dựng "Given") ----

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: APIResponse | Response): Promise<Body> {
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
function expectNoSecrets(text: string, label: string) {
  for (const s of SECRETS) expect(text, `${label} chứa ${s}`).not.toContain(s);
}

/** Context request riêng mang phiên của `username` (không đụng cookie của page). */
async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}
/** Page (và `page.request`) đổi sang phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
async function createMember(harness: Harness, tools: Array<{ tool: string }>) {
  await harness.createAccount({ username: MEM1, password: PASSWORD, role: "member" });
  if (tools.length > 0) await harness.setAccess(MEM1, tools);
}

async function seedBaseUrl(adminApi: APIRequestContext) {
  expectStatus(await send(adminApi, "PUT", `${ADMIN_AI}/base-url`, { baseUrl: URL_ }), 200, "seed base URL");
}
async function seedAppKey(adminApi: APIRequestContext) {
  expectStatus(await send(adminApi, "PUT", `${ADMIN_AI}/app-key`, { token: APPTOKEN, model: APP_MODEL }), 200, "seed key của app");
}
async function setProvider(adminApi: APIRequestContext, provider: "claude-cli" | "anthropic-api") {
  expectStatus(await send(adminApi, "PUT", `${ADMIN_AI}/provider`, { provider }), 200, `radio provider = ${provider}`);
}
async function deleteAppKey(adminApi: APIRequestContext) {
  expectStatus(await send(adminApi, "DELETE", `${ADMIN_AI}/app-key`, {}), 200, "xoá key của app");
}
async function appKeyState(adminApi: APIRequestContext): Promise<string> {
  const body = await send(adminApi, "GET", ADMIN_AI);
  expectStatus(body, 200, `GET ${ADMIN_AI}`);
  return (body.json as { appKey: { state: string } }).appKey.state;
}
async function seedUserKey(api: APIRequestContext) {
  expectStatus(await send(api, "PUT", ACCOUNT_API, { token: TOKEN1, model: USER_MODEL }), 200, "seed key riêng");
}
async function userKeyState(api: APIRequestContext): Promise<string> {
  const body = await send(api, "GET", ACCOUNT_API);
  expectStatus(body, 200, `GET ${ACCOUNT_API}`);
  return (body.json as { key: { state: string } }).key.state;
}
/** `GET /api/account/ai-key/in-use`: 200, no-store, đúng body, không bí mật. */
async function expectInUseApi(api: APIRequestContext, want: unknown) {
  const res = await api.get(IN_USE_API);
  const body = await bodyOf(res);
  expectStatus(body, 200, `GET ${IN_USE_API}`);
  expect(res.headers()["cache-control"] ?? "", `GET ${IN_USE_API} Cache-Control`).toContain("no-store");
  expect(body.json, `GET ${IN_USE_API}`).toEqual(want);
  expectNoSecrets(body.text, `GET ${IN_USE_API}`);
}

/**
 * Given worklog (như 095/098): đồng hồ NOW; admin (phiên hiện tại của `page`) đặt địa chỉ Jira, base URL AI và (tuỳ chọn) key của
 * app; mem1 được cấp Worklog Assistant. Rồi `page` chuyển sang mem1: kết nối Jira, bộ rule phiên bản 2 có instruction.
 */
async function worklogGiven(harness: Harness, page: Page, context: BrowserContext, baseURL: string, opts: { appKey: boolean }) {
  await harness.setClock(NOW);
  expectStatus(await send(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL }), 200, "seed địa chỉ Jira");
  await seedBaseUrl(page.request);
  if (opts.appKey) await seedAppKey(page.request);
  await harness.setJiraMyself({ token: T_MEM1, user: J_MEM1 });
  await createMember(harness, [{ tool: TOOL }]);
  await actAs(harness, context, baseURL, MEM1);
  expectStatus(await send(page.request, "PUT", `${API}/connection`, { token: T_MEM1 }), 200, "seed kết nối Jira");
  expectStatus(await send(page.request, "PUT", RULES_API, { baseVersion: null, rows: RULES }), 200, "seed bộ rule v1");
  expectStatus(await send(page.request, "PUT", RULES_API, { baseVersion: 1, rows: RULES, instruction: INSTRUCTION }), 200, "seed bộ rule v2");
}

/** Ghi lại thân JSON của mọi response `/api/*` mà trang nhận (bỏ luồng đẩy `/api/events`). */
function recordApiBodies(page: Page): () => Promise<Array<{ url: string; text: string }>> {
  const pending: Array<Promise<{ url: string; text: string }>> = [];
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (!path.startsWith("/api/") || path === "/api/events") return;
    if (!(r.headers()["content-type"] ?? "").includes("application/json")) return;
    pending.push(r.text().then((text) => ({ url: path, text }), () => ({ url: path, text: "" })));
  });
  return () => Promise.all(pending);
}
async function expectPageHasNoSecrets(page: Page, label: string) {
  const html = await page.content();
  const text = await page.locator("body").innerText();
  for (const s of SECRETS) {
    expect(html, `HTML ${label} chứa ${s}`).not.toContain(s);
    expect(text, `chữ trang ${label} chứa ${s}`).not.toContain(s);
  }
}

// ---- Tương tác như người dùng: chat (095) ----

const pathOf = (url: string) => new URL(url).pathname;
async function waitFor(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<Body> {
  const resP = page.waitForResponse((r) => r.request().method() === method && pathOf(r.url()) === path, T10);
  await action();
  return bodyOf(await resP);
}
const chatInput = (page: Page) => page.getByTestId("worklog-chat-input");
const sendBtn = (page: Page) => page.getByTestId("worklog-chat-send");
const chatNotice = (page: Page) => page.getByTestId("worklog-chat-ai-notice");
const chatKeyLink = (page: Page) => page.getByTestId("worklog-chat-ai-key-link");

async function openChat(page: Page) {
  await page.goto(CHAT_URL);
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-board")).toHaveAttribute("data-date", TODAY, T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
async function sendChat(page: Page, text: string): Promise<Body> {
  await chatInput(page).fill(text);
  await expect(sendBtn(page)).toBeEnabled();
  return waitFor(page, "POST", CHAT_MESSAGES_API, () => sendBtn(page).click());
}
async function resend(page: Page): Promise<Body> {
  await expect(sendBtn(page)).toBeEnabled(T10);
  return waitFor(page, "POST", CHAT_MESSAGES_API, () => sendBtn(page).click());
}
async function chatAiOf(api: APIRequestContext): Promise<string> {
  const body = await send(api, "GET", CHAT_API);
  expectStatus(body, 200, `GET ${CHAT_API}`);
  expectNoSecrets(body.text, `GET ${CHAT_API}`);
  return (body.json as { ai: string }).ai;
}
async function expectChatNotice(page: Page, reason: string, copy: { title: string; body: string }) {
  await expect(chatNotice(page)).toBeVisible(T10);
  await expect(chatNotice(page)).toHaveAttribute("data-reason", reason);
  await expect(chatNotice(page)).toContainText(copy.title);
  await expect(chatNotice(page)).toContainText(copy.body);
  await expect(chatKeyLink(page)).toHaveText(AI_KEY_LINK);
  await expect(chatKeyLink(page)).toHaveAttribute("href", ACCOUNT_URL);
}

// ---- Tương tác như người dùng: Cải thiện instruction (098) ----

const reviewDialog = (page: Page) => page.getByTestId("worklog-rules-review");
async function openRules(page: Page) {
  await page.goto(RULES_URL);
  await expect(page.getByTestId("worklog-rules")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-rules-instruction")).toHaveValue(INSTRUCTION);
}
async function clickImprove(page: Page): Promise<Body> {
  const btn = page.getByTestId("worklog-rules-instruction-improve");
  await expect(btn).toBeEnabled(T10);
  return waitFor(page, "POST", REVIEW_API, () => btn.click());
}

// ---- Tương tác như người dùng: trang Key AI (073) ----

const tid = (page: Page, id: string) => page.getByTestId(`account-ai-key-${id}`);
const inUse = (page: Page) => tid(page, "in-use");

async function openAccount(page: Page) {
  await page.goto(ACCOUNT_URL);
  await expect(page.getByTestId("account-ai-key-page")).toBeVisible(T10);
  await expect(tid(page, "block")).toBeVisible(T10);
}
async function expectKeyState(page: Page, state: "not_set" | "set" | "needs_reentry") {
  await expect(tid(page, "state")).toHaveAttribute("data-state", state, T10);
}
async function saveKeyViaPage(page: Page) {
  await tid(page, "token-input").fill(TOKEN1);
  await tid(page, "model-input").fill(USER_MODEL);
  const done = page.waitForResponse((r) => pathOf(r.url()) === ACCOUNT_API && r.request().method() === "PUT", T10);
  await tid(page, "save").click();
  expect((await done).status(), "PUT key riêng").toBe(200);
  await expectKeyState(page, "set");
}
/**
 * Xoá key riêng qua hộp xác nhận. `checkCopy`: kiểm câu thêm của 114 trong hộp (DELETE_BODY giữ nguyên, `aria-describedby` của hộp
 * trỏ cả câu mới).
 */
async function deleteKeyViaPage(page: Page, opts: { checkCopy: boolean }) {
  await tid(page, "delete").click();
  const dialog = tid(page, "delete-dialog");
  await expect(dialog).toBeVisible(T10);
  if (opts.checkCopy) await expectDeleteCopy(dialog, page);
  const done = page.waitForResponse((r) => pathOf(r.url()) === ACCOUNT_API && r.request().method() === "DELETE", T10);
  await tid(page, "delete-confirm").click();
  expect((await done).status(), "DELETE key riêng").toBe(200);
  await expect(dialog).toBeHidden(T10);
  await expectKeyState(page, "not_set");
}
async function expectDeleteCopy(dialog: Locator, page: Page) {
  await expect(dialog).toContainText(DELETE_BODY);
  const shared = tid(page, "delete-shared");
  await expect(shared).toHaveText(DELETE_SHARED);
  const sharedId = await shared.getAttribute("id");
  expect(sharedId, "câu key chung trong hộp xoá cần id cho aria-describedby").toBeTruthy();
  const escaped = (sharedId ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await expect(dialog).toHaveAttribute("aria-describedby", new RegExp(`(^|\\s)${escaped}(\\s|$)`));
}
/** Phần tử "key đang dùng": `data-source`, `data-reason` (chỉ khi none), Notice `role="status"`, copy theo mục UI. */
async function expectInUse(page: Page, want: InUseWant) {
  const el = inUse(page);
  const source = want === "user" || want === "app" ? want : "none";
  await expect(el).toHaveAttribute("data-source", source, T10);
  if (source === "none") await expect(el).toHaveAttribute("data-reason", want);
  else await expect(el).not.toHaveAttribute("data-reason", /.*/);
  await expect(el).toHaveAttribute("role", "status");
  await expect(el).toContainText(IN_USE[want].title);
  await expect(el).toContainText(IN_USE[want].body);
}
async function expectBefore(a: Locator, b: Locator, label: string) {
  const handle = await b.elementHandle();
  const before = await a.evaluate((el, other) => !!other && (el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, handle);
  expect(before, label).toBe(true);
}
/** Người dùng rời tab rồi quay lại (focus): sự kiện mà tải lại nền của TanStack Query nghe (như 093). */
async function refocus(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
      if (!h) window.dispatchEvent(new Event("focus"));
    }, hidden);
  }
}

// ---------------------------------------------------------------------------

test("AC-1 Chưa có key riêng: tool AI chạy bằng key chung của app", async ({ page, context, baseURL, harness }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: true });
  const bodies = recordApiBodies(page);
  expect(await userKeyState(page.request)).toBe("not_set");

  // Soạn log bằng chat: không có Notice thiếu key; GET /chat báo ai = "ready".
  await openChat(page);
  await expect(chatNotice(page)).toHaveCount(0);
  await expect(chatInput(page)).toBeEnabled();
  expect(await chatAiOf(page.request)).toBe("ready");

  await harness.setWorklogAi([OPS_ADD]);
  const turn = await sendChat(page, CHAT_TEXT);
  expectStatus(turn, 200, "lượt chat bằng key chung");
  await expect(page.getByTestId("worklog-chat-message")).toHaveCount(2, T10);
  await expect(page.getByTestId("worklog-chat-message").nth(1)).toContainText(OPS_MESSAGE);
  const entries = page.getByTestId("worklog-board-entry");
  await expect(entries).toHaveCount(1, T10);
  await expect(entries.nth(0).getByTestId("worklog-board-entry-ticket")).toHaveValue("SM-1");
  await expect(entries.nth(0).getByTestId("worklog-board-entry-description")).toHaveValue("Sửa form đăng nhập");
  const drafts = await send(page.request, "GET", `${DRAFTS_API}?date=${TODAY}`);
  expectStatus(drafts, 200, "GET /drafts");
  expect(drafts.json).toEqual({
    date: TODAY,
    today: TODAY,
    version: 1,
    entries: [
      { id: 1, date: TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form đăng nhập", ticketSource: "rules", fromAi: true },
    ],
  });
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: APP_MODEL });
  await expectPageHasNoSecrets(page, "chat");

  // Cải thiện instruction bằng AI: đề xuất hiện như 098, cũng bằng key chung.
  await harness.setWorklogAi([REVIEW_STEP]);
  await openRules(page);
  const review = await clickImprove(page);
  expectStatus(review, 200, "Cải thiện instruction bằng key chung");
  expect(review.json).toEqual({ instruction: INSTRUCTION, findings: [VAGUE], rewrite: REWRITE });
  await expect(reviewDialog(page)).toHaveAttribute("data-state", "result", T10);
  await expect(page.getByTestId("worklog-rules-review-proposal")).toHaveValue(REWRITE);
  await expect(page.getByTestId("worklog-rules-review-ai-notice")).toHaveCount(0);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 2, lastModel: APP_MODEL });
  await expectPageHasNoSecrets(page, "bộ rule");

  for (const b of await bodies()) expectNoSecrets(b.text, `response ${b.url}`);
});

test("AC-2 Có key riêng thì luôn dùng key riêng; xoá key riêng thì lượt sau dùng key chung", async ({ page, context, baseURL, harness }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: true });
  await seedUserKey(page.request);

  // Key riêng đã lưu: dùng key riêng dù key của app đã lưu.
  await harness.setWorklogAi([CLARIFY("Bạn làm việc đó bao lâu?")]);
  await openChat(page);
  expectStatus(await sendChat(page, "sáng sửa form đăng nhập"), 200, "lượt chat bằng key riêng");
  expect((await harness.worklogAiCalls()).lastModel).toBe(USER_MODEL);

  // Xoá key riêng trên trang Key AI (không khởi động lại app): lượt sau dùng key chung.
  await openAccount(page);
  await deleteKeyViaPage(page, { checkCopy: false });
  await harness.setWorklogAi([CLARIFY("Việc đó thuộc dự án nào?")]);
  await openChat(page);
  await expect(chatNotice(page)).toHaveCount(0);
  expectStatus(await sendChat(page, "chiều review PR"), 200, "lượt chat sau khi xoá key riêng");
  expect(await harness.worklogAiCalls()).toEqual({ calls: 2, lastModel: APP_MODEL });

  // Lưu lại key riêng: lượt sau về key riêng.
  await openAccount(page);
  await saveKeyViaPage(page);
  await harness.setWorklogAi([CLARIFY("Bạn họp bao lâu?")]);
  await openChat(page);
  expectStatus(await sendChat(page, "họp daily"), 200, "lượt chat sau khi lưu lại key riêng");
  expect(await harness.worklogAiCalls()).toEqual({ calls: 3, lastModel: USER_MODEL });
});

test("AC-3 Key riêng cần nhập lại: không rơi sang key chung", async ({ page, context, baseURL, harness, playwright }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: true });
  await seedUserKey(page.request);

  // Khoá chủ mất; admin lưu lại base URL và key của app (tạo khoá chủ mới). Key riêng của mem1 vẫn cần nhập lại.
  await harness.setAiMasterKey("lost");
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  await seedBaseUrl(adminApi);
  await seedAppKey(adminApi);
  expect(await appKeyState(adminApi)).toBe("set");
  await adminApi.dispose();
  expect(await userKeyState(page.request)).toBe("needs_reentry");

  await openChat(page);
  await expectChatNotice(page, "key_needs_reentry", CHAT_KEY_NEEDS_REENTRY);
  await expect(chatInput(page)).toBeDisabled();
  await expect(sendBtn(page)).toBeDisabled();
  const blocked = await send(page.request, "POST", CHAT_MESSAGES_API, { text: "sửa form 1h", boardDate: TODAY });
  expectStatus(blocked, 409, "ai_unavailable key_needs_reentry");
  expect(blocked.json).toEqual({ error: "ai_unavailable", reason: "key_needs_reentry" });
  expect((await harness.worklogAiCalls()).calls).toBe(0);

  // Trang Key AI: key đang dùng = chưa dùng được vì key riêng cần nhập lại; nằm sau câu giới thiệu, trước Notice nhập lại.
  await openAccount(page);
  await expectKeyState(page, "needs_reentry");
  await expectInUse(page, "key_needs_reentry");
  await expectBefore(tid(page, "intro"), inUse(page), "key đang dùng nằm sau câu giới thiệu");
  await expectBefore(inUse(page), tid(page, "reentry"), "key đang dùng nằm trước Notice nhập lại");
  await expectInUseApi(page.request, { source: "none", reason: "key_needs_reentry" });
  await expectPageHasNoSecrets(page, "Key AI");
});

test("AC-4 Không có key nào dùng được: Notice key_not_set với câu mới", async ({ page, context, baseURL, harness, playwright }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: false });

  // Chat: Notice key_not_set với thân mới, link tới trang Key AI; không gọi AI.
  await openChat(page);
  await expectChatNotice(page, "key_not_set", { title: KEY_NOT_SET_TITLE, body: CHAT_KEY_NOT_SET_BODY });
  await expect(chatNotice(page)).not.toContainText(OLD_PHRASE);
  await expect(chatInput(page)).toBeDisabled();
  const noKey = await send(page.request, "POST", CHAT_MESSAGES_API, { text: "sửa form 1h", boardDate: TODAY });
  expectStatus(noKey, 409, "ai_unavailable key_not_set");
  expect(noKey.json).toEqual({ error: "ai_unavailable", reason: "key_not_set" });
  expect((await harness.worklogAiCalls()).calls).toBe(0);

  // Cải thiện instruction: 409 key_not_set, Notice với thân mới và link.
  await openRules(page);
  const review = await clickImprove(page);
  expectStatus(review, 409, "review key_not_set");
  expect(review.json).toEqual({ error: "ai_unavailable", reason: "key_not_set" });
  await expect(reviewDialog(page)).toHaveAttribute("data-state", "ai-unavailable", T10);
  const notice = page.getByTestId("worklog-rules-review-ai-notice");
  await expect(notice).toHaveAttribute("data-reason", "key_not_set", T10);
  await expect(notice).toContainText(KEY_NOT_SET_TITLE);
  await expect(notice).toContainText(RULES_KEY_NOT_SET_BODY);
  await expect(notice).not.toContainText(OLD_PHRASE);
  const link = page.getByTestId("worklog-rules-review-ai-key-link");
  await expect(link).toHaveText(AI_KEY_LINK);
  await expect(link).toHaveAttribute("href", ACCOUNT_URL);
  expect((await harness.worklogAiCalls()).calls).toBe(0);

  // Key của app "Cần nhập lại" (khoá chủ mất, admin chỉ lưu lại base URL): vẫn key_not_set, không gọi AI.
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  await seedAppKey(adminApi);
  await harness.setAiMasterKey("lost");
  await seedBaseUrl(adminApi);
  expect(await appKeyState(adminApi)).toBe("needs_reentry");
  await adminApi.dispose();
  const stillNoKey = await send(page.request, "POST", CHAT_MESSAGES_API, { text: "sửa form 1h", boardDate: TODAY });
  expectStatus(stillNoKey, 409, "ai_unavailable key_not_set (key app cần nhập lại)");
  expect(stillNoKey.json).toEqual({ error: "ai_unavailable", reason: "key_not_set" });
  expect((await harness.worklogAiCalls()).calls).toBe(0);
});

test("AC-5 Trang Key AI cho biết key đang dùng; Kiểm thử vẫn chỉ key cá nhân", async ({ page, context, baseURL, harness, playwright }) => {
  await seedBaseUrl(page.request);
  await seedAppKey(page.request);
  await createMember(harness, []);
  await actAs(harness, context, baseURL!, MEM1);
  const bodies = recordApiBodies(page);

  // Đang tải rồi lỗi tải: phần tử riêng báo, khối Key AI vẫn dùng được; "Thử lại" tải lại.
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = () => r();
  });
  const inUseRoute = `**${IN_USE_API}`;
  await page.route(inUseRoute, async (route) => {
    await gate;
    await route.abort();
  });
  await openAccount(page);
  await expectKeyState(page, "not_set");
  await expect(inUse(page)).toHaveAttribute("data-state", "loading", T10);
  await expect(inUse(page)).toHaveAttribute("aria-busy", "true");
  await expect(inUse(page)).not.toHaveAttribute("data-source", /.*/);
  await expect(inUse(page)).toContainText(IN_USE_LOADING);
  release();
  await expect(inUse(page)).toHaveAttribute("data-state", "error", T10);
  await expect(inUse(page)).toContainText(IN_USE_ERROR.title);
  await expect(inUse(page)).toContainText(IN_USE_ERROR.body);
  await expect(inUse(page)).not.toHaveAttribute("data-source", /.*/);
  await expect(tid(page, "token-input")).toBeEditable();
  await page.unroute(inUseRoute);
  const retry = tid(page, "in-use-retry");
  await expect(retry).toHaveText(RETRY);
  await retry.click();

  // Key chung của app; phần tử nằm ngay sau câu giới thiệu.
  await expectInUse(page, "app");
  await expectBefore(tid(page, "intro"), inUse(page), "key đang dùng nằm sau câu giới thiệu");
  await expectInUseApi(page.request, { source: "app" });
  const view = await send(page.request, "GET", ACCOUNT_API);
  expectStatus(view, 200, `GET ${ACCOUNT_API}`);
  expect(view.json).toEqual({ key: { state: "not_set" }, appBaseUrl: "set" });
  const check = await send(page.request, "POST", `${ACCOUNT_API}/check`, {});
  expectStatus(check, 200, "POST /check");
  expect(check.json).toEqual({ result: "key_not_set" });
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  // Lưu key riêng: đổi sang key của bạn, không cần tải lại trang.
  await saveKeyViaPage(page);
  await expectInUse(page, "user");
  await expectInUseApi(page.request, { source: "user" });

  // Xoá key riêng: hộp xác nhận có thêm câu key chung; về key chung.
  await deleteKeyViaPage(page, { checkCopy: true });
  await expectInUse(page, "app");

  // Admin chọn Claude CLI rồi xoá key của app; mem1 quay lại tab (focus): chưa dùng được.
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  await setProvider(adminApi, "claude-cli");
  await deleteAppKey(adminApi);
  await adminApi.dispose();
  await refocus(page);
  await expectInUse(page, "key_not_set");
  await expectInUseApi(page.request, { source: "none", reason: "key_not_set" });

  await expectPageHasNoSecrets(page, "Key AI");
  for (const b of await bodies()) expectNoSecrets(b.text, `response ${b.url}`);
});

test("AC-6 Lỗi của key chung lúc gọi: báo chung \"báo admin\", không dẫn tới trang Key AI", async ({ page, context, baseURL, harness }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: true });
  await harness.setWorklogAi([{ fail: "key_rejected" }, { fail: "access_denied" }, { fail: "rate_limited" }]);
  const TEXT = "sáng sửa form đăng nhập 1h";

  await openChat(page);
  await expect(chatNotice(page)).toHaveCount(0);
  for (const [i, failure] of (["key_rejected", "access_denied", "rate_limited"] as const).entries()) {
    const res = i === 0 ? await sendChat(page, TEXT) : await resend(page);
    expectStatus(res, 502, `key chung lỗi ${failure}`);
    expect(res.json, failure).toEqual({ error: "ai_failed", reason: "failed" });
    const err = page.getByTestId("worklog-chat-error");
    await expect(err).toBeVisible(T10);
    await expect(err).toHaveAttribute("data-error", "ai_failed");
    await expect(err).toHaveAttribute("data-reason", "failed");
    await expect(err).toContainText(TURN_FAILED);
    await expect(chatNotice(page)).toHaveCount(0);
    await expect(chatKeyLink(page)).toHaveCount(0);
    await expect(chatInput(page)).toHaveValue(TEXT);
    await expect(page.getByTestId("worklog-chat-message")).toHaveCount(0);
  }
  expect(await harness.worklogAiCalls()).toEqual({ calls: 3, lastModel: APP_MODEL });

  // Key riêng bị từ chối: giữ Notice key_rejected kèm link như 095.
  await seedUserKey(page.request);
  await harness.setWorklogAi([{ fail: "key_rejected" }]);
  await openChat(page);
  const rejected = await sendChat(page, TEXT);
  expectStatus(rejected, 502, "key riêng bị từ chối");
  expect(rejected.json).toEqual({ error: "ai_failed", reason: "key_rejected" });
  await expectChatNotice(page, "key_rejected", CHAT_KEY_REJECTED);
  await expect(chatInput(page)).toHaveValue(TEXT);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 4, lastModel: USER_MODEL });
});

test("AC-7 Cài đặt AI nói rõ key của app là key chung", async ({ page }) => {
  await seedBaseUrl(page.request);
  await seedAppKey(page.request);
  await page.goto(ADMIN_AI_URL);
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "set", T10);

  const note = page.getByTestId("ai-key-shared-note");
  await expect(page.getByTestId("ai-key-block").getByTestId("ai-key-shared-note")).toBeVisible();
  await expect(note).toHaveText(SHARED_NOTE);

  // Hộp xoá key của app: câu 068 giữ nguyên, thêm câu về người dùng chưa có key riêng.
  await page.getByTestId("ai-key-delete").click();
  const dialog = page.getByTestId("ai-key-delete-dialog");
  await expect(dialog).toBeVisible(T10);
  await expect(dialog).toContainText(APP_DELETE_TITLE);
  await expect(dialog).toContainText(APP_DELETE_BODY);
  await expect(dialog.getByTestId("ai-key-delete-shared")).toHaveText(APP_DELETE_SHARED);
  await page.getByTestId("ai-key-delete-confirm").click();
  await expect(dialog).toBeHidden(T10);
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "not_set", T10);
  // Câu key chung luôn hiện, kể cả khi chưa có key.
  await expect(note).toHaveText(SHARED_NOTE);

  // Đang dùng API (LiteLLM) để dịch: câu key chung đứng trước câu chặn xoá.
  await seedAppKey(page.request);
  await setProvider(page.request, "anthropic-api");
  await page.reload();
  await expect(page.getByTestId("ai-key-delete-blocked")).toBeVisible(T10);
  await expect(note).toHaveText(SHARED_NOTE);
  await expectBefore(note, page.getByTestId("ai-key-delete-blocked"), "câu key chung nằm trước câu chặn xoá");
});

test("AC-8 Hợp đồng HTTP của GET /api/account/ai-key/in-use", async ({ baseURL, harness, playwright }) => {
  // Không có phiên → 401.
  const anon = await playwright.request.newContext({ baseURL: baseURL! });
  const unauth = await bodyOf(await anon.get(IN_USE_API));
  expect(unauth.status, `không phiên: ${unauth.text}`).toBe(401);
  await anon.dispose();

  // Member chưa được cấp tool nào, base URL chưa đặt, không key nào.
  await createMember(harness, []);
  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  await expectInUseApi(mem1, { source: "none", reason: "key_not_set" });

  // Lưu key riêng, base URL chưa đặt.
  await seedUserKey(mem1);
  await expectInUseApi(mem1, { source: "none", reason: "base_url_not_set" });
  await mem1.dispose();
});
