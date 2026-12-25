import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { MAX_CATCHUP_BODY_BYTES } from "../tools/slack-catchup/http/slack-catchup-api.ts";
import { FAKE_SLACK_WORKSPACES } from "../tools/slack-catchup/test-harness/fake-slack-gateway.ts";
import { DEFAULT_SESSION_TOKEN } from "../test-harness/identity.ts";
import { createApp } from "./app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const API = "/api/slack-catchup";

let deps: Deps;
let app: ReturnType<typeof createApp>;
const adminCookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(`${API}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const admin = (method: string, path: string, body?: unknown) => send(method, path, adminCookie(), body);
const result = async (res: Response) => [res.status, await res.json()];
const connect = async (n: 1 | 2) => expect((await admin("PUT", `/connections/${n}`, { token: FAKE_SLACK_WORKSPACES[n - 1]!.token })).status).toBe(200);
const pick = (channels: Array<[number, string]>, from = "2026-01-05", to = "2026-01-09") => ({ channels: channels.map(([workspaceId, channelId]) => ({ workspaceId, channelId })), from, to });

const ROUTES: ReadonlyArray<readonly [string, string, unknown]> = [
  ["GET", "/channels", undefined],
  ["POST", "/selection/check", pick([[1, "C0FAKEA001"]])],
];

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  await post("/client-address", { address: "127.0.0.1" });
  await admin("PUT", "/admin/domain", { domain: "congty.enterprise.slack.com" });
  await admin("POST", "/admin/workspaces", { name: "A", host: "duan-a" });
  await admin("POST", "/admin/workspaces", { name: "B", host: "duan-b" });
});

describe("175 AC-9 quyền", () => {
  it("member → 403; chưa đăng nhập → 401", async () => {
    await post("/accounts", { username: "mai", password: "mat-khau-dong-nghiep", role: "member" });
    const { token } = (await (await post("/sessions", { username: "mai" })).json()) as { token: string };
    for (const [method, path, body] of ROUTES) {
      expect([path, ...(await result(await send(method, path, `${deps.identity.cookieName}=${token}`, body)))]).toEqual([path, 403, { error: "forbidden" }]);
      expect([path, (await send(method, path, null, body)).status]).toEqual([path, 401]);
    }
  });
});

describe("175 channel qua API", () => {
  it("chưa kết nối, rồi kết nối từng workspace: một danh sách, channel dùng chung còn một dòng; no-store; không lộ token", async () => {
    expect(await result(await admin("GET", "/channels"))).toMatchObject([200, { sources: [{ workspaceId: 1, name: "A", state: "not_connected" }, { workspaceId: 2, name: "B", state: "not_connected" }], channels: [], limits: { maxChannels: 5, maxRangeDays: 60 } }]);
    await connect(1);
    await connect(2);
    const res = await admin("GET", "/channels");
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const text = await res.text();
    expect(text).not.toMatch(/xoxp|T0FAKE|U0FAKE|E0FAKE/);
    const channel = (workspaceId: number, channelId: string, name: string, over: object = {}) => ({ workspaceId, channelId, name, isPrivate: false, isExternal: false, alsoInWorkspaceIds: [], ...over });
    expect(JSON.parse(text)).toEqual({
      sources: [{ workspaceId: 1, name: "A", state: "ready" }, { workspaceId: 2, name: "B", state: "ready" }],
      channels: [
        channel(2, "C0FAKEB002", "doi-tac", { isExternal: true }),
        channel(1, "C0FAKEA001", "du-an-a"),
        channel(2, "C0FAKEB001", "du-an-b"),
        channel(1, "G0FAKEA002", "noi-bo-a", { isPrivate: true }),
        channel(1, "C0FAKEAB01", "thong-bao-chung", { alsoInWorkspaceIds: [2] }),
      ],
      limits: { maxChannels: 5, maxRangeDays: 60, today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    });
  });

  it("kiểm lựa chọn: đạt, sai lựa chọn → 422 kèm lý do, sai thân → 400, thiếu Content-Type → 415", async () => {
    await connect(1);
    expect(await result(await admin("POST", "/selection/check", pick([[1, "C0FAKEA001"], [1, "C0FAKEAB01"]])))).toMatchObject([200, { selection: { channels: [{ channelId: "C0FAKEA001" }, { channelId: "C0FAKEAB01" }], from: "2026-01-05", to: "2026-01-09" } }]);
    const refused = async (body: unknown, problem: object) => expect(await result(await admin("POST", "/selection/check", body))).toEqual([422, { error: "selection_invalid", problem }]);
    await refused(pick([]), { reason: "no_channel" });
    await refused(pick([[1, "C0FAKEA001"]], "2026-01-09", "2026-01-05"), { reason: "from_after_to" });
    await refused(pick([[1, "C0FAKEB001"]]), { reason: "channel_not_member", workspaceId: 1, channelId: "C0FAKEB001" });
    await refused(pick([[2, "C0FAKEB001"]]), { reason: "workspace_unavailable", workspaceId: 2, source: { state: "not_connected" } });
    await connect(2);
    // Channel chung với tổ chức khác (176, user chốt 2026-12-24).
    await refused(pick([[2, "C0FAKEB002"]]), { reason: "channel_external", workspaceId: 2, channelId: "C0FAKEB002" });
    await refused(pick([[9, "C0FAKEB001"]]), { reason: "workspace_not_found", workspaceId: 9 });
    for (const body of [{}, "{", { ...pick([]), userId: 2 }, pick([[0, "C0FAKEA001"]]), { ...pick([]), from: 5 }, { ...pick([]), to: "x".repeat(MAX_CATCHUP_BODY_BYTES) }]) {
      expect(await result(await admin("POST", "/selection/check", body))).toEqual([400, { error: "invalid_input" }]);
    }
    expect((await admin("POST", "/selection/check")).status).toBe(415);
  });

  it("lỗi lưu trữ bất ngờ → 500 internal, không lộ chi tiết", async () => {
    deps.storage.raw.exec("DROP TABLE catchup_connection");
    for (const [method, path, body] of ROUTES) expect([path, ...(await result(await admin(method, path, body)))]).toEqual([path, 500, { error: "internal" }]);
  });
});
