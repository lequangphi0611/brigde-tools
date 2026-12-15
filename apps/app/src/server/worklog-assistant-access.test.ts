import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../test-harness/identity.ts";
import { createApp } from "./app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const API = "/api/worklog-assistant";
const HOST = "jira.example.test";

let deps: Deps;
let app: ReturnType<typeof createApp>;
const adminCookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const call = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(`${API}${path}`, {
    method,
    headers: { ...(method === "GET" ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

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

describe("088 phân quyền route Worklog Assistant (AC-2, AC-3, AC-4, D-2)", () => {
  it("AC-2 member được cấp Worklog Assistant (không project) đọc được setup, không thấy địa chỉ", async () => {
    const mai = await memberCookie("mai", [{ tool: "worklog-assistant" }]);
    expect([(await call("GET", "/setup", mai)).status]).toEqual([200]);
    expect((await call("PUT", "/admin/jira", adminCookie(), { baseUrl: `https://${HOST}` })).status).toBe(200);
    const res = await call("GET", "/setup", mai);
    const text = await res.text();
    expect([res.status, JSON.parse(text)]).toEqual([200, { jira: { configured: true } }]);
    expect(text).not.toContain(HOST);
  });

  it("AC-3 member chỉ có translator, hoặc không có tool → 403 forbidden ở setup", async () => {
    for (const cookie of [await memberCookie("an", [{ tool: "translator", projects: ["org:fake/1"] }]), await memberCookie("khong", [])]) {
      const res = await call("GET", "/setup", cookie);
      expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    }
  });

  it("AC-4 member có tool → 403 ở ba route admin (kể cả trước 415), cổng Jira không được gọi, không ghi", async () => {
    const mai = await memberCookie("mai", [{ tool: "worklog-assistant" }]);
    const responses = [
      await call("GET", "/admin/jira", mai),
      await call("PUT", "/admin/jira", mai, { baseUrl: `https://${HOST}` }),
      await call("POST", "/admin/jira/check", mai, { baseUrl: `https://${HOST}` }),
      await call("POST", "/admin/jira/check", mai, {}),
      await app.request(`${API}/admin/jira/check`, { method: "POST", headers: { cookie: mai }, body: "{}" }),
    ];
    for (const res of responses) expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    expect(deps.harness!.worklogAssistant.jira.stats().calls).toBe(0);
    expect(deps.settings.get("worklog.jiraBaseUrl")).toBeNull();
  });

  it("không cookie → 401; admin thiếu Content-Type → 415", async () => {
    for (const [method, path] of [["GET", "/setup"], ["GET", "/admin/jira"], ["PUT", "/admin/jira"], ["POST", "/admin/jira/check"]] as const) {
      expect((await call(method, path, null, method === "GET" ? undefined : {})).status).toBe(401);
    }
    const res = await app.request(`${API}/admin/jira`, { method: "PUT", headers: { cookie: adminCookie() }, body: JSON.stringify({ baseUrl: `https://${HOST}` }) });
    expect([res.status, await res.json()]).toEqual([415, { error: "unsupported_media_type" }]);
  });

  it("102 D-2 GET /jira-flavor: member có tool → 200 { flavor }; không tool → 403; không cookie → 401. Member có tool đặt loại → 403, loại giữ", async () => {
    const mai = await memberCookie("mai", [{ tool: "worklog-assistant" }]);
    const res = await call("GET", "/jira-flavor", mai);
    expect([res.status, await res.json(), res.headers.get("cache-control")]).toEqual([200, { flavor: "server" }, "no-store"]);
    for (const cookie of [await memberCookie("an", [{ tool: "translator", projects: ["org:fake/1"] }]), await memberCookie("khong", [])]) {
      const denied = await call("GET", "/jira-flavor", cookie);
      expect([denied.status, await denied.json()]).toEqual([403, { error: "forbidden" }]);
    }
    expect((await call("GET", "/jira-flavor", null)).status).toBe(401);
    const put = await call("PUT", "/admin/jira", mai, { baseUrl: `https://${HOST}`, flavor: "cloud" });
    expect([put.status, await put.json()]).toEqual([403, { error: "forbidden" }]);
    expect(deps.settings.get("worklog.jiraFlavor")).toBeNull();
    const admin = await call("PUT", "/admin/jira", adminCookie(), { baseUrl: `https://${HOST}`, flavor: "cloud" });
    expect([admin.status, await admin.json()]).toEqual([200, { baseUrl: `https://${HOST}`, insecure: false }]);
    expect(await (await call("GET", "/jira-flavor", mai)).json()).toEqual({ flavor: "cloud" });
  });

  it("admin: grantable-tools có Worklog Assistant không project", async () => {
    const res = await app.request("/api/admin/grantable-tools", { headers: { cookie: adminCookie() } });
    const body = (await res.json()) as { tools: Array<{ tool: string; scope: string; projects: unknown[] }> };
    expect(body.tools.find((t) => t.tool === "worklog-assistant")).toEqual({ tool: "worklog-assistant", scope: "none", projects: [] });
  });
});
