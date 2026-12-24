// @story: 176
import { createHash } from "node:crypto";
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, Page, PlaywrightWorkerArgs, Request, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };

const PAGE_URL = "/slack-catchup/channels";
const API = "/api/slack-catchup";
const CHANNELS = `${API}/channels`;
const MEMOS = `${API}/memos`;
const LATEST = `${MEMOS}/latest`;

const ORG = "tencongty.enterprise.slack.com";
const WS_A = { name: "Dự án A", host: "duan-a.slack.com" };
const WS_B = { name: "Dự án B", host: "duan-b.slack.com" };
/** Token giả của hai workspace trong `FAKE_SLACK_WORKSPACES`; không phải token thật. */
const TOKEN_A = "xoxp-fake-workspace-a-0000000000000000AAAA";
const TOKEN_B = "xoxp-fake-workspace-b-0000000000000000BBBB";

/** `du-an-a`, `du-an-b` có tin ngày 24 và 25/11/2026; `noi-bo-a` không có tin nào. */
const DU_AN_A = "C0FAKEA001";
const NOI_BO_A = "G0FAKEA002";
const DU_AN_B = "C0FAKEB001";

const URL_A = "https://litellm.corp-test.local";
const URL_B = "https://litellm-b.corp-test.local";
const AI_KEY = { token: "sk-user1-0123456789abcdefWXYZ", model: "mo-hinh-thu" };
const PASSWORD = "mat-khau-quan-tri-2";

const FROM = "2026-11-24";
const TO = "2026-11-25";
const PERIOD = "24/11/2026 – 25/11/2026 (2 ngày)";
/** 09:05 ngày 01/12/2026 giờ VN. */
const T0 = "2026-12-01T02:05:00.000Z";
const STARTED = "Bắt đầu lúc 09:05 ngày 01/12/2026 (giờ Việt Nam)";

/** Trình duyệt ở múi giờ khác Việt Nam: giờ trên khung memo phải là giờ Việt Nam. */
test.use({ timezoneId: "America/New_York" });

// ---- Copy (mục "UI (176f)") --------------------------------------------------

const AI_STILL_CHECK = "Bạn vẫn chọn channel và kiểm tra lựa chọn được.";
const BLOCKED_AI = "Chưa tạo được memo, lý do ở đầu trang.";
const BLOCKED_RUNNING = "Đang có một memo chạy. Chờ xong, hoặc huỷ memo đó thì tạo được memo mới.";
const BUSY = "Người khác đang tạo memo. Mỗi lúc chỉ chạy được một memo.";
const OLDER = "Memo ở đầu trang là của lần tạo trước.";
const LABEL_CALL = "Người khác hay gọi bạn là gì?";
const HINT_CALL =
  "Không bắt buộc. Tối đa 5 cách, cách nhau bằng dấu phẩy, vd. anh Nam, Nam-san. Tin gắn @ bạn hoặc có tên Slack của bạn thì đã tự nhận ra.";
const NO_CHANNEL = "Chưa chọn channel nào. Chọn ít nhất một channel trong danh sách.";
const NOT_MEMBER = `Không còn thấy channel này ở “${WS_A.name}”: có thể bạn đã rời channel hoặc channel đã được lưu trữ. Bỏ ra để kiểm tra tiếp.`;
const CONFIRM_TITLE = "Gửi tin Slack cho AI để tạo memo?";
const RERUN_TITLE = "Gửi lại tin Slack cho AI để chạy lại memo?";
const confirmLead = (n: number) => `Tin trong ${n} channel dưới đây sẽ được gửi tới AI của công ty, ở địa chỉ mà admin đã xác nhận.`;
const CONTENT = [
  "Chữ của mọi tin và trả lời trong khoảng ngày trên.",
  "Tin mở đầu của thread cũ, nếu có người trả lời trong khoảng ngày trên (tìm lùi 30 ngày).",
  "Tên và mã Slack của người viết.",
];
const ME_WITH_NAMES = "Tên, mã Slack và cách gọi của bạn.";
const ME_NO_NAMES = "Tên và mã Slack của bạn.";
const NOTES = "Bridge Tools không lưu tin gốc. Lần chạy này dùng key AI của bạn; bạn chưa có key thì dùng key chung của app.";
const RERUN_NOTE = "Bridge Tools đọc và gửi lại từ đầu, tốn thêm một lượt dùng AI.";
const REPLACES = "Lựa chọn đang có trên trang sẽ được thay bằng lựa chọn của memo này.";
const PENDING = "Đang kiểm tra lựa chọn và kết nối Slack, có thể mất tới khoảng 20 giây. Chưa đọc tin nào.";
const FAILED_CREATE = "Không tạo được memo. Lựa chọn của bạn vẫn còn; thử lại, vẫn lỗi thì báo admin.";
const OTHER_RUNNING =
  "Chưa tạo được: người khác đang tạo memo. Mỗi lúc chỉ chạy được một memo và Bridge Tools không xếp hàng chờ. Bấm lại sau ít phút.";
const KEEPS_RUNNING = "Đóng tab hay sang trang khác thì memo vẫn chạy. Quay lại trang này để xem kết quả.";
const WAIT_SLACK = "Slack đang bảo chờ. Bridge Tools tự chạy tiếp, bạn không cần làm gì.";
const WAIT_AI = "AI đang bận và bảo chờ. Bridge Tools tự chạy tiếp, bạn không cần làm gì.";
const DONE = "Memo đã tạo xong và được lưu.";
const CANCELLED = "Bạn đã huỷ memo này. Không có nội dung nào được giữ lại.";
const MAYBE_SPENT = "Có thể đã tốn token AI mà Bridge Tools không ghi lại được.";
const FAILED_CALL_MAY_MISS = "Lần gọi bị lỗi có thể chưa có trong số này.";

// ---- Dựng dữ liệu bằng API thật (mọi lời gọi đều phải đúng mã) ---------------

const JSON_HEADERS = { "content-type": "application/json" };
const fingerprintOf = (url: string) => createHash("sha256").update(url).digest("hex").slice(0, 8);

async function send(api: APIRequestContext, method: string, url: string, data: unknown, status = 200): Promise<APIResponse> {
  const res = await api.fetch(url, { method, headers: JSON_HEADERS, data: data as object });
  expect(res.status(), `${method} ${url}: ${await res.text()}`).toBe(status);
  return res;
}
const setBaseUrl = (api: APIRequestContext, baseUrl: string) => send(api, "PUT", "/api/admin/ai-settings/base-url", { baseUrl });
const saveKey = (api: APIRequestContext) => send(api, "PUT", "/api/account/ai-key", AI_KEY);
const confirmGateway = (api: APIRequestContext, url: string) =>
  send(api, "PUT", `${API}/admin/gateway-confirmation`, { fingerprint: fingerprintOf(url) });
const connectSlack = (api: APIRequestContext, workspaceId: number, token: string) => send(api, "PUT", `${API}/connections/${workspaceId}`, { token });
const removeWorkspace = (api: APIRequestContext, id: number) => send(api, "DELETE", `${API}/admin/workspaces/${id}`, { confirmed: true });

async function addWorkspace(api: APIRequestContext, ws: { name: string; host: string }): Promise<number> {
  const res = await send(api, "POST", `${API}/admin/workspaces`, ws);
  const view = (await res.json()) as { workspaces: Array<{ id: number; host: string }> };
  return view.workspaces.find((w) => w.host === ws.host)!.id;
}
/** Domain, hai workspace đã kết nối. AI chưa cấu hình gì. */
async function seedSlack(api: APIRequestContext) {
  await send(api, "PUT", `${API}/admin/domain`, { domain: ORG });
  const a = await addWorkspace(api, WS_A);
  const b = await addWorkspace(api, WS_B);
  await connectSlack(api, a, TOKEN_A);
  await connectSlack(api, b, TOKEN_B);
  return { a, b };
}
/** Như `seedSlack`, thêm base URL, key riêng, xác nhận gateway: tạo memo được. */
async function seed(api: APIRequestContext) {
  const ids = await seedSlack(api);
  await setBaseUrl(api, URL_A);
  await saveKey(api);
  await confirmGateway(api, URL_A);
  return ids;
}

type Picks = Array<[number, string]>;
const channelRefs = (picks: Picks) => picks.map(([workspaceId, channelId]) => ({ workspaceId, channelId }));

interface MemoBody {
  memo: null | {
    id: number;
    status: string;
    callNames: string[];
    progress: null | { step: string; done: number; total: number; waiting: string | null };
    channels: Array<{ channelId: string }>;
    ai: { calls: number; inputTokens: number | null; outputTokens: number | null };
  };
}
async function latest(api: APIRequestContext) {
  const res = await api.get(LATEST);
  expect(res.status()).toBe(200);
  return ((await res.json()) as MemoBody).memo;
}
async function startMemo(api: APIRequestContext, picks: Picks, callNames: string[] = []): Promise<number> {
  const res = await send(api, "POST", MEMOS, { channels: channelRefs(picks), from: FROM, to: TO, callNames }, 202);
  return ((await res.json()) as { memo: { id: number } }).memo.id;
}
async function untilStatus(api: APIRequestContext, status: string) {
  await expect.poll(async () => (await latest(api))?.status, T10).toBe(status);
}
/** Memo đang chạy, AI bị treo ở bước tóm. */
async function startHeld(harness: Harness, api: APIRequestContext, picks: Picks) {
  await harness.holdCatchupAi();
  const id = await startMemo(api, picks);
  await expect.poll(async () => (await latest(api))?.progress?.step, T10).toBe("summarizing");
  await expect.poll(async () => (await harness.catchupAi()).calls, T10).toBe(picks.length);
  return id;
}

interface Ids {
  a: number;
  b: number;
}
type Arrange = (harness: Harness, api: APIRequestContext, ids: Ids) => Promise<unknown>;

/** Các kết cục của memo, dựng qua API thật và đồ giả. */
const END = {
  done: async (_h, api, { a }) => {
    await startMemo(api, [[a, DU_AN_A]]);
    await untilStatus(api, "done");
  },
  noMessage: async (_h, api, { a }) => {
    await startMemo(api, [[a, NOI_BO_A]]);
    await untilStatus(api, "done");
  },
  missingChannel: async (harness, api, { a, b }) => {
    await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], undefined, DU_AN_B);
    await startMemo(api, [[a, DU_AN_A], [b, DU_AN_B]], ["anh Nam", "Nam-san"]);
    await untilStatus(api, "partial");
  },
  keyRejected: async (harness, api, { a }) => {
    await harness.failCatchupAi([{ reason: "key_rejected" }]);
    await startMemo(api, [[a, DU_AN_A]]);
    await untilStatus(api, "failed");
  },
  noChannelRead: async (harness, api, { a, b }) => {
    const failure = { kind: "slack_error", code: "internal_error" } as const;
    await harness.failSlack([failure], undefined, DU_AN_A);
    await harness.failSlack([failure], undefined, DU_AN_B);
    await startMemo(api, [[a, DU_AN_A], [b, DU_AN_B]]);
    await untilStatus(api, "failed");
  },
  cancelled: async (harness, api, { a }) => {
    const id = await startHeld(harness, api, [[a, DU_AN_A]]);
    await send(api, "POST", `${MEMOS}/${id}/cancel`, {});
    // Số đo của lần gọi bị cắt được ghi sau khi lần chạy kết thúc.
    await expect.poll(async () => (await latest(api))?.ai.calls, T10).toBe(1);
    await harness.releaseCatchupAi();
  },
  workspaceRemoved: async (harness, api, { a, b }) => {
    await startHeld(harness, api, [[a, DU_AN_A], [b, DU_AN_B]]);
    await removeWorkspace(api, b);
    await untilStatus(api, "cancelled");
    await harness.releaseCatchupAi();
  },
  interrupted: async (harness, api, { a }) => {
    await harness.seedInterruptedMemo({ from: FROM, to: TO, channels: channelRefs([[a, DU_AN_A]]) });
    await untilStatus(api, "interrupted");
  },
} satisfies Record<string, Arrange>;

// ---- Tương tác như người dùng -----------------------------------------------

const memo = (page: Page) => page.getByTestId("catchup-memo");
const memoHeading = (page: Page) => page.getByRole("heading", { level: 2, name: "Memo gần nhất" });
const memoStatus = (page: Page) => page.getByTestId("catchup-memo-status");
const memoResult = (page: Page) => page.getByTestId("catchup-memo-result");
const memoSummary = (page: Page) => page.getByTestId("catchup-memo-summary");
const memoUsage = (page: Page) => page.getByTestId("catchup-memo-usage");
const memoToggle = (page: Page) => page.getByTestId("catchup-memo-toggle");
const memoChannels = (page: Page) => page.getByTestId("catchup-memo-channel");
const memoChannel = (page: Page, ws: number, channel: string) =>
  page.locator(`[data-testid="catchup-memo-channel"][data-workspace-id="${ws}"][data-channel-id="${channel}"]`);
const step = (page: Page) => page.getByTestId("catchup-memo-step");
const progress = (page: Page) => page.getByTestId("catchup-memo-progress");
const cancelButton = (page: Page) => page.getByTestId("catchup-memo-cancel");
const rerunButton = (page: Page) => page.getByTestId("catchup-memo-rerun");
const rerunBlocked = (page: Page) => page.getByTestId("catchup-memo-rerun-blocked");
const aiNotice = (page: Page) => page.getByTestId("catchup-ai-unavailable");

const createButton = (page: Page) => page.getByTestId("catchup-create");
const createBlocked = (page: Page) => page.getByTestId("catchup-create-blocked");
const createError = (page: Page) => page.getByTestId("catchup-create-error");
const callNames = (page: Page) => page.getByTestId("catchup-call-names-input");
const callNamesError = (page: Page) => page.getByTestId("catchup-call-names-error");
const checkButton = (page: Page) => page.getByTestId("catchup-selection-check");
const from = (page: Page) => page.getByTestId("catchup-range-from");
const to = (page: Page) => page.getByTestId("catchup-range-to");
const box = (page: Page, ws: number, channel: string) =>
  page.locator(`[data-testid="catchup-channel"][data-workspace-id="${ws}"][data-channel-id="${channel}"]`).getByTestId("catchup-channel-checkbox");
const picked = (page: Page, ws: number, channel: string) =>
  page.locator(`[data-testid="catchup-selected"][data-workspace-id="${ws}"][data-channel-id="${channel}"]`);

const dialog = (page: Page) => page.getByTestId("catchup-confirm");
const dialogChannels = (page: Page) => page.getByTestId("catchup-confirm-channel");
const dialogSubmit = (page: Page) => page.getByTestId("catchup-confirm-submit");
const dialogClose = (page: Page) => page.getByTestId("catchup-confirm-close");
const cancelDialog = (page: Page) => page.getByTestId("catchup-cancel-dialog");

async function openPage(page: Page) {
  await page.goto(PAGE_URL);
  await expect(page.getByTestId("catchup-channels-page")).toBeVisible(T10);
}
async function openList(page: Page) {
  await openPage(page);
  await expect(page.getByTestId("catchup-channel-list")).toBeVisible(T10);
}
async function choose(page: Page, picks: Picks, start = FROM, end = TO) {
  for (const [ws, channel] of picks) {
    await box(page, ws, channel).check();
    await expect(picked(page, ws, channel)).toBeVisible();
  }
  await from(page).fill(start);
  await to(page).fill(end);
}
async function expectSelection(page: Page, picks: Picks) {
  await expect(page.getByTestId("catchup-selected")).toHaveCount(picks.length);
  for (const [ws, channel] of picks) await expect(box(page, ws, channel)).toBeChecked();
  await expect(from(page)).toHaveValue(FROM);
  await expect(to(page)).toHaveValue(TO);
}
async function openConfirm(page: Page) {
  await createButton(page).click();
  await expect(dialog(page)).toBeVisible(T10);
}
async function create(page: Page) {
  await openConfirm(page);
  await dialogSubmit(page).click();
}
async function leaveAndReturn(page: Page) {
  await page.getByTestId("nav-catchup-connections").click();
  await expect(page).toHaveURL(/\/slack-catchup\/connections$/, T10);
  await page.getByTestId("nav-catchup-channels").click();
  await expect(page).toHaveURL(/\/slack-catchup\/channels$/, T10);
}

/** Request tạo memo mà trang gửi đi. */
function watchCreates(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === MEMOS) seen.push(r);
  });
  return seen;
}
/** Xử lý riêng các request khớp `path` + `method`; trả hàm gỡ. */
async function intercept(page: Page, path: string, method: string, handle: (route: Route) => Promise<unknown>) {
  const matches = (url: URL) => url.pathname === path;
  const handler = async (route: Route) => {
    if (route.request().method() !== method) return route.fallback();
    await handle(route);
  };
  await page.route(matches, handler);
  return () => page.unroute(matches, handler);
}
function gate() {
  let release!: () => void;
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}
/** Giữ request tới khi gọi `release`, rồi cho đi tiếp. */
async function holdRequest(page: Page, path: string, method: string) {
  const g = gate();
  await intercept(page, path, method, async (route) => {
    await g.opened;
    await route.continue().catch(() => undefined);
  });
  return g;
}
const respond = (status: number, body: object) => (route: Route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

// ---- AC-13: khung memo -------------------------------------------------------

test("AC-13 Khung memo: trạng thái, khoảng ngày, từng channel kèm workspace, lúc bắt đầu theo giờ Việt Nam", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await harness.setClock(T0);
  await startMemo(page.request, [[ids.a, DU_AN_A], [ids.b, DU_AN_B]]);
  await untilStatus(page.request, "done");
  await openList(page);

  await expect(memoHeading(page)).toBeVisible(T10);
  await expect(memo(page)).toHaveAttribute("data-status", "done");
  await expect(memo(page)).toHaveAttribute("data-compact", "false");
  await expect(memoStatus(page)).toHaveText("Đã xong");
  await expect(page.getByTestId("catchup-memo-range")).toContainText(PERIOD);
  await expect(page.getByTestId("catchup-memo-started")).toContainText(STARTED);
  await expect(memoChannels(page)).toHaveCount(2);
  for (const [ws, id, name, workspace] of [[ids.a, DU_AN_A, "#du-an-a", WS_A.name], [ids.b, DU_AN_B, "#du-an-b", WS_B.name]] as const) {
    await expect(memoChannel(page, ws, id)).toContainText(name);
    await expect(memoChannel(page, ws, id)).toContainText(workspace);
  }

  // Kết quả kiểm lựa chọn nói rõ memo đang hiện là của lần trước.
  await choose(page, [[ids.a, DU_AN_A]]);
  await checkButton(page).click();
  await expect(page.getByTestId("catchup-check-ok")).toBeVisible(T10);
  await expect(page.getByTestId("catchup-check-ok-older-memo")).toHaveText(OLDER);
});

test("AC-13 Chưa có memo thì không có khung; memo của người khác không bao giờ hiện", async ({ page, harness, playwright, baseURL }) => {
  const { a } = await seed(page.request);
  const openAndReadMemo = async () => {
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === LATEST, T10);
    await openList(page);
    await answered;
  };
  await openAndReadMemo();
  await expect(createButton(page)).toBeEnabled(T10);
  await expect(memo(page)).toHaveCount(0);

  const other = await secondAdmin(harness, playwright, baseURL!, a);
  await startMemo(other, [[a, DU_AN_A]]);
  await untilStatus(other, "done");
  await openAndReadMemo();
  await expect(createButton(page)).toBeEnabled(T10);
  await expect(memo(page)).toHaveCount(0);
  await expect(memoHeading(page)).toHaveCount(0);
  await other.dispose();
});

const LIST_STATES: Array<{ title: string; arrange: (harness: Harness, page: Page) => Promise<unknown>; then: (page: Page) => Promise<unknown> }> = [
  {
    title: "đang tải",
    arrange: (_h, page) => holdRequest(page, CHANNELS, "GET"),
    then: (page) => expect(page.getByTestId("catchup-channel-list")).toHaveCount(0),
  },
  {
    title: "tải lỗi",
    arrange: (_h, page) => intercept(page, CHANNELS, "GET", respond(500, { error: "internal" })),
    then: (page) => expect(page.getByTestId("catchup-channel-list")).toHaveCount(0),
  },
  {
    title: "không workspace nào đọc được",
    arrange: async (harness) => {
      await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], TOKEN_A);
      await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], TOKEN_B);
    },
    then: (page) => expect(page.getByTestId("catchup-channels-none")).toBeVisible(T10),
  },
];
for (const s of LIST_STATES) {
  test(`AC-13 Khung memo vẫn hiện khi danh sách channel ${s.title}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    await END.done(harness, page.request, ids);
    await s.arrange(harness, page);
    await openPage(page);
    await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
    await s.then(page);
    await expect(memoChannel(page, ids.a, DU_AN_A)).toContainText("#du-an-a");
  });
}

test("AC-13 Không đọc được memo gần nhất: báo lỗi kèm Thử lại, vẫn chọn channel được", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.done(harness, page.request, ids);
  const restore = await intercept(page, LATEST, "GET", respond(500, { error: "internal" }));
  await openList(page);

  const error = page.getByTestId("catchup-memo-error");
  await expect(error).toContainText("Không xem được memo gần nhất", T10);
  await expect(error).toContainText("Bạn vẫn chọn channel được. Thử lại; vẫn lỗi thì báo admin.");
  await expect(memo(page)).toHaveCount(0);
  await choose(page, [[ids.a, DU_AN_A]]);
  await expect(createButton(page)).toBeEnabled();

  await restore();
  await page.getByTestId("catchup-memo-retry").click();
  await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
  await expect(error).toHaveCount(0);
});

test("AC-13 Memo đã xem một lần thì lần mở sau thu gọn; Xem chi tiết mở lại", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.missingChannel(harness, page.request, ids);
  await openList(page);
  await expect(memo(page)).toHaveAttribute("data-compact", "false", T10);
  await expect(memoResult(page)).toBeVisible();
  await expect(memoToggle(page)).toHaveText("Thu gọn");
  await expect(memoToggle(page)).toHaveAttribute("aria-expanded", "true");

  await page.reload();
  await expect(memo(page)).toHaveAttribute("data-compact", "true", T10);
  await expect(memoStatus(page)).toHaveText("Thiếu một phần");
  await expect(memoSummary(page)).toContainText("Memo này chưa đủ: không đọc được 1 trên 2 channel.");
  await expect(memoResult(page)).toHaveCount(0);
  await expect(memoUsage(page)).toHaveCount(0);
  await expect(page.getByTestId("catchup-memo-channel-problem")).toHaveCount(0);
  await expect(rerunButton(page)).toBeVisible();
  await expect(memoToggle(page)).toHaveText("Xem chi tiết");
  await expect(memoToggle(page)).toHaveAttribute("aria-expanded", "false");

  await memoToggle(page).click();
  await expect(memo(page)).toHaveAttribute("data-compact", "false");
  await expect(memoResult(page)).toBeVisible();
  await expect(page.getByTestId("catchup-memo-channel-problem")).toBeVisible();
});

/** Admin thứ hai có Slack và key riêng, trên context request riêng (không đụng cookie của page). */
async function secondAdmin(harness: Harness, playwright: PlaywrightWorkerArgs["playwright"], baseURL: string, workspaceId: number) {
  await harness.createAccount({ username: "binh", password: PASSWORD, role: "admin" });
  const session = await harness.createSession("binh");
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${session.cookieName}=${session.token}`, origin: baseURL } });
  await connectSlack(api, workspaceId, TOKEN_A);
  await saveKey(api);
  return api;
}

// ---- AC-14: AI chưa dùng được ------------------------------------------------

const AI_REASONS: Array<{
  reason: string;
  arrange: (api: APIRequestContext) => Promise<unknown>;
  fix: (api: APIRequestContext) => Promise<unknown>;
  title: string;
  text: string;
  link: string;
  href: RegExp;
}> = [
  {
    reason: "key_not_set",
    arrange: async (api) => {
      await setBaseUrl(api, URL_A);
      await confirmGateway(api, URL_A);
    },
    fix: saveKey,
    title: "Cần có key AI để tạo memo",
    text: "Bạn chưa có key AI, app cũng không có key chung dùng được. Thêm key của bạn, hoặc báo admin nếu bạn không có key.",
    link: "Mở Key AI",
    href: /\/account\/ai-key$/,
  },
  {
    reason: "base_url_not_set",
    arrange: saveKey,
    fix: async (api) => {
      await setBaseUrl(api, URL_A);
      await confirmGateway(api, URL_A);
    },
    title: "App chưa có địa chỉ AI dùng được",
    text: "Cần đặt lại địa chỉ AI ở trang Cài đặt AI.",
    link: "Mở Cài đặt AI",
    href: /\/admin\/ai/,
  },
  {
    reason: "gateway_not_confirmed",
    arrange: async (api) => {
      await setBaseUrl(api, URL_A);
      await saveKey(api);
    },
    fix: (api) => confirmGateway(api, URL_A),
    title: "Địa chỉ AI chưa được xác nhận",
    text: "Cần admin xác nhận địa chỉ AI được nhận nội dung Slack. Xác nhận ở trang Cài đặt Slack.",
    link: "Mở Cài đặt Slack",
    href: /\/slack-catchup\/admin$/,
  },
  {
    reason: "gateway_changed",
    arrange: async (api) => {
      await setBaseUrl(api, URL_A);
      await saveKey(api);
      await confirmGateway(api, URL_A);
      await setBaseUrl(api, URL_B);
    },
    fix: (api) => confirmGateway(api, URL_B),
    title: "Địa chỉ AI đã đổi, cần xác nhận lại",
    text: "Địa chỉ AI đã đổi sau lần admin xác nhận. Xác nhận lại ở trang Cài đặt Slack.",
    link: "Mở Cài đặt Slack",
    href: /\/slack-catchup\/admin$/,
  },
];
for (const r of AI_REASONS) {
  test(`AC-14 AI chưa dùng được: ${r.reason}`, async ({ page, harness: _harness }) => {
    const { a } = await seedSlack(page.request);
    await r.arrange(page.request);
    await openList(page);

    await expect(aiNotice(page)).toHaveAttribute("data-reason", r.reason, T10);
    await expect(aiNotice(page)).toContainText(r.title);
    await expect(aiNotice(page)).toContainText(r.text);
    await expect(aiNotice(page)).toContainText(AI_STILL_CHECK);
    const link = page.getByTestId("catchup-ai-link");
    await expect(link).toHaveText(r.link);
    await expect(link).toHaveAttribute("href", r.href);
    await expect(createButton(page)).toBeDisabled();
    await expect(createBlocked(page)).toHaveAttribute("data-reason", "ai");
    await expect(createBlocked(page)).toHaveText(BLOCKED_AI);
    await choose(page, [[a, DU_AN_A]]);
    await checkButton(page).click();
    await expect(page.getByTestId("catchup-check-ok")).toBeVisible(T10);

    await r.fix(page.request);
    await leaveAndReturn(page);
    await expect(createButton(page)).toBeEnabled(T10);
    await expect(aiNotice(page)).toHaveCount(0);
    await expect(createBlocked(page)).toHaveCount(0);
  });
}

// ---- AC-15: cách người khác gọi tôi -------------------------------------------

test("AC-15 Cách gọi: bỏ khoảng trắng thừa, mục trống, mục trùng rồi mới gửi tới AI", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  const creates = watchCreates(page);
  await openList(page);
  await expect(page.getByLabel(LABEL_CALL)).toHaveValue("");
  await expect(page.getByTestId("catchup-call-names")).toContainText(HINT_CALL);
  await choose(page, [[a, DU_AN_A]]);
  await callNames(page).fill("  anh Nam ,, Nam-san、anh Nam，  ");
  await openConfirm(page);
  const shown = page.getByTestId("catchup-confirm-call-names");
  await expect(shown).toContainText("anh Nam");
  await expect(shown).toContainText("Nam-san");
  await dialogSubmit(page).click();
  await untilStatus(page.request, "done");

  expect(creates.map((r) => (r.postDataJSON() as { callNames: string[] }).callNames)).toEqual([["anh Nam", "Nam-san"]]);
  expect((await harness.catchupAi()).callNames).toEqual(["anh Nam", "Nam-san"]);
});

const BAD_CALL_NAMES = [
  { error: "too_many", value: "a1, a2, a3, a4, a5, a6", text: "Bạn đang nhập 6 cách. Chỉ dùng được tối đa 5, bỏ bớt rồi thử lại." },
  {
    error: "too_long",
    value: "anh Nam, Nguyễn Văn Nam phòng phát triển số một hai",
    text: "“Nguyễn Văn Nam phòng…” dài quá 40 ký tự. Rút ngắn rồi thử lại.",
  },
];
for (const c of BAD_CALL_NAMES) {
  test(`AC-15 Cách gọi sai: ${c.error}`, async ({ page, harness: _harness }) => {
    const { a } = await seed(page.request);
    const creates = watchCreates(page);
    await openList(page);
    await choose(page, [[a, DU_AN_A]]);
    await callNames(page).fill(c.value);
    await createButton(page).click();

    await expect(callNamesError(page)).toHaveAttribute("data-error", c.error, T10);
    await expect(callNamesError(page)).toHaveText(c.text);
    await expect(callNames(page)).toBeFocused();
    await expect(dialog(page)).toHaveCount(0);
    expect(creates).toHaveLength(0);

    await callNames(page).fill("anh Nam");
    await expect(callNamesError(page)).toHaveCount(0);
  });
}

test("AC-15 Cách gọi được giữ và mất cùng lúc với lựa chọn", async ({ page, harness: _harness }) => {
  const { a } = await seed(page.request);
  await openList(page);
  await choose(page, [[a, DU_AN_A]]);
  await callNames(page).fill("anh Nam, Nam-san");

  await leaveAndReturn(page);
  await expect(callNames(page)).toHaveValue("anh Nam, Nam-san", T10);
  await expectSelection(page, [[a, DU_AN_A]]);

  await page.reload();
  await expect(callNames(page)).toHaveValue("", T10);
  await expect(page.getByTestId("catchup-selected")).toHaveCount(0);
});

// ---- AC-16: biết rõ sẽ gửi gì ------------------------------------------------

const INCOMPLETE = [
  { title: "chưa chọn channel", channel: false, start: FROM, end: TO, testid: "catchup-check-error", error: "no_channel", text: NO_CHANNEL },
  { title: "thiếu ngày", channel: true, start: "", end: TO, testid: "catchup-range-error", error: "bad_date", text: "Chưa chọn từ ngày." },
  {
    title: "đến ngày sau hôm nay",
    channel: true,
    start: FROM,
    end: "2026-12-02",
    testid: "catchup-range-error",
    error: "date_in_future",
    text: "Đến ngày đang sau hôm nay. Chọn hôm nay hoặc ngày trước đó.",
  },
];
for (const c of INCOMPLETE) {
  test(`AC-16 Lựa chọn thiếu thì không mở hộp, không gửi: ${c.title}`, async ({ page, harness: _harness }) => {
    const { a } = await seed(page.request);
    const creates = watchCreates(page);
    await openList(page);
    await choose(page, c.channel ? [[a, DU_AN_A]] : [], c.start, c.end);
    await createButton(page).click();

    const error = page.getByTestId(c.testid);
    await expect(error).toHaveAttribute("data-error", c.error, T10);
    await expect(error).toHaveText(c.text);
    await expect(dialog(page)).toHaveCount(0);
    expect(creates).toHaveLength(0);
  });
}

test("AC-16 Màn hẹp: bấm Tạo memo khi còn thiếu ngày thì khung lựa chọn tự mở ở chỗ lỗi", async ({ page, harness: _harness }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const { a } = await seed(page.request);
  await openList(page);
  await box(page, a, DU_AN_A).check();
  await expect(page.getByTestId("catchup-selection")).toHaveAttribute("data-open", "false");
  await createButton(page).click();

  await expect(page.getByTestId("catchup-selection")).toHaveAttribute("data-open", "true", T10);
  await expect(page.getByTestId("catchup-range-error")).toBeVisible();
  await expect(from(page)).toBeFocused();
  await expect(dialog(page)).toHaveCount(0);
});

test("AC-16 Hộp xác nhận nêu sẽ gửi gì; đóng thì không gửi, lựa chọn còn nguyên", async ({ page, harness }) => {
  const { a, b } = await seed(page.request);
  const picks: Picks = [[a, NOI_BO_A], [b, DU_AN_B]];
  const creates = watchCreates(page);
  await openList(page);
  await choose(page, picks);
  await callNames(page).fill("anh Nam");
  await openConfirm(page);

  await expect(dialog(page)).toHaveAttribute("data-mode", "new");
  await expect(page.getByRole("dialog")).toContainText(CONFIRM_TITLE);
  await expect(page.getByRole("dialog")).toContainText(confirmLead(2));
  await expect(dialogChannels(page)).toHaveCount(2);
  const privateRow = dialogChannels(page).filter({ hasText: `#noi-bo-a · ${WS_A.name}` });
  await expect(privateRow).toContainText("Riêng tư");
  const publicRow = dialogChannels(page).filter({ hasText: `#du-an-b · ${WS_B.name}` });
  await expect(publicRow).toHaveCount(1);
  await expect(publicRow).not.toContainText("Riêng tư");
  await expect(page.getByTestId("catchup-confirm-range")).toContainText(PERIOD);
  await expect(page.getByTestId("catchup-confirm-call-names")).toContainText("anh Nam");
  for (const line of [...CONTENT, ME_WITH_NAMES]) await expect(page.getByTestId("catchup-confirm-content")).toContainText(line);
  await expect(page.getByTestId("catchup-confirm-notes")).toContainText(NOTES);
  await expect(page.getByTestId("catchup-confirm-rerun")).toHaveCount(0);
  await expect(dialogSubmit(page)).toHaveText("Gửi và tạo memo");
  await expect(dialogClose(page)).toHaveText("Quay lại");
  await expect(dialogClose(page)).toBeFocused();

  for (const close of [() => dialogClose(page).click(), () => page.keyboard.press("Escape")]) {
    await close();
    await expect(dialog(page)).toHaveCount(0);
    await expect(createButton(page)).toBeFocused();
    await expectSelection(page, picks);
    await openConfirm(page);
  }
  expect(creates).toHaveLength(0);
  expect((await harness.catchupAi()).calls).toBe(0);
  expect(await latest(page.request)).toBeNull();
});

test("AC-16 Không nhập cách gọi: hộp không có mục Cách gọi bạn", async ({ page, harness: _harness }) => {
  const { a } = await seed(page.request);
  await openList(page);
  await choose(page, [[a, DU_AN_A]]);
  await openConfirm(page);

  await expect(page.getByTestId("catchup-confirm-content")).toContainText(ME_NO_NAMES);
  await expect(page.getByTestId("catchup-confirm-content")).not.toContainText(ME_WITH_NAMES);
  await expect(page.getByTestId("catchup-confirm-call-names")).toHaveCount(0);
});

// ---- AC-17: bắt đầu -----------------------------------------------------------

test("AC-17 Xác nhận: một request, hộp báo đang kiểm, rồi khung memo hiện memo đang chạy", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await harness.holdCatchupAi();
  const creates = watchCreates(page);
  const held = await holdRequest(page, MEMOS, "POST");
  await openList(page);
  await choose(page, [[a, DU_AN_A]]);
  await checkButton(page).click();
  await expect(page.getByTestId("catchup-check-ok")).toBeVisible(T10);
  await openConfirm(page);
  await dialogSubmit(page).dblclick();

  await expect(dialogSubmit(page)).toHaveText("Đang kiểm tra…");
  await expect(page.getByTestId("catchup-confirm-pending")).toContainText(PENDING);
  held.release();

  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(memo(page)).toHaveAttribute("data-status", "running", T10);
  await expect(memoStatus(page)).toHaveText("Đang tạo");
  await expect(page.getByTestId("catchup-memo-keeps-running")).toContainText(KEEPS_RUNNING);
  await expect(memoHeading(page)).toBeFocused();
  await expect(page.getByTestId("catchup-check-ok")).toHaveCount(0);
  await expectSelection(page, [[a, DU_AN_A]]);
  await expect(createButton(page)).toBeDisabled();
  await expect(createBlocked(page)).toHaveAttribute("data-reason", "running");
  await expect(createBlocked(page)).toHaveText(BLOCKED_RUNNING);
  expect(creates).toHaveLength(1);
});

test("AC-17 Giữ rồi bấm đúp Enter ở nút gửi: vẫn một request, không tự đóng hộp", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await harness.holdCatchupAi();
  const creates = watchCreates(page);
  const held = await holdRequest(page, MEMOS, "POST");
  await openList(page);
  await choose(page, [[a, DU_AN_A]]);
  await openConfirm(page);

  await dialogSubmit(page).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("catchup-confirm-pending")).toContainText(PENDING);
  held.release();

  await expect(memo(page)).toHaveAttribute("data-status", "running", T10);
  expect(creates).toHaveLength(1);
});

for (const reached of [false, true]) {
  test(`AC-17 Đóng hộp trong lúc đang kiểm, ${reached ? "memo đã kịp tạo" : "server chưa nhận"}`, async ({ page, harness }) => {
    const { a } = await seed(page.request);
    await harness.holdCatchupAi();
    const g = gate();
    let arrived = false;
    await intercept(page, MEMOS, "POST", async (route) => {
      const response = reached ? await route.fetch() : null;
      arrived = true;
      await g.opened;
      await (response ? route.fulfill({ response }) : route.continue()).catch(() => undefined);
    });
    await openList(page);
    await choose(page, [[a, DU_AN_A]]);
    await create(page);
    await expect.poll(() => arrived, T10).toBe(true);
    const cut = page.waitForEvent("requestfailed", { predicate: (r) => new URL(r.url()).pathname === MEMOS, ...T10 });
    await dialogClose(page).click();
    await cut;
    g.release();
    await expect(dialog(page)).toHaveCount(0);

    if (reached) {
      await expect(memo(page)).toHaveAttribute("data-status", "running", T10);
      await expect(cancelButton(page)).toBeEnabled();
    } else {
      await expect(createButton(page)).toBeEnabled();
      await expect(memo(page)).toHaveCount(0);
      await expectSelection(page, [[a, DU_AN_A]]);
      expect(await latest(page.request)).toBeNull();
      expect((await harness.catchupAi()).calls).toBe(0);
    }
  });
}

// ---- AC-18: server chưa cho tạo ------------------------------------------------

/** Chọn xong, mở hộp, đổi tình huống rồi gửi: bước kiểm của web không chặn được, server từ chối. */
async function submitAfter(page: Page, picks: Picks, change: () => Promise<unknown>) {
  await openList(page);
  await choose(page, picks);
  await openConfirm(page);
  await change();
  await dialogSubmit(page).click();
  await expect(dialog(page)).toHaveCount(0, T10);
}
async function expectNothingCreated(page: Page, harness: Harness) {
  expect(await latest(page.request)).toBeNull();
  expect((await harness.catchupAi()).calls).toBe(0);
  await expect(memo(page)).toHaveCount(0);
}

test("AC-18 Lựa chọn không còn đúng: câu của 175 ở đúng channel", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await submitAfter(page, [[a, DU_AN_A]], () => harness.setSlackChannels(TOKEN_A, [{ id: NOI_BO_A, name: "noi-bo-a", isPrivate: true }]));

  await expect(picked(page, a, DU_AN_A)).toHaveAttribute("data-problem", "channel_not_member", T10);
  await expect(picked(page, a, DU_AN_A).getByTestId("catchup-selected-problem")).toHaveText(NOT_MEMBER);
  await expect(picked(page, a, DU_AN_A).getByTestId("catchup-selected-remove")).toBeFocused();
  await expectNothingCreated(page, harness);
});

test("AC-18 AI vừa hết dùng được: báo ở đầu trang như AC-14", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await submitAfter(page, [[a, DU_AN_A]], () => setBaseUrl(page.request, URL_B));

  await expect(aiNotice(page)).toHaveAttribute("data-reason", "gateway_changed", T10);
  await expect(page.getByTestId("catchup-ai-link")).toBeFocused();
  await expect(createButton(page)).toBeDisabled();
  await expectSelection(page, [[a, DU_AN_A]]);
  await expectNothingCreated(page, harness);
});

test("AC-18 Kết nối Slack không dùng được: nêu workspace, link Kết nối Slack", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await submitAfter(page, [[a, DU_AN_A]], () => harness.setSlackWorkspace(TOKEN_A, { scopes: ["identify"] }));

  await expect(createError(page)).toHaveAttribute("data-error", "slack_check_failed", T10);
  await expect(createError(page)).toHaveAttribute("data-kind", "connection");
  await expect(createError(page)).toContainText(WS_A.name);
  await expect(createError(page)).toContainText("Chưa tạo được memo");
  await expect(createError(page)).toContainText("Kết nối Slack ở workspace này không dùng được. Mở trang Kết nối Slack, bấm “Kiểm tra lại” để xem lý do.");
  await expectSelection(page, [[a, DU_AN_A]]);
  await expectNothingCreated(page, harness);
  await page.getByTestId("catchup-create-connect").click();
  await expect(page).toHaveURL(/\/slack-catchup\/connections$/, T10);
});

test("AC-18 Slack tạm lỗi lúc kiểm: nêu workspace và số giây, bấm lại được", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  // Slack giả không làm lỗi riêng `auth.test` được nên câu trả lời này giả ở trình duyệt.
  const restore = await intercept(page, MEMOS, "POST", respond(422, { error: "slack_check_failed", workspaceId: a, check: { reason: "slack_rate_limited", retryAfterSec: 30 } }));
  await submitAfter(page, [[a, DU_AN_A]], async () => {});

  await expect(createError(page)).toHaveAttribute("data-kind", "temporary", T10);
  await expect(createError(page)).toContainText(WS_A.name);
  await expect(createError(page)).toContainText("Slack đang giới hạn số lần gọi. Chờ 30 giây rồi bấm “Tạo memo” lại.");
  await expect(createButton(page)).toBeFocused();
  await expectSelection(page, [[a, DU_AN_A]]);
  await expectNothingCreated(page, harness);

  await restore();
  await harness.holdCatchupAi();
  await create(page);
  await expect(memo(page)).toHaveAttribute("data-status", "running", T10);
  await expect(createError(page)).toHaveCount(0);
});

test("AC-18 Người khác đang tạo memo: báo trước, bấm thì từ chối, không nêu tên", async ({ page, harness, playwright, baseURL }) => {
  const { a } = await seed(page.request);
  const other = await secondAdmin(harness, playwright, baseURL!, a);
  await startHeld(harness, other, [[a, DU_AN_A]]);
  await openList(page);

  const busy = page.getByTestId("catchup-create-busy");
  await expect(busy).toHaveText(BUSY, T10);
  await expect(createButton(page)).toBeEnabled();
  await choose(page, [[a, DU_AN_A]]);
  await create(page);

  await expect(createError(page)).toHaveAttribute("data-error", "memo_running", T10);
  await expect(createError(page)).toHaveText(OTHER_RUNNING);
  await expect(createError(page)).not.toContainText("binh");
  await expect(busy).toHaveCount(0);
  await expect(memo(page)).toHaveCount(0);
  await expectSelection(page, [[a, DU_AN_A]]);
  await other.dispose();
});

test("AC-18 Memo của tôi đã chạy từ tab khác: khung memo hiện nó, không câu lỗi", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await submitAfter(page, [[a, DU_AN_A]], () => startHeld(harness, page.request, [[a, DU_AN_A]]));

  await expect(memo(page)).toHaveAttribute("data-status", "running", T10);
  await expect(createError(page)).toHaveCount(0);
});

const LOST = [
  { title: "mất mạng", created: false, handle: (route: Route) => route.abort("failed") },
  { title: "server lỗi 500", created: false, handle: respond(500, { error: "internal" }) },
  {
    title: "memo đã tạo nhưng mất câu trả lời",
    created: true,
    handle: async (route: Route) => {
      await route.fetch();
      await route.abort("failed");
    },
  },
];
for (const l of LOST) {
  test(`AC-18 Đọc lại memo trước khi báo lỗi: ${l.title}`, async ({ page, harness }) => {
    const { a } = await seed(page.request);
    await harness.holdCatchupAi();
    await intercept(page, MEMOS, "POST", l.handle);
    await submitAfter(page, [[a, DU_AN_A]], async () => {});

    if (l.created) {
      await expect(memo(page)).toHaveAttribute("data-status", "running", T10);
      await expect(createError(page)).toHaveCount(0);
    } else {
      await expect(createError(page)).toHaveAttribute("data-error", "failed", T10);
      await expect(createError(page)).toHaveText(FAILED_CREATE);
      await expect(createButton(page)).toBeFocused();
      await expectSelection(page, [[a, DU_AN_A]]);
      await expectNothingCreated(page, harness);
    }
  });
}

// ---- AC-19: tiến độ -------------------------------------------------------------

test("AC-19 Tiến độ: đang đọc channel nào, đang tóm mấy phần, đổi mà không tải lại trang", async ({ page, harness }) => {
  const { a, b } = await seed(page.request);
  await harness.holdSlackChannel(DU_AN_B);
  await harness.holdCatchupAi();
  await startMemo(page.request, [[a, DU_AN_A], [b, DU_AN_B]]);
  await openList(page);

  await expect(step(page)).toHaveAttribute("data-step", "reading", T10);
  await expect(step(page)).toHaveText("Bước 1/3: Đọc Slack");
  await expect(progress(page)).toHaveText(`Đang đọc #du-an-b · ${WS_B.name}, channel thứ 2 trên 2.`);
  await expect(page.getByTestId("catchup-memo-keeps-running")).toContainText(KEEPS_RUNNING);
  await expect(page.getByTestId("catchup-memo-waiting")).toHaveCount(0);
  await expect(createButton(page)).toBeDisabled();
  await expect(createBlocked(page)).toHaveText(BLOCKED_RUNNING);

  await harness.releaseSlack();
  await expect(step(page)).toHaveAttribute("data-step", "summarizing", T10);
  await expect(step(page)).toHaveText("Bước 2/3: Tóm tin bằng AI");
  await expect(progress(page)).toHaveText("Đã tóm 0 trên 2 phần. Số phần có thể còn tăng.");
  await expect(memo(page)).not.toContainText("%");

  await harness.releaseCatchupAi();
  await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
  await expect(step(page)).toHaveCount(0);
  await expect(createButton(page)).toBeEnabled();
});

const WAITS = [
  {
    side: "slack",
    text: WAIT_SLACK,
    arrange: (harness: Harness) => harness.failSlack([{ kind: "rate_limited", retryAfterSec: 120 }], undefined, DU_AN_A),
  },
  { side: "gateway", text: WAIT_AI, arrange: (harness: Harness) => harness.failCatchupAi([{ reason: "rate_limited", retryAfterSec: 120 }]) },
];
for (const w of WAITS) {
  test(`AC-19 Đang chờ vì ${w.side} bảo chờ: app tự chạy tiếp, huỷ được`, async ({ page, harness }) => {
    const { a } = await seed(page.request);
    await w.arrange(harness);
    await startMemo(page.request, [[a, DU_AN_A]]);
    await openList(page);

    const waiting = page.getByTestId("catchup-memo-waiting");
    await expect(waiting).toHaveAttribute("data-waiting", w.side, T10);
    await expect(waiting).toContainText(w.text);
    await cancelButton(page).click();
    await page.getByTestId("catchup-cancel-confirm").click();
    await expect(memo(page)).toHaveAttribute("data-status", "cancelled", T10);
    await expect(waiting).toHaveCount(0);
  });
}

// ---- AC-20: rời đi rồi quay lại ---------------------------------------------------

const AWAY: Array<{ title: string; finished: boolean; go: (page: Page, meanwhile: () => Promise<unknown>) => Promise<Page> }> = [
  {
    title: "sang trang khác",
    finished: false,
    go: async (page, meanwhile) => {
      await page.getByTestId("nav-catchup-connections").click();
      await meanwhile();
      await page.getByTestId("nav-catchup-channels").click();
      return page;
    },
  },
  {
    title: "tải lại trang",
    finished: false,
    go: async (page, meanwhile) => {
      await meanwhile();
      await page.reload();
      return page;
    },
  },
  {
    title: "đóng tab rồi mở lại sau khi memo xong",
    finished: true,
    go: async (page, meanwhile) => {
      const context = page.context();
      await page.close();
      await meanwhile();
      const next = await context.newPage();
      await next.goto(PAGE_URL);
      return next;
    },
  },
];
for (const away of AWAY) {
  test(`AC-20 Rời đi rồi quay lại: ${away.title}`, async ({ page, harness }) => {
    const { a } = await seed(page.request);
    await startHeld(harness, page.request, [[a, DU_AN_A]]);
    const creates: Request[] = [];
    page.context().on("request", (r) => {
      if (r.method() === "POST" && new URL(r.url()).pathname === MEMOS) creates.push(r);
    });
    await openList(page);
    await expect(step(page)).toHaveAttribute("data-step", "summarizing", T10);
    const api = page.context().request;

    const back = await away.go(page, async () => {
      if (!away.finished) return;
      await harness.releaseCatchupAi();
      await untilStatus(api, "done");
    });
    if (away.finished) await expect(memo(back)).toHaveAttribute("data-status", "done", T10);
    else await expect(step(back)).toHaveAttribute("data-step", "summarizing", T10);
    expect(creates).toHaveLength(0);
  });
}

test("AC-20 Mất luồng đẩy rồi có lại: trạng thái được đọc lại", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await startHeld(harness, page.request, [[a, DU_AN_A]]);
  await openList(page);
  await expect(step(page)).toBeVisible(T10);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);

  await harness.dropPushConnections();
  await harness.releaseCatchupAi();
  await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
});

// ---- AC-21: huỷ ------------------------------------------------------------------

test("AC-21 Huỷ: hỏi lại; không huỷ thì chạy tiếp, huỷ thì dừng gọi AI và tạo memo mới được ngay", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  await startHeld(harness, page.request, [[a, DU_AN_A]]);
  await openList(page);
  await expect(cancelButton(page)).toHaveText("Huỷ memo", T10);
  await cancelButton(page).click();

  await expect(cancelDialog(page)).toContainText("Huỷ memo đang tạo?");
  await expect(cancelDialog(page)).toContainText("Phần đã làm sẽ bị bỏ. Token AI đã dùng không lấy lại được. Không huỷ thì memo cứ chạy tiếp.");
  const keep = page.getByTestId("catchup-cancel-close");
  await expect(keep).toHaveText("Để memo chạy tiếp");
  await expect(keep).toBeFocused();
  await keep.click();
  await expect(cancelDialog(page)).toHaveCount(0);
  await expect(memo(page)).toHaveAttribute("data-status", "running");

  await cancelButton(page).click();
  await page.getByTestId("catchup-cancel-confirm").click();
  await expect(memo(page)).toHaveAttribute("data-status", "cancelled", T10);
  await expect(cancelDialog(page)).toHaveCount(0);
  await expect(memoStatus(page)).toHaveText("Đã huỷ");
  await expect(memoResult(page)).toContainText(CANCELLED);
  await expect(createButton(page)).toBeEnabled();

  await harness.releaseCatchupAi();
  await choose(page, [[a, DU_AN_A]]);
  await openConfirm(page);
  expect((await harness.catchupAi()).calls).toBe(1);
  await dialogSubmit(page).click();
  await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
});

test("AC-21 Memo xong trước khi kịp huỷ: hiện kết quả, không báo lỗi", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  const id = await startHeld(harness, page.request, [[a, DU_AN_A]]);
  const held = await holdRequest(page, `${MEMOS}/${id}/cancel`, "POST");
  await openList(page);
  await cancelButton(page).click();
  await page.getByTestId("catchup-cancel-confirm").click();
  await expect(page.getByTestId("catchup-cancel-confirm")).toHaveText("Đang huỷ…");

  await harness.releaseCatchupAi();
  await untilStatus(page.request, "done");
  held.release();

  await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
  await expect(cancelDialog(page)).toHaveCount(0);
  await expect(page.getByTestId("catchup-cancel-error")).toHaveCount(0);
});

test("AC-21 Huỷ lỗi: câu lỗi, memo vẫn đang chạy", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  const id = await startHeld(harness, page.request, [[a, DU_AN_A]]);
  await intercept(page, `${MEMOS}/${id}/cancel`, "POST", respond(500, { error: "internal" }));
  await openList(page);
  await cancelButton(page).click();
  await page.getByTestId("catchup-cancel-confirm").click();

  await expect(page.getByTestId("catchup-cancel-error")).toHaveText("Không huỷ được, memo vẫn đang chạy. Thử lại; vẫn lỗi thì báo admin.", T10);
  await expect(memo(page)).toHaveAttribute("data-status", "running");
  expect((await latest(page.request))?.status).toBe("running");
});

// ---- AC-22: kết thúc ----------------------------------------------------------------

interface Ending {
  title: string;
  end: keyof typeof END;
  status: string;
  reason?: string;
  label: string;
  texts: string[];
  /** `data-read` theo thứ tự channel; `null` = không có kết quả đọc. */
  reads: Array<string | null>;
}
const ENDINGS: Ending[] = [
  { title: "done", end: "done", status: "done", label: "Đã xong", texts: [DONE], reads: ["ok"] },
  {
    title: "done, không có tin nào",
    end: "noMessage",
    status: "done",
    label: "Không có tin",
    texts: ["Không có tin nào có chữ trong khoảng ngày này. Bridge Tools chưa gửi gì tới AI."],
    reads: ["ok"],
  },
  {
    title: "partial, thiếu một channel",
    end: "missingChannel",
    status: "partial",
    label: "Thiếu một phần",
    texts: ["Memo này chưa đủ", "Không đọc được 1 trên 2 channel. Memo không có tin nào của các channel đó."],
    reads: ["ok", "slack_error"],
  },
  {
    title: "failed vì key bị từ chối",
    end: "keyRejected",
    status: "failed",
    reason: "key_rejected",
    label: "Không tạo được",
    texts: ["Không có memo", "AI không nhận key: key sai hoặc đã bị thu hồi. Kiểm tra key ở trang Key AI; nếu dùng key chung thì báo admin."],
    reads: ["ok"],
  },
  {
    title: "failed vì không đọc được channel nào",
    end: "noChannelRead",
    status: "failed",
    reason: "no_channel_read",
    label: "Không tạo được",
    texts: ["Không có memo", "Không đọc được channel nào. Bridge Tools chưa gửi gì tới AI."],
    reads: ["slack_error", "slack_error"],
  },
  { title: "cancelled", end: "cancelled", status: "cancelled", label: "Đã huỷ", texts: [CANCELLED], reads: [null] },
  {
    title: "cancelled vì admin gỡ workspace",
    end: "workspaceRemoved",
    status: "cancelled",
    reason: "workspace_removed",
    label: "Đã dừng",
    texts: ["Memo dừng vì admin đã gỡ một workspace trong memo này. Không có nội dung nào được giữ lại."],
    reads: [null, null],
  },
  {
    title: "interrupted",
    end: "interrupted",
    status: "interrupted",
    label: "Bị dừng giữa chừng",
    texts: [
      "Chưa có memo",
      "Memo bị dừng giữa chừng, thường vì Bridge Tools tắt hoặc khởi động lại. App không tự chạy lại; cần thì bấm “Chạy lại”.",
    ],
    reads: [null],
  },
];
for (const e of ENDINGS) {
  test(`AC-22 Kết thúc: ${e.title}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    await END[e.end](harness, page.request, ids);
    await openList(page);

    await expect(memo(page)).toHaveAttribute("data-status", e.status, T10);
    if (e.reason) await expect(memo(page)).toHaveAttribute("data-reason", e.reason);
    await expect(memoStatus(page)).toHaveText(e.label);
    for (const text of e.texts) await expect(memoResult(page)).toContainText(text);
    if (e.status !== "done") await expect(memo(page)).not.toContainText(DONE);
    if (e.reason === "workspace_removed") await expect(memo(page)).not.toContainText("Bạn đã huỷ");

    await expect(memoChannels(page)).toHaveCount(e.reads.length);
    for (const [i, read] of e.reads.entries()) {
      const channel = memoChannels(page).nth(i);
      if (read === null) {
        await expect(channel).not.toHaveAttribute("data-read", /.*/);
        await expect(channel).not.toContainText("Đã đọc");
        await expect(channel).not.toContainText("Không đọc được");
      } else await expect(channel).toHaveAttribute("data-read", read);
    }
    const failed = e.reads.filter((read) => read === "slack_error").length;
    await expect(page.getByTestId("catchup-memo-channel-problem")).toHaveCount(failed);
    for (let i = 0; i < failed; i++) await expect(page.getByTestId("catchup-memo-channel-problem").nth(i)).toContainText("Slack trả về lỗi khi đọc channel này.");
    if (failed > 0 && failed < e.reads.length) await expect(memoChannels(page).nth(0)).toContainText("Đã đọc");

    const keyLink = page.getByTestId("catchup-memo-ai-link");
    if (e.reason === "key_rejected") await expect(keyLink).toHaveText("Mở Key AI");
    else await expect(keyLink).toHaveCount(0);
  });
}

// ---- AC-23: đã dùng AI bao nhiêu ------------------------------------------------------

const vn = (n: number) => n.toLocaleString("vi-VN");

for (const u of [
  { end: "done", calls: 2, extra: false },
  { end: "missingChannel", calls: 2, extra: true },
] as const) {
  test(`AC-23 Số lần gọi và số token: ${u.end}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    await END[u.end](harness, page.request, ids);
    const { ai } = (await latest(page.request))!;
    expect(ai.calls).toBe(u.calls);
    await openList(page);

    await expect(memoUsage(page)).toContainText(
      `Đã gọi AI ${u.calls} lần. AI báo đã dùng ${vn(ai.inputTokens!)} token vào và ${vn(ai.outputTokens!)} token ra.`,
      T10,
    );
    if (u.extra) await expect(memoUsage(page)).toContainText(FAILED_CALL_MAY_MISS);
    else await expect(memoUsage(page)).not.toContainText(FAILED_CALL_MAY_MISS);
  });
}

test("AC-23 Gateway không báo số token: nói không có số, không hiện 0", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.cancelled(harness, page.request, ids);
  await openList(page);

  await expect(memoUsage(page)).toContainText("Đã gọi AI 1 lần. AI không báo số token.", T10);
  await expect(memoUsage(page)).not.toContainText("0 token");
  await expect(memoUsage(page)).not.toContainText(FAILED_CALL_MAY_MISS);
});

test("AC-23 Bị dừng giữa chừng: có thể đã tốn token, không nói là 0", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.interrupted(harness, page.request, ids);
  await openList(page);

  await expect(memoUsage(page)).toContainText(MAYBE_SPENT, T10);
  await expect(memoUsage(page)).not.toContainText("Chưa gọi AI");
  await expect(memoUsage(page)).not.toContainText("0 lần");
});

// ---- AC-24: chạy lại -----------------------------------------------------------------

test("AC-24 Chạy lại: hộp dùng lựa chọn của memo cũ, xác nhận thì thay lựa chọn và tạo memo mới", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.missingChannel(harness, page.request, ids);
  const creates = watchCreates(page);
  await openList(page);
  await choose(page, [[ids.a, NOI_BO_A]], "2026-11-20", "2026-11-21");
  await expect(rerunButton(page)).toHaveText("Chạy lại");
  await rerunButton(page).click();

  await expect(dialog(page)).toHaveAttribute("data-mode", "rerun", T10);
  await expect(page.getByRole("dialog")).toContainText(RERUN_TITLE);
  await expect(page.getByRole("dialog")).toContainText(confirmLead(2));
  await expect(page.getByTestId("catchup-confirm-rerun")).toContainText(RERUN_NOTE);
  await expect(page.getByTestId("catchup-confirm-replaces")).toContainText(REPLACES);
  await expect(dialogChannels(page).filter({ hasText: `#du-an-a · ${WS_A.name}` })).toHaveCount(1);
  await expect(dialogChannels(page).filter({ hasText: `#du-an-b · ${WS_B.name}` })).toHaveCount(1);
  await expect(page.getByTestId("catchup-confirm-range")).toContainText(PERIOD);
  await expect(page.getByTestId("catchup-confirm-call-names")).toContainText("Nam-san");
  await expect(page.getByTestId("catchup-confirm-removed")).toHaveCount(0);
  await expect(dialogSubmit(page)).toHaveText("Gửi và chạy lại");

  // Đóng hộp: lựa chọn đang có chưa bị thay, chưa gửi gì.
  await dialogClose(page).click();
  await expect(rerunButton(page)).toBeFocused();
  await expect(from(page)).toHaveValue("2026-11-20");
  await expect(box(page, ids.a, NOI_BO_A)).toBeChecked();
  expect(creates).toHaveLength(0);

  await harness.holdCatchupAi();
  await rerunButton(page).click();
  await dialogSubmit(page).click();
  await expect(memo(page)).toHaveAttribute("data-status", "running", T10);
  await expectSelection(page, [[ids.a, DU_AN_A], [ids.b, DU_AN_B]]);
  await expect(callNames(page)).toHaveValue("anh Nam, Nam-san");
  expect(creates.map((r) => r.postDataJSON())).toEqual([
    { channels: channelRefs([[ids.a, DU_AN_A], [ids.b, DU_AN_B]]), from: FROM, to: TO, callNames: ["anh Nam", "Nam-san"] },
  ]);
});

for (const end of ["keyRejected", "cancelled", "interrupted"] as const) {
  test(`AC-24 Chạy lại được memo ${end}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    await END[end](harness, page.request, ids);
    await openList(page);
    await rerunButton(page).click();
    await expect(dialog(page)).toHaveAttribute("data-mode", "rerun", T10);
    // Chưa chọn gì trên trang thì không có gì bị thay.
    await expect(page.getByTestId("catchup-confirm-replaces")).toHaveCount(0);
    await dialogSubmit(page).click();

    await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
    await expectSelection(page, [[ids.a, DU_AN_A]]);
  });
}

test("AC-24 Memo đã xong không có nút Chạy lại", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.done(harness, page.request, ids);
  await openList(page);
  await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
  await expect(rerunButton(page)).toHaveCount(0);
});

test("AC-24 Chạy lại bị từ chối: lựa chọn của memo cũ đã ở khung, sửa được tại chỗ", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.keyRejected(harness, page.request, ids);
  await openList(page);
  await rerunButton(page).click();
  await harness.setSlackChannels(TOKEN_A, [{ id: NOI_BO_A, name: "noi-bo-a", isPrivate: true }]);
  await dialogSubmit(page).click();

  await expect(picked(page, ids.a, DU_AN_A)).toHaveAttribute("data-problem", "channel_not_member", T10);
  await expect(picked(page, ids.a, DU_AN_A).getByTestId("catchup-selected-problem")).toHaveText(NOT_MEMBER);
  await expect(from(page)).toHaveValue(FROM);
  await expect(to(page)).toHaveValue(TO);
  await expect(memo(page)).toHaveAttribute("data-status", "failed");
});

test("AC-24 Channel thuộc workspace đã gỡ: hộp nói bỏ channel nào ra", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.workspaceRemoved(harness, page.request, ids);
  const creates = watchCreates(page);
  await openList(page);
  await rerunButton(page).click();

  await expect(page.getByTestId("catchup-confirm-removed")).toContainText(`Bỏ ra vì workspace đã bị gỡ: #du-an-b · ${WS_B.name}.`, T10);
  await expect(dialogChannels(page)).toHaveCount(1);
  await expect(dialogChannels(page)).toContainText(`#du-an-a · ${WS_A.name}`);
  await dialogSubmit(page).click();
  await expect(memo(page)).toHaveAttribute("data-status", "done", T10);
  expect(creates.map((r) => (r.postDataJSON() as { channels: unknown }).channels)).toEqual([channelRefs([[ids.a, DU_AN_A]])]);
});

test("AC-24 Mọi channel thuộc workspace đã gỡ: không có nút, nói cần chọn lại", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.interrupted(harness, page.request, ids);
  await removeWorkspace(page.request, ids.a);
  await openList(page);

  await expect(page.getByTestId("catchup-memo-rerun-impossible")).toHaveText(
    "Mọi channel của memo này thuộc workspace đã bị gỡ nên không chạy lại được. Chọn channel khác để tạo memo mới.",
    T10,
  );
  await expect(rerunButton(page)).toHaveCount(0);
  await expect(memoResult(page)).not.toContainText("cần thì bấm “Chạy lại”");
  await expect(createButton(page)).toBeEnabled();
});

const RERUN_BLOCKS: Array<{ reason: string; text: string; arrange: (page: Page) => Promise<unknown> }> = [
  { reason: "channels_loading", text: "Chờ tải xong danh sách channel.", arrange: (page) => holdRequest(page, CHANNELS, "GET") },
  {
    reason: "channels_error",
    text: "Cần tải được danh sách channel trước.",
    arrange: (page) => intercept(page, CHANNELS, "GET", respond(500, { error: "internal" })),
  },
  { reason: "ai", text: "Xử lý phần AI ở trên trước.", arrange: (page) => setBaseUrl(page.request, URL_B) },
];
for (const b of RERUN_BLOCKS) {
  test(`AC-24 Chạy lại chưa bấm được: ${b.reason}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    await END.keyRejected(harness, page.request, ids);
    await b.arrange(page);
    await openPage(page);

    await expect(rerunBlocked(page)).toHaveAttribute("data-reason", b.reason, T10);
    await expect(rerunBlocked(page)).toHaveText(b.text);
    await expect(rerunButton(page)).toBeDisabled();
  });
}

test("AC-24 Mở trang, tải lại hay nối lại luồng đẩy không tự tạo memo", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await END.interrupted(harness, page.request, ids);
  const creates = watchCreates(page);
  await openList(page);
  await expect(rerunButton(page)).toBeEnabled(T10);
  await page.reload();
  await expect(rerunButton(page)).toBeEnabled(T10);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);
  await harness.dropPushConnections();
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);

  await expect(memo(page)).toHaveAttribute("data-status", "interrupted");
  expect(creates).toHaveLength(0);
  expect((await harness.catchupAi()).calls).toBe(0);
});
