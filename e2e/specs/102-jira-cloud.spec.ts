// @story: 102
import { test, expect, type Harness, type JiraIssueSeed, type JiraWorklogSeed, type JiraWriteRecord } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, Request, Response } from "@playwright/test";

/**
 * Hỗ trợ Jira Cloud (102): admin chọn Loại Jira (Kiểm tra tự nhận Cloud), member kết nối bằng email tài khoản Atlassian +
 * API token, định danh theo `accountId`, đổi loại → "cần nhập lại", worklog theo ngày và log hàng loạt chạy như Server/DC.
 *
 * Jira giả (102 mục "Harness"): `setJiraMyself({ token, cloudUser })` gắn một API token với một người Jira Cloud (khớp khi lời
 * gọi mang đúng email của `cloudUser`); `setJiraWorklogs` / `setJiraIssues` / `setJiraWrites` tra theo API token, tác giả
 * worklog Cloud là `{ accountId }`; bản ghi lần ghi có `asKey` = `accountId`, thân ba khoá thuần (ADF khoá bằng unit AC-11).
 * Không có Jira thật; mọi token, email, `accountId` là chuỗi giả.
 *
 * Loại Jira đặt bằng `PUT /api/worklog-assistant/admin/jira { baseUrl, flavor }` (phiên admin) trừ AC-1 đi qua UI.
 *
 * Bí mật (email, API token, PAT, `accountId`, khoá/username Jira Server) không bao giờ được thấy trong response nào, trong HTML,
 * chữ hay ô nhập của trang sau khi lưu, trong URL hay `localStorage`/`sessionStorage`. Email và API token chỉ đi trong đúng một
 * request: `PUT /connection` mà trang gửi khi bấm lưu. Hai ô của form Cloud không điều khiển: chỉ kiểm `toHaveValue("")` sau khi
 * lưu thành công, không đọc giá trị đã nhập.
 *
 * Mọi locator đi qua testid hoặc nhãn exact (strict mode).
 */

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const SETTINGS_URL = "/worklog-assistant/admin";
const DAY_URL = "/worklog-assistant/day";
const CAL_URL = "/worklog-assistant/calendar";
const CHAT_URL = "/worklog-assistant/chat";
const API = "/api/worklog-assistant";
const FLAVOR_API = `${API}/jira-flavor`;
const ADMIN_JIRA_API = `${API}/admin/jira`;
const CONNECTION_API = `${API}/connection`;
const WORKLOGS_API = `${API}/worklogs`;
const DRAFTS_API = `${API}/drafts`;
const RULES_API = `${API}/rules`;
const PREVIEW_API = `${API}/log-batch/preview`;
const LOG_API = `${API}/log-batch`;

// ---- Dữ liệu giả (đầu mục Acceptance criteria) ----

/** Đồng hồ server: 10:00 thứ Sáu 11/12/2026 giờ VN. */
const NOW = "2026-12-11T03:00:00Z";
/** Ba ngày sau (AC-5: chứng minh "Liên kết từ" giữ ngày cũ khi liên kết được thay). */
const LATER = "2026-12-14T03:00:00Z";
const TODAY = "2026-12-11";

const CLOUD_URL = "https://e2e-cloud.example.test";
const CLOUD_HOST = "e2e-cloud.example.test";

/** API token Cloud giả (không bao giờ là token thật). */
const T_MAI = "e2e-cloud-mai-0123456789abcdefWXYZ";
const T_MAI2 = "e2e-cloud-mai2-0123456789abcdefMNOP";
const T_AN = "e2e-cloud-an-0123456789abcdefQRST";
const TOKEN_MIDDLE = "0123456789abcdef";
const EMAIL_MAI = "mai@example.test";
const EMAIL_AN = "an@example.test";
const ACC_MAI = "712020:e2e-mai-0001";
const ACC_AN = "712020:e2e-an-0002";
const ACC_KHAC = "712020:e2e-khac-0003";
const NAME_MAI = "Mai Nguyễn";
const NAME_AN = "An Trần";
const NAME_KHAC = "Khác";
const CLOUD_MAI = { accountId: ACC_MAI, email: EMAIL_MAI, displayName: NAME_MAI };
const CLOUD_AN = { accountId: ACC_AN, email: EMAIL_AN, displayName: NAME_AN };
const MASK_MAI = "…WXYZ";

/** PAT Server giả (089) của mai và người Jira Server của mai (AC-5, AC-8). */
const PAT_MAI = "e2e-pat-mai-0123456789abcdefPATK";
const MASK_PAT_MAI = "…PATK";
const J_SRV_MAI = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira Server)" };

/** "Không chứa bí mật": token, email, accountId (cả tiền tố), PAT, khoá/username Jira Server. Host Jira không nằm ở đây. */
const SECRETS = [T_MAI, T_MAI2, T_AN, TOKEN_MIDDLE, EMAIL_MAI, EMAIL_AN, "712020:", ACC_MAI, ACC_AN, ACC_KHAC, PAT_MAI, J_SRV_MAI.key, J_SRV_MAI.name];

const MAI = "mai";
const AN = "an";
const KHACH = "khach";
const PASSWORD = "mat-khau-thanh-vien-1";
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

// ---- Copy chính xác (mục UI của spec, GATE 2) ----

const FLAVOR_NAME = { server: "Jira Server/Data Center", cloud: "Jira Cloud" } as const;
const FLAVOR_LEGEND = "Loại Jira";
const FLAVOR_HINT = "Đổi loại Jira thì mọi người phải nhập lại thông tin đăng nhập Jira.";
const FLAVOR_UNSAVED = "Loại đang chọn chưa được lưu. Bấm “Lưu địa chỉ” để áp dụng.";
const FLAVOR_MANUAL = "App không nhận ra loại Jira khi máy chủ cần đăng nhập: tự chọn Loại Jira ở trên trước khi lưu.";
const SAVED_FLAVOR_LABEL = "Loại Jira đang lưu";
const CHECK_CLOUD_TITLE = "Kết nối được Jira Cloud";
const CHECK_CLOUD_BODY =
  "Mọi người kết nối bằng email tài khoản Atlassian và API token của chính mình. Ô Loại Jira đã được chọn sẵn là Jira Cloud.";
const OLD_CLOUD_TITLE = "Đây là Jira Cloud, không thuộc phạm vi tool";
const AUTH_REQUIRED_TITLE = "Máy chủ trả lời nhưng cần đăng nhập";
const CHECK_SERVER_TITLE = "Kết nối được Jira 9.12.0";

const BADGE = { not_connected: "Chưa kết nối", connected: "Đã kết nối", needs_reentry: "Cần nhập lại" } as const;
type ConnState = keyof typeof BADGE;

const PAT_LABEL = "Personal Access Token";
const EMAIL_LABEL = "Email tài khoản Atlassian";
const API_LABEL = { new: "API token", replace: "API token mới", reentry: "Nhập lại API token" } as const;
const CLOUD_DESCRIPTION =
  "Worklog Assistant gọi Jira Cloud bằng email tài khoản Atlassian và API token của chính bạn, nên chỉ làm được những gì tài khoản Jira của bạn được phép.";
const CLOUD_COMMITMENT = "Email và API token được mã hoá khi lưu. Admin server cam kết không truy cập thông tin đăng nhập của bạn.";
const API_TOKENS_URL = "https://id.atlassian.com/manage-profile/security/api-tokens";
const API_TOKENS_TEXT = "id.atlassian.com/manage-profile/security/api-tokens";
const LINK_NOTE_CLOUD_NEW =
  "Lần lưu đầu tiên gắn tài khoản app của bạn với tài khoản Jira của API token. Sau đó app chỉ nhận API token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.";
const LINK_NOTE_CLOUD_LINKED =
  "Tài khoản app của bạn đã liên kết với tài khoản Jira trên. App chỉ nhận API token của đúng tài khoản Jira đó; muốn đổi sang tài khoản Jira khác, nhờ admin gỡ liên kết.";
const LINK_NOTE_RELINK =
  "Liên kết hiện có thuộc loại Jira trước. Lần lưu tới gắn tài khoản app của bạn với tài khoản Jira của thông tin mới (giữ ngày liên kết); sau đó app chỉ nhận thông tin đăng nhập của đúng tài khoản đó.";
const SAVE_NEW = "Kiểm tra và lưu";
const SAVE_REPLACE_CLOUD = "Kiểm tra và thay API token";
const SAVED_FIRST = "Đã kết nối Jira.";
const CLOSE_NOT_SAVED_CLOUD = "Chưa lưu thông tin đăng nhập.";
const CLOSE_KEPT_CLOUD = "Chưa lưu thông tin mới, thông tin đang lưu vẫn giữ nguyên.";
const CHECK_OK_TITLE_CLOUD = "Jira nhận thông tin đã lưu";
const CHECK_OK_BODY_MAI = `API token còn dùng được và vẫn thuộc tài khoản ${NAME_MAI}.`;

const ERR_INVALID_EMAIL = "Email không hợp lệ: cần dạng ten@congty.vn, đúng một @, không có khoảng trắng hay dấu “:”.";
const ERR_INVALID_TOKEN_CLOUD = "API token không hợp lệ: cần 8–512 ký tự ASCII in được, không có khoảng trắng.";
const ERR_FLAVOR_MISMATCH = "Admin vừa đổi loại Jira. Form đã tải lại theo loại mới, hãy nhập lại.";
const ERR_MISMATCH_CLOUD =
  "API token này thuộc tài khoản Jira khác với tài khoản đã liên kết. Dùng email và API token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết.";
const ERR_ELSEWHERE = "Tài khoản Jira này đã liên kết với một tài khoản app khác. Nhờ admin kiểm tra.";
const R_401_CLOUD = {
  title: "Jira từ chối email hoặc API token (401)",
  body: "Email không khớp với API token, hoặc token sai, đã hết hạn hay bị thu hồi. Kiểm tra email tài khoản Atlassian và API token, hoặc tạo token mới.",
};
const REENTRY = {
  flavor_changed: {
    title: "Loại Jira đã đổi",
    body: "Admin đã đổi loại Jira sau khi bạn lưu thông tin đăng nhập. App ngừng dùng thông tin cũ và không gửi nó tới loại Jira mới. Nhập thông tin đăng nhập cho loại mới ở ô bên dưới.",
  },
  identity_changed: {
    title: "API token đã lưu thuộc tài khoản Jira khác",
    body: "Lần kiểm tra gần nhất, Jira cho biết thông tin đã lưu không thuộc tài khoản Jira đã liên kết. App ngừng dùng nó. Nhập email và API token của đúng tài khoản Jira đã liên kết; muốn đổi tài khoản, nhờ admin gỡ liên kết.",
  },
} as const;
type Reason = keyof typeof REENTRY;

/** Câu "chưa kết nối" theo loại (AC-8): Server = câu 089/090/091 nguyên văn, Cloud = bảng copy của 102. */
const NOT_CONNECTED = {
  home: {
    server: "Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới.",
    cloud: "Mỗi người kết nối Jira bằng email và API token Atlassian của chính mình ở khối bên dưới.",
  },
  day: {
    server: "Kết nối Jira bằng Personal Access Token của chính bạn để xem worklog theo ngày.",
    cloud: "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem worklog theo ngày.",
  },
  calendar: {
    server: "Kết nối Jira bằng Personal Access Token của chính bạn để xem lịch worklog.",
    cloud: "Kết nối Jira bằng email và API token Atlassian của chính bạn để xem lịch worklog.",
  },
} as const;

// ---- HTTP ----

interface Body {
  status: number;
  text: string;
  json: unknown;
}
async function bodyOf(res: Pick<APIResponse, "status" | "text"> | Response): Promise<Body> {
  // 204 không có thân; Chromium có lúc không trả được thân của response 204 quan sát qua trang.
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
function expectNoSecrets(text: string, label: string, secrets: string[] = SECRETS) {
  for (const s of secrets) expect(text, `${label} chứa ${s}`).not.toContain(s);
}

/** `GET /jira-flavor` bằng phiên của `api`: 200 `{ flavor }` đúng một khoá, `Cache-Control: no-store`. */
async function expectFlavor(api: APIRequestContext, flavor: "server" | "cloud", label: string) {
  const res = await api.get(FLAVOR_API);
  const body = await bodyOf(res);
  expectStatus(body, 200, `${label}: GET /jira-flavor`);
  expect(body.json, label).toEqual({ flavor });
  expect(res.headers()["cache-control"] ?? "", `${label}: Cache-Control`).toContain("no-store");
}
async function putAdminJira(api: APIRequestContext, data: unknown) {
  return send(api, "PUT", ADMIN_JIRA_API, data);
}
/** Admin đặt địa chỉ (+ loại nếu có) qua API; response giữ đúng `{ baseUrl, insecure }` (088 đã khoá). */
async function seedJira(adminApi: APIRequestContext, flavor?: "server" | "cloud") {
  const r = await putAdminJira(adminApi, flavor ? { baseUrl: CLOUD_URL, flavor } : { baseUrl: CLOUD_URL });
  expectStatus(r, 200, `seed địa chỉ Jira${flavor ? ` + loại ${flavor}` : ""}`);
  expect(r.json).toEqual({ baseUrl: CLOUD_URL, insecure: false });
}
async function getConnection(api: APIRequestContext) {
  return bodyOf(await api.get(CONNECTION_API));
}
async function putConnection(api: APIRequestContext, data: unknown) {
  return send(api, "PUT", CONNECTION_API, data);
}
/** "Given <người> đã kết nối": lưu qua `PUT /connection` bằng phiên của người đó (gọi `myself` một lần). */
async function connectViaApi(api: APIRequestContext, data: { token: string } | { email: string; apiToken: string }) {
  const r = await putConnection(api, data);
  expectStatus(r, 200, "seed kết nối");
  expectNoSecrets(r.text, "PUT /connection (seed)");
}
async function linkedAtOf(api: APIRequestContext): Promise<string> {
  const r = await getConnection(api);
  expectStatus(r, 200, "GET /connection");
  const linkedAt = (r.json as { link: { linkedAt?: unknown } | null }).link?.linkedAt;
  expect(typeof linkedAt, "link.linkedAt").toBe("string");
  return linkedAt as string;
}

// ---- Dựng trạng thái "Given" ----

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
/** Trang riêng (browser context riêng) đã đăng nhập bằng phiên của `username`. */
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}
/** Thay phiên trong context (và `page.request`) bằng phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/**
 * Given chung: đồng hồ NOW, member mai và an (chỉ Worklog Assistant), bảng `myself` Cloud của mai và an. `page` vẫn mang phiên
 * admin. Địa chỉ/loại Jira do từng test đặt.
 */
async function standard(harness: Harness) {
  await harness.setClock(NOW);
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, WORKLOG_ONLY);
  await harness.setJiraMyself({ token: T_MAI, cloudUser: CLOUD_MAI });
  await harness.setJiraMyself({ token: T_AN, cloudUser: CLOUD_AN });
}

// ---- Trang Cài đặt Jira (admin) ----

const flavorGroup = (page: Page) => page.getByTestId("worklog-jira-flavor");
const flavorRadio = (page: Page, f: "server" | "cloud") => page.getByTestId(`worklog-jira-flavor-${f}`);
const checkResult = (page: Page) => page.getByTestId("worklog-jira-check-result");

async function openSettings(page: Page) {
  await page.goto(SETTINGS_URL);
  await expect(page.getByTestId("worklog-jira-settings-page")).toBeVisible(T10);
  await expect(flavorGroup(page)).toBeVisible(T10);
}
async function expectSelectedFlavor(page: Page, f: "server" | "cloud") {
  await expect(flavorGroup(page)).toHaveAttribute("data-flavor", f, T10);
  await expect(flavorRadio(page, f)).toBeChecked();
  await expect(flavorRadio(page, f === "server" ? "cloud" : "server")).not.toBeChecked();
}
async function expectSavedFlavor(page: Page, f: "server" | "cloud") {
  const saved = page.getByTestId("worklog-jira-saved-flavor");
  await expect(saved).toHaveAttribute("data-flavor", f, T10);
  await expect(saved).toHaveText(FLAVOR_NAME[f]);
}
async function clickCheck(page: Page): Promise<Locator> {
  const resP = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `${ADMIN_JIRA_API}/check`, T10);
  await page.getByTestId("worklog-jira-check").click();
  await resP;
  await expect(checkResult(page)).toBeVisible(T10);
  return checkResult(page);
}
/** Bấm "Lưu địa chỉ"; trả thân request đã gửi và response `PUT /admin/jira`. */
async function clickSave(page: Page): Promise<{ sent: unknown; body: Body }> {
  const resP = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === ADMIN_JIRA_API, T10);
  await page.getByTestId("worklog-jira-save").click();
  const res = await resP;
  const raw = res.request().postData();
  return { sent: raw ? JSON.parse(raw) : undefined, body: await bodyOf(res) };
}

// ---- Khối "Kết nối Jira của bạn" (member) ----

const block = (page: Page) => page.getByTestId("worklog-jira-connection");
const tokenForm = (page: Page) => page.getByTestId("worklog-jira-token-form");
const emailInput = (page: Page) => page.getByTestId("worklog-jira-email-input");
const apiTokenInput = (page: Page) => page.getByTestId("worklog-jira-api-token-input");
const patInput = (page: Page) => page.getByTestId("worklog-jira-token-input");
const saveButton = (page: Page) => page.getByTestId("worklog-jira-token-save");
const tokenError = (page: Page) => page.getByTestId("worklog-jira-token-error");

async function openHome(page: Page) {
  await page.goto(HOME_URL);
  await expect(page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
}
async function expectBlock(page: Page, state: ConnState, reason?: Reason) {
  await expect(block(page)).toHaveAttribute("data-state", state, T10);
  const badge = page.getByTestId("worklog-jira-connection-state");
  await expect(badge).toHaveAttribute("data-state", state);
  await expect(badge).toHaveText(BADGE[state]);
  if (reason) {
    await expect(block(page)).toHaveAttribute("data-reason", reason);
    const notice = page.getByTestId("worklog-jira-token-reentry");
    await expect(notice).toHaveAttribute("data-reason", reason);
    await expect(notice).toContainText(REENTRY[reason].title);
    await expect(notice).toContainText(REENTRY[reason].body);
  } else {
    await expect(page.getByTestId("worklog-jira-token-reentry")).toHaveCount(0);
  }
}
/** (192) Đã kết nối thì form thay token nằm sau "Thay token": mở ra trước khi gõ, như người dùng. */
async function openReplace(page: Page) {
  await expect(tokenForm(page)).toBeAttached(T10);
  const more = page.getByTestId("worklog-jira-replace");
  if ((await more.count()) > 0 && (await more.getAttribute("open")) === null) await more.locator("summary").first().click();
}
/** Form Cloud: hai ô (Email, API token), không có ô PAT. */
async function expectCloudForm(page: Page, mode: "new" | "replace" | "reentry") {
  await expect(tokenForm(page)).toHaveAttribute("data-flavor", "cloud", T10);
  await openReplace(page);
  await expect(tokenForm(page)).toHaveAttribute("data-mode", mode);
  await expect(emailInput(page)).toBeVisible();
  await expect(apiTokenInput(page)).toBeVisible();
  await expect(patInput(page)).toHaveCount(0);
  await expect(page.getByLabel(EMAIL_LABEL, { exact: true })).toHaveAttribute("data-testid", "worklog-jira-email-input");
  await expect(page.getByLabel(API_LABEL[mode], { exact: true })).toHaveAttribute("data-testid", "worklog-jira-api-token-input");
  await expect(page.getByLabel(PAT_LABEL, { exact: true })).toHaveCount(0);
}
/** Form PAT Server của 089: một ô PAT, không có ô Email/API token. */
async function expectServerForm(page: Page) {
  await expect(tokenForm(page)).toHaveAttribute("data-flavor", "server", T10);
  await openReplace(page);
  await expect(patInput(page)).toBeVisible();
  await expect(patInput(page)).toHaveAttribute("type", "password");
  await expect(emailInput(page)).toHaveCount(0);
  await expect(apiTokenInput(page)).toHaveCount(0);
}
async function expectConnected(page: Page, masked: string, name: string) {
  await expectBlock(page, "connected");
  await expect(page.getByTestId("worklog-jira-token-masked")).toHaveText(masked);
  await expect(page.getByTestId("worklog-jira-linked-name")).toHaveText(name);
  await expect(page.getByTestId("worklog-jira-token-check")).toBeVisible();
}
/** Nhập email + API token, bấm lưu; trả response `PUT /connection` mà trang gửi. */
async function saveCloud(page: Page, email: string, apiToken: string): Promise<Body> {
  await openReplace(page);
  await emailInput(page).fill(email);
  await apiTokenInput(page).fill(apiToken);
  const resP = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === CONNECTION_API, T10);
  await saveButton(page).click();
  return bodyOf(await resP);
}
/** Nhập email + API token và bấm lưu, không chờ request (form có thể chặn giá trị sai dạng trước khi gửi). */
async function submitCloud(page: Page, email: string, apiToken: string) {
  await openReplace(page);
  await emailInput(page).fill(email);
  await apiTokenInput(page).fill(apiToken);
  await saveButton(page).click();
}
async function clickConnectionCheck(page: Page): Promise<Body> {
  const resP = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `${CONNECTION_API}/check`, T10);
  await page.getByTestId("worklog-jira-token-check").click();
  return bodyOf(await resP);
}
async function expectSaveError(page: Page, error: string, parts: string[]) {
  const e = tokenError(page);
  await expect(e).toHaveAttribute("data-error", error, T10);
  await expect(e).toHaveAttribute("role", "alert");
  for (const p of parts) await expect(e).toContainText(p);
}

/** HTML, chữ hiển thị và giá trị mọi ô nhập của trang không chứa bí mật. Chỉ gọi khi hai ô của form đang trống. */
async function expectPageHasNoSecrets(page: Page, label: string) {
  const html = await page.content();
  const text = await page.locator("body").innerText();
  const values = await page.locator("input, textarea").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expectNoSecrets(html, `${label}: HTML`);
  expectNoSecrets(text, `${label}: chữ trang`);
  for (const v of values) expectNoSecrets(v, `${label}: ô nhập`);
}
/** URL trang, `localStorage`, `sessionStorage` không chứa email hay API token (kể cả dạng mã hoá URL). */
async function expectNoSecretsInUrlAndStorage(page: Page, label: string) {
  const url = page.url();
  const storage = await page.evaluate(() =>
    JSON.stringify({
      local: Object.entries(window.localStorage),
      session: Object.entries(window.sessionStorage),
    }),
  );
  for (const s of [EMAIL_MAI, encodeURIComponent(EMAIL_MAI), T_MAI, TOKEN_MIDDLE]) {
    expect(url, `${label}: URL chứa ${s}`).not.toContain(s);
    expect(storage, `${label}: storage chứa ${s}`).not.toContain(s);
  }
}

/**
 * Ghi thân mọi response `/api/worklog-assistant/*` gửi cho trang. Đọc ở phía Node rồi mới giao cho trang (như 089): `response.text()`
 * lỗi khi trang tải lại giữa lúc nhận thân. Response nào không đọc được thì test đỏ, không bỏ qua.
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
/** Ghi mọi request trang gửi tới app (URL + thân). */
function recordRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on("request", (r) => requests.push(r));
  return requests;
}
/** Số request có `needle` trong URL hoặc thân. */
function requestsCarrying(requests: Request[], needle: string): Request[] {
  return requests.filter((r) => r.url().includes(needle) || r.url().includes(encodeURIComponent(needle)) || (r.postData() ?? "").includes(needle));
}

// ---------------------------------------------------------------------------

test("AC-1 Admin Kiểm tra site Cloud, app chọn sẵn Jira Cloud, lưu địa chỉ cùng loại", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setJiraServer({ serverInfo: { version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" } });

  await openSettings(page);
  // Chưa đặt gì: loại mặc định server, chưa có dòng "Loại Jira đang lưu".
  await expectSelectedFlavor(page, "server");
  await expect(page.getByRole("group", { name: FLAVOR_LEGEND, exact: true })).toHaveAttribute("data-testid", "worklog-jira-flavor");
  await expect(flavorGroup(page)).toContainText(FLAVOR_NAME.server);
  await expect(flavorGroup(page)).toContainText(FLAVOR_NAME.cloud);
  await expect(page.getByTestId("worklog-jira-flavor-hint")).toHaveText(FLAVOR_HINT);
  await expect(page.getByTestId("worklog-jira-saved-flavor")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-flavor-unsaved")).toHaveCount(0);

  await page.getByTestId("worklog-jira-url-input").fill(CLOUD_URL);
  const result = await clickCheck(page);
  await expect(result).toHaveAttribute("data-kind", "ok", T10);
  await expect(result).toHaveAttribute("data-pat", "cloud");
  await expect(result).toHaveAttribute("data-flavor", "cloud");
  await expect(result).toHaveAttribute("role", "status");
  await expect(result).toContainText(CHECK_CLOUD_TITLE);
  await expect(result).toContainText(CHECK_CLOUD_BODY);
  await expect(result).not.toContainText("không thuộc phạm vi");
  await expect(result).not.toContainText(OLD_CLOUD_TITLE);
  await expectSelectedFlavor(page, "cloud");
  await expect(page.getByTestId("worklog-jira-flavor-unsaved")).toHaveText(FLAVOR_UNSAVED);
  expect(await harness.jiraCalls()).toBe(1);
  // Kiểm tra không lưu gì.
  await expectFlavor(page.request, "server", "sau Kiểm tra");

  const first = await clickSave(page);
  expectStatus(first.body, 200, "PUT /admin/jira (cloud)");
  expect(first.sent).toEqual({ baseUrl: CLOUD_URL, flavor: "cloud" });
  expect(first.body.json).toEqual({ baseUrl: CLOUD_URL, insecure: false });
  await expect(page.getByTestId("worklog-jira-saved-url")).toHaveText(CLOUD_URL, T10);
  await expectSavedFlavor(page, "cloud");
  await expect(page.getByTestId("worklog-jira-settings-page")).toContainText(SAVED_FLAVOR_LABEL);
  await expect(page.getByTestId("worklog-jira-flavor-unsaved")).toHaveCount(0, T10);
  await expectSelectedFlavor(page, "cloud");
  await expectFlavor(page.request, "cloud", "sau khi lưu cloud");
  const adminJira = await bodyOf(await page.request.get(ADMIN_JIRA_API));
  expectStatus(adminJira, 200, "GET /admin/jira");
  expect(adminJira.json).toEqual({ baseUrl: CLOUD_URL, insecure: false });

  // Chọn tay Jira Server/Data Center rồi lưu lại.
  await flavorRadio(page, "server").check();
  await expectSelectedFlavor(page, "server");
  await expect(page.getByTestId("worklog-jira-flavor-unsaved")).toHaveText(FLAVOR_UNSAVED);
  const second = await clickSave(page);
  expectStatus(second.body, 200, "PUT /admin/jira (server)");
  expect(second.sent).toEqual({ baseUrl: CLOUD_URL, flavor: "server" });
  await expectSavedFlavor(page, "server");
  await expect(page.getByTestId("worklog-jira-flavor-unsaved")).toHaveCount(0, T10);
  await expectFlavor(page.request, "server", "sau khi lưu server");

  // serverInfo bị chặn (403): auth_required như 088, loại giữ nguyên, admin chọn tay.
  await harness.setJiraServer({ status: 403 });
  const blocked = await clickCheck(page);
  await expect(blocked).toHaveAttribute("data-kind", "auth_required", T10);
  await expect(blocked).toHaveAttribute("role", "status");
  await expect(blocked).not.toHaveAttribute("data-flavor");
  await expect(blocked).toContainText(AUTH_REQUIRED_TITLE);
  await expect(page.getByTestId("worklog-jira-flavor-manual")).toHaveText(FLAVOR_MANUAL);
  await expectSelectedFlavor(page, "server");
  expect(await harness.jiraCalls()).toBe(2);
  await flavorRadio(page, "cloud").check();
  await expectSelectedFlavor(page, "cloud");
  const third = await clickSave(page);
  expectStatus(third.body, 200, "PUT /admin/jira (cloud, chọn tay)");
  expect(third.sent).toEqual({ baseUrl: CLOUD_URL, flavor: "cloud" });
  await expectSavedFlavor(page, "cloud");
  await expectFlavor(page.request, "cloud", "sau khi chọn tay cloud");

  // Kiểm tra nhận ra Server 9.12: chọn sẵn Server, chưa lưu.
  await harness.setJiraServer({ serverInfo: { version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" } });
  const server = await clickCheck(page);
  await expect(server).toHaveAttribute("data-kind", "ok", T10);
  await expect(server).toHaveAttribute("data-pat", "supported");
  await expect(server).toHaveAttribute("data-flavor", "server");
  await expect(server).toContainText(CHECK_SERVER_TITLE);
  await expectSelectedFlavor(page, "server");
  await expect(page.getByTestId("worklog-jira-flavor-unsaved")).toHaveText(FLAVOR_UNSAVED);
  await expectSavedFlavor(page, "cloud");
  await expectFlavor(page.request, "cloud", "Kiểm tra Server không lưu");
  expect(await harness.jiraCalls()).toBe(3);

  // API: loại sai → 400; thân không strict → 400; không có flavor → giữ loại đang lưu.
  for (const bad of [{ baseUrl: CLOUD_URL, flavor: "dc" }, { baseUrl: CLOUD_URL, flavor: "cloud", insecure: true }, { baseUrl: CLOUD_URL, flavor: null }]) {
    const r = await putAdminJira(page.request, bad);
    expectStatus(r, 400, JSON.stringify(bad));
    expect(r.json, JSON.stringify(bad)).toEqual({ error: "invalid_input" });
  }
  await expectFlavor(page.request, "cloud", "sau PUT sai");
  const keep = await putAdminJira(page.request, { baseUrl: CLOUD_URL });
  expectStatus(keep, 200, "PUT /admin/jira không flavor");
  expect(keep.json).toEqual({ baseUrl: CLOUD_URL, insecure: false });
  await expectFlavor(page.request, "cloud", "PUT không flavor giữ loại");
});

test("AC-2 Member kết nối Jira Cloud bằng email + API token và thấy tên hiển thị", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await seedJira(page.request, "cloud");
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const seen = await captureApi(mai.page);
  const requests = recordRequests(mai.page);

  await expectFlavor(mai.page.request, "cloud", "mai");
  await openHome(mai.page);
  await expectBlock(mai.page, "not_connected");
  await expectCloudForm(mai.page, "new");
  const email = emailInput(mai.page);
  const apiToken = apiTokenInput(mai.page);
  await expect(email).toHaveAttribute("type", "email");
  await expect(email).toHaveAttribute("autocomplete", "off");
  await expect(email).toHaveAttribute("spellcheck", "false");
  await expect(email).toHaveValue("");
  await expect(apiToken).toHaveAttribute("type", "password");
  await expect(apiToken).toHaveAttribute("autocomplete", "off");
  await expect(apiToken).toHaveAttribute("spellcheck", "false");
  await expect(apiToken).toHaveValue("");
  await expect(block(mai.page)).toContainText(CLOUD_DESCRIPTION);
  await expect(mai.page.getByTestId("worklog-jira-token-commitment")).toHaveText(CLOUD_COMMITMENT);
  await expect(mai.page.getByTestId("worklog-jira-link-note")).toHaveText(LINK_NOTE_CLOUD_NEW);
  const guideLink = mai.page.getByTestId("worklog-jira-api-token-link");
  await expect(guideLink).toHaveAttribute("href", API_TOKENS_URL);
  await expect(guideLink).toHaveAttribute("target", "_blank");
  await expect(guideLink).toHaveAttribute("rel", /noopener/);
  await expect(guideLink).toHaveAttribute("rel", /noreferrer/);
  await expect(guideLink).toHaveText(API_TOKENS_TEXT);

  // Nút lưu cần cả hai ô.
  const save = saveButton(mai.page);
  await expect(save).toHaveText(SAVE_NEW);
  await expect(save).toBeDisabled();
  await email.fill("x");
  await expect(save).toBeDisabled();
  await apiToken.fill("y");
  await expect(save).toBeEnabled();
  await email.fill("");
  await expect(save).toBeDisabled();
  await apiToken.fill("");

  const put = await saveCloud(mai.page, EMAIL_MAI, T_MAI);
  expectStatus(put, 200, "PUT /connection");
  expectNoSecrets(put.text, "PUT /connection");
  await expectConnected(mai.page, MASK_MAI, NAME_MAI);
  await expect(mai.page.getByTestId("worklog-jira-token-saved-note")).toHaveText(SAVED_FIRST);
  await expect(emailInput(mai.page)).toHaveValue("");
  await expect(apiTokenInput(mai.page)).toHaveValue("");
  await expectCloudForm(mai.page, "replace");
  await expect(save).toHaveText(SAVE_REPLACE_CLOUD);
  await expect(mai.page.getByTestId("worklog-jira-link-note")).toHaveText(LINK_NOTE_CLOUD_LINKED);
  expect(await harness.jiraMyselfCalls()).toBe(1);

  // Email và API token đi trong đúng một request: PUT /connection mà trang gửi.
  for (const s of [EMAIL_MAI, T_MAI]) {
    const carrying = requestsCarrying(requests, s);
    expect(carrying.map((r) => `${r.method()} ${new URL(r.url()).pathname}`), `request mang ${s}`).toEqual([`PUT ${CONNECTION_API}`]);
  }

  const conn = await getConnection(mai.page.request);
  expectStatus(conn, 200, "GET /connection");
  expect(conn.json).toMatchObject({ state: "connected", masked: MASK_MAI, link: { displayName: NAME_MAI } });
  const view = conn.json as Record<string, unknown> & { link: Record<string, unknown> };
  expect(Object.keys(view).sort()).toEqual(["link", "masked", "state", "updatedAt"]);
  expect(Object.keys(view.link).sort()).toEqual(["displayName", "linkedAt"]);
  expectNoSecrets(conn.text, "GET /connection");

  await expectNoSecretsInUrlAndStorage(mai.page, "sau khi lưu");
  await expectPageHasNoSecrets(mai.page, "sau khi lưu");

  // Kiểm tra kết nối.
  const check = await clickConnectionCheck(mai.page);
  expectStatus(check, 200, "POST /connection/check");
  expect(check.json).toMatchObject({ result: { kind: "ok" }, connection: { state: "connected" } });
  expectNoSecrets(check.text, "POST /connection/check");
  const result = mai.page.getByTestId("worklog-jira-token-check-result");
  await expect(result).toHaveAttribute("data-kind", "ok", T10);
  await expect(result).toHaveAttribute("role", "status");
  await expect(result).toContainText(CHECK_OK_TITLE_CLOUD);
  await expect(result).toContainText(CHECK_OK_BODY_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(2);

  await mai.page.reload();
  await expectConnected(mai.page, MASK_MAI, NAME_MAI);
  await expect(emailInput(mai.page)).toHaveValue("");
  await expect(apiTokenInput(mai.page)).toHaveValue("");
  await expectPageHasNoSecrets(mai.page, "sau khi tải lại");
  await expectNoSecretsInUrlAndStorage(mai.page, "sau khi tải lại");
  expect(await harness.jiraMyselfCalls()).toBe(2);

  const bodies = await seen();
  expect(bodies.map((b) => b.path)).toContain(CONNECTION_API);
  expect(bodies.map((b) => b.path)).toContain(FLAVOR_API);
  for (const b of bodies) expectNoSecrets(b.text, `response ${b.path}`, [...SECRETS, CLOUD_HOST]);
  await mai.ctx.close();
});

test("AC-3 Lưu thông tin Cloud bị từ chối: sai dạng, Jira từ chối, sai loại", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await seedJira(page.request, "cloud");
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await openHome(mai.page);
  await expectCloudForm(mai.page, "new");

  // Email sai dạng: chặn trước khi gọi Jira (ở form, và ở API).
  for (const bad of ["mai example.test", "a:b@example.test"]) {
    await submitCloud(mai.page, bad, T_MAI);
    await expectSaveError(mai.page, "invalid_email", [ERR_INVALID_EMAIL, CLOSE_NOT_SAVED_CLOUD]);
    await expect(emailInput(mai.page), bad).toHaveAttribute("aria-invalid", "true");
    await expect(apiTokenInput(mai.page), bad).not.toHaveAttribute("aria-invalid", "true");
    await expectBlock(mai.page, "not_connected");
    const r = await putConnection(mai.page.request, { email: bad, apiToken: T_MAI });
    expectStatus(r, 400, bad);
    expect(r.json, bad).toEqual({ error: "invalid_email" });
  }
  // API token sai dạng.
  await submitCloud(mai.page, EMAIL_MAI, "short");
  await expectSaveError(mai.page, "invalid_token", [ERR_INVALID_TOKEN_CLOUD, CLOSE_NOT_SAVED_CLOUD]);
  await expect(apiTokenInput(mai.page)).toHaveAttribute("aria-invalid", "true");
  await expect(emailInput(mai.page)).not.toHaveAttribute("aria-invalid", "true");
  const short = await putConnection(mai.page.request, { email: EMAIL_MAI, apiToken: "short" });
  expectStatus(short, 400, "API token short");
  expect(short.json).toEqual({ error: "invalid_token" });
  // Email được kiểm trước API token.
  const both = await putConnection(mai.page.request, { email: "mai example.test", apiToken: "short" });
  expectStatus(both, 400, "email và token cùng sai");
  expect(both.json).toEqual({ error: "invalid_email" });
  expect(await harness.jiraMyselfCalls()).toBe(0);

  // Email không khớp API token: Jira từ chối (401), không lưu gì.
  const wrong = await saveCloud(mai.page, EMAIL_AN, T_MAI);
  expectStatus(wrong, 422, "email không khớp token");
  expect(wrong.json).toEqual({ error: "jira_check_failed", check: { kind: "unauthorized" } });
  expectNoSecrets(wrong.text, "422 unauthorized");
  await expectSaveError(mai.page, "jira_check_failed", [R_401_CLOUD.title, R_401_CLOUD.body, CLOSE_NOT_SAVED_CLOUD]);
  await expect(tokenError(mai.page)).toHaveAttribute("data-kind", "unauthorized");
  await expectBlock(mai.page, "not_connected");
  expect(await harness.jiraMyselfCalls()).toBe(1);
  expect((await getConnection(mai.page.request)).json).toEqual({ state: "not_connected", link: null });

  // Hình dạng sai loại (PAT khi loại cloud) → 409, không gọi Jira; thân không strict → 400.
  const pat = await putConnection(mai.page.request, { token: PAT_MAI });
  expectStatus(pat, 409, "PAT khi loại cloud");
  expect(pat.json).toEqual({ error: "flavor_mismatch" });
  for (const body of [
    { email: EMAIL_MAI, apiToken: T_MAI, userId: 2 },
    { email: EMAIL_MAI },
    { apiToken: T_MAI },
    { token: PAT_MAI, email: EMAIL_MAI, apiToken: T_MAI },
    { email: EMAIL_MAI, apiToken: 12345678 },
  ]) {
    const r = await putConnection(mai.page.request, body);
    expectStatus(r, 400, JSON.stringify(Object.keys(body)));
    expect(r.json).toEqual({ error: "invalid_input" });
  }
  expect(await harness.jiraMyselfCalls()).toBe(1);

  // Admin đổi loại sang server trong khi form Cloud của mai đang mở: lưu → 409, form tải lại theo loại mới, câu lỗi vẫn hiện.
  await openHome(mai.page);
  await expectCloudForm(mai.page, "new");
  await seedJira(page.request, "server");
  const mismatch = await saveCloud(mai.page, EMAIL_MAI, T_MAI);
  expectStatus(mismatch, 409, "flavor_mismatch qua UI");
  expect(mismatch.json).toEqual({ error: "flavor_mismatch" });
  await expectServerForm(mai.page);
  await expect(patInput(mai.page)).toHaveValue("");
  await expect(tokenError(mai.page)).toHaveAttribute("data-error", "flavor_mismatch", T10);
  await expect(tokenError(mai.page)).toHaveAttribute("role", "alert");
  await expect(tokenError(mai.page)).toHaveText(ERR_FLAVOR_MISMATCH);
  await expectBlock(mai.page, "not_connected");
  expect(await harness.jiraMyselfCalls()).toBe(1);
  expect((await getConnection(mai.page.request)).json).toEqual({ state: "not_connected", link: null });
  await mai.ctx.close();
});

test("AC-4 Liên kết một-một theo accountId: token của người Jira khác bị từ chối", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await seedJira(page.request, "cloud");
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectViaApi(mai.page.request, { email: EMAIL_MAI, apiToken: T_MAI });
  expect(await harness.jiraMyselfCalls()).toBe(1);

  // T_MAI2 (email của mai) thuộc người Jira khác.
  await harness.setJiraMyself({ token: T_MAI2, cloudUser: { accountId: ACC_KHAC, email: EMAIL_MAI, displayName: NAME_KHAC } });
  await openHome(mai.page);
  await expectConnected(mai.page, MASK_MAI, NAME_MAI);
  const mismatch = await saveCloud(mai.page, EMAIL_MAI, T_MAI2);
  expectStatus(mismatch, 409, "identity_mismatch");
  expect(mismatch.json).toEqual({ error: "identity_mismatch" });
  expectNoSecrets(mismatch.text, "409 identity_mismatch", [...SECRETS, NAME_KHAC]);
  await expectSaveError(mai.page, "identity_mismatch", [ERR_MISMATCH_CLOUD, CLOSE_KEPT_CLOUD]);
  await expectConnected(mai.page, MASK_MAI, NAME_MAI);
  expect(await harness.jiraMyselfCalls()).toBe(2);
  expect((await getConnection(mai.page.request)).json).toMatchObject({ state: "connected", masked: MASK_MAI, link: { displayName: NAME_MAI } });

  // Token của an trả accountId của mai: an không lưu được.
  await harness.setJiraMyself({ token: T_AN, cloudUser: { accountId: ACC_MAI, email: EMAIL_AN, displayName: NAME_MAI } });
  const an = await pageAs(browser, harness, baseURL!, AN);
  await openHome(an.page);
  await expectBlock(an.page, "not_connected");
  const elsewhere = await saveCloud(an.page, EMAIL_AN, T_AN);
  expectStatus(elsewhere, 409, "identity_linked_elsewhere");
  expect(elsewhere.json).toEqual({ error: "identity_linked_elsewhere" });
  expectNoSecrets(elsewhere.text, "409 identity_linked_elsewhere", [...SECRETS, NAME_MAI]);
  await expectSaveError(an.page, "identity_linked_elsewhere", [ERR_ELSEWHERE, CLOSE_NOT_SAVED_CLOUD]);
  await expectBlock(an.page, "not_connected");
  await expect(an.page.getByTestId("worklog-jira-linked-name")).toHaveCount(0);
  await expect(block(an.page)).not.toContainText(NAME_MAI);
  expect((await getConnection(an.page.request)).json).toEqual({ state: "not_connected", link: null });
  expect(await harness.jiraMyselfCalls()).toBe(3);

  // Token đang lưu của mai giờ thuộc người khác: Kiểm tra → identity_changed.
  await harness.setJiraMyself({ token: T_MAI, cloudUser: { accountId: ACC_KHAC, email: EMAIL_MAI, displayName: NAME_KHAC } });
  const check = await clickConnectionCheck(mai.page);
  expectStatus(check, 200, "POST /connection/check");
  expect(check.json).toMatchObject({ result: { kind: "identity_changed" }, connection: { state: "needs_reentry", reason: "identity_changed" } });
  expectNoSecrets(check.text, "POST /connection/check", [...SECRETS, NAME_KHAC]);
  await expectBlock(mai.page, "needs_reentry", "identity_changed");
  await expectCloudForm(mai.page, "reentry");
  expect(await harness.jiraMyselfCalls()).toBe(4);
  const conn = await getConnection(mai.page.request);
  expect(conn.json).toMatchObject({ state: "needs_reentry", reason: "identity_changed" });
  await mai.page.reload();
  await expectBlock(mai.page, "needs_reentry", "identity_changed");
  await expectPageHasNoSecrets(mai.page, "identity_changed");
  await an.ctx.close();
  await mai.ctx.close();
});

test("AC-5 Đổi loại Jira: thông tin cũ thành \"cần nhập lại\", không bao giờ gửi tới loại mới", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await seedJira(page.request);
  await expectFlavor(page.request, "server", "mặc định");
  await harness.setJiraMyself({ token: PAT_MAI, user: J_SRV_MAI });
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  const seen = await captureApi(mai.page);
  await connectViaApi(mai.page.request, { token: PAT_MAI });
  const linkedAt = await linkedAtOf(mai.page.request);
  await openHome(mai.page);
  await expectConnected(mai.page, MASK_PAT_MAI, J_SRV_MAI.displayName);
  await expectServerForm(mai.page);
  const linkedAtShown = await mai.page.getByTestId("worklog-jira-linked-at").innerText();
  expect(await harness.jiraMyselfCalls()).toBe(1);

  // Admin lưu cùng địa chỉ với loại cloud.
  await seedJira(page.request, "cloud");
  const conn = await getConnection(mai.page.request);
  expectStatus(conn, 200, "GET /connection");
  expect(conn.json).toMatchObject({ state: "needs_reentry", reason: "flavor_changed", masked: MASK_PAT_MAI, link: { displayName: J_SRV_MAI.displayName } });
  await mai.page.reload();
  await expect(mai.page.getByTestId("worklog-home")).toHaveAttribute("data-state", "ready", T10);
  await expectBlock(mai.page, "needs_reentry", "flavor_changed");
  await expectCloudForm(mai.page, "reentry");
  await expect(mai.page.getByTestId("worklog-jira-token-masked")).toContainText(MASK_PAT_MAI);
  const note = mai.page.getByTestId("worklog-jira-link-note");
  await expect(note).toHaveAttribute("data-variant", "relink");
  await expect(note).toHaveText(LINK_NOTE_RELINK);
  await expect(mai.page.getByTestId("worklog-jira-token-check")).toHaveCount(0);

  // Không dùng thông tin cũ: không gọi Jira.
  const worklogs = await bodyOf(await mai.page.request.get(`${WORKLOGS_API}?date=${TODAY}`));
  expectStatus(worklogs, 409, "GET /worklogs");
  expect(worklogs.json).toEqual({ error: "needs_reentry" });
  const check = await send(mai.page.request, "POST", `${CONNECTION_API}/check`, {});
  expectStatus(check, 409, "POST /connection/check");
  expect(check.json).toEqual({ error: "needs_reentry" });
  expect(await harness.jiraMyselfCalls()).toBe(1);
  expect(await harness.jiraWorklogReads()).toBe(0);

  // Mai lưu email + API token Cloud (ba ngày sau): liên kết được thay, "Liên kết từ" giữ ngày cũ.
  await harness.setClock(LATER);
  const saved = await saveCloud(mai.page, EMAIL_MAI, T_MAI);
  expectStatus(saved, 200, "PUT /connection (Cloud sau đổi loại)");
  expectNoSecrets(saved.text, "PUT /connection");
  await expectConnected(mai.page, MASK_MAI, NAME_MAI);
  await expect(mai.page.getByTestId("worklog-jira-token-saved-note")).toHaveText(SAVED_FIRST);
  await expect(mai.page.getByTestId("worklog-jira-linked-at")).toHaveText(linkedAtShown);
  expect(await linkedAtOf(mai.page.request)).toBe(linkedAt);
  expect(await harness.jiraMyselfCalls()).toBe(2);

  // Admin thấy hàng của mai với tên Cloud.
  await page.goto(SETTINGS_URL);
  const row = page
    .getByTestId("worklog-jira-link-row")
    .filter({ has: page.getByRole("button", { name: `Gỡ liên kết của ${MAI}`, exact: true }) });
  await expect(row).toHaveCount(1, T10);
  await expect(row.getByTestId("worklog-jira-link-name")).toHaveText(NAME_MAI);
  await expect(row.getByTestId("worklog-jira-link-token")).toHaveAttribute("data-state", "connected");
  const links = await bodyOf(await page.request.get(`${API}/admin/links`));
  expectStatus(links, 200, "GET /admin/links");
  expectNoSecrets(links.text, "GET /admin/links");

  // Admin đổi loại về server: lại cần nhập lại, form PAT của 089.
  await seedJira(page.request, "server");
  const back = await getConnection(mai.page.request);
  expect(back.json).toMatchObject({ state: "needs_reentry", reason: "flavor_changed" });
  await mai.page.reload();
  await expectBlock(mai.page, "needs_reentry", "flavor_changed");
  await expectServerForm(mai.page);
  await expect(tokenForm(mai.page)).toHaveAttribute("data-mode", "reentry");
  await expect(mai.page.getByTestId("worklog-jira-link-note")).toHaveAttribute("data-variant", "relink");
  await expectPageHasNoSecrets(mai.page, "về server");
  expect(await harness.jiraMyselfCalls()).toBe(2);
  expect(await harness.jiraWorklogReads()).toBe(0);

  for (const b of await seen()) expectNoSecrets(b.text, `response ${b.path}`, [...SECRETS, CLOUD_HOST]);
  await mai.ctx.close();
});

// ---- AC-6: worklog theo ngày trên Cloud ----

const MAI_AUTHOR = { accountId: ACC_MAI };
const AN_AUTHOR = { accountId: ACC_AN };
const wl = (id: string, author: JiraWorklogSeed["author"], started: string, timeSpentSeconds: number): JiraWorklogSeed => ({
  id,
  author,
  started,
  timeSpentSeconds,
});
const DAY_DATA: JiraIssueSeed[] = [
  {
    key: "SM-1",
    summary: "Sao Mai dev",
    worklogs: [wl("10001", MAI_AUTHOR, "2026-12-11T09:00:00.000+0700", 5400), wl("10002", AN_AUTHOR, "2026-12-11T09:00:00.000+0700", 7200)],
  },
  { key: "SM-2", summary: "Sao Mai họp", worklogs: [wl("10003", MAI_AUTHOR, "2026-12-11T13:00:00.000+0700", 3600)] },
];
/** 51 ticket ứng viên (SM-1 … SM-51), mỗi ticket một worklog của mai ngày 11/12. */
const MANY_DATA: JiraIssueSeed[] = Array.from({ length: 51 }, (_, i) => ({
  key: `SM-${i + 1}`,
  worklogs: [wl(String(40001 + i), MAI_AUTHOR, "2026-12-11T09:00:00.000+0700", 1800)],
}));
const isWorklogsGet = (r: Response) => r.request().method() === "GET" && new URL(r.url()).pathname === WORKLOGS_API;

test("AC-6 Worklog theo ngày trên Cloud: chỉ worklog của tôi, tổng đúng, quá 50 ticket không có tổng", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await seedJira(page.request, "cloud");
  const mai = await pageAs(browser, harness, baseURL!, MAI);
  await connectViaApi(mai.page.request, { email: EMAIL_MAI, apiToken: T_MAI });
  await harness.setJiraWorklogs({ token: T_MAI, issues: DAY_DATA });

  const resP = mai.page.waitForResponse(isWorklogsGet, T10);
  await mai.page.goto(`${DAY_URL}?date=${TODAY}`);
  const res = await bodyOf(await resP);
  expectStatus(res, 200, "GET /worklogs");
  expectNoSecrets(res.text, "GET /worklogs", [...SECRETS, NAME_AN]);
  expect(res.text).not.toMatch(/accountId/i);
  expect(res.text).not.toMatch(/author/i);
  const dto = res.json as { date: string; totalSeconds: number; worklogs: Array<{ id: string; issueKey: string; timeSpentSeconds: number }> };
  expect(dto).toMatchObject({ date: TODAY, totalSeconds: 9000 });
  expect(dto.worklogs.map((w) => [w.id, w.issueKey, w.timeSpentSeconds])).toEqual([
    ["10001", "SM-1", 5400],
    ["10003", "SM-2", 3600],
  ]);

  const day = mai.page.getByTestId("worklog-day");
  await expect(day).toHaveAttribute("data-state", "ready", T10);
  await expect(day).toHaveAttribute("data-date", TODAY);
  await expect(mai.page.getByTestId("worklog-day-total")).toHaveText("2h 30m đã log");
  await expect(mai.page.getByTestId("worklog-day-total")).toHaveAttribute("data-seconds", "9000");
  const rows = mai.page.getByTestId("worklog-day-row");
  await expect(rows).toHaveCount(2);
  for (const [i, r] of [
    { id: "10001", key: "SM-1", start: "09:00", dur: "1h 30m" },
    { id: "10003", key: "SM-2", start: "13:00", dur: "1h" },
  ].entries()) {
    const row = rows.nth(i);
    await expect(row).toHaveAttribute("data-worklog-id", r.id);
    await expect(row.getByTestId("worklog-day-row-issue")).toHaveText(r.key);
    await expect(row.getByTestId("worklog-day-row-start")).toHaveText(r.start);
    await expect(row.getByTestId("worklog-day-row-duration")).toHaveText(r.dur);
  }
  await expect(mai.page.locator('[data-testid="worklog-day-row"][data-worklog-id="10002"]')).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(1);

  // 51 ticket ứng viên: quá giới hạn, không có tổng.
  await harness.setJiraWorklogs({ token: T_MAI, issues: MANY_DATA });
  const manyP = mai.page.waitForResponse(isWorklogsGet, T10);
  await mai.page.reload();
  const many = await bodyOf(await manyP);
  expectStatus(many, 422, "GET /worklogs (51 ticket)");
  expect(many.json).toEqual({ error: "jira_read_failed", read: { kind: "too_many_issues" } });
  await expect(day).toHaveAttribute("data-state", "error", T10);
  const err = mai.page.getByTestId("worklog-day-error");
  await expect(err).toHaveAttribute("data-kind", "too_many_issues");
  await expect(err).toContainText("Quá nhiều ticket để đọc");
  await expect(mai.page.getByTestId("worklog-day-total")).toHaveCount(0);
  await expect(rows).toHaveCount(0);
  expect(await harness.jiraWorklogReads()).toBe(2);
  await mai.ctx.close();
});

// ---- AC-7: log hàng loạt trên Cloud (dựng như 096) ----

const AI_BASE_URL = "https://litellm.corp-test.local";
const MAI_AI = { token: "sk-mai-0123456789abcdefMAIK", model: "claude-mai-test" };
const SAO_MAI_RULES = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SM-1",
    workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
  },
];
const LOG_JIRA: JiraIssueSeed[] = [
  { key: "SM-1", summary: "Sao Mai dev", worklogs: [] },
  { key: "SM-2", summary: "Sao Mai họp", worklogs: [] },
];
interface DraftLine {
  logTicket: string;
  durationMinutes: number;
  description: string;
}
const D11: DraftLine[] = [
  { logTicket: "SM-1", durationMinutes: 90, description: "Sửa form đăng nhập sao-mai/web#12" },
  { logTicket: "SM-2", durationMinutes: 60, description: "Họp daily" },
];
const D11_NEXT: DraftLine[] = [
  { logTicket: "SM-1", durationMinutes: 60, description: "a sao-mai/web#1" },
  { logTicket: "SM-1", durationMinutes: 30, description: "b sao-mai/web#2" },
  { logTicket: "SM-2", durationMinutes: 30, description: "Họp" },
];
const LOCKED = "Kỳ đã khoá";

async function seedDraft(api: APIRequestContext, date: string, baseVersion: number, lines: DraftLine[]): Promise<number> {
  const body = await send(api, "PUT", `${DRAFTS_API}/${date}`, {
    baseVersion,
    entries: lines.map((l) => ({ id: null, logTicket: l.logTicket, workRef: null, durationMinutes: l.durationMinutes, description: l.description })),
  });
  expectStatus(body, 200, `seed nháp ${date}`);
  return (body.json as { version: number }).version;
}
async function draftOf(api: APIRequestContext, date: string): Promise<{ version: number; entries: Array<{ id: number; logTicket: string | null; durationMinutes: number | null; description: string }> }> {
  const body = await bodyOf(await api.get(`${DRAFTS_API}?date=${date}`));
  expectStatus(body, 200, `GET /drafts?date=${date}`);
  return body.json as { version: number; entries: Array<{ id: number; logTicket: string | null; durationMinutes: number | null; description: string }> };
}
const logDialog = (page: Page) => page.getByTestId("worklog-log-dialog");
const resultRow = (page: Page, entryId: number) => logDialog(page).locator(`[data-testid="worklog-log-result"][data-entry-id="${entryId}"]`);

async function openChat(page: Page) {
  await page.goto(`${CHAT_URL}?date=${TODAY}`);
  await expect(page.getByTestId("worklog-chat")).toHaveAttribute("data-state", "ready", T10);
  await expect(page.getByTestId("worklog-board")).toHaveAttribute("data-date", TODAY, T10);
  await expect(page.getByTestId("worklog-board-loading")).toHaveCount(0, T10);
}
/** Mở hộp từ bảng ngày, chờ `ready`, bấm xác nhận; trả response `POST /log-batch`. */
async function logFromBoard(page: Page, lines: number): Promise<Body> {
  const previewP = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === PREVIEW_API, T10);
  await expect(page.getByTestId("worklog-board-log")).toBeEnabled(T10);
  await page.getByTestId("worklog-board-log").click();
  const preview = await bodyOf(await previewP);
  expectStatus(preview, 200, "GET /log-batch/preview");
  expectNoSecrets(preview.text, "GET /log-batch/preview");
  await expect(logDialog(page)).toHaveAttribute("data-state", "ready", T10);
  const confirm = logDialog(page).getByTestId("worklog-log-confirm");
  await expect(confirm).toHaveText(`Log ${lines} dòng lên Jira`);
  const resP = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === LOG_API, T10);
  await confirm.click();
  const res = await bodyOf(await resP);
  expectStatus(res, 200, "POST /log-batch");
  expectNoSecrets(res.text, "POST /log-batch");
  await expect(logDialog(page)).toHaveAttribute("data-state", "done", T10);
  return res;
}
const cloudWrite = (issueKey: string, started: string, minutes: number, comment: string): JiraWriteRecord => ({
  issueKey,
  body: { comment, started, timeSpentSeconds: minutes * 60 },
  query: "",
  asKey: ACC_MAI,
});

test("AC-7 Log hàng loạt trên Cloud: mỗi dòng đúng một lần ghi, lỗi theo dòng không thử lại", async ({ page, context, baseURL, harness }) => {
  await standard(harness);
  await seedJira(page.request, "cloud");
  expectStatus(await send(page.request, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: AI_BASE_URL }), 200, "seed base URL AI");
  await actAs(harness, context, baseURL!, MAI);
  expectStatus(await send(page.request, "PUT", "/api/account/ai-key", MAI_AI), 200, "seed key AI cá nhân");
  await connectViaApi(page.request, { email: EMAIL_MAI, apiToken: T_MAI });
  await harness.setJiraWorklogs({ token: T_MAI, issues: LOG_JIRA });
  expectStatus(await send(page.request, "PUT", RULES_API, { baseVersion: null, rows: SAO_MAI_RULES }), 200, "seed bộ rule");
  expect(await seedDraft(page.request, TODAY, 0, D11)).toBe(1);
  const myself0 = await harness.jiraMyselfCalls();

  // Lô 1: hai dòng, ghi đúng hai lần theo thứ tự, dưới accountId của mai.
  await openChat(page);
  const first = await logFromBoard(page, 2);
  expect(first.json).toMatchObject({
    stopped: null,
    results: [
      { entryId: 1, status: "logged", worklogId: "700001" },
      { entryId: 2, status: "logged", worklogId: "700002" },
    ],
  });
  for (const id of [1, 2]) {
    await expect(resultRow(page, id)).toHaveAttribute("data-status", "logged");
    await expect(resultRow(page, id).getByTestId("worklog-log-result-status")).toHaveText("Đã log");
  }
  expect(await harness.jiraWrites()).toEqual([
    cloudWrite("SM-1", "2026-12-11T09:00:00.000+0700", 90, D11[0]!.description),
    cloudWrite("SM-2", "2026-12-11T10:30:00.000+0700", 60, D11[1]!.description),
  ]);
  expect(await harness.jiraWorklogWrites()).toBe(2);
  expect(await harness.jiraMyselfCalls()).toBe(myself0 + 1);
  await logDialog(page).getByTestId("worklog-log-close").click();
  await expect(logDialog(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("worklog-board-draft-empty")).toBeVisible(T10);
  const afterFirst = await draftOf(page.request, TODAY);
  expect(afterFirst.entries).toEqual([]);

  // Lô 2: ba dòng; lần ghi thứ hai của token bị Jira từ chối (400). Không thử lại, không lần ghi thứ tư.
  await harness.setJiraWrites({ token: T_MAI, steps: [{ ok: true }, { status: 400, errorMessages: [LOCKED] }] });
  await seedDraft(page.request, TODAY, afterFirst.version, D11_NEXT);
  await openChat(page);
  const second = await logFromBoard(page, 3);
  expect(second.json).toMatchObject({
    stopped: null,
    results: [
      { entryId: 3, status: "logged" },
      { entryId: 4, status: "failed", error: { kind: "rejected", status: 400, messages: [LOCKED] } },
      { entryId: 5, status: "logged" },
    ],
  });
  await expect(resultRow(page, 3)).toHaveAttribute("data-status", "logged");
  await expect(resultRow(page, 5)).toHaveAttribute("data-status", "logged");
  const failed = resultRow(page, 4);
  await expect(failed).toHaveAttribute("data-status", "failed");
  await expect(failed.getByTestId("worklog-log-result-status")).toHaveText("Lỗi");
  await expect(failed.getByTestId("worklog-log-result-message")).toHaveText(`Jira báo: ${LOCKED}`);

  const writes = await harness.jiraWrites();
  expect(writes).toHaveLength(5);
  const lot2 = writes.slice(2);
  expect(lot2.map((w) => w.issueKey)).toEqual(["SM-1", "SM-1", "SM-2"]);
  for (const [i, w] of lot2.entries()) {
    const l = D11_NEXT[i]!;
    expect(w.asKey, `lần ghi ${i + 1}`).toBe(ACC_MAI);
    expect(w.query, `lần ghi ${i + 1}`).toBe("");
    const body = w.body as Record<string, unknown>;
    expect(Object.keys(body).sort(), `lần ghi ${i + 1}: đúng ba khoá`).toEqual(["comment", "started", "timeSpentSeconds"]);
    expect(body).toMatchObject({ comment: l.description, timeSpentSeconds: l.durationMinutes * 60 });
    expect(String(body.started)).toMatch(/^2026-12-11T\d{2}:\d{2}:00\.000\+0700$/);
  }
  expect(await harness.jiraWorklogWrites()).toBe(5);
  expect(await harness.jiraMyselfCalls()).toBe(myself0 + 2);

  // Nháp còn dòng 2 của lô.
  const left = await draftOf(page.request, TODAY);
  expect(left.entries.map((e) => [e.id, e.logTicket, e.durationMinutes, e.description])).toEqual([[4, "SM-1", 30, D11_NEXT[1]!.description]]);
});

test("AC-8 Server/DC không đổi; câu theo loại; quyền như cũ", async ({ page, browser, baseURL, harness }) => {
  await standard(harness);
  await createMember(harness, KHACH, TRANSLATOR_ONLY);
  await seedJira(page.request);
  const mai = await pageAs(browser, harness, baseURL!, MAI);

  // Loại không đặt: server.
  await expectFlavor(page.request, "server", "admin");
  await expectFlavor(mai.page.request, "server", "mai");
  expect((await getConnection(mai.page.request)).json).toEqual({ state: "not_connected", link: null });

  async function expectCopy(flavor: "server" | "cloud") {
    await openHome(mai.page);
    await expect(mai.page.getByTestId("worklog-jira-ready")).toContainText(NOT_CONNECTED.home[flavor], T10);
    if (flavor === "server") {
      await expectServerForm(mai.page);
      await expect(mai.page.getByLabel(PAT_LABEL, { exact: true })).toHaveAttribute("data-testid", "worklog-jira-token-input");
    } else {
      await expectCloudForm(mai.page, "new");
    }
    await expect(mai.page.getByTestId("worklog-jira-ready")).not.toContainText(NOT_CONNECTED.home[flavor === "server" ? "cloud" : "server"]);

    await mai.page.goto(DAY_URL);
    const dayNotice = mai.page.getByTestId("worklog-day-notice");
    await expect(dayNotice).toHaveAttribute("data-reason", "not_connected", T10);
    await expect(dayNotice).toContainText(NOT_CONNECTED.day[flavor]);

    await mai.page.goto(CAL_URL);
    const calNotice = mai.page.getByTestId("worklog-calendar-notice");
    await expect(calNotice).toHaveAttribute("data-reason", "not_connected", T10);
    await expect(calNotice).toContainText(NOT_CONNECTED.calendar[flavor]);
  }
  await expectCopy("server");

  // Admin: loại đang lưu là server, không còn câu "không thuộc phạm vi" (kết nối PAT Server như 089: AC-5 bước đầu).
  await openSettings(page);
  await expectSelectedFlavor(page, "server");
  await expectSavedFlavor(page, "server");
  await expect(page.locator("body")).not.toContainText("không thuộc phạm vi");
  expect(await harness.jiraMyselfCalls()).toBe(0);

  // Loại cloud: các câu "chưa kết nối" nói "email và API token".
  await seedJira(page.request, "cloud");
  await expectFlavor(mai.page.request, "cloud", "mai sau khi đổi");
  await expectCopy("cloud");

  // Quyền: member không được cấp tool không đọc được loại; member được cấp không đặt được loại.
  const khach = await pageAs(browser, harness, baseURL!, KHACH);
  const k = await bodyOf(await khach.page.request.get(FLAVOR_API));
  expectStatus(k, 403, "khach GET /jira-flavor");
  expect(k.json).toEqual({ error: "forbidden" });
  for (const data of [{ baseUrl: CLOUD_URL, flavor: "server" }, { baseUrl: CLOUD_URL }]) {
    const r = await putAdminJira(mai.page.request, data);
    expectStatus(r, 403, `mai PUT /admin/jira ${JSON.stringify(data)}`);
    expect(r.json).toEqual({ error: "forbidden" });
  }
  await expectFlavor(page.request, "cloud", "loại không đổi");
  await khach.ctx.close();
  await mai.ctx.close();
});
