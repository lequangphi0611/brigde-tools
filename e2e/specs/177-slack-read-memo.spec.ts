// @story: 177
import { test, expect, type Harness, type SeedMemo, type SeedMemoChannel } from "../support/harness";
import type { APIRequestContext, APIResponse, BrowserContext, Locator, Page, PlaywrightWorkerArgs, Request, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };

const TOOL = "slack-catchup";
const LIST_URL = "/slack-catchup";
const CHANNELS_URL = "/slack-catchup/channels";
const API = "/api/slack-catchup";
const MEMOS = `${API}/memos`;
const LATEST = `${MEMOS}/latest`;
const memoUrl = (id: number | string) => `/slack-catchup/memos/${id}`;

const ORG = "tencongty.enterprise.slack.com";
const WS_A = { name: "Dự án A", host: "duan-a.slack.com" };
const WS_B = { name: "Dự án B", host: "duan-b.slack.com" };
/** Token giả của hai workspace trong `FAKE_SLACK_WORKSPACES`; không phải token thật. */
const TOKEN_A = "xoxp-fake-workspace-a-0000000000000000AAAA";
const TOKEN_B = "xoxp-fake-workspace-b-0000000000000000BBBB";

const DU_AN_A = "C0FAKEA001";
const NOI_BO_A = "G0FAKEA002";
const DU_AN_B = "C0FAKEB001";
/** Mã không phải channel công khai hay riêng tư: app không dựng được link tin gốc (link `null`, giờ vẫn có). */
const NO_LINK = "D0FAKEA009";

const URL_A = "https://litellm.corp-test.local";
const AI_KEY = { token: "sk-user1-0123456789abcdefWXYZ", model: "mo-hinh-thu" };
const PASSWORD = "mat-khau-quan-tri-2";
const LAN_CLIENT = "192.168.1.20";

const FROM = "2026-11-24";
const TO = "2026-11-25";
const RANGE = "24/11/2026 – 25/11/2026";
const TITLE = `Memo ${RANGE}`;
/** 09:05 ngày 01/12/2026 giờ VN. */
const T0 = "2026-12-01T02:05:00.000Z";
const CREATED = "2 ngày, tạo lúc 09:05 ngày 01/12/2026 (giờ Việt Nam)";

/** Tin gửi `minute` phút sau 09:00 ngày 24/11/2026 giờ VN. */
const ts = (minute: number) => `${1_795_485_600 + minute * 60}.000100`;
/** 10:00 ngày 31/12/2025 giờ VN: khác năm của ngày cuối memo. */
const TS_LAST_YEAR = "1767150000.000100";
const linkOf = (host: string, channel: string, at: string, threadTs?: string) =>
  `https://${host}/archives/${channel}/p${at.replace(".", "")}${threadTs ? `?thread_ts=${threadTs}&cid=${channel}` : ""}`;

/** Trình duyệt ở múi giờ khác Việt Nam: mọi giờ trên màn phải là giờ Việt Nam. */
test.use({ timezoneId: "America/New_York" });

// ---- Copy (mục "UI (177f)") --------------------------------------------------

const CAVEAT = "AI viết memo này nên có thể sót hoặc sai. Cần chắc thì bấm giờ gửi để mở tin gốc trên Slack.";
const UNMERGED = "Dưới đây là các ý chưa ghép, nên có thể trùng nhau.";
const NOTHING_WAITING = "AI không thấy việc nào đang chờ bạn trong các tin đã đọc. AI có thể sót.";
const ONLY_MOVED = "AI không xếp việc nào vào nhóm này, nhưng có ý cần bạn xem ở dưới.";
const EXCLUDED_TAGS = "Tin gắn @channel, @here không được tính.";
const NO_MENTION = `Không có tin nào nhắc tên bạn trong các tin đã đọc. ${EXCLUDED_TAGS}`;
const ALL_COVERED = "Mọi tin nhắc tên bạn đều đã có ý trong memo.";
const NOT_FOUND = "Không có memo này trong các memo của bạn. Có thể memo đã bị xoá.";
const DELETED = `Đã xoá memo ${RANGE}.`;
const NO_TEXT_CHANNEL = "Không có tin nào có chữ trong khoảng ngày này.";
const NO_TEXT_MEMO = `${NO_TEXT_CHANNEL} Bridge Tools chưa gửi gì tới AI.`;
const withoutText = (n: number) => `${n} tin không có chữ (thẻ của bot, file, ảnh): Bridge Tools không đọc được nội dung.`;
const NOT_DELETED = "Chưa xoá được memo. Thử lại; vẫn lỗi thì báo admin.";
const STILL_RUNNING = "Memo đang tạo thì chưa xoá được. Huỷ memo ở trang Chọn channel trước.";
const GROUP_NAMES = {
  waiting_on_me: "Đang chờ bạn",
  decided: "Quyết định đã chốt",
  deadline_scope_change: "Đổi deadline, phạm vi",
  open_issue: "Vấn đề còn mở",
  fyi: "Nên biết",
} as const;

// ---- Dựng dữ liệu bằng API thật (mọi lời gọi đều phải đúng mã) ---------------

const JSON_HEADERS = { "content-type": "application/json" };

async function send(api: APIRequestContext, method: string, url: string, data: unknown, status = 200): Promise<APIResponse> {
  const res = await api.fetch(url, { method, headers: JSON_HEADERS, data: data as object });
  expect(res.status(), `${method} ${url}: ${await res.text()}`).toBe(status);
  return res;
}
const connectSlack = (api: APIRequestContext, workspaceId: number, token: string) => send(api, "PUT", `${API}/connections/${workspaceId}`, { token });
const removeWorkspace = (api: APIRequestContext, id: number) => send(api, "DELETE", `${API}/admin/workspaces/${id}`, { confirmed: true });
const saveKey = (api: APIRequestContext) => send(api, "PUT", "/api/account/ai-key", AI_KEY);

async function addWorkspace(api: APIRequestContext, ws: { name: string; host: string }): Promise<number> {
  const res = await send(api, "POST", `${API}/admin/workspaces`, ws);
  const view = (await res.json()) as { workspaces: Array<{ id: number; host: string }> };
  return view.workspaces.find((w) => w.host === ws.host)!.id;
}
interface Ids {
  a: number;
  b: number;
}
/** Domain, hai workspace đã kết nối, base URL, key riêng, xác nhận gateway: tạo memo được. */
async function seed(api: APIRequestContext, names: { a?: string; b?: string } = {}): Promise<Ids> {
  await send(api, "PUT", `${API}/admin/domain`, { domain: ORG });
  const a = await addWorkspace(api, { ...WS_A, name: names.a ?? WS_A.name });
  const b = await addWorkspace(api, { ...WS_B, name: names.b ?? WS_B.name });
  await connectSlack(api, a, TOKEN_A);
  await connectSlack(api, b, TOKEN_B);
  await send(api, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: URL_A });
  await saveKey(api);
  const { createHash } = await import("node:crypto");
  await send(api, "PUT", `${API}/admin/gateway-confirmation`, { fingerprint: createHash("sha256").update(URL_A).digest("hex").slice(0, 8) });
  return { a, b };
}

type Picks = Array<[number, string]>;
const channelRefs = (picks: Picks) => picks.map(([workspaceId, channelId]) => ({ workspaceId, channelId }));

interface MemoBody {
  id: number;
  status: string;
  progress: null | { step: string };
  ai: { calls: number };
}
async function latest(api: APIRequestContext) {
  const res = await api.get(LATEST);
  expect(res.status()).toBe(200);
  return ((await res.json()) as { memo: MemoBody | null }).memo;
}
async function startMemo(api: APIRequestContext, picks: Picks): Promise<number> {
  const res = await send(api, "POST", MEMOS, { channels: channelRefs(picks), from: FROM, to: TO, callNames: [] }, 202);
  return ((await res.json()) as { memo: { id: number } }).memo.id;
}
async function untilStatus(api: APIRequestContext, status: string) {
  await expect.poll(async () => (await latest(api))?.status, T10).toBe(status);
}
async function startHeld(harness: Harness, api: APIRequestContext, picks: Picks) {
  await harness.holdCatchupAi();
  const before = (await harness.catchupAi()).calls;
  const id = await startMemo(api, picks);
  await expect.poll(async () => (await latest(api))?.progress?.step, T10).toBe("summarizing");
  await expect.poll(async () => (await harness.catchupAi()).calls, T10).toBe(before + picks.length);
  return id;
}

type Arrange = (harness: Harness, api: APIRequestContext, ids: Ids) => Promise<number>;
/** Các kết cục của memo, dựng qua API thật và đồ giả; trả id memo. */
const END = {
  done: async (_h, api, { a }) => {
    const id = await startMemo(api, [[a, DU_AN_A]]);
    await untilStatus(api, "done");
    return id;
  },
  noMessage: async (_h, api, { a }) => {
    const id = await startMemo(api, [[a, NOI_BO_A]]);
    await untilStatus(api, "done");
    return id;
  },
  missingChannel: async (harness, api, { a, b }) => {
    await harness.failSlack([{ kind: "slack_error", code: "internal_error" }], undefined, DU_AN_B);
    const id = await startMemo(api, [[a, DU_AN_A], [b, DU_AN_B]]);
    await untilStatus(api, "partial");
    return id;
  },
  keyRejected: async (harness, api, { a }) => {
    await harness.failCatchupAi([{ reason: "key_rejected" }]);
    const id = await startMemo(api, [[a, DU_AN_A]]);
    await untilStatus(api, "failed");
    return id;
  },
  noChannelRead: async (harness, api, { a, b }) => {
    const failure = { kind: "slack_error", code: "internal_error" } as const;
    await harness.failSlack([failure], undefined, DU_AN_A);
    await harness.failSlack([failure], undefined, DU_AN_B);
    const id = await startMemo(api, [[a, DU_AN_A], [b, DU_AN_B]]);
    await untilStatus(api, "failed");
    return id;
  },
  cancelled: async (harness, api, { a }) => {
    const id = await startHeld(harness, api, [[a, DU_AN_A]]);
    await send(api, "POST", `${MEMOS}/${id}/cancel`, {});
    await expect.poll(async () => (await latest(api))?.ai.calls, T10).toBe(1);
    await harness.releaseCatchupAi();
    return id;
  },
  workspaceRemoved: async (harness, api, { a, b }) => {
    const id = await startHeld(harness, api, [[a, DU_AN_A], [b, DU_AN_B]]);
    await removeWorkspace(api, b);
    await untilStatus(api, "cancelled");
    await harness.releaseCatchupAi();
    return id;
  },
  interrupted: async (harness, api, { a }) => {
    await harness.seedInterruptedMemo({ from: FROM, to: TO, channels: channelRefs([[a, DU_AN_A]]) });
    await untilStatus(api, "interrupted");
    return (await latest(api))!.id;
  },
} satisfies Record<string, Arrange>;

// ---- Memo gieo ----------------------------------------------------------------

const chA = (ids: Ids, over: Partial<SeedMemoChannel> = {}): SeedMemoChannel => ({ workspaceId: ids.a, channelId: DU_AN_A, read: "ok", ...over });
const chB = (ids: Ids, over: Partial<SeedMemoChannel> = {}): SeedMemoChannel => ({ workspaceId: ids.b, channelId: DU_AN_B, read: "ok", ...over });
const seeded = (channels: SeedMemoChannel[], over: Partial<SeedMemo> = {}): SeedMemo => ({ from: FROM, to: TO, status: "done", channels, ...over });
const point = (group: keyof typeof GROUP_NAMES, text: string, ...at: Array<string | [string, string]>) => ({
  group,
  text,
  messages: at.map((m) => (typeof m === "string" ? { ts: m } : { ts: m[0], threadTs: m[1] })),
});

/** Memo đủ mọi phần: ba channel, đủ năm nhóm, việc chờ tôi bị xếp chỗ khác và bị rơi, tin nhắc tên, chỗ có thể sót. */
const richMemo = (ids: Ids): SeedMemo =>
  seeded(
    [
      chA(ids, {
        counts: { messages: 1234, threadsRead: 9, threadsSkipped: 3, lookbackDays: 30, lookbackNeededDays: 30 },
        points: [
          point("waiting_on_me", "Chị Lan chờ bạn duyệt 「仕様書」 ở ch1 trước thứ Sáu.", [ts(12), ts(0)], ts(0)),
          point("waiting_on_me", "Trả lời anh Tanaka về lịch nghiệm thu (検収).", ts(20)),
          point("decided", "Chốt dời ngày phát hành sang 5/12.", [ts(75), ts(60)]),
          point("waiting_on_me", "Bạn cần xác nhận tài khoản thử nghiệm.", ts(90)),
          point("waiting_on_me", "Bạn cần gửi báo giá cho đối tác.", ts(95)),
          point("fyi", "Máy chủ CI đổi địa chỉ.", ts(100)),
          point("open_issue", "Chưa rõ ai viết tài liệu cài đặt.", "khong-phai-ts"),
        ],
        coverage: { truncated: 2, messagesUncited: 57, discardedPoints: 1, threadsUnjudged: [ts(300), ts(301)], threadsWithoutPoints: [TS_LAST_YEAR, ts(310)] },
        mentions: [
          { ts: ts(0), kind: "tag" },
          { ts: ts(12), threadTs: ts(0), kind: "name" },
          { ts: ts(200), kind: "tag" },
          { ts: ts(210), threadTs: ts(60), kind: "name" },
        ],
      }),
      chB(ids, {
        counts: { messages: 40, threadsRead: 3 },
        points: [point("deadline_scope_change", "Bản đầu bỏ phần xuất CSV.", ts(1500)), point("decided", "Đội B đồng ý ngày phát hành mới.", ts(1560))],
        coverage: { messagesUncited: 5 },
        mentions: [{ ts: ts(1500), kind: "tag" }],
      }),
      { workspaceId: ids.a, channelId: NO_LINK, name: "kenh-cu", read: "ok", counts: { messages: 1 }, points: [point("fyi", "Kênh cũ còn một thông báo.", ts(30))] },
    ],
    {
      merge: {
        status: "done",
        discardedItems: 2,
        items: [
          { group: "fyi", text: "Tài khoản thử nghiệm cần xác nhận (ch1).", pointCodes: ["ch1-p4"] },
          { group: "open_issue", text: "Chưa rõ ai viết tài liệu cài đặt (ch1).", pointCodes: ["ch1-p7"] },
          { group: "decided", text: "Ngày phát hành dời sang 5/12 (ch1, ch2).", pointCodes: ["ch1-p3", "ch2-p2"] },
          { group: "waiting_on_me", text: "Duyệt 「仕様書」 ở ch1 trước thứ Sáu.", pointCodes: ["ch1-p1"] },
          { group: "deadline_scope_change", text: "Bỏ xuất CSV khỏi bản đầu (ch2).", pointCodes: ["ch2-p1"] },
          { group: "waiting_on_me", text: "Trả lời anh Tanaka về lịch nghiệm thu.", pointCodes: ["ch1-p2"] },
          { group: "fyi", text: "ch3 còn một thông báo.", pointCodes: ["ch3-p1"] },
        ],
      },
    },
  );
/** Memo đơn giản, đủ để có nội dung: một quyết định ở một channel. */
const simpleMemo = (ids: Ids, over: Partial<SeedMemo> = {}): SeedMemo =>
  seeded([chA(ids, { points: [point("decided", "Chốt dùng bản thiết kế mới.", ts(0))] })], over);

async function seedAt(harness: Harness, api: APIRequestContext, memo: SeedMemo): Promise<number> {
  await harness.setClock(T0);
  const id = await harness.seedMemo(memo);
  const res = await api.get(`${MEMOS}/${id}`);
  expect(res.status(), await res.text()).toBe(200);
  return id;
}

// ---- Tương tác như người dùng -----------------------------------------------

const memoPage = (page: Page) => page.getByTestId("catchup-memo-page");
const title = (page: Page) => page.getByRole("heading", { level: 1, name: TITLE });
const groups = (page: Page) => page.getByTestId("catchup-group");
const group = (page: Page, name: keyof typeof GROUP_NAMES) => page.locator(`[data-testid="catchup-group"][data-group="${name}"]`);
const itemTexts = (scope: Page | Locator) => scope.getByTestId("catchup-item-text");
const item = (page: Page, text: string) => page.getByTestId("catchup-item").filter({ hasText: text });
const origins = (scope: Locator) => scope.getByTestId("catchup-origin");
/** Chỉ phần đang hiện: nội dung gập có thể vẫn nằm trong DOM. */
const shown = (scope: Locator) => scope.filter({ visible: true });
const coverageChannel = (page: Page, channelId: string) => page.locator(`[data-testid="catchup-coverage-channel"][data-channel-id="${channelId}"]`);
const kind = (scope: Locator, name: string) => scope.locator(`[data-testid="catchup-coverage-kind"][data-kind="${name}"]`);
const listRow = (page: Page, id: number) => page.locator(`[data-testid="catchup-memos-row"][data-memo-id="${id}"]`);
const deleteDialog = (page: Page) => page.getByTestId("catchup-memo-delete-dialog");
const confirmDelete = (page: Page) => page.getByTestId("catchup-memo-delete-confirm");
const notFound = (page: Page) => page.getByTestId("catchup-memo-not-found");

async function openMemo(page: Page, id: number) {
  await page.goto(memoUrl(id));
  await expect(memoPage(page)).toHaveAttribute("data-memo-id", String(id), T10);
}
async function openList(page: Page) {
  await page.goto(LIST_URL);
  await expect(page.getByTestId("catchup-memos-page")).toBeVisible(T10);
}
const openChannels = async (page: Page) => {
  await page.goto(CHANNELS_URL);
  await expect(page.getByTestId("catchup-channels-page")).toBeVisible(T10);
};
/** Thứ tự trong DOM của các phần khớp `selector`, ghi bằng testid (kèm `data-group` nếu có). */
const domOrder = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => els.map((e) => [e.getAttribute("data-testid"), e.getAttribute("data-group")].filter(Boolean).join(":")));

/** Xử lý riêng các request của trang khớp `path` + `method`; trả hàm gỡ. */
async function intercept(page: Page, path: string, method: string, handle: (route: Route) => Promise<unknown>) {
  const matches = (url: URL) => url.pathname === path;
  const handler = async (route: Route) => {
    if (route.request().method() !== method) return route.fallback();
    await handle(route);
  };
  await page.route(matches, handler);
  return () => page.unroute(matches, handler);
}
const respond = (status: number, body: object) => (route: Route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
function watch(page: Page, method: string, prefix: string): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === method && new URL(r.url()).pathname.startsWith(prefix)) seen.push(r);
  });
  return seen;
}
/** Chặn và ghi lại mọi request ra ngoài app: không test nào mở Slack thật hay tải địa chỉ trong chữ. */
async function blockOutside(page: Page, baseURL: string): Promise<string[]> {
  const seen: string[] = [];
  await page.context().route(
    (url) => url.protocol.startsWith("http") && url.host !== new URL(baseURL).host,
    async (route) => {
      seen.push(route.request().url());
      await route.abort();
    },
  );
  return seen;
}
async function actAs(harness: Harness, context: BrowserContext, baseURL: string, username: string) {
  const session = await harness.createSession(username);
  await context.clearCookies();
  await context.addCookies([{ name: session.cookieName, value: session.token, url: baseURL }]);
}
/** Admin thứ hai có Slack và key riêng, trên context request riêng (không đụng cookie của page). */
async function secondAdmin(harness: Harness, playwright: PlaywrightWorkerArgs["playwright"], baseURL: string, workspaceId: number) {
  await harness.createAccount({ username: "binh", password: PASSWORD, role: "admin" });
  const session = await harness.createSession("binh");
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${session.cookieName}=${session.token}`, origin: baseURL } });
  await connectSlack(api, workspaceId, TOKEN_A);
  await saveKey(api);
  return api;
}

// ---- Đường thật ---------------------------------------------------------------

test("AC-10, AC-12 Tạo memo ở Chọn channel, bấm Đọc memo, thấy việc đang chờ và link tin gốc", async ({ page, harness: _harness, baseURL }) => {
  const { a } = await seed(page.request);
  const outside = await blockOutside(page, baseURL!);
  await openChannels(page);
  const row = page.locator(`[data-testid="catchup-channel"][data-workspace-id="${a}"][data-channel-id="${DU_AN_A}"]`);
  await row.getByTestId("catchup-channel-checkbox").check();
  await page.getByTestId("catchup-range-from").fill(FROM);
  await page.getByTestId("catchup-range-to").fill(TO);
  await page.getByTestId("catchup-create").click();
  await page.getByTestId("catchup-confirm-submit").click();
  await expect(page.getByTestId("catchup-memo")).toHaveAttribute("data-status", "done", T10);
  const id = (await latest(page.request))!.id;

  await page.getByRole("link", { name: "Đọc memo" }).click();
  await expect(page).toHaveURL(new RegExp(`${memoUrl(id)}$`), T10);
  await expect(memoPage(page)).toHaveAttribute("data-status", "done", T10);
  await expect(memoPage(page)).toHaveAttribute("data-merge", "done");
  await expect(title(page)).toBeVisible();

  const waiting = group(page, "waiting_on_me");
  await expect(itemTexts(waiting)).toHaveText([/^Memo: Ý giả từ tin m\d+$/]);
  const link = origins(waiting).first();
  await expect(link).toHaveText(/24\/11 09:00/);
  await expect(link).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, ts(0)));
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const toggle = waiting.getByTestId("catchup-item-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(waiting.getByTestId("catchup-point")).toContainText("Ý giả từ tin");
  await expect(itemTexts(group(page, "fyi")).first()).toContainText("Memo: Ý giả từ tin");
  expect(outside).toEqual([]);
});

// ---- AC-8: vào màn -------------------------------------------------------------

test("AC-8 Vào màn từ shell: mục Memo ngay sau Chọn channel, là trang hiện tại cả ở trang đọc", async ({ page, harness }) => {
  const id = await seedAt(harness, page.request, simpleMemo(await seed(page.request)));
  await page.goto("/");
  const tool = page.getByTestId("app-sidebar").locator(`li[data-tool="${TOOL}"]`);
  await expect(tool).toBeVisible(T10);
  await expect
    .poll(() => page.getByTestId("app-sidebar").locator('[data-testid^="nav-catchup-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))), T10)
    .toEqual(["nav-catchup-channels", "nav-catchup-memos", "nav-catchup-connections", "nav-catchup-settings"]);

  const nav = page.getByTestId("app-sidebar").getByTestId("nav-catchup-memos");
  await expect(nav).toHaveText(/Memo/);
  await nav.click();
  await expect(page).toHaveURL(/\/slack-catchup$/, T10);
  await expect(nav).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "Memo", exact: true })).toBeVisible(T10);

  await listRow(page, id).getByTestId("catchup-memos-open").click();
  await expect(page).toHaveURL(new RegExp(`${memoUrl(id)}$`), T10);
  await expect(nav).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("app-sidebar").getByTestId("nav-catchup-channels")).not.toHaveAttribute("aria-current", "page");
});

test("AC-8 Member chưa được cấp tool: trang chưa được cấp quyền, không request memo nào", async ({ page, context, baseURL, harness }) => {
  await harness.createAccount({ username: "an", password: PASSWORD, role: "member" });
  await harness.setAccess("an", [{ tool: "translator", projects: ["org:fake/1"] }]);
  await actAs(harness, context, baseURL!, "an");
  const seen = watch(page, "GET", `${API}/`);
  for (const url of [LIST_URL, memoUrl(1)]) {
    await page.goto(url);
    const noAccess = page.getByTestId("no-access-page");
    await expect(noAccess).toBeVisible(T10);
    await expect(noAccess).toHaveAttribute("data-tool", TOOL);
    await expect(page.getByTestId("nav-catchup-memos")).toHaveCount(0);
  }
  expect(seen.map((r) => r.url())).toEqual([]);
});

test("AC-8 Mở từ máy khác qua LAN: đọc và xoá được", async ({ page, harness }) => {
  const id = await seedAt(harness, page.request, simpleMemo(await seed(page.request)));
  await harness.setClientAddress(LAN_CLIENT);
  await openList(page);
  await listRow(page, id).getByTestId("catchup-memos-open").click();
  await expect(itemTexts(page)).toHaveText(["Chốt dùng bản thiết kế mới."], T10);
  await page.getByTestId("catchup-memo-delete").click();
  await confirmDelete(page).click();
  await expect(page.getByTestId("catchup-memos-deleted")).toHaveText(DELETED, T10);
  await send(page.request, "GET", `${MEMOS}/${id}`, undefined, 404);
});

// ---- AC-9: danh sách -------------------------------------------------------------

test("AC-9 Danh sách: mọi trạng thái, mới nhất trước, memo đang chạy tự đổi khi xong; memo nào cũng mở được", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await harness.setClock(T0);
  const done = await END.done(harness, page.request, ids);
  const cancelled = await END.cancelled(harness, page.request, ids);
  const failed = await END.keyRejected(harness, page.request, ids);
  const interrupted = await END.interrupted(harness, page.request, ids);
  const partial = await END.missingChannel(harness, page.request, ids);
  const running = await startHeld(harness, page.request, [[ids.a, DU_AN_A]]);
  await openList(page);

  const rows = [
    { id: running, status: "running", label: "Đang tạo" },
    { id: partial, status: "partial", label: "Thiếu một phần", summary: "Memo này chưa đủ: không đọc được 1 trên 2 channel." },
    { id: interrupted, status: "interrupted", label: "Bị dừng giữa chừng", summary: "Chưa có memo: bị dừng giữa chừng." },
    { id: failed, status: "failed", label: "Không tạo được", summary: "Không tạo được memo." },
    { id: cancelled, status: "cancelled", label: "Đã huỷ", summary: "Bạn đã huỷ memo này." },
    { id: done, status: "done", label: "Đã xong" },
  ];
  await expect(page.getByTestId("catchup-memos-row")).toHaveCount(rows.length, T10);
  expect(await page.getByTestId("catchup-memos-row").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-memo-id"))))).toEqual(rows.map((r) => r.id));
  await expect(page.getByTestId("catchup-memos-page")).toContainText("Các memo bạn đã tạo, mới nhất ở trên.");
  for (const r of rows) {
    const row = listRow(page, r.id);
    await expect(row).toHaveAttribute("data-status", r.status);
    await expect(row.getByTestId("catchup-memos-status")).toHaveText(r.label);
    await expect(row).toContainText(RANGE);
    await expect(row).toContainText(CREATED);
    await expect(row.getByTestId("catchup-memos-channels")).toContainText(`#du-an-a · ${WS_A.name}`);
    if (r.summary) await expect(row.getByTestId("catchup-memos-summary")).toHaveText(r.summary);
  }
  await expect(listRow(page, done).getByTestId("catchup-memos-summary")).toHaveCount(0);

  const live = listRow(page, running);
  await expect(live.getByTestId("catchup-memos-delete-blocked")).toHaveText("Đang tạo nên chưa xoá được. Muốn bỏ thì huỷ ở trang Chọn channel trước.");
  await expect(live.getByTestId("catchup-memos-delete")).toHaveCount(0);
  await page.evaluate(() => ((window as unknown as { sameDocument?: boolean }).sameDocument = true));
  await harness.releaseCatchupAi();
  await expect(live).toHaveAttribute("data-status", "done", T10);
  await expect(live.getByTestId("catchup-memos-delete")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument)).toBe(true);

  for (const r of rows) {
    await listRow(page, r.id).getByTestId("catchup-memos-open").click();
    await expect(memoPage(page)).toHaveAttribute("data-memo-id", String(r.id), T10);
    await page.getByRole("link", { name: "Danh sách memo" }).click();
    await expect(page).toHaveURL(/\/slack-catchup$/, T10);
  }
});

test("AC-9 Chưa có memo: nói memo là gì và dẫn sang Chọn channel", async ({ page, harness: _harness }) => {
  await seed(page.request);
  await openList(page);
  const empty = page.getByTestId("catchup-memos-empty");
  await expect(empty).toContainText("Chưa có memo nào", T10);
  await expect(empty).toContainText(
    "Memo tóm lại những gì xảy ra trong các channel Slack lúc bạn nghỉ, việc đang chờ bạn đứng đầu. Chọn channel và khoảng ngày để tạo memo đầu tiên.",
  );
  await page.getByTestId("catchup-memos-choose").click();
  await expect(page).toHaveURL(/\/slack-catchup\/channels$/, T10);
});

test("AC-9 Không đọc được danh sách: báo lỗi kèm Thử lại, không nói là chưa có memo", async ({ page, harness }) => {
  const id = await seedAt(harness, page.request, simpleMemo(await seed(page.request)));
  const restore = await intercept(page, MEMOS, "GET", respond(500, { error: "internal" }));
  await openList(page);
  const error = page.getByTestId("catchup-memos-error");
  await expect(error).toContainText("Không tải được danh sách memo", T10);
  await expect(error).toContainText("Thử lại; vẫn lỗi thì báo admin.");
  await expect(page.getByTestId("catchup-memos-empty")).toHaveCount(0);
  await restore();
  await page.getByTestId("catchup-memos-retry").click();
  await expect(listRow(page, id)).toBeVisible(T10);
  await expect(error).toHaveCount(0);
});

// ---- AC-10: đọc từ khung memo ---------------------------------------------------

const PANEL: Array<{ end: keyof typeof END; link: boolean }> = [
  { end: "done", link: true },
  { end: "missingChannel", link: true },
  { end: "noMessage", link: false },
  { end: "keyRejected", link: false },
  { end: "cancelled", link: false },
  { end: "interrupted", link: false },
];
for (const p of PANEL) {
  test(`AC-10 Khung memo ${p.link ? "có" : "không có"} "Đọc memo": ${p.end}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    const panel = page.getByTestId("catchup-memo");
    const read = page.getByTestId("catchup-memo-read");
    // Ca không có link: trước đó là một memo đã xong có link, để thấy link mất theo memo mới nhất.
    if (!p.link) {
      const older = await END.done(harness, page.request, ids);
      await openChannels(page);
      await expect(read).toHaveAttribute("href", memoUrl(older), T10);
    }
    const id = await END[p.end](harness, page.request, ids);
    await openChannels(page);
    const check = async () => {
      await expect(panel).toBeVisible(T10);
      await expect(page.getByTestId("catchup-memo-no-reader")).toHaveCount(0);
      if (!p.link) return expect(read).toHaveCount(0);
      await expect(read).toHaveText("Đọc memo");
      await expect(read).toHaveAttribute("href", memoUrl(id));
    };
    await check();
    await page.reload();
    await expect(panel).toHaveAttribute("data-compact", "true", T10);
    await check();
    if (p.link) {
      await read.click();
      await expect(memoPage(page)).toHaveAttribute("data-memo-id", String(id), T10);
    }
  });
}

// ---- AC-11: thứ tự đọc -----------------------------------------------------------

test("AC-11 Đầu trang rồi năm nhóm đúng thứ tự, sau đó mới tới các phần cuối", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await openMemo(page, await seedAt(harness, page.request, richMemo(ids)));

  await expect(title(page)).toBeVisible(T10);
  await expect(page.getByTestId("catchup-reader-status")).toHaveText("Đã xong");
  await expect(page.getByTestId("catchup-reader-channels")).toContainText(`#du-an-a · ${WS_A.name}, #du-an-b · ${WS_B.name}, #kenh-cu · ${WS_A.name}`);
  await expect(memoPage(page)).toContainText(CREATED);
  await expect(page.getByTestId("catchup-ai-caveat")).toHaveText(CAVEAT);
  await expect(page.getByTestId("catchup-reader-result")).toHaveCount(0);

  await expect(groups(page)).toHaveCount(5);
  for (const [name, heading] of Object.entries(GROUP_NAMES)) {
    await expect(group(page, name as keyof typeof GROUP_NAMES).getByRole("heading", { level: 2, name: new RegExp(`^${heading}`) })).toBeVisible();
  }
  expect(
    await domOrder(page, ["catchup-group", "catchup-waiting-unsorted", "catchup-dropped", "catchup-mentions", "catchup-coverage", "catchup-points-by-channel"].map((t) => `[data-testid="${t}"]`).join(", ")),
  ).toEqual([
    "catchup-group:waiting_on_me",
    "catchup-waiting-unsorted",
    "catchup-group:decided",
    "catchup-group:deadline_scope_change",
    "catchup-group:open_issue",
    "catchup-group:fyi",
    "catchup-dropped",
    "catchup-mentions",
    "catchup-coverage",
    "catchup-points-by-channel",
  ]);
  // Trong nhóm giữ thứ tự API trả; nhãn ch1…ch3 thành tên channel.
  await expect(itemTexts(group(page, "waiting_on_me"))).toHaveText(["Duyệt 「仕様書」 ở #du-an-a trước thứ Sáu.", "Trả lời anh Tanaka về lịch nghiệm thu."]);
  await expect(itemTexts(group(page, "fyi"))).toHaveText(["Tài khoản thử nghiệm cần xác nhận (#du-an-a).", "#kenh-cu còn một thông báo."]);
  await expect(itemTexts(group(page, "decided"))).toHaveText(["Ngày phát hành dời sang 5/12 (#du-an-a, #du-an-b)."]);
  await expect(page.getByRole("navigation", { name: "Trong memo này" })).toBeVisible();
});

// ---- AC-12: từ mỗi mục về tin gốc --------------------------------------------------

test("AC-12 Mục đang gập thấy ngay channel và một nguồn; mở ra thấy từng ý kèm mọi nguồn", async ({ page, harness, baseURL }) => {
  const ids = await seed(page.request);
  const id = await seedAt(harness, page.request, richMemo(ids));
  const outside = await blockOutside(page, baseURL!);
  await openMemo(page, id);

  const review = item(page, "trước thứ Sáu.");
  await expect(review).toContainText(`#du-an-a · ${WS_A.name}`);
  await expect(shown(origins(review))).toHaveCount(1);
  const first = shown(origins(review));
  await expect(first).toContainText("24/11 09:00");
  await expect(first).toHaveAccessibleName(/24\/11 09:00.*mở tin ở #du-an-a trên Slack, tab mới/);
  await expect(first).toHaveAttribute("data-linked", "true");
  await expect(first).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, ts(0)));
  await expect(first).toHaveAttribute("target", "_blank");
  await expect(first).toHaveAttribute("rel", "noopener noreferrer");

  const toggle = review.getByTestId("catchup-item-toggle");
  await expect(toggle).toHaveText("Xem ý gốc và 1 tin khác");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(shown(review.getByTestId("catchup-point"))).toHaveCount(0);
  await toggle.scrollIntoViewIfNeeded();
  const scrolled = () => toggle.evaluate((el) => el.getBoundingClientRect().top);
  const before = await scrolled();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveText("Xem ý gốc và 1 tin khác");
  await expect(toggle).toBeFocused();
  expect(await scrolled()).toBe(before);
  const controlled = await toggle.getAttribute("aria-controls");
  await expect(page.locator(`[id="${controlled}"]`)).toBeVisible();
  const detail = review.getByTestId("catchup-point");
  await expect(detail).toContainText("Chị Lan chờ bạn duyệt 「仕様書」 ở #du-an-a trước thứ Sáu.");
  await expect(origins(detail)).toHaveText([/24\/11 09:00/, /24\/11 09:12/]);
  await expect(origins(detail).nth(1)).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, ts(12), ts(0)));
  await expect(detail).toContainText("trả lời trong thread");

  // Mục từ hai channel: mỗi channel một cặp; mở được cùng lúc với mục khác.
  const release = item(page, "Ngày phát hành dời sang");
  await expect(release).toContainText(`#du-an-b · ${WS_B.name}`);
  await expect(shown(origins(release))).toHaveText([/24\/11 10:15/, /25\/11 11:00/]);
  await expect(shown(origins(release)).nth(1)).toHaveAttribute("href", linkOf(WS_B.host, DU_AN_B, ts(1560)));
  await expect(release.getByTestId("catchup-item-toggle")).toHaveText("Xem ý gốc");
  await release.getByTestId("catchup-item-toggle").click();
  await expect(release.getByTestId("catchup-point")).toHaveCount(2);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  // Không có link: vẫn có channel và giờ, không có thẻ `a`.
  const old = item(page, "còn một thông báo.");
  await expect(old).toContainText(`#kenh-cu · ${WS_A.name}`);
  await expect(shown(origins(old))).toContainText("24/11 09:30 (không có link)");
  await expect(shown(origins(old))).toHaveAttribute("data-linked", "false");
  await expect(old.getByRole("link")).toHaveCount(0);
  const unknown = item(page, "Chưa rõ ai viết tài liệu cài đặt");
  await expect(shown(origins(unknown))).toContainText("Không rõ giờ gửi (không có link)");
  await expect(unknown.getByRole("link")).toHaveCount(0);
  expect(outside).toEqual([]);
});

// ---- AC-13, AC-14: việc đang chờ tôi, ý chưa vào memo, tin nhắc tên ---------------------

test("AC-13, AC-14 Ý chờ bạn bị xếp chỗ khác nằm ngay dưới nhóm; ý bị rơi và tin nhắc tên hiện đủ", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await openMemo(page, await seedAt(harness, page.request, richMemo(ids)));

  const unsorted = page.getByTestId("catchup-waiting-unsorted");
  await expect(unsorted.getByRole("heading", { level: 3, name: "Có thể cũng đang chờ bạn" })).toBeVisible(T10);
  await expect(unsorted).toContainText("Lúc đọc từng channel, AI thấy các ý này đang chờ bạn. Lúc ghép memo, AI không xếp chúng vào nhóm này.");
  await expect(unsorted.getByTestId("catchup-point")).toHaveCount(2);
  const moved = unsorted.getByTestId("catchup-point").filter({ hasText: "xác nhận tài khoản thử nghiệm" });
  await expect(moved).toContainText("Đang nằm ở “Nên biết”.");
  await expect(origins(moved)).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, ts(90)));
  await expect(unsorted.getByTestId("catchup-point").filter({ hasText: "gửi báo giá" })).toContainText("Không có trong memo.");

  const dropped = page.getByTestId("catchup-dropped");
  await expect(dropped).toContainText("AI rút ra các ý này từ Slack nhưng không đưa vào memo lúc ghép.");
  await expect(dropped.getByTestId("catchup-dropped-point")).toHaveCount(1);
  await expect(dropped.getByTestId("catchup-dropped-point")).toContainText("Máy chủ CI đổi địa chỉ.");
  await expect(dropped.getByTestId("catchup-dropped-point")).toContainText("Nên biết");
  await expect(origins(dropped)).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, ts(100)));

  await expect(page.getByTestId("catchup-waiting-mentions")).toContainText("Có 2 tin nhắc tên bạn mà chưa có ý nào trong memo.");
  const mentions = page.getByTestId("catchup-mentions");
  const rows = mentions.getByTestId("catchup-mention");
  await expect(mentions.getByRole("heading", { level: 2, name: /Tin nhắc tên bạn\s*5/ })).toBeVisible();
  await expect(mentions).toContainText("2 tin chưa có ý nào trong memo. Nên tự mở xem.");
  await expect(mentions).toContainText(EXCLUDED_TAGS);
  await expect(rows.filter({ visible: true })).toHaveCount(2);
  const tagged = mentions.locator('[data-testid="catchup-mention"][data-covered="false"][data-kind="tag"]');
  await expect(tagged).toContainText("gắn @ bạn");
  await expect(origins(tagged)).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, ts(200)));
  const named = mentions.locator('[data-testid="catchup-mention"][data-covered="false"][data-kind="name"]');
  await expect(named).toContainText("có tên bạn, trả lời trong thread");
  await expect(origins(named)).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, ts(210), ts(60)));
  const covered = page.getByTestId("catchup-mentions-covered-toggle");
  await expect(covered).toHaveText("3 tin đã có ý trong memo");
  await covered.click();
  await expect(rows.filter({ visible: true })).toHaveCount(5);
  await expect(mentions.locator('[data-testid="catchup-mention"][data-covered="true"]')).toHaveCount(3);

  const byChannel = page.getByTestId("catchup-points-by-channel");
  await expect(byChannel).toContainText("Các ý AI rút ra từ từng channel, trước khi ghép.");
  await expect(byChannel.getByTestId("catchup-points-toggle")).toHaveText([/#du-an-a · Dự án A\s*7 ý/, /#du-an-b · Dự án B\s*2 ý/, /#kenh-cu · Dự án A\s*1 ý/]);
  await expect(shown(byChannel.getByTestId("catchup-point"))).toHaveCount(0);
  await byChannel.getByTestId("catchup-points-toggle").nth(1).click();
  await expect(shown(byChannel.getByTestId("catchup-point"))).toHaveCount(2);
});

const QUIET: Array<{ title: string; points: SeedMemoChannel["points"]; mentions: SeedMemoChannel["mentions"]; items?: boolean; none: string | null; mentionText: string }> = [
  { title: "không có ý nào đang chờ, không tin nhắc tên", points: [], mentions: [], none: NOTHING_WAITING, mentionText: NO_MENTION },
  { title: "mọi tin nhắc tên đều đã có ý", points: [], mentions: [{ ts: ts(0), kind: "tag" }], none: NOTHING_WAITING, mentionText: ALL_COVERED },
  { title: "chỉ có ý chờ bạn bị xếp chỗ khác", points: [point("waiting_on_me", "Bạn cần gửi báo giá.", ts(5))], mentions: [], none: ONLY_MOVED, mentionText: NO_MENTION },
];
for (const q of QUIET) {
  test(`AC-13, AC-14 Nhóm đang chờ vẫn hiện: ${q.title}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    const points = [point("decided", "Chốt dùng bản thiết kế mới.", ts(0)), ...(q.points ?? [])];
    const items = points.map((p, i) => ({ group: p.group === "waiting_on_me" ? ("fyi" as const) : p.group, text: p.text, pointCodes: [`ch1-p${i + 1}`] }));
    await openMemo(page, await seedAt(harness, page.request, seeded([chA(ids, { points, mentions: q.mentions ?? [] })], { merge: { status: "done", items } })));

    await expect(group(page, "waiting_on_me")).toBeVisible(T10);
    await expect(page.getByTestId("catchup-waiting-none")).toHaveText(q.none!);
    await expect(page.getByTestId("catchup-waiting-mentions")).toHaveCount(0);
    await expect(group(page, "open_issue")).toHaveCount(0);
    await expect(group(page, "deadline_scope_change")).toHaveCount(0);
    await expect(page.getByTestId("catchup-dropped")).toHaveCount(0);
    await expect(page.getByTestId("catchup-waiting-unsorted")).toHaveCount(q.none === ONLY_MOVED ? 1 : 0);
    const mentions = page.getByTestId("catchup-mentions");
    await expect(mentions).toContainText(q.mentionText);
    await expect(page.getByTestId("catchup-mentions-none")).toHaveCount(q.mentionText === NO_MENTION ? 1 : 0);
  });
}

test("AC-13 Không có việc nào đang chờ nhưng còn tin nhắc tên: nói bao nhiêu tin và link nhảy tới danh sách", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const memo = simpleMemo(ids);
  memo.channels[0]!.mentions = [{ ts: ts(200), kind: "tag" }];
  await openMemo(page, await seedAt(harness, page.request, memo));

  await expect(page.getByTestId("catchup-waiting-none")).toHaveText(NOTHING_WAITING, T10);
  await expect(page.getByTestId("catchup-waiting-mentions")).toContainText("Có 1 tin nhắc tên bạn mà chưa có ý nào trong memo.");
  const history = await page.evaluate(() => window.history.length);
  const jump = page.getByTestId("catchup-waiting-mentions-link");
  await expect(jump).toHaveText("Xem các tin đó");
  await jump.click();
  const heading = page.getByRole("heading", { level: 2, name: /Tin nhắc tên bạn/ });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  expect(await page.evaluate(() => window.history.length)).toBe(history);
  await expect(page).not.toHaveURL(/#/);
});

// ---- AC-15: độ phủ ---------------------------------------------------------------

test("AC-15 Độ phủ: mỗi channel một dòng, mở Chi tiết thấy từng loại kèm số và link thread; Về đầu trang", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await openMemo(page, await seedAt(harness, page.request, richMemo(ids)));

  const summary = page.getByTestId("catchup-coverage-summary");
  await expect(summary).toContainText("Có thể sót ở 1 trên 3 channel.", T10);
  await expect(summary).toHaveAttribute("data-gaps", "true");
  const jump = page.getByRole("link", { name: "Xem đã đọc những gì" }).or(page.getByRole("button", { name: "Xem đã đọc những gì" }));
  await jump.click();
  const heading = page.getByRole("heading", { level: 2, name: /Đã đọc những gì/ });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();

  const a = coverageChannel(page, DU_AN_A);
  await expect(a).toHaveAttribute("data-read", "ok");
  await expect(a).toHaveAttribute("data-workspace-id", String(ids.a));
  await expect(a.getByTestId("catchup-coverage-gaps")).toHaveAttribute("data-count", "5");
  await expect(a.getByTestId("catchup-coverage-gaps")).toHaveText("Có thể sót 5 chỗ");
  await expect(a).toContainText("1.234 tin, 9 thread. AI không rút ra ý nào từ 2 thread.");
  const b = coverageChannel(page, DU_AN_B);
  await expect(b).toContainText("Không thấy chỗ sót");
  await expect(b).toContainText("40 tin, 3 thread. Thread nào cũng có ý.");
  await expect(coverageChannel(page, NO_LINK)).toContainText("1 tin, không có thread.");

  await expect(shown(a.getByTestId("catchup-coverage-detail"))).toHaveCount(0);
  await a.getByRole("button", { name: `Chi tiết của #du-an-a · ${WS_A.name}` }).click();
  const detail = a.getByTestId("catchup-coverage-detail");
  await expect(detail).toContainText("Có thể sót");
  await expect(detail).toContainText("Để tham khảo");
  await expect(detail.getByTestId("catchup-coverage-kind")).toHaveCount(7);
  const texts: Array<[string, string]> = [
    ["threads_skipped", "3 thread chưa được đọc phần trả lời vì channel có quá nhiều thread."],
    ["lookback", "Có thể còn thread bắt đầu sớm hơn mà mới có người trả lời. Bridge Tools chỉ tìm lùi 30 ngày."],
    ["truncated", "2 tin quá dài, AI chỉ được đọc phần đầu."],
    ["threads_unjudged", "2 thread AI không trả lời là có gì hay không. Nên tự mở xem:"],
    ["points_discarded", "1 ý bị bỏ vì AI không chỉ ra được tin có thật."],
    ["threads_without_points", "2 thread AI cho là không có gì. AI có thể sai:"],
    ["messages_uncited", "57 tin không nằm trong ý nào, thường là chào hỏi hoặc trả lời ngắn."],
  ];
  for (const [name, text] of texts) await expect(kind(detail, name)).toContainText(text);
  await expect(origins(kind(detail, "threads_unjudged"))).toHaveText([/24\/11 14:00/, /24\/11 14:01/]);
  const nothing = origins(kind(detail, "threads_without_points"));
  await expect(nothing).toHaveText([/31\/12\/2025 10:00/, /24\/11 14:10/]);
  await expect(nothing.first()).toHaveAttribute("href", linkOf(WS_A.host, DU_AN_A, TS_LAST_YEAR));
  await expect(page.getByTestId("catchup-coverage-merge")).toHaveText("Lúc ghép memo, 2 mục AI đưa ra bị bỏ vì không dùng được.");

  await page.getByTestId("catchup-coverage").getByTestId("catchup-to-top").click();
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toBeInViewport();
});

const failedRead = (ids: Ids) => chB(ids, { read: "slack_error" });
const onePoint = () => ({ points: [point("decided", "Chốt dùng bản thiết kế mới.", ts(0))] });
const gapped = (ids: Ids) => chA(ids, { ...onePoint(), coverage: { truncated: 1 } });
const SENTENCES: Array<{ title: string; memo: (ids: Ids) => SeedMemo; text: string; gaps?: "true" | "false" }> = [
  { title: "đọc đủ, không sót", memo: (i) => seeded([chA(i, onePoint()), chB(i, onePoint())]), text: "Đã đọc đủ 2 channel, không thấy chỗ nào có thể sót.", gaps: "false" },
  { title: "thiếu channel, còn lại không sót", memo: (i) => seeded([chA(i, onePoint()), failedRead(i)], { status: "partial" }), text: "1 channel còn lại: không thấy chỗ nào có thể sót." },
  { title: "thiếu channel, còn lại có chỗ sót", memo: (i) => seeded([gapped(i), failedRead(i)], { status: "partial" }), text: "Trong 1 channel còn lại, 1 channel có chỗ có thể sót.", gaps: "true" },
  {
    title: "chỉ sót lúc ghép",
    memo: (i) => simpleMemo(i, { merge: { status: "done", discardedItems: 1 } }),
    text: "Có thể sót vài mục lúc ghép memo.",
    gaps: "true",
  },
];
for (const s of SENTENCES) {
  test(`AC-15 Câu ở đầu trang: ${s.title}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    await openMemo(page, await seedAt(harness, page.request, s.memo(ids)));
    const summary = page.getByTestId("catchup-coverage-summary");
    await expect(summary).toContainText(s.text, T10);
    if (s.gaps) await expect(summary).toHaveAttribute("data-gaps", s.gaps);
  });
}

test("AC-15 Channel không đọc được nêu lý do, không hiện số 0; channel AI chưa tóm nói rõ", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const memo = seeded(
    [chA(ids, { counts: { messages: 12, threadsRead: 2 }, coverage: null }), chB(ids, { read: "not_connected" }), { workspaceId: ids.a, channelId: NOI_BO_A, read: "slack_error" }],
    { status: "partial" },
  );
  await openMemo(page, await seedAt(harness, page.request, memo));

  const raw = coverageChannel(page, DU_AN_A);
  await expect(raw).toContainText("12 tin, 2 thread. AI chưa tóm channel này.", T10);
  await expect(raw).toContainText("Có thể sót 1 chỗ");
  await raw.getByTestId("catchup-coverage-toggle").click();
  await expect(kind(raw, "not_summarized")).toContainText("AI chưa tóm channel này: cả 12 tin chưa vào memo.");

  const connection = coverageChannel(page, DU_AN_B);
  await expect(connection).toHaveAttribute("data-read", "not_connected");
  await expect(connection).toContainText("Không đọc được");
  await expect(connection).toContainText(`Chưa kết nối Slack ở “${WS_B.name}”.`);
  await expect(connection.getByRole("link", { name: "Kết nối Slack" })).toHaveAttribute("href", "/slack-catchup/connections");
  const broken = coverageChannel(page, NOI_BO_A);
  await expect(broken).toContainText("Slack trả về lỗi khi đọc channel này.");
  for (const channel of [connection, broken]) {
    await expect(channel).not.toContainText(/\d+ tin/);
    await expect(channel.getByTestId("catchup-coverage-toggle")).toHaveCount(0);
  }
  await expect(page.getByTestId("catchup-reader-channels")).toContainText("(không đọc được)");
});

// ---- AC-22: tin không có chữ ---------------------------------------------------

test("AC-22 Tin không có chữ cạnh tin có chữ: dòng thông tin, không thành chỗ sót; memo cũ không có số thì không nói gì", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const memo = seeded([
    chA(ids, { ...onePoint(), counts: { messages: 8, messagesWithoutText: 3 } }),
    chB(ids, { ...onePoint(), counts: { messages: 5, messagesWithoutText: null } }),
    { workspaceId: ids.a, channelId: NOI_BO_A, read: "ok", ...onePoint(), counts: { messages: 4, messagesWithoutText: 0 } },
  ]);
  await openMemo(page, await seedAt(harness, page.request, memo));

  const a = coverageChannel(page, DU_AN_A);
  await expect(a).toContainText(withoutText(3), T10);
  await expect(a).toContainText("Không thấy chỗ sót");
  for (const channel of [coverageChannel(page, DU_AN_B), coverageChannel(page, NOI_BO_A)]) await expect(channel).not.toContainText("không có chữ");
  const summary = page.getByTestId("catchup-coverage-summary");
  await expect(summary).toContainText("Đã đọc đủ 3 channel, không thấy chỗ nào có thể sót.");
  await expect(summary).toHaveAttribute("data-gaps", "false");
});

test("AC-22 Channel chỉ có tin không có chữ là một chỗ có thể sót", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const memo = seeded([chA(ids, onePoint()), chB(ids, { counts: { messages: 0, messagesWithoutText: 2 } })]);
  await openMemo(page, await seedAt(harness, page.request, memo));

  const only = coverageChannel(page, DU_AN_B);
  await expect(only).toContainText(withoutText(2), T10);
  await expect(only).toContainText(NO_TEXT_CHANNEL);
  await expect(only.getByTestId("catchup-coverage-gaps")).toHaveAttribute("data-count", "1");
  await expect(only.getByTestId("catchup-coverage-gaps")).toHaveText("Có thể sót 1 chỗ");
  await expect(page.getByTestId("catchup-coverage-summary")).toContainText("Có thể sót ở 1 trên 2 channel.");
});

test("AC-22 Cả memo không có tin nào có chữ: nói chưa gửi gì tới AI, vẫn hiện độ phủ", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const memo = seeded([chA(ids, { counts: { messages: 0, messagesWithoutText: 4 } })], { aiCalls: 0 });
  await openMemo(page, await seedAt(harness, page.request, memo));

  await expect(page.getByTestId("catchup-reader-result")).toContainText(NO_TEXT_MEMO, T10);
  const channel = coverageChannel(page, DU_AN_A);
  await expect(channel).toContainText(withoutText(4));
  await expect(channel.getByTestId("catchup-coverage-gaps")).toHaveAttribute("data-count", "1");
  await expect(groups(page)).toHaveCount(0);
});

// ---- AC-16: memo thiếu hoặc chưa ghép được -----------------------------------------

test("AC-16 Memo thiếu channel: nói chưa đủ và vì sao trước mọi nội dung, phần đọc được vẫn đủ", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await openMemo(page, await END.missingChannel(harness, page.request, ids));

  const result = page.getByTestId("catchup-reader-result");
  await expect(result).toHaveAttribute("data-status", "partial", T10);
  await expect(result).toContainText("Memo này chưa đủ");
  await expect(result).toContainText("Không đọc được 1 trên 2 channel. Memo không có tin nào của các channel đó.");
  await expect(page.getByTestId("catchup-reader-status")).toHaveText("Thiếu một phần");
  await expect(itemTexts(group(page, "waiting_on_me"))).toHaveText([/^Memo: Ý giả từ tin m\d+$/]);
  expect((await domOrder(page, '[data-testid="catchup-reader-result"], [data-testid="catchup-group"]'))[0]).toBe("catchup-reader-result");
  await expect(coverageChannel(page, DU_AN_B)).toContainText("Slack trả về lỗi khi đọc channel này.");
});

test("AC-16 Memo thiếu vì AI từ chối key: câu lý do kèm link Mở Key AI", async ({ page, harness }) => {
  const ids = await seed(page.request);
  await openMemo(page, await seedAt(harness, page.request, simpleMemo(ids, { status: "partial", reason: "key_rejected" })));
  const result = page.getByTestId("catchup-reader-result");
  await expect(result).toHaveAttribute("data-reason", "key_rejected", T10);
  await expect(result).toContainText("AI không nhận key: key sai hoặc đã bị thu hồi.");
  await expect(result).toContainText("Phần tin còn lại chưa được tóm.");
  await expect(result.getByRole("link", { name: "Mở Key AI" })).toHaveAttribute("href", "/account/ai-key");
});

for (const merge of [
  { status: "failed", reason: "bad_output" },
  { status: "stopped", reason: "rate_limited" },
  { status: "too_large", reason: "too_large" },
] as const) {
  test(`AC-16 Chưa ghép được (${merge.status}): đọc thẳng mọi ý theo năm nhóm, kèm mọi nguồn`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    const memo = seeded(
      [
        chA(ids, {
          points: [
            point("fyi", "Máy chủ CI đổi địa chỉ.", ts(100)),
            point("waiting_on_me", "Duyệt thiết kế ở ch1.", ts(0), [ts(12), ts(0)]),
          ],
          mentions: [
            { ts: ts(0), kind: "tag" },
            { ts: ts(200), kind: "tag" },
          ],
        }),
      ],
      { status: "partial", reason: merge.reason, merge: { status: merge.status, ...(merge.status === "too_large" ? {} : { reason: merge.reason }) } },
    );
    await openMemo(page, await seedAt(harness, page.request, memo));

    await expect(memoPage(page)).toHaveAttribute("data-merge", merge.status, T10);
    await expect(page.getByTestId("catchup-reader-unmerged")).toHaveText(UNMERGED);
    await expect(page.getByTestId("catchup-reader-result")).toContainText("Memo này chưa đủ");
    await expect(groups(page)).toHaveCount(2);
    await expect(itemTexts(page)).toHaveText(["Duyệt thiết kế ở #du-an-a.", "Máy chủ CI đổi địa chỉ."]);
    await expect(shown(origins(group(page, "waiting_on_me")))).toHaveText([/24\/11 09:00/, /24\/11 09:12/]);
    await expect(page.getByTestId("catchup-item-toggle")).toHaveCount(0);
    for (const absent of ["catchup-dropped", "catchup-points-by-channel", "catchup-waiting-unsorted"]) await expect(page.getByTestId(absent)).toHaveCount(0);
    // Server trả `covered = false` cho mọi tin; tin trùng nguồn của một ý đang hiện thì tính là đã có ý.
    await expect(page.getByTestId("catchup-waiting-mentions")).toContainText("Có 1 tin nhắc tên bạn mà chưa có ý nào trong memo.");
    await expect(page.getByTestId("catchup-mentions")).toContainText("1 tin chưa có ý nào");
    await expect(page.getByTestId("catchup-mentions-covered-toggle")).toHaveText("1 tin đã có ý trong memo");
  });
}

// ---- AC-17: memo không có ý nào để đọc ------------------------------------------------

test("AC-17 Đang chạy: nói đang tạo, chưa xoá được; xong thì nội dung tự hiện", async ({ page, harness }) => {
  const { a } = await seed(page.request);
  const id = await startHeld(harness, page.request, [[a, DU_AN_A]]);
  await openMemo(page, id);

  await expect(memoPage(page)).toHaveAttribute("data-status", "running", T10);
  const result = page.getByTestId("catchup-reader-result");
  await expect(result).toContainText("Memo đang được tạo");
  await expect(result).toContainText("Xong thì nội dung tự hiện ở đây, không cần tải lại trang. Muốn xem đang tới bước nào hoặc huỷ thì mở trang Chọn channel.");
  await expect(result.getByRole("link", { name: "Mở Chọn channel" })).toHaveAttribute("href", CHANNELS_URL);
  await expect(page.getByTestId("catchup-memo-delete-blocked")).toHaveText(STILL_RUNNING);
  await expect(page.getByTestId("catchup-memo-delete")).toHaveCount(0);
  await expect(page.getByTestId("catchup-coverage-summary")).toHaveCount(0);
  await expect(page.getByTestId("catchup-ai-caveat")).toHaveCount(0);

  await page.evaluate(() => ((window as unknown as { sameDocument?: boolean }).sameDocument = true));
  await harness.releaseCatchupAi();
  await expect(memoPage(page)).toHaveAttribute("data-status", "done", T10);
  await expect(itemTexts(group(page, "waiting_on_me"))).toBeVisible();
  await expect(page.getByTestId("catchup-memo-delete")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument)).toBe(true);
});

const CREATE_AGAIN = "Tạo lại memo ở trang Chọn channel.";
const EMPTY: Array<{ end: keyof typeof END; status: string; texts: string[]; again?: boolean }> = [
  { end: "noMessage", status: "done", texts: [NO_TEXT_MEMO] },
  { end: "keyRejected", status: "failed", texts: ["Không có memo", "AI không nhận key: key sai hoặc đã bị thu hồi."], again: true },
  {
    end: "noChannelRead",
    status: "failed",
    texts: ["Không có memo", "Không đọc được channel nào. Bridge Tools chưa gửi gì tới AI.", "Slack trả về lỗi khi đọc channel này.", "#du-an-a", "#du-an-b"],
    again: true,
  },
  { end: "cancelled", status: "cancelled", texts: ["Bạn đã huỷ memo này. Không có nội dung nào được giữ lại."] },
  { end: "workspaceRemoved", status: "cancelled", texts: ["Memo dừng vì admin đã gỡ một workspace trong memo này. Không có nội dung nào được giữ lại."] },
  {
    end: "interrupted",
    status: "interrupted",
    texts: ["Chưa có memo", "Memo bị dừng giữa chừng, thường vì Bridge Tools tắt hoặc khởi động lại. App không tự chạy lại."],
    again: true,
  },
];
for (const e of EMPTY) {
  test(`AC-17 Memo không có nội dung nói vì sao và đi tiếp thế nào: ${e.end}`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    await openMemo(page, await END[e.end](harness, page.request, ids));

    await expect(memoPage(page)).toHaveAttribute("data-status", e.status, T10);
    await expect(title(page)).toBeVisible();
    // Channel không đọc được có thể nằm ở danh sách riêng ngoài khối câu, nên kiểm cả trang.
    for (const text of e.texts) await expect(memoPage(page)).toContainText(text);
    if (e.again) await expect(memoPage(page)).toContainText(CREATE_AGAIN);
    else await expect(memoPage(page)).not.toContainText(CREATE_AGAIN);
    await expect(memoPage(page).getByRole("link", { name: "Mở Chọn channel" })).toHaveAttribute("href", CHANNELS_URL);
    if (e.end === "workspaceRemoved") await expect(memoPage(page)).not.toContainText("Bạn đã huỷ");
    await expect(memoPage(page)).not.toContainText("Chạy lại");
    await expect(groups(page)).toHaveCount(0);
    for (const absent of ["catchup-coverage-summary", "catchup-ai-caveat", "catchup-mentions"]) await expect(page.getByTestId(absent)).toHaveCount(0);
  });
}

for (const status of ["done", "partial"] as const) {
  test(`AC-17 Có tin mà AI không rút ra ý nào (${status}): nói AI đã đọc bao nhiêu tin, tin nhắc tên và thread hiện sẵn`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    const memo = seeded(
      [chA(ids, { counts: { messages: 14, threadsRead: 1 }, coverage: { threadsWithoutPoints: [ts(0)], messagesUncited: 14 }, mentions: [{ ts: ts(200), kind: "tag" }] })],
      { status },
    );
    await openMemo(page, await seedAt(harness, page.request, memo));

    const none = page.getByTestId("catchup-memo-no-points");
    await expect(none).toContainText("AI không rút ra ý nào", T10);
    await expect(none).toContainText("AI đã đọc 14 tin mà không thấy ý nào đáng ghi. AI có thể sai, nên xem các tin và thread dưới đây.");
    await expect(groups(page)).toHaveCount(0);
    await expect(page.getByTestId("catchup-mention")).toBeVisible();
    await expect(origins(kind(coverageChannel(page, DU_AN_A), "threads_without_points"))).toBeVisible();
    if (status === "partial") {
      await expect(page.getByTestId("catchup-reader-result")).toContainText("Memo này chưa đủ");
      expect((await domOrder(page, '[data-testid="catchup-reader-result"], [data-testid="catchup-memo-no-points"]'))[0]).toBe("catchup-reader-result");
    }
  });
}

// ---- AC-18: chữ của Slack và AI là chữ thường ------------------------------------------

const EVIL_TEXT = '<img src="https://evil.test/a.png"> <b>đậm</b> **sao** [bấm](https://evil.test/x) https://evil.test/y ![ảnh](https://evil.test/z.png)';
const EVIL_CHANNEL = "<i>kenh</i> https://evil.test/c";
const EVIL_WORKSPACE = "<b>Dự án</b> https://evil.test/w";

test("AC-18 HTML, Markdown, địa chỉ web và ảnh hiện nguyên văn, không request ra ngoài, không lưu ở trình duyệt", async ({ page, harness, baseURL }) => {
  const ids = await seed(page.request, { a: EVIL_WORKSPACE });
  const memo = seeded([chA(ids, { name: EVIL_CHANNEL, points: [point("decided", EVIL_TEXT, ts(0))], mentions: [{ ts: ts(200), kind: "tag" }] })]);
  const id = await seedAt(harness, page.request, memo);
  const outside = await blockOutside(page, baseURL!);
  await openList(page);
  await expect(listRow(page, id)).toContainText(`${EVIL_CHANNEL} · ${EVIL_WORKSPACE}`, T10);
  await listRow(page, id).getByTestId("catchup-memos-open").click();

  await expect(itemTexts(page)).toHaveText([EVIL_TEXT], T10);
  await page.getByTestId("catchup-item-toggle").click();
  await expect(page.getByTestId("catchup-point")).toContainText(EVIL_TEXT);
  await expect(page.getByTestId("catchup-reader-channels")).toContainText(`${EVIL_CHANNEL} · ${EVIL_WORKSPACE}`);
  await expect(memoPage(page).locator("img, b, i, strong, em")).toHaveCount(0);
  const external = await memoPage(page).locator('a[href^="http"]').evaluateAll((els) => els.map((e) => ({ href: e.getAttribute("href")!, rel: e.getAttribute("rel") })));
  expect(external.length).toBeGreaterThan(0);
  for (const a of external) {
    expect(new URL(a.href).protocol).toBe("https:");
    expect(new URL(a.href).hostname).toMatch(/\.slack\.com$/);
    expect(a.rel).toBe("noopener noreferrer");
  }
  await expect(page).toHaveURL(new RegExp(`${memoUrl(id)}$`));
  expect(await page.title()).not.toMatch(/evil|kenh|Dự án/);
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain("evil.test");
  expect(outside).toEqual([]);
});

for (const bad of ["http://duan-a.slack.com/archives/C0FAKEA001/p1", "https://duan-a.slack.com.evil.test/x", "javascript:alert(1)"]) {
  test(`AC-18 Link không phải https tới slack.com thì coi như không có link: ${bad}`, async ({ page, harness }) => {
    const id = await seedAt(harness, page.request, simpleMemo(await seed(page.request)));
    // API thật không trả được link như vậy (D-14): sửa câu trả lời để kiểm lớp kiểm của web.
    await intercept(page, `${MEMOS}/${id}`, "GET", async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { detail: { points: Array<{ sources: Array<{ link: string }> }> } };
      body.detail.points[0]!.sources[0]!.link = bad;
      await route.fulfill({ response, json: body });
    });
    await openMemo(page, id);
    const origin = origins(page.getByTestId("catchup-item"));
    await expect(origin).toContainText("24/11 09:00 (không có link)", T10);
    await expect(origin).toHaveAttribute("data-linked", "false");
    await expect(page.getByTestId("catchup-item").getByRole("link")).toHaveCount(0);
  });
}

// ---- AC-19: xoá -------------------------------------------------------------------

for (const from of ["list", "page"] as const) {
  test(`AC-19 Xoá từ ${from === "list" ? "danh sách" : "trang memo"}: hỏi lại, đóng thì không gửi gì, xác nhận thì xoá đúng một lần`, async ({ page, harness }) => {
    const ids = await seed(page.request);
    const id = await seedAt(harness, page.request, simpleMemo(ids));
    const deletes = watch(page, "DELETE", `${MEMOS}/`);
    await page.goto("/");
    await openList(page);
    if (from === "page") await listRow(page, id).getByTestId("catchup-memos-open").click();
    const opener = from === "list" ? listRow(page, id).getByTestId("catchup-memos-delete") : page.getByTestId("catchup-memo-delete");
    await expect(opener).toHaveAccessibleName(from === "list" ? `Xoá memo ${RANGE}` : "Xoá memo", T10);

    await opener.click();
    const dialog = deleteDialog(page);
    await expect(dialog).toContainText("Xoá hẳn memo này?");
    await expect(page.getByTestId("catchup-memo-delete-target")).toContainText(`${RANGE} (2 ngày)`);
    await expect(dialog).toContainText(`#du-an-a · ${WS_A.name}`);
    await expect(dialog).toContainText("Memo biến khỏi app ngay và bạn không lấy lại được. Tin trên Slack không bị đụng tới.");
    await expect(dialog).toContainText("Các file sao lưu cũ trên máy chạy app thì còn giữ memo này khoảng 3 tuần, có thể lâu hơn.");
    const keep = page.getByTestId("catchup-memo-delete-close");
    await expect(keep).toHaveText("Giữ lại");
    await expect(keep).toBeFocused();
    await keep.click();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.click();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(deletes).toHaveLength(0);

    await opener.click();
    await expect(confirmDelete(page)).toHaveText("Xoá memo");
    await confirmDelete(page).click();
    await expect(page).toHaveURL(/\/slack-catchup$/, T10);
    const deleted = page.getByTestId("catchup-memos-deleted");
    await expect(deleted).toHaveText(DELETED);
    await expect(page.getByRole("status").filter({ hasText: DELETED })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Memo", exact: true })).toBeFocused();
    await expect(listRow(page, id)).toHaveCount(0);
    await expect(page.getByTestId("catchup-memos-empty")).toBeVisible();
    expect(deletes.map((r) => new URL(r.url()).pathname)).toEqual([`${MEMOS}/${id}`]);
    await send(page.request, "GET", `${MEMOS}/${id}`, undefined, 404);

    await page.goBack();
    await expect(page.getByText("Chốt dùng bản thiết kế mới.")).toHaveCount(0);
    await page.getByTestId("nav-catchup-channels").click();
    await expect(page.getByTestId("catchup-channel-list")).toBeVisible(T10);
    await expect(page.getByTestId("catchup-memo")).toHaveCount(0);
    await page.getByTestId("nav-catchup-memos").click();
    await expect(page.getByTestId("catchup-memos-empty")).toBeVisible(T10);
    await expect(deleted).toHaveCount(0);
  });
}

test("AC-19 Tab khác đang mở memo, và khung memo ở đó, cũng không còn nội dung", async ({ page, context, harness }) => {
  const ids = await seed(page.request);
  const id = await seedAt(harness, page.request, simpleMemo(ids));
  await openMemo(page, id);
  const reading = await context.newPage();
  await openMemo(reading, id);
  await expect(itemTexts(reading)).toBeVisible(T10);
  const channels = await context.newPage();
  await openChannels(channels);
  await expect(channels.getByTestId("catchup-memo")).toBeVisible(T10);

  await page.bringToFront();
  await page.getByTestId("catchup-memo-delete").click();
  await confirmDelete(page).click();
  await expect(page.getByTestId("catchup-memos-deleted")).toBeVisible(T10);
  await expect(notFound(reading)).toBeVisible(T10);
  await expect(reading.getByText("Chốt dùng bản thiết kế mới.")).toHaveCount(0);
  await expect(reading.getByRole("heading", { name: "Không có memo này" })).toBeFocused();
  await expect(channels.getByTestId("catchup-memo")).toHaveCount(0, T10);
});

test("AC-19 Memo đã bị xoá ở nơi khác: coi như xoá xong", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const id = await seedAt(harness, page.request, simpleMemo(ids));
  // Không có luồng đẩy thì trang không biết memo đã mất trước khi bấm xác nhận.
  await harness.refusePush(true);
  await openList(page);
  await listRow(page, id).getByTestId("catchup-memos-delete").click();
  await expect(deleteDialog(page)).toBeVisible(T10);
  await send(page.request, "DELETE", `${MEMOS}/${id}`, {});
  await confirmDelete(page).click();
  await expect(page.getByTestId("catchup-memos-deleted")).toHaveText(DELETED, T10);
  await expect(deleteDialog(page)).toHaveCount(0);
  await expect(listRow(page, id)).toHaveCount(0);
});

const DELETE_ERRORS: Array<{ title: string; fail: (route: Route) => Promise<unknown>; text: string }> = [
  { title: "500", fail: respond(500, { error: "internal" }), text: NOT_DELETED },
  { title: "mất mạng", fail: (route) => route.abort("failed"), text: NOT_DELETED },
  { title: "409 memo đang tạo", fail: respond(409, { error: "memo_running" }), text: STILL_RUNNING },
];
for (const e of DELETE_ERRORS) {
  test(`AC-19 Xoá lỗi (${e.title}): hộp còn mở, nói chưa xoá được, thử lại được`, async ({ page, harness }) => {
    const id = await seedAt(harness, page.request, simpleMemo(await seed(page.request)));
    await openMemo(page, id);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const restore = await intercept(page, `${MEMOS}/${id}`, "DELETE", async (route) => {
      await held;
      await e.fail(route);
    });
    await page.getByTestId("catchup-memo-delete").click();
    await confirmDelete(page).click();
    await expect(confirmDelete(page)).toHaveText("Đang xoá…");
    await page.keyboard.press("Escape");
    await expect(deleteDialog(page)).toBeVisible();
    release();

    const error = page.getByTestId("catchup-memo-delete-error");
    await expect(error).toContainText(e.text, T10);
    await expect(error).toHaveAttribute("role", "alert");
    await expect(confirmDelete(page)).toHaveText("Xoá memo");
    await expect(confirmDelete(page)).toBeFocused();
    await restore();
    await confirmDelete(page).click();
    await expect(page.getByTestId("catchup-memos-deleted")).toHaveText(DELETED, T10);
  });
}

// ---- AC-20: không có memo đó ----------------------------------------------------------

async function expectNotFound(page: Page, url: string) {
  await page.goto(url);
  await expect(notFound(page)).toContainText("Không có memo này", T10);
  await expect(notFound(page)).toContainText(NOT_FOUND);
  await expect(page.getByTestId("catchup-memo-page-retry")).toHaveCount(0);
  await expect(notFound(page).getByRole("link", { name: "Về danh sách memo" })).toHaveAttribute("href", LIST_URL);
}

for (const missing of ["999999", "abc", "-1", "1.5"]) {
  test(`AC-20 Không có memo này: id ${missing}`, async ({ page, harness: _harness }) => {
    await seed(page.request);
    await expectNotFound(page, memoUrl(missing));
  });
}

test("AC-20 Memo đã xoá và memo của người khác ra cùng một trang, cùng một câu", async ({ page, harness, playwright, baseURL }) => {
  const ids = await seed(page.request);
  const removed = await seedAt(harness, page.request, simpleMemo(ids));
  await send(page.request, "DELETE", `${MEMOS}/${removed}`, {});
  const other = await secondAdmin(harness, playwright, baseURL!, ids.a);
  const theirs = await harness.seedMemo(simpleMemo(ids, { username: "binh" }));
  expect((await other.get(`${MEMOS}/${theirs}`)).status()).toBe(200);
  for (const id of [removed, theirs]) await expectNotFound(page, memoUrl(id));
  await expect(page.getByText("Chốt dùng bản thiết kế mới.")).toHaveCount(0);
  await other.dispose();
});

for (const fail of [
  { title: "500", how: respond(500, { error: "internal" }) },
  { title: "mất mạng", how: (route: Route) => route.abort("failed") },
]) {
  test(`AC-20 Không tải được (${fail.title}): báo lỗi kèm Thử lại, không nói là không có memo`, async ({ page, harness }) => {
    const id = await seedAt(harness, page.request, simpleMemo(await seed(page.request)));
    const restore = await intercept(page, `${MEMOS}/${id}`, "GET", fail.how);
    await page.goto(memoUrl(id));
    const error = page.getByTestId("catchup-memo-page-error");
    await expect(error).toContainText("Không tải được memo", T10);
    await expect(error).toContainText("Thử lại; vẫn lỗi thì báo admin.");
    await expect(notFound(page)).toHaveCount(0);
    await restore();
    await page.getByTestId("catchup-memo-page-retry").click();
    await expect(itemTexts(page)).toBeVisible(T10);
    await expect(error).toHaveCount(0);
  });
}

// ---- AC-21: workspace đã gỡ, giữ chỗ đọc -------------------------------------------------

test("AC-21 Workspace đã gỡ: có nhãn ở danh sách và trang memo, nội dung và link còn nguyên", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const id = await seedAt(harness, page.request, richMemo(ids));
  await removeWorkspace(page.request, ids.b);
  await openList(page);
  const channels = listRow(page, id).getByTestId("catchup-memos-channels");
  await expect(channels).toContainText(`#du-an-b · ${WS_B.name} (workspace đã gỡ)`, T10);
  await expect(channels).not.toContainText(`${WS_A.name} (workspace đã gỡ)`);
  await listRow(page, id).getByTestId("catchup-memos-open").click();
  await expect(page.getByTestId("catchup-reader-channels")).toContainText(`#du-an-b · ${WS_B.name} (workspace đã gỡ)`, T10);
  await expect(origins(item(page, "Bỏ xuất CSV"))).toHaveAttribute("href", linkOf(WS_B.host, DU_AN_B, ts(1500)));
});

test("AC-21 Dữ liệu tự tải lại, kể cả khi lỗi: giữ vị trí cuộn, mục đang mở, focus và nội dung", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const id = await seedAt(harness, page.request, richMemo(ids));
  await openMemo(page, id);
  await expect.poll(async () => (await harness.pushConnections()).length, T10).toBeGreaterThan(0);
  const toggle = item(page, "Bỏ xuất CSV").getByTestId("catchup-item-toggle");
  await toggle.click();
  const state = async () => ({ scroll: await toggle.evaluate((el) => el.getBoundingClientRect().top), open: await toggle.getAttribute("aria-expanded") });
  const before = await state();
  await expect(toggle).toBeFocused();

  /** Server báo memo đổi; chờ trang đọc lại xong. */
  const reread = async () => {
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === `${MEMOS}/${id}`, T10);
    await harness.signalChange([`${TOOL}.memo`]);
    await (await answered).finished();
  };
  await reread();
  expect(await state()).toEqual(before);
  await expect(toggle).toBeFocused();

  await intercept(page, `${MEMOS}/${id}`, "GET", respond(500, { error: "internal" }));
  await reread();
  await expect(item(page, "Bỏ xuất CSV").getByTestId("catchup-point")).toBeVisible();
  await expect(page.getByTestId("catchup-memo-page-error")).toHaveCount(0);
  expect(await state()).toEqual(before);
  await expect(toggle).toBeFocused();
});

// ---- 192: danh sách và mục lục ----

test("192 AC-26 Danh sách có nút Tạo memo; mục lục tô mục đang đọc và có cả ở màn hẹp", async ({ page, harness }) => {
  const ids = await seed(page.request);
  const id = await seedAt(harness, page.request, richMemo(ids));
  await openList(page);
  await expect(page.getByTestId("catchup-memos-create")).toHaveAttribute("href", "/slack-catchup/channels");

  await openMemo(page, id);
  const toc = page.getByTestId("catchup-toc");
  const coverage = toc.getByRole("button", { name: /Đã đọc những gì/ });
  await expect(toc.getByRole("button", { name: /Đang chờ bạn/ })).toHaveAttribute("aria-current", "true", T10);
  await coverage.click();
  await expect(page.getByRole("heading", { level: 2, name: /Đã đọc những gì/ })).toBeFocused();
  await expect(toc.getByRole("button", { name: /Đang chờ bạn/ })).not.toHaveAttribute("aria-current", "true");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(toc.getByRole("button", { name: /Đang chờ bạn/ })).toBeVisible(T10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
