import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { readConfirmedGateway } from "../tools/slack-catchup/contexts/catchup/application/source-settings.ts";
import { MAX_CATCHUP_BODY_BYTES } from "../tools/slack-catchup/http/slack-catchup-api.ts";
import { DEFAULT_SESSION_TOKEN } from "../test-harness/identity.ts";
import { createApp } from "./app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const API = "/api/slack-catchup/admin";
const ORG = "congty.enterprise.slack.com";

let deps: Deps;
let app: ReturnType<typeof createApp>;
const adminCookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(path, {
    method,
    headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const admin = (method: string, path: string, body?: unknown) => send(method, `${API}${path}`, adminCookie(), body);
const result = async (res: Response) => [res.status, await res.json()];
type View = { domain: string | null; workspaces: { id: number; name: string; host: string }[]; gateway: { status: string; current: { fingerprint: string; maskedBaseUrl: string } | null } };
const settings = async () => (await (await admin("GET", "/settings")).json()) as View;

const ROUTES: ReadonlyArray<readonly [string, string, unknown]> = [
  ["GET", "/settings", undefined],
  ["PUT", "/domain", { domain: "congty" }],
  ["POST", "/workspaces", { name: "A", host: "congty" }],
  ["DELETE", "/workspaces/1", {}],
  ["PUT", "/gateway-confirmation", { fingerprint: "a1b2c3d4" }],
];

async function memberCookie(username: string, tools: unknown[]): Promise<string> {
  const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
  expect((await post("/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" })).ok).toBe(true);
  if (tools.length > 0) {
    const res = await app.request("/__test__/identity/access", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ username, tools }) });
    expect(res.ok).toBe(true);
  }
  const { token } = (await (await post("/sessions", { username })).json()) as { token: string };
  return `${deps.identity.cookieName}=${token}`;
}

beforeEach(() => {
  deps = buildDeps("fake");
  app = createApp(deps);
});

describe("173 AC-1 chỉ admin", () => {
  it("member (kể cả có tool khác) → 403 ở mọi route, cả khi thiếu Content-Type; chưa đăng nhập → 401; không ghi gì", async () => {
    const mai = await memberCookie("mai", [{ tool: "worklog-assistant" }, { tool: "todo" }]);
    for (const [method, path, body] of ROUTES) {
      expect([path, ...(await result(await send(method, `${API}${path}`, mai, body)))]).toEqual([path, 403, { error: "forbidden" }]);
      expect([path, ...(await result(await send(method, `${API}${path}`, mai)))]).toEqual([path, 403, { error: "forbidden" }]);
      expect([path, (await send(method, `${API}${path}`, null, body)).status]).toEqual([path, 401]);
    }
    expect(await settings()).toMatchObject({ domain: null, workspaces: [] });
  });

  it("không có trong danh sách tool cấp được", async () => {
    const res = await send("GET", "/api/admin/grantable-tools", adminCookie());
    const body = (await res.json()) as { tools: Array<{ tool: string }> };
    expect(body.tools.map((t) => t.tool)).not.toContain("slack-catchup");
  });
});

describe("173 cấu hình qua API", () => {
  it("AC-2, AC-3, AC-4 đặt domain, thêm, xoá workspace; route ghi trả cả cấu hình; no-store", async () => {
    const domain = await admin("PUT", "/domain", { domain: ORG });
    expect([domain.status, domain.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(await domain.json()).toMatchObject({ domain: ORG, workspaces: [] });
    const added = await admin("POST", "/workspaces", { name: "Dự án A", host: "duan-a" });
    expect(await added.json()).toMatchObject({ domain: ORG, workspaces: [{ id: 1, name: "Dự án A", host: "duan-a.slack.com" }] });
    expect(await result(await admin("POST", "/workspaces", { name: "B", host: "duan-a" }))).toEqual([409, { error: "workspace_exists" }]);
    expect(await result(await admin("PUT", "/domain", { domain: "khac" }))).toEqual([409, { error: "workspaces_exist" }]);
    // Không thân, không Content-Type vẫn xoá được (bodyOptional).
    const removed = await admin("DELETE", "/workspaces/1");
    expect([removed.status, ((await removed.json()) as View).workspaces]).toEqual([200, []]);
    for (const id of ["1", "0", "-1", "abc", "1.5"]) expect([id, ...(await result(await admin("DELETE", `/workspaces/${id}`)))]).toEqual([id, 404, { error: "workspace_not_found" }]);
  });

  it("AC-5, AC-6, AC-7, AC-8 xác nhận gateway theo base URL ở Cài đặt AI; đổi base URL → changed; response không có base URL", async () => {
    expect((await settings()).gateway).toEqual({ status: "no_gateway", current: null, confirmed: null });
    expect(await result(await admin("PUT", "/gateway-confirmation", { fingerprint: "a1b2c3d4" }))).toEqual([409, { error: "no_gateway" }]);
    const saveBaseUrl = async (baseUrl: string) => expect((await send("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl })).status).toBe(200);
    await saveBaseUrl("https://litellm.mot.example.test");
    const seen = (await settings()).gateway;
    expect(seen.status).toBe("not_confirmed");
    const { fingerprint } = seen.current!;
    const ai = (await (await send("GET", "/api/admin/ai-settings", adminCookie())).json()) as { baseUrl: { fingerprint: string } };
    expect(fingerprint).toBe(ai.baseUrl.fingerprint);

    const confirmed = await admin("PUT", "/gateway-confirmation", { fingerprint });
    const text = await confirmed.text();
    expect([confirmed.status, (JSON.parse(text) as View).gateway.status]).toEqual([200, "confirmed"]);
    expect(text).not.toContain("example.test");
    expect(readConfirmedGateway(deps.settings)).toBe(fingerprint);

    await saveBaseUrl("https://litellm.hai.example.test");
    expect((await settings()).gateway.status).toBe("changed");
    expect(await result(await admin("PUT", "/gateway-confirmation", { fingerprint }))).toEqual([409, { error: "gateway_changed" }]);
  });

  it("AC-9 thân sai → 400 invalid_input; thiếu Content-Type → 415", async () => {
    for (const body of ["{", {}, { domain: 1 }, { domain: "a", them: 1 }, { domain: "x".repeat(MAX_CATCHUP_BODY_BYTES) }]) {
      expect(await result(await admin("PUT", "/domain", body))).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await result(await admin("POST", "/workspaces", { name: "A" }))).toEqual([400, { error: "invalid_input" }]);
    expect(await result(await admin("PUT", "/gateway-confirmation", { fingerprint: "khong-phai" }))).toEqual([400, { error: "invalid_input" }]);
    expect(await result(await app.request(`${API}/domain`, { method: "PUT", headers: { cookie: adminCookie() }, body: "{}" }))).toEqual([415, { error: "unsupported_media_type" }]);
    expect(await settings()).toMatchObject({ domain: null });
  });

  it("AC-8 lỗi lưu trữ bất ngờ → 500 internal, không lộ chi tiết", async () => {
    deps.storage.raw.exec("DROP TABLE catchup_workspace");
    expect(await result(await admin("GET", "/settings"))).toEqual([500, { error: "internal" }]);
  });
});
