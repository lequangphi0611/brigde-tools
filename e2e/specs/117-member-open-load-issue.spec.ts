// @story: 117
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Response } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Member mở issue bằng URL / Tải nội dung trên board được xem (117): hai route `open-by-url`, `:id/load` thành `scoped` (ADR-0053);
 * member có translator thấy ô "Mở issue bằng URL" (khi có ít nhất một board) và nút "Tải nội dung" ở Backlog; ngoài phạm vi trả như
 * "không tồn tại" theo từng route (`open-by-url` → `409 issue_not_on_board`, gộp cả GitHub `null`; `load` → `404 issue_not_found`);
 * copy lỗi biến thể member ("báo admin", không lệnh vận hành). Copy admin không đổi (khoá ở 011, 023).
 *
 * Quy ước (spec 117): P1 "Fake Project" (`org:fake/1`) có I_A (#12, đã tải, đã dịch), I_W (#22, chỉ có mốc) và I_X (#30, có trên
 * GitHub nhưng không trên board nào: `onBoard: false`); P2 "Bảng thứ hai" (`org:fake/2`) có I_Y (#20, đã tải, đã dịch), I_Z (#21) và
 * I_V (#23) chỉ có mốc. "mem1" = member `dong-nghiep`, translator, chỉ `org:fake/2`, phiên trong context riêng (context mặc định giữ
 * phiên admin `fake-user`). Helper chép từ 011/023/031/112/116 (không import từ spec khác). Không cần harness mới.
 */
test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

const T10 = { timeout: 10_000 };
const NOW = "2026-12-01T03:00:00Z";
const OLD_AT = "2026-12-01T01:00:00Z";
const Y_AT = "2026-12-01T02:30:00Z";
const Y_NEW_AT = "2026-12-01T02:50:00Z";

const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";

const MEMBER = "dong-nghiep";
const MEMBER_NO_TOOL = "nguoi-worklog";
const PASSWORD = "mat-khau-dong-nghiep-1";
const ONLY_P2 = [{ tool: "translator", projects: ["org:fake/2"] }];

// ---- Copy đã chốt (mục UI của spec 117) ----

/** UI-1: câu gợi ý dưới ô URL của member. */
const MEMBER_HINT = "Dán link issue từ board bạn được xem, kể cả issue chưa có trong danh sách. App lấy nội dung mới nhất từ GitHub rồi mở trang issue.";
/** UI-2 `issue_not_on_board` (member). */
const NOT_ON_BOARD_TITLE = "Issue không nằm trên board bạn được xem.";
const NOT_ON_BOARD_HINT =
  "Kiểm tra lại link. Nếu issue vừa được thêm vào board, chờ lần quét sau rồi thử lại. Nếu issue nằm trên board khác, nhờ admin cấp quyền xem board đó.";
/** UI-2 `github_failed` (member) + UI-4 `not_authenticated` (phần trước "Báo admin."). */
const OPEN_GH_FAILED_TITLE = "App không lấy được issue từ GitHub.";
const NOT_AUTHENTICATED_LEAD = "GitHub CLI trên máy chạy app chưa đăng nhập.";
/** UI-3 `github_failed` (member) + UI-4 `network` (phần trước "báo admin."). */
const LOAD_GH_FAILED_TITLE = "App không tải được nội dung từ GitHub.";
const NETWORK_LEAD = "Máy chạy app không kết nối được tới máy chủ GitHub. Thử lại sau ít phút; nếu vẫn lỗi,";
/** UI-3 `issue_unavailable` (member). */
const UNAVAILABLE_TITLE = "GitHub không trả issue này cho app.";
const UNAVAILABLE_LEAD = "Issue có thể đã bị xoá hoặc chuyển sang repo khác. Nếu bạn vẫn mở được issue trên GitHub,";
/** "báo admin" so khớp không phân biệt hoa thường (UI-4). */
const BAO_ADMIN = /báo admin/i;
/** Copy member không nhắc lệnh vận hành, biến môi trường hay tên máy chủ (UI, "Quy tắc chọn biến thể"). */
const OPS_WORDS = ["gh auth login", "gh ", "pnpm", "GH_HOST", "ghes.example"];
/** UI-2 (116): dòng người yêu cầu của job do app tạo. */
const APP_JOB = "Job của app (tự dịch)";

/** Route `adminOnly` của translator (GET): trang của member không được gọi (031 AC-10). */
const ADMIN_ONLY_PATHS = ["/api/queue", "/api/onboarding", "/api/status", "/api/status/summary"];

// ---- Dữ liệu GitHub giả ----

const TITLE_A = "ログイン画面が崩れる";
const TITLE_Y = "二枚目の課題Y";
const TITLE_Z = "三枚目の課題Z";
const TITLE_V = "二枚目の課題V";
const TITLE_W = "一枚目だけの課題W";
const TITLE_X = "ボード外の課題";
const TITLE_B = "両方の課題";
const Y_COMMENT = "二枚目の課題Yに新しいコメントがあります。";

const urlOf = (n: number) => `https://ghes.example/acme/web/issues/${n}`;

function issue(nodeId: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo: "acme/web",
    number,
    url: urlOf(number),
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}
const issueA = () => issue("I_A", 12, TITLE_A);
const issueY = (over: Partial<SeedIssue> = {}) => issue("I_Y", 20, TITLE_Y, { updatedAt: Y_AT, ...over });
/** I_Y có thêm một comment mới trên GitHub, `updatedAt` mới hơn mốc (chưa poll). */
const issueYWithComment = () =>
  issueY({ updatedAt: Y_NEW_AT, comments: [{ nodeId: "C_Y1", author: "tanaka", body: Y_COMMENT, createdAt: Y_NEW_AT, updatedAt: Y_NEW_AT }] });
const issueZ = () => issue("I_Z", 21, TITLE_Z, { updatedAt: OLD_AT });
const issueW = () => issue("I_W", 22, TITLE_W, { updatedAt: OLD_AT });
const issueV = () => issue("I_V", 23, TITLE_V, { updatedAt: OLD_AT });
const issueX = () => issue("I_X", 30, TITLE_X, { onBoard: false });
const issueB = () => issue("I_B", 31, TITLE_B, { updatedAt: OLD_AT });

/** Hai board P1, P2; giữ danh sách issue hiện tại của mỗi board để đổi về sau. */
class Boards {
  p1: SeedIssue[] = [];
  p2: SeedIssue[] = [];
  constructor(private readonly harness: Harness) {}
  /** Nạp board giả (không poll): mô phỏng thay đổi trên GitHub mà app chưa quét. */
  async seed() {
    await this.harness.seedBoard({ project: P1, title: TITLE_1, issues: [...this.p1, issueX()] });
    await this.harness.seedBoard({ project: P2, title: TITLE_2, issues: this.p2 });
  }
  async seedAndPoll() {
    await this.seed();
    await this.harness.runPoll();
  }
}

/**
 * "Hai board" của spec: BASELINE (I_W, I_Z, I_V và `both` chỉ có mốc) rồi phát hiện I_A, I_Y (tải và dịch).
 * `both`: issue chỉ có mốc nằm trên cả P1 và P2 (AC-6).
 */
async function given(harness: Harness, opts: { both?: SeedIssue[] } = {}): Promise<Boards> {
  const both = opts.both ?? [];
  const boards = new Boards(harness);
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  boards.p1 = [issueW(), ...both];
  boards.p2 = [issueZ(), issueV(), ...both];
  await boards.seedAndPoll(); // BASELINE
  boards.p1 = [issueW(), issueA(), ...both];
  boards.p2 = [issueZ(), issueV(), issueY(), ...both];
  await boards.seedAndPoll();
  await harness.runTranslation();
  return boards;
}

async function createMember(harness: Harness, tools: Array<{ tool: string; projects?: string[] }> = ONLY_P2, username = MEMBER) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}

// ---- Trang của member (context riêng; context mặc định giữ phiên admin) ----

async function memberContext(harness: Harness, browser: Browser, baseURL: string): Promise<BrowserContext> {
  const session = await harness.createSession(MEMBER);
  const ctx = await browser.newContext({ baseURL, timezoneId: "Asia/Ho_Chi_Minh" });
  await ctx.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
  return ctx;
}
async function asMember(harness: Harness, browser: Browser, baseURL: string | undefined, body: (m: Page) => Promise<void>) {
  const ctx = await memberContext(harness, browser, baseURL!);
  try {
    await body(await ctx.newPage());
  } finally {
    await ctx.close();
  }
}

/** Ghi lại pathname của mọi response 403 mà trang nhận. */
function record403(page: Page): string[] {
  const seen: string[] = [];
  page.on("response", (r) => {
    if (r.status() === 403) seen.push(new URL(r.url()).pathname);
  });
  return seen;
}
/** Ghi lại pathname của mọi request tới route `adminOnly` (hoặc `/api/admin/*`) mà trang gửi. */
function recordAdminOnly(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (req) => {
    const p = new URL(req.url()).pathname;
    if (ADMIN_ONLY_PATHS.includes(p) || p.startsWith("/api/admin/")) seen.push(p);
  });
  return seen;
}

// ---- HTTP ----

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
const OPEN_BY_URL = "/api/issues/open-by-url";
const loadPath = (id: string) => `/api/issues/${encodeURIComponent(id)}/load`;
const openByUrl = (api: APIRequestContext, url: string) => send(api, "POST", OPEN_BY_URL, { url });
const loadIssue = (api: APIRequestContext, id: string) => send(api, "POST", loadPath(id), {});

/** Context request riêng mang phiên của `username` (không đụng cookie của page). */
async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}
/** `GET /api/issues/:id` bằng phiên admin: issue có, và nội dung đã tải hay chưa. */
async function expectContentsLoaded(admin: APIRequestContext, id: string, loaded: boolean) {
  const body = await send(admin, "GET", `/api/issues/${encodeURIComponent(id)}`);
  expectStatus(body, 200, `GET /api/issues/${id} (admin)`);
  expect((body.json as { issue: { contentsLoaded: boolean } }).issue.contentsLoaded, `${id} contentsLoaded`).toBe(loaded);
}

// ---- Tương tác như người dùng ----

async function gotoAt(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}
const openHome = (page: Page) => gotoAt(page, "/");
async function submitUrl(page: Page, url: string) {
  await page.getByTestId("open-issue-url-input").fill(url);
  await page.getByTestId("open-issue-url-submit").click();
}
/** Dán URL, bấm "Mở issue" và trả phản hồi của `POST /api/issues/open-by-url` mà trang nhận. */
async function submitUrlAndWait(page: Page, url: string): Promise<Body> {
  const resP = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === OPEN_BY_URL, T10);
  await submitUrl(page, url);
  return bodyOf(await resP);
}

const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const backlogRow = (page: Page, id: string): Locator => page.locator(`[data-testid="backlog-row"][data-issue-id="${id}"]`);
const panel = (page: Page): Locator => page.getByTestId("issue-panel");
const titleJa = (scope: Page | Locator): Locator => scope.locator("h1[data-testid='issue-title-ja']");
const blocks = (page: Page, kind: "title" | "body" | "comment"): Locator => page.locator(`[data-testid="content"][data-kind="${kind}"]`);
const vi = (block: Locator) => block.getByTestId("content-vi");
const status = (block: Locator) => block.getByTestId("content-status");
const translateNow = (page: Page) => page.getByTestId("translate-now");
const urlIsIssue = (page: Page, id: string) => expect(page).toHaveURL(new RegExp(`/issues/${id}$`), T10);
const pathIs = async (page: Page, path: string) => expect.poll(() => new URL(page.url()).pathname, T10).toBe(path);

async function expectBlockStatus(block: Locator, state: string, text: string | RegExp, opts?: { timeout: number }) {
  await expect(status(block)).toHaveAttribute("data-status", state, opts);
  await expect(status(block)).toHaveText(text, opts);
}
/** Copy biến thể member: không lệnh vận hành, không đoạn `code`. */
async function expectNoOpsHint(box: Locator, label: string) {
  for (const w of OPS_WORDS) await expect(box, `${label} chứa "${w}"`).not.toContainText(w);
  await expect(box.locator("code"), `${label} có đoạn code`).toHaveCount(0);
}

// ---------------------------------------------------------------------------

test("AC-1 Member mở issue chỉ có mốc bằng URL trên board được xem rồi Dịch ngay", async ({ browser, baseURL, harness }) => {
  await given(harness);
  await createMember(harness);
  const toastsBefore = await harness.toasts();

  await asMember(harness, browser, baseURL, async (m) => {
    const forbidden = record403(m);
    const adminOnly = recordAdminOnly(m);

    await openHome(m);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
    const form = m.getByTestId("open-issue-url");
    await expect(form).toBeVisible(T10);
    await expect(form).toContainText(MEMBER_HINT);

    const res = await submitUrlAndWait(m, urlOf(21));
    expectStatus(res, 200, "POST open-by-url I_Z (mem1)");
    expect(res.json).toEqual({ issueId: "I_Z" });
    await urlIsIssue(m, "I_Z");
    await expect(titleJa(m)).toHaveText(TITLE_Z, T10);
    for (const kind of ["title", "body"] as const) await expectBlockStatus(blocks(m, kind), "untranslated", "Chưa dịch", T10);
    await expect(translateNow(m)).toBeVisible();

    await translateNow(m).click();
    await expect(m.getByTestId("translate-now-done")).toBeVisible(T10);
    await harness.runTranslation();
    await expect(m.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE_Z}`, T10);
    expect(await harness.toasts()).toEqual(toastsBefore);

    await openHome(m);
    await expect(inboxRow(m, "I_Z")).toBeVisible(T10);
    await expect(inboxRow(m, "I_Z")).toContainText(`[vi] ${TITLE_Z}`);

    expect(forbidden).toEqual([]);
    expect(adminOnly).toEqual([]);
  });
});

test("AC-2 URL ngoài phạm vi, không trên board, không có trên GitHub: một câu trả lời", async ({ page, browser, baseURL, harness }) => {
  await given(harness);
  await createMember(harness);
  // I_W (#22, chỉ trên P1, chỉ có mốc), I_A (#12, chỉ trên P1, đã tải), #30 (không trên board nào), #999 (không có trên GitHub).
  const urls = [urlOf(22), urlOf(12), urlOf(30), urlOf(999)];

  await asMember(harness, browser, baseURL, async (m) => {
    const forbidden = record403(m);
    await openHome(m);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);

    const uiBodies: string[] = [];
    for (const url of urls) {
      const res = await submitUrlAndWait(m, url);
      expectStatus(res, 409, `POST open-by-url ${url} (trang của mem1)`);
      uiBodies.push(res.text);

      const err = m.getByTestId("open-issue-url-error");
      await expect(err, url).toBeVisible(T10);
      await expect(err, url).toHaveAttribute("data-error-code", "issue_not_on_board");
      await expect(err, url).toHaveAttribute("role", "alert");
      await expect(err, url).toContainText(NOT_ON_BOARD_TITLE);
      await expect(err, url).toContainText(NOT_ON_BOARD_HINT);
      await expectNoOpsHint(err, url);
      await pathIs(m, "/");
      await expect(panel(m), url).toHaveCount(0);
      await expect(m.getByTestId("open-issue-url-input"), url).toHaveValue(url);
    }
    for (const t of [TITLE_W, TITLE_A, TITLE_X]) await expect(m.getByText(t), t).toHaveCount(0);
    expect(new Set(uiBodies).size, uiBodies.join(" | ")).toBe(1);

    // Hợp đồng HTTP (phiên mem1): bốn URL cùng 409, thân giống hệt nhau.
    const bodies: string[] = [];
    for (const url of urls) {
      const body = await openByUrl(m.request, url);
      expectStatus(body, 409, `POST open-by-url ${url} (mem1)`);
      expect(body.json, url).toEqual({ error: "issue_not_on_board" });
      bodies.push(body.text);
    }
    expect(new Set([...bodies, ...uiBodies]).size, bodies.join(" | ")).toBe(1);
    expect(forbidden).toEqual([]);
  });

  // Không ghi gì: I_W vẫn chỉ có mốc với admin.
  await expectContentsLoaded(page.request, "I_W", false);
});

test("AC-3 Member Tải nội dung từ Backlog", async ({ browser, baseURL, harness }) => {
  await given(harness);
  await createMember(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    const forbidden = record403(m);
    await gotoAt(m, "/backlog");
    const rowZ = backlogRow(m, "I_Z");
    await expect(rowZ).toHaveAttribute("data-loaded", "false", T10);
    const load = rowZ.getByTestId("backlog-load");
    await expect(load).toBeVisible();
    await expect(load).toHaveText("Tải nội dung");
    await expect(load).toBeEnabled();
    // Dòng chỉ có mốc giống admin (UI-3): title chữ không link.
    await expect(rowZ.getByTestId("backlog-row-title")).toContainText(TITLE_Z);
    await expect(rowZ.getByRole("link")).toHaveCount(0);
    await expect(backlogRow(m, "I_Y")).toHaveAttribute("data-loaded", "true");
    await expect(backlogRow(m, "I_Y").getByTestId("backlog-load")).toHaveCount(0);
    await expect(m.getByTestId("backlog-add-project")).toHaveCount(0);

    await load.click();
    await urlIsIssue(m, "I_Z");
    await expect(panel(m)).toHaveCount(1);
    await expect(titleJa(panel(m))).toHaveText(TITLE_Z, T10);
    await expect(panel(m).getByTestId("translate-now")).toBeVisible();

    await expect(rowZ).toHaveAttribute("data-loaded", "true", T10);
    await expect(rowZ.getByTestId("backlog-load")).toHaveCount(0);
    await expect(m.getByTestId("backlog-add-project")).toHaveCount(0);
    expect(forbidden).toEqual([]);
  });
});

test("AC-4 Lỗi GitHub với member: câu \"báo admin\", không lệnh vận hành", async ({ page, browser, baseURL, harness }) => {
  const boards = await given(harness);
  await createMember(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await openHome(m);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);

    await harness.failGitHub(1, "not_authenticated");
    await submitUrl(m, urlOf(21));
    const openErr = m.getByTestId("open-issue-url-error");
    await expect(openErr).toBeVisible(T10);
    await expect(openErr).toHaveAttribute("data-error-code", "github_failed");
    await expect(openErr).toHaveAttribute("data-reason", "not_authenticated");
    await expect(openErr).toHaveAttribute("role", "alert");
    await expect(openErr).toContainText(OPEN_GH_FAILED_TITLE);
    await expect(openErr).toContainText(NOT_AUTHENTICATED_LEAD);
    await expect(openErr).toContainText(BAO_ADMIN);
    await expectNoOpsHint(openErr, "open-issue-url-error github_failed");
    await pathIs(m, "/");

    await m.getByTestId("open-issue-url-submit").click();
    await urlIsIssue(m, "I_Z");
    await expect(titleJa(m)).toHaveText(TITLE_Z, T10);

    await gotoAt(m, "/backlog");
    const rowV = backlogRow(m, "I_V");
    await expect(rowV).toHaveAttribute("data-loaded", "false", T10);
    await harness.failGitHub(1, "network");
    await rowV.getByTestId("backlog-load").click();
    const loadErr = rowV.getByTestId("backlog-row-error");
    await expect(loadErr).toBeVisible(T10);
    await expect(loadErr).toHaveAttribute("data-error-code", "github_failed");
    await expect(loadErr).toHaveAttribute("role", "alert");
    await expect(loadErr).toContainText(LOAD_GH_FAILED_TITLE);
    await expect(loadErr).toContainText(NETWORK_LEAD);
    await expect(loadErr).toContainText(BAO_ADMIN);
    await expectNoOpsHint(loadErr, "backlog-row-error github_failed");
    await expect(rowV.getByTestId("backlog-load")).toBeEnabled();
    await pathIs(m, "/backlog");

    // GitHub không còn trả chi tiết I_V (như 023 AC-12): bỏ I_V khỏi board giả, không poll.
    boards.p2 = boards.p2.filter((i) => i.nodeId !== "I_V");
    await boards.seed();
    await rowV.getByTestId("backlog-load").click();
    await expect(rowV.getByTestId("backlog-row-error")).toHaveAttribute("data-error-code", "issue_unavailable", T10);
    await expect(loadErr).toContainText(UNAVAILABLE_TITLE);
    await expect(loadErr).toContainText(UNAVAILABLE_LEAD);
    await expect(loadErr).toContainText(BAO_ADMIN);
    await expectNoOpsHint(loadErr, "backlog-row-error issue_unavailable");
    await expect(rowV.getByTestId("backlog-load")).toBeEnabled();
    await pathIs(m, "/backlog");
  });

  await expectContentsLoaded(page.request, "I_V", false);
});

test("AC-5 Hợp đồng HTTP của hai route với member", async ({ page, harness, playwright, baseURL }) => {
  await given(harness);
  await createMember(harness);
  await createMember(harness, [{ tool: "worklog-assistant" }], MEMBER_NO_TOOL);

  const mem1 = await requestAs(playwright, harness, baseURL!, MEMBER);
  try {
    const outside = await loadIssue(mem1, "I_W");
    expectStatus(outside, 404, "load I_W chỉ trên P1 (mem1)");
    expect(outside.json).toEqual({ error: "issue_not_found" });
    const missing = await loadIssue(mem1, "khong-co");
    expectStatus(missing, 404, "load khong-co (mem1)");
    expect(missing.json).toEqual({ error: "issue_not_found" });
    expect(outside.text).toBe(missing.text);
    await expectContentsLoaded(page.request, "I_W", false);

    const ok = await loadIssue(mem1, "I_Z");
    expectStatus(ok, 200, "load I_Z (mem1)");
    expect(ok.json).toEqual({ issueId: "I_Z" });
    await expectContentsLoaded(page.request, "I_Z", true);

    // Thiếu Content-Type JSON → 415 trước handler: I_V vẫn chỉ có mốc.
    const notJsonLoad = await mem1.fetch(loadPath("I_V"), { method: "POST", headers: { "content-type": "text/plain" }, data: "{}" });
    expect(notJsonLoad.status(), "load text/plain (mem1)").toBe(415);
    const notJsonOpen = await mem1.fetch(OPEN_BY_URL, { method: "POST", headers: { "content-type": "text/plain" }, data: JSON.stringify({ url: urlOf(23) }) });
    expect(notJsonOpen.status(), "open-by-url text/plain (mem1)").toBe(415);
    await expectContentsLoaded(page.request, "I_V", false);
  } finally {
    await mem1.dispose();
  }

  const noTool = await requestAs(playwright, harness, baseURL!, MEMBER_NO_TOOL);
  try {
    for (const [label, res] of [
      ["load", await loadIssue(noTool, "I_V")],
      ["open-by-url", await openByUrl(noTool, urlOf(23))],
    ] as const) {
      expectStatus(res, 403, `${label} (member không có translator)`);
      expect(res.json, label).toEqual({ error: "forbidden" });
    }
  } finally {
    await noTool.dispose();
  }

  const anon = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { origin: baseURL! } });
  try {
    expectStatus(await loadIssue(anon, "I_V"), 401, "load (không phiên)");
    expectStatus(await openByUrl(anon, urlOf(23)), 401, "open-by-url (không phiên)");
  } finally {
    await anon.dispose();
  }
  await expectContentsLoaded(page.request, "I_V", false);

  // Admin không đổi (011 AC-18).
  const adminMissing = await openByUrl(page.request, urlOf(999));
  expectStatus(adminMissing, 404, "open-by-url #999 (admin)");
  expect(adminMissing.json).toEqual({ error: "issue_not_found" });
});

test("AC-6 Issue chỉ có mốc nằm trên cả hai board", async ({ page, browser, baseURL, harness }) => {
  const boards = await given(harness, { both: [issueB()] });
  await createMember(harness);

  await asMember(harness, browser, baseURL, async (m) => {
    await gotoAt(m, "/backlog");
    const rowB = backlogRow(m, "I_B");
    await expect(rowB).toHaveAttribute("data-loaded", "false", T10);
    await rowB.getByTestId("backlog-load").click();
    await urlIsIssue(m, "I_B");
    await expect(titleJa(panel(m))).toHaveText(TITLE_B, T10);
    await expect(rowB).toHaveAttribute("data-loaded", "true", T10);

    await openHome(m);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
    const res = await submitUrlAndWait(m, urlOf(31));
    expectStatus(res, 200, "POST open-by-url I_B (mem1)");
    expect(res.json).toEqual({ issueId: "I_B" });
    await urlIsIssue(m, "I_B");
    await expect(titleJa(m)).toHaveText(TITLE_B, T10);

    // I_B rời P2 (lần quét thành công không còn thấy trên P2, vẫn trên P1).
    boards.p2 = boards.p2.filter((i) => i.nodeId !== "I_B");
    await boards.seedAndPoll();

    const load = await loadIssue(m.request, "I_B");
    expectStatus(load, 404, "load I_B sau khi rời P2 (mem1)");
    expect(load.json).toEqual({ error: "issue_not_found" });
    const open = await openByUrl(m.request, urlOf(31));
    expectStatus(open, 409, "open-by-url I_B sau khi rời P2 (mem1)");
    expect(open.json).toEqual({ error: "issue_not_on_board" });
  });

  // Đối chứng: I_B vẫn trên P1, admin vẫn tải được.
  const adminLoad = await loadIssue(page.request, "I_B");
  expectStatus(adminLoad, 200, "load I_B (admin)");
  expect(adminLoad.json).toEqual({ issueId: "I_B" });
});

test("AC-7 Nội dung mới do member tải đi vào job của app", async ({ page, browser, baseURL, harness }) => {
  const boards = await given(harness);
  await createMember(harness);
  // Trên GitHub I_Y có thêm một comment mới, `updatedAt` mới hơn mốc (chưa poll).
  boards.p2 = boards.p2.map((i) => (i.nodeId === "I_Y" ? issueYWithComment() : i));
  await boards.seed();

  await asMember(harness, browser, baseURL, async (m) => {
    await openHome(m);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
    const res = await submitUrlAndWait(m, urlOf(20));
    expectStatus(res, 200, "POST open-by-url I_Y (mem1)");
    expect(res.json).toEqual({ issueId: "I_Y" });
    await urlIsIssue(m, "I_Y");
    await expect(m.getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE_Y}`, T10);
    const newComment = blocks(m, "comment").nth(0);
    await expect(blocks(m, "comment")).toHaveCount(1, T10);
    await expectBlockStatus(newComment, "queued", "Đang chờ dịch", T10);

    await harness.holdTranslations();
    await harness.startTranslation();
    await gotoAt(page, "/queue");
    const row = page.getByTestId("queue-running").locator('[data-testid="queue-row"][data-issue-id="I_Y"]');
    await expect(row).toBeVisible(T10);
    const requester = row.getByTestId("queue-row-requester");
    await expect(requester).toHaveAttribute("data-key-rule", "none", T10);
    await expect(requester).toHaveText(APP_JOB);

    await harness.releaseTranslations();
    await harness.runTranslation();
    await expect(vi(newComment)).toContainText(`[vi] ${Y_COMMENT}`, T10);
  });
});

test("AC-8 Member không có board xem được thì không có ô mở URL", async ({ browser, baseURL, harness }) => {
  await given(harness);
  await createMember(harness, [{ tool: "translator", projects: [] }]);

  await asMember(harness, browser, baseURL, async (m) => {
    await openHome(m);
    await expect(m.getByTestId("translator-no-board")).toBeVisible(T10);
    await expect(m.getByTestId("open-issue-url")).toHaveCount(0);

    // Admin cấp P2 (không tải lại trang): ô URL hiện cùng danh sách.
    await harness.setAccess(MEMBER, ONLY_P2);
    await expect(inboxRow(m, "I_Y")).toBeVisible(T10);
    await expect(m.getByTestId("open-issue-url")).toBeVisible(T10);
    await expect(m.getByTestId("open-issue-url")).toContainText(MEMBER_HINT);
    await expect(m.getByTestId("translator-no-board")).toHaveCount(0);
  });
});
