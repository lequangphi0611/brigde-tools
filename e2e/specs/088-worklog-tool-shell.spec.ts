// @story: 088
import { test, expect, type Harness, type JiraServerScript } from "../support/harness";
import type { APIRequestContext, APIResponse, Browser, BrowserContext, Locator, Page, PlaywrightWorkerArgs } from "@playwright/test";

const T10 = { timeout: 10_000 };
const TOOL = "worklog-assistant";
const HOME_URL = "/worklog-assistant";
const SETTINGS_URL = "/worklog-assistant/admin";
const API = "/api/worklog-assistant";

const HOST = "jira.example.test";
const URL_A = "https://jira.example.test";
const URL_CTX = "https://jira.example.test/jira";
const URL_B = "https://jira-b.example.test/jira";
const URL_HTTP = "http://jira.example.test";
const TITLE_1 = "Fake Project";

const MAI = "mai";
const AN = "an";
const KHONG = "khong-tool";
const PASSWORD = "mat-khau-thanh-vien-1";

const LEAD =
  "Worklog Assistant giúp bạn log work lên Jira của công ty. Để bắt đầu, app cần địa chỉ Jira do admin đặt, sau đó mỗi người kết nối Jira bằng token cá nhân của mình.";
const UNSET_TITLE = "Chưa đặt địa chỉ Jira";
const UNSET_ADMIN = "Đặt địa chỉ Jira Server/Data Center của công ty để mọi người bắt đầu kết nối.";
const UNSET_MEMBER = "Admin cần đặt địa chỉ Jira của công ty trước khi bạn kết nối được. Hãy nhờ admin đặt, rồi tải lại trang này.";
const READY_TITLE = "Đã có địa chỉ Jira";
const READY_BODY = "Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới.";
const SETTINGS_LINK = "Mở Cài đặt Jira";
const SAVED_NOTE = "Đã lưu địa chỉ Jira.";
const INSECURE_TITLE = "Địa chỉ dùng http, không mã hoá";
const INSECURE_BODY =
  "Khi mọi người kết nối Jira bằng token cá nhân, token sẽ đi qua mạng dạng rõ giữa máy chạy app và Jira. Dùng https nếu Jira của công ty có.";
const UNSAVED_LINE = "Địa chỉ vừa kiểm tra chưa được lưu.";
const CHECKED_AT = /Kiểm tra lúc \d{2}:\d{2}\./;

const URL_ERRORS: Record<string, string> = {
  empty: "Nhập địa chỉ Jira.",
  not_absolute: "Địa chỉ Jira phải là địa chỉ đầy đủ, vd. https://jira.congty.vn.",
  bad_scheme: "Địa chỉ Jira phải bắt đầu bằng https:// hoặc http://.",
  has_credentials: "Địa chỉ Jira không được chứa tên đăng nhập hay mật khẩu (dạng https://user:pass@…).",
  has_query: "Địa chỉ Jira không được có phần ?… (query).",
  has_fragment: "Địa chỉ Jira không được có phần #…",
  has_rest_path: "Bỏ phần /rest/…: nhập địa chỉ gốc của Jira, app tự thêm đường dẫn API.",
};
const INVALID_URLS: Array<{ value: string; reason: string }> = [
  { value: "", reason: "empty" },
  { value: "jira.example.test", reason: "not_absolute" },
  { value: "ftp://jira.example.test", reason: "bad_scheme" },
  { value: "https://u:p@jira.example.test", reason: "has_credentials" },
  { value: "https://jira.example.test/?a=1", reason: "has_query" },
  { value: "https://jira.example.test/#x", reason: "has_fragment" },
  { value: "https://jira.example.test/rest/api/2", reason: "has_rest_path" },
];

type Playwright = PlaywrightWorkerArgs["playwright"];

// ---- Dựng trạng thái "Given" ----

/** Thay phiên trong context bằng phiên của `username`. */
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

async function createMember(harness: Harness, username: string, tools: Array<{ tool: string; projects?: string[] }>) {
  await harness.createAccount({ username, password: PASSWORD, role: "member" });
  await harness.setAccess(username, tools);
}
const WORKLOG_ONLY = [{ tool: TOOL }];
const TRANSLATOR_ONLY = [{ tool: "translator", projects: ["org:fake/1"] }];

/** Request context riêng mang cookie phiên admin `fake-user` (trình duyệt có thể đang là member). */
async function adminRequest(playwright: Playwright, harness: Harness, baseURL: string): Promise<APIRequestContext> {
  const s = await harness.createSession("fake-user");
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}

async function putJira(api: APIRequestContext, data: unknown): Promise<APIResponse> {
  return api.fetch(`${API}/admin/jira`, { method: "PUT", headers: { "content-type": "application/json" }, data });
}
async function postCheck(api: APIRequestContext, data: unknown): Promise<APIResponse> {
  return api.fetch(`${API}/admin/jira/check`, { method: "POST", headers: { "content-type": "application/json" }, data });
}
async function seedJiraUrl(api: APIRequestContext, baseUrl: string) {
  const res = await putJira(api, { baseUrl });
  expect(res.status(), "seed địa chỉ Jira").toBe(200);
}

/** Trang riêng (browser context riêng) đã đăng nhập bằng phiên của `username`. */
async function pageAs(browser: Browser, harness: Harness, baseURL: string, username: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const s = await harness.createSession(username);
  const ctx = await browser.newContext({ baseURL });
  await ctx.addCookies([{ name: s.cookieName, value: s.token, url: baseURL }]);
  return { ctx, page: await ctx.newPage() };
}

// ---- Tương tác như người dùng ----

async function openSettings(page: Page) {
  await page.goto(SETTINGS_URL);
  await expect(page.getByTestId("worklog-jira-settings-page")).toBeVisible(T10);
}
async function saveUrl(page: Page, value: string) {
  await page.getByTestId("worklog-jira-url-input").fill(value);
  await page.getByTestId("worklog-jira-save").click();
}
async function expectSaved(page: Page, url: string) {
  await expect(page.getByTestId("worklog-jira-state")).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("worklog-jira-state")).toHaveText(/Đã đặt/);
  await expect(page.getByTestId("worklog-jira-saved-url")).toHaveText(url, T10);
}
async function runCheck(page: Page): Promise<Locator> {
  await page.getByTestId("worklog-jira-check").click();
  const result = page.getByTestId("worklog-jira-check-result");
  await expect(result).toBeVisible(T10);
  return result;
}
const toolGroups = (page: Page) =>
  page.getByTestId("app-sidebar").locator("li[data-tool], li[data-nav-group]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool") ?? e.getAttribute("data-nav-group")));

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

// ---------------------------------------------------------------------------

test("AC-1 Admin thấy tool trong sidebar và mở trang tool khi chưa đặt địa chỉ Jira", async ({ page, harness: _harness }) => {
  await page.goto("/");
  const sidebar = page.getByTestId("app-sidebar");
  const group = sidebar.locator(`li[data-tool="${TOOL}"]`);
  await expect(group).toBeVisible(T10);
  await expect(group).toContainText("Worklog Assistant");
  await expect.poll(() => toolGroups(page), T10).toEqual(["translator", TOOL, "todo", "slack-catchup", "setup", "ops", "admin"]);
  await expect
    .poll(() => sidebar.locator('[data-testid^="nav-worklog-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10)
    .toEqual(["nav-worklog-day", "nav-worklog-calendar", "nav-worklog-home", "nav-worklog-rules", "nav-worklog-jira-settings"]);
  await expect(sidebar.getByTestId("nav-worklog-home")).toHaveText(/Kết nối Jira/);
  await expect(sidebar.getByTestId("nav-worklog-jira-settings")).toHaveText(/Cài đặt Jira/);

  await sidebar.getByTestId("nav-worklog-home").click();
  await expect(page).toHaveURL(/\/worklog-assistant$/, T10);
  const home = page.getByTestId("worklog-home");
  await expect(home).toHaveAttribute("data-state", "unset", T10);
  await expect(page.getByRole("heading", { level: 1, name: "Kết nối Jira" })).toBeVisible();
  await expect(page.getByTestId("nav-worklog-home")).toHaveAttribute("aria-current", "page");
  await expect(home).toContainText(LEAD);

  const unset = page.getByTestId("worklog-jira-unset");
  await expect(unset).toHaveAttribute("data-role", "admin");
  await expect(unset).toContainText(UNSET_TITLE);
  await expect(unset).toContainText(UNSET_ADMIN);
  await expect(page.getByTestId("worklog-jira-ready")).toHaveCount(0);
  const link = page.getByTestId("worklog-jira-settings-link");
  await expect(link).toHaveText(SETTINGS_LINK);
  await link.click();
  await expect(page).toHaveURL(/\/worklog-assistant\/admin$/, T10);
  await expect(page.getByTestId("worklog-jira-settings-page")).toBeVisible(T10);
  await expect(page.getByTestId("nav-worklog-jira-settings")).toHaveAttribute("aria-current", "page");

  // GATE 2: admin ở trạng thái đã đặt vẫn có link tới Cài đặt Jira.
  await seedJiraUrl(page.request, URL_A);
  await page.goto(HOME_URL);
  await expect(home).toHaveAttribute("data-state", "ready", T10);
  const ready = page.getByTestId("worklog-jira-ready");
  await expect(ready).toHaveAttribute("data-role", "admin");
  await expect(ready).toContainText(READY_TITLE);
  await expect(ready).toContainText(READY_BODY);
  await expect(page.getByTestId("worklog-jira-settings-link")).toHaveText(SETTINGS_LINK);
});

test("AC-2 Member được cấp tool thấy trang tool, không thấy mục cài đặt", async ({ page, context, baseURL, harness, playwright }) => {
  await createMember(harness, MAI, WORKLOG_ONLY);
  await actAs(harness, context, baseURL!, MAI);

  await page.goto(HOME_URL);
  const home = page.getByTestId("worklog-home");
  await expect(home).toHaveAttribute("data-state", "unset", T10);
  await expect.poll(() => toolGroups(page), T10).toEqual([TOOL, "setup"]);
  await expect(page.getByTestId("nav-worklog-home")).toBeVisible();
  await expect(page.getByTestId("nav-worklog-jira-settings")).toHaveCount(0);
  await expect(page.getByTestId("app-sidebar")).not.toContainText("Cài đặt Jira");
  await expect(page.getByTestId("app-sidebar")).not.toContainText("Issue Translator");

  const unset = page.getByTestId("worklog-jira-unset");
  await expect(unset).toHaveAttribute("data-role", "member");
  await expect(unset).toContainText(UNSET_TITLE);
  await expect(unset).toContainText(UNSET_MEMBER);
  await expect(page.getByTestId("worklog-jira-settings-link")).toHaveCount(0);
  await expect(page.locator(`a[href="${SETTINGS_URL}"]`)).toHaveCount(0);

  const admin = await adminRequest(playwright, harness, baseURL!);
  await seedJiraUrl(admin, URL_A);
  await admin.dispose();

  await page.reload();
  await expect(home).toHaveAttribute("data-state", "ready", T10);
  const ready = page.getByTestId("worklog-jira-ready");
  await expect(ready).toHaveAttribute("data-role", "member");
  await expect(ready).toContainText(READY_TITLE);
  await expect(ready).toContainText(READY_BODY);
  await expect(home).toContainText(LEAD);
  await expect(page.getByTestId("worklog-jira-settings-link")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(HOST);

  const setup = await page.request.get(`${API}/setup`);
  expect(setup.status()).toBe(200);
  const text = await setup.text();
  expect(JSON.parse(text)).toEqual({ jira: { configured: true } });
  expect(text).not.toContain(HOST);
});

test("AC-3 Member không được cấp tool bị chặn", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, AN, TRANSLATOR_ONLY);
  await actAs(harness, context, baseURL!, AN);

  await page.goto("/");
  await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
  await expect(page.getByTestId("nav-inbox")).toBeVisible(T10);
  await expect(page.locator(`li[data-tool="${TOOL}"]`)).toHaveCount(0);
  await expect(page.getByTestId("nav-worklog-home")).toHaveCount(0);

  await page.goto(HOME_URL);
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(noAccess).toHaveAttribute("data-reason", "tool");
  await expect(noAccess).toContainText("Bạn chưa được cấp quyền dùng Worklog Assistant.");
  await expect(page).toHaveURL(/\/worklog-assistant$/);
  await expect(page.getByTestId("worklog-home")).toHaveCount(0);

  const setup = await page.request.get(`${API}/setup`);
  expect(setup.status()).toBe(403);
  expect(await setup.json()).toEqual({ error: "forbidden" });
});

test("AC-4 Trang và API cài đặt Jira chỉ dành cho admin", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI, WORKLOG_ONLY);
  await actAs(harness, context, baseURL!, MAI);

  await page.goto(SETTINGS_URL);
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-reason", "admin");
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(page).toHaveURL(/\/worklog-assistant\/admin$/);
  await expect(page.getByTestId("worklog-jira-settings-page")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-url-input")).toHaveCount(0);

  const responses = [
    await page.request.get(`${API}/admin/jira`),
    await putJira(page.request, { baseUrl: URL_A }),
    await postCheck(page.request, { baseUrl: URL_A }),
    await postCheck(page.request, {}),
  ];
  for (const res of responses) {
    expect(res.status(), res.url()).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  }
  expect(await harness.jiraCalls()).toBe(0);
});

test("AC-5 Link mời cấp Worklog Assistant không kèm project", async ({ page, context, baseURL, harness }) => {
  await page.goto("/admin/invites");
  await expect(page.getByTestId("invite-form")).toBeVisible(T10);
  await expect
    .poll(() => page.getByTestId("invite-tool").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool"))), T10)
    .toEqual(["translator", TOOL, "todo"]);
  const translatorSet = page.locator('[data-testid="invite-tool"][data-tool="translator"]');
  const worklogSet = page.locator(`[data-testid="invite-tool"][data-tool="${TOOL}"]`);
  await expect(translatorSet.getByTestId("invite-project-option").filter({ hasText: TITLE_1 })).toBeVisible();
  await expect(worklogSet).toContainText("Worklog Assistant");
  await expect(worklogSet).toContainText("Tool này không chia theo project.");
  await expect(worklogSet.getByTestId("invite-project-option")).toHaveCount(0);
  const worklogOption = worklogSet.getByTestId("invite-tool-option");
  await expect(worklogOption).toHaveAttribute("data-tool", TOOL);
  const worklogBox = worklogOption.getByRole("checkbox", { name: "Cho dùng Worklog Assistant" });
  await expect(worklogBox).not.toBeChecked();
  await expect(page.getByTestId("invite-create")).toBeDisabled();

  // Chỉ chọn Worklog Assistant.
  await worklogBox.check();
  await expect(page.getByTestId("invite-create")).toBeEnabled();
  await page.getByTestId("invite-create").click();
  await expect(page.getByTestId("invite-created")).toBeVisible(T10);
  const url = await page.getByTestId("invite-created-url").inputValue();
  const path = new URL(url).pathname;
  expect(path).toMatch(/^\/invite\/[A-Za-z0-9_-]{43}$/);

  const firstRow = page.getByTestId("invite-row").first();
  await expect(firstRow.getByTestId("invite-row-tool")).toHaveCount(1, T10);
  await expect(firstRow.getByTestId("invite-row-tool")).toHaveAttribute("data-tool", TOOL);
  await expect(firstRow.getByTestId("invite-row-tool")).toHaveText("Worklog Assistant");

  // Người nhận mở link và tạo tài khoản.
  await context.clearCookies();
  await page.goto(path);
  await expect(page.getByTestId("invite-page")).toBeVisible(T10);
  await expect(page.getByTestId("invite-grants")).toContainText("Worklog Assistant", T10);
  await expect(page.locator(`[data-testid="invite-grant"][data-tool="${TOOL}"]`)).toHaveText("Worklog Assistant");
  await expect(page.locator('[data-testid="invite-grant"][data-tool="translator"]')).toHaveCount(0);
  await page.getByTestId("invite-username").fill("wl-user");
  await page.getByTestId("invite-password").fill(PASSWORD);
  await page.getByTestId("invite-password-confirm").fill(PASSWORD);
  await page.getByTestId("invite-submit").click();

  await expect(page.getByTestId("sidebar-user")).toContainText("wl-user", T10);
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expect(page.getByTestId("worklog-day")).toBeVisible(T10);
  await expect.poll(() => toolGroups(page), T10).toEqual([TOOL, "setup"]);
  await expect(page.getByTestId("no-access-page")).toHaveCount(0);

  // Admin chọn cả Worklog Assistant và một project translator.
  await actAs(harness, context, baseURL!, "fake-user");
  await page.goto("/admin/invites");
  await expect(page.getByTestId("invite-form")).toBeVisible(T10);
  await translatorSet.getByTestId("invite-project-option").filter({ hasText: TITLE_1 }).getByRole("checkbox").check();
  await worklogSet.getByTestId("invite-tool-option").getByRole("checkbox").check();
  await page.getByTestId("invite-create").click();
  await expect(page.getByTestId("invite-created")).toBeVisible(T10);
  const url2 = await page.getByTestId("invite-created-url").inputValue();

  const row2 = page.getByTestId("invite-row").first();
  await expect(row2.getByTestId("invite-row-tool")).toHaveCount(2, T10);
  const lines = await row2.getByTestId("invite-row-tool").evaluateAll((els) => els.map((e) => [e.getAttribute("data-tool"), e.textContent ?? ""]));
  expect(lines.map(([t]) => t).sort()).toEqual(["translator", TOOL]);
  expect(lines.find(([t]) => t === TOOL)?.[1]).toBe("Worklog Assistant");
  expect(lines.find(([t]) => t === "translator")?.[1]).toContain(TITLE_1);

  const list = await page.request.get("/api/admin/invites");
  expect(list.status()).toBe(200);
  const invites = (await list.json()).invites as Array<{ url: string | null; tools: Array<{ tool: string }> }>;
  const created = invites.find((i) => i.url === url2);
  expect(created, "link vừa tạo có trong danh sách").toBeTruthy();
  expect(created!.tools.map((t) => t.tool).sort()).toEqual(["translator", TOOL]);
});

test("AC-6 Màn Thành viên cấp và gỡ Worklog Assistant", async ({ page, harness, browser, baseURL }) => {
  await createMember(harness, AN, TRANSLATOR_ONLY);
  const an = await pageAs(browser, harness, baseURL!, AN);

  await page.goto("/admin/members");
  const r = page
    .getByTestId("member-row")
    .filter({ has: page.getByTestId("member-username").filter({ hasText: new RegExp(`^${AN}$`) }) });
  const accessLines = () => r.getByTestId("member-access").locator("p").allTextContents();
  await expect(r).toBeVisible(T10);

  await r.getByTestId("member-actions").click();
  await r.getByTestId("member-edit-access").click();
  const editor = r.getByTestId("member-access-editor");
  await expect(editor).toBeVisible(T10);
  await expect(editor.getByTestId("member-access-project-option").filter({ hasText: TITLE_1 }).getByRole("checkbox")).toBeChecked(T10);
  const option = editor.locator(`[data-testid="member-access-tool-option"][data-tool="${TOOL}"]`);
  await expect(option).toContainText("Cho dùng Worklog Assistant");
  await expect(option.getByRole("checkbox")).not.toBeChecked();
  await option.getByRole("checkbox").check();
  await r.getByTestId("member-access-save").click();

  await expect.poll(async () => (await accessLines()).length, T10).toBe(2);
  const granted = await accessLines();
  expect(granted).toContain("Worklog Assistant");
  expect(granted.filter((l) => l.includes(TITLE_1))).toHaveLength(1);

  await an.page.goto(HOME_URL);
  await expect(an.page.getByTestId("worklog-home")).toBeVisible(T10);

  await r.getByTestId("member-actions").click();
  await r.getByTestId("member-edit-access").click();
  await expect(option.getByRole("checkbox")).toBeChecked(T10);
  await option.getByRole("checkbox").uncheck();
  await r.getByTestId("member-access-save").click();

  await expect.poll(async () => (await accessLines()).length, T10).toBe(1);
  expect((await accessLines())[0]).toContain(TITLE_1);
  await expect(r.getByTestId("member-access")).not.toContainText("Worklog Assistant");

  await an.page.reload();
  const noAccess = an.page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(an.page.getByTestId("worklog-home")).toHaveCount(0);
  await an.ctx.close();
});

test("AC-7 Trang mặc định cho người không thấy translator", async ({ page, context, baseURL, harness }) => {
  await createMember(harness, MAI, WORKLOG_ONLY);
  await createMember(harness, AN, TRANSLATOR_ONLY);
  await createMember(harness, KHONG, []);
  await context.clearCookies();

  // Đăng nhập: về / rồi chuyển tiếp tới trang tool.
  await login(page, MAI, PASSWORD);
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expect(page.getByTestId("worklog-day")).toBeVisible(T10);
  await expect(page.getByTestId("no-access-page")).toHaveCount(0);

  // Mở thẳng /.
  await page.goto("/");
  await expect(page).toHaveURL(/\/worklog-assistant\/day$/, T10);
  await expect(page.getByTestId("worklog-day")).toBeVisible(T10);
  await expect(page.getByTestId("no-access-page")).toHaveCount(0);

  // Hành vi cũ giữ nguyên: member có translator vẫn ở Inbox.
  await actAs(harness, context, baseURL!, AN);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible(T10);
  await expect(page).toHaveURL(/\/$/);

  // Member không có tool nào vẫn thấy "Chưa có tool nào" ở /.
  await actAs(harness, context, baseURL!, KHONG);
  await page.goto("/");
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-reason", "no-tools");
  await expect(noAccess).toContainText("Chưa có tool nào");
  await expect(page).toHaveURL(/\/$/);
});

test("AC-8 Admin đặt địa chỉ Jira", async ({ page, harness }) => {
  await openSettings(page);
  await expect(page.getByRole("heading", { level: 1, name: "Cài đặt Jira" })).toBeVisible();
  const state = page.getByTestId("worklog-jira-state");
  await expect(state).toHaveAttribute("data-state", "not_set", T10);
  await expect(state).toHaveText(/Chưa đặt/);
  await expect(page.getByTestId("worklog-jira-saved-url")).toHaveCount(0);
  const input = page.getByTestId("worklog-jira-url-input");
  await expect(input).toHaveValue("");

  await saveUrl(page, `  ${URL_CTX}/  `);
  await expectSaved(page, URL_CTX);
  await expect(page.getByTestId("worklog-jira-saved-note")).toHaveText(SAVED_NOTE);
  await expect(input).toHaveValue(URL_CTX);
  await expect(page.getByTestId("worklog-jira-url-error")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-insecure")).toHaveCount(0);

  await page.reload();
  await expectSaved(page, URL_CTX);
  await expect(input).toHaveValue(URL_CTX, T10);
  expect(await harness.jiraCalls()).toBe(0);

  await saveUrl(page, URL_B);
  await expectSaved(page, URL_B);
  await page.reload();
  await expectSaved(page, URL_B);
  await expect(page.getByTestId("worklog-jira-saved-url")).not.toContainText(URL_CTX);
  const get = await page.request.get(`${API}/admin/jira`);
  expect(get.status()).toBe(200);
  expect(await get.json()).toEqual({ baseUrl: URL_B, insecure: false });
  expect(await harness.jiraCalls()).toBe(0);
});

test("AC-9 Địa chỉ Jira không hợp lệ bị từ chối, không lưu", async ({ page, harness }) => {
  await openSettings(page);
  await saveUrl(page, URL_A);
  await expectSaved(page, URL_A);

  const input = page.getByTestId("worklog-jira-url-input");
  const error = page.getByTestId("worklog-jira-url-error");
  for (const { value, reason } of INVALID_URLS) {
    await saveUrl(page, value);
    await expect(error, reason).toHaveAttribute("data-reason", reason, T10);
    await expect(error, reason).toHaveText(URL_ERRORS[reason]!);
    await expect(error, reason).toHaveAttribute("role", "alert");
    await expect(input, reason).toHaveAttribute("aria-invalid", "true");
    const id = await error.getAttribute("id");
    expect(id, "câu lỗi cần id để ô nhập trỏ aria-describedby").toBeTruthy();
    const escaped = (id ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await expect(input, reason).toHaveAttribute("aria-describedby", new RegExp(`(^|\\s)${escaped}(\\s|$)`));
    await expect(page.getByTestId("worklog-jira-saved-url"), reason).toHaveText(URL_A);
  }

  for (const { value, reason } of INVALID_URLS) {
    const res = await putJira(page.request, { baseUrl: value });
    expect(res.status(), reason).toBe(400);
    expect(await res.json(), reason).toEqual({ error: "invalid_jira_url", reason });
  }
  const get = await page.request.get(`${API}/admin/jira`);
  expect(await get.json()).toEqual({ baseUrl: URL_A, insecure: false });
  await page.reload();
  await expectSaved(page, URL_A);
  expect(await harness.jiraCalls()).toBe(0);
});

test("AC-10 Địa chỉ http được nhận kèm cảnh báo", async ({ page, harness: _harness }) => {
  await openSettings(page);
  await saveUrl(page, URL_HTTP);
  await expectSaved(page, URL_HTTP);
  const insecure = page.getByTestId("worklog-jira-insecure");
  await expect(insecure).toBeVisible(T10);
  await expect(insecure).toContainText(INSECURE_TITLE);
  await expect(insecure).toContainText(INSECURE_BODY);

  // Cảnh báo đi theo địa chỉ đã lưu, không theo ô đang gõ (GATE 2).
  await page.getByTestId("worklog-jira-url-input").fill(URL_A);
  await expect(insecure).toBeVisible();
  await page.reload();
  await expect(insecure).toBeVisible(T10);

  await saveUrl(page, URL_A);
  await expectSaved(page, URL_A);
  await expect(insecure).toHaveCount(0, T10);
  await page.reload();
  await expectSaved(page, URL_A);
  await expect(insecure).toHaveCount(0);
});

test("AC-11 Kiểm tra máy chủ Jira thành công", async ({ page, harness }) => {
  await harness.setJiraServer({ serverInfo: { version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" } });
  await openSettings(page);
  await saveUrl(page, URL_A);
  await expectSaved(page, URL_A);
  expect(await harness.jiraCalls()).toBe(0);

  // Kiểm tra địa chỉ đang gõ, khác địa chỉ đã lưu.
  await page.getByTestId("worklog-jira-url-input").fill(`${URL_B}/`);
  const result = await runCheck(page);
  await expect(result).toHaveAttribute("data-kind", "ok", T10);
  await expect(result).toHaveAttribute("data-pat", "supported");
  await expect(result).toHaveAttribute("role", "status");
  await expect(result).toContainText("Kết nối được Jira 9.12.0");
  await expect(result).toContainText("Phiên bản này hỗ trợ Personal Access Token: mọi người kết nối Jira bằng token cá nhân được.");
  await expect(result).toContainText(UNSAVED_LINE);
  await expect(result).toContainText(CHECKED_AT);
  expect(await result.innerText()).toMatch(/Địa chỉ vừa kiểm tra chưa được lưu\.\s*Kiểm tra lúc \d{2}:\d{2}\./);
  expect(await harness.jiraCalls()).toBe(1);
  await expect(page.getByTestId("worklog-jira-saved-url")).toHaveText(URL_A);

  await page.reload();
  await expectSaved(page, URL_A);
  await expect(page.getByTestId("worklog-jira-url-input")).toHaveValue(URL_A, T10);

  // Địa chỉ trong ô trùng địa chỉ đã lưu: không có dòng "chưa được lưu".
  const again = await runCheck(page);
  await expect(again).toHaveAttribute("data-kind", "ok", T10);
  await expect(again).toContainText(CHECKED_AT);
  await expect(again).not.toContainText(UNSAVED_LINE);
  expect(await harness.jiraCalls()).toBe(2);
  const get = await page.request.get(`${API}/admin/jira`);
  expect(await get.json()).toEqual({ baseUrl: URL_A, insecure: false });
});

test("AC-12 Phiên bản không hỗ trợ PAT, Jira Cloud", async ({ page, harness }) => {
  await openSettings(page);
  await saveUrl(page, URL_A);
  await expectSaved(page, URL_A);

  await harness.setJiraServer({ serverInfo: { version: "8.13.5", versionNumbers: [8, 13, 5], deploymentType: "Server" } });
  const result = await runCheck(page);
  await expect(result).toHaveAttribute("data-kind", "ok", T10);
  await expect(result).toHaveAttribute("data-pat", "unsupported", T10);
  await expect(result).toHaveAttribute("role", "status");
  await expect(result).toContainText("Jira 8.13.5 chưa có Personal Access Token");
  await expect(result).toContainText(
    "Worklog Assistant đăng nhập Jira bằng Personal Access Token, cần Jira 8.14 trở lên. Hỏi người quản trị Jira về việc nâng cấp.",
  );
  await expect(result).toContainText(CHECKED_AT);

  await harness.setJiraServer({ serverInfo: { version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" } });
  await page.getByTestId("worklog-jira-check").click();
  await expect(result).toHaveAttribute("data-pat", "cloud", T10);
  await expect(result).toHaveAttribute("data-kind", "ok");
  await expect(result).toHaveAttribute("role", "status");
  await expect(result).toContainText("Kết nối được Jira Cloud");
  await expect(result).toContainText(
    "Mọi người kết nối bằng email tài khoản Atlassian và API token của chính mình. Ô Loại Jira đã được chọn sẵn là Jira Cloud.",
  );
  expect(await harness.jiraCalls()).toBe(2);
});

const FAILURES: Array<{
  name: string;
  script: JiraServerScript;
  kind: string;
  role: "status" | "alert";
  attr?: ["data-status" | "data-reason", string];
  title: string;
  body: string;
}> = [
  {
    name: "auth_required (403)",
    script: { status: 403 },
    kind: "auth_required",
    role: "status",
    title: "Máy chủ trả lời nhưng cần đăng nhập",
    body: "Jira này không cho xem phiên bản khi chưa đăng nhập. Đây không phải lỗi: phiên bản sẽ được kiểm lại khi có token cá nhân.",
  },
  {
    name: "redirect (302)",
    script: { redirect: 302 },
    kind: "redirect",
    role: "alert",
    title: "Địa chỉ chuyển hướng sang trang khác",
    body: "Thường do thiếu đường dẫn ngữ cảnh (vd. /jira), nhầm http với https, hoặc bị chuyển sang trang đăng nhập. Mở Jira trong trình duyệt rồi chép lại địa chỉ gốc.",
  },
  {
    name: "http 404",
    script: { status: 404 },
    kind: "http",
    role: "alert",
    attr: ["data-status", "404"],
    title: "Không tìm thấy API của Jira (404)",
    body: "Địa chỉ có thể thiếu hoặc thừa đường dẫn ngữ cảnh (vd. /jira). Mở Jira trong trình duyệt, chép phần địa chỉ đứng trước /secure/ hoặc /browse/.",
  },
  {
    name: "not_jira",
    script: { notJira: true },
    kind: "not_jira",
    role: "alert",
    title: "Địa chỉ này không phải Jira",
    body: "Có phản hồi nhưng không đúng dạng của Jira Server/Data Center, có thể là proxy hoặc một trang khác. Kiểm tra lại địa chỉ.",
  },
  {
    name: "unreachable/timeout",
    script: { unreachable: "timeout" },
    kind: "unreachable",
    role: "alert",
    attr: ["data-reason", "timeout"],
    title: "Không kết nối được tới Jira",
    body: "Quá 10 giây không có phản hồi. Kiểm tra máy chạy app vào được mạng nội bộ (VPN) rồi thử lại.",
  },
  {
    name: "unreachable/tls",
    script: { unreachable: "tls" },
    kind: "unreachable",
    role: "alert",
    attr: ["data-reason", "tls"],
    title: "Không kết nối được tới Jira",
    body: "Chứng chỉ TLS không được tin cậy (thường do CA nội bộ của công ty) hoặc không khớp tên máy. Cấu hình CA cho app bằng NODE_EXTRA_CA_CERTS, khởi động lại app rồi thử lại.",
  },
];
for (const f of FAILURES) {
  test(`AC-13 Kiểm tra thất bại được phân loại: ${f.name}`, async ({ page, harness }) => {
    await openSettings(page);
    await saveUrl(page, URL_CTX);
    await expectSaved(page, URL_CTX);
    await harness.setJiraServer(f.script);

    const result = await runCheck(page);
    await expect(result).toHaveAttribute("data-kind", f.kind, T10);
    await expect(result).toHaveAttribute("role", f.role);
    if (f.attr) await expect(result).toHaveAttribute(f.attr[0], f.attr[1]);
    await expect(result).not.toHaveAttribute("data-pat");
    await expect(result).toContainText(f.title);
    await expect(result).toContainText(f.body);
    await expect(result).toContainText(CHECKED_AT);
    const text = await result.innerText();
    for (const s of [HOST, URL_CTX, "jira.example"]) expect(text, `kết quả chứa ${s}`).not.toContain(s);
    expect(await harness.jiraCalls()).toBe(1);
    await expect(page.getByTestId("worklog-jira-saved-url")).toHaveText(URL_CTX);
  });
}

test("AC-14 Nút Kiểm tra dùng ô nhập, không cần lưu trước", async ({ page, harness }) => {
  await openSettings(page);
  await expect(page.getByTestId("worklog-jira-state")).toHaveAttribute("data-state", "not_set", T10);
  const input = page.getByTestId("worklog-jira-url-input");
  const check = page.getByTestId("worklog-jira-check");
  await expect(input).toHaveValue("");
  await expect(check).toBeDisabled();
  await input.fill("   ");
  await expect(check).toBeDisabled();

  await input.fill("jira.example.test");
  await expect(check).toBeEnabled();
  await check.click();
  const error = page.getByTestId("worklog-jira-url-error");
  await expect(error).toHaveAttribute("data-reason", "not_absolute", T10);
  await expect(error).toHaveText(URL_ERRORS.not_absolute!);
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByTestId("worklog-jira-check-result")).toHaveCount(0);
  expect(await harness.jiraCalls()).toBe(0);
  await expect(page.getByTestId("worklog-jira-state")).toHaveAttribute("data-state", "not_set");

  const res = await postCheck(page.request, {});
  expect(res.status()).toBe(409);
  expect(await res.json()).toEqual({ error: "jira_url_not_set" });
  expect(await harness.jiraCalls()).toBe(0);
});

test("AC-18 Harness reset", async ({ page, harness }) => {
  await openSettings(page);
  await saveUrl(page, URL_A);
  await expectSaved(page, URL_A);
  await harness.setJiraServer({ status: 500 });
  const failed = await runCheck(page);
  await expect(failed).toHaveAttribute("data-kind", "http", T10);
  await expect(failed).toHaveAttribute("data-status", "500");
  await expect(failed).toContainText("Máy chủ trả lỗi (HTTP 500)");
  expect(await harness.jiraCalls()).toBe(1);

  await harness.reset();
  expect(await harness.jiraCalls()).toBe(0);
  await openSettings(page);
  await expect(page.getByTestId("worklog-jira-state")).toHaveAttribute("data-state", "not_set", T10);
  await expect(page.getByTestId("worklog-jira-saved-url")).toHaveCount(0);
  await expect(page.getByTestId("worklog-jira-url-input")).toHaveValue("");

  // Kịch bản về mặc định: serverInfo 9.12.0, hỗ trợ PAT.
  await page.getByTestId("worklog-jira-url-input").fill(URL_A);
  const ok = await runCheck(page);
  await expect(ok).toHaveAttribute("data-kind", "ok", T10);
  await expect(ok).toHaveAttribute("data-pat", "supported");
  await expect(ok).toContainText("Kết nối được Jira 9.12.0");
  expect(await harness.jiraCalls()).toBe(1);
});
