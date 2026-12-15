// @story: 073
import { createHash } from "node:crypto";
import { test, expect, type AiGatewayScript, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

const T10 = { timeout: 10_000 };
const ACCOUNT = "/api/account/ai-key";
const ADMIN_AI = "/api/admin/ai-settings";
const ACCOUNT_URL = "/account/ai-key";
const ACCOUNT_INFO_URL = "/account";
const ADMIN = "fake-user";
const MEM1 = "mem1";
const MEM2 = "mem2";
const MEM_PASSWORD = "mem-pass-12345";

const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
const TOKEN2 = "sk-user2-0123456789abcdefQRST";
const APPTOKEN = "sk-app-0123456789abcdefAAAA";
const TOKEN_MIDDLE = "0123456789abcdef";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
const URL_MASKED = "https://li…al";
const fingerprintOf = (u: string) => createHash("sha256").update(u).digest("hex").slice(0, 8);
const FINGERPRINT = fingerprintOf(URL_);
/** "Không chứa bí mật" theo quy ước AC của 073. */
const SECRETS = [TOKEN1, TOKEN2, APPTOKEN, TOKEN_MIDDLE, URL_, HOST];
/** Thêm cho trang: base URL không bao giờ hiện cho người dùng, kể cả dạng che hay dấu vân. */
const PAGE_SECRETS = [...SECRETS, URL_MASKED, FINGERPRINT];

// ---- Copy chính xác (spec 073, mục UI) ----
const BLOCK_TITLE = "Key AI của bạn";
const NAV_LABEL = "Mục tài khoản";
const NAV_INFO = "Thông tin";
const NAV_AI_KEY = "Key AI";
const INTRO_OWN = "Đây là key của riêng bạn; LiteLLM tính chi tiêu vào key này. Không phải key của app.";
const INTRO_USE = "Các tool AI của app dùng key này khi bạn gọi AI. Bản dịch của Issue Translator vẫn dùng key của app.";
const LIMITATION_TITLE = "Giới hạn của việc mã hoá";
const LIMITATION_BODY =
  "Key được mã hoá khi lưu và chỉ hiện lại ở dạng che. Nhưng server phải giải mã được key để gọi LiteLLM, nên người kiểm soát máy chủ của app vẫn lấy được key. Mã hoá khi lưu cũng không bảo vệ key lúc gửi qua HTTP trong mạng LAN.";
const REENTRY_TITLE = "Cần nhập lại key";
const REENTRY_BODY =
  "App không giải mã được key đã lưu vì khoá chủ đã mất hoặc không khớp. Dán lại key ở ô bên dưới rồi lưu; model và kiểu header giữ nguyên. Kiểm thử chỉ chạy lại sau khi nhập lại.";
const BASE_URL_NOTE = {
  not_set:
    "Admin chưa đặt địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được.",
  needs_reentry:
    "Admin cần nhập lại địa chỉ LiteLLM của app; liên hệ admin. Bạn vẫn lưu được key, nhưng chưa kiểm thử hay lấy danh sách model được.",
} as const;
const ERR_INVALID_TOKEN = "Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.";
const ERR_INVALID_MODEL = "Nhập model (1–200 ký tự, không có ký tự điều khiển).";
const ERR_TOKEN_REQUIRED_NEW = "Nhập key để lưu.";
const DELETE_TITLE = "Xoá key của bạn?";
const DELETE_BODY =
  "Sau khi xoá, các tool AI của app không gọi được LiteLLM bằng key của bạn nữa cho tới khi bạn lưu key mới. Key của app không bị ảnh hưởng. Không hoàn tác được: muốn dùng lại phải dán lại key.";
const CHECK_BLOCKED_KEY_NOT_SET = "Lưu key của bạn trước khi kiểm thử.";
const CHECK_BLOCKED_KEY_NEEDS_REENTRY = "Key cần nhập lại trước khi kiểm thử.";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

// ---- HTTP (dựng "Given" và các AC hợp đồng) ----

/** Context request riêng mang phiên của `username` (không đụng cookie của page). */
async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}
async function sendJson(api: APIRequestContext, method: "GET" | "PUT" | "DELETE" | "POST", path: string, data?: unknown): Promise<APIResponse> {
  if (method === "GET") return api.get(path);
  return api.fetch(path, { method, headers: { "content-type": "application/json" }, data: data ?? {} });
}
const accountPut = (api: APIRequestContext, body: unknown) => sendJson(api, "PUT", ACCOUNT, body);
const accountDelete = (api: APIRequestContext) => sendJson(api, "DELETE", ACCOUNT, {});
const accountCheck = (api: APIRequestContext, body: unknown) => sendJson(api, "POST", `${ACCOUNT}/check`, body);
async function accountView(api: APIRequestContext): Promise<{ res: APIResponse; json: any; text: string }> {
  const res = await api.get(ACCOUNT);
  expect(res.status(), `GET ${ACCOUNT}`).toBe(200);
  expect(res.headers()["cache-control"], `GET ${ACCOUNT}`).toContain("no-store");
  const text = await res.text();
  return { res, json: JSON.parse(text), text };
}
async function seedUserKey(api: APIRequestContext, body: { token: string; model: string; authHeader?: "bearer" | "x-api-key" }) {
  const res = await accountPut(api, body);
  expect(res.status(), "seed key cá nhân").toBe(200);
}
async function seedBaseUrl(adminApi: APIRequestContext) {
  const res = await sendJson(adminApi, "PUT", `${ADMIN_AI}/base-url`, { baseUrl: URL_ });
  expect(res.status(), "seed base URL").toBe(200);
}
async function seedAppKey(adminApi: APIRequestContext, body: { token: string; model: string }) {
  const res = await sendJson(adminApi, "PUT", `${ADMIN_AI}/app-key`, body);
  expect(res.status(), "seed key của app").toBe(200);
}
async function adminAiSettings(adminApi: APIRequestContext): Promise<any> {
  const res = await adminApi.get(ADMIN_AI);
  expect(res.status()).toBe(200);
  return res.json();
}
function expectNoSecrets(text: string, label: string, extra: string[] = []) {
  for (const s of [...SECRETS, ...extra]) expect(text, `${label} chứa ${s}`).not.toContain(s);
}

// ---- Người dùng ----

async function createMember(harness: Harness, username: string) {
  await harness.createAccount({ username, password: MEM_PASSWORD, role: "member" });
}
/** Page (và `page.request`) đổi sang phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

const block = (page: Page) => page.getByTestId("account-ai-key-block");
const tid = (page: Page, id: string) => page.getByTestId(`account-ai-key-${id}`);

/** Mở trang riêng `/account/ai-key` (khu Tài khoản, mục "Key AI"). */
async function openAccount(page: Page) {
  await page.goto(ACCOUNT_URL);
  await expect(page.getByTestId("account-ai-key-page")).toBeVisible(T10);
  await expect(block(page)).toBeVisible(T10);
}

/** Thanh con của khu Tài khoản: hai mục theo thứ tự, đúng một mục mang `aria-current="page"`. */
async function expectAccountNav(page: Page, current: "info" | "ai-key") {
  const nav = page.getByTestId("account-nav");
  await expect(nav).toBeVisible(T10);
  // Đúng một landmark tên này (không trùng sidebar "Điều hướng").
  await expect(page.getByRole("navigation", { name: NAV_LABEL, exact: true })).toHaveCount(1);
  await expect(nav).toHaveAttribute("aria-label", NAV_LABEL);
  const info = page.getByTestId("account-nav-info");
  const aiKey = page.getByTestId("account-nav-ai-key");
  await expect(info).toHaveText(NAV_INFO);
  await expect(aiKey).toHaveText(NAV_AI_KEY);
  await expect(nav.getByRole("link", { name: NAV_INFO, exact: true })).toHaveCount(1);
  await expect(nav.getByRole("link", { name: NAV_AI_KEY, exact: true })).toHaveCount(1);
  expect(await nav.getByRole("link").allInnerTexts(), "thứ tự mục thanh con").toEqual([NAV_INFO, NAV_AI_KEY]);
  const [on, off] = current === "info" ? [info, aiKey] : [aiKey, info];
  await expect(on).toHaveAttribute("aria-current", "page");
  await expect(off).not.toHaveAttribute("aria-current", "page");
}
async function saveKey(page: Page, opts: { token?: string; model?: string; authHeader?: "bearer" | "x-api-key" }) {
  if (opts.token !== undefined) await tid(page, "token-input").fill(opts.token);
  if (opts.model !== undefined) await tid(page, "model-input").fill(opts.model);
  if (opts.authHeader !== undefined) await tid(page, `auth-header-${opts.authHeader}`).check();
  await tid(page, "save").click();
}
async function suggestedModels(page: Page): Promise<string[]> {
  return tid(page, "model-suggestions")
    .locator("button[data-model]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-model") ?? ""));
}

async function expectState(page: Page, state: "not_set" | "set" | "needs_reentry") {
  const text = { not_set: "Chưa có", set: "Đã lưu", needs_reentry: "Cần nhập lại" }[state];
  await expect(tid(page, "state")).toHaveAttribute("data-state", state, T10);
  await expect(tid(page, "state")).toHaveText(new RegExp(text));
  await expect(block(page)).toHaveAttribute("data-state", state);
}
async function expectKey(page: Page, state: "set" | "needs_reentry", masked: string, model: string, authHeader: "bearer" | "x-api-key") {
  await expectState(page, state);
  await expect(tid(page, "masked")).toHaveText(masked);
  await expect(tid(page, "model")).toHaveText(model);
  await expect(tid(page, "auth-header")).toHaveAttribute("data-value", authHeader);
  await expect(tid(page, "auth-header")).toHaveText(authHeader === "bearer" ? "Bearer" : "x-api-key");
}

/** HTML, chữ hiển thị và giá trị mọi ô nhập của trang không chứa bí mật (kể cả dạng che/dấu vân của base URL). */
async function expectPageHasNoSecrets(page: Page, opts: { skipInputs?: boolean } = {}) {
  const html = await page.content();
  const text = await page.locator("body").innerText();
  const values = opts.skipInputs ? [] : await page.locator("input, textarea").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  for (const s of PAGE_SECRETS) {
    expect(html, `HTML chứa ${s}`).not.toContain(s);
    expect(text, `chữ trang chứa ${s}`).not.toContain(s);
    for (const v of values) expect(v, `ô nhập chứa ${s}`).not.toContain(s);
  }
}

/** `el` có `aria-describedby` trỏ tới id của `target`. */
async function expectDescribedBy(el: Locator, target: Locator) {
  const id = await target.getAttribute("id");
  expect(id, "phần tử được mô tả cần id để aria-describedby trỏ tới").toBeTruthy();
  const escaped = (id ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await expect(el).toHaveAttribute("aria-describedby", new RegExp(`(^|\\s)${escaped}(\\s|$)`));
}

const waitForAccount = (page: Page, method: "PUT" | "DELETE") =>
  page.waitForResponse((r) => new URL(r.url()).pathname === ACCOUNT && r.request().method() === method);

// ---------------------------------------------------------------------------

test("AC-1 Người dùng chưa có key", async ({ page, context, baseURL, harness }) => {
  await seedBaseUrl(page.request);
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await openAccount(page);

  await expect(page.getByRole("heading", { level: 2, name: BLOCK_TITLE, exact: true })).toBeVisible();
  await expectState(page, "not_set");
  const intro = tid(page, "intro");
  await expect(intro).toContainText(INTRO_OWN);
  await expect(intro).toContainText(INTRO_USE);
  const limitation = tid(page, "limitation");
  await expect(limitation).toBeVisible();
  await expect(limitation).toContainText(LIMITATION_TITLE);
  await expect(limitation).toContainText(LIMITATION_BODY);
  await expect(tid(page, "reentry")).toHaveCount(0);
  await expect(tid(page, "base-url-note")).toHaveCount(0);
  await expect(tid(page, "masked")).toHaveCount(0);
  await expect(tid(page, "delete")).toHaveCount(0);

  // Trang riêng trong khu Tài khoản: khối nằm trong account-ai-key-page; thanh con "Key AI" là mục hiện tại.
  await expect(page).toHaveURL(/\/account\/ai-key$/);
  await expect(page.getByTestId("account-ai-key-page").getByTestId("account-ai-key-block")).toBeVisible();
  await expectAccountNav(page, "ai-key");

  const tokenInput = tid(page, "token-input");
  await expect(tokenInput).toHaveAttribute("type", "password");
  await expect(tokenInput).toHaveAttribute("autocomplete", "off");
  await expect(tokenInput).toHaveValue("");
  await expect(tid(page, "auth-header-bearer")).toBeChecked();

  const { res, json } = await accountView(page.request);
  expect(json).toEqual({ key: { state: "not_set" }, appBaseUrl: "set" });
  expect(res.headers()["cache-control"]).toContain("no-store");
  await expectPageHasNoSecrets(page);
});


test("AC-2 Lưu key cá nhân lần đầu với model tên tuỳ ý", async ({ page, context, baseURL, harness, playwright }) => {
  const MODEL = "corp/Fast-Alias@2";
  await seedBaseUrl(page.request);
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await openAccount(page);

  const putDone = waitForAccount(page, "PUT");
  await saveKey(page, { token: TOKEN1, model: MODEL });
  const put = await putDone;
  expect(put.status()).toBe(200);
  expectNoSecrets(await put.text(), "response PUT");

  await expectKey(page, "set", "sk-…WXYZ", MODEL, "bearer");
  await expect(tid(page, "token-input")).toHaveValue("");
  await expect(tid(page, "delete")).toBeVisible();
  await expectPageHasNoSecrets(page);

  const { json, text } = await accountView(page.request);
  expect(json).toMatchObject({ key: { state: "set", masked: "sk-…WXYZ", model: MODEL, authHeader: "bearer" }, appBaseUrl: "set" });
  expect(typeof json.key.updatedAt).toBe("string");
  expectNoSecrets(text, "GET sau khi lưu");

  await page.reload();
  await expectKey(page, "set", "sk-…WXYZ", MODEL, "bearer");
  await expect(tid(page, "model-input")).toHaveValue(MODEL);
  await expect(tid(page, "token-input")).toHaveValue("");

  // Key cá nhân không thành key của app.
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  expect((await adminAiSettings(adminApi)).appKey).toEqual({ state: "not_set" });
  await adminApi.dispose();
});

test("AC-3 Token hoặc model sai dạng hiện lỗi tại chỗ, không lưu", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await openAccount(page);
  const error = tid(page, "error");

  // Ô password bỏ CR/LF khi điền; phần còn lại vẫn có khoảng trắng nên server vẫn trả invalid_token.
  const putDone = waitForAccount(page, "PUT");
  await saveKey(page, { token: "sk-abc\r\nX-Evil: 1", model: "m1" });
  const put = await putDone;
  expect(put.status()).toBe(400);
  const putText = await put.text();
  expect(JSON.parse(putText)).toEqual({ error: "invalid_token" });
  expect(putText).not.toContain("X-Evil");
  expect(putText).not.toContain("sk-abc");
  await expect(error).toHaveAttribute("data-error", "invalid_token", T10);
  await expect(error).toHaveText(ERR_INVALID_TOKEN);
  await expect(error).toHaveAttribute("role", "alert");
  await expect(tid(page, "token-input")).toHaveAttribute("aria-invalid", "true");
  await expect(tid(page, "token-input")).toBeFocused();
  await expectState(page, "not_set");

  await saveKey(page, { token: TOKEN1, model: "   " });
  await expect(error).toHaveAttribute("data-error", "invalid_model", T10);
  await expect(error).toHaveText(ERR_INVALID_MODEL);
  await expect(tid(page, "model-input")).toHaveAttribute("aria-invalid", "true");
  await expect(tid(page, "model-input")).toBeFocused();
  await expectState(page, "not_set");
  expect((await accountView(page.request)).json.key).toEqual({ state: "not_set" });
});

test("AC-4 Thay key: đổi model và kiểu header giữ token; đổi token đổi dạng che; cần token khi chưa có key", async ({ page, context, baseURL, harness }) => {
  await seedBaseUrl(page.request);
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await openAccount(page);
  const error = tid(page, "error");

  // Chưa có key, ô token trống → token_required.
  await saveKey(page, { model: "m1" });
  await expect(error).toHaveAttribute("data-error", "token_required", T10);
  await expect(error).toHaveText(ERR_TOKEN_REQUIRED_NEW);
  await expectState(page, "not_set");
  expect((await accountView(page.request)).json.key).toEqual({ state: "not_set" });

  // Key đã lưu (TOKEN1, m1, Bearer).
  await saveKey(page, { token: TOKEN1, model: "m1" });
  await expectKey(page, "set", "sk-…WXYZ", "m1", "bearer");
  await expect(error).toHaveCount(0);

  // Đổi model + kiểu header, ô token trống → giữ token.
  await expect(tid(page, "token-input")).toHaveValue("");
  await saveKey(page, { model: "m2", authHeader: "x-api-key" });
  await expectKey(page, "set", "sk-…WXYZ", "m2", "x-api-key");

  // Đổi token → đổi dạng che, kiểu header giữ nguyên.
  await saveKey(page, { token: TOKEN2 });
  await expectKey(page, "set", "sk-…QRST", "m2", "x-api-key");
  await expect(tid(page, "auth-header-x-api-key")).toBeChecked();
  await expect(tid(page, "token-input")).toHaveValue("");
  expect((await accountView(page.request)).json.key).toMatchObject({ state: "set", masked: "sk-…QRST", model: "m2", authHeader: "x-api-key" });
  await expectPageHasNoSecrets(page);
});

test("AC-5 Xoá key có xác nhận", async ({ page, context, baseURL, harness }) => {
  await seedBaseUrl(page.request);
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await seedUserKey(page.request, { token: TOKEN1, model: "m1" });
  await openAccount(page);
  await expectKey(page, "set", "sk-…WXYZ", "m1", "bearer");

  const dialog = tid(page, "delete-dialog");
  const del = tid(page, "delete");
  await del.click();
  await expect(dialog).toBeVisible(T10);
  await expect(dialog).toContainText(DELETE_TITLE);
  await expect(dialog).toContainText(DELETE_BODY);
  await expect(tid(page, "delete-cancel")).toBeFocused();
  await tid(page, "delete-cancel").click();
  await expect(dialog).toBeHidden(T10);
  await expect(del).toBeFocused();
  await expectKey(page, "set", "sk-…WXYZ", "m1", "bearer");
  expect((await accountView(page.request)).json.key.state).toBe("set");

  await del.click();
  await expect(dialog).toBeVisible(T10);
  const deleteDone = waitForAccount(page, "DELETE");
  await tid(page, "delete-confirm").click();
  expect((await deleteDone).status()).toBe(200);
  await expect(dialog).toBeHidden(T10);
  await expectState(page, "not_set");
  await expect(tid(page, "delete")).toHaveCount(0);
  await expect(tid(page, "masked")).toHaveCount(0);
  // Nút Xoá đã mất: focus về tiêu đề khối.
  await expect(page.getByRole("heading", { level: 2, name: BLOCK_TITLE, exact: true })).toBeFocused();

  // Idempotent.
  const again = await accountDelete(page.request);
  expect(again.status()).toBe(200);
  expect(again.headers()["cache-control"]).toContain("no-store");
  expect(await again.json()).toMatchObject({ key: { state: "not_set" }, appBaseUrl: "set" });
});

test("AC-6 Lấy danh sách model bằng token đang gõ, chưa lưu", async ({ page, context, baseURL, harness }) => {
  await seedBaseUrl(page.request);
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await harness.setAiGateway({ models: ["m-b", "m-a"], acceptToken: TOKEN1 });
  await openAccount(page);

  const fetchButton = tid(page, "fetch-models");
  await expect(fetchButton).toBeEnabled();
  await tid(page, "token-input").fill(TOKEN1);
  await fetchButton.click();
  await expect.poll(() => suggestedModels(page), T10).toEqual(["m-a", "m-b"]);
  const message = tid(page, "models-message");
  await expect(message).toHaveAttribute("data-result", "ok");
  await expect(message).toHaveText("LiteLLM trả về 2 model. Chọn một model hoặc gõ tên khác.");

  const ma = tid(page, "model-suggestions").locator('button[data-model="m-a"]');
  await ma.click();
  await expect(tid(page, "model-input")).toHaveValue("m-a");
  await expect(ma).toHaveAttribute("aria-pressed", "true");

  await expectState(page, "not_set");
  expect((await accountView(page.request)).json.key).toEqual({ state: "not_set" });
  expect(await harness.aiGatewayCalls()).toEqual({ calls: 1, lastAuthHeader: "bearer" });
  // Ô token vẫn giữ TOKEN1 đang gõ (đúng hành vi), nên không kiểm giá trị ô nhập.
  await expectPageHasNoSecrets(page, { skipInputs: true });
});

test("AC-7 Kiểm thử key đã lưu: thành công và cảnh báo model không có trong danh sách", async ({ page, context, baseURL, harness }) => {
  await seedBaseUrl(page.request);
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await seedUserKey(page.request, { token: TOKEN1, model: "m-a" });
  await harness.setAiGateway({ models: ["m-a"], acceptToken: TOKEN1 });
  await openAccount(page);

  const run = tid(page, "check-run");
  const result = tid(page, "check-result");
  await expect(run).toBeEnabled(T10);
  await expect(result).toHaveCount(0);
  await run.click();
  await expect(result).toHaveAttribute("data-result", "ok", T10);
  await expect(result).toHaveAttribute("data-model-listed", "true");
  await expect(result).toContainText("Kết nối được");
  await expect(result).toContainText("LiteLLM trả về 1 model, có model của key (m-a).");
  await expect(result).toContainText("Kiểm thử lúc");
  expect(await harness.aiGatewayCalls()).toEqual({ calls: 1, lastAuthHeader: "bearer" });

  await harness.setAiGateway({ models: ["m-z"], acceptToken: TOKEN1 });
  await run.click();
  await expect(result).toHaveAttribute("data-model-listed", "false", T10);
  await expect(result).toHaveAttribute("data-result", "ok");
  await expect(result).toContainText("Kết nối được, nhưng model của key không có trong danh sách");
  await expect(result).toContainText(
    "LiteLLM trả về 1 model, không có m-a. Lần gọi model có thể bị từ chối (403): kiểm tra tên model ở ô Model bên trên.",
  );
  expect((await harness.aiGatewayCalls()).calls).toBe(2);
  await expectPageHasNoSecrets(page);
});

const FAILURES: Array<{
  name: string;
  script: AiGatewayScript;
  result: string;
  attr: ["data-status" | "data-reason", string];
  title: string;
  body: string;
}> = [
  {
    name: "key_rejected",
    script: { models: [], acceptToken: TOKEN2 },
    result: "key_rejected",
    attr: ["data-status", "401"],
    title: "Key bị từ chối (401)",
    body: "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi dán lại key và lưu.",
  },
  {
    name: "access_denied",
    script: { status: 403 },
    result: "access_denied",
    attr: ["data-status", "403"],
    title: "Không có quyền (403)",
    body: "LiteLLM nhận key nhưng không cho xem danh sách model. Hỏi người quản lý LiteLLM về quyền của key.",
  },
  {
    name: "rate_limited",
    script: { status: 429 },
    result: "rate_limited",
    attr: ["data-status", "429"],
    title: "LiteLLM đang giới hạn tần suất (429)",
    body: "Đợi một lúc rồi kiểm thử lại.",
  },
  {
    name: "unreachable/tls_untrusted",
    script: { unreachable: "tls_untrusted" },
    result: "unreachable",
    attr: ["data-reason", "tls_untrusted"],
    title: "Không kết nối được tới LiteLLM",
    body: "Máy chạy app không tin chứng chỉ TLS của LiteLLM (thường do CA nội bộ của công ty). Báo admin.",
  },
];
for (const f of FAILURES) {
  test(`AC-8 Kiểm thử thất bại hiện mã phân loại: ${f.name}`, async ({ page, context, baseURL, harness }) => {
    await seedBaseUrl(page.request);
    await createMember(harness, MEM1);
    await actAs(harness, context, baseURL!, MEM1);
    await seedUserKey(page.request, { token: TOKEN1, model: "m1" });
    await harness.setAiGateway(f.script);
    await openAccount(page);

    await tid(page, "check-run").click();
    const result = tid(page, "check-result");
    await expect(result).toHaveAttribute("data-result", f.result, T10);
    await expect(result).toHaveAttribute(f.attr[0], f.attr[1]);
    await expect(result).toContainText(f.title);
    await expect(result).toContainText(f.body);
    // Người dùng không chạy được lệnh trên máy chạy app: không có dòng "Chi tiết: pnpm -s litellm-check".
    await expect(result).not.toContainText("litellm-check");
    expectNoSecrets(await result.innerText(), "kết quả kiểm thử");
    expect((await harness.aiGatewayCalls()).calls).toBe(1);
    await expectPageHasNoSecrets(page);
  });
}

test("AC-9 Chưa đủ cấu hình: không gọi gateway", async ({ page, context, baseURL, harness, playwright }) => {
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);

  // Admin chưa đặt base URL; người dùng vẫn lưu được key.
  await seedUserKey(page.request, { token: TOKEN1, model: "m1" });
  const { json } = await accountView(page.request);
  expect(json.appBaseUrl).toBe("not_set");
  expect(json.key).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: "m1" });

  await openAccount(page);
  await expectKey(page, "set", "sk-…WXYZ", "m1", "bearer");
  const note = tid(page, "base-url-note");
  await expect(note).toHaveAttribute("data-state", "not_set", T10);
  await expect(note).toHaveText(BASE_URL_NOTE.not_set);
  await expect(note).toHaveAttribute("role", "note");
  const run = tid(page, "check-run");
  const fetchButton = tid(page, "fetch-models");
  await expect(run).toBeDisabled();
  await expect(fetchButton).toBeDisabled();
  await expectDescribedBy(run, note);
  await expectDescribedBy(fetchButton, note);
  // Lý do chung ở Notice, không lặp kết quả chặn dưới nút.
  await expect(tid(page, "check-result")).toHaveCount(0);
  await expect(tid(page, "save")).toBeEnabled();
  await expectPageHasNoSecrets(page);

  const blockedBase = await accountCheck(page.request, {});
  expect(blockedBase.status()).toBe(200);
  expect(blockedBase.headers()["cache-control"]).toContain("no-store");
  expect(await blockedBase.json()).toEqual({ result: "base_url_not_set" });

  // Base URL đã đặt, người dùng chưa có key.
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  await seedBaseUrl(adminApi);
  await adminApi.dispose();
  expect((await accountDelete(page.request)).status()).toBe(200);

  const blockedKey = await accountCheck(page.request, {});
  expect(blockedKey.status()).toBe(200);
  expect(await blockedKey.json()).toEqual({ result: "key_not_set" });

  await openAccount(page);
  await expectState(page, "not_set");
  await expect(tid(page, "base-url-note")).toHaveCount(0);
  await expect(run).toBeDisabled();
  await expect(tid(page, "check-result")).toHaveAttribute("data-result", "key_not_set", T10);
  await expect(tid(page, "check-result")).toHaveText(CHECK_BLOCKED_KEY_NOT_SET);
  // "Lấy danh sách model" vẫn bấm được khi chưa có key (người dùng gõ token rồi bấm).
  await expect(fetchButton).toBeEnabled();

  expect((await harness.aiGatewayCalls()).calls).toBe(0);
});

test("AC-10 Không bao giờ dùng key của app hay của người khác", async ({ page, baseURL, harness, playwright }) => {
  // Admin (phiên mặc định của page): base URL + key của app.
  await seedBaseUrl(page.request);
  await seedAppKey(page.request, { token: APPTOKEN, model: "app-m" });
  await createMember(harness, MEM1);
  await createMember(harness, MEM2);
  const mem2Id = await memberId(page.request, MEM2);
  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  const mem2 = await requestAs(playwright, harness, baseURL!, MEM2);
  await seedUserKey(mem2, { token: TOKEN2, model: "m2" });
  await harness.setAiGateway({ models: ["x"], acceptToken: APPTOKEN });

  const appKeyBefore = (await adminAiSettings(page.request)).appKey;
  expect(appKeyBefore).toMatchObject({ state: "set", masked: "sk-…AAAA" });
  const mem2Before = (await accountView(mem2)).json;
  expect(mem2Before.key).toMatchObject({ state: "set", masked: "sk-…QRST" });

  // mem1 chưa có key: không rơi sang key của app (gateway chỉ nhận APPTOKEN, và không được gọi).
  const check = await accountCheck(mem1, {});
  expect(check.status()).toBe(200);
  expect(await check.json()).toEqual({ result: "key_not_set" });
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  // Không có cách chỉ định chủ key qua API.
  for (const extra of [{ owner: "app" }, { userId: mem2Id }]) {
    const res = await accountPut(mem1, { token: TOKEN1, model: "m1", ...extra });
    const label = JSON.stringify(extra);
    expect(res.status(), label).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text), label).toEqual({ error: "invalid_input" });
    expectNoSecrets(text, label);
  }
  expect((await accountView(mem1)).json.key).toEqual({ state: "not_set" });
  expect((await adminAiSettings(page.request)).appKey).toEqual(appKeyBefore);
  expect((await accountView(mem2)).json).toEqual(mem2Before);

  // mem1 lưu key của mình: chỉ thấy key của mình.
  await seedUserKey(mem1, { token: TOKEN1, model: "m1" });
  const mine = await accountView(mem1);
  expect(mine.json.key).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: "m1" });
  expectNoSecrets(mine.text, "GET của mem1");
  expect((await accountView(mem2)).json.key).toMatchObject({ state: "set", masked: "sk-…QRST", model: "m2" });
  expect((await adminAiSettings(page.request)).appKey).toEqual(appKeyBefore);
  // Key cá nhân của admin vẫn trống.
  expect((await accountView(page.request)).json.key).toEqual({ state: "not_set" });

  await mem1.dispose();
  await mem2.dispose();
});

test("AC-11 Key cá nhân và key của app độc lập, kể cả với admin", async ({ page, baseURL, harness, playwright }) => {
  await seedBaseUrl(page.request);
  await seedAppKey(page.request, { token: APPTOKEN, model: "app-m" });
  const provider = await sendJson(page.request, "PUT", `${ADMIN_AI}/provider`, { provider: "anthropic-api" });
  expect(provider.status(), "radio provider = anthropic-api").toBe(200);
  const appKeyBefore = (await adminAiSettings(page.request)).appKey;

  // Admin lưu key cá nhân trên /account/ai-key của mình.
  await openAccount(page);
  await expectState(page, "not_set");
  await expect(tid(page, "intro")).toContainText(INTRO_OWN);
  await saveKey(page, { token: TOKEN1, model: "m1" });
  await expectKey(page, "set", "sk-…WXYZ", "m1", "bearer");

  await page.goto("/admin/ai-settings");
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("ai-key-masked")).toHaveText("sk-…AAAA");
  await expect(page.getByTestId("ai-key-model")).toHaveText("app-m");
  expect((await adminAiSettings(page.request)).appKey).toEqual(appKeyBefore);

  // Admin xoá key cá nhân: không bị chặn provider_in_use.
  await openAccount(page);
  await expectKey(page, "set", "sk-…WXYZ", "m1", "bearer");
  await tid(page, "delete").click();
  await expect(tid(page, "delete-dialog")).toBeVisible(T10);
  const deleteDone = waitForAccount(page, "DELETE");
  await tid(page, "delete-confirm").click();
  const del = await deleteDone;
  expect(del.status()).toBe(200);
  await expect(tid(page, "delete-dialog")).toBeHidden(T10);
  await expectState(page, "not_set");
  await expect(tid(page, "delete-error")).toHaveCount(0);
  expect((await adminAiSettings(page.request)).appKey).toEqual(appKeyBefore);

  // Member lưu rồi xoá key cá nhân: key của app không đổi.
  await createMember(harness, MEM1);
  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  await seedUserKey(mem1, { token: TOKEN2, model: "m2" });
  expect((await adminAiSettings(page.request)).appKey).toEqual(appKeyBefore);
  const memDelete = await accountDelete(mem1);
  expect(memDelete.status()).toBe(200);
  expect(await memDelete.json()).toMatchObject({ key: { state: "not_set" } });
  expect((await adminAiSettings(page.request)).appKey).toEqual(appKeyBefore);
  await mem1.dispose();
});

test("AC-12 Mất khoá chủ → cần nhập lại", async ({ page, context, baseURL, harness, playwright }) => {
  await seedBaseUrl(page.request);
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  await seedUserKey(page.request, { token: TOKEN1, model: "m1", authHeader: "x-api-key" });
  await harness.setAiMasterKey("lost");

  // Khoá chủ mất: key cá nhân và base URL của app đều cần nhập lại.
  const lost = (await accountView(page.request)).json;
  expect(lost).toMatchObject({ key: { state: "needs_reentry", masked: "sk-…WXYZ", model: "m1", authHeader: "x-api-key" }, appBaseUrl: "needs_reentry" });

  await openAccount(page);
  await expectKey(page, "needs_reentry", "sk-…WXYZ", "m1", "x-api-key");
  const reentry = tid(page, "reentry");
  await expect(reentry).toBeVisible();
  await expect(reentry).toContainText(REENTRY_TITLE);
  await expect(reentry).toContainText(REENTRY_BODY);
  const note = tid(page, "base-url-note");
  await expect(note).toHaveAttribute("data-state", "needs_reentry");
  await expect(note).toHaveText(BASE_URL_NOTE.needs_reentry);
  const run = tid(page, "check-run");
  await expect(run).toBeDisabled();
  await expect(tid(page, "fetch-models")).toBeDisabled();
  await expectDescribedBy(run, note);
  await expect(tid(page, "check-result")).toHaveCount(0);
  await expectPageHasNoSecrets(page);

  // Admin nhập lại base URL; key cá nhân vẫn cần nhập lại → nút Kiểm thử báo cần nhập lại.
  const adminApi = await requestAs(playwright, harness, baseURL!, ADMIN);
  await seedBaseUrl(adminApi);
  await adminApi.dispose();
  await openAccount(page);
  await expectKey(page, "needs_reentry", "sk-…WXYZ", "m1", "x-api-key");
  await expect(tid(page, "base-url-note")).toHaveCount(0);
  await expect(run).toBeDisabled();
  await expect(tid(page, "check-result")).toHaveAttribute("data-result", "key_needs_reentry", T10);
  await expect(tid(page, "check-result")).toHaveText(CHECK_BLOCKED_KEY_NEEDS_REENTRY);
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  // Nhập lại token; model và kiểu header giữ sẵn.
  await expect(tid(page, "model-input")).toHaveValue("m1");
  await expect(tid(page, "auth-header-x-api-key")).toBeChecked();
  await expect(tid(page, "token-input")).toHaveValue("");
  await saveKey(page, { token: TOKEN1 });
  await expectKey(page, "set", "sk-…WXYZ", "m1", "x-api-key");
  await expect(tid(page, "reentry")).toHaveCount(0);
  await expect(tid(page, "token-input")).toHaveValue("");
  await expect(run).toBeEnabled();
  expect((await harness.aiGatewayCalls()).calls).toBe(0);
  await expectPageHasNoSecrets(page);
});

test("AC-13 Quyền và hợp đồng HTTP", async ({ baseURL, harness, playwright }) => {
  // Không có phiên → 401.
  const anon = await playwright.request.newContext({ baseURL: baseURL! });
  const anonResponses = [
    await sendJson(anon, "GET", ACCOUNT),
    await accountPut(anon, { token: TOKEN1, model: "m1" }),
    await accountDelete(anon),
    await accountCheck(anon, {}),
  ];
  for (const res of anonResponses) expect(res.status(), `${res.url()} không phiên`).toBe(401);
  await anon.dispose();

  // Member chưa được cấp tool nào: cả bốn route chạy được.
  await createMember(harness, MEM1);
  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  const noStore = (res: APIResponse, label: string) => expect(res.headers()["cache-control"], `no-store: ${label}`).toContain("no-store");

  const get = await sendJson(mem1, "GET", ACCOUNT);
  expect(get.status()).toBe(200);
  noStore(get, "GET");
  const put = await accountPut(mem1, { token: TOKEN1, model: "m1" });
  expect(put.status()).toBe(200);
  noStore(put, "PUT");
  expectNoSecrets(await put.text(), "PUT");
  const check = await accountCheck(mem1, {});
  expect(check.status()).toBe(200);
  noStore(check, "POST check");
  expect(await check.json()).toEqual({ result: "base_url_not_set" });
  const del = await accountDelete(mem1);
  expect(del.status()).toBe(200);
  noStore(del, "DELETE");
  expect(await del.json()).toEqual({ key: { state: "not_set" }, appBaseUrl: "not_set" });

  // Không phải JSON → 415.
  for (const [method, path] of [
    ["PUT", ACCOUNT],
    ["DELETE", ACCOUNT],
    ["POST", `${ACCOUNT}/check`],
  ] as const) {
    const res = await mem1.fetch(path, { method, headers: { "content-type": "text/plain" }, data: "{}" });
    expect(res.status(), `${method} ${path} text/plain`).toBe(415);
  }

  // Body sai → 400 invalid_input, không 500, không lộ.
  const invalid: Array<["PUT" | "POST", string, unknown]> = [
    ["PUT", ACCOUNT, `{"token":"${TOKEN1}"`],
    ["PUT", ACCOUNT, "[]"],
    ["PUT", ACCOUNT, { token: TOKEN1, model: "m1", authHeader: "basic" }],
    ["POST", `${ACCOUNT}/check`, `{"token":"${TOKEN1}"`],
    ["POST", `${ACCOUNT}/check`, "[]"],
    ["POST", `${ACCOUNT}/check`, { authHeader: "basic" }],
  ];
  for (const [method, path, body] of invalid) {
    const label = `${method} ${path} ${typeof body === "string" ? body.slice(0, 12) : JSON.stringify(body).slice(0, 40)}`;
    const res = await mem1.fetch(path, { method, headers: { "content-type": "application/json" }, data: body });
    expect(res.status(), label).toBe(400);
    noStore(res, label);
    const text = await res.text();
    expect(JSON.parse(text), label).toEqual({ error: "invalid_input" });
    expectNoSecrets(text, label);
  }
  expect((await accountView(mem1)).json.key).toEqual({ state: "not_set" });
  expect((await harness.aiGatewayCalls()).calls).toBe(0);
  await mem1.dispose();
});

test("AC-17 Không lộ qua response khác", async ({ page, baseURL, harness, playwright }) => {
  await createMember(harness, MEM1);
  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  await seedUserKey(mem1, { token: TOKEN1, model: "m1" });

  for (const path of [ADMIN_AI, "/api/admin/members", "/api/status", "/api/session"]) {
    const res = await page.request.get(path);
    expect(res.status(), `admin GET ${path}`).toBe(200);
    expectNoSecrets(await res.text(), `admin GET ${path}`, ["WXYZ"]);
  }
  const memSession = await mem1.get("/api/session");
  expect(memSession.status()).toBe(200);
  expectNoSecrets(await memSession.text(), "mem1 GET /api/session", ["WXYZ"]);

  // Cài đặt AI của admin giữ đúng dạng { baseUrl, appKey }: key cá nhân không thành key của app.
  expect(await adminAiSettings(page.request)).toEqual({ baseUrl: { state: "not_set" }, appKey: { state: "not_set" } });
  await mem1.dispose();
});

/** Id member theo username qua API admin (dữ liệu dựng, không phải thao tác UI). */
async function memberId(adminApi: APIRequestContext, username: string): Promise<number> {
  const res = await adminApi.get("/api/admin/members");
  expect(res.status()).toBe(200);
  const { members } = (await res.json()) as { members: Array<{ id: number; username: string }> };
  const found = members.find((m) => m.username === username);
  expect(found, `member ${username}`).toBeTruthy();
  return found!.id;
}

test("AC-19 Khu Tài khoản: mỗi trang một việc, đi lại bằng thanh con", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MEM1);
  await actAs(harness, context, baseURL!, MEM1);
  const sidebarAccount = page.getByTestId("sidebar-account");
  const passwordForm = page.getByTestId("account-current-password");

  // Sidebar "Tài khoản" → /account: nội dung 029, không có khối key.
  await page.goto("/");
  await expect(sidebarAccount).toBeVisible(T10);
  await sidebarAccount.click();
  await expect(page).toHaveURL(/\/account$/, T10);
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  await expect(page.getByTestId("account-username")).toHaveText(MEM1, T10);
  await expect(passwordForm).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await expect(page.getByTestId("account-ai-key-page")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: BLOCK_TITLE, exact: true })).toHaveCount(0);
  await expectAccountNav(page, "info");
  await expect(sidebarAccount).toHaveAttribute("aria-current", "page");

  // Thanh con "Key AI" → /account/ai-key: chỉ khối key, không có form đổi mật khẩu.
  await page.getByTestId("account-nav-ai-key").click();
  await expect(page).toHaveURL(/\/account\/ai-key$/, T10);
  await expect(page.getByTestId("account-ai-key-page")).toBeVisible(T10);
  await expect(block(page)).toBeVisible(T10);
  await expect(page.getByRole("heading", { level: 2, name: BLOCK_TITLE, exact: true })).toBeVisible();
  await expect(passwordForm).toHaveCount(0);
  await expect(page.getByTestId("account-page")).toHaveCount(0);
  await expect(page.getByTestId("account-username")).toHaveCount(0);
  await expectAccountNav(page, "ai-key");
  await expect(sidebarAccount).toHaveAttribute("aria-current", "page");

  // Thanh con "Thông tin" → về /account.
  await page.getByTestId("account-nav-info").click();
  await expect(page).toHaveURL(/\/account$/, T10);
  expect(new URL(page.url()).pathname).toBe(ACCOUNT_INFO_URL);
  await expect(page.getByTestId("account-page")).toBeVisible(T10);
  await expect(passwordForm).toBeVisible(T10);
  await expect(block(page)).toHaveCount(0);
  await expectAccountNav(page, "info");

  // Deep link: tải thẳng /account/ai-key rồi tải lại, không bị chuyển hướng.
  await page.goto(ACCOUNT_URL);
  await expect(page.getByTestId("account-ai-key-page")).toBeVisible(T10);
  await page.reload();
  await expect(page).toHaveURL(/\/account\/ai-key$/, T10);
  await expect(page.getByTestId("account-ai-key-page")).toBeVisible(T10);
  await expect(block(page)).toBeVisible(T10);
  await expectAccountNav(page, "ai-key");
  await expect(sidebarAccount).toHaveAttribute("aria-current", "page");
  expect(new URL(page.url()).pathname).toBe(ACCOUNT_URL);
});
