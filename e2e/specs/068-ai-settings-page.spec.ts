// @story: 068
import { createHash } from "node:crypto";
import { test, expect, type AiGatewayScript, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Page } from "@playwright/test";

const T0 = "2026-12-10T01:23:00.000Z"; // 08:23 giờ Việt Nam
const T0_LOCAL_HM = "08:23";
const T10 = { timeout: 10_000 };
const BASE = "/api/admin/ai-settings";
const PAGE_URL = "/admin/ai-settings";
const TOKEN = "sk-test-0123456789abcdefWXYZ";
const TOKEN2 = "sk-other-0123456789abcdefQRST";
const TOKEN_MIDDLE = "0123456789abcdef";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
const URL_MASKED = "https://li…al";
const MODEL = "corp/Fast-Alias@2";
const SECRETS = [TOKEN, TOKEN2, TOKEN_MIDDLE, URL_, HOST];

const LIMITATION_TITLE = "Giới hạn của việc mã hoá";
const LIMITATION_BODY =
  "Key và base URL được mã hoá khi lưu và chỉ hiện lại ở dạng che. Nhưng server phải giải mã được key để gọi LiteLLM, nên người kiểm soát máy chủ (admin máy chủ, tiến trình chạy cùng user Windows) vẫn lấy được key. Mã hoá khi lưu cũng không bảo vệ key lúc gửi qua HTTP trong mạng LAN.";
const REENTRY_TITLE = "Cần nhập lại base URL và key";
const REENTRY_BODY =
  "App không giải mã được giá trị đã lưu vì khoá chủ đã mất hoặc không khớp. Nhập lại ở các khối bên dưới; kiểm thử và gọi model chỉ chạy lại sau khi nhập lại.";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const fingerprintOf = (u: string) => createHash("sha256").update(u).digest("hex").slice(0, 8);

// ---- Dựng trạng thái "Given" qua API admin của 067 (đã khoá) bằng cookie admin của page ----

async function put(api: APIRequestContext, path: string, data: unknown): Promise<APIResponse> {
  return api.fetch(`${BASE}${path}`, { method: "PUT", headers: { "content-type": "application/json" }, data });
}
async function seedBaseUrl(page: Page) {
  const res = await put(page.request, "/base-url", { baseUrl: URL_ });
  expect(res.status(), "seed base URL").toBe(200);
}
async function seedKey(page: Page, body: { token: string; model: string; authHeader?: "bearer" | "x-api-key" }) {
  const res = await put(page.request, "/app-key", body);
  expect(res.status(), "seed key").toBe(200);
}
async function deleteKeyViaApi(page: Page) {
  const res = await page.request.fetch(`${BASE}/app-key`, { method: "DELETE", headers: { "content-type": "application/json" }, data: {} });
  expect(res.status(), "delete key").toBe(200);
}
async function appKeyState(page: Page): Promise<string> {
  const res = await page.request.get(BASE);
  expect(res.status()).toBe(200);
  return (await res.json()).appKey.state;
}

// ---- Tương tác như người dùng ----

async function openPage(page: Page) {
  await page.goto(PAGE_URL);
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
}
/** (192) Giới hạn mã hoá và lệnh so bản dịch nằm trong "Bảo mật và kiểm tra nâng cao", gập sẵn. */
async function openAdvanced(page: Page) {
  const more = page.getByTestId("ai-settings-advanced");
  await expect(more).toBeAttached(T10);
  if ((await more.getAttribute("open")) === null) await more.locator("summary").first().click();
}
async function saveBaseUrl(page: Page, value: string) {
  // (192) Base URL đã đặt thì ô nhập nằm sau "Đổi base URL".
  await expect(page.getByTestId("ai-base-url-input")).toBeAttached(T10);
  const change = page.getByTestId("ai-base-url-change");
  if ((await change.count()) > 0 && (await change.getAttribute("open")) === null) await change.locator("summary").first().click();
  await page.getByTestId("ai-base-url-input").fill(value);
  await page.getByTestId("ai-base-url-save").click();
}
async function saveKey(page: Page, opts: { token?: string; model?: string }) {
  if (opts.token !== undefined) await page.getByTestId("ai-key-token-input").fill(opts.token);
  if (opts.model !== undefined) await page.getByTestId("ai-key-model-input").fill(opts.model);
  await page.getByTestId("ai-key-save").click();
}
async function fetchModels(page: Page, token?: string) {
  if (token !== undefined) await page.getByTestId("ai-key-token-input").fill(token);
  await page.getByTestId("ai-key-fetch-models").click();
}
async function suggestedModels(page: Page): Promise<string[]> {
  return page
    .getByTestId("ai-key-model-suggestions")
    .locator("button[data-model]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-model") ?? ""));
}

async function expectBaseUrlSet(page: Page) {
  await expect(page.getByTestId("ai-base-url-state")).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("ai-base-url-masked")).toHaveText(URL_MASKED);
}
async function expectKeySet(page: Page, masked: string, model: string, authHeader: "bearer" | "x-api-key") {
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("ai-key-state")).toHaveText(/Đã lưu/);
  await expect(page.getByTestId("ai-key-masked")).toHaveText(masked);
  await expect(page.getByTestId("ai-key-model")).toHaveText(model);
  await expect(page.getByTestId("ai-key-auth-header")).toHaveAttribute("data-value", authHeader);
  await expect(page.getByTestId("ai-key-auth-header")).toHaveText(authHeader === "bearer" ? "Bearer" : "x-api-key");
}

/** Nội dung trang (HTML + chữ hiển thị) và giá trị mọi ô nhập không chứa bí mật. */
async function expectPageHasNoSecrets(page: Page, extra: string[] = []) {
  const html = await page.content();
  const text = await page.locator("body").innerText();
  const values = await page.locator("input, textarea").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  for (const s of [...SECRETS, ...extra]) {
    expect(html, `HTML chứa ${s}`).not.toContain(s);
    expect(text, `chữ trang chứa ${s}`).not.toContain(s);
    for (const v of values) expect(v, `ô nhập chứa ${s}`).not.toContain(s);
  }
}
function expectNoSecrets(text: string, label: string) {
  for (const s of SECRETS) expect(text, `${label} chứa ${s}`).not.toContain(s);
}

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---------------------------------------------------------------------------

test("AC-1 Admin mở Cài đặt AI khi chưa cấu hình", async ({ page, harness }) => {
  await page.goto("/");
  const sidebar = page.getByTestId("app-sidebar");
  const nav = sidebar.getByTestId("nav-admin-ai-settings");
  await expect(nav).toBeVisible(T10);
  await expect(nav).toHaveText(/Cài đặt AI/);
  // Mục thứ ba của nhóm Quản trị, sau Thành viên.
  await expect
    .poll(() => sidebar.locator('[data-nav-group="admin"] [data-testid^="nav-admin-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10)
    .toEqual(["nav-admin-invites", "nav-admin-members", "nav-admin-ai-settings", "nav-admin-projects"]);

  await nav.click();
  await expect(page).toHaveURL(/\/admin\/ai-settings$/, T10);
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
  await expect(page.getByTestId("nav-admin-ai-settings")).toHaveAttribute("aria-current", "page");

  await expect(page.getByTestId("ai-base-url-state")).toHaveAttribute("data-state", "not_set", T10);
  await expect(page.getByTestId("ai-base-url-state")).toHaveText(/Chưa đặt/);
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "not_set");
  await expect(page.getByTestId("ai-key-state")).toHaveText(/Chưa có/);

  const limitation = page.getByTestId("ai-settings-limitation");
  await openAdvanced(page);
  await expect(limitation).toBeVisible();
  await expect(limitation).toContainText(LIMITATION_TITLE);
  await expect(limitation).toContainText(LIMITATION_BODY);
  await expect(page.getByTestId("ai-settings-reentry")).toHaveCount(0);

  // `/admin` vẫn mở Link mời.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/invites$/, T10);
});

test("AC-2 Đặt base URL, chỉ hiện dạng che và dấu vân", async ({ page, harness }) => {
  await harness.setClock(T0);
  await openPage(page);

  await saveBaseUrl(page, `  ${URL_}/  `);
  await expectBaseUrlSet(page);
  await expect(page.getByTestId("ai-base-url-state")).toHaveText(/Đã đặt/);
  await expect(page.getByTestId("ai-base-url-fingerprint")).toContainText(fingerprintOf(URL_));
  await expect(page.getByTestId("ai-base-url-block")).toContainText(T0_LOCAL_HM);
  await expect(page.getByTestId("ai-base-url-input")).toHaveValue("");

  await page.reload();
  await expectBaseUrlSet(page);
  await expect(page.getByTestId("ai-base-url-input")).toHaveValue("");
  await expectPageHasNoSecrets(page);
});

test("AC-3 Base URL không hợp lệ bị từ chối kèm lý do, giá trị cũ giữ nguyên", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await openPage(page);
  await expectBaseUrlSet(page);

  const cases: Array<[string, string, string]> = [
    [`http://${HOST}`, "not_https", "Base URL phải dùng https://."],
    [`${URL_}/v1`, "v1_suffix", "Bỏ /v1 ở cuối: app tự thêm /v1/… khi gọi LiteLLM."],
    [`https://u:p@${HOST}`, "has_credentials", "Base URL không được chứa tên đăng nhập hay mật khẩu (dạng https://user:pass@…)."],
  ];
  const error = page.getByTestId("ai-base-url-error");
  for (const [input, reason, message] of cases) {
    await saveBaseUrl(page, input);
    await expect(error, reason).toHaveAttribute("data-reason", reason, T10);
    await expect(error, reason).toHaveText(message);
    await expect(error).toHaveAttribute("role", "alert");
    await expect(page.getByTestId("ai-base-url-input")).toHaveAttribute("aria-invalid", "true");
    await expectBaseUrlSet(page);
  }
});

test("AC-4 Lưu key lần đầu với model gõ tay tên tuỳ ý", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await openPage(page);

  const tokenInput = page.getByTestId("ai-key-token-input");
  await expect(tokenInput).toHaveAttribute("type", "password");
  await expect(tokenInput).toHaveAttribute("autocomplete", "off");
  await expect(page.getByTestId("ai-key-auth-header-bearer")).toBeChecked();

  await saveKey(page, { token: TOKEN, model: MODEL });
  await expectKeySet(page, "sk-…WXYZ", MODEL, "bearer");
  await expect(tokenInput).toHaveValue("");
  await expectPageHasNoSecrets(page);
});

test("AC-5 Lỗi khi lưu key hiện tại chỗ, không lưu", async ({ page, harness }) => {
  await openPage(page);
  const error = page.getByTestId("ai-key-error");

  await saveKey(page, { token: "short", model: "m1" });
  await expect(error).toHaveAttribute("data-error", "invalid_token", T10);
  await expect(error).toHaveText("Key không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.");
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "not_set");

  // Model trống không chặn nút Lưu (GATE 2): server trả invalid_model.
  await saveKey(page, { token: TOKEN, model: "" });
  await expect(error).toHaveAttribute("data-error", "invalid_model", T10);
  await expect(error).toHaveText("Nhập model (1–200 ký tự, không có ký tự điều khiển).");
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "not_set");
  expect(await appKeyState(page)).toBe("not_set");
});

test("AC-6 Gợi ý model bằng token đang gõ, chưa lưu key", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await openPage(page);
  await harness.setAiGateway({ models: [MODEL, "claude-sonnet-x", "gpt-4o", MODEL], acceptToken: TOKEN });

  await fetchModels(page, TOKEN);
  // Gộp trùng, sắp theo code point, không lọc claude-*.
  await expect.poll(() => suggestedModels(page), T10).toEqual(["claude-sonnet-x", MODEL, "gpt-4o"]);
  const message = page.getByTestId("ai-key-models-message");
  await expect(message).toHaveAttribute("data-result", "ok");
  await expect(message).toHaveText("LiteLLM trả về 3 model. Chọn một model hoặc gõ tên khác.");
  expect(await appKeyState(page)).toBe("not_set");
  expect((await harness.aiGatewayCalls()).lastAuthHeader).toBe("bearer");

  const gpt = page.getByTestId("ai-key-model-suggestions").locator('button[data-model="gpt-4o"]');
  await gpt.click();
  await expect(page.getByTestId("ai-key-model-input")).toHaveValue("gpt-4o");
  await expect(gpt).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("ai-key-save").click();
  await expectKeySet(page, "sk-…WXYZ", "gpt-4o", "bearer");
});

test("AC-7 Gợi ý model không lấy được", async ({ page, harness }) => {
  const message = page.getByTestId("ai-key-models-message");

  // Chưa đặt base URL: hướng dẫn đặt trước, không gọi gateway.
  await openPage(page);
  await fetchModels(page, TOKEN);
  await expect(message).toHaveAttribute("data-result", "base_url_not_set", T10);
  await expect(message).toHaveText("Cần đặt base URL trước khi lấy danh sách model.");
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  // Base URL đã đặt, gateway chỉ nhận TOKEN: TOKEN2 bị từ chối (401).
  await seedBaseUrl(page);
  await harness.setAiGateway({ models: [MODEL], acceptToken: TOKEN });
  await openPage(page);
  await fetchModels(page, TOKEN2);
  await expect(message).toHaveAttribute("data-result", "key_rejected", T10);
  await expect(message).toHaveAttribute("data-tone", "error");
  await expect(message).toContainText("Không lấy được danh sách model: key bị từ chối (401).");
  // Ô token vẫn giữ TOKEN2 đang gõ (đúng hành vi), nên chỉ kiểm thông báo.
  expectNoSecrets(await message.innerText(), "thông báo gợi ý model");

  // Gateway không trả model nào: vẫn gõ tay và lưu được.
  await harness.setAiGateway({ models: [] });
  await fetchModels(page, TOKEN);
  await expect(message).toHaveAttribute("data-result", "ok", T10);
  await expect(message).toHaveText("LiteLLM không trả model nào cho key này. Gõ tên model rồi lưu.");
  expect(await suggestedModels(page)).toEqual([]);
  await saveKey(page, { model: "tu-go-tay" });
  await expectKeySet(page, "sk-…WXYZ", "tu-go-tay", "bearer");
});

test("AC-8 Kiểm thử thành công, model của key có trong danh sách", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await seedKey(page, { token: TOKEN, model: MODEL, authHeader: "bearer" });
  await openPage(page);
  await harness.setAiGateway({ models: [MODEL, "x"], acceptToken: TOKEN });
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  await page.getByTestId("ai-check-run").click();
  const result = page.getByTestId("ai-check-result");
  await expect(result).toHaveAttribute("data-result", "ok", T10);
  await expect(result).toHaveAttribute("data-model-listed", "true");
  await expect(result).toContainText("Kết nối được");
  await expect(result).toContainText(`LiteLLM trả về 2 model, có model của key (${MODEL}).`);
  await expect(result).toContainText("Kiểm thử lúc");
  expect(await harness.aiGatewayCalls()).toEqual({ calls: 1, lastAuthHeader: "bearer" });
  await expectPageHasNoSecrets(page);
});

test("AC-9 Kiểm thử: model của key không có trong danh sách là cảnh báo", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await seedKey(page, { token: TOKEN, model: "m-khong-co" });
  await openPage(page);
  await harness.setAiGateway({ models: [MODEL] });

  await page.getByTestId("ai-check-run").click();
  const result = page.getByTestId("ai-check-result");
  await expect(result).toHaveAttribute("data-result", "ok", T10);
  await expect(result).toHaveAttribute("data-model-listed", "false");
  await expect(result).toContainText("Kết nối được, nhưng model của key không có trong danh sách");
  await expect(result).toContainText("LiteLLM trả về 1 model, không có m-khong-co. Lần gọi model có thể bị từ chối (403)");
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
    script: { status: 401 },
    result: "key_rejected",
    attr: ["data-status", "401"],
    title: "Key bị từ chối (401)",
    body: "LiteLLM không nhận key này. Kiểm tra key còn hạn và đúng, rồi lưu lại ở khối Key của app.",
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
    name: "not_found",
    script: { status: 404 },
    result: "not_found",
    attr: ["data-status", "404"],
    title: "Không tìm thấy API của LiteLLM (404)",
    body: "Base URL có thể sai đường dẫn hoặc không phải LiteLLM. Kiểm tra lại địa chỉ gốc.",
  },
  {
    name: "unreachable/tls_untrusted",
    script: { unreachable: "tls_untrusted" },
    result: "unreachable",
    attr: ["data-reason", "tls_untrusted"],
    title: "Không kết nối được tới LiteLLM",
    body: "Chứng chỉ TLS không được tin cậy (thường do CA nội bộ của công ty). Cấu hình CA cho app bằng NODE_EXTRA_CA_CERTS hoặc kho chứng chỉ hệ thống, khởi động lại app rồi thử lại.",
  },
  {
    name: "unreachable/timeout",
    script: { unreachable: "timeout" },
    result: "unreachable",
    attr: ["data-reason", "timeout"],
    title: "Không kết nối được tới LiteLLM",
    body: "Quá 15 giây không có phản hồi. Kiểm tra VPN và proxy (HTTPS_PROXY, NO_PROXY) rồi thử lại.",
  },
];
for (const f of FAILURES) {
  test(`AC-10 Kiểm thử thất bại hiện mã phân loại: ${f.name}`, async ({ page, harness }) => {
    await seedBaseUrl(page);
    await seedKey(page, { token: TOKEN, model: MODEL });
    await openPage(page);
    await harness.setAiGateway(f.script);

    await page.getByTestId("ai-check-run").click();
    const result = page.getByTestId("ai-check-result");
    await expect(result).toHaveAttribute("data-result", f.result, T10);
    await expect(result).toHaveAttribute(f.attr[0], f.attr[1]);
    await expect(result).toContainText(f.title);
    await expect(result).toContainText(f.body);
    if (f.result === "unreachable") await expect(result).toContainText("Chi tiết: chạy pnpm -s litellm-check trên máy chạy app.");
    expect((await harness.aiGatewayCalls()).calls).toBe(1);
    await expectPageHasNoSecrets(page);
  });
}

test("AC-11 Kiểm thử khi chưa đủ cấu hình không gọi gateway", async ({ page, harness }) => {
  const run = page.getByTestId("ai-check-run");
  const result = page.getByTestId("ai-check-result");
  async function expectBlocked(code: string, message: string) {
    await expect(result).toHaveAttribute("data-result", code, T10);
    await expect(result).toHaveText(message);
    await expect(run).toBeDisabled();
    const id = await result.getAttribute("id");
    expect(id, "ai-check-result cần id để nút trỏ aria-describedby").toBeTruthy();
    const escaped = (id ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await expect(run).toHaveAttribute("aria-describedby", new RegExp(`(^|\\s)${escaped}(\\s|$)`));
  }

  // Chưa có gì.
  await openPage(page);
  await expectBlocked("base_url_not_set", "Cần đặt base URL trước khi kiểm thử.");

  // Có key, chưa có base URL (base URL được báo trước).
  await seedKey(page, { token: TOKEN, model: MODEL });
  await openPage(page);
  await expectBlocked("base_url_not_set", "Cần đặt base URL trước khi kiểm thử.");

  // Có base URL, chưa có key.
  await deleteKeyViaApi(page);
  await seedBaseUrl(page);
  await openPage(page);
  await expectBlocked("key_not_set", "Cần lưu key của app trước khi kiểm thử.");

  expect((await harness.aiGatewayCalls()).calls).toBe(0);
});

test("AC-12 Thay key: đổi model và kiểu header giữ token; đổi token đổi dạng che", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await seedKey(page, { token: TOKEN, model: "m1", authHeader: "bearer" });
  await openPage(page);
  await expect(page.getByTestId("ai-key-model-input")).toHaveValue("m1", T10);
  await expect(page.getByTestId("ai-key-token-input")).toHaveValue("");
  await expect(page.getByTestId("ai-key-auth-header-bearer")).toBeChecked();

  await page.getByTestId("ai-key-auth-header-x-api-key").check();
  await saveKey(page, { model: "m2" });
  await expectKeySet(page, "sk-…WXYZ", "m2", "x-api-key");

  await saveKey(page, { token: TOKEN2 });
  await expectKeySet(page, "sk-…QRST", "m2", "x-api-key");
  await expect(page.getByTestId("ai-key-auth-header-x-api-key")).toBeChecked();
  await expect(page.getByTestId("ai-key-token-input")).toHaveValue("");

  await harness.setAiGateway({ models: ["m2"], acceptToken: TOKEN2 });
  await page.getByTestId("ai-check-run").click();
  const result = page.getByTestId("ai-check-result");
  await expect(result).toHaveAttribute("data-result", "ok", T10);
  await expect(result).toContainText("Kết nối được");
  expect((await harness.aiGatewayCalls()).lastAuthHeader).toBe("x-api-key");
  await expectPageHasNoSecrets(page);
});

test("AC-13 Xoá key có xác nhận", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await seedKey(page, { token: TOKEN, model: MODEL });
  await openPage(page);
  await expectKeySet(page, "sk-…WXYZ", MODEL, "bearer");

  const dialog = page.getByTestId("ai-key-delete-dialog");
  await page.getByTestId("ai-key-delete").click();
  await expect(dialog).toBeVisible(T10);
  await expect(dialog).toContainText("Xoá key của app?");
  await expect(dialog).toContainText(
    "Sau khi xoá, app không gọi được LiteLLM bằng key này nữa cho tới khi lưu key mới. Base URL vẫn giữ. Không hoàn tác được: muốn dùng lại phải dán lại key.",
  );
  await expect(page.getByTestId("ai-key-delete-cancel")).toBeFocused();
  await page.getByTestId("ai-key-delete-cancel").click();
  await expect(dialog).toBeHidden(T10);
  await expectKeySet(page, "sk-…WXYZ", MODEL, "bearer");
  expect(await appKeyState(page)).toBe("set");

  await page.getByTestId("ai-key-delete").click();
  await expect(dialog).toBeVisible(T10);
  await page.getByTestId("ai-key-delete-confirm").click();
  await expect(dialog).toBeHidden(T10);
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "not_set", T10);
  await expect(page.getByTestId("ai-key-state")).toHaveText(/Chưa có/);
  await expect(page.getByTestId("ai-key-delete")).toHaveCount(0);
  await expectBaseUrlSet(page);
  expect(await appKeyState(page)).toBe("not_set");
});

test("AC-14 Cần nhập lại khi mất khoá chủ", async ({ page, harness }) => {
  await seedBaseUrl(page);
  await seedKey(page, { token: TOKEN, model: MODEL });
  await harness.setAiMasterKey("lost");
  await openPage(page);

  await expect(page.getByTestId("ai-base-url-state")).toHaveAttribute("data-state", "needs_reentry", T10);
  await expect(page.getByTestId("ai-base-url-state")).toHaveText(/Cần nhập lại/);
  await expect(page.getByTestId("ai-base-url-block")).toContainText("Không đọc được, cần nhập lại");
  await expect(page.getByTestId("ai-base-url-block")).not.toContainText(URL_MASKED);
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "needs_reentry");
  await expect(page.getByTestId("ai-key-state")).toHaveText(/Cần nhập lại/);
  await expect(page.getByTestId("ai-key-masked")).toHaveText("sk-…WXYZ");
  await expect(page.getByTestId("ai-key-model")).toHaveText(MODEL);
  const reentry = page.getByTestId("ai-settings-reentry");
  await expect(reentry).toBeVisible();
  await expect(reentry).toContainText(REENTRY_TITLE);
  await expect(reentry).toContainText(REENTRY_BODY);
  await expectPageHasNoSecrets(page);

  // Lưu key không có token → cần nhập token.
  await saveKey(page, { token: "", model: MODEL });
  const keyError = page.getByTestId("ai-key-error");
  await expect(keyError).toHaveAttribute("data-error", "token_required", T10);
  await expect(keyError).toHaveText("Key cần nhập lại: dán key rồi lưu.");

  // Kiểm thử bị chặn: base URL cần nhập lại, không gọi gateway.
  await expect(page.getByTestId("ai-check-run")).toBeDisabled();
  await expect(page.getByTestId("ai-check-result")).toHaveAttribute("data-result", "base_url_needs_reentry");
  await expect(page.getByTestId("ai-check-result")).toHaveText("Base URL cần nhập lại trước khi kiểm thử.");
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  // Nhập lại cả hai.
  await saveBaseUrl(page, URL_);
  await expectBaseUrlSet(page);
  await saveKey(page, { token: TOKEN, model: MODEL });
  await expectKeySet(page, "sk-…WXYZ", MODEL, "bearer");
  await expect(page.getByTestId("ai-settings-reentry")).toHaveCount(0, T10);
  await expectPageHasNoSecrets(page);
});

test("AC-15 Chỉ admin", async ({ page, context, baseURL, harness }) => {
  await harness.createAccount({ username: "mem1", password: "mem1-pass-12345", role: "member" });
  await harness.setAccess("mem1", [{ tool: "translator", projects: ["org:fake/1"] }]);
  await actAs(harness, context, baseURL!, "mem1");

  await page.goto("/");
  await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
  await expect(page.getByTestId("nav-admin-ai-settings")).toHaveCount(0);
  await expect(page.getByTestId("app-sidebar")).not.toContainText("Cài đặt AI");

  await page.goto(PAGE_URL);
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", "admin");
  await expect(page).toHaveURL(/\/admin\/ai-settings$/);
  await expect(page.getByTestId("admin-ai-settings-page")).toHaveCount(0);
  await expect(page.getByTestId("ai-base-url-input")).toHaveCount(0);
  await expect(page.getByTestId("ai-key-token-input")).toHaveCount(0);

  const check = await page.request.post(`${BASE}/check`, { data: {} });
  expect(check.status()).toBe(403);
  expect(await check.json()).toEqual({ error: "forbidden" });
  expect((await harness.aiGatewayCalls()).calls).toBe(0);
});

test("AC-16 Hợp đồng HTTP của endpoint kiểm thử", async ({ page, harness }) => {
  const api = page.request;
  const post = async (data: unknown): Promise<APIResponse> => {
    const res = await api.fetch(`${BASE}/check`, { method: "POST", headers: { "content-type": "application/json" }, data });
    expect(res.headers()["cache-control"], `no-store: ${typeof data === "string" ? data.slice(0, 20) : JSON.stringify(data)}`).toContain("no-store");
    return res;
  };
  await seedBaseUrl(page);
  await seedKey(page, { token: TOKEN, model: MODEL });
  const keyBefore = (await (await api.get(BASE)).json()).appKey;

  // Body sai → 400 invalid_input, không 500, không lộ.
  const invalid: unknown[] = [`{"token":"${TOKEN}"`, "[]", { token: TOKEN, extra: 1 }, { authHeader: "basic" }];
  for (const body of invalid) {
    const res = await post(body);
    const label = typeof body === "string" ? body.slice(0, 12) : JSON.stringify(body).slice(0, 30);
    expect(res.status(), label).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text), label).toEqual({ error: "invalid_input" });
    expectNoSecrets(text, label);
  }
  const notJson = await api.fetch(`${BASE}/check`, { method: "POST", headers: { "content-type": "text/plain" }, data: "{}" });
  expect(notJson.status()).toBe(415);

  await harness.setAiGateway({ models: [MODEL], acceptToken: TOKEN });

  // Key đã lưu.
  const saved = await post({});
  expect(saved.status()).toBe(200);
  const savedText = await saved.text();
  expect(JSON.parse(savedText)).toEqual({ result: "ok", source: "saved", models: [MODEL], truncated: false, modelListed: true });
  expectNoSecrets(savedText, "saved");

  // Token trên form: không lưu, không có modelListed, dùng kiểu header gửi lên.
  const form = await post({ token: TOKEN, authHeader: "x-api-key" });
  expect(form.status()).toBe(200);
  const formText = await form.text();
  const formJson = JSON.parse(formText);
  expect(formJson).toMatchObject({ result: "ok", source: "form", models: [MODEL], truncated: false });
  expect(formJson).not.toHaveProperty("modelListed");
  expectNoSecrets(formText, "form");
  expect(await harness.aiGatewayCalls()).toEqual({ calls: 2, lastAuthHeader: "x-api-key" });
  expect((await (await api.get(BASE)).json()).appKey).toEqual(keyBefore);

  // Token có ký tự điều khiển → 400 invalid_token, không gọi gateway.
  const evil = await post({ token: "sk-abc\r\nX-Evil: 1" });
  expect(evil.status()).toBe(400);
  const evilText = await evil.text();
  expect(JSON.parse(evilText)).toEqual({ error: "invalid_token" });
  expect(evilText).not.toContain("X-Evil");
  expect((await harness.aiGatewayCalls()).calls).toBe(2);
});
