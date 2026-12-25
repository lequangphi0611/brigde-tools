// @story: 115
import { test, expect, type Harness, type WorklogAiStep } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Phạm vi key chung theo tính năng (115): admin chọn trên Cài đặt AI (`ai-shared-scope-block`) tính năng AI nào được dùng key chung
 * của app cho người dùng chưa có key riêng (hôm nay chỉ `worklog`); tắt thì Worklog Assistant báo Notice `shared_key_off` kèm link
 * tới trang Key AI, và trang Key AI nêu tính năng không dùng key chung (`account-ai-key-in-use-excluded`).
 *
 * Không có endpoint harness mới (spec D-7): phạm vi đặt bằng `PUT /api/admin/ai-settings/shared-key-scope` (phiên admin), key của app
 * và base URL seed như 114, AI giả bằng `setWorklogAi`, key đã dùng đọc bằng `worklogAiCalls().lastModel` ("app-m" = key của app,
 * "m1" = key riêng của mem1), mất khoá chủ bằng `setAiMasterKey("lost")`. Jira và bộ rule như e2e 114, bằng API thật với phiên của
 * chính người dùng. Helper chép từ 114 (không import từ spec khác).
 *
 * Công tắc phạm vi (mục UI-1): `data-shared` = giá trị server đã lưu (chờ nó để biết lưu xong), `checked` = giá trị đang hiện.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const ADMIN = "fake-user";
const MEM1 = "mem1";
const PASSWORD = "mat-khau-thanh-vien-1";
const FEATURE = "worklog";

const ACCOUNT_URL = "/account/ai-key";
const ACCOUNT_API = "/api/account/ai-key";
const IN_USE_API = "/api/account/ai-key/in-use";
const ADMIN_AI = "/api/admin/ai-settings";
const SCOPE_API = `${ADMIN_AI}/shared-key-scope`;
const SCOPE_ROUTE = `**${SCOPE_API}`;
const ADMIN_AI_URL = "/admin/ai-settings";
const API = "/api/worklog-assistant";
const CHAT_URL = "/worklog-assistant/chat";
const RULES_URL = "/worklog-assistant/rules";
const CHAT_API = `${API}/chat`;
const CHAT_MESSAGES_API = `${API}/chat/messages`;
const RULES_API = `${API}/rules`;
const REVIEW_API = `${API}/rules/instruction-review`;

// ---- Dữ liệu giả (quy ước đầu mục Acceptance criteria của spec 115 = 114) ----

const APPTOKEN = "sk-app-0123456789abcdefAAAA";
const APP_MODEL = "app-m";
const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
const USER_MODEL = "m1";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
/** "Không chứa bí mật" của spec 114. */
const SECRETS = [APPTOKEN, TOKEN1, "0123456789abcdef", URL_, HOST, "sk-…AAAA", APP_MODEL];

/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN (như 095/098/114). */
const NOW = "2026-12-11T03:00:00Z";
const TODAY = "2026-12-11";

const JIRA_URL = "https://jira.e2e.test";
/** PAT giả, không bao giờ là PAT thật. */
const T_MEM1 = "e2e-pat-mem1-0123456789abcdefWXYZ";
const J_MEM1 = { key: "JIRAUSER11501", name: "mem1.jira-ks", displayName: "Mem One (Jira)" };

/** Bộ rule của mem1 (như 095/114): dự án "Sao Mai" kiểu B, ticket log mặc định SM-1. */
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

const CLARIFY = (message: string): WorklogAiStep => ({ output: { kind: "clarify", message, operations: [] } });

// ---- Copy chính xác (mục UI của spec 115, GATE 2) ----

/** UI-1: khối "Phạm vi key chung" trên Cài đặt AI. */
const SCOPE = {
  title: "Phạm vi key chung",
  lead1: "Chọn tính năng AI nào được dùng key chung của app cho người dùng chưa lưu key AI riêng. Đổi là lưu ngay, áp cho lần gọi AI kế tiếp.",
  lead2:
    "Tắt một tính năng thì người dùng chưa có key riêng (kể cả admin) không dùng được tính năng đó bằng key chung và được hướng dẫn tới trang Key AI. Người đã có key riêng không bị ảnh hưởng. Job dịch issue của app không thuộc phạm vi này.",
  label: "Worklog Assistant",
  desc: "Soạn log bằng chat, câu hỏi của AI, học từ lần sửa, Cải thiện instruction.",
  on: "Dùng key chung",
  off: "Không dùng key chung",
  saving: "Đang lưu phạm vi key chung…",
  saveFailed: "Không lưu được thay đổi cho Worklog Assistant, hãy thử lại.",
  loading: "Đang tải phạm vi key chung…",
  loadErrorTitle: "Không tải được phạm vi key chung",
  loadErrorBody: "Các khối khác của trang vẫn dùng được. Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
  noAppKey: "Key của app chưa dùng được (chưa lưu hoặc cần nhập lại) nên hiện chưa ai dùng key chung. Phạm vi đã chọn vẫn được giữ.",
} as const;

/** UI-2: Notice `shared_key_off` ở chat và Cải thiện instruction. */
const SHARED_OFF_TITLE = "Key chung không dùng cho Worklog Assistant";
const CHAT_SHARED_OFF_BODY =
  "Admin đã tắt key chung của app cho Worklog Assistant, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI để bắt đầu, hoặc báo admin.";
const RULES_SHARED_OFF_BODY =
  "Admin đã tắt key chung của app cho Worklog Assistant, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin.";
const AI_KEY_LINK = "Mở trang Key AI";

/** UI-3: dòng tính năng không dùng key chung trên trang Key AI (một tính năng). */
const EXCLUDED = "Key chung không dùng cho Worklog Assistant: admin đã tắt. Muốn dùng tính năng này, lưu key riêng bên dưới.";

/** 114 (đã khoá): copy "key đang dùng" giữ nguyên. */
const IN_USE = {
  user: {
    title: "Tool AI đang dùng key của bạn",
    body: "Các tool AI của app gọi LiteLLM bằng key bạn đã lưu bên dưới. Nếu bạn xoá key này, tool dùng key chung của app (nếu app có).",
  },
  app: {
    title: "Tool AI đang dùng key chung của app",
    body: "Bạn chưa lưu key riêng nên các tool AI của app dùng key chung của app; LiteLLM tính chi tiêu vào key của app. Lưu key riêng bên dưới thì tool chuyển sang key của bạn.",
  },
} as const;
/** 114 (đã khoá): câu key chung trên Cài đặt AI. */
const SHARED_NOTE =
  "Key này cũng là key chung: người dùng chưa lưu key AI riêng dùng nó cho các tool AI của app, và LiteLLM tính chi tiêu của họ vào key này.";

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

/** "Tắt worklog" / bật lại của spec: admin `PUT …/shared-key-scope`, 200 cùng dạng GET. */
async function setWorklogShared(adminApi: APIRequestContext, shared: boolean) {
  const body = await send(adminApi, "PUT", SCOPE_API, { feature: FEATURE, shared });
  expectStatus(body, 200, `PUT ${SCOPE_API} shared=${shared}`);
  expect(body.json, `PUT ${SCOPE_API} shared=${shared}`).toEqual({ features: [{ feature: FEATURE, shared }, { feature: "member-translate", shared: true }] });
}
/** `GET …/shared-key-scope`: 200, no-store, đúng body. */
async function expectScopeApi(adminApi: APIRequestContext, shared: boolean) {
  const res = await adminApi.get(SCOPE_API);
  const body = await bodyOf(res);
  expectStatus(body, 200, `GET ${SCOPE_API}`);
  expect(res.headers()["cache-control"] ?? "", `GET ${SCOPE_API} Cache-Control`).toContain("no-store");
  expect(body.json, `GET ${SCOPE_API}`).toEqual({ features: [{ feature: FEATURE, shared }, { feature: "member-translate", shared: true }] });
}
/** `GET /api/account/ai-key/in-use`: 200, no-store, đúng body (`toEqual`), không bí mật. */
async function expectInUseApi(api: APIRequestContext, want: unknown) {
  const res = await api.get(IN_USE_API);
  const body = await bodyOf(res);
  expectStatus(body, 200, `GET ${IN_USE_API}`);
  expect(res.headers()["cache-control"] ?? "", `GET ${IN_USE_API} Cache-Control`).toContain("no-store");
  expect(body.json, `GET ${IN_USE_API}`).toEqual(want);
  expectNoSecrets(body.text, `GET ${IN_USE_API}`);
}

/**
 * Given worklog (như 114): đồng hồ NOW; admin (phiên hiện tại của `page`) đặt địa chỉ Jira, (tuỳ chọn) base URL AI, key của app và
 * phạm vi key chung; mem1 được cấp Worklog Assistant. Rồi `page` chuyển sang mem1: kết nối Jira, bộ rule phiên bản 2 có instruction.
 */
async function worklogGiven(
  harness: Harness,
  page: Page,
  context: BrowserContext,
  baseURL: string,
  opts: { appKey: boolean; baseUrl?: boolean; worklogShared?: boolean },
) {
  await harness.setClock(NOW);
  expectStatus(await send(page.request, "PUT", `${API}/admin/jira`, { baseUrl: JIRA_URL }), 200, "seed địa chỉ Jira");
  if (opts.baseUrl !== false) await seedBaseUrl(page.request);
  if (opts.appKey) await seedAppKey(page.request);
  if (opts.worklogShared === false) await setWorklogShared(page.request, false);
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
async function expectBefore(a: Locator, b: Locator, label: string) {
  const handle = await b.elementHandle();
  const before = await a.evaluate((el, other) => !!other && (el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, handle);
  expect(before, label).toBe(true);
}
/** Người dùng rời tab rồi quay lại (focus): sự kiện mà tải lại nền của TanStack Query nghe (như 093/114). */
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

// ---- Tương tác như người dùng: Cài đặt AI, khối phạm vi key chung (UI-1) ----

const scopeBlock = (page: Page) => page.getByTestId("ai-shared-scope-block");
const scopeSwitch = (page: Page) => page.getByTestId(`ai-shared-scope-${FEATURE}`);
/** Hàng `label` của tính năng (chứa công tắc, nhãn, mô tả, nhãn trạng thái). */
const scopeRow = (page: Page) => scopeBlock(page).locator("label", { has: scopeSwitch(page) });

async function openAdminAi(page: Page) {
  await page.goto(ADMIN_AI_URL);
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
}
/** Công tắc đã lưu xong ở `shared` (server) và đang hiện đúng giá trị đó, dùng được; nhãn trạng thái của hàng theo giá trị. */
async function expectSwitchSaved(page: Page, shared: boolean) {
  const sw = scopeSwitch(page);
  await expect(sw).toHaveAttribute("data-shared", shared ? "on" : "off", T10);
  if (shared) await expect(sw).toBeChecked();
  else await expect(sw).not.toBeChecked();
  await expect(sw).toBeEnabled();
  await expect(scopeRow(page)).toContainText(shared ? SCOPE.on : SCOPE.off);
  await expect(scopeRow(page)).not.toContainText(shared ? SCOPE.off : SCOPE.on);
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
async function chatAiOf(api: APIRequestContext): Promise<string> {
  const body = await send(api, "GET", CHAT_API);
  expectStatus(body, 200, `GET ${CHAT_API}`);
  expectNoSecrets(body.text, `GET ${CHAT_API}`);
  return (body.json as { ai: string }).ai;
}
async function postChat(api: APIRequestContext, text: string): Promise<Body> {
  return send(api, "POST", CHAT_MESSAGES_API, { text, boardDate: TODAY });
}
function expectUnavailable(body: Body, reason: string, label: string) {
  expectStatus(body, 409, label);
  expect(body.json, label).toEqual({ error: "ai_unavailable", reason });
}
/** Notice `shared_key_off` của chat (UI-2): warning, `role="note"`, tiêu đề + thân, link tới trang Key AI. */
async function expectChatSharedOff(page: Page) {
  await expect(chatNotice(page)).toBeVisible(T10);
  await expect(chatNotice(page)).toHaveAttribute("data-reason", "shared_key_off");
  await expect(chatNotice(page)).toHaveAttribute("role", "note");
  await expect(chatNotice(page)).toContainText(SHARED_OFF_TITLE);
  await expect(chatNotice(page)).toContainText(CHAT_SHARED_OFF_BODY);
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

// ---- Tương tác như người dùng: trang Key AI (073/114) ----

const tid = (page: Page, id: string) => page.getByTestId(`account-ai-key-${id}`);
const inUse = (page: Page) => tid(page, "in-use");
const excluded = (page: Page) => tid(page, "in-use-excluded");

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
async function deleteKeyViaPage(page: Page) {
  await tid(page, "delete").click();
  const dialog = tid(page, "delete-dialog");
  await expect(dialog).toBeVisible(T10);
  const done = page.waitForResponse((r) => pathOf(r.url()) === ACCOUNT_API && r.request().method() === "DELETE", T10);
  await tid(page, "delete-confirm").click();
  expect((await done).status(), "DELETE key riêng").toBe(200);
  await expect(dialog).toBeHidden(T10);
  await expectKeyState(page, "not_set");
}
/** Phần tử "key đang dùng" ở `source` user/app (114), Notice `role="status"`, copy 114. */
async function expectInUse(page: Page, want: "user" | "app") {
  const el = inUse(page);
  await expect(el).toHaveAttribute("data-source", want, T10);
  await expect(el).not.toHaveAttribute("data-reason", /.*/);
  await expect(el).toHaveAttribute("role", "status");
  await expect(el).toContainText(IN_USE[want].title);
  await expect(el).toContainText(IN_USE[want].body);
}

// ---------------------------------------------------------------------------

test("AC-1 Admin thấy và đổi phạm vi key chung trên Cài đặt AI; mặc định bật", async ({ page, harness }) => {
  // Chưa từng đặt phạm vi; key của app chưa lưu: khối vẫn hiện, công tắc bật, kèm dòng "key của app chưa dùng được".
  await seedBaseUrl(page.request);
  await openAdminAi(page);
  const block = scopeBlock(page);
  await expect(block).toBeVisible(T10);
  await expect(block.getByRole("heading", { name: SCOPE.title })).toBeVisible();
  await expect(block).toContainText(SCOPE.lead1);
  await expect(block).toContainText(SCOPE.lead2);
  await expect(block.getByRole("switch")).toHaveCount(2);
  await expect(block.getByRole("switch", { name: new RegExp(SCOPE.label) })).toHaveAttribute("data-testid", `ai-shared-scope-${FEATURE}`);
  await expect(scopeSwitch(page)).toHaveAttribute("type", "checkbox");
  await expect(scopeRow(page)).toContainText(SCOPE.label);
  await expect(scopeRow(page)).toContainText(SCOPE.desc);
  await expectSwitchSaved(page, true);
  await expect(page.getByTestId("ai-shared-scope-no-app-key")).toHaveText(SCOPE.noAppKey);
  await expectScopeApi(page.request, true);

  // Key của app lưu, đang dùng API (LiteLLM) để dịch: dòng "chưa dùng được" mất; vị trí khối và thứ tự đã khoá (071, 114) giữ.
  await seedAppKey(page.request);
  await setProvider(page.request, "anthropic-api");
  await page.reload();
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "set", T10);
  await expectSwitchSaved(page, true);
  await expect(page.getByTestId("ai-shared-scope-no-app-key")).toHaveCount(0);
  const provider = page.getByTestId("ai-provider-block");
  // (192) Giới hạn mã hoá xuống cuối trang: sau Kiểm thử kết nối, không còn chắn trước khối provider.
  await expectBefore(page.getByTestId("ai-check-block"), page.getByTestId("ai-settings-limitation"), "Giới hạn nằm sau Kiểm thử kết nối");
  await expectBefore(provider, page.getByTestId("ai-check-block"), "khối provider nằm trước Kiểm thử kết nối");
  await expectBefore(provider, page.getByTestId("ai-base-url-block"), "khối provider nằm trước khối Base URL");
  await expectBefore(page.getByTestId("ai-key-block"), block, "khối phạm vi nằm sau khối Key của app");
  await expectBefore(block, page.getByTestId("ai-check-block"), "khối phạm vi nằm trước Kiểm thử kết nối");
  const note = page.getByTestId("ai-key-block").getByTestId("ai-key-shared-note");
  await expect(note).toHaveText(SHARED_NOTE);
  await expect(page.getByTestId("ai-key-delete-blocked")).toBeVisible(T10);
  await expectBefore(note, page.getByTestId("ai-key-delete-blocked"), "câu key chung nằm trước câu chặn xoá");

  // Tắt Worklog Assistant: lưu ngay. Đang lưu: công tắc đã hiện giá trị mới (checked) nhưng `data-shared` vẫn là giá trị đã lưu.
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = () => r();
  });
  await page.route(SCOPE_ROUTE, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await gate;
    return route.fallback();
  });
  await scopeSwitch(page).click();
  await expect(scopeSwitch(page)).not.toBeChecked();
  await expect(scopeSwitch(page)).toHaveAttribute("data-shared", "on");
  await expect(scopeSwitch(page)).toBeDisabled();
  await expect(block.locator("fieldset")).toHaveAttribute("aria-busy", "true");
  await expect(block.getByRole("status").filter({ hasText: SCOPE.saving })).toBeVisible();
  release();
  await expectSwitchSaved(page, false);
  await expect(block.locator("fieldset")).not.toHaveAttribute("aria-busy", "true");
  await expect(block.getByText(SCOPE.saving)).toHaveCount(0);
  await page.unroute(SCOPE_ROUTE);
  await expectScopeApi(page.request, false);

  // Tải lại trang: vẫn tắt.
  await page.reload();
  await expectSwitchSaved(page, false);

  // Bật lại nhưng lưu lỗi (mạng): công tắc về giá trị cũ, câu lỗi giữ tới lần đổi kế tiếp; phạm vi trên server không đổi.
  await page.route(SCOPE_ROUTE, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    return route.abort();
  });
  await scopeSwitch(page).click();
  const err = page.getByTestId("ai-shared-scope-error");
  await expect(err).toHaveText(SCOPE.saveFailed, T10);
  await expect(err).toHaveAttribute("role", "alert");
  await expect(err).toHaveAttribute("data-error", "failed");
  await expect(err).toHaveAttribute("data-feature", FEATURE);
  await expectSwitchSaved(page, false);
  await page.unroute(SCOPE_ROUTE);
  await expectScopeApi(page.request, false);

  // Bật lại: lưu xong, câu lỗi mất; GET trả shared: true.
  await scopeSwitch(page).click();
  await expectSwitchSaved(page, true);
  await expect(err).toHaveCount(0);
  await expectScopeApi(page.request, true);

  // Tải phạm vi: đang tải rồi lỗi tải chỉ trong khối này, các khối khác vẫn hiện; "Thử lại" tải lại.
  let releaseGet!: () => void;
  const getGate = new Promise<void>((r) => {
    releaseGet = () => r();
  });
  await page.route(SCOPE_ROUTE, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await getGate;
    return route.abort();
  });
  await page.reload();
  await expect(page.getByTestId("ai-shared-scope-loading")).toContainText(SCOPE.loading, T10);
  await expect(scopeSwitch(page)).toHaveCount(0);
  releaseGet();
  const loadError = page.getByTestId("ai-shared-scope-load-error");
  await expect(loadError).toContainText(SCOPE.loadErrorTitle, T10);
  await expect(loadError).toContainText(SCOPE.loadErrorBody);
  await expect(scopeBlock(page).getByTestId("ai-shared-scope-load-error")).toBeVisible();
  await expect(page.getByTestId("ai-key-block")).toBeVisible();
  await expect(page.getByTestId("ai-provider-block")).toBeVisible();
  await expect(page.getByTestId("ai-base-url-block")).toBeVisible();
  await expect(page.getByTestId("ai-check-block")).toBeVisible();
  await page.unroute(SCOPE_ROUTE);
  const retry = page.getByTestId("ai-shared-scope-retry");
  await expect(retry).toHaveText(SCOPE.retry);
  await retry.click();
  await expectSwitchSaved(page, true);
  await expect(loadError).toHaveCount(0);
  await expect(page.getByTestId("ai-shared-scope-loading")).toHaveCount(0);
});

test("AC-2 Tính năng bị tắt, người dùng chưa có key riêng: Notice shared_key_off, không gọi AI", async ({ page, context, baseURL, harness }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: true, worklogShared: false });
  const bodies = recordApiBodies(page);
  expect(await userKeyState(page.request)).toBe("not_set");

  // Soạn log bằng chat: Notice shared_key_off kèm link tới trang Key AI; ô chat vô hiệu; GET /chat báo ai = "shared_key_off".
  await openChat(page);
  await expectChatSharedOff(page);
  await expect(chatInput(page)).toBeDisabled();
  await expect(sendBtn(page)).toBeDisabled();
  expect(await chatAiOf(page.request)).toBe("shared_key_off");
  expectUnavailable(await postChat(page.request, "sửa form 1h"), "shared_key_off", "POST /chat/messages khi worklog bị tắt");
  expect((await harness.worklogAiCalls()).calls).toBe(0);
  await expectPageHasNoSecrets(page, "chat");

  // Cải thiện instruction bằng AI: 409 shared_key_off, Notice có link tới trang Key AI; không gọi AI.
  await openRules(page);
  const review = await clickImprove(page);
  expectUnavailable(review, "shared_key_off", "review khi worklog bị tắt");
  await expect(reviewDialog(page)).toHaveAttribute("data-state", "ai-unavailable", T10);
  const notice = page.getByTestId("worklog-rules-review-ai-notice");
  await expect(notice).toHaveAttribute("data-reason", "shared_key_off", T10);
  await expect(notice).toHaveAttribute("role", "note");
  await expect(notice).toContainText(SHARED_OFF_TITLE);
  await expect(notice).toContainText(RULES_SHARED_OFF_BODY);
  const link = page.getByTestId("worklog-rules-review-ai-key-link");
  await expect(link).toHaveText(AI_KEY_LINK);
  await expect(link).toHaveAttribute("href", ACCOUNT_URL);
  expect((await harness.worklogAiCalls()).calls).toBe(0);
  await expectPageHasNoSecrets(page, "bộ rule");

  for (const b of await bodies()) expectNoSecrets(b.text, `response ${b.url}`);
});

test("AC-3 Người có key riêng không bị phạm vi ảnh hưởng", async ({ page, context, baseURL, harness }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: true, worklogShared: false });
  await seedUserKey(page.request);

  // Key riêng đã lưu: lượt chat chạy bằng key riêng dù worklog bị tắt với key chung.
  await harness.setWorklogAi([CLARIFY("Bạn làm việc đó bao lâu?")]);
  await openChat(page);
  await expect(chatNotice(page)).toHaveCount(0);
  expect(await chatAiOf(page.request)).toBe("ready");
  expectStatus(await sendChat(page, "sáng sửa form đăng nhập"), 200, "lượt chat bằng key riêng");
  await expect(page.getByTestId("worklog-chat-message")).toHaveCount(2, T10);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: USER_MODEL });

  // Xoá key riêng trên trang Key AI: lượt sau bị chặn với shared_key_off, không gọi AI.
  await openAccount(page);
  await deleteKeyViaPage(page);
  await harness.setWorklogAi([CLARIFY("Việc đó thuộc dự án nào?")]);
  expectUnavailable(await postChat(page.request, "chiều review PR"), "shared_key_off", "POST /chat/messages sau khi xoá key riêng");
  expect((await harness.worklogAiCalls()).calls).toBe(1);
  await openChat(page);
  await expectChatSharedOff(page);
  await expect(chatInput(page)).toBeDisabled();
  expect((await harness.worklogAiCalls()).calls).toBe(1);
});

test("AC-4 Bật lại thì lượt kế tiếp dùng key chung, không cần khởi động lại", async ({ page, context, baseURL, harness, playwright }) => {
  await worklogGiven(harness, page, context, baseURL!, { appKey: true, worklogShared: false });
  await openChat(page);
  await expectChatSharedOff(page);
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);

  // Admin bật lại; mem1 tải lại trang chat: không còn Notice, lượt chạy bằng key chung.
  await setWorklogShared(adminApi, true);
  await openChat(page);
  await expect(chatNotice(page)).toHaveCount(0);
  await expect(chatInput(page)).toBeEnabled();
  expect(await chatAiOf(page.request)).toBe("ready");
  await harness.setWorklogAi([CLARIFY("Bạn làm việc đó bao lâu?")]);
  expectStatus(await sendChat(page, "sáng sửa form đăng nhập"), 200, "lượt chat bằng key chung sau khi bật lại");
  await expect(page.getByTestId("worklog-chat-message")).toHaveCount(2, T10);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: APP_MODEL });

  // Admin tắt lại trong lúc mem1 vẫn mở trang (không tải lại): lượt gửi nhận shared_key_off, Notice hiện, ô chat giữ chữ đã gõ.
  await setWorklogShared(adminApi, false);
  await adminApi.dispose();
  const TEXT = "chiều review PR sao-mai/web#13 2h";
  const blocked = await sendChat(page, TEXT);
  expectUnavailable(blocked, "shared_key_off", "lượt gửi sau khi admin tắt lại");
  await expectChatSharedOff(page);
  await expect(chatInput(page)).toHaveValue(TEXT);
  await expect(chatInput(page)).toBeDisabled();
  await expect(sendBtn(page)).toBeDisabled();
  await expect(page.getByTestId("worklog-chat-message")).toHaveCount(2);
  expect(await harness.worklogAiCalls()).toEqual({ calls: 1, lastModel: APP_MODEL });
});

test("AC-5 Thứ tự lý do khi tính năng bị tắt", async ({ page, context, baseURL, harness, playwright }) => {
  // Worklog bị tắt, mem1 chưa có key riêng, base URL và key của app đều chưa đặt: lý do key (shared_key_off) trước base URL.
  await worklogGiven(harness, page, context, baseURL!, { appKey: false, baseUrl: false, worklogShared: false });
  expectUnavailable(await postChat(page.request, "sửa form 1h"), "shared_key_off", "base URL và key app chưa đặt");
  expect(await chatAiOf(page.request)).toBe("shared_key_off");

  // Base URL đã đặt, key của app chưa lưu: vẫn shared_key_off (không phải key_not_set).
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  await seedBaseUrl(adminApi);
  expect(await appKeyState(adminApi)).toBe("not_set");
  expectUnavailable(await postChat(page.request, "sửa form 1h"), "shared_key_off", "key app chưa lưu");
  expect(await chatAiOf(page.request)).toBe("shared_key_off");
  expect((await harness.worklogAiCalls()).calls).toBe(0);

  // mem1 có key riêng "Cần nhập lại" (khoá chủ mất, admin lưu lại base URL và key app): key riêng thắng phạm vi.
  await seedUserKey(page.request);
  await harness.setAiMasterKey("lost");
  await seedBaseUrl(adminApi);
  await seedAppKey(adminApi);
  expect(await appKeyState(adminApi)).toBe("set");
  await expectScopeApi(adminApi, false);
  await adminApi.dispose();
  expect(await userKeyState(page.request)).toBe("needs_reentry");
  expectUnavailable(await postChat(page.request, "sửa form 1h"), "key_needs_reentry", "key riêng cần nhập lại, worklog tắt");
  expect(await chatAiOf(page.request)).toBe("key_needs_reentry");
  expect((await harness.worklogAiCalls()).calls).toBe(0);
});

test("AC-6 Trang Key AI cho biết tính năng không dùng key chung", async ({ page, context, baseURL, harness, playwright }) => {
  await seedBaseUrl(page.request);
  await seedAppKey(page.request);
  await createMember(harness, [{ tool: TOOL }]);
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  await setWorklogShared(adminApi, false);
  await actAs(harness, context, baseURL!, MEM1);
  const bodies = recordApiBodies(page);

  // Worklog tắt, mem1 chưa có key riêng: vẫn dùng key chung của app, kèm dòng nêu Worklog Assistant không dùng key chung.
  await openAccount(page);
  await expectKeyState(page, "not_set");
  await expectInUse(page, "app");
  await expect(excluded(page)).toHaveText(EXCLUDED);
  await expect(inUse(page).getByTestId("account-ai-key-in-use-excluded")).toBeVisible();
  await expectInUseApi(page.request, { source: "app", excludedFeatures: [FEATURE] });

  // Admin bật lại; mem1 quay lại tab (focus): dòng mất, phần tử đúng như 114.
  await setWorklogShared(adminApi, true);
  await refocus(page);
  await expect(excluded(page)).toHaveCount(0, T10);
  await expectInUse(page, "app");
  await expectInUseApi(page.request, { source: "app" });

  // Admin tắt lại; mem1 quay lại tab: dòng hiện lại. mem1 lưu key riêng: đang dùng key của bạn, không còn dòng.
  await setWorklogShared(adminApi, false);
  await adminApi.dispose();
  await refocus(page);
  await expect(excluded(page)).toHaveText(EXCLUDED, T10);
  await saveKeyViaPage(page);
  await expectInUse(page, "user");
  await expect(excluded(page)).toHaveCount(0);
  await expectInUseApi(page.request, { source: "user" });

  await expectPageHasNoSecrets(page, "Key AI");
  for (const b of await bodies()) expectNoSecrets(b.text, `response ${b.url}`);
});

test("AC-7 Hợp đồng HTTP của phạm vi key chung", async ({ page, baseURL, harness, playwright }) => {
  // Không phiên → 401 (cả GET và PUT).
  const anon = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { origin: baseURL! } });
  for (const [method, data] of [["GET", undefined], ["PUT", { feature: FEATURE, shared: false }]] as const) {
    const res = await send(anon, method, SCOPE_API, data);
    expectStatus(res, 401, `${method} không phiên`);
  }
  await anon.dispose();

  // Phiên member → 403.
  await createMember(harness, [{ tool: TOOL }]);
  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  for (const [method, data] of [["GET", undefined], ["PUT", { feature: FEATURE, shared: false }]] as const) {
    const res = await send(mem1, method, SCOPE_API, data);
    expectStatus(res, 403, `${method} phiên mem1`);
  }
  await mem1.dispose();
  await expectScopeApi(page.request, true);

  // Thân sai → 400 invalid_input; mã ngoài danh mục → 400 unknown_feature; phạm vi không đổi.
  const settingsBefore = await send(page.request, "GET", ADMIN_AI);
  expectStatus(settingsBefore, 200, `GET ${ADMIN_AI}`);
  for (const data of [{}, { feature: FEATURE }, { feature: FEATURE, shared: "no" }, { feature: FEATURE, shared: false, extra: 1 }]) {
    const res = await send(page.request, "PUT", SCOPE_API, data);
    expectStatus(res, 400, `PUT ${JSON.stringify(data)}`);
    expect(res.json, `PUT ${JSON.stringify(data)}`).toEqual({ error: "invalid_input" });
  }
  const unknown = await send(page.request, "PUT", SCOPE_API, { feature: "translate-all", shared: false });
  expectStatus(unknown, 400, "PUT mã ngoài danh mục");
  expect(unknown.json).toEqual({ error: "unknown_feature" });
  await expectScopeApi(page.request, true);

  // Idempotent: cùng giá trị hai lần → 200, body như nhau.
  const first = await send(page.request, "PUT", SCOPE_API, { feature: FEATURE, shared: false });
  const second = await send(page.request, "PUT", SCOPE_API, { feature: FEATURE, shared: false });
  expectStatus(first, 200, "PUT lần 1");
  expectStatus(second, 200, "PUT lần 2");
  expect(first.json).toEqual({ features: [{ feature: FEATURE, shared: false }, { feature: "member-translate", shared: true }] });
  expect(second.json).toEqual(first.json);
  await expectScopeApi(page.request, false);

  // GET /api/admin/ai-settings không mang phạm vi: body như trước khi đổi phạm vi.
  const settingsAfter = await send(page.request, "GET", ADMIN_AI);
  expectStatus(settingsAfter, 200, `GET ${ADMIN_AI}`);
  expect(settingsAfter.json).toEqual(settingsBefore.json);
});
