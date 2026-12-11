import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";
import { DEFAULT_SESSION_TOKEN } from "./identity.ts";

const JSON_HEADERS = { "content-type": "application/json" };

describe("088 AC-18 harness Worklog Assistant qua app fake", () => {
  it("route mount ở /__test__/worklog-assistant/jira; /reset xoá địa chỉ Jira, kịch bản về mặc định, calls = 0", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

    expect((await api("PUT", "/api/worklog-assistant/admin/jira", { baseUrl: "https://jira.example.test" })).status).toBe(200);
    const set = await app.request("/__test__/worklog-assistant/jira", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ status: 500 }) });
    expect([set.status, await set.json()]).toEqual([200, { ok: true }]);
    expect(await (await api("POST", "/api/worklog-assistant/admin/jira/check", {})).json()).toEqual({ result: { kind: "http", status: 500 } });
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 1, myselfCalls: 0 });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0 });
    expect(await (await api("GET", "/api/worklog-assistant/admin/jira")).json()).toEqual({ baseUrl: null, insecure: false });
    expect(await (await api("POST", "/api/worklog-assistant/admin/jira/check", { baseUrl: "https://jira.example.test" })).json()).toEqual({
      result: { kind: "ok", version: "9.12.0", pat: "supported" },
    });
  });

  it("089 AC-24 /jira/myself mount qua app fake; /reset làm bảng token rỗng và myselfCalls = 0", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const token = "e2e-pat-mai-0123456789abcdefWXYZ";
    const set = await app.request("/__test__/worklog-assistant/jira/myself", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ token, user: { key: "JIRAUSER10101", name: "mai" } }) });
    expect([set.status, await set.json()]).toEqual([200, { ok: true }]);
    const bad = await app.request("/__test__/worklog-assistant/jira/myself", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ token }) });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_body" }]);
    const jira = deps.harness!.worklogAssistant.jira;
    expect((await jira.whoAmI("https://jira.example.test" as never, token as never, { timeoutMs: 1000 })).kind).toBe("ok");
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 1 });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0 });
    expect(await jira.whoAmI("https://jira.example.test" as never, token as never, { timeoutMs: 1000 })).toEqual({ kind: "unauthorized" });
  });
});
