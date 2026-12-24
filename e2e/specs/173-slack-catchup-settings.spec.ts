// @story: 173
import { createHash } from "node:crypto";
import { test, expect, type Harness } from "../support/harness";
import type { APIResponse, BrowserContext, Locator, Page, Request, Route } from "@playwright/test";

const T0 = "2026-12-10T01:23:00.000Z";
const T0_LOCAL = "10/12/2026 08:23"; // giờ Việt Nam
const T10 = { timeout: 10_000 };

const TOOL = "slack-catchup";
const PAGE_URL = "/slack-catchup/admin";
const API = "/api/slack-catchup";
const AI_API = "/api/admin/ai-settings";
const PASSWORD = "mat-khau-thanh-vien-1";

const DOMAIN = "tencongty.slack.com";
const ORG = "tencongty.enterprise.slack.com";
const WS_A = { name: "Dự án A", host: "duan-a.slack.com" };
const WS_B = { name: "Dự án B", host: "duan-b.slack.com" };
/** Token giả của workspace A trong `FAKE_SLACK_WORKSPACES` (host duan-a.slack.com); không phải token thật. */
const FAKE_TOKEN_A = "xoxp-fake-workspace-a-0000000000000000AAAA";

const URL_A = "https://litellm.corp-test.local";
const URL_B = "https://litellm-b.corp-test.local";

const fingerprintOf = (u: string) => createHash("sha256").update(u).digest("hex").slice(0, 8);
const FP_A = fingerprintOf(URL_A);
const FP_B = fingerprintOf(URL_B);

const LEAD =
  "Cấu hình chung cho Slack Catchup, làm lần lượt từ trên xuống: đặt domain, thêm workspace, xác nhận địa chỉ AI. Đủ cả ba thì tool mới đọc được Slack và tạo memo. Chỉ admin thấy trang này.";
const DOMAIN_HINT =
  "Nhập tên đứng trước .slack.com, vd. tencongty. Công ty dùng Slack Enterprise thì nhập đủ địa chỉ tổ chức, vd. tencongty.enterprise.slack.com.";
const DOMAIN_LOCKED = "Đang có workspace nên chưa đổi được domain. Muốn đổi, xoá hết workspace ở phần bên dưới trước.";
const E_INVALID_DOMAIN =
  "Domain không hợp lệ. Chỉ nhập tên hoặc địa chỉ Slack, vd. tencongty.slack.com: bỏ https:// ở đầu và mọi thứ sau .slack.com.";
const E_WORKSPACES_EXIST = "Chưa đổi domain: vừa có workspace được thêm ở nơi khác, xem danh sách bên dưới.";
const E_DOMAIN_FAILED = "Không lưu được domain. Kiểm tra app còn chạy rồi thử lại.";
const E_NAME = "Tên gợi nhớ phải có 1 đến 60 ký tự và không chứa ký tự ẩn.";
const E_NAME_TAKEN = "Đã có workspace mang tên này (không phân biệt hoa thường). Đặt tên khác.";
const E_HOST = "Địa chỉ không hợp lệ. Nhập dạng ten-workspace.slack.com: bỏ https:// ở đầu và mọi thứ sau .slack.com.";
const E_OUTSIDE = `Domain đang lưu là ${DOMAIN} nên chỉ thêm được đúng địa chỉ đó. Nếu công ty dùng Slack Enterprise, đổi domain ở phần bên trên thành địa chỉ tổ chức trước.`;
const E_EXISTS = "Địa chỉ này đã có trong danh sách.";
const E_LIMIT = "Đã đủ 10 workspace. Xoá một workspace không dùng nữa rồi thêm lại.";
const E_ADD_FAILED = "Không thêm được workspace. Kiểm tra app còn chạy rồi thử lại.";
const E_IN_USE =
  "Chưa xoá được: workspace này đang được dùng, còn người kết nối Slack hoặc còn memo đang chạy. Thử lại khi không còn ai dùng.";
const E_REMOVE_FAILED = "Không xoá được workspace. Kiểm tra app còn chạy rồi thử lại.";
const E_GW_GONE = "Chưa xác nhận: địa chỉ AI vừa không còn dùng được.";
const E_GW_FAILED = "Không xác nhận được. Kiểm tra app còn chạy rồi thử lại.";
const CONSEQUENCE = "Bấm xác nhận là cho phép tool gửi nội dung tin nhắn Slack tới địa chỉ này. Trang này không có nút rút lại.";
const CONFIRMED_NOTE = "Khi địa chỉ AI đổi, tool dừng gửi nội dung Slack và trang này yêu cầu xác nhận lại.";

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

// ---- Dựng trạng thái "Given" bằng API thật (cookie admin của page) ----

const JSON_HEADERS = { "content-type": "application/json" };

async function ok(res: APIResponse, what: string) {
  expect(res.status(), `${what}: ${await res.text()}`).toBe(200);
  expect(res.headers()["content-type"] ?? "", what).toContain("application/json");
}
async function setDomain(page: Page, domain: string) {
  await ok(await page.request.fetch(`${API}/admin/domain`, { method: "PUT", headers: JSON_HEADERS, data: { domain } }), "đặt domain");
}
/** Trả id của workspace vừa thêm. */
async function addWorkspace(page: Page, ws: { name: string; host: string }): Promise<number> {
  const res = await page.request.fetch(`${API}/admin/workspaces`, { method: "POST", headers: JSON_HEADERS, data: ws });
  await ok(res, `thêm workspace ${ws.host}`);
  const view = (await res.json()) as { workspaces: Array<{ id: number; host: string }> };
  return view.workspaces.find((w) => w.host === ws.host)!.id;
}
async function removeWorkspace(page: Page, id: number) {
  await ok(await page.request.fetch(`${API}/admin/workspaces/${id}`, { method: "DELETE", headers: JSON_HEADERS, data: {} }), "xoá workspace");
}
async function connectSlack(page: Page, workspaceId: number, token: string) {
  await ok(await page.request.fetch(`${API}/connections/${workspaceId}`, { method: "PUT", headers: JSON_HEADERS, data: { token } }), "kết nối Slack");
}
async function setBaseUrl(page: Page, baseUrl: string) {
  await ok(await page.request.fetch(`${AI_API}/base-url`, { method: "PUT", headers: JSON_HEADERS, data: { baseUrl } }), "đặt base URL AI");
}
/** 10 workspace của tổ chức `ORG`. */
async function seedTenWorkspaces(page: Page) {
  await setDomain(page, ORG);
  for (let i = 1; i <= 10; i++) await addWorkspace(page, { name: `Nhóm ${i}`, host: `nhom-${i}.slack.com` });
}

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---- Tương tác như người dùng ----

const rows = (page: Page) => page.getByTestId("catchup-workspace-row");
const rowNames = (page: Page) => page.getByTestId("catchup-workspace-name");
const rowHosts = (page: Page) => page.getByTestId("catchup-workspace-host");
const removeButton = (page: Page, name: string) => page.getByRole("button", { name: `Xoá workspace ${name}`, exact: true });
const dialog = (page: Page) => page.getByTestId("catchup-workspace-remove-dialog");
const gateway = (page: Page) => page.getByTestId("catchup-gateway-block");
const nameInput = (page: Page) => page.getByTestId("catchup-workspace-name-input");
const hostInput = (page: Page) => page.getByTestId("catchup-workspace-host-input");
const domainInput = (page: Page) => page.getByTestId("catchup-domain-input");

async function openPage(page: Page) {
  await page.goto(PAGE_URL);
  await expect(page.getByTestId("catchup-settings-page")).toBeVisible(T10);
  await expect(page.getByTestId("catchup-domain-block")).toBeVisible(T10);
}
async function saveDomain(page: Page, value: string) {
  await domainInput(page).fill(value);
  await page.getByTestId("catchup-domain-save").click();
}
async function addViaForm(page: Page, name: string, host: string) {
  await nameInput(page).fill(name);
  await hostInput(page).fill(host);
  await page.getByTestId("catchup-workspace-add").click();
}
async function expectSavedDomain(page: Page, host: string) {
  await expect(page.getByTestId("catchup-domain-state")).toHaveAttribute("data-state", "set", T10);
  await expect(page.getByTestId("catchup-domain-saved")).toContainText(host, T10);
}
async function expectError(locator: Locator, code: string, message: string) {
  await expect(locator).toHaveAttribute("data-error", code, T10);
  await expect(locator).toHaveText(message);
  await expect(locator).toHaveAttribute("role", "alert");
}
async function expectGateway(page: Page, status: "no_gateway" | "not_confirmed" | "changed" | "confirmed") {
  const label = {
    no_gateway: "Chưa có địa chỉ AI",
    not_confirmed: "Chưa xác nhận",
    changed: "Đã đổi, cần xác nhận lại",
    confirmed: "Đã xác nhận",
  }[status];
  await expect(gateway(page)).toHaveAttribute("data-status", status, T10);
  await expect(page.getByTestId("catchup-gateway-state")).toHaveAttribute("data-state", status);
  await expect(page.getByTestId("catchup-gateway-state")).toHaveText(label);
}

/** Ghi mọi request của trang tới API của tool. */
function watchRequests(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith(`${API}/`)) seen.push(r);
  });
  return seen;
}
const sent = (seen: Request[], method: string) => seen.filter((r) => r.method() === method);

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

// ---- Shell ----------------------------------------------------------------

test("AC-10 Admin thấy tool trên shell", async ({ page, harness: _harness }) => {
  await page.goto("/");
  const sidebar = page.getByTestId("app-sidebar");
  const group = sidebar.locator(`li[data-tool="${TOOL}"]`);
  await expect(group).toBeVisible(T10);
  await expect(group).toContainText("Slack Catchup");
  await expect
    .poll(() => sidebar.locator("li[data-tool]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tool"))), T10)
    .toEqual(["translator", "worklog-assistant", "todo", TOOL, "admin"]);
  await expect
    .poll(() => group.locator('[data-testid^="nav-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10)
    .toEqual(["nav-catchup-channels", "nav-catchup-memos", "nav-catchup-connections", "nav-catchup-settings"]);

  const nav = group.getByTestId("nav-catchup-settings");
  await expect(nav).toHaveText(/Cài đặt Slack/);
  await nav.click();
  await expect(page).toHaveURL(/\/slack-catchup\/admin$/, T10);
  await expect(nav).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "Cài đặt Slack" })).toBeVisible(T10);
  const root = page.getByTestId("catchup-settings-page");
  await expect(root).toContainText(LEAD);
  await expect(root.getByRole("heading", { level: 2, name: "Domain Slack" })).toBeVisible();
  await expect(root.getByRole("heading", { level: 2, name: "Workspace được phép" })).toBeVisible();
  await expect(root.getByRole("heading", { level: 2, name: "Địa chỉ AI nhận nội dung Slack" })).toBeVisible();
});

const MEMBERS = [
  { title: "được cấp tool khác", username: "an", tools: [{ tool: "translator", projects: ["org:fake/1"] }], reason: "tool" },
  { title: "không được cấp tool nào", username: "khong-tool", tools: [], reason: "no-tools" },
];
for (const m of MEMBERS) {
  test(`AC-11 Member không thấy tool: ${m.title}`, async ({ page, context, baseURL, harness }) => {
    await harness.createAccount({ username: m.username, password: PASSWORD, role: "member" });
    await harness.setAccess(m.username, m.tools);
    await actAs(harness, context, baseURL!, m.username);
    const seen = watchRequests(page);

    await page.goto("/");
    await expect(page.getByTestId("app-sidebar")).toBeVisible(T10);
    await expect(page.locator(`li[data-tool="${TOOL}"]`)).toHaveCount(0);
    await expect(page.getByTestId("nav-catchup-settings")).toHaveCount(0);

    await page.goto(PAGE_URL);
    const noAccess = page.getByTestId("no-access-page");
    await expect(noAccess).toBeVisible(T10);
    await expect(noAccess).toHaveAttribute("data-tool", TOOL);
    await expect(noAccess).toHaveAttribute("data-reason", m.reason);
    await expect(page).toHaveURL(/\/slack-catchup\/admin$/);
    await expect(page.getByTestId("catchup-settings-page")).toHaveCount(0);
    expect(seen.map((r) => r.url())).toEqual([]);
  });
}

// ---- Lần đầu và domain ------------------------------------------------------

test("AC-12 Lần đầu, chưa cấu hình gì", async ({ page, harness: _harness }) => {
  await openPage(page);

  await expect(page.getByTestId("catchup-domain-state")).toHaveAttribute("data-state", "not_set", T10);
  await expect(page.getByTestId("catchup-domain-state")).toHaveText("Chưa đặt");
  await expect(domainInput(page)).toHaveValue("");
  await expect(domainInput(page)).toHaveAttribute("placeholder", "tencongty");
  await expect(page.getByTestId("catchup-domain-block")).toContainText(DOMAIN_HINT);
  await expect(page.getByTestId("catchup-domain-save")).toHaveText("Lưu domain");

  await expect(page.getByTestId("catchup-workspace-block")).toHaveAttribute("data-state", "needs_domain");
  await expect(page.getByTestId("catchup-workspace-needs-domain")).toHaveText(
    "Đặt domain Slack ở phần bên trên trước, rồi thêm workspace ở đây.",
  );
  await expect(page.getByTestId("catchup-workspace-form")).toHaveCount(0);
  await expect(hostInput(page)).toHaveCount(0);

  await expectGateway(page, "no_gateway");
  await expect(page.getByTestId("catchup-gateway-confirm")).toHaveCount(0);
  const link = page.getByTestId("catchup-gateway-settings-link");
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("href", "/admin/ai-settings");
  await link.click();
  await expect(page).toHaveURL(/\/admin\/ai-settings$/, T10);
});

test("AC-13 Đặt domain rồi đổi khi chưa có workspace", async ({ page, harness: _harness }) => {
  await openPage(page);

  await saveDomain(page, "Tencongty");
  await expectSavedDomain(page, DOMAIN);
  await expect(page.getByTestId("catchup-domain-saved-note")).toHaveText("Đã lưu domain.");
  await expect(domainInput(page)).toHaveValue("");
  await expect(page.getByTestId("catchup-domain-save")).toHaveText("Đổi domain");
  await expect(page.getByTestId("catchup-workspace-form")).toBeVisible();

  await page.reload();
  await expectSavedDomain(page, DOMAIN);
  await expect(page.getByTestId("catchup-workspace-form")).toBeVisible(T10);

  await saveDomain(page, "congtykhac");
  await expectSavedDomain(page, "congtykhac.slack.com");
  await expect(page.getByTestId("catchup-domain-error")).toHaveCount(0);
});

test("AC-13 Domain không phải địa chỉ Slack bị từ chối, chữ đã gõ còn nguyên", async ({ page, harness: _harness }) => {
  await setDomain(page, DOMAIN);
  await openPage(page);
  await expectSavedDomain(page, DOMAIN);

  const typed = "https://tencongty.slack.com/";
  await saveDomain(page, typed);
  await expectError(page.getByTestId("catchup-domain-error"), "invalid_domain", E_INVALID_DOMAIN);
  await expect(domainInput(page)).toHaveValue(typed);
  await expect(domainInput(page)).toHaveAttribute("aria-invalid", "true");
  await expectSavedDomain(page, DOMAIN);

  await page.reload();
  await expectSavedDomain(page, DOMAIN);
});

test("AC-13 Đã có workspace thì không đổi được domain", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  await addWorkspace(page, WS_A);
  await openPage(page);

  await expectSavedDomain(page, ORG);
  await expect(page.getByTestId("catchup-domain-locked")).toHaveText(DOMAIN_LOCKED);
  await expect(page.getByTestId("catchup-domain-form")).toHaveCount(0);
  await expect(domainInput(page)).toHaveCount(0);
});

test("AC-13 Workspace vừa được thêm ở tab khác nên không đổi được domain", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  await openPage(page);
  await expect(page.getByTestId("catchup-workspace-empty")).toBeVisible(T10);
  await addWorkspace(page, WS_A);

  await saveDomain(page, "congtykhac");
  await expectError(page.getByTestId("catchup-domain-error"), "workspaces_exist", E_WORKSPACES_EXIST);
  await expect(rowHosts(page)).toHaveText([WS_A.host], T10);
  await expectSavedDomain(page, ORG);
  await expect(domainInput(page)).toHaveCount(0);
});

// ---- Thêm workspace ---------------------------------------------------------

test("AC-14 Thêm workspace", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  await openPage(page);

  await expect(page.getByTestId("catchup-workspace-empty")).toHaveText("Chưa có workspace nào.");
  await expect(page.getByTestId("catchup-workspace-state")).toHaveText("Chưa có");
  await expect(page.getByTestId("catchup-workspace-host-hint")).toContainText(ORG);
  await expect(page.getByLabel("Tên gợi nhớ")).toBeVisible();
  await expect(page.getByLabel("Địa chỉ workspace")).toBeVisible();

  await addViaForm(page, WS_A.name, WS_A.host);
  await expect(rowNames(page)).toHaveText([WS_A.name], T10);
  await expect(rowHosts(page)).toHaveText([WS_A.host]);
  await expect(page.getByTestId("catchup-workspace-added-note")).toHaveText(`Đã thêm workspace “${WS_A.name}”.`);
  await expect(nameInput(page)).toHaveValue("");
  await expect(hostInput(page)).toHaveValue("");
  await expect(nameInput(page)).toBeFocused();

  await addViaForm(page, WS_B.name, WS_B.host);
  await expect(rowNames(page)).toHaveText([WS_A.name, WS_B.name], T10);
  await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host]);
  await expect(page.getByTestId("catchup-workspace-state")).toHaveText("2 workspace");

  await page.reload();
  await expect(rowNames(page)).toHaveText([WS_A.name, WS_B.name], T10);
  await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host]);
});

test("AC-14 Tên chứa ký tự định dạng hiện đúng nguyên văn", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  await openPage(page);

  const name = "<b>営業部</b> &開発";
  await addViaForm(page, name, WS_A.host);
  await expect(rowNames(page)).toHaveText([name], T10);
  await expect(page.getByTestId("catchup-workspace-list").locator("b")).toHaveCount(0);
});

// ---- Không thêm được workspace ----------------------------------------------

interface AddFailure {
  code: string;
  cause: string;
  domain: string;
  existing?: { name: string; host: string };
  typed: { name: string; host: string };
  message: string;
  field: "name" | "host";
  fixed: { name: string; host: string };
}
const ADD_FAILURES: AddFailure[] = [
  { code: "invalid_workspace_name", cause: "tên trống", domain: ORG, typed: { name: "", host: WS_A.host }, message: E_NAME, field: "name", fixed: WS_A },
  {
    code: "invalid_workspace_name",
    cause: "tên dài hơn 60 ký tự",
    domain: ORG,
    typed: { name: "a".repeat(61), host: WS_A.host },
    message: E_NAME,
    field: "name",
    fixed: WS_A,
  },
  {
    code: "invalid_workspace_host",
    cause: "địa chỉ không phải địa chỉ Slack",
    domain: ORG,
    typed: { name: WS_A.name, host: "https://duan-a.slack.com/" },
    message: E_HOST,
    field: "host",
    fixed: WS_A,
  },
  {
    code: "host_outside_domain",
    cause: "địa chỉ ngoài domain",
    domain: DOMAIN,
    typed: { name: WS_A.name, host: "khac.slack.com" },
    message: E_OUTSIDE,
    field: "host",
    fixed: { name: WS_A.name, host: DOMAIN },
  },
  {
    code: "workspace_exists",
    cause: "địa chỉ đã có trong danh sách",
    domain: ORG,
    existing: WS_A,
    typed: { name: "Dự án khác", host: WS_A.host },
    message: E_EXISTS,
    field: "host",
    fixed: { name: "Dự án khác", host: WS_B.host },
  },
  {
    code: "workspace_name_taken",
    cause: "tên đã có, khác hoa thường",
    domain: ORG,
    existing: WS_A,
    typed: { name: "dự ÁN a", host: WS_B.host },
    message: E_NAME_TAKEN,
    field: "name",
    fixed: WS_B,
  },
];
for (const f of ADD_FAILURES) {
  test(`AC-15 Không thêm được workspace: ${f.code} (${f.cause})`, async ({ page, harness: _harness }) => {
    await setDomain(page, f.domain);
    if (f.existing) await addWorkspace(page, f.existing);
    await openPage(page);
    const before = f.existing ? [f.existing.host] : [];
    await expect(page.getByTestId("catchup-workspace-form")).toBeVisible(T10);
    await expect(rowHosts(page)).toHaveText(before);

    await addViaForm(page, f.typed.name, f.typed.host);
    await expectError(page.getByTestId("catchup-workspace-error"), f.code, f.message);
    const bad = f.field === "name" ? nameInput(page) : hostInput(page);
    await expect(bad).toHaveAttribute("aria-invalid", "true");
    await expect(bad).toBeFocused();
    await expect(nameInput(page)).toHaveValue(f.typed.name);
    await expect(hostInput(page)).toHaveValue(f.typed.host);
    await expect(rowHosts(page)).toHaveText(before);

    await addViaForm(page, f.fixed.name, f.fixed.host);
    await expect(rowHosts(page)).toHaveText([...before, f.fixed.host], T10);
    await expect(page.getByTestId("catchup-workspace-error")).toHaveCount(0);
  });
}

test("AC-15 Không thêm được workspace: workspace_limit (đã đủ 10)", async ({ page, harness: _harness }) => {
  await seedTenWorkspaces(page);
  await openPage(page);
  await expect(rows(page)).toHaveCount(10, T10);

  await addViaForm(page, "Nhóm 11", "nhom-11.slack.com");
  await expectError(page.getByTestId("catchup-workspace-error"), "workspace_limit", E_LIMIT);
  await expect(nameInput(page)).toHaveValue("Nhóm 11");
  await expect(hostInput(page)).toHaveValue("nhom-11.slack.com");
  await expect(nameInput(page)).not.toHaveAttribute("aria-invalid", "true");
  await expect(hostInput(page)).not.toHaveAttribute("aria-invalid", "true");
  await expect(rows(page)).toHaveCount(10);

  await removeButton(page, "Nhóm 1").click();
  await page.getByTestId("catchup-workspace-remove-confirm").click();
  await expect(rows(page)).toHaveCount(9, T10);
  await page.getByTestId("catchup-workspace-add").click();
  await expect(rows(page)).toHaveCount(10, T10);
  await expect(rowHosts(page).last()).toHaveText("nhom-11.slack.com");
});

// ---- Xoá workspace ------------------------------------------------------------

test("AC-16 Xoá workspace: xác nhận, huỷ, Escape", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  await addWorkspace(page, WS_A);
  await addWorkspace(page, WS_B);
  const seen = watchRequests(page);
  await openPage(page);
  await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host], T10);

  await removeButton(page, WS_A.name).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText(`Xoá workspace “${WS_A.name}”?`);
  await expect(dialog(page)).toContainText(`Địa chỉ: ${WS_A.host}.`);
  await expect(page.getByTestId("catchup-workspace-remove-cancel")).toBeFocused();
  expect(sent(seen, "DELETE")).toHaveLength(0);

  await page.getByTestId("catchup-workspace-remove-cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host]);

  await removeButton(page, WS_A.name).click();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host]);
  expect(sent(seen, "DELETE")).toHaveLength(0);

  await removeButton(page, WS_A.name).click();
  await page.getByTestId("catchup-workspace-remove-confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(rowHosts(page)).toHaveText([WS_B.host]);
  await expect(rowNames(page)).toHaveText([WS_B.name]);

  await page.reload();
  await expect(rowHosts(page)).toHaveText([WS_B.host], T10);
});

test("AC-17 Không xoá được workspace đang được dùng", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  const id = await addWorkspace(page, WS_A);
  await connectSlack(page, id, FAKE_TOKEN_A);
  const seen = watchRequests(page);
  await openPage(page);

  await removeButton(page, WS_A.name).click();
  await page.getByTestId("catchup-workspace-remove-confirm").click();
  await expectError(page.getByTestId("catchup-workspace-remove-error"), "workspace_in_use", E_IN_USE);
  await expect(dialog(page)).toBeVisible();
  await expect(rowHosts(page)).toHaveText([WS_A.host]);

  // Bấm lại vẫn không bao giờ gửi confirmed: true.
  await page.getByTestId("catchup-workspace-remove-confirm").click();
  await expect.poll(() => sent(seen, "DELETE").length, T10).toBe(2);
  for (const r of sent(seen, "DELETE")) expect(r.postData() ?? "").not.toMatch(/"confirmed"\s*:\s*true/);

  await page.reload();
  await expect(rowHosts(page)).toHaveText([WS_A.host], T10);
});

test("AC-17 Workspace đã bị xoá ở tab khác", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  const id = await addWorkspace(page, WS_A);
  await addWorkspace(page, WS_B);
  await openPage(page);
  await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host], T10);
  await removeWorkspace(page, id);

  await removeButton(page, WS_A.name).click();
  await page.getByTestId("catchup-workspace-remove-confirm").click();
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(page.getByTestId("catchup-workspace-gone")).toHaveText(
    `Workspace “${WS_A.name}” đã bị xoá trước đó. Danh sách đã được cập nhật.`,
  );
  await expect(rowHosts(page)).toHaveText([WS_B.host]);
});

// ---- Địa chỉ AI -------------------------------------------------------------

/** Dạng che của base URL như trang Cài đặt AI đang hiện. */
async function maskedOnAiSettings(page: Page): Promise<string> {
  await page.goto("/admin/ai-settings");
  const masked = page.getByTestId("ai-base-url-masked");
  await expect(masked).toBeVisible(T10);
  return (await masked.innerText()).trim();
}
async function confirmOnScreen(page: Page) {
  await page.getByTestId("catchup-gateway-confirm").click();
  await expectGateway(page, "confirmed");
}

test("AC-18 Trạng thái no_gateway: chưa đặt base URL AI", async ({ page, harness: _harness }) => {
  await openPage(page);
  await expectGateway(page, "no_gateway");
  const notice = page.getByTestId("catchup-gateway-none");
  await expect(notice).toContainText("Chưa có địa chỉ AI dùng được");
  await expect(notice).toContainText("Base URL của LiteLLM chưa được đặt hoặc cần nhập lại.");
  await expect(page.getByTestId("catchup-gateway-settings-link")).toHaveCount(1);
  await expect(page.getByTestId("catchup-gateway-settings-link")).toHaveText("Mở Cài đặt AI");
  await expect(page.getByTestId("catchup-gateway-confirm")).toHaveCount(0);
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toHaveCount(0);
});

test("AC-18 Trạng thái no_gateway: base URL đã lưu cần nhập lại", async ({ page, harness }) => {
  await setBaseUrl(page, URL_A);
  await harness.setAiMasterKey("lost");
  await openPage(page);
  await expectGateway(page, "no_gateway");
  await expect(page.getByTestId("catchup-gateway-none")).toContainText("cần nhập lại");
  await expect(page.getByTestId("catchup-gateway-settings-link")).toHaveCount(1);
  await expect(page.getByTestId("catchup-gateway-confirm")).toHaveCount(0);
});

test("AC-18 Trạng thái not_confirmed: dạng che và dấu vân trùng trang Cài đặt AI", async ({ page, harness: _harness }) => {
  await setBaseUrl(page, URL_A);
  const masked = await maskedOnAiSettings(page);
  await expect(page.getByTestId("ai-base-url-fingerprint")).toContainText(FP_A);

  const bodies: Array<Promise<string>> = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith(`${API}/`)) bodies.push(r.text());
  });
  await openPage(page);
  await expectGateway(page, "not_confirmed");
  await expect(page.getByTestId("catchup-gateway-masked")).toHaveText(masked);
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_A);
  await expect(gateway(page)).toContainText("So hai giá trị này với khối “Base URL của LiteLLM” ở trang Cài đặt AI. Khớp thì xác nhận.");
  await expect(gateway(page)).toContainText(CONSEQUENCE);
  await expect(page.getByTestId("catchup-gateway-confirm")).toHaveText("Xác nhận địa chỉ AI này");
  await expect(page.getByTestId("catchup-gateway-confirmed-at")).toHaveCount(0);

  expect(await page.content()).not.toContain(URL_A);
  const texts = await Promise.all(bodies);
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) expect(text).not.toContain("litellm.corp-test.local");
});

test("AC-18 Trạng thái confirmed: dấu vân và thời điểm, không còn nút xác nhận", async ({ page, harness }) => {
  await harness.setClock(T0);
  await setBaseUrl(page, URL_A);
  await openPage(page);
  await confirmOnScreen(page);

  await page.reload();
  await expectGateway(page, "confirmed");
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_A);
  await expect(page.getByTestId("catchup-gateway-masked")).toBeVisible();
  await expect(page.getByTestId("catchup-gateway-confirmed-at")).toContainText(T0_LOCAL);
  await expect(page.getByTestId("catchup-gateway-confirmed-note")).toHaveText(CONFIRMED_NOTE);
  await expect(page.getByTestId("catchup-gateway-confirm")).toHaveCount(0);
  await expect(page.getByTestId("catchup-gateway-confirmed-fingerprint")).toHaveCount(0);
});

test("AC-18 Trạng thái changed: cảnh báo, dấu vân cũ và mới, nút xác nhận", async ({ page, harness }) => {
  await harness.setClock(T0);
  await setBaseUrl(page, URL_A);
  await openPage(page);
  await confirmOnScreen(page);
  await setBaseUrl(page, URL_B);

  await page.reload();
  await expectGateway(page, "changed");
  const warning = page.getByTestId("catchup-gateway-changed");
  await expect(warning).toContainText("Địa chỉ AI đã đổi sau lần xác nhận trước");
  await expect(warning).toContainText("Tool không gửi nội dung Slack tới AI cho tới khi bạn xác nhận lại.");
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_B);
  await expect(page.getByTestId("catchup-gateway-confirmed-fingerprint")).toContainText(FP_A);
  await expect(page.getByTestId("catchup-gateway-confirmed-at")).toContainText(T0_LOCAL);
  await expect(page.getByTestId("catchup-gateway-confirm")).toBeVisible();
  expect(await page.content()).not.toContain(URL_B);
});

test("AC-19 Xác nhận gateway từ not_confirmed và từ changed", async ({ page, harness: _harness }) => {
  await setBaseUrl(page, URL_A);
  await openPage(page);
  await expectGateway(page, "not_confirmed");

  await confirmOnScreen(page);
  await expect(gateway(page)).toContainText("Đã xác nhận địa chỉ AI.");
  await page.reload();
  await expectGateway(page, "confirmed");

  await setBaseUrl(page, URL_B);
  await page.reload();
  await expectGateway(page, "changed");
  await confirmOnScreen(page);
  await page.reload();
  await expectGateway(page, "confirmed");
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_B);
});

test("AC-19 Base URL vừa đổi sau khi mở trang: không xác nhận, không tự gửi lại", async ({ page, harness: _harness }) => {
  await setBaseUrl(page, URL_A);
  const seen = watchRequests(page);
  await openPage(page);
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_A, T10);
  await setBaseUrl(page, URL_B);

  await page.getByTestId("catchup-gateway-confirm").click();
  await expectError(
    page.getByTestId("catchup-gateway-error"),
    "gateway_changed",
    `Chưa xác nhận: địa chỉ AI vừa đổi sau khi bạn mở trang. Dấu vân mới là ${FP_B}. So lại với trang Cài đặt AI rồi bấm xác nhận lần nữa.`,
  );
  await expectGateway(page, "not_confirmed");
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_B);
  await expect(page.getByTestId("catchup-gateway-confirm")).toBeEnabled();
  expect(sent(seen, "PUT")).toHaveLength(1);
  expect(sent(seen, "PUT")[0].postDataJSON()).toEqual({ fingerprint: FP_A });

  await confirmOnScreen(page);
  await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_B);
  await expect(page.getByTestId("catchup-gateway-error")).toHaveCount(0);
  expect(sent(seen, "PUT")).toHaveLength(2);
});

test("AC-19 Base URL không còn dùng được lúc bấm xác nhận", async ({ page, harness }) => {
  await setBaseUrl(page, URL_A);
  await openPage(page);
  await expectGateway(page, "not_confirmed");
  await harness.setAiMasterKey("lost");

  await page.getByTestId("catchup-gateway-confirm").click();
  await expectGateway(page, "no_gateway");
  await expectError(page.getByTestId("catchup-gateway-error"), "no_gateway", E_GW_GONE);
  await expect(page.getByTestId("catchup-gateway-confirm")).toHaveCount(0);
});

// ---- Đang tải, lỗi tải, lỗi gửi ----------------------------------------------

const SETTINGS = `${API}/admin/settings`;

test("AC-20 Lần tải đầu chưa xong thì báo đang tải", async ({ page, harness: _harness }) => {
  const held = await hold(page, SETTINGS, "GET");
  await page.goto(PAGE_URL);
  const loading = page.getByTestId("catchup-settings-loading");
  await expect(loading).toContainText("Đang tải cài đặt Slack…", T10);
  await expect(page.getByTestId("catchup-domain-block")).toHaveCount(0);
  await expect(page.getByTestId("catchup-workspace-block")).toHaveCount(0);
  await expect(page.getByTestId("catchup-gateway-block")).toHaveCount(0);

  held.release();
  await expect(page.getByTestId("catchup-domain-block")).toBeVisible(T10);
  await expect(page.getByTestId("catchup-workspace-block")).toBeVisible();
  await expect(page.getByTestId("catchup-gateway-block")).toBeVisible();
  await expect(loading).toHaveCount(0);
});

const LOAD_FAILURES = [
  { title: "lỗi mạng", how: "network" as const },
  { title: "server trả 500", how: { status: 500, error: "internal" } },
];
for (const f of LOAD_FAILURES) {
  test(`AC-20 Tải lỗi (${f.title}) có nút Thử lại`, async ({ page, harness: _harness }) => {
    const repair = await breakApi(page, SETTINGS, "GET", f.how);
    await page.goto(PAGE_URL);
    const error = page.getByTestId("catchup-settings-error");
    await expect(error).toContainText("Không tải được cài đặt Slack", T10);
    await expect(error).toContainText("Kiểm tra app còn chạy rồi thử lại.");
    await expect(page.getByTestId("catchup-domain-block")).toHaveCount(0);

    await repair();
    await page.getByTestId("catchup-settings-retry").click();
    await expect(page.getByTestId("catchup-domain-block")).toBeVisible(T10);
    await expect(page.getByTestId("catchup-workspace-block")).toBeVisible();
    await expect(page.getByTestId("catchup-gateway-block")).toBeVisible();
    await expect(error).toHaveCount(0);
  });
}

/** Trong lúc gửi: nút khoá, đổi chữ, bấm thêm không sinh request thứ hai. */
async function expectSending(button: Locator, label: string, count: () => number) {
  await expect(button).toBeDisabled(T10);
  await expect(button).toHaveText(label);
  await button.click({ force: true });
  await expect.poll(count).toBe(1);
}

test("AC-20 Đang lưu domain và đang thêm workspace: chỉ một request", async ({ page, harness: _harness }) => {
  await openPage(page);

  const domain = await hold(page, `${API}/admin/domain`, "PUT");
  await saveDomain(page, "tencongty.enterprise.slack.com");
  await expectSending(page.getByTestId("catchup-domain-save"), "Đang lưu…", domain.count);
  await domainInput(page).press("Enter");
  domain.release();
  await expectSavedDomain(page, ORG);
  expect(domain.count()).toBe(1);

  const add = await hold(page, `${API}/admin/workspaces`, "POST");
  await addViaForm(page, WS_A.name, WS_A.host);
  await expectSending(page.getByTestId("catchup-workspace-add"), "Đang thêm…", add.count);
  await hostInput(page).press("Enter");
  add.release();
  await expect(rowHosts(page)).toHaveText([WS_A.host], T10);
  expect(add.count()).toBe(1);
});

test("AC-20 Đang xoá workspace và đang xác nhận gateway: chỉ một request", async ({ page, harness: _harness }) => {
  await setDomain(page, ORG);
  const id = await addWorkspace(page, WS_A);
  await setBaseUrl(page, URL_A);
  await openPage(page);

  const remove = await hold(page, `${API}/admin/workspaces/${id}`, "DELETE");
  await removeButton(page, WS_A.name).click();
  await page.getByTestId("catchup-workspace-remove-confirm").click();
  await expectSending(page.getByTestId("catchup-workspace-remove-confirm"), "Đang xoá…", remove.count);
  remove.release();
  await expect(rows(page)).toHaveCount(0, T10);
  expect(remove.count()).toBe(1);

  const confirm = await hold(page, `${API}/admin/gateway-confirmation`, "PUT");
  await page.getByTestId("catchup-gateway-confirm").click();
  await expectSending(page.getByTestId("catchup-gateway-confirm"), "Đang xác nhận…", confirm.count);
  confirm.release();
  await expectGateway(page, "confirmed");
  expect(confirm.count()).toBe(1);
});

const SEND_FAILURES = [
  { title: "lỗi mạng", how: "network" as const },
  { title: "server trả 500", how: { status: 500, error: "internal" } },
  { title: "mã lỗi lạ", how: { status: 409, error: "ma_la_chua_biet" } },
];
for (const f of SEND_FAILURES) {
  test(`AC-20 Gửi lỗi (${f.title}) khi lưu domain và thêm workspace: giữ chữ đã gõ, thử lại được`, async ({ page, harness: _harness }) => {
    await openPage(page);

    const repairDomain = await breakApi(page, `${API}/admin/domain`, "PUT", f.how);
    await saveDomain(page, ORG);
    await expectError(page.getByTestId("catchup-domain-error"), "failed", E_DOMAIN_FAILED);
    await expect(domainInput(page)).toHaveValue(ORG);
    await expect(page.getByTestId("catchup-domain-state")).toHaveAttribute("data-state", "not_set");
    await repairDomain();
    await page.getByTestId("catchup-domain-save").click();
    await expectSavedDomain(page, ORG);
    await expect(page.getByTestId("catchup-domain-error")).toHaveCount(0);

    const repairAdd = await breakApi(page, `${API}/admin/workspaces`, "POST", f.how);
    await addViaForm(page, WS_A.name, WS_A.host);
    await expectError(page.getByTestId("catchup-workspace-error"), "failed", E_ADD_FAILED);
    await expect(nameInput(page)).toHaveValue(WS_A.name);
    await expect(hostInput(page)).toHaveValue(WS_A.host);
    await expect(rows(page)).toHaveCount(0);
    await repairAdd();
    await page.getByTestId("catchup-workspace-add").click();
    await expect(rowHosts(page)).toHaveText([WS_A.host], T10);
    await expect(page.getByTestId("catchup-workspace-error")).toHaveCount(0);
  });

  test(`AC-20 Gửi lỗi (${f.title}) khi xoá workspace và xác nhận gateway: dữ liệu còn nguyên, thử lại được`, async ({ page, harness: _harness }) => {
    await setDomain(page, ORG);
    const id = await addWorkspace(page, WS_A);
    await setBaseUrl(page, URL_A);
    await openPage(page);

    const repairRemove = await breakApi(page, `${API}/admin/workspaces/${id}`, "DELETE", f.how);
    await removeButton(page, WS_A.name).click();
    await page.getByTestId("catchup-workspace-remove-confirm").click();
    await expectError(page.getByTestId("catchup-workspace-remove-error"), "failed", E_REMOVE_FAILED);
    await expect(rowHosts(page)).toHaveText([WS_A.host]);
    await repairRemove();
    await page.getByTestId("catchup-workspace-remove-confirm").click();
    await expect(dialog(page)).toHaveCount(0, T10);
    await expect(rows(page)).toHaveCount(0);

    const repairConfirm = await breakApi(page, `${API}/admin/gateway-confirmation`, "PUT", f.how);
    await page.getByTestId("catchup-gateway-confirm").click();
    await expectError(page.getByTestId("catchup-gateway-error"), "failed", E_GW_FAILED);
    await expectGateway(page, "not_confirmed");
    await expect(page.getByTestId("catchup-gateway-fingerprint")).toContainText(FP_A);
    await repairConfirm();
    await confirmOnScreen(page);
  });
}
