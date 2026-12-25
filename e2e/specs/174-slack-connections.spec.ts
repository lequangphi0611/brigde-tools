// @story: 174
import { test, expect, type Harness, type SlackFailureScript } from "../support/harness";
import type { APIResponse, BrowserContext, Page, Request, Route } from "@playwright/test";

const T0 = "2026-12-10T01:23:00.000Z";
const T0_LOCAL = "10/12/2026 08:23"; // giờ Việt Nam
const T1 = "2026-12-10T02:45:00.000Z";
const T1_LOCAL = "10/12/2026 09:45";
const T10 = { timeout: 10_000 };

const TOOL = "slack-catchup";
const PAGE_URL = "/slack-catchup/connections";
const API = "/api/slack-catchup";
const CONNECTIONS = `${API}/connections`;
const PASSWORD = "mat-khau-thanh-vien-1";
const LAN_CLIENT = "192.168.1.20";

const ORG = "tencongty.enterprise.slack.com";
const WS_A = { name: "Dự án A", host: "duan-a.slack.com" };
const WS_B = { name: "Dự án B", host: "duan-b.slack.com" };
/** Token giả của hai workspace trong `FAKE_SLACK_WORKSPACES`; không phải token thật. */
const TOKEN_A = "xoxp-fake-workspace-a-0000000000000000AAAA";
const TOKEN_B = "xoxp-fake-workspace-b-0000000000000000BBBB";
/** Đúng dạng nhưng Slack giả không biết → `invalid_auth`. */
const TOKEN_UNKNOWN = "xoxp-fake-khong-ton-tai-00000000000000ZZZZ";
const HINT_A = "…AAAA";
const HINT_B = "…BBBB";

const READ_SCOPES = ["channels:read", "groups:read", "channels:history", "groups:history", "users:read"];
const URL_A = "https://duan-a.slack.com/";

const MANIFEST = `display_information:
  name: Catchup Read Only
oauth_config:
  scopes:
    user:
      - channels:read
      - groups:read
      - channels:history
      - groups:history
      - users:read`;

// ---- Copy (mục "UI (174f)") -------------------------------------------------

const LEAD =
  "Dán token Slack chỉ đọc của bạn cho từng workspace cần đọc. Đây là kết nối của riêng bạn: người khác dùng app không thấy và không dùng được token này trong app.";
const HTTP_LINE =
  "App chạy qua HTTP nên token gửi qua mạng LAN không được mã hoá trên đường đi. Token được mã hoá khi lưu, sau đó trang chỉ hiện 4 ký tự cuối. Bridge Tools phải mở được token để đọc Slack, nên người kiểm soát máy chạy app vẫn lấy được token.";
const EMPTY_TITLE = "Chưa có workspace nào được phép";
const EMPTY_BODY =
  "Admin cần thêm workspace vào danh sách trước, sau đó bạn mới dán được token ở đây. Khi quay lại trang này, danh sách tự cập nhật.";
const goneText = (name: string) =>
  `Workspace “${name}” không còn trong danh sách được phép. Nếu bạn từng tạo token cho workspace này, hãy thu hồi token trên Slack.`;

const HINT_NEW = "Dán token bắt đầu bằng xoxp-. Bridge Tools hỏi Slack một lần để kiểm tra, đạt thì mới lưu.";
const HINT_REPLACE = "Bridge Tools kiểm tra token mới với Slack trước. Token đang lưu chỉ bị thay khi token mới đạt.";

const CLOSE_NEW = "Chưa lưu token.";
const CLOSE_CONNECTED = "Token đang lưu vẫn giữ nguyên.";
const CLOSE_REENTRY = "Chưa lưu token mới.";

const E_NOT_USER =
  "Đây không phải user token. Cần token bắt đầu bằng xoxp-; token bắt đầu bằng xoxb- là của bot. Sao chép lại User OAuth Token ở trang app Slack.";
const E_INVALID =
  "Token không đúng dạng, có thể sao chép thiếu hoặc dính ký tự lạ. Sao chép lại trọn token bắt đầu bằng xoxp- rồi dán lại.";
const E_STORE = "Bridge Tools chưa cất được token trên máy chạy app. Thử lại sau ít phút; vẫn lỗi thì báo admin.";
const E_SAVE_FAILED = "Không lưu được token. Thử lại; vẫn lỗi thì báo admin.";
const E_CHECK_FAILED = "Không kiểm tra được token. Thử lại; vẫn lỗi thì báo admin.";
const E_DELETE_FAILED = "Không xoá được token. Thử lại; vẫn lỗi thì báo admin.";
const GONE_ELSEWHERE = "Token đã được xoá ở nơi khác. Dán token để kết nối lại.";
const CHECK_OK = "Slack vẫn nhận token này: đúng workspace, đủ quyền và chỉ đọc.";
const KEPT_CONNECTED = "Kết nối giữ nguyên.";
const KEPT_REENTRY = "Trạng thái vẫn là “Cần nhập lại”.";

// ---- Dựng dữ liệu (mọi lời gọi đều phải 2xx) --------------------------------

const JSON_HEADERS = { "content-type": "application/json" };

async function ok(res: APIResponse, what: string) {
  expect(res.status(), `${what}: ${await res.text()}`).toBe(200);
}
async function setDomain(page: Page, domain = ORG) {
  await ok(await page.request.fetch(`${API}/admin/domain`, { method: "PUT", headers: JSON_HEADERS, data: { domain } }), "đặt domain");
}
async function addWorkspace(page: Page, ws: { name: string; host: string }): Promise<number> {
  const res = await page.request.fetch(`${API}/admin/workspaces`, { method: "POST", headers: JSON_HEADERS, data: ws });
  await ok(res, `thêm workspace ${ws.host}`);
  const view = (await res.json()) as { workspaces: Array<{ id: number; host: string }> };
  return view.workspaces.find((w) => w.host === ws.host)!.id;
}
async function removeWorkspace(page: Page, id: number) {
  await ok(await page.request.fetch(`${API}/admin/workspaces/${id}`, { method: "DELETE", headers: JSON_HEADERS, data: {} }), "xoá workspace");
}
async function connectSlack(page: Page, id: number, token: string) {
  await ok(await page.request.fetch(`${CONNECTIONS}/${id}`, { method: "PUT", headers: JSON_HEADERS, data: { token } }), "kết nối Slack");
}
async function checkSlack(page: Page, id: number) {
  await ok(await page.request.fetch(`${CONNECTIONS}/${id}/check`, { method: "POST", headers: JSON_HEADERS, data: {} }), "kiểm tra token");
}
async function deleteSlack(page: Page, id: number) {
  await ok(await page.request.fetch(`${CONNECTIONS}/${id}`, { method: "DELETE", headers: JSON_HEADERS, data: {} }), "xoá token");
}
/** Domain tổ chức + hai workspace giả. */
async function seedTwo(page: Page) {
  await setDomain(page);
  const a = await addWorkspace(page, WS_A);
  const b = await addWorkspace(page, WS_B);
  return { a, b };
}
/** Như `seedTwo`, A đã kết nối lúc T0. */
async function seedConnectedA(page: Page, harness: Harness) {
  await harness.setClock(T0);
  const ids = await seedTwo(page);
  await connectSlack(page, ids.a, TOKEN_A);
  return ids;
}

type Reentry = "slack_rejected" | "scope_changed" | "workspace_changed" | "secret_unreadable";
/** Đưa kết nối đã có của A sang cần nhập lại; Slack giả trả lại bình thường sau đó trừ khi `restore` chưa được gọi. */
async function makeReentry(page: Page, harness: Harness, id: number, reason: Reentry) {
  if (reason === "secret_unreadable") return harness.setAiMasterKey("lost");
  if (reason === "slack_rejected") await harness.failSlack([{ kind: "slack_error", code: "token_revoked" }]);
  if (reason === "scope_changed") await harness.setSlackWorkspace(TOKEN_A, { scopes: [...READ_SCOPES, "chat:write"] });
  if (reason === "workspace_changed") await harness.setSlackWorkspace(TOKEN_A, { url: "https://ngoai.slack.com/" });
  await checkSlack(page, id);
}
/** Slack giả của workspace A về như ban đầu. */
const restoreSlackA = (harness: Harness) => harness.setSlackWorkspace(TOKEN_A, { scopes: READ_SCOPES, url: URL_A });

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---- Tương tác như người dùng -----------------------------------------------

const root = (page: Page) => page.getByTestId("catchup-connections-page");
const cards = (page: Page) => page.getByTestId("catchup-connection");
const card = (page: Page, id: number) => page.locator(`[data-testid="catchup-connection"][data-workspace-id="${id}"]`);

async function openPage(page: Page) {
  await page.goto(PAGE_URL);
  await expect(root(page)).toBeVisible(T10);
  await expect(page.getByTestId("catchup-connections")).toBeVisible(T10);
}

function parts(page: Page, id: number) {
  const c = card(page, id);
  const t = (testid: string) => c.getByTestId(testid);
  return {
    card: c,
    title: c.getByRole("heading", { level: 3 }),
    state: t("catchup-connection-state"),
    token: t("catchup-connection-token"),
    savedAt: t("catchup-connection-saved-at"),
    checkedAt: t("catchup-connection-checked-at"),
    reentry: t("catchup-connection-reentry"),
    check: t("catchup-connection-check"),
    replace: t("catchup-connection-replace"),
    remove: t("catchup-connection-delete"),
    result: t("catchup-connection-check-result"),
    savedNote: t("catchup-connection-saved-note"),
    deleted: t("catchup-connection-deleted"),
    form: t("catchup-connection-form"),
    input: t("catchup-connection-token-input"),
    save: t("catchup-connection-save"),
    cancel: t("catchup-connection-replace-cancel"),
    error: t("catchup-connection-error"),
  };
}

async function save(page: Page, id: number, token: string) {
  const p = parts(page, id);
  await p.input.fill(token);
  await p.save.click();
}
async function expectState(page: Page, id: number, state: "not_connected" | "connected" | "needs_reentry", reason?: Reentry) {
  const label = { not_connected: "Chưa kết nối", connected: "Đã kết nối", needs_reentry: "Cần nhập lại" }[state];
  const p = parts(page, id);
  await expect(p.card).toHaveAttribute("data-state", state, T10);
  await expect(p.state).toHaveAttribute("data-state", state);
  await expect(p.state).toHaveText(label);
  if (reason) await expect(p.card).toHaveAttribute("data-reason", reason);
}
async function expectSaveError(page: Page, id: number, code: string, message: string) {
  const p = parts(page, id);
  await expect(p.error).toHaveAttribute("data-error", code, T10);
  await expect(p.error).toHaveText(message);
  await expect(p.error).toHaveAttribute("role", "alert");
}

/** Ghi mọi request của trang tới API của tool. */
function watchRequests(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith(`${API}/`)) seen.push(r);
  });
  return seen;
}
const writes = (seen: Request[]) => seen.filter((r) => r.method() !== "GET").map((r) => `${r.method()} ${new URL(r.url()).pathname}`);

/** Giữ mọi request khớp `path` + `method` tới khi gọi `release`, rồi cho đi tiếp. */
async function hold(page: Page, path: string, method: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let count = 0;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) return route.fallback();
      count += 1;
      await gate;
      await route.continue();
    },
  );
  return { release, count: () => count };
}
/** Làm request khớp `path` + `method` lỗi; trả hàm gỡ. */
async function breakApi(page: Page, path: string, method: string, how: "network" | { status: number; error: string }) {
  const matches = (url: URL) => url.pathname === path;
  const handler = async (route: Route) => {
    if (route.request().method() !== method) return route.fallback();
    if (how === "network") return route.abort("failed");
    return route.fulfill({ status: how.status, contentType: "application/json", body: JSON.stringify({ error: how.error }) });
  };
  await page.route(matches, handler);
  return () => page.unroute(matches, handler);
}

// ---- AC-9: dán token từ máy khác (API) --------------------------------------

test("AC-9 Dán token từ máy khác: lưu, xem, kiểm tra, xoá như trên máy chạy app", async ({ page, harness }) => {
  const { a } = await seedTwo(page);
  await harness.setClientAddress(LAN_CLIENT);

  await connectSlack(page, a, TOKEN_A);
  const view = await page.request.get(CONNECTIONS);
  await ok(view, "xem kết nối");
  const body = (await view.json()) as { connections: Array<{ workspaceId: number; state: string; tokenHint?: string }> };
  expect(body.connections.find((c) => c.workspaceId === a)).toMatchObject({ state: "connected", tokenHint: HINT_A });
  expect(body).not.toHaveProperty("canConnectHere");
  await checkSlack(page, a);
  await deleteSlack(page, a);
  expect(await harness.slackAuthTests()).toBe(2);
});

test("AC-9 Host không khai, chưa đăng nhập, thiếu Content-Type JSON: không gọi Slack, không ghi gì", async ({ page, request, harness }) => {
  const { a } = await seedTwo(page);
  await harness.setClientAddress(LAN_CLIENT);
  const url = `${CONNECTIONS}/${a}`;
  const data = JSON.stringify({ token: TOKEN_A });

  const badHost = await page.request.put(url, { headers: { ...JSON_HEADERS, host: "khong-khai.test" }, data });
  expect(badHost.status()).toBe(403);
  expect(await badHost.json()).toMatchObject({ error: "forbidden_host" });
  expect((await request.put(url, { headers: JSON_HEADERS, data })).status()).toBe(401);
  expect((await page.request.put(url, { headers: { "content-type": "text/plain" }, data })).status()).toBe(415);

  expect(await harness.slackAuthTests()).toBe(0);
  const view = (await (await page.request.get(CONNECTIONS)).json()) as { connections: Array<{ workspaceId: number; state: string }> };
  expect(view.connections.find((c) => c.workspaceId === a)?.state).toBe("not_connected");

  // Đối chứng: cùng request, cùng địa chỉ, đủ host, phiên và Content-Type thì lưu được.
  await connectSlack(page, a, TOKEN_A);
  expect(await harness.slackAuthTests()).toBe(1);
});

// ---- Shell và quyền ---------------------------------------------------------

test("AC-14 Vào màn từ shell", async ({ page, harness: _harness }) => {
  await page.goto("/");
  const group = page.getByTestId("app-sidebar").locator(`li[data-tool="${TOOL}"]`);
  await expect(group).toBeVisible(T10);
  await expect
    .poll(() => page.getByTestId("app-sidebar").locator('[data-testid^="nav-catchup-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10)
    .toEqual(["nav-catchup-channels", "nav-catchup-memos", "nav-catchup-connections", "nav-catchup-settings"]);

  const nav = page.getByTestId("app-sidebar").getByTestId("nav-catchup-connections");
  await expect(nav).toHaveText(/Kết nối Slack/);
  await nav.click();
  await expect(page).toHaveURL(/\/slack-catchup\/connections$/, T10);
  await expect(nav).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-catchup-settings")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "Kết nối Slack" })).toBeVisible(T10);
  await expect(root(page)).toContainText(LEAD);
});

const MEMBERS = [
  { title: "được cấp tool khác", username: "an", tools: [{ tool: "translator", projects: ["org:fake/1"] }], reason: "tool" },
  { title: "không được cấp tool nào", username: "khong-tool", tools: [], reason: "no-tools" },
];
for (const m of MEMBERS) {
  test(`AC-15 Member hiện chưa dùng được: ${m.title}`, async ({ page, context, baseURL, harness }) => {
    await harness.createAccount({ username: m.username, password: PASSWORD, role: "member" });
    await harness.setAccess(m.username, m.tools);
    await actAs(harness, context, baseURL!, m.username);
    const seen = watchRequests(page);

    await page.goto("/");
    await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
    await expect(page.locator(`li[data-tool="${TOOL}"]`)).toHaveCount(0);
    await expect(page.getByTestId("nav-catchup-connections")).toHaveCount(0);

    await page.goto(PAGE_URL);
    const noAccess = page.getByTestId("no-access-page");
    await expect(noAccess).toBeVisible(T10);
    await expect(noAccess).toHaveAttribute("data-tool", TOOL);
    await expect(noAccess).toHaveAttribute("data-reason", m.reason);
    await expect(page).toHaveURL(/\/slack-catchup\/connections$/);
    await expect(root(page)).toHaveCount(0);
    expect(seen.map((r) => r.url())).toEqual([]);
  });
}

// ---- Xem ---------------------------------------------------------------------

test("AC-16 Xem kết nối của tôi", async ({ page, context, baseURL, harness }) => {
  await harness.setClock(T0);
  await setDomain(page);
  // Thêm B trước A để thứ tự thêm khác thứ tự tên.
  const b = await addWorkspace(page, WS_B);
  const a = await addWorkspace(page, WS_A);
  await harness.createAccount({ username: "admin-hai", password: PASSWORD, role: "admin" });
  await actAs(harness, context, baseURL!, "admin-hai");
  await connectSlack(page, b, TOKEN_B);
  await actAs(harness, context, baseURL!, "fake-user");
  await connectSlack(page, a, TOKEN_A);
  const calls = await harness.slackAuthTests();

  await openPage(page);
  await expect(page.getByRole("heading", { level: 2, name: "Workspace", exact: true })).toBeVisible();
  await expect(page.getByTestId("catchup-connection-list")).toBeVisible();
  await expect(page.getByTestId("catchup-connection-name")).toHaveText([WS_B.name, WS_A.name]);
  await expect(page.getByTestId("catchup-connection-host")).toHaveText([WS_B.host, WS_A.host]);

  await expectState(page, a, "connected");
  const pa = parts(page, a);
  for (const label of ["Token", "Lưu lúc", "Kiểm gần nhất"]) await expect(pa.card).toContainText(label);
  await expect(pa.token).toContainText(HINT_A);
  await expect(pa.savedAt).toContainText(T0_LOCAL);
  await expect(pa.checkedAt).toContainText(T0_LOCAL);
  await expect(pa.form).toHaveCount(0);
  await expect(pa.check).toHaveText("Kiểm tra lại");
  await expect(pa.replace).toHaveText("Thay token");
  await expect(pa.remove).toHaveText("Xoá token");
  await expect(pa.card.getByRole("button", { name: `Kiểm tra lại token của workspace ${WS_A.name}`, exact: true })).toBeVisible();
  await expect(pa.card.getByRole("button", { name: `Thay token của workspace ${WS_A.name}`, exact: true })).toBeVisible();
  await expect(pa.card.getByRole("button", { name: `Xoá token của workspace ${WS_A.name}`, exact: true })).toBeVisible();

  await expectState(page, b, "not_connected");
  const pb = parts(page, b);
  await expect(pb.token).toHaveCount(0);
  await expect(pb.card).not.toContainText(HINT_B);
  await expect(pb.check).toHaveCount(0);
  await expect(pb.remove).toHaveCount(0);

  await page.reload();
  await expectState(page, a, "connected");
  expect(await harness.slackAuthTests()).toBe(calls);
});

test("AC-17 Chưa có workspace nào", async ({ page, harness }) => {
  await page.goto(PAGE_URL);
  const empty = page.getByTestId("catchup-connections-empty");
  await expect(empty).toBeVisible(T10);
  await expect(empty).toContainText(EMPTY_TITLE);
  await expect(empty).toContainText(EMPTY_BODY);
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByTestId("catchup-connection-token-input")).toHaveCount(0);
  await expect(root(page).locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByTestId("catchup-guide-create")).not.toHaveAttribute("open");
  await expect(page.getByTestId("catchup-guide-revoke")).not.toHaveAttribute("open");
  expect(await harness.slackAuthTests()).toBe(0);

  const link = page.getByTestId("catchup-connections-settings-link");
  await expect(link).toHaveText("Mở Cài đặt Slack");
  await link.click();
  await expect(page).toHaveURL(/\/slack-catchup\/admin$/, T10);
});

// ---- Lưu lần đầu ------------------------------------------------------------

test("AC-18 Lưu token lần đầu", async ({ page, harness }) => {
  await harness.setClock(T0);
  const { a, b } = await seedTwo(page);
  await openPage(page);

  const p = parts(page, a);
  await expectState(page, a, "not_connected");
  await expect(p.form).toHaveAttribute("data-mode", "new");
  await expect(p.card.getByLabel(`Token của workspace ${WS_A.name}`, { exact: true })).toBeVisible();
  await expect(p.input).toHaveAttribute("type", "password");
  await expect(p.input).toHaveAttribute("autocomplete", "off");
  await expect(p.card).toContainText(HINT_NEW);
  await expect(p.save).toHaveText("Kiểm tra và lưu");
  await expect(p.save).toBeDisabled();

  await save(page, a, TOKEN_A);
  await expectState(page, a, "connected");
  await expect(p.savedNote).toHaveText(`Đã kết nối “${WS_A.name}”.`);
  await expect(p.token).toContainText(HINT_A);
  await expect(p.savedAt).toContainText(T0_LOCAL);
  await expect(p.title).toBeFocused();
  await expect(p.input).toHaveCount(0);
  await expectState(page, b, "not_connected");
  await expect(parts(page, b).input).toHaveValue("");
  expect(await harness.slackAuthTests()).toBe(1);

  await page.reload();
  await expectState(page, a, "connected");
  await expect(p.token).toContainText(HINT_A);
  await expectState(page, b, "not_connected");
});

// ---- Token sai dạng ---------------------------------------------------------

const BAD_SHAPES = [
  { token: "xoxb-1234567890-token-cua-bot", code: "token_not_user", message: E_NOT_USER },
  { token: "xoxp-ngan", code: "token_invalid", message: E_INVALID },
];
for (const bad of BAD_SHAPES) {
  test(`AC-19 Token sai dạng: ${bad.code}`, async ({ page, harness }) => {
    const { a, b } = await seedTwo(page);
    await openPage(page);
    const p = parts(page, a);

    await save(page, a, bad.token);
    await expectSaveError(page, a, bad.code, `${bad.message} ${CLOSE_NEW}`);
    await expect(p.input).toHaveValue(bad.token);
    await expect(p.input).toHaveAttribute("aria-invalid", "true");
    await expect(p.input).toBeFocused();
    await expectState(page, a, "not_connected");
    await expect(parts(page, b).error).toHaveCount(0);
    expect(await harness.slackAuthTests()).toBe(0);

    await save(page, a, TOKEN_A);
    await expectState(page, a, "connected");
    await expect(p.error).toHaveCount(0);
  });
}

// ---- Kiểm với Slack không đạt ------------------------------------------------

interface SaveFailure {
  title: string;
  reason: string;
  /** Lỗi ở chính token: ô bị đánh dấu `aria-invalid`. */
  invalid: boolean;
  token?: string;
  message: string;
  arrange?: (harness: Harness, page: Page, ids: { a: number; b: number }) => Promise<unknown>;
}
const fail = (failure: SlackFailureScript) => (harness: Harness) => harness.failSlack([failure]);
const amendA = (changes: Parameters<Harness["setSlackWorkspace"]>[1]) => (harness: Harness) => harness.setSlackWorkspace(TOKEN_A, changes);

const SAVE_FAILURES: SaveFailure[] = [
  {
    title: "token_rejected",
    reason: "token_rejected",
    invalid: true,
    token: TOKEN_UNKNOWN,
    message:
      "Slack không nhận token này: token sai, đã bị thu hồi, hoặc app Slack đã bị gỡ. Sao chép lại token; vẫn không được thì cài lại app Slack để lấy token mới.",
  },
  {
    title: "scope_extra",
    reason: "scope_extra",
    invalid: true,
    arrange: amendA({ scopes: [...READ_SCOPES, "chat:write", "files:read"] }),
    message:
      "Token có quyền ngoài danh sách chỉ đọc: chat:write, files:read. Sửa app Slack về đúng manifest, cài lại rồi dán token mới. Vẫn báo thừa thì thu hồi token cũ trước khi cài lại.",
  },
  {
    title: "scope_extra, tên quyền không in được",
    reason: "scope_extra",
    invalid: true,
    arrange: amendA({ scopes: [...READ_SCOPES, "Quyền Lạ"] }),
    message:
      "Token có quyền ngoài danh sách chỉ đọc: quyền không rõ tên. Sửa app Slack về đúng manifest, cài lại rồi dán token mới. Vẫn báo thừa thì thu hồi token cũ trước khi cài lại.",
  },
  {
    title: "scope_missing",
    reason: "scope_missing",
    invalid: true,
    arrange: amendA({ scopes: ["channels:read", "channels:history", "users:read"] }),
    message: "Token thiếu quyền đọc: groups:read, groups:history. Thêm các quyền này vào app Slack theo manifest, cài lại rồi dán token mới.",
  },
  {
    title: "scope_unreadable",
    reason: "scope_unreadable",
    invalid: false,
    arrange: amendA({ scopes: null }),
    message:
      "Slack không cho biết token có những quyền gì. Bridge Tools chỉ nhận token chắc chắn là chỉ đọc nên không nhận token này. Thử lại; vẫn vậy thì tạo lại app Slack từ manifest.",
  },
  {
    title: "org_wide_token",
    reason: "org_wide_token",
    invalid: true,
    arrange: amendA({ isEnterpriseInstall: true }),
    message: `Token này được cài cho cả tổ chức Slack, đọc được nhiều workspace cùng lúc, nên Bridge Tools không nhận. Tạo app Slack riêng, cài vào đúng “${WS_A.name}” rồi lấy token ở đó.`,
  },
  {
    title: "workspace_mismatch, workspace có trong danh sách",
    reason: "workspace_mismatch",
    invalid: true,
    token: TOKEN_B,
    message: `Token này thuộc workspace “${WS_B.name}”, không phải “${WS_A.name}”. Dán token này ở phần “${WS_B.name}”, hoặc lấy token của app Slack đã cài ở “${WS_A.name}”.`,
  },
  {
    title: "workspace_mismatch, ngoài danh sách",
    reason: "workspace_mismatch",
    invalid: true,
    arrange: amendA({ url: "https://ngoai.slack.com/" }),
    message: `Token này thuộc một workspace không có trong danh sách được phép. Lấy token của app Slack đã cài ở “${WS_A.name}” (${WS_A.host}).`,
  },
  {
    title: "enterprise_missing",
    reason: "enterprise_missing",
    invalid: false,
    arrange: amendA({ enterpriseId: null }),
    message: `Token này không thuộc tổ chức Slack đang dùng: Slack không báo “${WS_A.name}” nằm trong tổ chức nào. Tạo lại token không sửa được lỗi này, hãy báo admin kiểm tra địa chỉ workspace.`,
  },
  {
    title: "enterprise_mismatch",
    reason: "enterprise_mismatch",
    invalid: false,
    arrange: async (harness, page, ids) => {
      await connectSlack(page, ids.b, TOKEN_B);
      await harness.setSlackWorkspace(TOKEN_A, { enterpriseId: "E0KHAC" });
    },
    message:
      "Token này thuộc tổ chức Slack khác với các kết nối đang có trong Bridge Tools. Tạo lại token không sửa được lỗi này, hãy báo admin kiểm tra danh sách workspace.",
  },
  {
    title: "slack_rate_limited, có số giây",
    reason: "slack_rate_limited",
    invalid: false,
    arrange: fail({ kind: "rate_limited", retryAfterSec: 30 }),
    message: "Slack đang giới hạn số lần gọi, chưa kiểm tra được token. Chờ 30 giây rồi thử lại.",
  },
  {
    title: "slack_rate_limited, không có số giây",
    reason: "slack_rate_limited",
    invalid: false,
    arrange: fail({ kind: "rate_limited", retryAfterSec: null }),
    message: "Slack đang giới hạn số lần gọi, chưa kiểm tra được token. Chờ một lát rồi thử lại.",
  },
  {
    title: "slack_unreachable",
    reason: "slack_unreachable",
    invalid: false,
    arrange: fail({ kind: "unreachable", reason: "timeout" }),
    message:
      "Bridge Tools chưa gọi được tới Slack, nên chưa biết token đúng hay sai. Thử lại sau ít phút; vẫn lỗi thì báo admin kiểm tra mạng của máy chạy app.",
  },
  {
    title: "slack_error",
    reason: "slack_error",
    invalid: false,
    arrange: fail({ kind: "slack_error", code: "fatal_error" }),
    message: "Slack trả về lỗi khác, nên chưa biết token đúng hay sai. Thử lại sau ít phút.",
  },
];
for (const f of SAVE_FAILURES) {
  test(`AC-20 Kiểm với Slack không đạt: ${f.title}`, async ({ page, harness }) => {
    const ids = await seedTwo(page);
    await f.arrange?.(harness, page, ids);
    await openPage(page);
    const p = parts(page, ids.a);
    const token = f.token ?? TOKEN_A;

    await save(page, ids.a, token);
    await expectSaveError(page, ids.a, "slack_check_failed", `${f.message} ${CLOSE_NEW}`);
    await expect(p.error).toHaveAttribute("data-reason", f.reason);
    if (f.invalid) await expect(p.input).toHaveAttribute("aria-invalid", "true");
    else await expect(p.input).not.toHaveAttribute("aria-invalid", "true");
    await expect(p.input).toHaveValue(token);
    await expect(p.input).toBeFocused();
    await expectState(page, ids.a, "not_connected");

    await page.reload();
    await expectState(page, ids.a, "not_connected");
  });
}

test("AC-20 Token của workspace kia không được tự lưu sang đó", async ({ page, harness: _harness }) => {
  const { a, b } = await seedTwo(page);
  await openPage(page);
  const seen = watchRequests(page);

  await save(page, a, TOKEN_B);
  await expect(parts(page, a).error).toHaveAttribute("data-reason", "workspace_mismatch", T10);
  await expectState(page, b, "not_connected");
  expect(writes(seen)).toEqual([`PUT ${CONNECTIONS}/${a}`]);
  await page.reload();
  await expectState(page, a, "not_connected");
  await expectState(page, b, "not_connected");
});

test("AC-20 Đang có kết nối thì thay token không đạt vẫn giữ kết nối cũ", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  const p = parts(page, a);

  await p.replace.click();
  await save(page, a, TOKEN_B);
  await expectSaveError(
    page,
    a,
    "slack_check_failed",
    `Token này thuộc workspace “${WS_B.name}”, không phải “${WS_A.name}”. Dán token này ở phần “${WS_B.name}”, hoặc lấy token của app Slack đã cài ở “${WS_A.name}”. ${CLOSE_CONNECTED}`,
  );
  await expectState(page, a, "connected");
  await expect(p.token).toContainText(HINT_A);

  await page.reload();
  await expectState(page, a, "connected");
  await expect(p.token).toContainText(HINT_A);
});

// ---- Thay token --------------------------------------------------------------

test("AC-21 Thay token", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  // Token thứ hai mà Slack giả nhận cho workspace A.
  await harness.setSlackWorkspace(TOKEN_B, { url: URL_A });
  await harness.setClock(T1);
  await openPage(page);
  const p = parts(page, a);

  await p.replace.click();
  await expect(p.form).toHaveAttribute("data-mode", "replace");
  await expect(p.card.getByLabel(`Token mới của workspace ${WS_A.name}`, { exact: true })).toBeFocused();
  await expect(p.card).toContainText(HINT_REPLACE);
  await expect(p.save).toHaveText("Kiểm tra và thay token");
  await expect(p.cancel).toHaveText("Huỷ");
  await expect(p.check).toHaveCount(0);
  await expect(p.replace).toHaveCount(0);
  await expect(p.remove).toHaveCount(0);

  await save(page, a, TOKEN_B);
  await expect(p.savedNote).toHaveText("Đã thay token.", T10);
  await expect(p.token).toContainText(HINT_B);
  await expect(p.savedAt).toContainText(T1_LOCAL);
  await expect(p.form).toHaveCount(0);
  await expect(p.title).toBeFocused();

  await page.reload();
  await expectState(page, a, "connected");
  await expect(p.token).toContainText(HINT_B);
  await expect(p.savedAt).toContainText(T1_LOCAL);
});

test("AC-21 Mở phần thay rồi huỷ", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  const p = parts(page, a);
  const seen = watchRequests(page);

  await p.replace.click();
  await p.input.fill(TOKEN_B);
  await p.cancel.click();
  await expect(p.form).toHaveCount(0);
  await expect(p.replace).toBeFocused();
  await p.replace.click();
  await expect(p.input).toHaveValue("");
  expect(writes(seen)).toEqual([]);
  await expectState(page, a, "connected");
  await expect(p.token).toContainText(HINT_A);
});

// ---- Kiểm tra lại ------------------------------------------------------------

test("AC-22 Kiểm tra lại: Slack nhận token", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  const p = parts(page, a);
  await harness.setClock(T1);

  await p.check.click();
  await expect(p.result).toHaveAttribute("data-result", "ok", T10);
  await expect(p.result).toHaveText(CHECK_OK);
  await expect(p.checkedAt).toContainText(T1_LOCAL);
  await expect(p.savedAt).toContainText(T0_LOCAL);
  await expectState(page, a, "connected");
  await expect(p.check).toBeFocused();
});

const KEPT = [
  {
    title: "slack_rate_limited, có số giây",
    reason: "slack_rate_limited",
    arrange: fail({ kind: "rate_limited", retryAfterSec: 30 }),
    message: "Slack đang giới hạn số lần gọi nên chưa kiểm tra được token. Chờ 30 giây rồi thử lại.",
  },
  {
    title: "slack_rate_limited, không có số giây",
    reason: "slack_rate_limited",
    arrange: fail({ kind: "rate_limited", retryAfterSec: null }),
    message: "Slack đang giới hạn số lần gọi nên chưa kiểm tra được token. Chờ một lát rồi thử lại.",
  },
  {
    title: "slack_unreachable",
    reason: "slack_unreachable",
    arrange: fail({ kind: "unreachable", reason: "dns" }),
    message: "Bridge Tools chưa gọi được tới Slack nên chưa kiểm tra được token. Thử lại sau ít phút.",
  },
  {
    title: "slack_error",
    reason: "slack_error",
    arrange: fail({ kind: "slack_error", code: "fatal_error" }),
    message: "Slack trả về lỗi khác nên chưa kiểm tra được token. Thử lại sau ít phút.",
  },
  {
    title: "scope_unreadable",
    reason: "scope_unreadable",
    arrange: amendA({ scopes: null }),
    message: "Slack không cho biết token có những quyền gì nên chưa kiểm tra xong. Thử lại sau ít phút.",
  },
];
for (const k of KEPT) {
  test(`AC-22 Kiểm tra lại giữ nguyên kết nối: ${k.title}`, async ({ page, harness }) => {
    const { a } = await seedConnectedA(page, harness);
    await k.arrange(harness);
    await openPage(page);
    const p = parts(page, a);

    await p.check.click();
    await expect(p.result).toHaveAttribute("data-result", "kept", T10);
    await expect(p.result).toHaveAttribute("data-reason", k.reason);
    await expect(p.result).toHaveText(`${k.message} ${KEPT_CONNECTED}`);
    await expectState(page, a, "connected");
    await expect(p.token).toContainText(HINT_A);
  });
}

test("AC-22 Đang cần nhập lại mà Slack chưa trả lời thì trạng thái giữ nguyên", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await makeReentry(page, harness, a, "slack_rejected");
  await harness.failSlack([{ kind: "unreachable", reason: "refused" }]);
  await openPage(page);
  const p = parts(page, a);

  await p.check.click();
  await expect(p.result).toHaveAttribute("data-result", "kept", T10);
  await expect(p.result).toHaveText(`Bridge Tools chưa gọi được tới Slack nên chưa kiểm tra được token. Thử lại sau ít phút. ${KEPT_REENTRY}`);
  await expectState(page, a, "needs_reentry", "slack_rejected");
});

interface Rejected {
  title: string;
  reason: string;
  state: Reentry;
  message: string;
  arrange: (harness: Harness, page: Page, ids: { a: number; b: number }) => Promise<unknown>;
}
const REJECTED: Rejected[] = [
  {
    title: "token_rejected",
    reason: "token_rejected",
    state: "slack_rejected",
    arrange: fail({ kind: "slack_error", code: "token_revoked" }),
    message: "Lần kiểm vừa rồi: Slack không nhận token.",
  },
  {
    title: "scope_extra",
    reason: "scope_extra",
    state: "scope_changed",
    arrange: amendA({ scopes: [...READ_SCOPES, "chat:write"] }),
    message: "Lần kiểm vừa rồi: token có quyền ngoài danh sách chỉ đọc: chat:write.",
  },
  {
    title: "scope_missing",
    reason: "scope_missing",
    state: "scope_changed",
    arrange: amendA({ scopes: ["channels:read", "channels:history", "users:read"] }),
    message: "Lần kiểm vừa rồi: token thiếu quyền đọc: groups:read, groups:history.",
  },
  {
    title: "org_wide_token",
    reason: "org_wide_token",
    state: "workspace_changed",
    arrange: amendA({ isEnterpriseInstall: true }),
    message: "Lần kiểm vừa rồi: token được cài cho cả tổ chức Slack.",
  },
  {
    title: "workspace_mismatch, có trong danh sách",
    reason: "workspace_mismatch",
    state: "workspace_changed",
    arrange: amendA({ url: "https://duan-b.slack.com/" }),
    message: `Lần kiểm vừa rồi: token thuộc workspace “${WS_B.name}”.`,
  },
  {
    title: "workspace_mismatch, ngoài danh sách",
    reason: "workspace_mismatch",
    state: "workspace_changed",
    arrange: amendA({ url: "https://ngoai.slack.com/" }),
    message: "Lần kiểm vừa rồi: token thuộc một workspace không có trong danh sách được phép.",
  },
  {
    title: "enterprise_missing",
    reason: "enterprise_missing",
    state: "workspace_changed",
    arrange: amendA({ enterpriseId: null }),
    message: "Lần kiểm vừa rồi: Slack không báo workspace này nằm trong tổ chức nào. Báo admin kiểm tra địa chỉ workspace.",
  },
  {
    title: "enterprise_mismatch",
    reason: "enterprise_mismatch",
    state: "workspace_changed",
    arrange: async (harness, page, ids) => {
      await connectSlack(page, ids.b, TOKEN_B);
      await harness.setSlackWorkspace(TOKEN_A, { enterpriseId: "E0KHAC" });
    },
    message: "Lần kiểm vừa rồi: token thuộc tổ chức Slack khác với các kết nối đang có. Báo admin kiểm tra danh sách workspace.",
  },
];
for (const r of REJECTED) {
  test(`AC-22 Kiểm tra lại không đạt: ${r.title}`, async ({ page, harness }) => {
    const ids = await seedConnectedA(page, harness);
    await r.arrange(harness, page, ids);
    await openPage(page);
    const p = parts(page, ids.a);

    await p.check.click();
    await expectState(page, ids.a, "needs_reentry", r.state);
    await expect(p.reentry).toHaveAttribute("data-reason", r.state);
    await expect(p.result).toHaveAttribute("data-result", "rejected", T10);
    await expect(p.result).toHaveAttribute("data-reason", r.reason);
    await expect(p.result).toHaveText(r.message);
    await expect(p.check).toBeFocused();
  });
}

// ---- Cần nhập lại -------------------------------------------------------------

const REENTRY: Array<{ reason: Reentry; title: string; body: string; hasCheck: boolean }> = [
  {
    reason: "slack_rejected",
    title: "Slack không còn nhận token này",
    body: "Token đã bị thu hồi, hoặc app Slack đã bị gỡ. Cài lại app Slack để lấy token mới, rồi dán vào ô bên dưới.",
    hasCheck: true,
  },
  {
    reason: "scope_changed",
    title: "Quyền của token đã thay đổi",
    body: "Token không còn đúng 5 quyền đọc trong manifest nên Bridge Tools ngừng dùng. Sửa app Slack về đúng manifest, cài lại rồi bấm “Kiểm tra lại”. Nếu Slack cấp token mới, dán token đó vào ô bên dưới.",
    hasCheck: true,
  },
  {
    reason: "workspace_changed",
    title: "Token không còn khớp với workspace này",
    body: "Theo Slack, token thuộc workspace hoặc tổ chức khác, hoặc được cài cho cả tổ chức. Dán token của app Slack đã cài riêng ở workspace này.",
    hasCheck: true,
  },
  {
    reason: "secret_unreadable",
    title: "Bridge Tools không mở được token đã lưu",
    body: "Dữ liệu dùng để mở token trên máy chạy app đã mất hoặc đã đổi; đây không phải lỗi của token trên Slack. Dán lại token vào ô bên dưới. Không còn giữ token thì sao chép lại ở trang app Slack.",
    hasCheck: false,
  },
];
for (const r of REENTRY) {
  test(`AC-23 Cần nhập lại: ${r.reason}, dán token đúng thì về đã kết nối`, async ({ page, harness }) => {
    const { a } = await seedConnectedA(page, harness);
    await makeReentry(page, harness, a, r.reason);
    await openPage(page);
    const p = parts(page, a);

    await expectState(page, a, "needs_reentry", r.reason);
    await expect(p.reentry).toHaveAttribute("data-reason", r.reason);
    await expect(p.reentry).toContainText(r.title);
    await expect(p.reentry).toContainText(r.body);
    await expect(p.card).toContainText(`${HINT_A} · đang ngừng dùng`);
    await expect(p.form).toHaveAttribute("data-mode", "reentry");
    await expect(p.card.getByLabel(`Token mới của workspace ${WS_A.name}`, { exact: true })).toBeVisible();
    await expect(p.card).toContainText(HINT_NEW);
    await expect(p.save).toHaveText("Kiểm tra và lưu");
    await expect(p.check).toHaveCount(r.hasCheck ? 1 : 0);
    await expect(p.replace).toHaveCount(0);
    await expect(p.remove).toBeVisible();

    await restoreSlackA(harness);
    await save(page, a, TOKEN_A);
    await expectState(page, a, "connected");
    await expect(p.savedNote).toHaveText(`Đã kết nối “${WS_A.name}”.`);
    await expect(p.reentry).toHaveCount(0);
    await expect(p.form).toHaveCount(0);
    await page.reload();
    await expectState(page, a, "connected");
  });
}
for (const r of REENTRY.filter((x) => x.hasCheck)) {
  test(`AC-23 Cần nhập lại: ${r.reason}, kiểm tra đạt thì về đã kết nối mà không dán lại`, async ({ page, harness }) => {
    const { a } = await seedConnectedA(page, harness);
    await makeReentry(page, harness, a, r.reason);
    await restoreSlackA(harness);
    await openPage(page);
    const p = parts(page, a);
    await expectState(page, a, "needs_reentry", r.reason);

    await p.check.click();
    await expectState(page, a, "connected");
    await expect(p.reentry).toHaveCount(0);
    await expect(p.form).toHaveCount(0);
    await expect(p.result).toHaveAttribute("data-result", "ok");
  });
}

test("AC-23 Cần nhập lại mà lưu không đạt thì câu lỗi nói chưa lưu token mới", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await makeReentry(page, harness, a, "slack_rejected");
  await openPage(page);

  await save(page, a, "xoxp-ngan");
  await expectSaveError(page, a, "token_invalid", `${E_INVALID} ${CLOSE_REENTRY}`);
  await expectState(page, a, "needs_reentry", "slack_rejected");
});

// ---- Xoá ----------------------------------------------------------------------

const deleteDialog = (page: Page) => page.getByTestId("catchup-connection-delete-dialog");

test("AC-24 Xoá token: hỏi trước, huỷ hoặc Escape giữ nguyên, xác nhận thì xoá", async ({ page, harness }) => {
  const { a, b } = await seedConnectedA(page, harness);
  await connectSlack(page, b, TOKEN_B);
  await openPage(page);
  const p = parts(page, a);
  const seen = watchRequests(page);

  await p.remove.click();
  const dialog = deleteDialog(page);
  await expect(dialog).toBeVisible(T10);
  await expect(dialog).toContainText(`Xoá token của “${WS_A.name}”?`);
  await expect(dialog).toContainText(
    `Bridge Tools sẽ ngừng đọc Slack ở ${WS_A.host} và xoá hẳn token ${HINT_A}. Token trên Slack vẫn dùng được cho tới khi bạn tự thu hồi ở đó. Muốn kết nối lại, bạn phải dán token lần nữa.`,
  );
  await expect(page.getByTestId("catchup-connection-delete-confirm")).toHaveText("Xoá token");
  await expect(page.getByTestId("catchup-connection-delete-cancel")).toBeFocused();

  await page.getByTestId("catchup-connection-delete-cancel").click();
  await expect(dialog).toBeHidden();
  await expect(p.remove).toBeFocused();
  await p.remove.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(writes(seen)).toEqual([]);
  await expectState(page, a, "connected");

  await p.remove.click();
  await page.getByTestId("catchup-connection-delete-confirm").click();
  await expect(dialog).toBeHidden(T10);
  await expectState(page, a, "not_connected");
  await expect(p.deleted).toContainText("Đã xoá token khỏi Bridge Tools");
  await expect(p.deleted).toContainText(
    `Bridge Tools ngừng đọc Slack ở “${WS_A.name}”. Nếu bạn chưa thu hồi trên Slack, ai giữ token này vẫn dùng được.`,
  );
  await expect(p.title).toBeFocused();
  await expectState(page, b, "connected");
  expect(writes(seen)).toEqual([`DELETE ${CONNECTIONS}/${a}`]);

  const revoke = page.getByTestId("catchup-guide-revoke");
  await expect(revoke).not.toHaveAttribute("open");
  await p.card.getByRole("button", { name: "Xem cách thu hồi", exact: true }).click();
  await expect(revoke).toHaveAttribute("open", "");
  await expect(revoke.locator("summary")).toBeFocused();

  await page.reload();
  await expectState(page, a, "not_connected");
  await expectState(page, b, "connected");
});

test("AC-24 Xoá lỗi: hộp còn mở, câu lỗi trong hộp, thử lại được", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  const unbreak = await breakApi(page, `${CONNECTIONS}/${a}`, "DELETE", { status: 500, error: "internal" });

  await parts(page, a).remove.click();
  await page.getByTestId("catchup-connection-delete-confirm").click();
  const error = deleteDialog(page).getByTestId("catchup-connection-delete-error");
  await expect(error).toHaveAttribute("data-error", "failed", T10);
  await expect(error).toHaveText(E_DELETE_FAILED);
  await expect(deleteDialog(page)).toBeVisible();
  await expectState(page, a, "connected");

  await unbreak();
  await page.getByTestId("catchup-connection-delete-confirm").click();
  await expect(deleteDialog(page)).toBeHidden(T10);
  await expectState(page, a, "not_connected");
});

// ---- Hướng dẫn ----------------------------------------------------------------

const createGuide = (page: Page) => page.getByTestId("catchup-guide-create");
const revokeGuide = (page: Page) => page.getByTestId("catchup-guide-revoke");
const CREATE_SUMMARY = "Cách tạo app Slack và lấy token";
const REVOKE_SUMMARY = "Cách thu hồi token trên Slack";
const manifestText = async (page: Page) => ((await page.getByTestId("catchup-manifest").textContent()) ?? "").trimEnd();

test("AC-25 Chưa kết nối thì hướng dẫn tạo app mở sẵn, đủ bước; cách thu hồi mở riêng", async ({ page, harness: _harness }) => {
  await seedTwo(page);
  await openPage(page);
  await expect(page.getByRole("heading", { level: 2, name: "Hướng dẫn", exact: true })).toBeVisible();
  await expect(page.getByTestId("catchup-guide")).toBeVisible();
  const create = createGuide(page);
  await expect(create).toHaveAttribute("open", "");
  await expect(create.locator("summary")).toHaveText(CREATE_SUMMARY);
  for (const line of [
    "Mỗi workspace cần một app Slack riêng và một token riêng. Cần đọc hai workspace thì làm các bước này hai lần.",
    "Mở trang quản lý app của Slack",
    "chọn cách tạo từ manifest (Create New App, From a manifest), rồi chọn đúng workspace cần đọc.",
    "Sao chép manifest dưới đây, dán thay toàn bộ nội dung có sẵn ở tab YAML, rồi tạo app.",
    "Cài app vào workspace đó (Install to Workspace). Nếu Slack báo cần duyệt, chờ người quản lý Slack duyệt rồi cài tiếp.",
    "Đọc màn xin quyền của Slack trước khi đồng ý: chỉ được có quyền xem. Thấy quyền gửi, sửa hay xoá thì dừng lại và kiểm tra manifest đã dán.",
    "sao chép User OAuth Token, là token bắt đầu bằng xoxp-. Đừng lấy token bắt đầu bằng xoxb-, đó là token của bot.",
    "Dán token vào đúng workspace ở phần bên dưới, rồi bấm “Kiểm tra và lưu”.",
    "Token này đọc được mọi channel bạn thấy trong workspace đó. Không gửi token cho ai, không dán vào chat, issue hay tài liệu.",
  ]) {
    await expect(create).toContainText(line);
  }
  await expect(page.getByTestId("catchup-manifest")).toBeVisible();
  expect(await manifestText(page)).toBe(MANIFEST);
  await expect(page.getByTestId("catchup-manifest-copy")).toHaveText("Sao chép manifest");
  const link = page.getByTestId("catchup-guide-slack-link");
  await expect(link).toHaveAttribute("href", /^https:\/\/api\.slack\.com\/apps\/?$/);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");

  const revoke = revokeGuide(page);
  await expect(revoke).not.toHaveAttribute("open");
  await revoke.getByText(REVOKE_SUMMARY, { exact: true }).click();
  await expect(revoke).toHaveAttribute("open", "");
  for (const line of [
    "Xoá hay thay token trong Bridge Tools không thu hồi token trên Slack: ai đang giữ token cũ vẫn dùng được.",
    "chọn app đã tạo cho workspace đó (tên Catchup Read Only).",
    "Thu hồi mọi token ở trang quyền của app (OAuth & Permissions, Revoke All OAuth Tokens). Không dùng app nữa thì xoá hẳn app.",
    "Nếu token còn lưu ở đây, bấm “Kiểm tra lại”: trạng thái thành “Cần nhập lại” nghĩa là đã thu hồi xong.",
    "Nghi token bị lộ thì thu hồi ngay, rồi cài lại app để lấy token mới.",
  ]) {
    await expect(revoke).toContainText(line);
  }
  await expect(page.getByTestId("catchup-guide-revoke-link")).toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("catchup-guide-revoke-link")).toHaveAttribute("rel", "noopener noreferrer");
});

test("AC-25 Đã có kết nối thì hướng dẫn thu gọn sau khi tải lại, mở lại được", async ({ page, harness: _harness }) => {
  const { a } = await seedTwo(page);
  await openPage(page);
  await expect(createGuide(page)).toHaveAttribute("open", "");
  await save(page, a, TOKEN_A);
  await expectState(page, a, "connected");

  await page.reload();
  await expectState(page, a, "connected");
  await expect(createGuide(page)).not.toHaveAttribute("open");
  await expect(revokeGuide(page)).not.toHaveAttribute("open");
  await expect(page.getByTestId("catchup-manifest")).toBeHidden();
  await createGuide(page).getByText(CREATE_SUMMARY, { exact: true }).click();
  await expect(createGuide(page)).toHaveAttribute("open", "");
  await expect(page.getByTestId("catchup-manifest")).toBeVisible();
});

test("AC-25 Chép manifest vào bộ nhớ tạm", async ({ page, context, harness: _harness }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await seedTwo(page);
  await openPage(page);

  await page.getByTestId("catchup-manifest-copy").click();
  await expect(page.getByTestId("catchup-manifest-copied")).toHaveText("Đã sao chép manifest.", T10);
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n").trimEnd()).toBe(MANIFEST);
  await expect(page.getByTestId("catchup-manifest-copy-hint")).toHaveCount(0);
});

test("AC-25 Trình duyệt không cho chép: manifest được chọn sẵn, bảo nhấn Ctrl+C", async ({ page, harness: _harness }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) },
    });
  });
  await seedTwo(page);
  await openPage(page);

  await page.getByTestId("catchup-manifest-copy").click();
  await expect(page.getByTestId("catchup-manifest-copy-hint")).toHaveText(
    "Trình duyệt không cho sao chép tự động. Manifest đã được chọn sẵn, nhấn Ctrl+C để sao chép.",
    T10,
  );
  expect((await page.evaluate(() => window.getSelection()?.toString() ?? "")).replace(/\r\n/g, "\n").trimEnd()).toBe(MANIFEST);
  await expect(page.getByTestId("catchup-manifest-copied")).toHaveCount(0);
});

// ---- Token không hiện lại -----------------------------------------------------

test("AC-26 Token không hiện lại sau khi lưu", async ({ page, harness: _harness }) => {
  const { a } = await seedTwo(page);
  const consoleLines: string[] = [];
  const bodies: Promise<string>[] = [];
  const urls: string[] = [];
  page.on("console", (m) => consoleLines.push(m.text()));
  page.on("request", (r) => urls.push(r.url()));
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/") && !r.url().includes("/api/events")) bodies.push(r.text().catch(() => ""));
  });
  await openPage(page);
  await save(page, a, TOKEN_A);
  await expectState(page, a, "connected");
  await page.reload();
  await expectState(page, a, "connected");
  await expect(parts(page, a).token).toContainText(HINT_A);

  expect(await page.content()).not.toContain(TOKEN_A);
  expect(await page.locator("input, textarea").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).not.toContain(TOKEN_A);
  const storage = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), location.href]));
  expect(storage).not.toContain(TOKEN_A);
  expect(urls.join("\n")).not.toContain(TOKEN_A);
  expect(consoleLines.join("\n")).not.toContain(TOKEN_A);
  const responses = (await Promise.all(bodies)).join("\n");
  expect(responses).toContain(HINT_A);
  expect(responses).not.toContain(TOKEN_A);
});

test("AC-26 Lưu không đạt thì ô giữ token che chữ, rời trang thì mất", async ({ page, harness }) => {
  const { a } = await seedTwo(page);
  await harness.failSlack([{ kind: "unreachable", reason: "timeout" }]);
  await openPage(page);
  const p = parts(page, a);

  await save(page, a, TOKEN_A);
  await expect(p.error).toHaveAttribute("data-reason", "slack_unreachable", T10);
  await expect(p.input).toHaveValue(TOKEN_A);
  await expect(p.input).toHaveAttribute("type", "password");

  await page.getByTestId("nav-catchup-settings").click();
  await expect(page).toHaveURL(/\/slack-catchup\/admin$/, T10);
  await page.getByTestId("nav-catchup-connections").click();
  await expect(p.input).toHaveValue("", T10);
  await expect(p.error).toHaveCount(0);
});

// ---- Máy khác ----------------------------------------------------------------

test("AC-27 Dán token từ máy khác: màn giống hệt, lưu được", async ({ page, harness }) => {
  const { a } = await seedTwo(page);
  await openPage(page);
  await expect(parts(page, a).input).toBeVisible();
  const httpLine = page.getByTestId("catchup-connections-http");
  await expect(httpLine).toHaveText(HTTP_LINE);
  await expect(httpLine).toHaveAttribute("role", "note");
  const local = await root(page).innerText();

  await harness.setClientAddress(LAN_CLIENT);
  await page.reload();
  await expect(parts(page, a).input).toBeVisible(T10);
  await expect(httpLine).toHaveText(HTTP_LINE);
  expect(await root(page).innerText()).toBe(local);

  await save(page, a, TOKEN_A);
  await expectState(page, a, "connected");
  await expect(parts(page, a).token).toContainText(HINT_A);
});

// ---- Đang tải, lỗi tải ---------------------------------------------------------

test("AC-28 Đang tải thì báo đang tải", async ({ page, harness: _harness }) => {
  const { a } = await seedTwo(page);
  const gate = await hold(page, CONNECTIONS, "GET");
  await page.goto(PAGE_URL);

  await expect(page.getByTestId("catchup-connections-loading")).toHaveText("Đang tải kết nối Slack của bạn…", T10);
  await expect(root(page)).toContainText(LEAD);
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByTestId("catchup-connections-empty")).toHaveCount(0);
  gate.release();
  await expect(card(page, a)).toBeVisible(T10);
  await expect(page.getByTestId("catchup-connections-loading")).toHaveCount(0);
});

test("AC-28 Lỗi tải có nút Thử lại", async ({ page, harness: _harness }) => {
  const { a } = await seedTwo(page);
  const unbreak = await breakApi(page, CONNECTIONS, "GET", { status: 500, error: "internal" });
  await page.goto(PAGE_URL);

  const error = page.getByTestId("catchup-connections-error");
  await expect(error).toContainText("Không tải được kết nối Slack của bạn", T10);
  await expect(error).toContainText("Thử lại sau ít phút. Vẫn lỗi thì báo admin.");
  await expect(cards(page)).toHaveCount(0);
  await unbreak();
  const retry = page.getByTestId("catchup-connections-retry");
  await expect(retry).toHaveText("Thử lại");
  await retry.click();
  await expect(card(page, a)).toBeVisible(T10);
  await expect(error).toHaveCount(0);
});

// ---- Đang gửi -------------------------------------------------------------------

test("AC-28 Đang lưu: nút của workspace đó bị khoá, một request, workspace khác vẫn dùng được", async ({ page, harness: _harness }) => {
  const { a, b } = await seedTwo(page);
  await openPage(page);
  const gate = await hold(page, `${CONNECTIONS}/${a}`, "PUT");
  const p = parts(page, a);

  await save(page, a, TOKEN_A);
  await expect(p.save).toHaveText("Đang kiểm tra với Slack…", T10);
  await expect(p.save).toBeDisabled();
  await expect(p.save).toHaveAttribute("aria-busy", "true");
  await expect(p.input).toHaveAttribute("readonly", "");
  await p.input.press("Enter");

  await save(page, b, TOKEN_B);
  await expectState(page, b, "connected");
  expect(gate.count()).toBe(1);
  gate.release();
  await expectState(page, a, "connected");
  expect(gate.count()).toBe(1);
});

test("AC-28 Đang thay token: nút lưu và Huỷ bị khoá", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  const gate = await hold(page, `${CONNECTIONS}/${a}`, "PUT");
  const p = parts(page, a);

  await p.replace.click();
  await save(page, a, TOKEN_A);
  await expect(p.save).toBeDisabled(T10);
  await expect(p.cancel).toBeDisabled();
  await expect(p.input).toHaveAttribute("readonly", "");
  gate.release();
  await expect(p.savedNote).toBeVisible(T10);
  expect(gate.count()).toBe(1);
});

test("AC-28 Đang kiểm tra: mọi nút ghi của workspace đó bị khoá", async ({ page, harness }) => {
  const { a, b } = await seedConnectedA(page, harness);
  await openPage(page);
  const gate = await hold(page, `${CONNECTIONS}/${a}/check`, "POST");
  const p = parts(page, a);

  await p.check.click();
  await expect(p.check).toHaveText("Đang kiểm tra…", T10);
  await expect(p.check).not.toHaveAttribute("aria-label");
  await expect(p.check).toHaveAttribute("aria-busy", "true");
  await expect(p.check).toBeDisabled();
  await expect(p.replace).toBeDisabled();
  await expect(p.remove).toBeDisabled();
  await parts(page, b).input.fill(TOKEN_B);
  await expect(parts(page, b).save).toBeEnabled();
  gate.release();
  await expect(p.result).toHaveAttribute("data-result", "ok", T10);
  expect(gate.count()).toBe(1);
});

test("AC-28 Đang xoá: nút bị khoá, Escape không đóng hộp", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  const gate = await hold(page, `${CONNECTIONS}/${a}`, "DELETE");
  const confirm = page.getByTestId("catchup-connection-delete-confirm");

  await parts(page, a).remove.click();
  await confirm.click();
  await expect(confirm).toHaveText("Đang xoá…", T10);
  await expect(confirm).toBeDisabled();
  await expect(page.getByTestId("catchup-connection-delete-cancel")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(deleteDialog(page)).toBeVisible();
  gate.release();
  await expect(deleteDialog(page)).toBeHidden(T10);
  expect(gate.count()).toBe(1);
});

// ---- Lỗi gửi ---------------------------------------------------------------------

const SEND_ERRORS: Array<{ title: string; how: "network" | { status: number; error: string }; code: string; message: string }> = [
  { title: "lỗi mạng", how: "network", code: "failed", message: E_SAVE_FAILED },
  { title: "500", how: { status: 500, error: "internal" }, code: "failed", message: E_SAVE_FAILED },
  { title: "mã lạ", how: { status: 418, error: "ma_la" }, code: "failed", message: E_SAVE_FAILED },
  {
    title: "secret_store_unavailable",
    how: { status: 500, error: "secret_store_unavailable" },
    code: "secret_store_unavailable",
    message: `${E_STORE} ${CLOSE_NEW}`,
  },
];
for (const e of SEND_ERRORS) {
  test(`AC-28 Lỗi khi lưu: ${e.title}, thử lại được`, async ({ page, harness: _harness }) => {
    const { a, b } = await seedTwo(page);
    await openPage(page);
    const unbreak = await breakApi(page, `${CONNECTIONS}/${a}`, "PUT", e.how);
    const p = parts(page, a);

    await save(page, a, TOKEN_A);
    await expectSaveError(page, a, e.code, e.message);
    await expect(p.input).toHaveValue(TOKEN_A);
    await expect(p.input).not.toHaveAttribute("aria-invalid", "true");
    await expect(cards(page)).toHaveCount(2);
    await expect(parts(page, b).error).toHaveCount(0);

    await unbreak();
    await p.save.click();
    await expectState(page, a, "connected");
  });
}

for (const e of SEND_ERRORS.slice(0, 2)) {
  test(`AC-28 Lỗi khi kiểm tra: ${e.title}, dữ liệu còn nguyên`, async ({ page, harness }) => {
    const { a } = await seedConnectedA(page, harness);
    await openPage(page);
    const unbreak = await breakApi(page, `${CONNECTIONS}/${a}/check`, "POST", e.how);
    const p = parts(page, a);

    await p.check.click();
    await expect(p.result).toHaveAttribute("data-result", "failed", T10);
    await expect(p.result).toHaveText(E_CHECK_FAILED);
    await expectState(page, a, "connected");
    await expect(p.token).toContainText(HINT_A);

    await unbreak();
    await p.check.click();
    await expect(p.result).toHaveAttribute("data-result", "ok", T10);
  });
}

// ---- Trạng thái đổi ở nơi khác ------------------------------------------------------

async function expectWorkspaceGone(page: Page, id: number) {
  const gone = page.getByTestId("catchup-connections-gone");
  await expect(gone).toHaveText(goneText(WS_A.name), T10);
  await expect(card(page, id)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: "Workspace", exact: true })).toBeFocused();
}

test("AC-28 Workspace vừa bị gỡ khi lưu", async ({ page, harness: _harness }) => {
  const { a } = await seedTwo(page);
  await openPage(page);
  await parts(page, a).input.fill(TOKEN_A);
  await removeWorkspace(page, a);

  await parts(page, a).save.click();
  await expectWorkspaceGone(page, a);
});

test("AC-28 Workspace vừa bị gỡ khi kiểm tra", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  await expectState(page, a, "connected");
  await deleteSlack(page, a);
  await removeWorkspace(page, a);

  await parts(page, a).check.click();
  await expectWorkspaceGone(page, a);
});

test("AC-28 Workspace vừa bị gỡ khi xoá token", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  await parts(page, a).remove.click();
  await expect(deleteDialog(page)).toBeVisible(T10);
  await deleteSlack(page, a);
  await removeWorkspace(page, a);

  await page.getByTestId("catchup-connection-delete-confirm").click();
  await expect(deleteDialog(page)).toBeHidden(T10);
  await expectWorkspaceGone(page, a);
});

test("AC-28 Kiểm tra khi token vừa bị xoá ở nơi khác", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  await expectState(page, a, "connected");
  await deleteSlack(page, a);

  const p = parts(page, a);
  await p.check.click();
  await expectState(page, a, "not_connected");
  await expect(p.result).toHaveAttribute("data-result", "gone");
  await expect(p.result).toHaveText(GONE_ELSEWHERE);
  await expect(p.title).toBeFocused();
  await expect(p.input).toBeVisible();
});

test("AC-28 Kiểm tra khi token vừa không mở được", async ({ page, harness }) => {
  const { a } = await seedConnectedA(page, harness);
  await openPage(page);
  await expectState(page, a, "connected");
  await harness.setAiMasterKey("lost");

  const p = parts(page, a);
  await p.check.click();
  await expectState(page, a, "needs_reentry", "secret_unreadable");
  await expect(p.reentry).toHaveAttribute("data-reason", "secret_unreadable");
  await expect(p.check).toHaveCount(0);
  await expect(p.result).toHaveCount(0);
});
