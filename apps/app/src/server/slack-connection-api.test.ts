import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { MAX_CATCHUP_BODY_BYTES } from "../tools/slack-catchup/http/slack-catchup-api.ts";
import { FAKE_SLACK_WORKSPACES } from "../tools/slack-catchup/test-harness/fake-slack-gateway.ts";
import { DEFAULT_SESSION_TOKEN } from "../test-harness/identity.ts";
import { createApp } from "./app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const API = "/api/slack-catchup";
const TOKEN_A = FAKE_SLACK_WORKSPACES[0]!.token;
const TOKEN_B = FAKE_SLACK_WORKSPACES[1]!.token;

let deps: Deps;
let app: ReturnType<typeof createApp>;
const adminCookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
const from = async (address: string | null) => expect((await post("/client-address", { address })).status).toBe(200);
const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(`${API}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const admin = (method: string, path: string, body?: unknown) => send(method, path, adminCookie(), body);
const result = async (res: Response) => [res.status, await res.json()];

const ROUTES: ReadonlyArray<readonly [string, string, unknown]> = [
  ["GET", "/connections", undefined],
  ["PUT", "/connections/1", { token: TOKEN_A }],
  ["POST", "/connections/1/check", {}],
  ["DELETE", "/connections/1", {}],
];

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  await from("127.0.0.1");
  await admin("PUT", "/admin/domain", { domain: "congty.enterprise.slack.com" });
  await admin("POST", "/admin/workspaces", { name: "A", host: "duan-a" });
  await admin("POST", "/admin/workspaces", { name: "B", host: "duan-b" });
});

describe("174 AC-12 quyền", () => {
  it("member → 403 ở mọi route; chưa đăng nhập → 401", async () => {
    await post("/accounts", { username: "mai", password: "mat-khau-dong-nghiep", role: "member" });
    const { token } = (await (await post("/sessions", { username: "mai" })).json()) as { token: string };
    const mai = `${deps.identity.cookieName}=${token}`;
    for (const [method, path, body] of ROUTES) {
      expect([path, ...(await result(await send(method, path, mai, body)))]).toEqual([path, 403, { error: "forbidden" }]);
      expect([path, (await send(method, path, null, body)).status]).toEqual([path, 401]);
    }
  });
});

describe("174 kết nối qua API", () => {
  it("dán, xem, kiểm tra, xoá; no-store; không response nào có token", async () => {
    const saved = await admin("PUT", "/connections/1", { token: TOKEN_A });
    const seen: string[] = [];
    const read = async (res: Response) => {
      const text = await res.text();
      seen.push(text);
      return [res.status, res.headers.get("cache-control"), JSON.parse(text)];
    };
    const connected = { workspaceId: 1, name: "A", host: "duan-a.slack.com", state: "connected", tokenHint: "…AAAA", savedAt: expect.any(String), checkedAt: expect.any(String) };
    const other = { workspaceId: 2, name: "B", host: "duan-b.slack.com", state: "not_connected" };
    expect(await read(saved)).toEqual([200, "no-store", { connections: [connected, other] }]);
    expect(await read(await admin("GET", "/connections"))).toEqual([200, "no-store", { connections: [connected, other] }]);
    expect(await read(await admin("POST", "/connections/1/check", {}))).toEqual([200, "no-store", { connections: [connected, other], check: { ok: true } }]);
    expect(await read(await admin("DELETE", "/admin/workspaces/1"))).toEqual([409, "no-store", { error: "workspace_in_use" }]);
    expect(await read(await admin("DELETE", "/connections/1"))).toEqual([200, "no-store", { connections: [{ workspaceId: 1, name: "A", host: "duan-a.slack.com", state: "not_connected" }, other] }]);
    expect((await admin("DELETE", "/admin/workspaces/1")).status).toBe(200);
    expect(seen.join("\n")).not.toMatch(/xoxp|T0FAKE|U0FAKE|E0FAKE/);
  });

  it("các ca từ chối: dạng token, nhầm workspace, token lạ, workspace không có, chưa kết nối", async () => {
    expect(await result(await admin("PUT", "/connections/1", { token: "xoxb-khong-phai-user" }))).toEqual([400, { error: "token_not_user" }]);
    expect(await result(await admin("PUT", "/connections/1", { token: "xoxp-ngan" }))).toEqual([400, { error: "token_invalid" }]);
    expect(await result(await admin("PUT", "/connections/1", { token: TOKEN_B }))).toEqual([422, { error: "slack_check_failed", check: { reason: "workspace_mismatch", matchesWorkspaceId: 2 } }]);
    expect(await result(await admin("PUT", "/connections/1", { token: "xoxp-la-0000000000000" }))).toEqual([422, { error: "slack_check_failed", check: { reason: "token_rejected" } }]);
    for (const id of ["9", "0", "abc"]) expect([id, ...(await result(await admin("PUT", `/connections/${id}`, { token: TOKEN_A })))]).toEqual([id, 404, { error: "workspace_not_found" }]);
    expect(await result(await admin("POST", "/connections/1/check", {}))).toEqual([409, { error: "not_connected" }]);
    expect(await result(await admin("DELETE", "/connections/9"))).toEqual([404, { error: "workspace_not_found" }]);
  });

  it("thân sai → 400 invalid_input; thiếu Content-Type → 415", async () => {
    for (const body of [{}, { token: 5 }, { token: TOKEN_A, userId: 2 }, "{", { token: "x".repeat(MAX_CATCHUP_BODY_BYTES) }]) {
      expect(await result(await admin("PUT", "/connections/1", body))).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await result(await admin("POST", "/connections/1/check", { userId: 2 }))).toEqual([400, { error: "invalid_input" }]);
    expect((await admin("PUT", "/connections/1")).status).toBe(415);
  });

  it("AC-9 từ máy khác (192.168.1.20): dán, xem, kiểm tra, xoá như trên máy chạy app", async () => {
    await from("192.168.1.20");
    expect(await result(await admin("PUT", "/connections/1", { token: TOKEN_A }))).toMatchObject([200, { connections: [{ state: "connected" }, { state: "not_connected" }] }]);
    const seen = await result(await admin("GET", "/connections"));
    expect(seen).toMatchObject([200, { connections: [{ state: "connected" }, { state: "not_connected" }] }]);
    expect(seen[1]).not.toHaveProperty("canConnectHere");
    expect(await result(await admin("POST", "/connections/1/check", {}))).toMatchObject([200, { check: { ok: true } }]);
    expect((await admin("DELETE", "/connections/1")).status).toBe(200);
  });

  it("AC-9 host không khai 403, chưa đăng nhập 401, thiếu Content-Type JSON 415: không gọi Slack, không ghi gì", async () => {
    await from("192.168.1.20");
    const calls = async () => ((await (await app.request("/__test__/slack-catchup/slack")).json()) as { authTests: number }).authTests;
    const put = (headers: Record<string, string>) => app.request(`${API}/connections/1`, { method: "PUT", headers, body: JSON.stringify({ token: TOKEN_A }) });
    expect(await result(await put({ ...JSON_HEADERS, cookie: adminCookie(), host: "khong-khai.test" }))).toMatchObject([403, { error: "forbidden_host" }]);
    expect((await put(JSON_HEADERS)).status).toBe(401);
    expect((await put({ "content-type": "text/plain", cookie: adminCookie() })).status).toBe(415);
    expect(await calls()).toBe(0);
    expect(await result(await admin("GET", "/connections"))).toMatchObject([200, { connections: [{ state: "not_connected" }, { state: "not_connected" }] }]);
  });

  it("AC-11 lỗi lưu trữ bất ngờ → 500 internal, không lộ chi tiết", async () => {
    deps.storage.raw.exec("DROP TABLE catchup_connection");
    for (const [method, path, body] of ROUTES) expect([path, ...(await result(await admin(method, path, body)))]).toEqual([path, 500, { error: "internal" }]);
  });
});
