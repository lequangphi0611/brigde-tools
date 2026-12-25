// @story: 071
import { test, expect, type EngineCall, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
/** Qua mọi giờ thử lại/chờ (`retryMaxDelaySec` tối đa 86 400 giây). */
const AFTER_RETRY = "2026-12-02T04:00:00Z";
const T10 = { timeout: 10_000 };
const T15 = { timeout: 15_000 };
const BASE = "/api/admin/ai-settings";
const PAGE_URL = "/admin/ai-settings";
const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const MODEL = "team-default";
const MODEL_OTHER = "team-other";
const ADMIN = "fake-user";

const CLI = "claude-cli";
const API = "anthropic-api";
type ProviderId = typeof CLI | typeof API;
const CLI_CALL: EngineCall = { provider: CLI, model: null };
const apiCall = (model: string): EngineCall => ({ provider: API, model });

// ---- Copy chính xác (mục UI của spec 071) ----
const BLOCK_TITLE = "Cách gọi model khi dịch";
const BADGE: Record<ProviderId, string> = { [CLI]: "Đang dùng Claude CLI", [API]: "Đang dùng API (LiteLLM)" };
const LEAD =
  "Áp cho job bắt đầu chạy sau khi đổi, kể cả lần thử lại; job đang chạy chạy nốt bằng cách cũ. Không cần khởi động lại app, bản dịch đã có giữ nguyên.";
const CLI_NAME = "Claude CLI";
const CLI_DESC = "Dịch bằng claude -p trên máy chạy app. Mặc định.";
const API_NAME = "API (LiteLLM)";
const API_DESC = "Dịch qua LiteLLM bằng base URL và key của app ở các khối bên dưới. Tính tiền theo token vào key đó.";
const PARITY_HINT =
  "Trước khi chọn API: bấm Kiểm thử ở cuối trang và chạy pnpm -s translate-parity trên máy chạy app để so bản dịch của hai cách.";
const UNAVAILABLE: Record<string, string> = {
  base_url_not_set: "Chưa chọn được: cần đặt base URL ở khối “Base URL của LiteLLM” bên dưới.",
  base_url_needs_reentry: "Chưa chọn được: base URL cần nhập lại ở khối “Base URL của LiteLLM” bên dưới.",
  key_not_set: "Chưa chọn được: cần lưu key ở khối “Key của app” bên dưới.",
  key_needs_reentry: "Chưa chọn được: key cần nhập lại ở khối “Key của app” bên dưới.",
};
const WARNING_TITLE = "Job dịch đang chờ: API (LiteLLM) chưa dùng được";
const WARNING_FIRST: Record<string, string> = {
  base_url_not_set: "Base URL của LiteLLM chưa được đặt.",
  base_url_needs_reentry: "Base URL đã lưu không giải mã được, cần nhập lại.",
  key_not_set: "Key của app chưa được lưu.",
  key_needs_reentry: "Key đã lưu không giải mã được, cần nhập lại.",
};
const WARNING_COMMON =
  "App không tự chuyển sang Claude CLI: job dịch chờ rồi tự thử lại sau, không tính vào số lần thử. Sửa ở khối bên dưới, hoặc chọn Claude CLI để lần chạy kế tiếp của job dùng Claude CLI.";
const PENDING = "Đang đổi cách gọi model…";
const ERROR_UNAVAILABLE: Record<string, string> = {
  base_url_not_set: "Không chọn được API (LiteLLM): base URL chưa được đặt.",
  base_url_needs_reentry: "Không chọn được API (LiteLLM): base URL cần nhập lại.",
  key_not_set: "Không chọn được API (LiteLLM): key của app chưa được lưu.",
  key_needs_reentry: "Không chọn được API (LiteLLM): key cần nhập lại.",
};
const ERROR_GENERIC = "Không đổi được cách gọi model, hãy thử lại.";
const KEY_DELETE_BLOCKED =
  "Không xoá được key khi đang dùng API (LiteLLM) để dịch. Chọn Claude CLI ở khối “Cách gọi model khi dịch” trước, rồi xoá.";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

// ---- Dữ liệu GitHub giả ----
const TITLE = "ログイン画面が崩れる";
const BODY = "ログイン後に画面が白くなります。";

function issue(nodeId: string, number: number, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title: TITLE,
    body: BODY,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
const issueA = issue("I_A", 12);
const issueB = issue("I_B", 13, { title: "検索結果が表示されない", body: "検索ボタンを押しても何も起きません。" });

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
  /** Thêm issue và poll (phát hiện → xếp hàng dịch), chưa dịch. */
  async add(...issues: SeedIssue[]) {
    this.issues = [...this.issues, ...issues];
    await this.harness.seedIssues(this.issues);
    await this.harness.runPoll();
  }
  /** "Dịch một issue": seed → poll → chạy hàng đợi dịch. */
  async translate(...issues: SeedIssue[]) {
    await this.add(...issues);
    return this.harness.runTranslation();
  }
}
async function freshBoard(harness: Harness): Promise<Board> {
  const board = new Board(harness);
  await board.baseline();
  return board;
}

// ---- Dựng "Given" qua API admin của 067 (đã khoá), bằng cookie admin của page ----

async function send(api: APIRequestContext, method: "PUT" | "DELETE", path: string, data: unknown): Promise<APIResponse> {
  return api.fetch(`${BASE}${path}`, { method, headers: { "content-type": "application/json" }, data });
}
async function seedBaseUrl(page: Page) {
  expect((await send(page.request, "PUT", "/base-url", { baseUrl: URL_ })).status(), "seed base URL").toBe(200);
}
async function seedKey(page: Page, body: { token?: string; model: string }) {
  expect((await send(page.request, "PUT", "/app-key", body)).status(), "seed key").toBe(200);
}
/** "Đủ cấu hình": base URL `URL_` + key `TOKEN` model `team-default`. */
async function seedFullConfig(page: Page) {
  await seedBaseUrl(page);
  await seedKey(page, { token: TOKEN, model: MODEL });
}
async function appKeyState(page: Page): Promise<string> {
  const res = await page.request.get(BASE);
  expect(res.status()).toBe(200);
  return (await res.json()).appKey.state;
}

// ---- Tương tác như người dùng ----

const block = (page: Page) => page.getByTestId("ai-provider-block");
const stateBadge = (page: Page) => page.getByTestId("ai-provider-state");
const option = (page: Page, id: ProviderId) => page.getByTestId(`ai-provider-option-${id}`);

async function openPage(page: Page) {
  await page.goto(PAGE_URL);
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
  await expect(block(page)).toBeVisible(T10);
}

/** Chọn một lựa chọn bằng chuột (click, không `check`: lựa chọn có thể quay về khi server từ chối). */
async function choose(page: Page, id: ProviderId) {
  await option(page, id).click();
}

/** Trạng thái đã lưu: badge + radio đang chọn. */
async function expectProvider(page: Page, id: ProviderId, timeout = T10) {
  await expect(stateBadge(page)).toHaveAttribute("data-value", id, timeout);
  await expect(stateBadge(page)).toHaveText(BADGE[id]);
  await expect(option(page, id)).toBeChecked();
  await expect(option(page, id === CLI ? API : CLI)).not.toBeChecked();
}

/** Đổi provider qua trang và chờ server lưu xong. */
async function switchTo(page: Page, id: ProviderId) {
  await openPage(page);
  await choose(page, id);
  await expectProvider(page, id);
}

/** `el` có `aria-describedby` trỏ tới id của `target`. */
async function expectDescribedBy(el: Locator, target: Locator) {
  const id = await target.getAttribute("id");
  expect(id, "phần tử được mô tả cần id để aria-describedby trỏ tới").toBeTruthy();
  const escaped = (id ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await expect(el).toHaveAttribute("aria-describedby", new RegExp(`(^|\\s)${escaped}(\\s|$)`));
}

/** Lựa chọn API bị vô hiệu với lý do `reason` (state 2). */
async function expectApiUnavailable(page: Page, reason: string) {
  const api = option(page, API);
  await expect(api).toBeDisabled(T10);
  const why = block(page).getByTestId("ai-provider-unavailable");
  await expect(why).toHaveAttribute("data-reason", reason, T10);
  await expect(why).toHaveText(UNAVAILABLE[reason]!);
  await expectDescribedBy(api, why);
  await expect(option(page, CLI)).toBeEnabled();
}

async function expectIssueTranslated(page: Page, id: string, title: string) {
  await page.goto(`/issues/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${title}`, T10);
}

/** Trang riêng (browser context riêng) cùng tài khoản admin mặc định. */
async function secondAdminPage(browser: Browser, harness: Harness, baseURL: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(ADMIN);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}

/** `a` đứng trước `b` trong DOM. */
async function expectBefore(a: Locator, b: Locator, label: string) {
  const handle = await b.elementHandle();
  const before = await a.evaluate((el, other) => !!other && (el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, handle);
  expect(before, label).toBe(true);
}

// ---------------------------------------------------------------------------

test("AC-1 Mặc định là Claude CLI", async ({ page, harness }) => {
  await openPage(page);
  const b = block(page);

  // Khối thẻ có tiêu đề, đứng đầu: trước khối Base URL; Notice "Giới hạn" của 068 xuống cuối trang (192).
  await expect(page.getByRole("region", { name: BLOCK_TITLE })).toBeVisible();
  await expect(b.getByRole("heading", { name: BLOCK_TITLE })).toBeVisible();
  // (192) Giới hạn mã hoá xuống cuối trang: sau Kiểm thử kết nối, không còn chắn trước khối provider.
  await expectBefore(page.getByTestId("ai-check-block"), page.getByTestId("ai-settings-limitation"), "Giới hạn nằm sau Kiểm thử kết nối");
  await expectBefore(b, page.getByTestId("ai-check-block"), "khối provider nằm trước Kiểm thử kết nối");
  await expectBefore(b, page.getByTestId("ai-base-url-block"), "khối provider nằm trước khối Base URL");

  await expectProvider(page, CLI);
  await expect(b).toContainText(LEAD);
  await expect(b.getByRole("radio", { name: new RegExp(`^${CLI_NAME}`) })).toBeVisible();
  await expect(b.getByRole("radio", { name: /^API \(LiteLLM\)/ })).toBeVisible();
  await expect(option(page, CLI)).toHaveAttribute("value", CLI);
  await expect(option(page, API)).toHaveAttribute("value", API);
  await expect(b).toContainText(CLI_NAME);
  await expect(b).toContainText(CLI_DESC);
  await expect(b).toContainText(API_NAME);
  await expect(b).toContainText(API_DESC);

  await expectApiUnavailable(page, "base_url_not_set");
  await expect(page.getByTestId("ai-provider-warning")).toHaveCount(0);
  await expect(page.getByTestId("ai-provider-error")).toHaveCount(0);

  expect(await harness.translatorEngineCalls()).toEqual([]);
  const board = await freshBoard(harness);
  const report = await board.translate(issueA);
  expect(report.ok).toBeGreaterThanOrEqual(1);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL]);
  await expectIssueTranslated(page, "I_A", TITLE);
});

const UNCONFIGURED: Array<{ name: string; reason: string; given: (page: Page, harness: Harness) => Promise<void> }> = [
  { name: "chưa có gì", reason: "base_url_not_set", given: async () => {} },
  { name: "có base URL, chưa có key", reason: "key_not_set", given: async (page) => seedBaseUrl(page) },
  {
    name: "đủ cấu hình rồi khoá chủ giả mất",
    reason: "base_url_needs_reentry",
    given: async (page, harness) => {
      await seedFullConfig(page);
      await harness.setAiMasterKey("lost");
    },
  },
];
for (const c of UNCONFIGURED) {
  test(`AC-2 Chưa đủ cấu hình thì không chọn được API, lý do theo thứ tự base URL rồi key: ${c.name}`, async ({ page, harness }) => {
    await c.given(page, harness);
    await openPage(page);
    await expectApiUnavailable(page, c.reason);
    await expectProvider(page, CLI);
    await expect(page.getByTestId("ai-provider-warning")).toHaveCount(0);
  });
}

test("AC-3 Chọn API khi đủ cấu hình, có hiệu lực cho job kế tiếp không cần khởi động lại", async ({ page, browser, baseURL, harness }) => {
  await seedFullConfig(page);
  await openPage(page);
  const other = await secondAdminPage(browser, harness, baseURL!);
  try {
    await openPage(other.page);
    await expectProvider(other.page, CLI);

    // State 1: CLI, API chọn được, có gợi ý parity.
    await expectProvider(page, CLI);
    await expect(option(page, API)).toBeEnabled();
    await expect(block(page).getByTestId("ai-provider-unavailable")).toHaveCount(0);
    await expect(page.getByTestId("ai-settings-advanced")).toContainText(PARITY_HINT);

    // State 5: giữ PUT lại để thấy trạng thái đang gửi; badge vẫn là giá trị server đã lưu.
    let releasePut: () => void = () => {};
    const putGate = new Promise<void>((resolve) => (releasePut = resolve));
    await page.route(`**${BASE}/provider`, async (route) => {
      if (route.request().method() === "PUT") await putGate;
      await route.continue();
    });
    await choose(page, API);
    await expect(block(page).getByText(PENDING)).toBeVisible(T10);
    await expect(block(page).getByRole("status").filter({ hasText: PENDING })).toBeVisible();
    await expect(block(page).locator("fieldset")).toHaveAttribute("aria-busy", "true");
    await expect(option(page, CLI)).toBeDisabled();
    await expect(option(page, API)).toBeDisabled();
    await expect(option(page, API)).toBeChecked();
    await expect(stateBadge(page)).toHaveAttribute("data-value", CLI);
    releasePut();

    await expectProvider(page, API);
    await expect(block(page).getByText(PENDING)).toHaveCount(0);
    await expect(page.getByTestId("ai-settings-advanced")).not.toContainText(PARITY_HINT);
    await expect(page.getByTestId("ai-provider-error")).toHaveCount(0);
    await page.unroute(`**${BASE}/provider`);

    // Trang thứ hai cập nhật mà không tải lại.
    await expectProvider(other.page, API, T15);
  } finally {
    await other.ctx.close();
  }

  await page.reload();
  await expect(block(page)).toBeVisible(T10);
  await expectProvider(page, API);

  const board = await freshBoard(harness);
  await board.translate(issueA);
  expect(await harness.translatorEngineCalls()).toEqual([apiCall(MODEL)]);
  await expectIssueTranslated(page, "I_A", TITLE);
});

test("AC-5 Trang cũ chọn API sau khi credential mất thì hiện lý do của server", async ({ page, harness }) => {
  await seedFullConfig(page);
  await openPage(page);
  await expectProvider(page, CLI);
  await expect(option(page, API)).toBeEnabled();

  // Khoá chủ mất: không phát tín hiệu đẩy, trang không tự tải lại.
  await harness.setAiMasterKey("lost");
  await choose(page, API);

  const error = page.getByTestId("ai-provider-error");
  await expect(error).toHaveAttribute("data-error", "provider_unavailable", T10);
  await expect(error).toHaveAttribute("data-reason", "base_url_needs_reentry");
  await expect(error).toHaveText(ERROR_UNAVAILABLE.base_url_needs_reentry!);
  await expect(error).toHaveAttribute("role", "alert");
  await expectProvider(page, CLI);

  // Trang đọc lại: lựa chọn API vô hiệu kèm lý do, câu lỗi vẫn hiện.
  await expectApiUnavailable(page, "base_url_needs_reentry");
  await expect(error).toBeVisible();
  await expect(error).toHaveText(ERROR_UNAVAILABLE.base_url_needs_reentry!);
});

test("UI Lỗi khác khi đổi cách gọi model (mạng) thì về lựa chọn cũ và hiện câu lỗi chung", async ({ page, harness: _ }) => {
  await seedFullConfig(page);
  await openPage(page);
  await page.route(`**${BASE}/provider`, (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
  await choose(page, API);

  const error = page.getByTestId("ai-provider-error");
  await expect(error).toHaveAttribute("data-error", "network", T10);
  await expect(error).not.toHaveAttribute("data-reason", /.*/);
  await expect(error).toHaveText(ERROR_GENERIC);
  await expectProvider(page, CLI);
  await expect(option(page, API)).toBeEnabled();
  await page.unroute(`**${BASE}/provider`);
});

test("AC-6 Lần chạy đang dở chạy nốt bằng provider cũ, lần chạy sau dùng provider mới", async ({ page, harness }) => {
  await seedFullConfig(page);
  const board = await freshBoard(harness);
  await board.add(issueA);

  await harness.holdTranslations();
  await harness.startTranslation();
  await expect.poll(() => harness.translatorEngineCalls(), T10).toEqual([CLI_CALL]);

  // Đổi khi job của A đang chạy: đổi thành công, không chạm job đang chạy.
  await switchTo(page, API);

  await harness.releaseTranslations();
  await harness.runTranslation();
  await expectIssueTranslated(page, "I_A", TITLE);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL]);

  await board.translate(issueB);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL, apiCall(MODEL)]);
  await expectIssueTranslated(page, "I_B", issueB.title);
});

test("AC-7 Quay về CLI: lần thử lại sau khi đổi chạy bằng CLI", async ({ page, harness }) => {
  await seedFullConfig(page);
  await switchTo(page, API);

  const board = await freshBoard(harness);
  await harness.failTranslations(1, "process_failed");
  const report = await board.translate(issueA);
  expect(report.retried).toBe(1);
  expect(report.ok).toBe(0);
  expect(await harness.translatorEngineCalls()).toEqual([apiCall(MODEL)]);

  await switchTo(page, CLI);
  await harness.setClock(AFTER_RETRY);
  await harness.runTranslation();
  await expectIssueTranslated(page, "I_A", TITLE);
  expect(await harness.translatorEngineCalls()).toEqual([apiCall(MODEL), CLI_CALL]);
});

test("AC-8 Cache tách theo provider và model; quay về CLI trúng cache cũ", async ({ page, harness }) => {
  // Bốn issue cùng title T, body X.
  const A = issue("I_A", 21);
  const B = issue("I_B", 22);
  const C = issue("I_C", 23);
  const D = issue("I_D", 24);
  await seedFullConfig(page);
  const board = await freshBoard(harness);

  await board.translate(A);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL]);

  await switchTo(page, API);
  await board.translate(B);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL, apiCall(MODEL)]);

  // Đổi model của key, giữ token.
  await seedKey(page, { model: MODEL_OTHER });
  await board.translate(C);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL, apiCall(MODEL), apiCall(MODEL_OTHER)]);

  await switchTo(page, CLI);
  await board.translate(D);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL, apiCall(MODEL), apiCall(MODEL_OTHER)]);
  await expectIssueTranslated(page, "I_D", TITLE);
});

test("AC-9 API đang chọn mà credential mất: job chờ, không rơi sang CLI, trang cảnh báo", async ({ page, harness }) => {
  await seedFullConfig(page);
  await switchTo(page, API);
  await harness.setAiMasterKey("lost");

  const board = await freshBoard(harness);
  const report = await board.translate(issueA);
  expect(report.ok).toBe(0);
  expect(report.failed).toBe(0);
  expect(await harness.translatorEngineCalls()).toEqual([]);

  await page.goto(`/issues/${encodeURIComponent("I_A")}`);
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(page.getByTestId("issue-title-vi")).toHaveCount(0);

  // Job ở nhóm chờ (không lỗi hẳn), lý do not_configured.
  await page.goto("/queue");
  const waitingRow = page.getByTestId("queue-waiting").locator('[data-testid="queue-row"][data-issue-id="I_A"]');
  await expect(waitingRow).toBeVisible(T10);
  await expect(waitingRow.getByTestId("queue-row-retry")).toContainText("not_configured");
  await expect(page.getByTestId("queue-failed").locator('[data-testid="queue-row"]')).toHaveCount(0);

  await openPage(page);
  await expectProvider(page, API);
  const warning = page.getByTestId("ai-provider-warning");
  await expect(warning).toBeVisible(T10);
  await expect(warning).toHaveAttribute("data-reason", "base_url_needs_reentry");
  await expect(warning).toHaveAttribute("role", "status");
  await expect(warning).toContainText(WARNING_TITLE);
  await expect(warning).toContainText(WARNING_FIRST.base_url_needs_reentry!);
  await expect(warning).toContainText(WARNING_COMMON);
  await expect(block(page).getByTestId("ai-provider-unavailable")).toHaveCount(0);
  await expect(option(page, CLI)).toBeEnabled();

  await choose(page, CLI);
  await expectProvider(page, CLI);
  await expect(warning).toHaveCount(0);
  await harness.setClock(AFTER_RETRY);
  await harness.runTranslation();
  await expectIssueTranslated(page, "I_A", TITLE);
  expect(await harness.translatorEngineCalls()).toEqual([CLI_CALL]);
});

test("AC-10 Không xoá được key khi đang dùng API", async ({ page, harness }) => {
  await seedFullConfig(page);
  await switchTo(page, API);

  const del = page.getByTestId("ai-key-delete");
  const blocked = page.getByTestId("ai-key-delete-blocked");
  await expect(del).toBeVisible(T10);
  await expect(del).toBeDisabled();
  await expect(blocked).toHaveText(KEY_DELETE_BLOCKED);
  await expectDescribedBy(del, blocked);

  const res = await send(page.request, "DELETE", "/app-key", {});
  expect(res.status()).toBe(409);
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(await res.json()).toEqual({ error: "provider_in_use" });
  expect(await appKeyState(page)).toBe("set");
  await page.reload();
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("ai-key-state")).toHaveText(/Đã lưu/);

  await choose(page, CLI);
  await expectProvider(page, CLI);
  await expect(del).toBeEnabled(T10);
  await expect(blocked).toHaveCount(0);

  // Xoá được như 068.
  const dialog = page.getByTestId("ai-key-delete-dialog");
  await del.click();
  await expect(dialog).toBeVisible(T10);
  await page.getByTestId("ai-key-delete-confirm").click();
  await expect(dialog).toBeHidden(T10);
  await expect(page.getByTestId("ai-key-state")).toHaveAttribute("data-state", "not_set", T10);
  expect(await appKeyState(page)).toBe("not_set");
  // Không còn key: lựa chọn API vô hiệu với lý do key.
  await expectApiUnavailable(page, "key_not_set");
});
