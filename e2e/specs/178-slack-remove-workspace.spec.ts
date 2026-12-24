// @story: 178
import { createHash } from "node:crypto";
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, Page, PlaywrightWorkerArgs, Request, Route } from "@playwright/test";

const T10 = { timeout: 10_000 };

const PAGE_URL = "/slack-catchup/admin";
const API = "/api/slack-catchup";
const SETTINGS = `${API}/admin/settings`;
const MEMOS = `${API}/memos`;
const PASSWORD = "mat-khau-quan-tri-2";

const ORG = "tencongty.enterprise.slack.com";
const WS_A = { name: "Dự án A", host: "duan-a.slack.com" };
const WS_B = { name: "Dự án B", host: "duan-b.slack.com" };
/** Token giả của hai workspace trong `FAKE_SLACK_WORKSPACES`; không phải token thật. */
const TOKEN_A = "xoxp-fake-workspace-a-0000000000000000AAAA";
const TOKEN_B = "xoxp-fake-workspace-b-0000000000000000BBBB";
const DU_AN_A = "C0FAKEA001";
const DU_AN_B = "C0FAKEB001";
const URL_AI = "https://litellm.corp-test.local";
const AI_KEY = { token: "sk-user1-0123456789abcdefWXYZ", model: "mo-hinh-thu" };

// ---- Copy (mục "UI (178f)") --------------------------------------------------

const TITLE = `Xoá workspace “${WS_A.name}”?`;
const LEAD = `Địa chỉ: ${WS_A.host}. Sau khi xoá, không ai đọc được channel của workspace này qua tool nữa. Ngoài ra:`;
const CHANGED =
  "Chưa xoá gì: vừa có người kết nối hoặc memo bắt đầu chạy ở workspace này. Đọc lại rồi bấm xoá nếu vẫn muốn.";
const tokens = (n: number) =>
  n > 0
    ? `Token Slack của mọi người ở đây bị xoá khỏi app (đang có ${n} người kết nối).`
    : "Hiện không ai kết nối ở đây. Ai vừa kết nối thì token cũng bị xoá.";
const SLACK_TOKENS = "Token trên Slack vẫn dùng được cho tới khi được thu hồi ở đó. App không báo cho ai, bạn cần nhắn họ tự thu hồi.";
const memoLine = (running: boolean) =>
  running
    ? "Một memo đang đọc workspace này sẽ dừng ngay và mất phần đã làm, kể cả khi là memo của người khác hoặc có cả channel ở workspace khác."
    : "Hiện không có memo nào đang đọc workspace này. Memo vừa bắt đầu thì cũng bị dừng.";
const KEPT = "Memo đã tạo xong vẫn được giữ, chủ memo vẫn đọc được.";
const READD = "Không hoàn tác được: thêm lại workspace thì mọi người phải dán token lại.";

const E_IN_USE = "Chưa xoá gì: lúc bấm, workspace còn người kết nối hoặc còn memo đang chạy. Bấm xoá lần nữa để kiểm tra lại.";
const E_FAILED = "Không xoá được workspace. Kiểm tra app còn chạy rồi thử lại.";
const GONE = `Workspace “${WS_A.name}” đã bị xoá trước đó. Danh sách đã được cập nhật.`;

const removedSimple = `Đã xoá workspace “${WS_A.name}”.`;
const removedNote = (people: number, running: boolean) =>
  (people > 0
    ? `Đã xoá workspace “${WS_A.name}” và token của mọi người ở đó khỏi app. Token trên Slack vẫn dùng được: nhắn họ tự thu hồi.`
    : removedSimple) + (running ? " Memo đang đọc workspace này đã dừng." : "");

// ---- Dựng dữ liệu bằng API thật ---------------------------------------------

const JSON_HEADERS = { "content-type": "application/json" };

async function send(api: APIRequestContext, method: string, url: string, data: unknown, status = 200): Promise<APIResponse> {
  const res = await api.fetch(url, { method, headers: JSON_HEADERS, data: data as object });
  expect(res.status(), `${method} ${url}: ${await res.text()}`).toBe(status);
  return res;
}
async function read<T>(api: APIRequestContext, url: string): Promise<T> {
  const res = await api.get(url);
  expect(res.status(), `GET ${url}`).toBe(200);
  return (await res.json()) as T;
}
const connectSlack = (api: APIRequestContext, id: number, token: string) => send(api, "PUT", `${API}/connections/${id}`, { token });
const disconnectSlack = (api: APIRequestContext, id: number) => send(api, "DELETE", `${API}/connections/${id}`, {});
const saveKey = (api: APIRequestContext) => send(api, "PUT", "/api/account/ai-key", AI_KEY);

async function addWorkspace(api: APIRequestContext, ws: { name: string; host: string }): Promise<number> {
  const res = await send(api, "POST", `${API}/admin/workspaces`, ws);
  const view = (await res.json()) as { workspaces: Array<{ id: number; host: string }> };
  return view.workspaces.find((w) => w.host === ws.host)!.id;
}
/** Domain tổ chức, hai workspace; chưa ai kết nối. */
async function seedTwo(api: APIRequestContext) {
  await send(api, "PUT", `${API}/admin/domain`, { domain: ORG });
  return { a: await addWorkspace(api, WS_A), b: await addWorkspace(api, WS_B) };
}
/** Base URL AI và xác nhận gateway (chung cho cả app). */
async function seedGateway(api: APIRequestContext) {
  await send(api, "PUT", "/api/admin/ai-settings/base-url", { baseUrl: URL_AI });
  const fingerprint = createHash("sha256").update(URL_AI).digest("hex").slice(0, 8);
  await send(api, "PUT", `${API}/admin/gateway-confirmation`, { fingerprint });
}
/** Admin thứ hai trên context request riêng (không đụng cookie của page), có key AI riêng. */
async function secondAdmin(harness: Harness, playwright: PlaywrightWorkerArgs["playwright"], baseURL: string) {
  await harness.createAccount({ username: "binh", password: PASSWORD, role: "admin" });
  const session = await harness.createSession("binh");
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${session.cookieName}=${session.token}`, origin: baseURL } });
  await saveKey(api);
  return api;
}

interface MemoBody {
  memo: null | { status: string; reason: string | null; progress: null | { step: string } };
}
const latest = async (api: APIRequestContext) => (await read<MemoBody>(api, `${MEMOS}/latest`)).memo;
/** Memo đang chạy, AI bị treo ở bước tóm. */
async function startHeld(harness: Harness, api: APIRequestContext, channels: Array<{ workspaceId: number; channelId: string }>) {
  await harness.holdCatchupAi();
  await send(api, "POST", MEMOS, { channels, from: "2026-11-24", to: "2026-11-25", callNames: [] }, 202);
  await expect.poll(async () => (await latest(api))?.progress?.step, T10).toBe("summarizing");
}

interface WorkspaceState {
  id: number;
  connections: number;
  memoRunning: boolean;
}
async function serverWorkspace(api: APIRequestContext, id: number) {
  const view = await read<{ workspaces: WorkspaceState[] }>(api, SETTINGS);
  const found = view.workspaces.find((w) => w.id === id);
  return found === undefined ? null : { connections: found.connections, memoRunning: found.memoRunning };
}

// ---- Các tình huống "có thứ sẽ mất" ------------------------------------------

interface LossCase {
  title: string;
  people: number;
  running: boolean;
  arrange: (harness: Harness, mine: APIRequestContext, other: APIRequestContext, a: number) => Promise<unknown>;
}
const TWO_PEOPLE: LossCase = {
  title: "2 người kết nối, không memo",
  people: 2,
  running: false,
  arrange: async (_h, mine, other, a) => {
    await connectSlack(mine, a, TOKEN_A);
    await connectSlack(other, a, TOKEN_A);
  },
};
const OTHERS_MEMO: LossCase = {
  title: "1 người kết nối, memo của người khác đang chạy",
  people: 1,
  running: true,
  arrange: async (harness, mine, other, a) => {
    await seedGateway(mine);
    await connectSlack(other, a, TOKEN_A);
    await startHeld(harness, other, [{ workspaceId: a, channelId: DU_AN_A }]);
  },
};
const MEMO_ONLY: LossCase = {
  title: "không ai kết nối, memo đang chạy",
  people: 0,
  running: true,
  arrange: async (harness, mine, _other, a) => {
    await seedGateway(mine);
    await saveKey(mine);
    await connectSlack(mine, a, TOKEN_A);
    await startHeld(harness, mine, [{ workspaceId: a, channelId: DU_AN_A }]);
    // 174: memo đã đọc xong thì chạy tiếp dù chủ xoá token.
    await disconnectSlack(mine, a);
  },
};

// ---- Tương tác như người dùng -----------------------------------------------

const rowHosts = (page: Page) => page.getByTestId("catchup-workspace-host");
const removeButton = (page: Page) => page.getByRole("button", { name: `Xoá workspace ${WS_A.name}`, exact: true });
const dialog = (page: Page) => page.getByTestId("catchup-workspace-remove-dialog");
const part = (page: Page, name: string) => page.getByTestId(`catchup-workspace-remove-${name}`);
const confirmButton = (page: Page) => part(page, "confirm");
const cancelButton = (page: Page) => part(page, "cancel");
const removedLine = (page: Page) => page.getByTestId("catchup-workspace-removed-note");
const listHeading = (page: Page) => page.getByRole("heading", { level: 2, name: "Workspace được phép" });

async function openPage(page: Page) {
  await page.goto(PAGE_URL);
  await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host], T10);
}
async function openDialog(page: Page, kind: "simple" | "loss") {
  await removeButton(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toHaveAttribute("data-kind", kind);
}
async function expectLossDialog(page: Page, people: number, running: boolean) {
  await expect(dialog(page)).toHaveAttribute("data-kind", "loss", T10);
  await expect(dialog(page).getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(dialog(page)).toContainText(LEAD);
  await expect(part(page, "tokens")).toHaveText(tokens(people));
  if (people > 0) await expect(part(page, "slack-tokens")).toHaveText(SLACK_TOKENS);
  else await expect(part(page, "slack-tokens")).toHaveCount(0);
  await expect(part(page, "memo")).toHaveText(memoLine(running));
  await expect(part(page, "kept")).toHaveText(KEPT);
  await expect(part(page, "readd")).toHaveText(READD);
  await expect(dialog(page).getByRole("listitem")).toHaveCount(people > 0 ? 5 : 4);
  await expect(confirmButton(page)).toHaveText("Xoá workspace");
  await expect(cancelButton(page)).toHaveText("Huỷ");
}
/** Dòng của A đã mất, dòng của B còn, tải lại vẫn vậy. */
async function expectRowGone(page: Page) {
  await expect(dialog(page)).toHaveCount(0, T10);
  await expect(rowHosts(page)).toHaveText([WS_B.host]);
}

function watchDeletes(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (r) => {
    if (r.method() === "DELETE" && new URL(r.url()).pathname.startsWith(`${API}/admin/workspaces/`)) seen.push(r);
  });
  return seen;
}
const bodies = (seen: Request[]) => seen.map((r) => (r.postData() ? (r.postDataJSON() as { confirmed?: boolean }).confirmed === true : false));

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
const respond = (status: number, error: string) => (route: Route) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error }) });
const workspacePath = (id: number) => `${API}/admin/workspaces/${id}`;

// ---- AC-7: hộp hậu quả -------------------------------------------------------

for (const c of [TWO_PEOPLE, OTHERS_MEMO, MEMO_ONLY]) {
  test(`AC-7 Có thứ sẽ mất: hộp hậu quả (${c.title})`, async ({ page, harness, playwright, baseURL }) => {
    const { a } = await seedTwo(page.request);
    const other = await secondAdmin(harness, playwright, baseURL!);
    await c.arrange(harness, page.request, other, a);
    expect(await serverWorkspace(page.request, a)).toEqual({ connections: c.people, memoRunning: c.running });
    const seen = watchDeletes(page);
    await openPage(page);

    for (const close of ["cancel", "escape"] as const) {
      await openDialog(page, "loss");
      await expectLossDialog(page, c.people, c.running);
      await expect(part(page, "changed")).toHaveCount(0);
      await expect(dialog(page)).toHaveAccessibleDescription(/Sau khi xoá.*thêm lại workspace thì mọi người phải dán token lại/);
      await expect(cancelButton(page)).toBeFocused();

      if (close === "cancel") await cancelButton(page).click();
      else await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
      await expect(removeButton(page)).toBeFocused();
    }

    expect(seen).toHaveLength(0);
    await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host]);
    expect(await serverWorkspace(page.request, a)).toEqual({ connections: c.people, memoRunning: c.running });
  });
}

// ---- AC-8: xác nhận ----------------------------------------------------------

test("AC-8 Xác nhận ở hộp hậu quả", async ({ page, harness, playwright, baseURL }) => {
  const { a, b } = await seedTwo(page.request);
  const other = await secondAdmin(harness, playwright, baseURL!);
  await seedGateway(page.request);
  await connectSlack(page.request, a, TOKEN_A);
  await connectSlack(other, a, TOKEN_A);
  await connectSlack(other, b, TOKEN_B);
  await startHeld(harness, other, [
    { workspaceId: a, channelId: DU_AN_A },
    { workspaceId: b, channelId: DU_AN_B },
  ]);
  const seen = watchDeletes(page);
  await openPage(page);
  await openDialog(page, "loss");
  await expectLossDialog(page, 2, true);

  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await intercept(page, workspacePath(a), "DELETE", async (route) => {
    await gate;
    await route.continue();
  });
  await confirmButton(page).click();
  await expect(confirmButton(page)).toHaveText("Đang xoá…");
  await expect(confirmButton(page)).toBeDisabled();
  await expect(cancelButton(page)).toBeDisabled();
  await confirmButton(page).click({ force: true });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  release();

  await expectRowGone(page);
  await expect(removedLine(page)).toHaveText(removedNote(2, true));
  await expect(listHeading(page)).toBeFocused();
  expect(seen.map((r) => r.postDataJSON())).toEqual([{ confirmed: true }]);

  await page.reload();
  await expect(rowHosts(page)).toHaveText([WS_B.host], T10);

  for (const api of [page.request, other]) {
    const mine = await read<{ connections: Array<{ workspaceId: number }> }>(api, `${API}/connections`);
    expect(mine.connections.map((c) => c.workspaceId)).toEqual([b]);
  }
  expect(await serverWorkspace(page.request, b)).toEqual({ connections: 1, memoRunning: false });
  await expect.poll(async () => (await latest(other))?.status, T10).toBe("cancelled");
  expect((await latest(other))?.reason).toBe("workspace_removed");
});

for (const c of [TWO_PEOPLE, MEMO_ONLY]) {
  test(`AC-8 Câu báo xong theo những gì hộp đã nói (${c.title})`, async ({ page, harness, playwright, baseURL }) => {
    const { a } = await seedTwo(page.request);
    const other = await secondAdmin(harness, playwright, baseURL!);
    await c.arrange(harness, page.request, other, a);
    const seen = watchDeletes(page);
    await openPage(page);
    await openDialog(page, "loss");

    await confirmButton(page).click();
    await expectRowGone(page);
    await expect(removedLine(page)).toHaveText(removedNote(c.people, c.running));
    expect(seen.map((r) => r.postDataJSON())).toEqual([{ confirmed: true }]);
    expect(await serverWorkspace(page.request, a)).toBeNull();
  });
}

// ---- AC-9: trạng thái đổi sau khi mở hộp -------------------------------------

const CHANGES: Array<{ title: string; people: number; running: boolean; change: (harness: Harness, api: APIRequestContext, a: number) => Promise<unknown> }> = [
  {
    title: "có người kết nối",
    people: 1,
    running: false,
    change: (_h, api, a) => connectSlack(api, a, TOKEN_A),
  },
  {
    title: "memo bắt đầu chạy",
    people: 0,
    running: true,
    change: async (harness, api, a) => {
      await seedGateway(api);
      await saveKey(api);
      await connectSlack(api, a, TOKEN_A);
      await startHeld(harness, api, [{ workspaceId: a, channelId: DU_AN_A }]);
      await disconnectSlack(api, a);
    },
  },
];
for (const c of CHANGES) {
  test(`AC-9 Trạng thái đổi sau khi mở hộp: ${c.title}`, async ({ page, harness }) => {
    const { a } = await seedTwo(page.request);
    const seen = watchDeletes(page);
    await openPage(page);
    await openDialog(page, "simple");
    await c.change(harness, page.request, a);

    await confirmButton(page).click();
    await expect(part(page, "changed")).toHaveText(CHANGED, T10);
    await expectLossDialog(page, c.people, c.running);
    await expect(cancelButton(page)).toBeFocused();
    await expect(dialog(page)).toHaveAccessibleDescription(/Chưa xoá gì: vừa có người kết nối.*Sau khi xoá/);
    await expect(part(page, "error")).toHaveCount(0);
    expect(bodies(seen)).toEqual([false]);
    expect(await serverWorkspace(page.request, a)).toEqual({ connections: c.people, memoRunning: c.running });

    await confirmButton(page).click();
    await expectRowGone(page);
    await expect(removedLine(page)).toHaveText(removedNote(c.people, c.running));
    expect(bodies(seen)).toEqual([false, true]);
  });
}

for (const reload of ["không thấy gì sẽ mất", "không tải lại được"] as const) {
  test(`AC-9 Sau 409 mà ${reload}: báo chưa xoá gì, bấm lại được`, async ({ page, harness: _harness }) => {
    const { a } = await seedTwo(page.request);
    const seen = watchDeletes(page);
    await openPage(page);
    await openDialog(page, "simple");
    const repairDelete = await intercept(page, workspacePath(a), "DELETE", respond(409, "workspace_in_use"));
    const repairRead = reload === "không tải lại được" ? await intercept(page, SETTINGS, "GET", (route) => route.abort("failed")) : null;

    await confirmButton(page).click();
    const error = part(page, "error");
    await expect(error).toHaveText(E_IN_USE, T10);
    await expect(error).toHaveAttribute("data-error", "workspace_in_use");
    await expect(error).toHaveAttribute("role", "alert");
    await expect(dialog(page)).toHaveAttribute("data-kind", "simple");
    await expect(part(page, "changed")).toHaveCount(0);
    await expect(confirmButton(page)).toBeEnabled();

    await repairDelete();
    await repairRead?.();
    await confirmButton(page).click();
    await expectRowGone(page);
    await expect(removedLine(page)).toHaveText(removedSimple);
    expect(bodies(seen)).toEqual([false, false]);
  });
}

for (const kind of ["simple", "loss"] as const) {
  test(`AC-9 Workspace đã bị xoá ở nơi khác (hộp ${kind === "simple" ? "đơn giản" : "hậu quả"})`, async ({ page, harness: _harness }) => {
    const { a } = await seedTwo(page.request);
    if (kind === "loss") await connectSlack(page.request, a, TOKEN_A);
    await openPage(page);
    await openDialog(page, kind);
    await send(page.request, "DELETE", workspacePath(a), { confirmed: true });

    await confirmButton(page).click();
    await expectRowGone(page);
    await expect(page.getByTestId("catchup-workspace-gone")).toHaveText(GONE);
    await expect(removedLine(page)).toHaveCount(0);
    await expect(listHeading(page)).toBeFocused();
  });
}

// ---- AC-10: gửi lỗi ở hộp hậu quả --------------------------------------------

const SEND_FAILURES = [
  { title: "mất mạng", handle: (route: Route) => route.abort("failed") },
  { title: "server trả 500", handle: respond(500, "internal") },
  { title: "mã lỗi lạ", handle: respond(409, "ma_la_chua_biet") },
];
for (const f of SEND_FAILURES) {
  test(`AC-10 Gửi lỗi ở hộp hậu quả: ${f.title}`, async ({ page, harness: _harness }) => {
    const { a } = await seedTwo(page.request);
    await connectSlack(page.request, a, TOKEN_A);
    const seen = watchDeletes(page);
    await openPage(page);
    await openDialog(page, "loss");
    const repair = await intercept(page, workspacePath(a), "DELETE", f.handle);

    await confirmButton(page).click();
    const error = part(page, "error");
    await expect(error).toHaveText(E_FAILED, T10);
    await expect(error).toHaveAttribute("data-error", "failed");
    await expect(error).toHaveAttribute("role", "alert");
    await expect(confirmButton(page)).toBeFocused();
    await expectLossDialog(page, 1, false);
    await expect(rowHosts(page)).toHaveText([WS_A.host, WS_B.host]);

    await repair();
    await confirmButton(page).click();
    await expectRowGone(page);
    await expect(removedLine(page)).toHaveText(removedNote(1, false));
    expect(bodies(seen)).toEqual([true, true]);
  });
}

test("AC-10 Server đã xoá xong nhưng mất response: đóng hộp, nói đã bị xoá trước đó", async ({ page, harness: _harness }) => {
  const { a } = await seedTwo(page.request);
  await connectSlack(page.request, a, TOKEN_A);
  await openPage(page);
  await openDialog(page, "loss");
  await intercept(page, workspacePath(a), "DELETE", async (route) => {
    expect((await route.fetch()).status()).toBe(200);
    await route.abort("failed");
  });

  await confirmButton(page).click();
  await expectRowGone(page);
  await expect(page.getByTestId("catchup-workspace-gone")).toHaveText(GONE);
  await expect(part(page, "error")).toHaveCount(0);
  await expect(removedLine(page)).toHaveCount(0);
});
