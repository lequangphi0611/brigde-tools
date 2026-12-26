// @story: 175
import { test, expect, type Harness, type SlackChannelSeed } from "../support/harness";
import type { APIResponse, BrowserContext, Page, Request, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };

const TOOL = "slack-catchup";
const PAGE_URL = "/slack-catchup/channels";
const API = "/api/slack-catchup";
const CHANNELS = `${API}/channels`;
const CHECK = `${API}/selection/check`;
const PASSWORD = "mat-khau-thanh-vien-1";

const ORG = "tencongty.enterprise.slack.com";
const WS_A = { name: "Dự án A", host: "duan-a.slack.com" };
const WS_B = { name: "Dự án B", host: "duan-b.slack.com" };
/** Token giả của hai workspace trong `FAKE_SLACK_WORKSPACES`; không phải token thật. */
const TOKEN_A = "xoxp-fake-workspace-a-0000000000000000AAAA";
const TOKEN_B = "xoxp-fake-workspace-b-0000000000000000BBBB";

/** Channel có sẵn của Slack giả. `FAKE_SHARED` ở cả hai workspace, `DOI_TAC` chung với tổ chức khác. */
const DU_AN_A = "C0FAKEA001";
const NOI_BO_A = "G0FAKEA002";
const DU_AN_B = "C0FAKEB001";
const DOI_TAC = "C0FAKEB002";
const FAKE_SHARED = "C0FAKEAB01";

const seedDuAnA: SlackChannelSeed = { id: DU_AN_A, name: "du-an-a" };
const seedNoiBoA: SlackChannelSeed = { id: NOI_BO_A, name: "noi-bo-a", isPrivate: true };
const seedShared: SlackChannelSeed = { id: FAKE_SHARED, name: "thong-bao-chung", isOrgShared: true };
const seedDuAnB: SlackChannelSeed = { id: DU_AN_B, name: "du-an-b" };

// ---- Copy (mục "UI (175f)") -------------------------------------------------

const TITLE = "Chọn channel";
const LEAD = "Chọn những channel cần xem lại và khoảng ngày bạn nghỉ. Bridge Tools chỉ đọc channel bạn chọn.";
const LOADING = "Đang hỏi Slack danh sách channel của bạn… Có thể mất tới khoảng 20 giây.";
const KEPT = "Lựa chọn của bạn vẫn còn.";
const RELOAD_ERROR =
  "Không tải lại được danh sách, đang hiện danh sách lấy trước đó. Bấm “Tải lại” để thử lần nữa; vẫn lỗi thì báo admin.";
const NONE_SELECTABLE = "Hiện không có channel nào chọn được. Lý do ghi ở từng dòng.";
const EXTERNAL = "Chung với tổ chức khác nên không gửi tới AI. Hãy đọc channel này trên Slack.";
const UNKNOWN_SHARING = "Slack không cho biết channel này có chung với tổ chức khác không, nên không gửi tới AI. Hãy đọc channel này trên Slack.";
const FULL = "Đã đủ, bỏ bớt một channel thì mới chọn được channel khác.";
const HINT_DATE = "Tính theo giờ Việt Nam, gồm cả hai ngày.";
const NO_CHANNEL = "Chưa chọn channel nào. Chọn ít nhất một channel trong danh sách.";
const CHECK_FAILED = "Không kiểm tra được. Lựa chọn của bạn vẫn còn; thử lại, vẫn lỗi thì báo admin.";
const NOT_READ = "Bridge Tools mới kiểm tra, chưa đọc tin nào và chưa có memo.";
const count = (n: number, max = 5) => `Đã chọn ${n}/${max} channel.`;
const nothingChosen = (max: number) => `Chưa chọn channel nào. Chọn trong danh sách, tối đa ${max} channel.`;
const notMember = (ws: string) =>
  `Không còn thấy channel này ở “${ws}”: có thể bạn đã rời channel hoặc channel đã được lưu trữ. Bỏ ra để kiểm tra tiếp.`;
const P_EXTERNAL = "Chung với tổ chức khác nên không gửi tới AI. Bỏ ra để kiểm tra tiếp.";
const P_UNKNOWN = "Slack không cho biết channel này có chung với tổ chức khác không, nên không gửi tới AI. Bỏ ra để kiểm tra tiếp.";
const P_DUPLICATE = "Channel này trùng với một channel khác bạn đã chọn (một channel có ở hai workspace). Bỏ một trong hai.";
const unchecked = (ws: string) => `Chưa kiểm được channel này vì chưa đọc được “${ws}”.`;

const S_NOT_CONNECTED = "Channel của workspace này chưa hiện trong danh sách. Không cần đọc workspace này thì cứ bỏ qua.";
const S_REENTRY = "Kết nối này không còn dùng được, cần dán lại token. Lý do cụ thể có ở trang Kết nối Slack.";
const S_UNREACHABLE = "Bridge Tools chưa gọi được tới Slack. Bấm “Tải lại”; vẫn lỗi thì báo admin.";
const S_ERROR = "Slack trả về lỗi khác nên chưa lấy được channel. Chờ ít phút rồi bấm “Tải lại”.";
const S_RATE = "Slack đang giới hạn số lần gọi. Chờ 45 giây rồi bấm “Tải lại”.";
const S_TIMEOUT = "Lấy danh sách channel quá lâu nên đã dừng. Bấm “Tải lại” để thử lần nữa.";
const S_TOO_MANY =
  "Workspace này có quá nhiều channel nên Bridge Tools chưa đọc được, tải lại cũng vậy. Cần đọc workspace này thì báo admin.";

// ---- Dựng dữ liệu (mọi lời gọi đều phải 2xx) --------------------------------

const JSON_HEADERS = { "content-type": "application/json" };

async function ok(res: APIResponse, what: string) {
  expect(res.status(), `${what}: ${await res.text()}`).toBe(200);
}
async function setDomain(page: Page) {
  await ok(await page.request.fetch(`${API}/admin/domain`, { method: "PUT", headers: JSON_HEADERS, data: { domain: ORG } }), "đặt domain");
}
async function addWorkspace(page: Page, ws: { name: string; host: string }): Promise<number> {
  const res = await page.request.fetch(`${API}/admin/workspaces`, { method: "POST", headers: JSON_HEADERS, data: ws });
  await ok(res, `thêm workspace ${ws.host}`);
  const view = (await res.json()) as { workspaces: Array<{ id: number; host: string }> };
  return view.workspaces.find((w) => w.host === ws.host)!.id;
}
async function removeWorkspace(page: Page, id: number) {
  await ok(await page.request.fetch(`${API}/admin/workspaces/${id}`, { method: "DELETE", headers: JSON_HEADERS, data: { confirmed: true } }), "xoá workspace");
}
async function connectSlack(page: Page, id: number, token: string) {
  await ok(await page.request.fetch(`${API}/connections/${id}`, { method: "PUT", headers: JSON_HEADERS, data: { token } }), "kết nối Slack");
}
async function checkSlack(page: Page, id: number) {
  await ok(await page.request.fetch(`${API}/connections/${id}/check`, { method: "POST", headers: JSON_HEADERS, data: {} }), "kiểm tra token");
}
/** Domain tổ chức + hai workspace giả, A thêm trước, chưa kết nối. */
async function seedTwo(page: Page) {
  await setDomain(page);
  const a = await addWorkspace(page, WS_A);
  const b = await addWorkspace(page, WS_B);
  return { a, b };
}
async function seedConnected(page: Page) {
  const ids = await seedTwo(page);
  await connectSlack(page, ids.a, TOKEN_A);
  await connectSlack(page, ids.b, TOKEN_B);
  return ids;
}
/** `n` channel công khai tên `kenh-01`, `kenh-02`… */
const manyChannels = (n: number): SlackChannelSeed[] =>
  Array.from({ length: n }, (_, i) => ({ id: `C0KENH${String(i + 1).padStart(4, "0")}`, name: `kenh-${String(i + 1).padStart(3, "0")}` }));

async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}

// ---- Tương tác như người dùng -----------------------------------------------

const root = (page: Page) => page.getByTestId("catchup-channels-page");
const rows = (page: Page) => page.getByTestId("catchup-channel");
const row = (page: Page, ws: number, channel: string) =>
  page.locator(`[data-testid="catchup-channel"][data-workspace-id="${ws}"][data-channel-id="${channel}"]`);
const box = (page: Page, ws: number, channel: string) => row(page, ws, channel).getByTestId("catchup-channel-checkbox");
const chosen = (page: Page) => page.getByTestId("catchup-selected");
const picked = (page: Page, ws: number, channel: string) =>
  page.locator(`[data-testid="catchup-selected"][data-workspace-id="${ws}"][data-channel-id="${channel}"]`);
const removeButton = (page: Page, ws: number, channel: string) => picked(page, ws, channel).getByTestId("catchup-selected-remove");
const source = (page: Page, ws: number) =>
  page.getByTestId("catchup-sources").locator(`[data-testid="catchup-source"][data-workspace-id="${ws}"]`);
const selection = (page: Page) => page.getByTestId("catchup-selection");
const countLine = (page: Page) => page.getByTestId("catchup-selection-count");
const from = (page: Page) => page.getByTestId("catchup-range-from");
const to = (page: Page) => page.getByTestId("catchup-range-to");
const rangeError = (page: Page) => page.getByTestId("catchup-range-error");
const checkButton = (page: Page) => page.getByTestId("catchup-selection-check");
const checkOk = (page: Page) => page.getByTestId("catchup-check-ok");
const checkError = (page: Page) => page.getByTestId("catchup-check-error");
const reloadButton = (page: Page) => page.getByTestId("catchup-channels-reload");
const search = (page: Page) => page.getByTestId("catchup-channel-search");

async function openPage(page: Page) {
  await page.goto(PAGE_URL);
  await expect(root(page)).toBeVisible(T10);
}
async function openList(page: Page) {
  await openPage(page);
  await expect(page.getByTestId("catchup-channel-list")).toBeVisible(T10);
}
/** Bấm “Tải lại” và đợi server trả lời. */
async function reload(page: Page) {
  const done = page.waitForResponse((r) => new URL(r.url()).pathname === CHANNELS, T10);
  await reloadButton(page).click();
  await done;
  await expect(reloadButton(page)).toHaveText("Tải lại", T10);
}
/** Rời màn sang “Kết nối Slack” rồi quay lại, không tải lại cả trang. */
async function leaveAndReturn(page: Page) {
  await page.getByTestId("nav-catchup-connections").click();
  await expect(page).toHaveURL(/\/slack-catchup\/connections$/, T10);
  await page.getByTestId("nav-catchup-channels").click();
  await expect(page).toHaveURL(/\/slack-catchup\/channels$/, T10);
}
async function pick(page: Page, ...channels: Array<[number, string]>) {
  for (const [ws, channel] of channels) {
    await box(page, ws, channel).check();
    await expect(picked(page, ws, channel)).toBeVisible();
  }
}
async function setDates(page: Page, start: string, end: string) {
  await from(page).fill(start);
  await to(page).fill(end);
}
const channelIds = (page: Page, testid: string) =>
  page.getByTestId(testid).evaluateAll((els) => els.map((e) => e.getAttribute("data-channel-id")));

/** Ghi mọi request của trang tới API của tool. */
function watchRequests(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith(`${API}/`)) seen.push(r);
  });
  return seen;
}
const sent = (seen: Request[], method: string, path: string) =>
  seen.filter((r) => r.method() === method && new URL(r.url()).pathname === path).length;

/** Giữ mọi request khớp `path` + `method` tới khi gọi `release`, rồi cho đi tiếp. `stop` gỡ. */
async function hold(page: Page, path: string, method: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const matches = (url: URL) => url.pathname === path;
  const handler = async (route: Route) => {
    if (route.request().method() !== method) return route.fallback();
    await gate;
    // Trang có thể đã huỷ request trong lúc chờ.
    await route.continue().catch(() => undefined);
  };
  await page.route(matches, handler);
  return { release, stop: () => page.unroute(matches, handler) };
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
interface ListBody {
  sources: Array<{ workspaceId: number; name: string; state: string; reason?: string }>;
  channels: Array<{ workspaceId: number }>;
  limits: { maxChannels: number };
}
/** Sửa câu trả lời thật của GET channels (tình huống Slack giả không dựng được); trả hàm gỡ. */
async function rewriteList(page: Page, change: (body: ListBody) => ListBody) {
  const matches = (url: URL) => url.pathname === CHANNELS;
  const handler = async (route: Route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: change((await response.json()) as ListBody) });
  };
  await page.route(matches, handler);
  return () => page.unroute(matches, handler);
}

// ---- AC-10: vào màn từ shell -------------------------------------------------

test("AC-10 Vào màn từ shell", async ({ page, harness: _harness }) => {
  await page.goto("/");
  const group = page.getByTestId("app-sidebar").locator(`li[data-tool="${TOOL}"]`);
  await expect(group).toBeVisible(T10);
  await expect
    .poll(() => page.getByTestId("app-sidebar").locator('[data-testid^="nav-catchup-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10)
    .toEqual(["nav-catchup-channels", "nav-catchup-memos", "nav-catchup-connections", "nav-catchup-settings"]);

  const nav = page.getByTestId("app-sidebar").getByTestId("nav-catchup-channels");
  await expect(nav).toHaveText(/Chọn channel/);
  await nav.click();
  await expect(page).toHaveURL(/\/slack-catchup\/channels$/, T10);
  await expect(nav).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-catchup-connections")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-catchup-settings")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible(T10);
  await expect(root(page)).toContainText(LEAD);
});

test("AC-10 Member mở thẳng URL: trang chưa được cấp quyền", async ({ page, context, baseURL, harness }) => {
  await harness.createAccount({ username: "an", password: PASSWORD, role: "member" });
  await harness.setAccess("an", [{ tool: "translator", projects: ["org:fake/1"] }]);
  await actAs(harness, context, baseURL!, "an");
  const seen = watchRequests(page);

  await page.goto(PAGE_URL);
  const noAccess = page.getByTestId("no-access-page");
  await expect(noAccess).toBeVisible(T10);
  await expect(noAccess).toHaveAttribute("data-tool", TOOL);
  await expect(page).toHaveURL(/\/slack-catchup\/channels$/);
  await expect(page.getByTestId("nav-catchup-channels")).toHaveCount(0);
  await expect(root(page)).toHaveCount(0);
  expect(seen.map((r) => r.url())).toEqual([]);
});

// ---- AC-11: chưa có gì để chọn -------------------------------------------------

async function expectNothingToChoose(page: Page) {
  await expect(search(page)).toHaveCount(0);
  await expect(page.getByTestId("catchup-channel-list")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(from(page)).toHaveCount(0);
  await expect(to(page)).toHaveCount(0);
  await expect(checkButton(page)).toHaveCount(0);
}

test("AC-11 Chưa có workspace nào: nói việc cần làm trước, admin có link Cài đặt Slack", async ({ page, harness: _harness }) => {
  await openPage(page);
  const empty = page.getByTestId("catchup-channels-no-workspace");
  await expect(empty).toBeVisible(T10);
  await expect(empty).toContainText("Chưa có workspace nào được phép");
  await expect(empty).toContainText("Admin cần thêm workspace vào danh sách trước. Sau đó bạn kết nối Slack rồi chọn channel ở đây.");
  await expectNothingToChoose(page);
  await expect(reloadButton(page)).toBeVisible();

  const link = page.getByTestId("catchup-channels-settings-link");
  await expect(link).toHaveText("Mở Cài đặt Slack");
  await link.click();
  await expect(page).toHaveURL(/\/slack-catchup\/admin$/, T10);
});

test("AC-11 Không workspace nào đọc được: nêu từng workspace, không có ô tìm, ô ngày, nút kiểm", async ({ page, harness }) => {
  const { a, b } = await seedTwo(page);
  await connectSlack(page, a, TOKEN_A);
  await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], TOKEN_A);

  await openPage(page);
  const none = page.getByTestId("catchup-channels-none");
  await expect(none).toBeVisible(T10);
  await expect(none).toContainText("Chưa đọc được workspace nào");
  await expect(none).toContainText("Vì vậy chưa có channel để chọn. Chỉ cần xử lý được một workspace dưới đây là chọn được.");
  await expect(source(page, a)).toContainText(S_ERROR);
  await expect(source(page, b)).toContainText(S_NOT_CONNECTED);
  await expectNothingToChoose(page);
  await expect(selection(page)).toHaveCount(0);

  await reload(page);
  await expect(rows(page)).toHaveCount(3, T10);
  await expect(none).toHaveCount(0);
  await expect(checkButton(page)).toBeVisible();
});

test("AC-11 Workspace đọc được nhưng không ở channel nào", async ({ page, harness }) => {
  const { a } = await seedTwo(page);
  await connectSlack(page, a, TOKEN_A);
  await harness.setSlackChannels(TOKEN_A, []);

  await openPage(page);
  const empty = page.getByTestId("catchup-channels-empty");
  await expect(empty).toBeVisible(T10);
  await expect(empty).toContainText("Không có channel nào để chọn");
  await expect(empty).toContainText(
    "Bạn chưa ở channel nào trong các workspace đọc được. Vào channel cần xem trên Slack rồi bấm “Tải lại”.",
  );
  await expectNothingToChoose(page);
  await expect(reloadButton(page)).toBeVisible();
});

// ---- AC-12: danh sách channel ----------------------------------------------------

test("AC-12 Một danh sách cho mọi workspace, channel dùng chung một dòng", async ({ page, harness: _harness }) => {
  const { a, b } = await seedConnected(page);
  await openList(page);

  await expect(page.getByRole("heading", { level: 2, name: "Channel", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Lựa chọn của bạn", exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(5);
  expect(await channelIds(page, "catchup-channel")).toEqual([DOI_TAC, DU_AN_A, DU_AN_B, NOI_BO_A, FAKE_SHARED]);
  await expect(page.getByTestId("catchup-channel-name")).toHaveText(["#doi-tac", "#du-an-a", "#du-an-b", "#noi-bo-a", "#thong-bao-chung"]);
  await expect(page.getByTestId("catchup-channel-count")).toHaveText("5 channel");
  await expect(row(page, a, DU_AN_A).getByTestId("catchup-channel-workspace")).toHaveText(WS_A.name);
  await expect(row(page, b, DU_AN_B).getByTestId("catchup-channel-workspace")).toHaveText(WS_B.name);

  await expect(row(page, a, NOI_BO_A).getByTestId("catchup-channel-private")).toHaveText("Riêng tư");
  await expect(page.getByTestId("catchup-channel-private")).toHaveCount(1);

  const shared = row(page, a, FAKE_SHARED);
  await expect(shared.getByTestId("catchup-channel-workspace")).toHaveText(`${WS_A.name} · cũng có ở ${WS_B.name}`);
  await expect(shared).toHaveAttribute("data-selectable", "true");
  await expect(shared).toHaveAttribute("data-selected", "false");
  // Cả dòng là nhãn của ô tick.
  await shared.getByTestId("catchup-channel-name").click();
  await expect(box(page, a, FAKE_SHARED)).toBeChecked();
  await expect(shared).toHaveAttribute("data-selected", "true");
  await expect(countLine(page)).toHaveText(count(1));
});

test("AC-12 Hai channel trùng tên ở hai workspace: hai dòng chọn riêng", async ({ page, harness }) => {
  const { a, b } = await seedConnected(page);
  await harness.setSlackChannels(TOKEN_B, [{ id: DU_AN_B, name: "du-an-a" }]);
  await openList(page);

  await expect(page.getByTestId("catchup-channel-name").filter({ hasText: /^#du-an-a$/ })).toHaveCount(2);
  await pick(page, [b, DU_AN_B]);
  await expect(box(page, a, DU_AN_A)).not.toBeChecked();
  await expect(row(page, a, DU_AN_A)).toHaveAttribute("data-selected", "false");
  await expect(chosen(page)).toHaveCount(1);
  await expect(picked(page, b, DU_AN_B)).toContainText("#du-an-a");
  await expect(picked(page, b, DU_AN_B)).toContainText(WS_B.name);
});

test("AC-12 Channel không có tên: nói không có tên và hiện mã", async ({ page, harness }) => {
  const { a } = await seedConnected(page);
  await harness.setSlackChannels(TOKEN_A, [{ id: "C0NONAME01", name: "" }]);
  await openList(page);

  const unnamed = row(page, a, "C0NONAME01");
  await expect(unnamed.getByTestId("catchup-channel-name")).toHaveText("Channel không có tên C0NONAME01");
  await pick(page, [a, "C0NONAME01"]);
  await expect(picked(page, a, "C0NONAME01")).toContainText("Channel không có tên C0NONAME01");
});

// ---- AC-13: workspace chưa đọc được ----------------------------------------------

interface Unreadable {
  title: string;
  state: "not_connected" | "needs_reentry" | "failed";
  reason?: string;
  label: string;
  message: string;
  exit: "connect" | "reload" | "none";
  /** Trả hàm gỡ nếu tình huống giả ở trình duyệt. */
  arrange: (harness: Harness, page: Page, b: number) => Promise<(() => Promise<unknown>) | void>;
}
const failB =
  (failure: Parameters<Harness["failSlack"]>[0][number]) =>
  async (harness: Harness, page: Page, b: number) => {
    await connectSlack(page, b, TOKEN_B);
    await harness.failSlack([failure], TOKEN_B);
  };

const UNREADABLE: Unreadable[] = [
  { title: "not_connected", state: "not_connected", label: "Chưa kết nối", message: S_NOT_CONNECTED, exit: "connect", arrange: async () => {} },
  {
    title: "needs_reentry",
    state: "needs_reentry",
    label: "Cần nhập lại",
    message: S_REENTRY,
    exit: "connect",
    arrange: async (harness, page, b) => {
      await connectSlack(page, b, TOKEN_B);
      await harness.failSlack([{ kind: "slack_error", code: "token_revoked" }], TOKEN_B);
      await checkSlack(page, b);
    },
  },
  {
    title: "slack_unreachable",
    state: "failed",
    reason: "slack_unreachable",
    label: "Chưa đọc được",
    message: S_UNREACHABLE,
    exit: "reload",
    arrange: failB({ kind: "unreachable", reason: "refused" }),
  },
  {
    title: "slack_error",
    state: "failed",
    reason: "slack_error",
    label: "Chưa đọc được",
    message: S_ERROR,
    exit: "reload",
    arrange: failB({ kind: "slack_error", code: "internal_error" }),
  },
  {
    title: "slack_rate_limited",
    state: "failed",
    reason: "slack_rate_limited",
    label: "Chưa đọc được",
    message: S_RATE,
    exit: "reload",
    // Từ 20 giây trở lên server trả ngay, không chờ.
    arrange: failB({ kind: "rate_limited", retryAfterSec: 45 }),
  },
  {
    title: "timeout",
    state: "failed",
    reason: "timeout",
    label: "Chưa đọc được",
    message: S_TIMEOUT,
    exit: "reload",
    arrange: async (_harness, page, b) => {
      await connectSlack(page, b, TOKEN_B);
      return rewriteList(page, (body) => ({
        ...body,
        sources: body.sources.map((s) => (s.workspaceId === b ? { workspaceId: b, name: s.name, state: "failed", reason: "timeout" } : s)),
        channels: body.channels.filter((c) => c.workspaceId !== b),
      }));
    },
  },
  {
    title: "too_many_channels",
    state: "failed",
    reason: "too_many_channels",
    label: "Chưa đọc được",
    message: S_TOO_MANY,
    exit: "none",
    arrange: async (harness, page, b) => {
      await connectSlack(page, b, TOKEN_B);
      await harness.setSlackChannels(TOKEN_B, manyChannels(101));
    },
  },
];

for (const u of UNREADABLE) {
  test(`AC-13 Workspace chưa đọc được: ${u.title}`, async ({ page, harness }) => {
    const { a, b } = await seedTwo(page);
    await connectSlack(page, a, TOKEN_A);
    const restore = await u.arrange(harness, page, b);
    await openList(page);

    const block = source(page, b);
    await expect(block).toHaveAttribute("data-state", u.state);
    if (u.reason) await expect(block).toHaveAttribute("data-reason", u.reason);
    await expect(block.getByTestId("catchup-source-name")).toHaveText(WS_B.name);
    await expect(block).toContainText(u.label);
    await expect(block).toContainText(u.message);
    await expect(source(page, a)).toHaveCount(0);
    await expect(row(page, b, DU_AN_B)).toHaveCount(0);
    await pick(page, [a, DU_AN_A]);

    const connect = block.getByTestId("catchup-source-connect");
    if (u.exit === "connect") {
      await expect(connect).toHaveText("Kết nối Slack");
      await connect.click();
      await expect(page).toHaveURL(/\/slack-catchup\/connections$/, T10);
      return;
    }
    await expect(connect).toHaveCount(0);
    await expect(block.getByRole("button")).toHaveCount(0);
    if (u.exit === "reload") {
      await restore?.();
      await reload(page);
      await expect(row(page, b, DU_AN_B)).toBeVisible(T10);
      await expect(source(page, b)).toHaveCount(0);
      await expect(picked(page, a, DU_AN_A)).toBeVisible();
    }
  });
}

// ---- AC-14: channel không chọn được ------------------------------------------------

test("AC-14 Channel chung với tổ chức khác hoặc Slack không nói rõ: thấy nhưng không chọn được", async ({ page, harness }) => {
  const { a, b } = await seedConnected(page);
  await harness.setSlackChannels(TOKEN_B, [
    { id: DOI_TAC, name: "doi-tac", isExtShared: true },
    { id: "C0CHUARO01", name: "chua-ro", isExtShared: null },
  ]);
  await openList(page);

  for (const [channel, reason, text] of [
    [DOI_TAC, "channel_external", EXTERNAL],
    ["C0CHUARO01", "channel_sharing_unknown", UNKNOWN_SHARING],
  ] as const) {
    const blocked = row(page, b, channel);
    await expect(blocked).toHaveAttribute("data-selectable", "false");
    await expect(blocked.getByTestId("catchup-channel-blocked")).toHaveAttribute("data-reason", reason);
    await expect(blocked.getByTestId("catchup-channel-blocked")).toHaveText(text);
    await expect(box(page, b, channel)).toBeDisabled();
    await expect(box(page, b, channel)).toHaveAccessibleDescription(text);
    await blocked.getByTestId("catchup-channel-name").click({ force: true });
    await expect(box(page, b, channel)).not.toBeChecked();
  }
  await expect(chosen(page)).toHaveCount(0);
  await expect(row(page, a, DU_AN_A)).toHaveAttribute("data-selectable", "true");
  await expect(row(page, a, DU_AN_A).getByTestId("catchup-channel-blocked")).toHaveCount(0);
  await expect(page.getByTestId("catchup-channels-none-selectable")).toHaveCount(0);

  await harness.setSlackChannels(TOKEN_A, [{ ...seedDuAnA, isExtShared: null }]);
  await reload(page);
  await expect(page.getByTestId("catchup-channels-none-selectable")).toHaveText(NONE_SELECTABLE, T10);
});

// ---- AC-15: tìm theo tên -------------------------------------------------------------

test("AC-15 Tìm theo tên: bỏ qua hoa thường, dấu, dấu #, khoảng trắng như dấu gạch", async ({ page, harness: _harness }) => {
  const { a, b } = await seedConnected(page);
  const seen = watchRequests(page);
  await openList(page);
  await pick(page, [a, NOI_BO_A]);

  await expect(page.getByLabel("Tìm theo tên channel", { exact: true })).toBeVisible();
  await search(page).fill("  #Dự Án ");
  await expect(page.getByTestId("catchup-channel-name")).toHaveText(["#du-an-a", "#du-an-b"]);
  await expect(page.getByTestId("catchup-channel-count")).toHaveText("2 trên 5 channel");
  await expect(row(page, b, DU_AN_B)).toBeVisible();
  await expect(picked(page, a, NOI_BO_A)).toContainText("#noi-bo-a");
  await expect(countLine(page)).toHaveText(count(1));
  expect(sent(seen, "GET", CHANNELS)).toBe(1);
});

test("AC-15 Tìm không thấy: nói vậy, xoá chữ tìm thì danh sách đủ trở lại", async ({ page, harness: _harness }) => {
  await seedConnected(page);
  await openList(page);

  await search(page).fill("khong-co");
  await expect(page.getByTestId("catchup-search-empty")).toContainText("Không có channel nào có tên chứa “khong-co”.");
  await expect(rows(page)).toHaveCount(0);
  const clear = page.getByTestId("catchup-search-clear");
  await expect(clear).toHaveText("Xoá chữ tìm");
  await clear.click();
  await expect(search(page)).toHaveValue("");
  await expect(search(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(5);
  await expect(page.getByTestId("catchup-search-empty")).toHaveCount(0);
});

// ---- AC-16: tối đa theo hạn mức ----------------------------------------------------

for (const max of [5, 2]) {
  test(`AC-16 Chọn tối đa theo hạn mức: ${max} channel`, async ({ page, harness }) => {
    const { a } = await seedTwo(page);
    await connectSlack(page, a, TOKEN_A);
    await harness.setSlackChannels(TOKEN_A, manyChannels(7));
    // Hạn mức thật là 5; ca còn lại kiểm web lấy số từ `limits`.
    if (max !== 5) await rewriteList(page, (body) => ({ ...body, limits: { ...body.limits, maxChannels: max } }));
    await openList(page);
    const ids = manyChannels(7).map((c) => c.id);

    await expect(countLine(page)).toHaveText(count(0, max));
    await expect(page.getByTestId("catchup-selected-empty")).toHaveText(nothingChosen(max));
    await expect(page.getByTestId("catchup-selection-full")).toHaveCount(0);
    for (const id of ids.slice(0, max)) await pick(page, [a, id]);

    await expect(countLine(page)).toHaveText(count(max, max));
    await expect(chosen(page)).toHaveCount(max);
    await expect(page.getByTestId("catchup-selection-full")).toHaveText(FULL);
    for (const id of ids.slice(max)) await expect(box(page, a, id)).toBeDisabled();
    await expect(box(page, a, ids[max]!)).toHaveAccessibleDescription(FULL);
    await expect(row(page, a, ids[max]!)).toHaveAttribute("data-selectable", "true");
    await expect(box(page, a, ids[0]!)).toBeEnabled();
    await expect(picked(page, a, ids[0]!)).toContainText("#kenh-001");
    await expect(picked(page, a, ids[0]!)).toContainText(WS_A.name);

    // Bỏ một cái ở khung: focus sang nút bỏ kế tiếp, rồi chọn thêm được.
    const [first, second] = (await channelIds(page, "catchup-selected")) as [string, string];
    const name = manyChannels(7).find((c) => c.id === first)!.name;
    await page.getByRole("button", { name: `Bỏ #${name} của ${WS_A.name}`, exact: true }).click();
    await expect(picked(page, a, first)).toHaveCount(0);
    await expect(removeButton(page, a, second)).toBeFocused();
    await expect(box(page, a, first)).not.toBeChecked();
    await expect(countLine(page)).toHaveText(count(max - 1, max));
    await expect(page.getByTestId("catchup-selection-full")).toHaveCount(0);
    await pick(page, [a, ids[max]!]);
    await expect(countLine(page)).toHaveText(count(max, max));
  });
}

// ---- AC-17: khoảng ngày ------------------------------------------------------------

test("AC-17 Ngày theo giờ Việt Nam: đến ngày là hôm nay tới khi người dùng sửa", async ({ page, harness }) => {
  const { a } = await seedConnected(page);
  await harness.setClock("2026-12-01T18:00:00.000Z"); // 01:00 ngày 02/12 giờ Việt Nam
  await openList(page);

  await expect(page.getByLabel("Từ ngày", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Đến ngày", { exact: true })).toHaveValue("2026-12-02");
  await expect(to(page)).toHaveAttribute("max", "2026-12-02");
  await expect(from(page)).toHaveAttribute("type", "date");
  await expect(page.getByTestId("catchup-range")).toContainText("Khoảng ngày bạn nghỉ");
  await expect(page.getByTestId("catchup-range")).toContainText(HINT_DATE);

  await from(page).fill("2026-11-24");
  await expect(page.getByTestId("catchup-range-summary")).toHaveText("24/11/2026 – 02/12/2026 (9 ngày)");

  await harness.setClock("2026-12-02T18:00:00.000Z");
  await reload(page);
  await expect(to(page)).toHaveValue("2026-12-03", T10);

  await to(page).fill("2026-11-30");
  await harness.setClock("2026-12-03T18:00:00.000Z");
  await reload(page);
  await expect(to(page)).toHaveAttribute("max", "2026-12-04", T10);
  await expect(to(page)).toHaveValue("2026-11-30");
  await expect(from(page)).toHaveValue("2026-11-24");
  await pick(page, [a, DU_AN_A]);
});

const BAD_RANGES = [
  { title: "thiếu từ ngày", start: "", end: "2026-12-01", error: "bad_date", text: "Chưa chọn từ ngày.", invalid: ["from"] },
  { title: "thiếu đến ngày", start: "2026-11-24", end: "", error: "bad_date", text: "Chưa chọn đến ngày.", invalid: ["to"] },
  { title: "thiếu cả hai", start: "", end: "", error: "bad_date", text: "Chưa chọn từ ngày và đến ngày.", invalid: ["from", "to"] },
  {
    title: "từ ngày sau đến ngày",
    start: "2026-11-30",
    end: "2026-11-24",
    error: "from_after_to",
    text: "Từ ngày đang sau đến ngày. Sửa lại một trong hai.",
    invalid: ["from", "to"],
  },
  {
    title: "dài hơn số ngày tối đa",
    start: "2026-09-01",
    end: "2026-12-01",
    error: "range_too_long",
    text: "Khoảng ngày dài hơn 60 ngày. Chọn khoảng ngắn hơn.",
    invalid: ["from", "to"],
  },
  {
    title: "đến ngày sau hôm nay",
    start: "2026-11-24",
    end: "2026-12-02",
    error: "date_in_future",
    text: "Đến ngày đang sau hôm nay. Chọn hôm nay hoặc ngày trước đó.",
    invalid: ["to"],
  },
];
for (const r of BAD_RANGES) {
  test(`AC-17 Khoảng ngày sai: ${r.title}`, async ({ page, harness: _harness }) => {
    const { a } = await seedConnected(page);
    await openList(page);
    await pick(page, [a, DU_AN_A]);
    await setDates(page, r.start, r.end);
    await checkButton(page).click();

    await expect(rangeError(page)).toHaveAttribute("data-error", r.error, T10);
    await expect(rangeError(page)).toHaveText(r.text);
    await expect(rangeError(page)).toHaveAttribute("role", "alert");
    for (const [field, input] of [["from", from(page)], ["to", to(page)]] as const) {
      if (r.invalid.includes(field)) await expect(input).toHaveAttribute("aria-invalid", "true");
      else await expect(input).not.toHaveAttribute("aria-invalid", "true");
    }
    await expect(r.invalid[0] === "from" ? from(page) : to(page)).toBeFocused();
    await expect(checkOk(page)).toHaveCount(0);
    await expect(picked(page, a, DU_AN_A)).toBeVisible();

    await setDates(page, "2026-11-24", "2026-11-28");
    await expect(rangeError(page)).toHaveCount(0);
  });
}

// ---- AC-18: kiểm tra lựa chọn --------------------------------------------------------

test("AC-18 Kiểm tra lựa chọn đạt, đổi ngày hay channel thì kết quả cũ mất", async ({ page, harness: _harness }) => {
  const { a, b } = await seedConnected(page);
  await openList(page);
  await pick(page, [a, DU_AN_A], [b, DU_AN_B]);
  await setDates(page, "2026-11-24", "2026-11-28");
  await expect(checkButton(page)).toHaveText("Kiểm tra lựa chọn");
  await checkButton(page).click();

  await expect(checkOk(page)).toContainText("Lựa chọn này dùng được", T10);
  const lines = page.getByTestId("catchup-check-ok-channel");
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: `#du-an-a · ${WS_A.name}` })).toHaveCount(1);
  await expect(lines.filter({ hasText: `#du-an-b · ${WS_B.name}` })).toHaveCount(1);
  await expect(page.getByTestId("catchup-check-ok-range")).toHaveText("Từ 24/11/2026 đến 28/11/2026 (5 ngày)");
  await expect(checkOk(page)).toContainText(NOT_READ);
  await expect(checkButton(page)).toBeFocused();

  await from(page).fill("2026-11-25");
  await expect(checkOk(page)).toHaveCount(0);
  await checkButton(page).click();
  await expect(page.getByTestId("catchup-check-ok-range")).toHaveText("Từ 25/11/2026 đến 28/11/2026 (4 ngày)", T10);

  await removeButton(page, b, DU_AN_B).click();
  await expect(checkOk(page)).toHaveCount(0);
});

for (const change of ["đổi ngày", "đổi channel"] as const) {
  test(`AC-18 ${change} khi đang chờ kiểm: kết quả cũ không hiện, kiểm lại được`, async ({ page, harness: _harness }) => {
    const { a, b } = await seedConnected(page);
    await openList(page);
    await pick(page, [a, DU_AN_A]);
    await setDates(page, "2026-11-24", "2026-11-28");

    const gate = await hold(page, CHECK, "POST");
    await checkButton(page).click();
    await expect(checkButton(page)).toHaveText("Đang kiểm tra…");
    if (change === "đổi ngày") await from(page).fill("2026-11-25");
    else await pick(page, [b, DU_AN_B]);
    await expect(checkButton(page)).toHaveText("Kiểm tra lựa chọn");
    await expect(checkButton(page)).toBeEnabled();
    await expect(page.getByTestId("catchup-check-pending")).toBeHidden();
    gate.release();
    await gate.stop();
    await expect(checkOk(page)).toHaveCount(0);

    await checkButton(page).click();
    await expect(page.getByTestId("catchup-check-ok-channel")).toHaveCount(change === "đổi ngày" ? 1 : 2, T10);
    await expect(page.getByTestId("catchup-check-ok-range")).toContainText(change === "đổi ngày" ? "Từ 25/11/2026" : "Từ 24/11/2026");
  });
}

test("AC-18 Chưa chọn channel nào mà bấm kiểm tra", async ({ page, harness: _harness }) => {
  const { a } = await seedConnected(page);
  await openList(page);
  await setDates(page, "2026-11-24", "2026-11-28");
  await checkButton(page).click();

  await expect(checkError(page)).toHaveAttribute("data-error", "no_channel", T10);
  await expect(checkError(page)).toHaveText(NO_CHANNEL);
  await expect(checkError(page)).toHaveAttribute("role", "alert");
  await expect(page.getByTestId("catchup-selected-empty")).toBeHidden();
  await expect(checkButton(page)).toBeFocused();

  await pick(page, [a, DU_AN_A]);
  await expect(checkError(page)).toHaveCount(0);
});

/** Slack đổi sau khi đã tải danh sách; `ws` là workspace của mục đã chọn bị báo lỗi. */
const CHANNEL_PROBLEMS = [
  { problem: "channel_not_member", ws: "a", text: notMember(WS_A.name), change: (h: Harness) => h.setSlackChannels(TOKEN_A, [seedNoiBoA]) },
  {
    problem: "channel_external",
    ws: "a",
    text: P_EXTERNAL,
    change: (h: Harness) => h.setSlackChannels(TOKEN_A, [{ ...seedDuAnA, isExtShared: true }, seedNoiBoA]),
  },
  {
    problem: "channel_sharing_unknown",
    ws: "a",
    text: P_UNKNOWN,
    change: (h: Harness) => h.setSlackChannels(TOKEN_A, [{ ...seedDuAnA, isExtShared: null }, seedNoiBoA]),
  },
] as const;
for (const p of CHANNEL_PROBLEMS) {
  test(`AC-18 Server báo sai một channel: ${p.problem}`, async ({ page, harness }) => {
    const { a } = await seedConnected(page);
    await openList(page);
    await pick(page, [a, NOI_BO_A], [a, DU_AN_A]);
    await setDates(page, "2026-11-24", "2026-11-28");
    await p.change(harness);
    await checkButton(page).click();

    const bad = picked(page, a, DU_AN_A);
    await expect(bad).toHaveAttribute("data-problem", p.problem, T10);
    await expect(bad.getByTestId("catchup-selected-problem")).toHaveText(p.text);
    await expect(removeButton(page, a, DU_AN_A)).toBeFocused();
    await expect(page.getByTestId("catchup-selected-problem")).toHaveCount(1);
    await expect(checkOk(page)).toHaveCount(0);
    await expect(picked(page, a, NOI_BO_A)).toBeVisible();

    await removeButton(page, a, DU_AN_A).click();
    await expect(page.getByTestId("catchup-selected-problem")).toHaveCount(0);
    await checkButton(page).click();
    await expect(page.getByTestId("catchup-check-ok-channel")).toHaveCount(1, T10);
  });
}

test("AC-18 Server báo sai một channel: channel_duplicate", async ({ page, harness }) => {
  const { a, b } = await seedConnected(page);
  // Cùng mã ở hai workspace nhưng chưa đánh dấu dùng chung: hai dòng.
  const twin = { id: "C0TWIN0001", name: "song-sinh" };
  await harness.setSlackChannels(TOKEN_A, [twin]);
  await harness.setSlackChannels(TOKEN_B, [twin]);
  await openList(page);
  await pick(page, [a, twin.id], [b, twin.id]);
  await setDates(page, "2026-11-24", "2026-11-28");
  await harness.setSlackChannels(TOKEN_A, [{ ...twin, isOrgShared: true }]);
  await harness.setSlackChannels(TOKEN_B, [{ ...twin, isOrgShared: true }]);
  await checkButton(page).click();

  await expect(picked(page, b, twin.id)).toHaveAttribute("data-problem", "channel_duplicate", T10);
  await expect(picked(page, b, twin.id).getByTestId("catchup-selected-problem")).toHaveText(P_DUPLICATE);
  await expect(removeButton(page, b, twin.id)).toBeFocused();
  await expect(picked(page, a, twin.id)).toBeVisible();
  await expect(page.getByTestId("catchup-selected-problem")).toHaveCount(1);
});

test("AC-18 Server báo workspace chưa đọc được: nêu tên, cùng lời và lối đi", async ({ page, harness }) => {
  const { b } = await seedConnected(page);
  await openList(page);
  await pick(page, [b, DU_AN_B]);
  await setDates(page, "2026-11-24", "2026-11-28");
  const block = checkError(page).getByTestId("catchup-source");

  await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], TOKEN_B);
  await checkButton(page).click();
  await expect(checkError(page)).toHaveAttribute("data-error", "workspace_unavailable", T10);
  await expect(block).toHaveAttribute("data-reason", "slack_error");
  await expect(block.getByTestId("catchup-source-name")).toHaveText(WS_B.name);
  await expect(block).toContainText("Chưa đọc được");
  await expect(block).toContainText(S_ERROR);
  await expect(checkButton(page)).toBeFocused();
  await expect(picked(page, b, DU_AN_B)).toBeVisible();

  await harness.failSlack([{ kind: "slack_error", code: "token_revoked" }], TOKEN_B);
  await checkButton(page).click();
  await expect(block).toHaveAttribute("data-state", "needs_reentry", T10);
  await expect(block).toContainText(S_REENTRY);
  await expect(block.getByTestId("catchup-source-connect")).toHaveText("Kết nối Slack");
});

test("AC-18 Server báo workspace không còn trong danh sách", async ({ page, harness: _harness }) => {
  const { b } = await seedConnected(page);
  await openList(page);
  await pick(page, [b, DU_AN_B]);
  await setDates(page, "2026-11-24", "2026-11-28");
  await removeWorkspace(page, b);
  await checkButton(page).click();

  await expect(checkError(page)).toHaveAttribute("data-error", "workspace_not_found", T10);
  await expect(checkError(page)).toHaveText(
    `Workspace “${WS_B.name}” không còn trong danh sách được phép. Bỏ các channel của workspace này, hoặc hỏi admin.`,
  );
});

test("AC-18 Màn hẹp: khung lựa chọn thu gọn, tự mở khi bấm kiểm tra có lỗi", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const { a } = await seedConnected(page);
  await openList(page);
  // Khung thu gọn không hiện các channel đã chọn nên không dùng `pick`.
  await box(page, a, DU_AN_A).check();

  const toggle = page.getByTestId("catchup-selection-toggle");
  await expect(selection(page)).toHaveAttribute("data-open", "false");
  await expect(toggle).toHaveText("Xem và sửa");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(countLine(page)).toHaveText(count(1));
  await expect(page.getByTestId("catchup-selection-summary")).toContainText("Chưa chọn từ ngày");
  await expect(from(page)).toBeHidden();

  await checkButton(page).click();
  await expect(selection(page)).toHaveAttribute("data-open", "true", T10);
  await expect(toggle).toHaveText("Thu gọn");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(rangeError(page)).toBeVisible();
  await expect(from(page)).toBeFocused();
});

// ---- AC-19: giữ lựa chọn --------------------------------------------------------------

test("AC-19 Giữ lựa chọn qua Tải lại và qua màn khác; tải lại cả trang thì mất", async ({ page, harness: _harness }) => {
  const { a, b } = await seedConnected(page);
  await openList(page);
  await pick(page, [a, NOI_BO_A], [b, DU_AN_B]);
  await setDates(page, "2026-11-24", "2026-11-28");

  const expectKept = async () => {
    await expect(countLine(page)).toHaveText(count(2), T10);
    await expect(box(page, a, NOI_BO_A)).toBeChecked();
    await expect(box(page, b, DU_AN_B)).toBeChecked();
    await expect(from(page)).toHaveValue("2026-11-24");
    await expect(to(page)).toHaveValue("2026-11-28");
    await expect(page.getByTestId("catchup-selected-problem")).toHaveCount(0);
  };
  await reload(page);
  await expectKept();
  await expect(reloadButton(page)).toBeFocused();

  // Quay lại: trong lúc tải, trang nói lựa chọn vẫn còn.
  await page.getByTestId("nav-catchup-connections").click();
  await expect(page).toHaveURL(/\/slack-catchup\/connections$/, T10);
  const gate = await hold(page, CHANNELS, "GET");
  await page.getByTestId("nav-catchup-channels").click();
  await expect(page.getByTestId("catchup-channels-loading")).toBeVisible(T10);
  await expect(page.getByTestId("catchup-channels-kept")).toHaveText(KEPT);
  gate.release();
  await gate.stop();
  await expectKept();

  await expect(page).toHaveURL(/\/slack-catchup\/channels$/);
  const stored = await page.evaluate(() => `${location.href} ${JSON.stringify({ ...localStorage })} ${JSON.stringify({ ...sessionStorage })}`);
  for (const secret of [NOI_BO_A, DU_AN_B, "noi-bo-a", "du-an-b", "2026-11-24"]) expect(stored).not.toContain(secret);

  await page.reload();
  await expect(countLine(page)).toHaveText(count(0), T10);
  await expect(from(page)).toHaveValue("");
  await expect(to(page)).toHaveValue("2026-12-01");
});

test("AC-19 Đăng xuất thì lựa chọn mất", async ({ page, context, baseURL, harness }) => {
  const { a } = await seedTwo(page);
  await harness.createAccount({ username: "admin-hai", password: PASSWORD, role: "admin" });
  await actAs(harness, context, baseURL!, "admin-hai");
  await connectSlack(page, a, TOKEN_A);
  await openList(page);
  await pick(page, [a, DU_AN_A]);
  await from(page).fill("2026-11-24");

  await page.getByTestId("sidebar-logout").click();
  await expect(page.getByTestId("login-page")).toBeVisible(T10);
  await page.getByTestId("login-username").fill("admin-hai");
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-page")).toHaveCount(0, T10);
  await page.getByTestId("nav-catchup-channels").click();

  await expect(box(page, a, DU_AN_A)).not.toBeChecked(T10);
  await expect(countLine(page)).toHaveText(count(0));
  await expect(from(page)).toHaveValue("");
});

test("AC-19 Channel đã chọn biến mất hoặc nay bị chặn: vẫn giữ, có câu nói vì sao", async ({ page, harness }) => {
  const { a, b } = await seedConnected(page);
  await openList(page);
  await pick(page, [a, DU_AN_A], [a, NOI_BO_A], [a, FAKE_SHARED], [b, DU_AN_B]);
  await harness.setSlackChannels(TOKEN_A, [
    { ...seedNoiBoA, isExtShared: true },
    { ...seedShared, isExtShared: null },
  ]);
  await reload(page);

  for (const [channel, problem, text] of [
    [DU_AN_A, "channel_not_member", notMember(WS_A.name)],
    [NOI_BO_A, "channel_external", P_EXTERNAL],
    [FAKE_SHARED, "channel_sharing_unknown", P_UNKNOWN],
  ] as const) {
    await expect(picked(page, a, channel)).toHaveAttribute("data-problem", problem, T10);
    await expect(picked(page, a, channel).getByTestId("catchup-selected-problem")).toHaveText(text);
  }
  await expect(picked(page, a, DU_AN_A)).toContainText("#du-an-a");
  await expect(picked(page, a, DU_AN_A)).toContainText(WS_A.name);
  await expect(picked(page, b, DU_AN_B)).not.toHaveAttribute("data-problem", /.+/);
  await expect(countLine(page)).toHaveText(count(4));
  await expect(checkButton(page)).toBeEnabled();

  // Dòng đang chọn mà nay bị chặn vẫn bỏ được; bỏ xong mới khoá.
  await expect(box(page, a, NOI_BO_A)).toBeChecked();
  await box(page, a, NOI_BO_A).uncheck();
  await expect(box(page, a, NOI_BO_A)).toBeDisabled();
  await expect(picked(page, a, NOI_BO_A)).toHaveCount(0);
});

test("AC-19 Workspace của channel đã chọn nay chưa đọc được hoặc bị gỡ: vẫn giữ channel", async ({ page, harness }) => {
  const { a, b } = await seedConnected(page);
  await openList(page);
  await pick(page, [a, DU_AN_A], [b, DU_AN_B]);
  const problemB = picked(page, b, DU_AN_B).getByTestId("catchup-selected-problem");

  await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], TOKEN_B);
  await reload(page);
  await expect(picked(page, b, DU_AN_B)).toHaveAttribute("data-problem", "source_unavailable", T10);
  await expect(problemB).toHaveText(unchecked(WS_B.name));
  await expect(picked(page, a, DU_AN_A)).not.toHaveAttribute("data-problem", /.+/);

  // Không còn workspace nào đọc được: mất danh sách nhưng khung lựa chọn còn.
  await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], TOKEN_A);
  await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], TOKEN_B);
  await reload(page);
  await expect(page.getByTestId("catchup-channels-none")).toBeVisible(T10);
  await expect(page.getByTestId("catchup-channel-list")).toHaveCount(0);
  await expect(search(page)).toHaveCount(0);
  await expect(chosen(page)).toHaveCount(2);
  await expect(checkButton(page)).toBeVisible();
  await expect(picked(page, a, DU_AN_A)).toHaveAttribute("data-problem", "source_unavailable");

  await removeWorkspace(page, b);
  await reload(page);
  await expect(picked(page, b, DU_AN_B)).toHaveAttribute("data-problem", "workspace_not_found", T10);
  await expect(problemB).toHaveText(`Workspace “${WS_B.name}” không còn trong danh sách được phép. Bỏ channel này ra để kiểm tra tiếp.`);
  await expect(picked(page, a, DU_AN_A)).not.toHaveAttribute("data-problem", /.+/);
});

test("AC-19 Channel đã chọn nay gộp vào dòng của workspace khác", async ({ page, harness }) => {
  const { a, b } = await seedConnected(page);
  const moved = { id: "C0GOP00001", name: "gop-chung" };
  await harness.setSlackChannels(TOKEN_B, [moved, seedDuAnB]);
  await openList(page);
  await pick(page, [b, moved.id]);

  await harness.setSlackChannels(TOKEN_A, [{ ...moved, isOrgShared: true }]);
  await harness.setSlackChannels(TOKEN_B, [{ ...moved, isOrgShared: true }, seedDuAnB]);
  await reload(page);

  await expect(row(page, a, moved.id)).toHaveAttribute("data-selected", "true", T10);
  await expect(box(page, a, moved.id)).toBeChecked();
  await expect(row(page, b, moved.id)).toHaveCount(0);
  await expect(chosen(page)).toHaveCount(1);
  await expect(page.getByTestId("catchup-selected-problem")).toHaveCount(0);
  await box(page, a, moved.id).uncheck();
  await expect(chosen(page)).toHaveCount(0);
  await expect(countLine(page)).toHaveText(count(0));
});

test("AC-19 Hai channel đã chọn nay gộp một dòng: báo trùng ở mục chọn sau", async ({ page, harness }) => {
  const { a, b } = await seedConnected(page);
  const twin = { id: "C0TWIN0001", name: "song-sinh" };
  await harness.setSlackChannels(TOKEN_A, [twin]);
  await harness.setSlackChannels(TOKEN_B, [twin]);
  await openList(page);
  await pick(page, [b, twin.id], [a, twin.id]);

  await harness.setSlackChannels(TOKEN_A, [{ ...twin, isOrgShared: true }]);
  await harness.setSlackChannels(TOKEN_B, [{ ...twin, isOrgShared: true }]);
  await reload(page);

  await expect(rows(page).filter({ hasText: "#song-sinh" })).toHaveCount(1, T10);
  await expect(picked(page, a, twin.id)).toHaveAttribute("data-problem", "channel_duplicate");
  await expect(picked(page, a, twin.id).getByTestId("catchup-selected-problem")).toHaveText(P_DUPLICATE);
  await expect(picked(page, b, twin.id)).not.toHaveAttribute("data-problem", /.+/);
});

// ---- AC-20: đang tải, lỗi tải, lỗi kiểm -------------------------------------------------

test("AC-20 Lần tải đầu: báo đang hỏi Slack", async ({ page, harness: _harness }) => {
  await seedConnected(page);
  const gate = await hold(page, CHANNELS, "GET");
  await openPage(page);

  await expect(page.getByTestId("catchup-channels-loading")).toContainText(LOADING, T10);
  await expect(page.getByTestId("catchup-channels-kept")).toHaveCount(0);
  await expect(reloadButton(page)).toHaveCount(0);
  await expect(selection(page)).toHaveCount(0);
  await expectNothingToChoose(page);

  gate.release();
  await expect(rows(page)).toHaveCount(5, T10);
  await expect(page.getByTestId("catchup-channels-loading")).toHaveCount(0);
});

for (const how of ["network", { status: 500, error: "internal" }] as const) {
  const title = how === "network" ? "lỗi mạng" : "500";
  test(`AC-20 Tải danh sách lỗi (${title}): khối lỗi có nút Thử lại`, async ({ page, harness: _harness }) => {
    await seedConnected(page);
    const restore = await breakApi(page, CHANNELS, "GET", how);
    await openPage(page);

    const error = page.getByTestId("catchup-channels-error");
    await expect(error).toContainText("Không lấy được danh sách channel", T10);
    await expect(error).toContainText("Thử lại sau ít phút. Vẫn lỗi thì báo admin.");
    await expectNothingToChoose(page);
    await expect(reloadButton(page)).toHaveCount(0);

    await restore();
    const retry = page.getByTestId("catchup-channels-retry");
    await expect(retry).toHaveText("Thử lại");
    await retry.click();
    await expect(rows(page)).toHaveCount(5, T10);
    await expect(error).toHaveCount(0);
  });
}

test("AC-20 Đang tải lại: danh sách cũ còn, chọn tiếp được; tải lại lỗi thì giữ danh sách cũ", async ({ page, harness: _harness }) => {
  const { a, b } = await seedConnected(page);
  await openList(page);
  await pick(page, [a, DU_AN_A]);

  const gate = await hold(page, CHANNELS, "GET");
  await reloadButton(page).click();
  await expect(reloadButton(page)).toHaveText("Đang tải lại…");
  await expect(reloadButton(page)).toBeDisabled();
  await expect(rows(page)).toHaveCount(5);
  await expect(page.getByTestId("catchup-channels-loading")).toHaveCount(0);
  await pick(page, [b, DU_AN_B]);
  gate.release();
  await expect(reloadButton(page)).toHaveText("Tải lại", T10);
  await gate.stop();

  const restore = await breakApi(page, CHANNELS, "GET", { status: 500, error: "internal" });
  await reloadButton(page).click();
  const error = page.getByTestId("catchup-channels-reload-error");
  await expect(error).toHaveText(RELOAD_ERROR, T10);
  await expect(rows(page)).toHaveCount(5);
  await expect(countLine(page)).toHaveText(count(2));
  await expect(page.getByTestId("catchup-channels-error")).toHaveCount(0);

  await restore();
  await reload(page);
  await expect(error).toHaveCount(0);
});

test("AC-20 Quay lại cửa sổ hay luồng đẩy nối lại không hỏi Slack lại", async ({ page, harness }) => {
  await seedConnected(page);
  const seen = watchRequests(page);
  await openList(page);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);

  await page.evaluate(() => {
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
      window.dispatchEvent(new Event("visibilitychange"));
    }
    window.dispatchEvent(new Event("focus"));
  });
  await harness.dropPushConnections();
  // `drop` đóng hết ngay, nên có kết nối trở lại nghĩa là đã nối lại (luồng chạy trong SharedWorker, `page` không thấy request).
  await expect.poll(async () => (await harness.pushConnections()).length, { timeout: 20_000 }).toBeGreaterThan(0);
  await harness.signalChange("all");
  // Đối chứng: một lần tải lại do người dùng bấm là request thứ hai.
  await reload(page);
  expect(sent(seen, "GET", CHANNELS)).toBe(2);
});

test("AC-20 Đang kiểm: nút báo đang chạy, chỉ một request đi", async ({ page, harness: _harness }) => {
  const { a } = await seedConnected(page);
  const seen = watchRequests(page);
  await openList(page);
  await pick(page, [a, DU_AN_A]);
  await setDates(page, "2026-11-24", "2026-11-28");

  const gate = await hold(page, CHECK, "POST");
  await checkButton(page).click();
  await expect(checkButton(page)).toHaveText("Đang kiểm tra…");
  await expect(page.getByTestId("catchup-check-pending")).toContainText("Đang hỏi Slack, có thể mất tới khoảng 20 giây.");
  await checkButton(page).click({ force: true });
  await checkButton(page).press("Enter").catch(() => undefined);
  gate.release();
  await expect(checkOk(page)).toBeVisible(T10);
  expect(sent(seen, "POST", CHECK)).toBe(1);
});

const CHECK_FAILURES = [
  { title: "lỗi mạng", how: "network" as const },
  { title: "500", how: { status: 500, error: "internal" } },
  { title: "mã lạ", how: { status: 409, error: "ma_la_chua_biet" } },
];
for (const f of CHECK_FAILURES) {
  test(`AC-20 Kiểm lỗi (${f.title}): câu lỗi chung, lựa chọn còn, bấm lại được`, async ({ page, harness: _harness }) => {
    const { a } = await seedConnected(page);
    await openList(page);
    await pick(page, [a, DU_AN_A]);
    await setDates(page, "2026-11-24", "2026-11-28");
    const restore = await breakApi(page, CHECK, "POST", f.how);
    await checkButton(page).click();

    await expect(checkError(page)).toHaveAttribute("data-error", "failed", T10);
    await expect(checkError(page)).toHaveText(CHECK_FAILED);
    await expect(checkError(page)).not.toContainText("ma_la_chua_biet");
    await expect(picked(page, a, DU_AN_A)).toBeVisible();
    await expect(from(page)).toHaveValue("2026-11-24");
    await expect(checkButton(page)).toHaveText("Kiểm tra lựa chọn");
    await expect(checkButton(page)).toBeEnabled();

    await restore();
    await checkButton(page).click();
    await expect(checkOk(page)).toBeVisible(T10);
    await expect(checkError(page)).toHaveCount(0);
  });
}

// ---- 192: chọn nhanh khoảng ngày ----

test("192 AC-27 Chọn nhanh khoảng ngày tính lùi từ đến ngày; workspace chưa kết nối đứng sau danh sách", async ({ page, harness }) => {
  await harness.setClock("2026-12-11T02:00:00.000Z");
  const ids = await seedTwo(page);
  await connectSlack(page, ids.a, TOKEN_A);
  await openList(page);
  const quick = (days: number) => page.locator(`[data-testid="catchup-range-quick"][data-days="${days}"]`);
  await quick(7).click();
  await expect(from(page)).toHaveValue("2026-12-05");
  await expect(to(page)).toHaveValue("2026-12-11");
  await expect(quick(7)).toHaveAttribute("aria-pressed", "true");
  await to(page).fill("2026-12-08");
  await expect(quick(7)).toHaveAttribute("aria-pressed", "false");
  await quick(3).click();
  await expect(from(page)).toHaveValue("2026-12-06");
  await expect(to(page)).toHaveValue("2026-12-08");

  const top = (id: string) => page.getByTestId(id).evaluate((e) => e.getBoundingClientRect().top);
  expect(await top("catchup-sources")).toBeGreaterThan(await top("catchup-channel-list"));
});
