import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { MAX_CATCHUP_BODY_BYTES } from "../tools/slack-catchup/http/slack-catchup-api.ts";
import type { SlackGateway } from "../tools/slack-catchup/shared/ports/slack-gateway.port.ts";
import { FAKE_SLACK_WORKSPACES } from "../tools/slack-catchup/test-harness/fake-slack-gateway.ts";
import { DEFAULT_SESSION_TOKEN } from "../test-harness/identity.ts";
import { createApp } from "./app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const API = "/api/slack-catchup";

interface Memo {
  readonly id: number;
  readonly status: string;
}

let deps: Deps;
let app: ReturnType<typeof createApp>;
const adminCookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(path, {
    method,
    headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const admin = (method: string, path: string, body?: unknown) => send(method, `${API}${path}`, adminCookie(), body);
const result = async (res: Response) => [res.status, await res.json()];
const pick = (channels: Array<[number, string]>, over: object = {}) => ({ channels: channels.map(([workspaceId, channelId]) => ({ workspaceId, channelId })), from: "2026-11-24", to: "2026-11-25", callNames: ["anh Phi"], ...over });
const BOTH = pick([[1, "C0FAKEA001"], [2, "C0FAKEB001"]]);
const latest = async () => (await (await admin("GET", "/memos/latest")).json()) as { memo: Memo | null; busy: boolean; aiUnavailable: string | null };

const ROUTES: ReadonlyArray<readonly [string, string, unknown]> = [
  ["GET", "/memos/latest", undefined],
  ["POST", "/memos", BOTH],
  ["POST", "/memos/1/cancel", {}],
  ["GET", "/memos", undefined],
  ["GET", "/memos/1", undefined],
  ["DELETE", "/memos/1", undefined],
];

async function confirmGateway(): Promise<void> {
  const ai = (method: string, path: string, body?: unknown) => send(method, `/api/admin/ai-settings${path}`, adminCookie(), body);
  expect((await ai("PUT", "/base-url", { baseUrl: "https://litellm.mot.example.test" })).status).toBe(200);
  const { gateway } = (await (await admin("GET", "/admin/settings")).json()) as { gateway: { current: { fingerprint: string } } };
  expect((await admin("PUT", "/admin/gateway-confirmation", { fingerprint: gateway.current.fingerprint })).status).toBe(200);
}
const saveAppKey = async () => expect((await send("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: "sk-app-test-0123456789abcdefAAAA", model: "claude-app" })).status).toBe(200);
const ready = async () => {
  await confirmGateway();
  await saveAppKey();
};
const until = async (done: (memo: Memo | null) => boolean): Promise<Memo | null> => {
  for (let i = 0; i < 200; i++) {
    const { memo } = await latest();
    if (done(memo)) return memo;
    await new Promise((r) => setImmediate(r));
  }
  throw new Error("memo không xong");
};

beforeEach(async () => {
  deps = buildDeps("fake");
  deps.harness!.clock.set("2026-12-01T02:00:00.000Z");
  app = createApp(deps);
  await post("/client-address", { address: "127.0.0.1" });
  await admin("PUT", "/admin/domain", { domain: "congty.enterprise.slack.com" });
  for (const [i, name] of ["A", "B"].entries()) {
    await admin("POST", "/admin/workspaces", { name, host: `duan-${name.toLowerCase()}` });
    expect((await admin("PUT", `/connections/${i + 1}`, { token: FAKE_SLACK_WORKSPACES[i]!.token })).status).toBe(200);
  }
});

describe("176 AC-1, 177 AC-1 quyền", () => {
  it("member → 403; chưa đăng nhập → 401", async () => {
    await post("/accounts", { username: "mai", password: "mat-khau-dong-nghiep", role: "member" });
    const { token } = (await (await post("/sessions", { username: "mai" })).json()) as { token: string };
    for (const [method, path, body] of ROUTES) {
      expect([path, ...(await result(await send(method, `${API}${path}`, `${deps.identity.cookieName}=${token}`, body)))]).toEqual([path, 403, { error: "forbidden" }]);
      expect([path, (await send(method, `${API}${path}`, null, body)).status]).toEqual([path, 401]);
    }
  });
});

describe("176 memo qua API", () => {
  it("AC-6 chủ đề đẩy của tool chỉ có memo", () => {
    expect(deps.pushHub.topicsOf("slack-catchup")).toEqual(["slack-catchup.memo"]);
  });

  it("AC-1 tạo: 202 ngay, chạy tới done; no-store; trạng thái không kèm nội dung, token hay mã người", async () => {
    await ready();
    expect(await latest()).toEqual({ memo: null, busy: false, aiUnavailable: null });
    const res = await admin("POST", "/memos", BOTH);
    expect([res.status, res.headers.get("cache-control")]).toEqual([202, "no-store"]);
    const started = await res.text();
    expect(JSON.parse(started)).toEqual({
      memo: {
        id: 1, status: "running", reason: null, from: "2026-11-24", to: "2026-11-25", callNames: ["anh Phi"], createdAt: "2026-12-01T02:00:00.000Z", finishedAt: null,
        channels: [
          { label: "ch1", workspaceId: 1, workspaceName: "A", channelId: "C0FAKEA001", name: "du-an-a", isPrivate: false, read: null, workspaceRemoved: false },
          { label: "ch2", workspaceId: 2, workspaceName: "B", channelId: "C0FAKEB001", name: "du-an-b", isPrivate: false, read: null, workspaceRemoved: false },
        ],
        progress: { step: "reading", done: 0, total: 2, waiting: null },
        ai: { calls: 0, inputTokens: null, outputTokens: null },
      },
    });
    expect(await until((m) => m?.status !== "running")).toMatchObject({ id: 1, status: "done", progress: null, channels: [{ read: "ok" }, { read: "ok" }], ai: { calls: 3, inputTokens: expect.any(Number), outputTokens: 300 } });
    const text = await (await admin("GET", "/memos/latest")).text();
    for (const t of [started, text]) expect(t).not.toMatch(/xoxp|sk-app|T0FAKE|U0FAKE|E0FAKE|Ý giả|Memo:|duyệt giúp|example\.test/);
  });

  it("AC-2, AC-3, AC-4 từ chối kèm lý do; không tạo memo", async () => {
    const refused = async (body: unknown, status: number, error: object) => expect(await result(await admin("POST", "/memos", body))).toEqual([status, error]);
    await refused(BOTH, 409, { error: "ai_unavailable", reason: "key_not_set" });
    await saveAppKey();
    await refused(BOTH, 409, { error: "ai_unavailable", reason: "base_url_not_set" });
    await confirmGateway();
    await refused(pick([[2, "C0FAKEB002"]]), 422, { error: "selection_invalid", problem: { reason: "channel_external", workspaceId: 2, channelId: "C0FAKEB002" } });
    await refused(pick([]), 422, { error: "selection_invalid", problem: { reason: "no_channel" } });
    await refused(pick([[1, "C0FAKEA001"]], { callNames: [" "] }), 400, { error: "invalid_call_names" });
    for (const body of [{}, "{", { ...BOTH, userId: 2 }, { ...BOTH, callNames: "Phi" }, { ...BOTH, to: "x".repeat(MAX_CATCHUP_BODY_BYTES) }]) await refused(body, 400, { error: "invalid_input" });
    expect((await admin("POST", "/memos")).status).toBe(415);
    // Gateway đổi sau khi xác nhận.
    await send("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: "https://litellm.hai.example.test" });
    expect((await (await admin("POST", "/memos", BOTH)).json())).toMatchObject({ error: "ai_unavailable" });
    expect(await latest()).toEqual({ memo: null, busy: false, aiUnavailable: "gateway_changed" });
  });

  it("AC-4, AC-11 đang chạy thì memo_running; huỷ có hiệu lực ngay; id lạ hay memo đã xong thì báo rõ", async () => {
    await ready();
    await admin("POST", "/memos", BOTH);
    const [second, cancelled] = [admin("POST", "/memos", BOTH), admin("POST", "/memos/1/cancel", {})];
    expect(await result(await second)).toEqual([409, { error: "memo_running" }]);
    expect(await result(await cancelled)).toMatchObject([200, { memo: { id: 1, status: "cancelled", progress: null } }]);
    expect(await result(await admin("POST", "/memos/1/cancel", {}))).toEqual([409, { error: "memo_not_running" }]);
    for (const id of ["2", "0", "abc"]) expect(await result(await admin("POST", `/memos/${id}/cancel`, {}))).toEqual([404, { error: "memo_not_found" }]);
    expect(await result(await admin("POST", "/memos/1/cancel", { them: 1 }))).toEqual([400, { error: "invalid_input" }]);
  });

  it("lỗi lưu trữ bất ngờ → 500 internal, không lộ chi tiết", async () => {
    await ready();
    deps.storage.raw.exec("DROP TABLE catchup_memo_ai_call; DROP TABLE catchup_memo_channel; DROP TABLE catchup_memo");
    for (const [method, path, body] of ROUTES) expect([path, ...(await result(await admin(method, path, body)))]).toEqual([path, 500, { error: "internal" }]);
  });
});

describe("177 đọc và xoá memo qua API", () => {
  const LINK_A = "https://duan-a.slack.com/archives/C0FAKEA001/p1795485600000100";
  const make = async () => {
    await admin("POST", "/memos", BOTH);
    return (await until((m) => m?.status === "done"))!.id;
  };

  it("AC-1, AC-2, AC-3 danh sách không nội dung; đọc có nội dung, giờ và link tin gốc; no-store; không token, mã người hay chữ tin gốc", async () => {
    await ready();
    expect(await result(await admin("GET", "/memos"))).toEqual([200, { memos: [] }]);
    const id = await make();
    const list = await admin("GET", "/memos");
    const listed = await list.text();
    expect([list.headers.get("cache-control"), JSON.parse(listed)]).toEqual(["no-store", { memos: [(await latest()).memo] }]);
    expect(listed).not.toMatch(/Ý giả|Memo:|archives/);
    const res = await admin("GET", `/memos/${id}`);
    const text = await res.text();
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(JSON.parse(text)).toMatchObject({
      memo: { id, status: "done" },
      detail: {
        merge: { status: "done", reason: null, discardedItems: 0 },
        items: [{ group: "waiting_on_me", text: "Memo: Ý giả từ tin m1", pointCodes: ["ch1-p1"] }, { group: "waiting_on_me", pointCodes: ["ch2-p1"] }, { group: "fyi" }, { group: "fyi" }],
        points: [{ code: "ch1-p1", channel: "ch1", sources: [{ at: "2026-11-24T02:00:00.000Z", link: LINK_A, inThread: false }] }, { code: "ch1-p2" }, { code: "ch2-p1" }, { code: "ch2-p2" }],
        droppedPoints: [],
        mentions: [{ channel: "ch1", kind: "tag", covered: true, source: { link: LINK_A } }, { channel: "ch2" }],
        coverage: [{ channel: "ch1", counts: { messages: 5 }, summary: { status: "done", messagesUncited: 3, threadsUnjudged: [], threadsWithoutPoints: [] } }, { channel: "ch2" }],
      },
    });
    expect(text).not.toMatch(/xoxp|sk-app|T0FAKE|U0FAKE|E0FAKE|duyệt giúp|Lan|Mai|example\.test/);
  });

  it("AC-4 admin khác không thấy, không đọc, không xoá được: như không tồn tại", async () => {
    await ready();
    const id = await make();
    await post("/accounts", { username: "mai", password: "mat-khau-dong-nghiep", role: "admin" });
    const { token } = (await (await post("/sessions", { username: "mai" })).json()) as { token: string };
    const other = (method: string, path: string) => send(method, `${API}${path}`, `${deps.identity.cookieName}=${token}`);
    expect(await result(await other("GET", "/memos"))).toEqual([200, { memos: [] }]);
    for (const method of ["GET", "DELETE"]) expect(await result(await other(method, `/memos/${id}`))).toEqual([404, { error: "memo_not_found" }]);
    expect((await admin("GET", `/memos/${id}`)).status).toBe(200);
  });

  it("AC-8 từ máy khác qua LAN: xem danh sách, đọc và xoá được như trên máy chạy app", async () => {
    await ready();
    const id = await make();
    await post("/client-address", { address: "192.168.1.20" });
    expect((await admin("GET", "/memos")).status).toBe(200);
    expect((await admin("GET", `/memos/${id}`)).status).toBe(200);
    expect(await result(await admin("DELETE", `/memos/${id}`))).toEqual([200, { ok: true }]);
  });

  it("AC-5 xoá: hết trong danh sách, đọc lại 404; đang chạy thì 409; id lạ 404", async () => {
    await ready();
    const id = await make();
    expect(await result(await admin("DELETE", `/memos/${id}`))).toEqual([200, { ok: true }]);
    for (const path of [String(id), "0", "abc"]) for (const method of ["GET", "DELETE"]) expect(await result(await admin(method, `/memos/${path}`))).toEqual([404, { error: "memo_not_found" }]);
    expect(await latest()).toEqual({ memo: null, busy: false, aiUnavailable: null });
    await admin("POST", "/memos", BOTH);
    const running = (await latest()).memo!;
    expect(running.status).toBe("running");
    expect(await result(await admin("DELETE", `/memos/${running.id}`))).toEqual([409, { error: "memo_running" }]);
  });
});

describe("178 gỡ workspace qua API", () => {
  const workspaces = async () => ((await (await admin("GET", "/admin/settings")).json()) as { workspaces: object[] }).workspaces;

  it("AC-1, AC-2, AC-3 chưa xác nhận thì 409 và không mất gì; xác nhận thì mất token của mọi người, memo đang chạy dừng, workspace kia còn nguyên", async () => {
    await ready();
    await post("/accounts", { username: "mai", password: "mat-khau-dong-nghiep", role: "admin" });
    const { token } = (await (await post("/sessions", { username: "mai" })).json()) as { token: string };
    const mai = (method: string, path: string, body?: unknown) => send(method, `${API}${path}`, `${deps.identity.cookieName}=${token}`, body);
    expect((await mai("PUT", "/connections/1", { token: FAKE_SLACK_WORKSPACES[0]!.token })).status).toBe(200);
    // Giữ memo ở bước đọc Slack cho tới hết test.
    const { slack } = (deps.catchupMemos as unknown as { deps: { slack: SlackGateway } }).deps;
    slack.history = () => new Promise(() => {});
    await admin("POST", "/memos", BOTH);
    // Admin khác gỡ được dù memo không phải của mình.
    for (const body of [undefined, {}, { confirmed: false }]) expect(await result(await mai("DELETE", "/admin/workspaces/1", body))).toEqual([409, { error: "workspace_in_use" }]);
    for (const body of [{ confirmed: "true" }, { confirmed: true, them: 1 }, "{"]) expect(await result(await mai("DELETE", "/admin/workspaces/1", body))).toEqual([400, { error: "invalid_input" }]);
    expect((await latest()).memo!.status).toBe("running");
    expect(await workspaces()).toMatchObject([{ id: 1, connections: 2, memoRunning: true }, { id: 2, connections: 1, memoRunning: true }]);

    const removed = await mai("DELETE", "/admin/workspaces/1", { confirmed: true });
    const text = await removed.text();
    expect([removed.status, removed.headers.get("cache-control"), JSON.parse(text)]).toMatchObject([200, "no-store", { workspaces: [{ id: 2, connections: 1, memoRunning: false }] }]);
    expect(text).not.toMatch(/xoxp|T0FAKE|U0FAKE|E0FAKE|AAAA/);
    expect(await latest()).toMatchObject({ busy: false, memo: { status: "cancelled", reason: "workspace_removed", channels: [{ workspaceRemoved: true }, { workspaceRemoved: false }] } });
    expect(deps.storage.raw.prepare("SELECT workspace_id FROM catchup_connection").all()).toEqual([{ workspace_id: 2 }]);
    for (const who of [admin, mai]) expect(((await (await who("GET", "/connections")).json()) as { connections: Array<{ workspaceId: number }> }).connections.map((c) => c.workspaceId)).toEqual([2]);
    expect(await result(await mai("DELETE", "/admin/workspaces/1", { confirmed: true }))).toEqual([404, { error: "workspace_not_found" }]);
    expect(await result(await admin("POST", "/memos", BOTH))).toMatchObject([422, { problem: { reason: "workspace_not_found", workspaceId: 1 } }]);
  });

  it("AC-4 memo cũ vẫn đọc và mở link được; thêm lại đúng host đó thì là workspace mới, nhãn vẫn còn", async () => {
    await ready();
    await admin("POST", "/memos", BOTH);
    const { id } = (await until((m) => m?.status === "done"))!;
    const read = async () => (await (await admin("GET", `/memos/${id}`)).json()) as { memo: { channels: Array<{ workspaceRemoved: boolean }> }; detail: unknown };
    const before = await read();
    expect((await admin("DELETE", "/admin/workspaces/1", { confirmed: true })).status).toBe(200);
    expect((await admin("POST", "/admin/workspaces", { name: "A", host: "duan-a" })).status).toBe(200);
    const after = await read();
    expect(after.detail).toEqual(before.detail);
    expect(after.memo.channels.map((c) => c.workspaceRemoved)).toEqual([true, false]);
    expect(await workspaces()).toMatchObject([{ id: 2, connections: 1 }, { id: 3, connections: 0, memoRunning: false }]);
  });
});
