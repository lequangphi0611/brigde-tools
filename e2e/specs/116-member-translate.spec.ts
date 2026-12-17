// @story: 116
import { test, expect, type EngineCall, type Harness, type SeedComment, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Member Dịch ngay / Dịch lại trên board được xem (116): member có translator bấm "Dịch ngay" trên issue của board được cấp; job ghi
 * người yêu cầu + luật key; job member chạy bằng key riêng, thiếu thì key chung của app (tính năng `member-translate`); radio Claude CLI
 * thì chạy CLI như job của app; lỗi key tách khỏi lỗi job (key riêng lỗi → `failed` ngay, key của app lỗi → chờ; không tính lượt).
 *
 * Harness: `failTranslations(count, reason, detail)` (116, D-9: `detail` = lý do AI như LiteLLM trả 401/403/429); key đã dùng đọc bằng
 * `translatorEngineCalls()[].model` ("app-m" = key của app, "m1" = key riêng của mem1, "adm-m" = key riêng của admin, `null` = CLI).
 * Base URL, key của app, radio, phạm vi key chung: route admin của 068/071/115 (phiên admin của `page`); key riêng: `PUT /api/account/ai-key`
 * bằng phiên của chính người đó; mất khoá chủ: `setAiMasterKey("lost")`. Helper chép từ 031/114/115 (không import từ spec khác).
 *
 * Quy ước (spec 116): "mem1" có translator, được cấp P2 ("Bảng thứ hai") nhưng không P1; `I_Y`, `I_V`, `I_W` trên P2; `I_A`, `I_A2` chỉ
 * trên P1; `I_B` trên cả hai. "Issue cần dịch" = title/body/comment cũ lưu im lặng chưa dịch, comment mới đã dịch (như e2e 011 AC-1),
 * nút "Dịch ngay (3)".
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const NOW = "2026-12-01T03:00:00Z";
/** NOW + `retryMaxDelaySec` của app fake (1800 giây): giờ chờ của job khi key của app lỗi. */
const NOW_PLUS_MAX_DELAY = "2026-12-01T03:30:00Z";
const RETRY_AT_TEXT = "10:30";
/** Qua `retryBaseDelaySec` (60 giây) của app fake. */
const AFTER_BASE_DELAY = "2026-12-01T03:05:00Z";
const OLD_AT = "2026-12-01T01:00:00Z";
const C0_AT = "2026-12-01T00:30:00Z";
const NEW_AT = "2026-12-01T02:00:00Z";

const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";

const ADMIN = "fake-user";
const MEM1 = "mem1";
const MEM2 = "mem2";
const PASSWORD = "mat-khau-thanh-vien-1";
const ONLY_P2 = [{ tool: "translator", projects: ["org:fake/2"] }];

const ACCOUNT_URL = "/account/ai-key";
const ACCOUNT_API = "/api/account/ai-key";
const IN_USE_API = "/api/account/ai-key/in-use";
const ADMIN_AI = "/api/admin/ai-settings";
const ADMIN_AI_URL = "/admin/ai-settings";
const SCOPE_API = `${ADMIN_AI}/shared-key-scope`;
const FEATURE = "member-translate";

// ---- Dữ liệu AI giả (quy ước của spec 114) ----

const APPTOKEN = "sk-app-0123456789abcdefAAAA";
const APP_MODEL = "app-m";
const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
const USER_MODEL = "m1";
const ADMIN_TOKEN = "sk-admin-0123456789abcdefADMN";
const ADMIN_MODEL = "adm-m";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
/** "Không chứa bí mật" của spec 114. */
const SECRETS = [APPTOKEN, TOKEN1, "0123456789abcdef", URL_, HOST, "sk-…AAAA", APP_MODEL];

const CLI_CALL: EngineCall = { provider: "claude-cli", model: null };
const apiCall = (model: string): EngineCall => ({ provider: "anthropic-api", model });

// ---- Copy chính xác (mục UI của spec 116) ----

const AI_KEY_LINK = "Mở trang Key AI";
type AiReason = "key_not_set" | "key_needs_reentry" | "shared_key_off" | "base_url_not_set" | "base_url_needs_reentry";
const AI_NOTICE: Record<AiReason, { title: string; body: string; link: boolean }> = {
  key_not_set: {
    title: "Chưa có key AI của bạn",
    body: "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được nên chưa dịch được. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
    link: true,
  },
  key_needs_reentry: {
    title: "Cần nhập lại key AI",
    body: "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI rồi bấm Dịch ngay lại.",
    link: true,
  },
  shared_key_off: {
    title: "Key chung không dùng cho Dịch ngay",
    body: "Admin đã tắt key chung của app cho Dịch ngay của thành viên, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
    link: true,
  },
  base_url_not_set: { title: "AI chưa được cài cho app", body: "Admin chưa đặt địa chỉ LiteLLM của app nên chưa dịch được. Báo admin.", link: false },
  base_url_needs_reentry: {
    title: "Cài đặt AI của app cần làm lại",
    body: "Admin cần nhập lại địa chỉ LiteLLM của app nên chưa dịch được. Báo admin.",
    link: false,
  },
};
type KeyProblem = "key_rejected" | "rate_limited" | "key_unavailable";
const KEY_PROBLEM: Record<KeyProblem, { title: string; body: string; link: boolean }> = {
  key_rejected: {
    title: "AI từ chối key của bạn",
    body: "Lần dịch issue này bằng key AI riêng của bạn bị từ chối: key có thể đã hết hạn, bị thu hồi hoặc không có quyền gọi model. Kiểm tra hoặc thay key ở trang Key AI rồi bấm Dịch ngay lại.",
    link: true,
  },
  rate_limited: {
    title: "Key AI của bạn đang bị giới hạn",
    body: "Lần dịch issue này bằng key AI riêng của bạn không chạy được vì key đang bị giới hạn số yêu cầu hoặc đã hết hạn mức. Đợi ít phút rồi bấm Dịch ngay lại; nếu vẫn lỗi, báo admin.",
    link: false,
  },
  key_unavailable: {
    title: "Không có key AI để dịch",
    body: "Lúc dịch, bạn không còn key AI riêng dùng được và key chung của app không dùng được cho Dịch ngay của bạn. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
    link: true,
  },
};
/** Nhãn khối (`status-labels.ts` `REASONS`) của ba mã lỗi key. */
const KEY_ERROR_LABEL: Record<KeyProblem, string> = {
  key_rejected: "key bị từ chối",
  rate_limited: "key bị giới hạn hoặc hết hạn mức",
  key_unavailable: "không có key AI dùng được",
};

/** UI-2: dòng người yêu cầu + nguồn key của hàng Hàng đợi. */
const REQUESTED_BY = (name: string) => `Yêu cầu bởi ${name}`;
const APP_JOB = "Job của app (tự dịch)";
type KeyRule = "requester" | "app" | "none";
type KeySource = "user" | "app" | "cli" | "none";
const KEY_SOURCE_TEXT = {
  ownKey: "Key riêng của người yêu cầu",
  sharedKey: "Key chung của app",
  appKey: "Key của app",
  cli: "Claude CLI",
  none: "Chưa chọn key",
} as const;

/** UI-3: hàng `member-translate` của khối Phạm vi key chung. */
const SCOPE_LABEL = "Issue Translator (Dịch ngay của thành viên)";
const SCOPE_DESC = "Dịch ngay của thành viên trên board được xem, cả dịch lại nội dung dịch lỗi. Dịch ngay của admin và job tự dịch vẫn dùng key của app.";
const SCOPE_ON = "Dùng key chung";
const SCOPE_OFF = "Không dùng key chung";

// ---- Dữ liệu GitHub giả ----

function comment(nodeId: string, body: string, createdAt: string): SeedComment {
  return { nodeId, author: "tanaka", body, createdAt, updatedAt: createdAt };
}
function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: `https://ghes.example/acme/web/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
/** Issue có từ BASELINE (title, body, comment C0); lần poll sau có comment mới thì phần cũ lưu im lặng chưa dịch. */
function oldIssue(nodeId: string, number: number, title: string): SeedIssue {
  return issue(nodeId, number, title, { updatedAt: OLD_AT, comments: [comment(`${nodeId}_C0`, `${title}の古いコメント`, C0_AT)] });
}
/** Issue mới (chưa có ở BASELINE): poll tạo job của app cho cả title, body, comment. */
function newIssue(nodeId: string, number: number, title: string): SeedIssue {
  return issue(nodeId, number, title, { comments: [comment(`${nodeId}_C1`, `${title}の最初のコメント`, NOW)] });
}
/** `i` có thêm một comment mới trên GitHub (đẩy `updatedAt`). */
function withComment(i: SeedIssue, suffix: string, at: string): SeedIssue {
  return { ...i, updatedAt: at, comments: [...(i.comments ?? []), comment(`${i.nodeId}_${suffix}`, `${i.title}の${suffix}コメント`, at)] };
}

const TITLE_Y = "二枚目の課題Y";
const TITLE_V = "二枚目の課題V";
const TITLE_W = "二枚目の課題W";
const TITLE_A = "ログイン画面が崩れる";
const TITLE_A2 = "検索結果が表示されない";
const TITLE_B = "両方の課題";
const TITLE_N = "新しい課題N";
const oldY = () => oldIssue("I_Y", 20, TITLE_Y);
const oldV = () => oldIssue("I_V", 22, TITLE_V);
const oldA = () => oldIssue("I_A", 12, TITLE_A);
const oldA2 = () => oldIssue("I_A2", 13, TITLE_A2);
const oldB = () => oldIssue("I_B", 30, TITLE_B);
const newY = () => newIssue("I_Y", 20, TITLE_Y);
const newV = () => newIssue("I_V", 22, TITLE_V);
const newW = () => newIssue("I_W", 23, TITLE_W);
const newN = () => newIssue("I_N", 40, TITLE_N);

/** Hai board P1 ("Fake Project") và P2 ("Bảng thứ hai"); giữ danh sách issue hiện tại của mỗi board. */
class Boards {
  private p1: SeedIssue[] = [];
  private p2: SeedIssue[] = [];
  constructor(private readonly harness: Harness) {}
  async baseline(p1: SeedIssue[], p2: SeedIssue[]) {
    await this.harness.setClock(NOW);
    await this.harness.setProjects([P1, P2]);
    this.p1 = p1;
    this.p2 = p2;
    await this.pushAndPoll();
  }
  /** Thay (cùng `nodeId`) hoặc thêm issue trên board rồi chạy một vòng poll. */
  async put(board: "p1" | "p2", ...issues: SeedIssue[]) {
    await this.putBoth(board === "p1" ? issues : [], board === "p2" ? issues : []);
  }
  /** Như `put` cho cả hai board trong cùng một vòng poll. */
  async putBoth(p1: SeedIssue[], p2: SeedIssue[]) {
    const merge = (list: SeedIssue[], issues: SeedIssue[]) => [...list.filter((i) => !issues.some((n) => n.nodeId === i.nodeId)), ...issues];
    this.p1 = merge(this.p1, p1);
    this.p2 = merge(this.p2, p2);
    await this.pushAndPoll();
  }
  private async pushAndPoll() {
    await this.harness.seedBoard({ project: P1, title: TITLE_1, issues: this.p1 });
    await this.harness.seedBoard({ project: P2, title: TITLE_2, issues: this.p2 });
    await this.harness.runPoll();
  }
}

interface Given {
  /** Issue cũ (có từ BASELINE) trên P1 / P2: lần poll sau có comment mới → "issue cần dịch". Issue trên cả hai board: ghi ở cả hai. */
  p1?: SeedIssue[];
  p2?: SeedIssue[];
  /** Issue mới xuất hiện ở lần poll sau BASELINE (job của app). */
  newP1?: SeedIssue[];
  newP2?: SeedIssue[];
  /** `false`: không chạy hàng đợi sau poll (job của poll còn chờ). Mặc định chạy (radio mặc định Claude CLI). */
  translate?: boolean;
}
async function given(harness: Harness, g: Given): Promise<Boards> {
  const boards = new Boards(harness);
  await boards.baseline(g.p1 ?? [], g.p2 ?? []);
  const upd = (list: SeedIssue[] | undefined) => (list ?? []).map((i) => withComment(i, "C2", NEW_AT));
  await boards.putBoth([...upd(g.p1), ...(g.newP1 ?? [])], [...upd(g.p2), ...(g.newP2 ?? [])]);
  if (g.translate !== false) await harness.runTranslation();
  return boards;
}
/** Job của poll lỗi đủ lượt (`timeout`) → `failed` (như e2e 011 AC-4). */
async function failUntilFailed(harness: Harness) {
  await harness.failTranslations(3, "timeout");
  await harness.runTranslation();
  for (let i = 1; i <= 4; i++) {
    await harness.setClock(new Date(Date.parse(NOW) + i * 3_600_000).toISOString());
    await harness.runTranslation();
  }
}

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
const translateNowPath = (id: string) => `/api/issues/${encodeURIComponent(id)}/translate-now`;

/** Context request riêng mang phiên của `username` (không đụng cookie của page). */
async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}
async function createMember(harness: Harness, username = MEM1, tools: Array<{ tool: string; projects?: string[] }> = ONLY_P2) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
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
/** "API sẵn": base URL + key của app + radio "API (LiteLLM)". */
async function apiReady(adminApi: APIRequestContext) {
  await seedBaseUrl(adminApi);
  await seedAppKey(adminApi);
  await setProvider(adminApi, "anthropic-api");
}
async function seedUserKey(api: APIRequestContext, token = TOKEN1, model = USER_MODEL) {
  expectStatus(await send(api, "PUT", ACCOUNT_API, { token, model }), 200, "seed key riêng");
}
async function deleteUserKey(api: APIRequestContext) {
  expectStatus(await send(api, "DELETE", ACCOUNT_API, {}), 200, "xoá key riêng");
}
async function userKeyState(api: APIRequestContext): Promise<string> {
  const body = await send(api, "GET", ACCOUNT_API);
  expectStatus(body, 200, `GET ${ACCOUNT_API}`);
  return (body.json as { key: { state: string } }).key.state;
}
/** Admin bật/tắt `member-translate` trong phạm vi key chung (`PUT …/shared-key-scope`, 115). */
async function setMemberTranslateShared(adminApi: APIRequestContext, shared: boolean) {
  expectStatus(await send(adminApi, "PUT", SCOPE_API, { feature: FEATURE, shared }), 200, `PUT ${SCOPE_API} ${FEATURE}=${shared}`);
}
/** `GET /api/account/ai-key/in-use`: 200, đúng body (`toEqual`), không bí mật. */
async function expectInUseApi(api: APIRequestContext, want: unknown) {
  const body = await send(api, "GET", IN_USE_API);
  expectStatus(body, 200, `GET ${IN_USE_API}`);
  expect(body.json, `GET ${IN_USE_API}`).toEqual(want);
  expectNoSecrets(body.text, `GET ${IN_USE_API}`);
}
async function engineCallCount(harness: Harness): Promise<number> {
  return (await harness.translatorEngineCalls()).length;
}
async function engineCallsSince(harness: Harness, from: number): Promise<EngineCall[]> {
  return (await harness.translatorEngineCalls()).slice(from);
}

// ---- Trang của member (context riêng; context mặc định giữ phiên admin) ----

async function memberPage(harness: Harness, browser: Browser, baseURL: string, username = MEM1): Promise<{ ctx: BrowserContext; page: Page }> {
  const session = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}
async function asMember(harness: Harness, browser: Browser, baseURL: string | undefined, body: (m: Page) => Promise<void>) {
  const { ctx, page } = await memberPage(harness, browser, baseURL!);
  try {
    await body(page);
  } finally {
    await ctx.close();
  }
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
/** Ghi lại pathname của mọi response 403 mà trang nhận. */
function record403(page: Page): string[] {
  const seen: string[] = [];
  page.on("response", (r) => {
    if (r.status() === 403) seen.push(new URL(r.url()).pathname);
  });
  return seen;
}

// ---- Tương tác như người dùng: trang issue ----

/** Mở `path` với đồng hồ trình duyệt cố định ở NOW (giờ hiện trên trang như 011). */
async function gotoAt(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}
const openIssue = (page: Page, id: string) => gotoAt(page, `/issues/${encodeURIComponent(id)}`);
const blocks = (page: Page, kind: "title" | "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`);
const vi = (block: Locator) => block.getByTestId("content-vi");
const status = (block: Locator) => block.getByTestId("content-status");
const translateNow = (page: Page) => page.getByTestId("translate-now");
/** Ba khối "cần dịch" của một issue cũ: title, body, comment C0. */
const oldBlocks = (page: Page): Locator[] => [blocks(page, "title"), blocks(page, "body"), blocks(page, "comment").nth(0)];

async function expectBlockStatus(block: Locator, state: string, text: string | RegExp, opts?: { timeout: number }) {
  await expect(status(block)).toHaveAttribute("data-status", state, opts);
  await expect(status(block)).toHaveText(text, opts);
}
/** Bấm "Dịch ngay" và trả phản hồi của `POST /api/issues/:id/translate-now`. */
async function clickTranslateNow(page: Page): Promise<Body> {
  const resP = page.waitForResponse(
    (r) => r.request().method() === "POST" && /^\/api\/issues\/[^/]+\/translate-now$/.test(new URL(r.url()).pathname),
    T10,
  );
  await translateNow(page).click();
  return bodyOf(await resP);
}
/** Bản dịch đủ của issue cũ (title, body, C0, comment mới C2). */
async function expectOldIssueTranslated(page: Page, i: SeedIssue) {
  await expect(page.getByTestId("issue-title-vi")).toHaveText(`[vi] ${i.title}`, T10);
  await expect(vi(blocks(page, "body"))).toContainText(`[vi] ${i.body}`, T10);
  await expect(vi(blocks(page, "comment").nth(0))).toContainText(`[vi] ${i.title}の古いコメント`, T10);
  await expect(page.getByTestId("content-status")).toHaveCount(0, T10);
}
/** Notice `ai_unavailable` sau khi bấm (UI-1): `role="alert"`, copy theo lý do, link tới trang Key AI ở 3 lý do đầu; nút vẫn hiện. */
async function expectAiNotice(page: Page, reason: AiReason) {
  const notice = page.getByTestId("translate-now-ai-notice");
  await expect(notice).toBeVisible(T10);
  await expect(notice).toHaveAttribute("data-reason", reason);
  await expect(notice).toHaveAttribute("role", "alert");
  await expect(notice).toContainText(AI_NOTICE[reason].title);
  await expect(notice).toContainText(AI_NOTICE[reason].body);
  const link = page.getByTestId("translate-now-ai-key-link");
  if (AI_NOTICE[reason].link) {
    await expect(link).toHaveText(AI_KEY_LINK);
    await expect(link).toHaveAttribute("href", ACCOUNT_URL);
  } else {
    await expect(link).toHaveCount(0);
  }
  await expect(page.getByTestId("translate-now-done")).toHaveCount(0);
  await expect(page.getByTestId("translate-now-error")).toHaveCount(0);
  await expect(page.getByTestId("translate-now-key-problem")).toHaveCount(0);
  await expect(translateNow(page)).toBeVisible();
}
/** Notice lỗi key của người yêu cầu (UI-1): `role="note"`, copy theo mã, link tới trang Key AI trừ `rate_limited`. */
async function expectKeyProblem(page: Page, reason: KeyProblem) {
  const notice = page.getByTestId("translate-now-key-problem");
  await expect(notice).toBeVisible(T10);
  await expect(notice).toHaveAttribute("data-reason", reason);
  await expect(notice).toHaveAttribute("role", "note");
  await expect(notice).toContainText(KEY_PROBLEM[reason].title);
  await expect(notice).toContainText(KEY_PROBLEM[reason].body);
  const link = page.getByTestId("translate-now-key-problem-link");
  if (KEY_PROBLEM[reason].link) await expect(link).toHaveAttribute("href", ACCOUNT_URL);
  else await expect(link).toHaveCount(0);
}
/** Khối của job `failed` lỗi key: nhãn "Dịch lỗi (…)" theo mục UI, `data-error-code` là mã mới. */
async function expectKeyFailed(page: Page, reason: KeyProblem, which: Locator[]) {
  for (const b of which) {
    await expectBlockStatus(b, "failed", `Dịch lỗi (${KEY_ERROR_LABEL[reason]})`, T10);
    await expect(status(b)).toHaveAttribute("data-error-code", reason);
  }
}

// ---- Tương tác như người dùng: Hàng đợi (admin) ----

type QueueGroup = "queue-running" | "queue-waiting" | "queue-failed";
const queueRow = (page: Page, group: QueueGroup, id: string) => page.getByTestId(group).locator(`[data-testid="queue-row"][data-issue-id="${id}"]`);
async function expectRequester(row: Locator, rule: KeyRule, text: string) {
  const el = row.getByTestId("queue-row-requester");
  await expect(el).toHaveAttribute("data-key-rule", rule, T10);
  await expect(el).toHaveText(text);
}
async function expectKeySource(row: Locator, source: KeySource, text: string) {
  const el = row.getByTestId("queue-row-key-source");
  await expect(el).toHaveAttribute("data-key-source", source, T10);
  await expect(el).toHaveText(text);
}
/** Giữ lần dịch, bơm hàng đợi; admin mở /queue và thấy hàng `id` ở nhóm Đang dịch. */
async function openRunningRow(page: Page, harness: Harness, id: string): Promise<Locator> {
  await harness.holdTranslations();
  await harness.startTranslation();
  await gotoAt(page, "/queue");
  const row = queueRow(page, "queue-running", id);
  await expect(row).toBeVisible(T10);
  return row;
}
async function releaseAndDrain(harness: Harness) {
  await harness.releaseTranslations();
  await harness.runTranslation();
}

// ---------------------------------------------------------------------------

test("AC-1 Member Dịch ngay trên board được xem (radio Claude CLI)", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { p2: [oldY()] });
  await createMember(harness);
  const callsBefore = await engineCallCount(harness);
  const toastsBefore = await harness.toasts();

  await asMember(harness, browser, baseURL, async (m) => {
    const forbidden = record403(m);
    await openIssue(m, "I_Y");
    await expect(translateNow(m)).toBeVisible(T10);
    await expect(translateNow(m)).toHaveText("Dịch ngay (3)");

    const res = await clickTranslateNow(m);
    expectStatus(res, 200, "POST translate-now (mem1)");
    expect(res.json).toEqual({ queued: 3 });
    await expect(m.getByTestId("translate-now-done")).toBeVisible(T10);
    for (const b of oldBlocks(m)) await expectBlockStatus(b, "queued", "Đang chờ dịch", T10);

    const row = await openRunningRow(page, harness, "I_Y");
    await expectRequester(row, "requester", REQUESTED_BY(MEM1));
    await expectKeySource(row, "cli", KEY_SOURCE_TEXT.cli);

    await releaseAndDrain(harness);
    await expectOldIssueTranslated(m, oldY());
    expect(await engineCallsSince(harness, callsBefore)).toEqual([CLI_CALL]);
    expect(await harness.toasts()).toEqual(toastsBefore);
    expect(forbidden).toEqual([]);
  });
});

test("AC-2 Radio API, member có key riêng: job chạy bằng key riêng", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { p2: [oldY()] });
  await createMember(harness);
  await apiReady(page.request);
  const callsBefore = await engineCallCount(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await seedUserKey(m.request);
    await openIssue(m, "I_Y");
    const res = await clickTranslateNow(m);
    expectStatus(res, 200, "POST translate-now (mem1, key riêng)");
    expect(res.json).toEqual({ queued: 3 });

    const row = await openRunningRow(page, harness, "I_Y");
    await expectRequester(row, "requester", REQUESTED_BY(MEM1));
    await expectKeySource(row, "user", KEY_SOURCE_TEXT.ownKey);

    await releaseAndDrain(harness);
    await expectOldIssueTranslated(m, oldY());
    expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(USER_MODEL)]);
  });
});

test("AC-3 Radio API, member không key riêng: dùng key chung; admin tắt member-translate thì bị chặn lúc bấm", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { p2: [oldY(), oldV()] });
  await createMember(harness);
  await apiReady(page.request);
  const callsBefore = await engineCallCount(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await openIssue(m, "I_Y");
    const res = await clickTranslateNow(m);
    expectStatus(res, 200, "POST translate-now (mem1, key chung)");

    const row = await openRunningRow(page, harness, "I_Y");
    await expectRequester(row, "requester", REQUESTED_BY(MEM1));
    await expectKeySource(row, "app", KEY_SOURCE_TEXT.sharedKey);
    await releaseAndDrain(harness);
    await expectOldIssueTranslated(m, oldY());
    expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(APP_MODEL)]);

    // Admin tắt key chung cho Dịch ngay của thành viên: bấm trên I_V (còn nội dung cần dịch) bị chặn, không tạo job.
    await setMemberTranslateShared(page.request, false);
    await openIssue(m, "I_V");
    await expect(translateNow(m)).toHaveText("Dịch ngay (3)", T10);
    const blocked = await clickTranslateNow(m);
    expectStatus(blocked, 409, "POST translate-now (shared_key_off)");
    expect(blocked.json).toEqual({ error: "ai_unavailable", reason: "shared_key_off" });
    await expectAiNotice(m, "shared_key_off");
    for (const b of oldBlocks(m)) await expectBlockStatus(b, "untranslated", "Chưa dịch");

    const callsAfterBlock = await engineCallCount(harness);
    await harness.runTranslation();
    expect(await engineCallCount(harness)).toBe(callsAfterBlock);
    await openIssue(m, "I_V");
    for (const b of oldBlocks(m)) await expectBlockStatus(b, "untranslated", "Chưa dịch", T10);

    // Phạm vi worklog không đổi: worklog của mem1 vẫn dùng key chung, chỉ member-translate bị loại.
    await expectInUseApi(m.request, { source: "app", excludedFeatures: [FEATURE] });
    const scope = await send(page.request, "GET", SCOPE_API);
    expectStatus(scope, 200, `GET ${SCOPE_API}`);
    expect(scope.json).toEqual({ features: [{ feature: "worklog", shared: true }, { feature: FEATURE, shared: false }] });
  });
});

test("AC-4 Kiểm key lúc bấm (radio API) theo luật key chung", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { p2: [oldY()], newP2: [newW()] });
  await createMember(harness);
  // Radio API rồi key của app thành "cần nhập lại" (khoá chủ mất), admin chỉ lưu lại base URL: key của app không dùng được.
  await apiReady(page.request);
  await harness.setAiMasterKey("lost");
  await seedBaseUrl(page.request);
  const callsBefore = await engineCallCount(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    const bodies = recordApiBodies(m);
    await openIssue(m, "I_Y");
    const first = await clickTranslateNow(m);
    expectStatus(first, 409, "POST translate-now (key_not_set)");
    expect(first.json).toEqual({ error: "ai_unavailable", reason: "key_not_set" });
    expectNoSecrets(first.text, "409 key_not_set");
    await expectAiNotice(m, "key_not_set");

    // Key riêng của mem1 "Cần nhập lại": mem1 lưu key, khoá chủ mất, admin lưu lại base URL và key của app.
    await seedUserKey(m.request);
    await harness.setAiMasterKey("lost");
    await seedBaseUrl(page.request);
    await seedAppKey(page.request);
    expect(await userKeyState(m.request)).toBe("needs_reentry");
    const second = await clickTranslateNow(m);
    expectStatus(second, 409, "POST translate-now (key_needs_reentry)");
    expect(second.json).toEqual({ error: "ai_unavailable", reason: "key_needs_reentry" });
    expectNoSecrets(second.text, "409 key_needs_reentry");
    await expectAiNotice(m, "key_needs_reentry");
    for (const b of oldBlocks(m)) await expectBlockStatus(b, "untranslated", "Chưa dịch");

    // Issue không còn gì cần dịch (count = 0): không nút; gọi thẳng vẫn 200 { queued: 0 }, không kiểm key.
    await openIssue(m, "I_W");
    await expect(m.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE_W}`, T10);
    await expect(translateNow(m)).toHaveCount(0);
    const none = await send(m.request, "POST", translateNowPath("I_W"), {});
    expectStatus(none, 200, "POST translate-now (count = 0)");
    expect(none.json).toEqual({ queued: 0 });

    await harness.runTranslation();
    expect(await engineCallCount(harness)).toBe(callsBefore);
    for (const b of await bodies()) expectNoSecrets(b.text, `response ${b.url}`);
    const html = await m.content();
    for (const s of SECRETS) expect(html, `HTML trang issue chứa ${s}`).not.toContain(s);
  });
});

test("AC-5 Chỉ trong board được xem; hợp đồng HTTP của translate-now", async ({ page, browser, baseURL, harness, playwright }) => {
  await given(harness, { p1: [oldA(), oldB()], p2: [oldB()] });
  await createMember(harness);
  await createMember(harness, MEM2, [{ tool: "worklog-assistant" }]);

  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  try {
    const outside = await send(mem1, "POST", translateNowPath("I_A"), {});
    expectStatus(outside, 404, "I_A chỉ trên P1");
    expect(outside.json).toEqual({ error: "issue_not_found" });
    const missing = await send(mem1, "POST", translateNowPath("khong-co"), {});
    expectStatus(missing, 404, "issue không có");
    expect(missing.json).toEqual({ error: "issue_not_found" });

    // Không phải JSON → 415 (trước handler).
    const notJson = await mem1.fetch(translateNowPath("I_B"), { method: "POST", headers: { "content-type": "text/plain" }, data: "{}" });
    expect(notJson.status(), "text/plain").toBe(415);
  } finally {
    await mem1.dispose();
  }

  const mem2 = await requestAs(playwright, harness, baseURL!, MEM2);
  try {
    const noTool = await send(mem2, "POST", translateNowPath("I_B"), {});
    expectStatus(noTool, 403, "member không có translator");
    expect(noTool.json).toEqual({ error: "forbidden" });
  } finally {
    await mem2.dispose();
  }

  const anon = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { origin: baseURL! } });
  try {
    expectStatus(await send(anon, "POST", translateNowPath("I_B"), {}), 401, "không phiên");
  } finally {
    await anon.dispose();
  }

  // Không job nào của I_A (admin vẫn thấy "Chưa dịch" và nút của mình); I_B chưa bị xếp hàng bởi lần 415.
  for (const id of ["I_A", "I_B"]) {
    await openIssue(page, id);
    for (const b of oldBlocks(page)) await expectBlockStatus(b, "untranslated", "Chưa dịch", T10);
    await expect(translateNow(page)).toHaveText("Dịch ngay (3)");
  }

  // Issue nằm trên cả P1 và P2: mem1 bấm được.
  await asMember(harness, browser, baseURL, async (m) => {
    await openIssue(m, "I_B");
    const res = await clickTranslateNow(m);
    expectStatus(res, 200, "POST translate-now I_B (mem1)");
    expect(res.json).toEqual({ queued: 3 });
    await expect(m.getByTestId("translate-now-done")).toBeVisible(T10);
    await harness.runTranslation();
    await expectOldIssueTranslated(m, oldB());
  });
});

test("AC-6 Dịch ngay của admin và job của poll không đổi luật key", async ({ page, harness }) => {
  const boards = await given(harness, { p1: [oldA(), oldA2()] });
  await apiReady(page.request);
  let calls = await engineCallCount(harness);

  // Admin (không key riêng) bấm Dịch ngay: 200 như 011, chạy bằng key của app; Hàng đợi ghi người yêu cầu admin, luật app.
  await openIssue(page, "I_A");
  const res = await clickTranslateNow(page);
  expectStatus(res, 200, "POST translate-now (admin)");
  expect(res.json).toEqual({ queued: 3 });
  let row = await openRunningRow(page, harness, "I_A");
  await expectRequester(row, "app", REQUESTED_BY(ADMIN));
  await expectKeySource(row, "app", KEY_SOURCE_TEXT.appKey);
  await releaseAndDrain(harness);
  expect(await engineCallsSince(harness, calls)).toEqual([apiCall(APP_MODEL)]);
  calls = await engineCallCount(harness);
  await openIssue(page, "I_A");
  await expectOldIssueTranslated(page, oldA());

  // Job do poll tạo (issue mới): không người yêu cầu, chạy bằng key của app.
  await boards.put("p1", newN());
  row = await openRunningRow(page, harness, "I_N");
  await expectRequester(row, "none", APP_JOB);
  await expectKeySource(row, "app", KEY_SOURCE_TEXT.appKey);
  await releaseAndDrain(harness);
  expect(await engineCallsSince(harness, calls)).toEqual([apiCall(APP_MODEL)]);
  calls = await engineCallCount(harness);

  // Admin có key riêng: job admin yêu cầu vẫn chạy bằng key của app.
  await seedUserKey(page.request, ADMIN_TOKEN, ADMIN_MODEL);
  await openIssue(page, "I_A2");
  expectStatus(await clickTranslateNow(page), 200, "POST translate-now (admin có key riêng)");
  await harness.runTranslation();
  await expectOldIssueTranslated(page, oldA2());
  expect(await engineCallsSince(harness, calls)).toEqual([apiCall(APP_MODEL)]);
});

test("AC-7 Job gộp mục poll và mục member: người bấm gần nhất", async ({ page, browser, baseURL, harness }) => {
  // Comment mới C2 nằm trong job queued do poll (chưa chạy); title/body/C0 lưu im lặng chưa dịch.
  await given(harness, { p2: [oldY()], translate: false });
  await createMember(harness);
  await apiReady(page.request);
  const callsBefore = await engineCallCount(harness);

  await gotoAt(page, "/queue");
  await expectRequester(queueRow(page, "queue-waiting", "I_Y"), "none", APP_JOB);

  await asMember(harness, browser, baseURL, async (m) => {
    await seedUserKey(m.request);
    await openIssue(m, "I_Y");
    await expectBlockStatus(blocks(m, "comment").nth(1), "queued", "Đang chờ dịch", T10);
    await expect(translateNow(m)).toHaveText("Dịch ngay (3)");
    const res = await clickTranslateNow(m);
    expectStatus(res, 200, "POST translate-now (gộp vào job của poll)");
    expect(res.json).toEqual({ queued: 3 });

    await gotoAt(page, "/queue");
    const rows = page.locator('[data-testid="queue-row"][data-issue-id="I_Y"]');
    await expect(rows).toHaveCount(1, T10);
    const row = queueRow(page, "queue-waiting", "I_Y");
    await expectRequester(row, "requester", REQUESTED_BY(MEM1));
    await expectKeySource(row, "none", KEY_SOURCE_TEXT.none);

    await harness.runTranslation();
    expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(USER_MODEL)]);
    await expectOldIssueTranslated(m, oldY());
    await expect(vi(blocks(m, "comment").nth(1))).toContainText(`[vi] ${TITLE_Y}のC2コメント`, T10);
  });
});

test("AC-8 Member Dịch lại nội dung dịch lỗi", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { newP2: [newY()], translate: false });
  await failUntilFailed(harness);
  await createMember(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await openIssue(m, "I_Y");
    for (const kind of ["title", "body", "comment"] as const) await expectBlockStatus(blocks(m, kind), "failed", "Dịch lỗi (quá thời gian)", T10);
    await expect(translateNow(m)).toHaveText("Dịch ngay (3)");

    const res = await clickTranslateNow(m);
    expectStatus(res, 200, "POST translate-now (dịch lại)");
    expect(res.json).toEqual({ queued: 3 });
    for (const kind of ["title", "body", "comment"] as const) await expectBlockStatus(blocks(m, kind), "queued", "Đang chờ dịch", T10);

    await gotoAt(page, "/queue");
    await expectRequester(queueRow(page, "queue-waiting", "I_Y"), "requester", REQUESTED_BY(MEM1));

    await harness.runTranslation();
    await expect(m.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE_Y}`, T10);
    await expect(vi(blocks(m, "body"))).toContainText(`[vi] ${newY().body}`, T10);
    await expect(vi(blocks(m, "comment"))).toContainText(`[vi] ${TITLE_Y}の最初のコメント`, T10);
    await expect(m.getByTestId("content-status")).toHaveCount(0, T10);
  });
});

test("AC-9 Member vẫn không vận hành hàng đợi (061, 006b giữ nguyên)", async ({ page, browser, baseURL, harness, playwright }) => {
  await given(harness, { newP2: [newY()], translate: false });
  await failUntilFailed(harness);
  await createMember(harness);

  // Đối chứng phía admin: job lỗi có hộp "Cách khắc phục lỗi dịch" (121) và có id trên Hàng đợi.
  await openIssue(page, "I_Y");
  await expect(page.getByTestId("translation-error-hint")).toBeVisible(T10);
  await gotoAt(page, "/queue");
  const failedRow = queueRow(page, "queue-failed", "I_Y");
  await expect(failedRow).toBeVisible(T10);
  const jobId = await failedRow.getAttribute("data-job-id");
  expect(jobId).toBeTruthy();

  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  try {
    expectStatus(await send(mem1, "GET", "/api/queue"), 403, "GET /api/queue (mem1)");
    for (const path of ["/api/issues/I_Y/cancel-translation", `/api/queue/jobs/${jobId}/retry`, "/api/queue/pause", "/api/issues/I_Y/relisten"]) {
      const res = await send(mem1, "POST", path, {});
      expectStatus(res, 403, path);
      expect(res.json, path).toEqual({ error: "forbidden" });
    }
  } finally {
    await mem1.dispose();
  }

  await asMember(harness, browser, baseURL, async (m) => {
    await openIssue(m, "I_Y");
    await expect(translateNow(m)).toBeVisible(T10);
    for (const id of ["issue-relisten", "translation-error-hint", "nav-queue", "nav-status"]) {
      await expect(m.getByTestId(id), id).toHaveCount(0);
    }
  });
});

test("AC-10 Key riêng bị từ chối lúc chạy: failed ngay, không tính lượt, báo người yêu cầu", async ({ page, browser, baseURL, harness }) => {
  const boards = await given(harness, { p2: [oldY(), oldV()] });
  await createMember(harness);
  await apiReady(page.request);
  let calls = await engineCallCount(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await seedUserKey(m.request);
    await harness.failTranslations(1, "process_failed", "key_rejected");
    await openIssue(m, "I_Y");
    expectStatus(await clickTranslateNow(m), 200, "POST translate-now I_Y");
    await harness.runTranslation();
    expect(await engineCallsSince(harness, calls)).toEqual([apiCall(USER_MODEL)]);
    calls = await engineCallCount(harness);

    // Không có lần chạy thứ hai khi đồng hồ tiến quá base delay.
    await harness.setClock(AFTER_BASE_DELAY);
    await harness.runTranslation();
    expect(await engineCallCount(harness)).toBe(calls);

    await openIssue(m, "I_Y");
    await expectKeyFailed(m, "key_rejected", oldBlocks(m));
    await expectKeyProblem(m, "key_rejected");
    await expect(translateNow(m)).toBeVisible();

    // Trang của admin: không có Notice của người yêu cầu; Hàng đợi nhóm Lỗi ghi mã key_rejected, 0 lượt, người yêu cầu mem1.
    await openIssue(page, "I_Y");
    await expectKeyFailed(page, "key_rejected", oldBlocks(page));
    await expect(page.getByTestId("translate-now-key-problem")).toHaveCount(0);
    await gotoAt(page, "/queue");
    const row = queueRow(page, "queue-failed", "I_Y");
    await expect(row).toBeVisible(T10);
    await expect(row).toContainText("key_rejected");
    await expect(row).toContainText("Đã thử 0/");
    await expectRequester(row, "requester", REQUESTED_BY(MEM1));
    await expectKeySource(row, "user", KEY_SOURCE_TEXT.ownKey);

    // 403 access_denied cho cùng kết quả key_rejected.
    await harness.failTranslations(1, "process_failed", "access_denied");
    await openIssue(m, "I_V");
    expectStatus(await clickTranslateNow(m), 200, "POST translate-now I_V");
    await harness.runTranslation();
    expect(await engineCallsSince(harness, calls)).toEqual([apiCall(USER_MODEL)]);
    calls = await engineCallCount(harness);
    await openIssue(m, "I_V");
    await expectKeyFailed(m, "key_rejected", oldBlocks(m));
    await expectKeyProblem(m, "key_rejected");

    // Comment mới trên GitHub, poll: job của I_Y mở lại không còn người yêu cầu, chạy bằng key của app.
    await boards.put("p2", withComment(withComment(oldY(), "C2", NEW_AT), "C3", AFTER_BASE_DELAY));
    await gotoAt(page, "/queue");
    const reopened = queueRow(page, "queue-waiting", "I_Y");
    await expect(reopened).toBeVisible(T10);
    await expectRequester(reopened, "none", APP_JOB);
    await harness.runTranslation();
    expect(await engineCallsSince(harness, calls)).toEqual([apiCall(APP_MODEL)]);
    await openIssue(m, "I_Y");
    await expectOldIssueTranslated(m, oldY());
    await expect(m.getByTestId("translate-now-key-problem")).toHaveCount(0);
  });
});

test("AC-11 Key riêng hết hạn mức lúc chạy", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { p2: [oldY()] });
  await createMember(harness);
  await apiReady(page.request);
  const callsBefore = await engineCallCount(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await seedUserKey(m.request);
    await harness.failTranslations(1, "process_failed", "rate_limited");
    await openIssue(m, "I_Y");
    expectStatus(await clickTranslateNow(m), 200, "POST translate-now");
    await harness.runTranslation();

    await openIssue(m, "I_Y");
    await expectKeyFailed(m, "rate_limited", oldBlocks(m));
    await expectKeyProblem(m, "rate_limited");
    await gotoAt(page, "/queue");
    const row = queueRow(page, "queue-failed", "I_Y");
    await expect(row).toContainText("rate_limited", T10);
    await expect(row).toContainText("Đã thử 0/");

    // Bấm Dịch ngay lại (lần dịch kế tiếp thành công): chạy lại bằng key riêng.
    await expect(translateNow(m)).toBeVisible();
    expectStatus(await clickTranslateNow(m), 200, "POST translate-now (lần 2)");
    await harness.runTranslation();
    await expectOldIssueTranslated(m, oldY());
    await expect(m.getByTestId("translate-now-key-problem")).toHaveCount(0, T10);
    expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(USER_MODEL), apiCall(USER_MODEL)]);
  });
});

for (const detail of ["key_rejected", "rate_limited"] as const) {
  test(`AC-12 Key của app lỗi lúc chạy: chờ, không tính lượt, tự chạy lại (job của poll, ${detail})`, async ({ page, browser, baseURL, harness }) => {
    await given(harness, { newP2: [newY()], translate: false });
    await createMember(harness);
    await apiReady(page.request);
    const callsBefore = await engineCallCount(harness);

    await harness.failTranslations(1, "process_failed", detail);
    const report = await harness.runTranslation();
    expect(report.failed).toBe(0);
    expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(APP_MODEL)]);

    const waitingText = `Dịch lỗi (${KEY_ERROR_LABEL[detail]}), thử lại lúc ${RETRY_AT_TEXT}`;
    await openIssue(page, "I_Y");
    for (const kind of ["title", "body", "comment"] as const) {
      await expectBlockStatus(blocks(page, kind), "retrying", waitingText, T10);
      await expect(status(blocks(page, kind))).toHaveAttribute("data-error-code", detail);
    }
    await expect(page.getByTestId("translate-now-key-problem")).toHaveCount(0);
    await gotoAt(page, "/queue");
    const row = queueRow(page, "queue-waiting", "I_Y");
    await expect(row.getByTestId("queue-row-retry")).toContainText(detail, T10);
    await expect(row.getByTestId("queue-row-retry")).toContainText("Đã thử 0/");
    await expect(page.getByTestId("queue-failed").locator('[data-testid="queue-row"]')).toHaveCount(0);

    await asMember(harness, browser, baseURL, async (m) => {
      await openIssue(m, "I_Y");
      await expectBlockStatus(blocks(m, "title"), "retrying", waitingText, T10);
      await expect(m.getByTestId("translate-now-key-problem")).toHaveCount(0);

      // Chưa tới giờ chờ: không chạy lại.
      await harness.setClock(AFTER_BASE_DELAY);
      await harness.runTranslation();
      expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(APP_MODEL)]);

      await harness.setClock(NOW_PLUS_MAX_DELAY);
      await harness.runTranslation();
      expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(APP_MODEL), apiCall(APP_MODEL)]);
      await expect(m.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE_Y}`, T10);
      await expect(m.getByTestId("content-status")).toHaveCount(0, T10);
    });
  });
}

test("AC-12 Key của app lỗi lúc chạy: chờ, không tính lượt, tự chạy lại (job member chạy bằng key chung)", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { p2: [oldY()] });
  await createMember(harness);
  await apiReady(page.request);
  const callsBefore = await engineCallCount(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await harness.failTranslations(1, "process_failed", "key_rejected");
    await openIssue(m, "I_Y");
    expectStatus(await clickTranslateNow(m), 200, "POST translate-now (key chung)");
    await harness.runTranslation();
    expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(APP_MODEL)]);

    await openIssue(m, "I_Y");
    for (const b of oldBlocks(m)) {
      await expectBlockStatus(b, "retrying", `Dịch lỗi (${KEY_ERROR_LABEL.key_rejected}), thử lại lúc ${RETRY_AT_TEXT}`, T10);
    }
    await expect(m.getByTestId("translate-now-key-problem")).toHaveCount(0);
    await gotoAt(page, "/queue");
    const row = queueRow(page, "queue-waiting", "I_Y");
    await expect(row.getByTestId("queue-row-retry")).toContainText("Đã thử 0/", T10);
    await expectRequester(row, "requester", REQUESTED_BY(MEM1));
    await expectKeySource(row, "app", KEY_SOURCE_TEXT.sharedKey);

    await harness.setClock(NOW_PLUS_MAX_DELAY);
    await harness.runTranslation();
    await expectOldIssueTranslated(m, oldY());
    expect(await engineCallsSince(harness, callsBefore)).toEqual([apiCall(APP_MODEL), apiCall(APP_MODEL)]);
  });
});

test("AC-13 Luật key của người yêu cầu không cho key lúc chạy", async ({ page, browser, baseURL, harness }) => {
  await given(harness, { p2: [oldY()] });
  await createMember(harness);
  await apiReady(page.request);
  const callsBefore = await engineCallCount(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await seedUserKey(m.request);
    await openIssue(m, "I_Y");
    const res = await clickTranslateNow(m);
    expectStatus(res, 200, "POST translate-now (có key riêng)");
    expect(res.json).toEqual({ queued: 3 });

    // Trước khi hàng đợi chạy: mem1 xoá key riêng, admin tắt member-translate.
    await deleteUserKey(m.request);
    await setMemberTranslateShared(page.request, false);
    await harness.runTranslation();
    expect(await engineCallsSince(harness, callsBefore)).toEqual([]);

    await openIssue(m, "I_Y");
    await expectKeyFailed(m, "key_unavailable", oldBlocks(m));
    await expectKeyProblem(m, "key_unavailable");
    await gotoAt(page, "/queue");
    const row = queueRow(page, "queue-failed", "I_Y");
    await expect(row).toContainText("key_unavailable", T10);
    await expect(row).toContainText("Đã thử 0/");
  });
});

test("AC-14 Phạm vi key chung có mục \"member-translate\"", async ({ page, harness, playwright, baseURL }) => {
  await seedBaseUrl(page.request);
  await seedAppKey(page.request);
  await createMember(harness);

  await page.goto(ADMIN_AI_URL);
  await expect(page.getByTestId("admin-ai-settings-page")).toBeVisible(T10);
  const block = page.getByTestId("ai-shared-scope-block");
  await expect(block).toBeVisible(T10);
  await expect(block.getByRole("switch")).toHaveCount(2, T10);
  const worklog = page.getByTestId("ai-shared-scope-worklog");
  const memberTranslate = page.getByTestId(`ai-shared-scope-${FEATURE}`);
  await expect(block.getByRole("switch", { name: new RegExp(SCOPE_LABEL.replace(/[()]/g, "\\$&")) })).toHaveAttribute("data-testid", `ai-shared-scope-${FEATURE}`);
  const row = block.locator("label", { has: memberTranslate });
  await expect(row).toContainText(SCOPE_LABEL);
  await expect(row).toContainText(SCOPE_DESC);
  for (const sw of [worklog, memberTranslate]) {
    await expect(sw).toHaveAttribute("data-shared", "on", T10);
    await expect(sw).toBeChecked();
  }
  await expect(row).toContainText(SCOPE_ON);

  const scope = await send(page.request, "GET", SCOPE_API);
  expectStatus(scope, 200, `GET ${SCOPE_API}`);
  expect(scope.json).toEqual({ features: [{ feature: "worklog", shared: true }, { feature: FEATURE, shared: true }] });

  // Admin tắt member-translate trên trang: lưu ngay; worklog giữ bật.
  await memberTranslate.click();
  await expect(memberTranslate).toHaveAttribute("data-shared", "off", T10);
  await expect(memberTranslate).not.toBeChecked();
  await expect(memberTranslate).toBeEnabled();
  await expect(row).toContainText(SCOPE_OFF);
  await expect(worklog).toHaveAttribute("data-shared", "on");

  const mem1 = await requestAs(playwright, harness, baseURL!, MEM1);
  try {
    await expectInUseApi(mem1, { source: "app", excludedFeatures: [FEATURE] });
  } finally {
    await mem1.dispose();
  }
});
