// @story: 089
import { test, expect, type Harness, type JiraMyselfScript } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page } from "@playwright/test";

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const SETTINGS_URL = "/worklog-assistant/admin";
const API = "/api/worklog-assistant";

// ---- Dữ liệu giả của spec (quy ước đầu mục Acceptance criteria) ----

const URL_A = "https://jira.example.test";
const URL_B = "https://jira-b.example.test/jira";
const HOST_A = "jira.example.test";
const HOST_B = "jira-b.example.test";

/** Token giả, không bao giờ là PAT thật. */
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_MAI2 = "e2e-pat-mai2-0123456789abcdefMNOP";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
/** Token không có trong bảng của fake → Jira giả trả 401. */
const T_NOBODY = "e2e-pat-nobody-0123456789abcdefKLMN";
const TOKEN_MIDDLE = "0123456789abcdef";

const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" };

const TOKENS = [T_MAI, T_MAI2, T_AN, T_NOBODY, TOKEN_MIDDLE];
const JIRA_IDS = ["JIRAUSER1010", J_MAI.name, J_AN.name];
const HOSTS = [HOST_A, HOST_B];
/** "Không chứa bí mật" của spec: token, khoá/username Jira, hai host. */
const SECRETS = [...TOKENS, ...JIRA_IDS, ...HOSTS];
/** Trang/API Cài đặt Jira của admin hiện địa chỉ Jira theo 088 (đã khoá): ở đó chỉ kiểm token và định danh Jira. */
const SECRETS_BUT_HOSTS = [...TOKENS, ...JIRA_IDS];

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

const MASK_MAI = "…WXYZ";
const MASK_MAI2 = "…MNOP";

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const READY_TITLE = "Đã có địa chỉ Jira";
const READY_BODY = "Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới.";
const OLD_READY_TAIL = "Bước này sẽ có trong bản cập nhật tới.";
const BLOCK_TITLE = "Kết nối Jira của bạn";
const COMMITMENT = "Token được mã hoá khi lưu. Admin server cam kết không truy cập token của bạn.";
const SHORT_TTL =
  "Nên tạo token riêng cho Worklog Assistant, có hạn ngắn (vd. 90 ngày). Khi token hết hạn, tạo token mới rồi dán lại ở đây.";
const LINK_NOTE_NEW =
  "Lần lưu đầu tiên gắn tài khoản app của bạn với tài khoản Jira của token. Sau đó app chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.";
const LINK_NOTE_LINKED =
  "Tài khoản app của bạn đã liên kết với tài khoản Jira trên. App chỉ nhận token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.";
const BADGE: Record<ConnState, string> = { not_connected: "Chưa kết nối", connected: "Đã kết nối", needs_reentry: "Cần nhập lại" };
const LABEL_NEW = "Personal Access Token";
const SAVE_NEW = "Kiểm tra và lưu";
const SAVE_REPLACE = "Kiểm tra và thay token";
const SAVED_FIRST = "Đã kết nối Jira.";
const SAVED_REPLACE = "Đã lưu token mới.";
const CLOSE_NOT_SAVED = "Chưa lưu token.";
const CLOSE_KEPT = "Chưa lưu token mới, token đang lưu vẫn giữ nguyên.";

const ERR_INVALID = "Token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.";
const ERR_MISMATCH =
  "Token này thuộc tài khoản Jira khác với tài khoản đã liên kết. Dán token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết.";
const ERR_ELSEWHERE = "Tài khoản Jira này đã liên kết với một tài khoản app khác. Nhờ admin kiểm tra.";

const CHECK_OK_TITLE = "Jira nhận token đã lưu";
const CHECK_OK_BODY_MAI = `Token còn dùng được và vẫn thuộc tài khoản ${J_MAI.displayName}.`;
const KEPT_LINE = "Token đã lưu vẫn giữ nguyên.";
const CHECKED_AT = /Kiểm tra lúc \d{2}:\d{2}\./;

const R_401 = {
  title: "Jira từ chối token (401)",
  body: "Token sai, đã hết hạn hoặc đã bị thu hồi. Kiểm tra lại token hoặc tạo token mới trên Jira.",
};
const R_403 = {
  title: "Jira từ chối quyền truy cập (403)",
  body: "Token có thể vẫn đúng. Đăng nhập Jira trên trình duyệt để xem tài khoản có bị khoá hoặc đang yêu cầu CAPTCHA không; nếu vẫn lỗi, báo admin.",
};
const R_503 = { title: "Jira trả lỗi (HTTP 503)", body: "Thử lại sau; nếu vẫn lỗi, báo admin." };
const R_TIMEOUT = { title: "Không kết nối được tới Jira", body: "Quá 10 giây không có phản hồi. Thử lại sau; nếu vẫn lỗi, báo admin." };

const REENTRY: Record<string, { title: string; body: string }> = {
  jira_rejected: {
    title: "Jira từ chối token đã lưu",
    body: "Token có thể đã hết hạn hoặc bị thu hồi trên Jira. App ngừng dùng token này cho tới khi bạn lưu token mới: tạo token mới trên Jira rồi dán ở ô bên dưới.",
  },
  secret_unreadable: {
    title: "App không mở được token đã lưu",
    body: "Dữ liệu mã hoá của app trên máy chủ bị mất hoặc không khớp, nên token đã lưu không dùng được nữa. Dán lại token ở ô bên dưới; nếu không còn giữ token cũ, tạo token mới trên Jira.",
  },
  url_changed: {
    title: "Địa chỉ Jira đã đổi",
    body: "Admin đã đổi địa chỉ Jira sau khi bạn lưu token. Để token không bị gửi tới địa chỉ mới, app ngừng dùng token đã lưu. Dán lại token ở ô bên dưới để kết nối với địa chỉ mới.",
  },
};

const DELETE_TITLE = "Xoá token Jira đã lưu?";
const URL_CHANGE_HINT = "Đổi địa chỉ thì mọi người phải nhập lại token Jira: app không gửi token đã lưu tới địa chỉ mới.";
const LINKS_TITLE = "Liên kết Jira của thành viên";
const LINKS_EMPTY = "Chưa ai kết nối Jira.";
const REMOVE_TITLE_MAI = `Gỡ liên kết Jira của ${MAI}?`;
const REMOVE_BODY_MAI_START = `Tài khoản app ${MAI} sẽ không còn gắn với tài khoản Jira ${J_MAI.displayName}, và token đã lưu của người này cũng bị xoá.`;

type ConnState = "not_connected" | "connected" | "needs_reentry";

// ---- Dựng trạng thái "Given" ----

/** Bảng `myself` chuẩn của spec: T_MAI → J_MAI, T_MAI2 → J_MAI, T_AN → J_AN. */
async function seedMyself(harness: Harness) {
  await harness.setJiraMyself({ token: T_MAI, user: J_MAI });
  await harness.setJiraMyself({ token: T_MAI2, user: J_MAI });
  await harness.setJiraMyself({ token: T_AN, user: J_AN });
}

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}

/** Thay phiên trong context bằng phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

/** Trang riêng (browser context riêng) đã đăng nhập bằng phiên của `username`. */
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}

/** Đặt địa chỉ Jira qua API admin của 088 (đã khoá). */
async function seedJiraUrl(adminApi: APIRequestContext, baseUrl: string) {
  const res = await adminApi.fetch(`${API}/admin/jira`, { method: "PUT", headers: { "content-type": "application/json" }, data: { baseUrl } });
  expect(res.status(), "seed địa chỉ Jira").toBe(200);
}

// ---- API của 089 (D-6), gọi bằng phiên của người đang dùng `api` ----

/** Đọc thân của một response (`APIResponse` của request context hoặc `Response` của trang). */
async function jsonOf(res: Pick<APIResponse, "status" | "text">): Promise<{ status: number; text: string; json: unknown }> {
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status(), text, json };
}
async function getConnection(api: APIRequestContext) {
  return jsonOf(await api.get(`${API}/connection`));
}
async function putConnection(api: APIRequestContext, data: unknown) {
  return jsonOf(await api.fetch(`${API}/connection`, { method: "PUT", headers: { "content-type": "application/json" }, data }));
}
async function deleteConnection(api: APIRequestContext) {
  return jsonOf(await api.fetch(`${API}/connection`, { method: "DELETE", headers: { "content-type": "application/json" }, data: {} }));
}
async function postConnectionCheck(api: APIRequestContext) {
  return jsonOf(await api.fetch(`${API}/connection/check`, { method: "POST", headers: { "content-type": "application/json" }, data: {} }));
}
async function getLinks(api: APIRequestContext) {
  return jsonOf(await api.get(`${API}/admin/links`));
}
async function deleteLink(api: APIRequestContext, userId: number | string) {
  return jsonOf(await api.fetch(`${API}/admin/links/${userId}`, { method: "DELETE", headers: { "content-type": "application/json" }, data: {} }));
}
/** "Given mai đã kết nối bằng <token>": lưu qua `PUT /connection` bằng phiên của người đó (gọi `myself` một lần). */
async function connectViaApi(api: APIRequestContext, token: string) {
  const r = await putConnection(api, { token });
  expect(r.status, `seed kết nối: ${r.text}`).toBe(200);
}
async function linkedAtOf(api: APIRequestContext): Promise<string> {
  const r = await getConnection(api);
  expect(r.status).toBe(200);
  const linkedAt = (r.json as { link: { linkedAt: string } | null }).link?.linkedAt;
  expect(typeof linkedAt, "link.linkedAt").toBe("string");
  return linkedAt!;
}
async function memberIdOf(adminApi: APIRequestContext, username: string): Promise<number> {
  const res = await adminApi.get("/api/admin/members");
  expect(res.status()).toBe(200);
  const { members } = (await res.json()) as { members: Array<{ id: number; username: string }> };
  const m = members.find((x) => x.username === username);
  expect(m, `có tài khoản ${username}`).toBeTruthy();
  return m!.id;
}

// ---- Tương tác như người dùng ----

const block = (page: Page) => page.getByTestId("worklog-jira-connection");
const tokenInput = (page: Page) => page.getByTestId("worklog-jira-token-input");
const saveButton = (page: Page) => page.getByTestId("worklog-jira-token-save");
const tokenError = (page: Page) => page.getByTestId("worklog-jira-token-error");

async function openHome(page: Page) {
  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
}
async function expectBlock(page: Page, state: ConnState, reason?: string) {
  await expect(block(page)).toHaveAttribute("data-state", state, T10);
  const badge = page.getByTestId("worklog-jira-connection-state");
  await expect(badge).toHaveAttribute("data-state", state);
  await expect(badge).toHaveText(BADGE[state]);
  if (reason) {
    await expect(block(page)).toHaveAttribute("data-reason", reason);
    const notice = page.getByTestId("worklog-jira-token-reentry");
    await expect(notice).toHaveAttribute("data-reason", reason);
    await expect(notice).toContainText(REENTRY[reason]!.title);
    await expect(notice).toContainText(REENTRY[reason]!.body);
  } else {
    await expect(block(page)).not.toHaveAttribute("data-reason", /.+/);
    await expect(page.getByTestId("worklog-jira-token-reentry")).toHaveCount(0);
  }
}
async function expectConnected(page: Page, masked: string) {
  await expectBlock(page, "connected");
  await expect(page.getByTestId("worklog-jira-token-masked")).toHaveText(masked);
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveText(J_MAI.displayName);
  await expect(page.getByTestId("worklog-jira-token-check")).toBeVisible();
}

/** (192) Đã kết nối thì form thay token nằm sau "Thay token": mở ra trước khi gõ, như người dùng. */
async function openReplace(page: Page) {
  await expect(tokenInput(page)).toBeAttached(T10);
  const more = page.getByTestId("worklog-jira-replace");
  if ((await more.count()) > 0 && (await more.getAttribute("open")) === null) await more.locator("summary").first().click();
}
/** Dán token, bấm lưu và trả phản hồi của `PUT /api/worklog-assistant/connection` mà trang gửi. */
async function saveToken(page: Page, token: string) {
  await openReplace(page);
  await tokenInput(page).fill(token);
  const resP = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `${API}/connection`, T10);
  await saveButton(page).click();
  return jsonOf(await resP);
}
/** Bấm Kiểm tra kết nối và chờ `POST /api/worklog-assistant/connection/check` trả về. */
async function clickCheck(page: Page) {
  const resP = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `${API}/connection/check`, T10);
  await page.getByTestId("worklog-jira-token-check").click();
  return jsonOf(await resP);
}
async function expectSaveError(page: Page, error: string, parts: string[], closing: string) {
  const e = tokenError(page);
  await expect(e).toHaveAttribute("data-error", error, T10);
  await expect(e).toHaveAttribute("role", "alert");
  for (const p of parts) await expect(e).toContainText(p);
  await expect(e).toContainText(closing);
}

function expectNoSecrets(text: string, label: string, secrets: string[] = SECRETS) {
  for (const s of secrets) expect(text, `${label} chứa ${s}`).not.toContain(s);
}
/** HTML, chữ hiển thị và giá trị mọi ô nhập của trang không chứa bí mật. Chỉ gọi khi ô token đang trống. */
async function expectPageHasNoSecrets(page: Page, label: string, secrets: string[] = SECRETS) {
  const html = await page.content();
  const text = await page.locator("body").innerText();
  const values = await page.locator("input, textarea").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expectNoSecrets(html, `${label}: HTML`, secrets);
  expectNoSecrets(text, `${label}: chữ trang`, secrets);
  for (const v of values) expectNoSecrets(v, `${label}: ô nhập`, secrets);
}

/**
 * Ghi thân mọi response `/api/worklog-assistant/*` gửi cho trang. Đọc ở phía Node rồi mới giao cho trang: `response.text()` treo mãi
 * khi trang tải lại giữa lúc nhận thân. Response nào không đọc được thì test đỏ, không bỏ qua.
 */
async function captureApi(page: Page) {
  const pending: Array<Promise<{ path: string; text: string }>> = [];
  await page.route(
    (url) => url.pathname === API || url.pathname.startsWith(`${API}/`),
    async (route) => {
      const read = (async () => {
        const response = await route.fetch();
        return { response, seen: { path: new URL(route.request().url()).pathname, text: await response.text() } };
      })();
      const seen = read.then((r) => r.seen);
      seen.catch(() => {}); // lỗi được báo khi đọc kết quả ở dưới
      pending.push(seen);
      // Trang có thể đã tải lại hoặc đóng: khi đó không còn ai nhận, bỏ qua.
      await read.then(({ response }) => route.fulfill({ response })).catch(() => route.abort().catch(() => {}));
    },
  );
  return () => Promise.all(pending);
}

async function openSettings(page: Page) {
  await page.goto(SETTINGS_URL);
  await expect(page.getByTestId("worklog-jira-settings-page")).toBeVisible(T10);
}
const linksBlock = (page: Page) => page.getByTestId("worklog-jira-links");
/** Hàng của `username`: nhận ra bằng nút gỡ có `aria-label="Gỡ liên kết của <username>"` (mục UI). */
const linkRow = (page: Page, username: string): Locator =>
  page.getByTestId("worklog-jira-link-row").filter({ has: page.getByRole("button", { name: `Gỡ liên kết của ${username}`, exact: true }) });

/** Given chung: admin đã đặt URL_A, bảng myself chuẩn, có member mai (chỉ Worklog Assistant). */
async function standard(harness: Harness, page: Page) {
  await seedJiraUrl(page.request, URL_A);
  await seedMyself(harness);
  await createMember(harness, MAI, WORKLOG_ONLY);
}

// ---------------------------------------------------------------------------

test("AC-1 Người dùng chưa kết nối thấy form kết nối Jira", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);

  // Admin cũng có khối này cho chính mình.
  await openHome(page);
  await expectBlock(page, "not_connected");

  await actAs(harness, context, baseURL!, MAI);
  await openHome(page);
  const ready = page.getByTestId("worklog-jira-ready");
  await expect(ready).toHaveAttribute("data-role", "member");
  await expect(ready).toContainText(READY_TITLE);
  await expect(ready).toContainText(READY_BODY);
  await expect(ready).not.toContainText(OLD_READY_TAIL);
  await expect(page.locator("body")).not.toContainText(OLD_READY_TAIL);

  await expectBlock(page, "not_connected");
  await expect(block(page).getByRole("heading", { level: 2, name: BLOCK_TITLE })).toBeVisible();
  await expect(page.getByTestId("worklog-jira-token-form")).toHaveAttribute("data-mode", "new");
  const input = tokenInput(page);
  await expect(input).toHaveAttribute("type", "password");
  await expect(input).toHaveAttribute("autocomplete", "off");
  await expect(input).toHaveAttribute("spellcheck", "false");
  await expect(input).toHaveValue("");
  await expect(page.getByLabel(LABEL_NEW, { exact: true })).toHaveAttribute("data-testid", "worklog-jira-token-input");
  await expect(page.getByTestId("worklog-jira-token-commitment")).toHaveText(COMMITMENT);
  await expect(block(page)).toContainText(SHORT_TTL);
  await expect(page.getByTestId("worklog-jira-link-note")).toHaveText(LINK_NOTE_NEW);
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-masked")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-check")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-delete")).toHaveCount(0);

  const save = saveButton(page);
  await expect(save).toHaveText(SAVE_NEW);
  await expect(save).toBeDisabled();
  await input.fill("   ");
  await expect(save).toBeDisabled();
  await input.fill(" \t ");
  await expect(save).toBeDisabled();
  await input.fill("x");
  await expect(save).toBeEnabled();
  await input.fill("");
  await expect(save).toBeDisabled();

  const conn = await getConnection(page.request);
  expect(conn.status).toBe(200);
  expect(conn.json).toEqual({ state: "not_connected", link: null });
  expect(await harness.jiraMyselfCalls()).toBe(0);
});

test("AC-2 Kết nối lần đầu tạo liên kết định danh", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await openHome(page);
  await expectBlock(page, "not_connected");

  const put = await saveToken(page, T_MAI);
  expect(put.status).toBe(200);
  expectNoSecrets(put.text, "PUT /connection");

  await expectConnected(page, MASK_MAI);
  await expect(tokenInput(page)).toHaveValue("");
  await expect(page.getByTestId("worklog-jira-token-saved-note")).toHaveText(SAVED_FIRST);
  await expect(page.getByTestId("worklog-jira-token-error")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-form")).toHaveAttribute("data-mode", "replace");
  await expect(saveButton(page)).toHaveText(SAVE_REPLACE);
  await expect(page.getByTestId("worklog-jira-link-note")).toHaveText(LINK_NOTE_LINKED);
  expect(await harness.jiraMyselfCalls()).toBe(1);

  const conn = await getConnection(page.request);
  expect(conn.status).toBe(200);
  expect(conn.json).toMatchObject({ state: "connected", masked: MASK_MAI, link: { displayName: J_MAI.displayName } });
  const view = conn.json as { reason?: unknown; updatedAt?: unknown; link: { linkedAt?: unknown } };
  expect(view.reason).toBeUndefined();
  expect(typeof view.updatedAt).toBe("string");
  expect(typeof view.link.linkedAt).toBe("string");
  expect(Object.keys(view.link).sort()).toEqual(["displayName", "linkedAt"]);
  expectNoSecrets(conn.text, "GET /connection");

  await page.reload();
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
  await expectConnected(page, MASK_MAI);
  await expect(tokenInput(page)).toHaveValue("");
  expect(await harness.jiraMyselfCalls()).toBe(1);
  await expectPageHasNoSecrets(page, "trang tool của mai");
});

test("AC-3 Jira không xác nhận token thì không lưu gì", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await openHome(page);

  const first = await saveToken(page, T_NOBODY);
  expect(first.status).toBe(422);
  expect(first.json).toEqual({ error: "jira_check_failed", check: { kind: "unauthorized" } });
  await expectSaveError(page, "jira_check_failed", [R_401.title, R_401.body], CLOSE_NOT_SAVED);
  await expect(tokenError(page)).toHaveAttribute("data-kind", "unauthorized");
  await expectBlock(page, "not_connected");
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveCount(0);
  expect(await harness.jiraMyselfCalls()).toBe(1);

  const cases: Array<{
    name: string;
    script: JiraMyselfScript;
    check: Record<string, unknown>;
    attr?: ["data-status" | "data-reason", string];
    text: { title: string; body: string };
  }> = [
    { name: "403", script: { token: T_MAI, status: 403 }, check: { kind: "forbidden" }, text: R_403 },
    {
      name: "unreachable timeout",
      script: { token: T_MAI, unreachable: "timeout" },
      check: { kind: "unreachable", reason: "timeout" },
      attr: ["data-reason", "timeout"],
      text: R_TIMEOUT,
    },
    { name: "503", script: { token: T_MAI, status: 503 }, check: { kind: "http", status: 503 }, attr: ["data-status", "503"], text: R_503 },
  ];
  let calls = 1;
  for (const c of cases) {
    await harness.setJiraMyself(c.script);
    const r = await saveToken(page, T_MAI);
    calls += 1;
    expect(r.status, c.name).toBe(422);
    expect(r.json, c.name).toEqual({ error: "jira_check_failed", check: c.check });
    await expectSaveError(page, "jira_check_failed", [c.text.title, c.text.body], CLOSE_NOT_SAVED);
    await expect(tokenError(page), c.name).toHaveAttribute("data-kind", c.check.kind as string);
    if (c.attr) await expect(tokenError(page), c.name).toHaveAttribute(c.attr[0], c.attr[1]);
    await expectBlock(page, "not_connected");
    await expect(page.getByTestId("worklog-jira-linked-name"), c.name).toHaveCount(0);
    expect(await harness.jiraMyselfCalls(), `${c.name}: myself đúng một lần mỗi lần lưu`).toBe(calls);
  }

  const conn = await getConnection(page.request);
  expect(conn.json).toEqual({ state: "not_connected", link: null });
  await page.reload();
  await expectBlock(page, "not_connected");
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveCount(0);
});

test("AC-4 Token sai dạng bị chặn trước khi gọi Jira", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await openHome(page);

  for (const bad of ["abc def ghi", "1234567"]) {
    await tokenInput(page).fill(bad);
    await expect(saveButton(page)).toBeEnabled();
    await saveButton(page).click();
    await expectSaveError(page, "invalid_token", [ERR_INVALID], CLOSE_NOT_SAVED);
    await expect(tokenInput(page), bad).toHaveAttribute("aria-invalid", "true");
    await expectBlock(page, "not_connected");
  }

  for (const bad of ["abc def ghi", "1234567"]) {
    const r = await putConnection(page.request, { token: bad });
    expect(r.status, bad).toBe(400);
    expect(r.json, bad).toEqual({ error: "invalid_token" });
  }
  expect(await harness.jiraMyselfCalls()).toBe(0);
  const conn = await getConnection(page.request);
  expect(conn.json).toEqual({ state: "not_connected", link: null });
});

test("AC-5 Thay token cùng tài khoản Jira", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);
  const linkedAt = await linkedAtOf(page.request);

  await openHome(page);
  await expectConnected(page, MASK_MAI);
  const linkedAtShown = await page.getByTestId("worklog-jira-linked-at").innerText();
  await expect(saveButton(page)).toHaveText(SAVE_REPLACE);

  const r = await saveToken(page, T_MAI2);
  expect(r.status).toBe(200);
  await expectConnected(page, MASK_MAI2);
  await expect(page.getByTestId("worklog-jira-token-saved-note")).toHaveText(SAVED_REPLACE);
  await expect(tokenInput(page)).toHaveValue("");
  await expect(page.getByTestId("worklog-jira-linked-at")).toHaveText(linkedAtShown);
  expect(await linkedAtOf(page.request)).toBe(linkedAt);
  expect(await harness.jiraMyselfCalls()).toBe(2);

  await page.reload();
  await expectConnected(page, MASK_MAI2);
});

test("AC-6 Token của người Jira khác bị từ chối khi đã liên kết", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);
  await openHome(page);
  await expectConnected(page, MASK_MAI);

  const r = await saveToken(page, T_AN);
  expect(r.status).toBe(409);
  expect(r.json).toEqual({ error: "identity_mismatch" });
  await expectSaveError(page, "identity_mismatch", [ERR_MISMATCH], CLOSE_KEPT);
  await expectConnected(page, MASK_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(2);

  const conn = await getConnection(page.request);
  expect(conn.json).toMatchObject({ state: "connected", masked: MASK_MAI, link: { displayName: J_MAI.displayName } });
  await page.reload();
  await expectConnected(page, MASK_MAI);
});

test("AC-7 Một tài khoản Jira chỉ gắn một tài khoản app", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await createMember(harness, AN, WORKLOG_ONLY);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);

  await actAs(harness, context, baseURL!, AN);
  await openHome(page);
  await expectBlock(page, "not_connected");
  const r = await saveToken(page, T_MAI);
  expect(r.status).toBe(409);
  expect(r.json).toEqual({ error: "identity_linked_elsewhere" });
  expectNoSecrets(r.text, "PUT /connection của an", [...SECRETS, J_MAI.displayName]);
  await expectSaveError(page, "identity_linked_elsewhere", [ERR_ELSEWHERE], CLOSE_NOT_SAVED);
  await expect(tokenError(page)).not.toContainText(/(^|\s)mai(\s|$)/);
  await expectBlock(page, "not_connected");
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveCount(0);
  await expect(block(page)).not.toContainText(J_MAI.displayName);
  await expect(block(page)).not.toContainText(/(^|\s)mai(\s|$)/);

  const conn = await getConnection(page.request);
  expect(conn.json).toEqual({ state: "not_connected", link: null });
  expectNoSecrets(conn.text, "GET /connection của an", [...SECRETS, J_MAI.displayName]);

  await page.reload();
  await expectBlock(page, "not_connected");
  await expectPageHasNoSecrets(page, "trang tool của an", [...SECRETS, J_MAI.displayName]);
});

test("AC-8 Xoá token giữ liên kết", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);
  const linkedAt = await linkedAtOf(page.request);
  await openHome(page);
  await expectConnected(page, MASK_MAI);

  // Huỷ thì không xoá gì.
  await page.getByTestId("worklog-jira-token-delete").click();
  const dialog = page.getByTestId("worklog-jira-token-delete-dialog");
  await expect(dialog).toBeVisible(T10);
  await expect(dialog).toHaveAttribute("role", "dialog");
  await expect(dialog).toContainText(DELETE_TITLE);
  await page.getByTestId("worklog-jira-token-delete-cancel").click();
  await expect(dialog).toHaveCount(0, T10);
  await expectConnected(page, MASK_MAI);
  expect((await getConnection(page.request)).json).toMatchObject({ state: "connected", masked: MASK_MAI });

  // Xác nhận thì xoá token, giữ liên kết.
  await page.getByTestId("worklog-jira-token-delete").click();
  await expect(dialog).toBeVisible(T10);
  await page.getByTestId("worklog-jira-token-delete-confirm").click();
  await expect(dialog).toHaveCount(0, T10);
  await expectBlock(page, "not_connected");
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveText(J_MAI.displayName);
  await expect(page.getByTestId("worklog-jira-link-note")).toHaveText(LINK_NOTE_LINKED);
  await expect(page.getByTestId("worklog-jira-token-masked")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-delete")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-check")).toHaveCount(0);
  const afterDelete = await getConnection(page.request);
  expect(afterDelete.json).toEqual({ state: "not_connected", link: { displayName: J_MAI.displayName, linkedAt } });

  await page.reload();
  await expectBlock(page, "not_connected");
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveText(J_MAI.displayName);

  const refused = await saveToken(page, T_AN);
  expect(refused.status).toBe(409);
  expect(refused.json).toEqual({ error: "identity_mismatch" });
  await expectSaveError(page, "identity_mismatch", [ERR_MISMATCH], CLOSE_NOT_SAVED);
  await expectBlock(page, "not_connected");

  const ok = await saveToken(page, T_MAI);
  expect(ok.status).toBe(200);
  await expectConnected(page, MASK_MAI);
  expect(await linkedAtOf(page.request)).toBe(linkedAt);
});

test("AC-9 Kiểm tra kết nối thành công", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);
  await openHome(page);
  await expectConnected(page, MASK_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(1);

  const r = await clickCheck(page);
  expect(r.status).toBe(200);
  expect(r.json).toMatchObject({ result: { kind: "ok" }, connection: { state: "connected" } });
  const result = page.getByTestId("worklog-jira-token-check-result");
  await expect(result).toHaveAttribute("data-kind", "ok", T10);
  await expect(result).toHaveAttribute("role", "status");
  await expect(result).toContainText(CHECK_OK_TITLE);
  await expect(result).toContainText(CHECK_OK_BODY_MAI);
  await expect(result).toContainText(CHECKED_AT);
  await expect(result).not.toContainText(KEPT_LINE);
  await expectConnected(page, MASK_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(2);
});

test("AC-10 Token hết hạn hoặc bị thu hồi (401) chuyển sang cần nhập lại, không gọi lại Jira", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);
  await harness.setJiraMyself({ token: T_MAI, status: 401 });
  await openHome(page);
  await expectConnected(page, MASK_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(1);

  await clickCheck(page);
  await expectBlock(page, "needs_reentry", "jira_rejected");
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveText(J_MAI.displayName);
  await expect(page.getByTestId("worklog-jira-token-check")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-check-result")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-token-form")).toHaveAttribute("data-mode", "reentry");
  expect(await harness.jiraMyselfCalls()).toBe(2);

  await page.reload();
  await expectBlock(page, "needs_reentry", "jira_rejected");
  await expect(page.getByTestId("worklog-jira-token-check")).toHaveCount(0);
  const check = await postConnectionCheck(page.request);
  expect(check.status).toBe(409);
  expect(check.json).toEqual({ error: "needs_reentry" });
  const conn = await getConnection(page.request);
  expect(conn.json).toMatchObject({ state: "needs_reentry", reason: "jira_rejected", masked: MASK_MAI });
  expect(await harness.jiraMyselfCalls()).toBe(2);

  const saved = await saveToken(page, T_MAI2);
  expect(saved.status).toBe(200);
  await expectConnected(page, MASK_MAI2);
  await expect(page.getByTestId("worklog-jira-token-saved-note")).toHaveText(SAVED_FIRST);
  expect(await harness.jiraMyselfCalls()).toBe(3);
});

test("AC-11 Lỗi tạm thời khi kiểm tra không đổi trạng thái", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);
  await openHome(page);
  await expectConnected(page, MASK_MAI);

  const cases: Array<{
    name: string;
    script: JiraMyselfScript;
    kind: string;
    attr?: ["data-status" | "data-reason", string];
    text: { title: string; body: string };
  }> = [
    { name: "unreachable timeout", script: { token: T_MAI, unreachable: "timeout" }, kind: "unreachable", attr: ["data-reason", "timeout"], text: R_TIMEOUT },
    { name: "503", script: { token: T_MAI, status: 503 }, kind: "http", attr: ["data-status", "503"], text: R_503 },
    { name: "403", script: { token: T_MAI, status: 403 }, kind: "forbidden", text: R_403 },
  ];
  let calls = 1;
  const result = page.getByTestId("worklog-jira-token-check-result");
  for (const c of cases) {
    await harness.setJiraMyself(c.script);
    const r = await clickCheck(page);
    calls += 1;
    expect(r.status, c.name).toBe(200);
    expect(r.json, c.name).toMatchObject({ result: { kind: c.kind }, connection: { state: "connected" } });
    await expect(result, c.name).toHaveAttribute("data-kind", c.kind, T10);
    if (c.attr) await expect(result, c.name).toHaveAttribute(c.attr[0], c.attr[1]);
    await expect(result, c.name).toHaveAttribute("role", "alert");
    await expect(result, c.name).toContainText(c.text.title);
    await expect(result, c.name).toContainText(c.text.body);
    await expect(result, c.name).toContainText(KEPT_LINE);
    await expect(result, c.name).toContainText(CHECKED_AT);
    await expectConnected(page, MASK_MAI);
    expect(await harness.jiraMyselfCalls(), c.name).toBe(calls);
  }

  await page.reload();
  await expectConnected(page, MASK_MAI);
  expect((await getConnection(page.request)).json).toMatchObject({ state: "connected", masked: MASK_MAI });
});

test("AC-12 Mất khoá chủ chuyển sang cần nhập lại, liên kết giữ", async ({ page, context, baseURL, harness }) => {
  await standard(harness, page);
  await actAs(harness, context, baseURL!, MAI);
  await connectViaApi(page.request, T_MAI);
  await openHome(page);
  await expectConnected(page, MASK_MAI);

  await harness.setAiMasterKey("lost");
  await page.reload();
  await expectBlock(page, "needs_reentry", "secret_unreadable");
  await expect(page.getByTestId("worklog-jira-token-masked")).toContainText(MASK_MAI);
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveText(J_MAI.displayName);
  await expect(page.getByTestId("worklog-jira-token-check")).toHaveCount(0);

  const check = await postConnectionCheck(page.request);
  expect(check.status).toBe(409);
  expect(check.json).toEqual({ error: "needs_reentry" });
  expect(await harness.jiraMyselfCalls()).toBe(1);

  const refused = await saveToken(page, T_AN);
  expect(refused.status).toBe(409);
  expect(refused.json).toEqual({ error: "identity_mismatch" });
  await expectSaveError(page, "identity_mismatch", [ERR_MISMATCH], CLOSE_NOT_SAVED);
  await expectBlock(page, "needs_reentry", "secret_unreadable");

  const ok = await saveToken(page, T_MAI);
  expect(ok.status).toBe(200);
  await expectConnected(page, MASK_MAI);
  await page.reload();
  await expectConnected(page, MASK_MAI);
});

test("AC-13 Đổi địa chỉ Jira chuyển token sang cần nhập lại, không gửi token tới địa chỉ mới", async ({ page, browser, baseURL, harness }) => {
  await standard(harness, page);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectViaApi(mai.page.request, T_MAI);
  await openHome(mai.page);
  await expectConnected(mai.page, MASK_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(1);

  // Admin đổi địa chỉ trên trang Cài đặt Jira.
  await openSettings(page);
  const hint = page.getByTestId("worklog-jira-url-change-hint");
  await expect(hint).toHaveText(URL_CHANGE_HINT, T10);
  await page.getByTestId("worklog-jira-url-input").fill(URL_B);
  await page.getByTestId("worklog-jira-save").click();
  await expect(page.getByTestId("worklog-jira-saved-url")).toHaveText(URL_B, T10);
  await expect(hint).toHaveText(URL_CHANGE_HINT);

  await mai.page.reload();
  await expectBlock(mai.page, "needs_reentry", "url_changed");
  await expect(mai.page.getByTestId("worklog-jira-linked-name")).toHaveText(J_MAI.displayName);
  await expect(mai.page.getByTestId("worklog-jira-token-check")).toHaveCount(0);
  await expect(mai.page.locator("body")).not.toContainText(HOST_A);
  await expect(mai.page.locator("body")).not.toContainText(HOST_B);

  const check = await postConnectionCheck(mai.page.request);
  expect(check.status).toBe(409);
  expect(check.json).toEqual({ error: "needs_reentry" });
  expect(await harness.jiraMyselfCalls()).toBe(1);

  const ok = await saveToken(mai.page, T_MAI);
  expect(ok.status).toBe(200);
  await expectConnected(mai.page, MASK_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(2);
  await mai.ctx.close();
});

test("AC-14 Chưa đặt địa chỉ Jira thì không kết nối được", async ({ page, context, baseURL, harness }) => {
  // Không cần bảng myself: app phải từ chối trước khi gọi Jira.
  await createMember(harness, MAI, WORKLOG_ONLY);
  await actAs(harness, context, baseURL!, MAI);

  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "unset", T10);
  await expect(page.getByTestId("worklog-jira-unset")).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await expect(tokenInput(page)).toHaveCount(0);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);

  const put = await putConnection(page.request, { token: T_MAI });
  expect(put.status).toBe(409);
  expect(put.json).toEqual({ error: "jira_url_not_set" });
  const get = await getConnection(page.request);
  expect(get.status).toBe(409);
  expect(get.json).toEqual({ error: "jira_url_not_set" });
  expect(await harness.jiraMyselfCalls()).toBe(0);
});

test("AC-15 Admin xem và gỡ liên kết", async ({ page, browser, baseURL, harness }) => {
  await standard(harness, page);
  await createMember(harness, AN, WORKLOG_ONLY);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectViaApi(mai.page.request, T_MAI);
  const maiId = await memberIdOf(page.request, MAI);

  await openSettings(page);
  const links = linksBlock(page);
  await expect(links).toHaveAttribute("data-state", "list", T10);
  await expect(links.getByRole("heading", { level: 2, name: LINKS_TITLE })).toBeVisible();
  await expect(page.getByTestId("worklog-jira-link-row")).toHaveCount(1);
  const row = linkRow(page, MAI);
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute("data-user-id", String(maiId));
  await expect(row.locator("td, th").first()).toHaveText(MAI);
  await expect(row.getByTestId("worklog-jira-link-name")).toHaveText(J_MAI.displayName);
  await expect(row.getByTestId("worklog-jira-link-token")).toHaveAttribute("data-state", "connected");
  await expect(row.getByTestId("worklog-jira-link-token")).toHaveText("Đã kết nối");
  await expect(links).not.toContainText(MASK_MAI);

  const list = await getLinks(page.request);
  expect(list.status).toBe(200);
  const rows = (list.json as { links: Array<Record<string, unknown>> }).links;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ userId: maiId, username: MAI, displayName: J_MAI.displayName, token: "connected" });
  expect(typeof rows[0]!.linkedAt).toBe("string");
  expectNoSecrets(list.text, "GET /admin/links");
  expect(list.text).not.toContain(MASK_MAI);

  // Huỷ thì không gỡ gì.
  const remove = row.getByRole("button", { name: `Gỡ liên kết của ${MAI}` });
  await expect(remove).toHaveAttribute("data-testid", "worklog-jira-link-remove");
  await remove.click();
  const dialog = page.getByTestId("worklog-jira-link-remove-dialog");
  await expect(dialog).toBeVisible(T10);
  await expect(dialog).toHaveAttribute("role", "dialog");
  await expect(dialog).toContainText(REMOVE_TITLE_MAI);
  await expect(dialog).toContainText(REMOVE_BODY_MAI_START);
  await page.getByTestId("worklog-jira-link-remove-cancel").click();
  await expect(dialog).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-jira-link-row")).toHaveCount(1);
  expect(((await getLinks(page.request)).json as { links: unknown[] }).links).toHaveLength(1);

  // Xác nhận thì gỡ liên kết và token.
  await remove.click();
  await expect(dialog).toBeVisible(T10);
  await page.getByTestId("worklog-jira-link-remove-confirm").click();
  await expect(dialog).toHaveCount(0, T10);
  await expect(links).toHaveAttribute("data-state", "empty", T10);
  await expect(page.getByTestId("worklog-jira-links-empty")).toHaveText(LINKS_EMPTY);
  await expect(page.getByTestId("worklog-jira-link-row")).toHaveCount(0);
  expect((await getLinks(page.request)).json).toEqual({ links: [] });

  await openHome(mai.page);
  await expectBlock(mai.page, "not_connected");
  await expect(mai.page.getByTestId("worklog-jira-linked-name")).toHaveCount(0);
  await expect(mai.page.getByTestId("worklog-jira-link-note")).toHaveText(LINK_NOTE_NEW);
  expect((await getConnection(mai.page.request)).json).toEqual({ state: "not_connected", link: null });

  const an = await pageAs(browser, harness, baseURL!, AN);
  await openHome(an.page);
  const saved = await saveToken(an.page, T_MAI);
  expect(saved.status).toBe(200);
  await expectConnected(an.page, MASK_MAI);
  await expect(an.page.getByTestId("worklog-jira-linked-name")).toHaveText(J_MAI.displayName);

  await mai.ctx.close();
  await an.ctx.close();
});

test("AC-16 Quyền và không chỉ định được người khác", async ({ page, browser, baseURL, harness }) => {
  // Không cần bảng myself: mọi request ở đây bị từ chối trước khi gọi Jira.
  await seedJiraUrl(page.request, URL_A);
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
  const anId = await memberIdOf(page.request, AN);
  const maiId = await memberIdOf(page.request, MAI);

  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  const khachResponses = [
    await getConnection(khach.page.request),
    await putConnection(khach.page.request, { token: T_MAI }),
    await deleteConnection(khach.page.request),
    await postConnectionCheck(khach.page.request),
  ];
  for (const r of khachResponses) {
    expect(r.status, r.text).toBe(403);
    expect(r.json).toEqual({ error: "forbidden" });
  }

  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const maiAdmin = [await getLinks(mai.page.request), await deleteLink(mai.page.request, anId), await deleteLink(mai.page.request, maiId)];
  for (const r of maiAdmin) {
    expect(r.status, r.text).toBe(403);
    expect(r.json).toEqual({ error: "forbidden" });
  }

  for (const body of [{ token: T_MAI, userId: anId }, { token: T_MAI, jiraKey: "x" }]) {
    const r = await putConnection(mai.page.request, body);
    expect(r.status, JSON.stringify(Object.keys(body))).toBe(400);
    expect(r.json).toEqual({ error: "invalid_input" });
  }
  expect((await getConnection(mai.page.request)).json).toEqual({ state: "not_connected", link: null });
  expect(await harness.jiraMyselfCalls()).toBe(0);

  await khach.ctx.close();
  await mai.ctx.close();
});

test("AC-17 Token và định danh Jira không tới trình duyệt", async ({ page, browser, baseURL, harness }) => {
  await standard(harness, page);
  const adminBodies = await captureApi(page);
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const maiBodies = await captureApi(mai.page);

  // Luồng AC-2: kết nối lần đầu.
  await openHome(mai.page);
  const first = await saveToken(mai.page, T_MAI);
  expect(first.status).toBe(200);
  await expectConnected(mai.page, MASK_MAI);
  await expect(tokenInput(mai.page)).toHaveValue("");
  await expectPageHasNoSecrets(mai.page, "AC-2 sau khi lưu");

  // Luồng AC-6: token của người Jira khác.
  const mismatch = await saveToken(mai.page, T_AN);
  expect(mismatch.status).toBe(409);
  await mai.page.reload();
  await expectConnected(mai.page, MASK_MAI);
  await expectPageHasNoSecrets(mai.page, "AC-6 sau khi tải lại");

  // Luồng AC-10: Jira trả 401 khi kiểm tra.
  await harness.setJiraMyself({ token: T_MAI, status: 401 });
  await clickCheck(mai.page);
  await expectBlock(mai.page, "needs_reentry", "jira_rejected");
  await expectPageHasNoSecrets(mai.page, "AC-10 cần nhập lại");
  await mai.page.reload();
  await expectBlock(mai.page, "needs_reentry", "jira_rejected");
  await expectPageHasNoSecrets(mai.page, "AC-10 sau khi tải lại");

  // Luồng AC-15: admin xem và gỡ liên kết.
  await openSettings(page);
  await expect(linksBlock(page)).toHaveAttribute("data-state", "list", T10);
  await expect(linkRow(page, MAI).getByTestId("worklog-jira-link-token")).toHaveAttribute("data-state", "needs_reentry");
  await expectPageHasNoSecrets(page, "Cài đặt Jira (danh sách)", SECRETS_BUT_HOSTS);
  await linkRow(page, MAI).getByTestId("worklog-jira-link-remove").click();
  await page.getByTestId("worklog-jira-link-remove-confirm").click();
  await expect(linksBlock(page)).toHaveAttribute("data-state", "empty", T10);
  await expectPageHasNoSecrets(page, "Cài đặt Jira (sau khi gỡ)", SECRETS_BUT_HOSTS);
  await mai.page.reload();
  await expectBlock(mai.page, "not_connected");
  await expectPageHasNoSecrets(mai.page, "sau khi admin gỡ");

  const maiSeen = await maiBodies();
  const maiPaths = maiSeen.map((b) => b.path);
  expect(maiPaths).toContain(`${API}/connection`);
  expect(maiPaths).toContain(`${API}/connection/check`);
  for (const b of maiSeen) expectNoSecrets(b.text, `response ${b.path} (mai)`);

  const adminSeen = await adminBodies();
  expect(adminSeen.map((b) => b.path)).toContain(`${API}/admin/links`);
  for (const b of adminSeen) {
    // GET /admin/jira trả địa chỉ Jira cho admin (088, đã khoá); mọi response khác không có host.
    const secrets = b.path.startsWith(`${API}/admin/jira`) ? SECRETS_BUT_HOSTS : SECRETS;
    expectNoSecrets(b.text, `response ${b.path} (admin)`, secrets);
  }
  await mai.ctx.close();
});
