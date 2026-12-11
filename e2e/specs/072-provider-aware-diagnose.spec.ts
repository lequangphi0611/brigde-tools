// @story: 072
import { createHash } from "node:crypto";
import { test, expect, type AiGatewayScript, type EngineCall, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Locator, Page, Response } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z"; // 10:00 giờ Việt Nam (giờ của đồng hồ giả sau reset)
const NOW_LOCAL_HM = "10:00";
const T10 = { timeout: 10_000 };
const BASE = "/api/admin/ai-settings";
const AI_SETTINGS_URL = "/admin/ai-settings";
const TOKEN = "sk-test-0123456789abcdefWXYZ";
const TOKEN_MIDDLE = "0123456789abcdef";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
const MODEL = "corp/Fast-Alias@2";

const CLI = "claude-cli";
const API = "anthropic-api";
type ProviderId = typeof CLI | typeof API;
const CLI_CALL: EngineCall = { provider: CLI, model: null };
const API_CALL: EngineCall = { provider: API, model: MODEL };

const fingerprintOf = (u: string) => createHash("sha256").update(u).digest("hex").slice(0, 8);
const SECRETS = [TOKEN, TOKEN_MIDDLE, URL_, HOST, MODEL, "WXYZ", fingerprintOf(URL_)];

// ---- Copy chính xác (mục UI của spec 072) ----
const PROVIDER_LABEL = "Cách gọi model khi dịch:";
const PROVIDER_NAME: Record<ProviderId, string> = { [CLI]: "Claude CLI", [API]: "API (LiteLLM)" };
const SETTINGS_LINK = "Mở Cài đặt AI";
const API_TITLE = "API (LiteLLM)";
const API_BADGE = { never: "Chưa kiểm", ok: "Kết nối được", fail: "Lỗi" } as const;
const API_NEVER =
  "Chưa kiểm cho cách gọi này. Bấm “Kiểm lại” để gọi thử LiteLLM bằng base URL và key đã lưu (lấy danh sách model, không tốn token).";
const API_OK = "Lấy được danh sách model của LiteLLM bằng base URL và key đã lưu (không tốn token).";
const MODEL_WARNING_TITLE = "Model của key không có trong danh sách LiteLLM trả về";
const MODEL_WARNING_HINT_START = "Lần gọi model có thể bị từ chối (403).";
const SETX_SENTENCE = "Đặt biến ở mức user (setx), đăng xuất rồi đăng nhập lại, rồi khởi động lại app.";
const DIAGNOSE_COMMAND = "pnpm diagnose --scheduler --skip-claude";
const CLAUDE_UNUSED =
  "Không dùng để dịch lúc này: app đang dịch qua API (LiteLLM). Job API vẫn đọc maxInputChars, timeoutSeconds, concurrency trong file cấu hình này, nên chỉ lỗi file cấu hình mới ảnh hưởng việc dịch.";
const ENGINE_TITLE = "Lần gọi model cuối";
const ENGINE_PROVIDER: Record<ProviderId, string> = { [CLI]: "qua Claude CLI", [API]: "qua API (LiteLLM)" };
const ENGINE_API_PROCESS_FAILED = "LiteLLM trả lỗi";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

// ---- Dữ liệu GitHub giả ----
function issue(nodeId: string, number: number, title: string, body: string): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body,
    assignees: [],
    updatedAt: NOW,
    comments: [],
  };
}
const issueA = issue("I_A", 12, "ログイン画面が崩れる", "ログイン後に画面が白くなります。");
const issueB = issue("I_B", 13, "検索結果が表示されない", "検索ボタンを押しても何も起きません。");
const issueC = issue("I_C", 14, "通知が届かない", "メール通知が届きません。");

/** Board giả của org:fake/1, cộng dồn qua các lần "dịch một issue" (seedIssues thay toàn bộ board). */
class Board {
  private issues: SeedIssue[] = [];
  constructor(private readonly harness: Harness) {}
  /** Vòng poll đầu (BASELINE) trên board rỗng để các issue seed sau là issue mới. */
  async baseline() {
    await this.harness.setClock(NOW);
    await this.harness.seedIssues([]);
    await this.harness.runPoll();
  }
  /** "Dịch một issue": seed → poll → chạy hàng đợi dịch. */
  async translate(...issues: SeedIssue[]) {
    this.issues = [...this.issues, ...issues];
    await this.harness.seedIssues(this.issues);
    await this.harness.runPoll();
    return this.harness.runTranslation();
  }
}

// ---- Dựng "Given" qua API admin của 067/071 (đã khoá), bằng cookie admin của page ----

async function send(api: APIRequestContext, path: string, data: unknown): Promise<APIResponse> {
  return api.fetch(`${BASE}${path}`, { method: "PUT", headers: { "content-type": "application/json" }, data });
}
/** "Đủ cấu hình": base URL `URL_` + key `TOKEN` model `MODEL`. */
async function seedFullConfig(page: Page) {
  expect((await send(page.request, "/base-url", { baseUrl: URL_ })).status(), "seed base URL").toBe(200);
  expect((await send(page.request, "/app-key", { token: TOKEN, model: MODEL })).status(), "seed key").toBe(200);
}
/** "Chọn API" / "chọn Claude CLI": `PUT /api/admin/ai-settings/provider` (071). */
async function selectProvider(page: Page, provider: ProviderId) {
  expect((await send(page.request, "/provider", { provider })).status(), `chọn ${provider}`).toBe(200);
}
/** Đủ cấu hình, gateway giả theo kịch bản, đã chọn API. */
async function givenApi(page: Page, harness: Harness, script: AiGatewayScript) {
  await seedFullConfig(page);
  await harness.setAiGateway(script);
  await selectProvider(page, API);
}

async function summaryProblems(page: Page): Promise<string[]> {
  const res = await page.request.get("/api/status/summary");
  expect(res.status()).toBe(200);
  return ((await res.json()) as { problems: string[] }).problems;
}

// ---- Tương tác như người dùng ----

const tid = (page: Page, id: string) => page.getByTestId(id);
const alertBadge = (page: Page) => page.getByTestId("nav-status-alert");
const aiApi = (page: Page) => page.getByTestId("status-ai-api");

async function openStatus(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/status");
  await expect(tid(page, "status-github")).toBeVisible(T10);
}

const isChecksPost = (res: Response) => new URL(res.url()).pathname === "/api/status/checks" && res.request().method() === "POST";
const isSummaryGet = (res: Response) => new URL(res.url()).pathname === "/api/status/summary";

/** Bấm "Kiểm lại", chờ lần kiểm xong và huy hiệu sidebar đọc lại summary sau lần kiểm đó. */
async function recheck(page: Page) {
  const btn = tid(page, "status-recheck");
  await expect(btn).toBeEnabled(T10);
  const done = page.waitForResponse(isChecksPost, T10);
  await btn.click();
  expect((await done).status()).toBe(200);
  await page.waitForResponse(isSummaryGet, T10);
}

/** Chỉ báo provider đang chọn: `data-value`, nhãn, link tới Cài đặt AI. */
async function expectProviderLine(page: Page, provider: ProviderId) {
  const line = tid(page, "status-ai-provider");
  await expect(line).toHaveAttribute("data-value", provider, T10);
  await expect(line).toContainText(PROVIDER_LABEL);
  await expect(line).toContainText(PROVIDER_NAME[provider]);
  await expect(line).not.toContainText(PROVIDER_NAME[provider === CLI ? API : CLI]);
  const link = line.getByTestId("status-ai-provider-link");
  await expect(link).toHaveText(SETTINGS_LINK);
  await expect(link).toHaveAttribute("href", AI_SETTINGS_URL);
}

async function expectSettingsLink(scope: Locator) {
  const link = scope.getByRole("link", { name: SETTINGS_LINK });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", AI_SETTINGS_URL);
}

/** `a` đứng trước `b` trong DOM. */
async function expectBefore(a: Locator, b: Locator, label: string) {
  const handle = await b.elementHandle();
  const before = await a.evaluate((el, other) => !!other && (el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, handle);
  expect(before, label).toBe(true);
}

async function expectNoAttr(el: Locator, ...names: string[]) {
  for (const n of names) await expect(el, `không có ${n}`).not.toHaveAttribute(n, /.*/);
}

function expectNoSecrets(text: string, where: string) {
  for (const s of SECRETS) expect(text, `${where} không chứa bí mật`).not.toContain(s);
}

// ---------------------------------------------------------------------------

test("AC-1 Mặc định Claude CLI: trang hiện provider, không gọi LiteLLM", async ({ page, harness }) => {
  await seedFullConfig(page);
  await harness.setAiGateway({ models: [MODEL, "other"] });
  await openStatus(page);
  await recheck(page);
  await expect(tid(page, "status-claude")).toHaveAttribute("data-state", "ok", T10);

  await expectProviderLine(page, CLI);
  // Dòng provider đứng đầu thân trang, trước lưới khối; lưới giữ thứ tự 009.
  await expectBefore(tid(page, "status-ai-provider"), tid(page, "status-github"), "dòng provider trước khối GitHub");
  await expectBefore(tid(page, "status-claude"), tid(page, "status-poll"), "Claude CLI ở hàng đầu như 009");

  await expect(tid(page, "status-claude")).toContainText("Chạy được");
  await expect(tid(page, "status-claude-unused")).toHaveCount(0);
  await expect(aiApi(page)).toHaveCount(0);
  expect((await harness.aiGatewayCalls()).calls).toBe(0);
  expect(await summaryProblems(page)).toEqual([]);
  await expect(alertBadge(page)).toHaveCount(0);

  await tid(page, "status-ai-provider-link").click();
  await expect(page).toHaveURL(/\/admin\/ai-settings$/);
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
});

test("AC-2 Đang dùng API, LiteLLM trả lời: khối API \"Kết nối được\"", async ({ page, harness }) => {
  await givenApi(page, harness, { models: [MODEL, "other"] });
  await openStatus(page);
  await recheck(page);

  await expectProviderLine(page, API);
  const api = aiApi(page);
  await expect(api).toHaveAttribute("data-state", "ok", T10);
  await expect(page.getByRole("region", { name: API_TITLE })).toBeVisible();
  await expect(api).toContainText(API_BADGE.ok);
  await expect(api).toContainText(API_OK);
  await expect(tid(page, "status-ai-api-checked-at")).toContainText(NOW_LOCAL_HM);
  await expect(tid(page, "status-ai-api-model-warning")).toHaveCount(0);
  await expect(tid(page, "status-ai-api-message")).toHaveCount(0);
  await expectNoAttr(api, "data-result", "data-reason", "data-http-status", "data-network");
  expect((await harness.aiGatewayCalls()).calls).toBe(1);

  // Lưới khi dùng API: [GitHub | API], [Poll | Hàng đợi], [Claude CLI | Cập nhật đẩy].
  await expectBefore(tid(page, "status-ai-provider"), tid(page, "status-github"), "dòng provider trước khối GitHub");
  await expectBefore(tid(page, "status-github"), api, "khối API sau GitHub");
  await expectBefore(api, tid(page, "status-poll"), "khối API ở hàng đầu, trước Poll");
  await expectBefore(tid(page, "status-queue"), tid(page, "status-claude"), "Claude CLI xuống hàng cuối");
  await expect(tid(page, "status-claude-unused")).toHaveText(CLAUDE_UNUSED);

  expect(await summaryProblems(page)).toEqual([]);
  await expect(alertBadge(page)).toHaveCount(0);
});

const FAIL_CASES: Array<{
  name: string;
  script: AiGatewayScript;
  result: string;
  attrs: Record<string, string>;
  message: string;
  inHint: string;
  settingsLink: boolean;
  unreachable: boolean;
  setx: boolean;
}> = [
  { name: "401", script: { status: 401 }, result: "key_rejected", attrs: { "data-http-status": "401" }, message: "Key bị từ chối (401)", inHint: "Cài đặt AI", settingsLink: true, unreachable: false, setx: false },
  { name: "403", script: { status: 403 }, result: "access_denied", attrs: { "data-http-status": "403" }, message: "Không có quyền (403)", inHint: "Cài đặt AI", settingsLink: true, unreachable: false, setx: false },
  { name: "tls_untrusted", script: { unreachable: "tls_untrusted" }, result: "unreachable", attrs: { "data-network": "tls_untrusted" }, message: "Không kết nối được tới LiteLLM", inHint: "NODE_EXTRA_CA_CERTS", settingsLink: false, unreachable: true, setx: true },
  { name: "timeout", script: { unreachable: "timeout" }, result: "unreachable", attrs: { "data-network": "timeout" }, message: "Không kết nối được tới LiteLLM", inHint: "HTTPS_PROXY", settingsLink: false, unreachable: true, setx: true },
  { name: "dns", script: { unreachable: "dns" }, result: "unreachable", attrs: { "data-network": "dns" }, message: "Không kết nối được tới LiteLLM", inHint: "VPN", settingsLink: false, unreachable: true, setx: false },
  { name: "bad_response", script: { badResponse: true }, result: "bad_response", attrs: {}, message: "Địa chỉ không trả về danh sách model của LiteLLM", inHint: "base URL", settingsLink: true, unreachable: false, setx: false },
];
const OPTIONAL_ATTRS = ["data-reason", "data-http-status", "data-network"];

for (const c of FAIL_CASES) {
  test(`AC-3 Đang dùng API, LiteLLM lỗi: mã, gợi ý và huy hiệu (${c.name})`, async ({ page, harness }) => {
    await givenApi(page, harness, c.script);
    await openStatus(page);
    await recheck(page);

    await expectProviderLine(page, API);
    const api = aiApi(page);
    await expect(api).toHaveAttribute("data-state", "fail", T10);
    await expect(api).toHaveAttribute("data-result", c.result);
    for (const [k, v] of Object.entries(c.attrs)) await expect(api).toHaveAttribute(k, v);
    await expectNoAttr(api, ...OPTIONAL_ATTRS.filter((a) => !(a in c.attrs)));
    await expect(api).toContainText(API_BADGE.fail);

    await expect(tid(page, "status-ai-api-message")).toHaveText(c.message);
    const hint = tid(page, "status-ai-api-hint");
    await expect(hint).toBeVisible();
    await expect(hint).toContainText(c.inHint);
    if (c.settingsLink) await expectSettingsLink(hint);
    if (c.unreachable) await expect(hint).toContainText(DIAGNOSE_COMMAND);
    if (c.setx) await expect(hint).toContainText(SETX_SENTENCE);
    else await expect(hint).not.toContainText("setx");
    await expect(tid(page, "status-ai-api-checked-at")).toContainText(NOW_LOCAL_HM);
    expect((await harness.aiGatewayCalls()).calls).toBe(1);

    expect(await summaryProblems(page)).toEqual(["ai_api"]);
    await expect(alertBadge(page)).toBeVisible(T10);
    await expect(alertBadge(page)).toHaveText("1");
  });
}

test("AC-4 Đang dùng API mà credential mất: không gọi LiteLLM, báo cần nhập lại", async ({ page, harness }) => {
  await givenApi(page, harness, { models: [MODEL] });
  await harness.setAiMasterKey("lost");
  await openStatus(page);
  await recheck(page);

  await expectProviderLine(page, API);
  const api = aiApi(page);
  await expect(api).toHaveAttribute("data-state", "fail", T10);
  await expect(api).toHaveAttribute("data-result", "not_configured");
  await expect(api).toHaveAttribute("data-reason", "base_url_needs_reentry");
  await expectNoAttr(api, "data-http-status", "data-network");
  await expect(tid(page, "status-ai-api-message")).toHaveText("Base URL đã lưu không giải mã được, cần nhập lại");
  const hint = tid(page, "status-ai-api-hint");
  await expect(hint).toContainText("Job dịch đang chờ, không tính vào số lần thử.");
  await expectSettingsLink(hint);

  expect((await harness.aiGatewayCalls()).calls).toBe(0);
  expect(await summaryProblems(page)).toEqual(["ai_api"]);
  await expect(alertBadge(page)).toBeVisible(T10);
});

test("AC-5 Model của key không có trong danh sách: cảnh báo, không phải vấn đề", async ({ page, harness }) => {
  await givenApi(page, harness, { models: ["other"] });
  await openStatus(page);
  await recheck(page);

  const api = aiApi(page);
  await expect(api).toHaveAttribute("data-state", "ok", T10);
  await expect(api).toContainText(API_BADGE.ok);
  const warning = tid(page, "status-ai-api-model-warning");
  await expect(warning).toBeVisible();
  await expect(tid(page, "status-ai-api-model-warning-title")).toHaveText(MODEL_WARNING_TITLE);
  const hint = tid(page, "status-ai-api-model-warning-hint");
  await expect(hint).toContainText(MODEL_WARNING_HINT_START);
  await expectSettingsLink(hint);
  await expect(tid(page, "status-ai-api-message")).toHaveCount(0);

  expect(await summaryProblems(page)).toEqual([]);
  await expect(alertBadge(page)).toHaveCount(0);
});

test("AC-6 Đổi provider sau lần kiểm: trang theo provider hiện tại, chờ \"Kiểm lại\"", async ({ page, harness }) => {
  await seedFullConfig(page);
  await harness.setAiGateway({ models: [MODEL] });
  await openStatus(page);
  await recheck(page);
  await expect(tid(page, "status-claude")).toHaveAttribute("data-state", "ok", T10);
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  await selectProvider(page, API);
  await page.reload();
  await expect(tid(page, "status-github")).toBeVisible(T10);
  await expectProviderLine(page, API);
  const api = aiApi(page);
  await expect(api).toHaveAttribute("data-state", "never", T10);
  await expect(api).toContainText(API_BADGE.never);
  await expect(api).toContainText(API_NEVER);
  await expect(tid(page, "status-ai-api-checked-at")).toHaveCount(0);
  await expect(tid(page, "status-ai-api-message")).toHaveCount(0);
  expect(await summaryProblems(page)).toEqual([]);
  await expect(alertBadge(page)).toHaveCount(0);
  expect((await harness.aiGatewayCalls()).calls).toBe(0);

  await recheck(page);
  await expect(api).toHaveAttribute("data-state", "ok", T10);
  await expect(api).toContainText(API_BADGE.ok);
  expect((await harness.aiGatewayCalls()).calls).toBe(1);

  await selectProvider(page, CLI);
  await page.reload();
  await expect(tid(page, "status-github")).toBeVisible(T10);
  await expectProviderLine(page, CLI);
  await expect(aiApi(page)).toHaveCount(0);
  await expect(tid(page, "status-claude-unused")).toHaveCount(0);
  expect((await harness.aiGatewayCalls()).calls).toBe(1);
});

test("AC-7 Đang dùng API: Claude CLI không chạy được chỉ là ghi chú, cấu hình CLI hỏng vẫn là vấn đề", async ({ page, harness }) => {
  await givenApi(page, harness, { models: [MODEL] });
  await harness.setClaudeCliProbe({ status: "not_runnable", reason: "not_found" });
  await openStatus(page);
  await recheck(page);

  const cl = tid(page, "status-claude");
  await expect(cl).toHaveAttribute("data-state", "fail", T10);
  await expect(tid(page, "status-claude-unused")).toHaveText(CLAUDE_UNUSED);
  await expect(tid(page, "status-claude-message")).toContainText("Không chạy được lệnh trong cấu hình");
  await expect(aiApi(page)).toHaveAttribute("data-state", "ok", T10);
  expect(await summaryProblems(page)).toEqual([]);
  await expect(alertBadge(page)).toHaveCount(0);

  await harness.setClaudeCliProbe({ status: "config_problem", code: "config_missing" });
  await recheck(page);
  await expect(tid(page, "status-claude-message")).toHaveAttribute("data-code", "config_missing", T10);
  await expect(tid(page, "status-claude-unused")).toHaveText(CLAUDE_UNUSED);
  expect(await summaryProblems(page)).toEqual(["claude_cli"]);
  await expect(alertBadge(page)).toBeVisible(T10);
  await expect(alertBadge(page)).toHaveText("1");
});

test("AC-8 \"Lần gọi model cuối\" ghi provider", async ({ page, harness }) => {
  await seedFullConfig(page);
  const board = new Board(harness);
  await board.baseline();

  // Claude CLI.
  expect((await board.translate(issueA)).ok).toBeGreaterThanOrEqual(1);
  await openStatus(page);
  const last = tid(page, "status-engine-last");
  await expect(last).toHaveAttribute("data-state", "ok", T10);
  await expect(last.getByRole("heading", { name: ENGINE_TITLE })).toBeVisible();
  await expect(last).toHaveAttribute("data-provider", CLI);
  const provider = tid(page, "status-engine-outcome").getByTestId("status-engine-provider");
  await expect(provider).toHaveText(ENGINE_PROVIDER[CLI]);

  // API (LiteLLM).
  await selectProvider(page, API);
  expect((await board.translate(issueB)).ok).toBeGreaterThanOrEqual(1);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL, API_CALL]);
  await page.reload();
  await expect(last).toHaveAttribute("data-provider", API, T10);
  await expect(last).toHaveAttribute("data-state", "ok");
  await expect(provider).toHaveText(ENGINE_PROVIDER[API]);

  // Lỗi qua API: nhãn theo mã cho provider API.
  await harness.failTranslations(1, "process_failed");
  await board.translate(issueC);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL, API_CALL, API_CALL]);
  await page.reload();
  await expect(last).toHaveAttribute("data-state", "fail", T10);
  await expect(last).toHaveAttribute("data-provider", API);
  await expect(tid(page, "status-engine-outcome")).toContainText(ENGINE_API_PROCESS_FAILED);
  await expect(provider).toHaveText(ENGINE_PROVIDER[API]);
});

test("AC-9 Trang Tình trạng và summary không lộ bí mật", async ({ page, harness }) => {
  await givenApi(page, harness, { models: [MODEL] });
  await openStatus(page);

  const cases: Array<{ script: AiGatewayScript; state: string }> = [
    { script: { models: [MODEL] }, state: "ok" },
    { script: { status: 401 }, state: "fail" },
    { script: { unreachable: "tls_untrusted" }, state: "fail" },
  ];
  for (const c of cases) {
    await harness.setAiGateway(c.script);
    await recheck(page);
    await expect(aiApi(page), JSON.stringify(c.script)).toHaveAttribute("data-state", c.state, T10);
    for (const path of ["/api/status", "/api/status/summary"]) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(200);
      expectNoSecrets(await res.text(), `${path} với ${JSON.stringify(c.script)}`);
    }
    expectNoSecrets(await page.locator("body").innerText(), `/status với ${JSON.stringify(c.script)}`);
  }
  expect((await harness.aiGatewayCalls()).calls).toBe(3);
});
