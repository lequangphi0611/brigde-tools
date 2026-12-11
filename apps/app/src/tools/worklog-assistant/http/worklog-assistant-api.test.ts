import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiRouter } from "../../../server/api-route.ts";
import { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import { CheckJiraServer } from "../contexts/worklog/application/check-jira-server.ts";
import { GetJiraSetup, SetJiraBaseUrl } from "../contexts/worklog/application/jira-setup.ts";
import { FakeJiraGateway } from "../test-harness/fake-jira-gateway.ts";
import { registerWorklogAssistantApi } from "./worklog-assistant-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const API = "/api/worklog-assistant";
const HOST = "jira.example.test";

let app: Hono;
let settings: MemorySettingStore;
let jira: FakeJiraGateway;
let lines: string[];
let table: ReturnType<typeof createApiRouter>["table"];

beforeEach(() => {
  app = new Hono();
  settings = new MemorySettingStore();
  jira = new FakeJiraGateway();
  lines = [];
  const log = (l: string) => lines.push(l);
  const api = createApiRouter(app);
  registerWorklogAssistantApi(api, { getJiraSetup: new GetJiraSetup({ settings }), setJiraBaseUrl: new SetJiraBaseUrl({ settings, log }), checkJiraServer: new CheckJiraServer({ settings, gateway: jira, log }) }, () => 42);
  table = api.table;
});

const call = (method: string, path: string, body?: unknown) =>
  app.request(`${API}${path}`, { method, headers: method === "GET" ? {} : JSON_HEADERS, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
const reply = async (res: Response) => [res.status, await res.json()];

describe("088 D-2 route của Worklog Assistant", () => {
  it("bốn route, metadata đúng D-2", () => {
    expect(table).toEqual([
      { method: "GET", path: "/api/worklog-assistant/setup", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/admin/jira", tool: "worklog-assistant", access: "read", adminOnly: true },
      { method: "PUT", path: "/api/worklog-assistant/admin/jira", tool: "worklog-assistant", access: "write" },
      { method: "POST", path: "/api/worklog-assistant/admin/jira/check", tool: "worklog-assistant", access: "write" },
    ]);
  });

  it("AC-1/AC-2 setup chỉ trả configured, không địa chỉ", async () => {
    expect(await reply(await call("GET", "/setup"))).toEqual([200, { jira: { configured: false } }]);
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}/jira` });
    const res = await call("GET", "/setup");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ jira: { configured: true } });
    expect(text).not.toContain(HOST);
  });

  it("AC-8 PUT chuẩn hoá, ghi đè; GET admin trả địa chỉ đang lưu; log URL_SET by=<actor>", async () => {
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: null, insecure: false }]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: `  https://${HOST}/jira/  ` }))).toEqual([200, { baseUrl: `https://${HOST}/jira`, insecure: false }]);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `https://${HOST}/jira`, insecure: false }]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: "https://jira-b.example.test/jira" }))).toEqual([200, { baseUrl: "https://jira-b.example.test/jira", insecure: false }]);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: "https://jira-b.example.test/jira", insecure: false }]);
    expect(lines).toEqual(["[jira] URL_SET by=42 scheme=https", "[jira] URL_SET by=42 scheme=https"]);
    expect(jira.stats().calls).toBe(0);
  });

  it("AC-9 địa chỉ sai → 400 invalid_jira_url + reason, địa chỉ cũ giữ", async () => {
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}` });
    for (const [value, reason] of [
      ["", "empty"],
      [HOST, "not_absolute"],
      [`ftp://${HOST}`, "bad_scheme"],
      [`https://u:p@${HOST}`, "has_credentials"],
      [`https://${HOST}/?a=1`, "has_query"],
      [`https://${HOST}/#x`, "has_fragment"],
      [`https://${HOST}/rest/api/2`, "has_rest_path"],
      [`https://${HOST}/${"a".repeat(2100)}`, "too_long"],
    ]) {
      expect(await reply(await call("PUT", "/admin/jira", { baseUrl: value }))).toEqual([400, { error: "invalid_jira_url", reason }]);
    }
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `https://${HOST}`, insecure: false }]);
  });

  it("AC-10 http → insecure; lưu lại https → hết insecure", async () => {
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: `http://${HOST}` }))).toEqual([200, { baseUrl: `http://${HOST}`, insecure: true }]);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `http://${HOST}`, insecure: true }]);
    expect(lines).toEqual(["[jira] URL_SET by=42 scheme=http"]);
    expect(await reply(await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}` }))).toEqual([200, { baseUrl: `https://${HOST}`, insecure: false }]);
  });

  it("body sai dạng → 400 invalid_input (PUT và check)", async () => {
    for (const body of ["{oops", "[]", "null", { baseUrl: 1 }, {}, { baseUrl: `https://${HOST}`, extra: 1 }]) {
      expect(await reply(await call("PUT", "/admin/jira", body))).toEqual([400, { error: "invalid_input" }]);
    }
    for (const body of ["{oops", "[]", "null", { baseUrl: 1 }, { baseUrl: `https://${HOST}`, extra: 1 }]) {
      expect(await reply(await call("POST", "/admin/jira/check", body))).toEqual([400, { error: "invalid_input" }]);
    }
    expect(settings.writes).toBe(0);
    expect(jira.stats().calls).toBe(0);
    expect(lines).toEqual([]);
  });

  it("AC-11 kiểm địa chỉ trong body: 200 { result }, cổng nhận địa chỉ đã chuẩn hoá, không lưu", async () => {
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}` });
    const writes = settings.writes;
    lines.length = 0;
    const res = await call("POST", "/admin/jira/check", { baseUrl: "https://jira-b.example.test/jira/" });
    const text = await res.text();
    expect([res.status, JSON.parse(text)]).toEqual([200, { result: { kind: "ok", version: "9.12.0", pat: "supported" } }]);
    expect(text).not.toMatch(/example\.test/);
    expect(jira.lastBaseUrl()).toBe("https://jira-b.example.test/jira");
    expect(jira.stats().calls).toBe(1);
    expect(settings.writes).toBe(writes);
    expect(await reply(await call("GET", "/admin/jira"))).toEqual([200, { baseUrl: `https://${HOST}`, insecure: false }]);
    expect(lines).toEqual(["[jira] SERVER_CHECK result=ok pat=supported"]);
  });

  it("AC-12/AC-13 kết quả theo kịch bản cổng, luôn 200", async () => {
    for (const [script, result] of [
      [{ serverInfo: { version: "8.13.5", versionNumbers: [8, 13, 5] } }, { kind: "ok", version: "8.13.5", pat: "unsupported" }],
      [{ serverInfo: { version: "1001.0.0", deploymentType: "Cloud" } }, { kind: "ok", version: "1001.0.0", pat: "cloud" }],
      [{ status: 403 }, { kind: "auth_required" }],
      [{ redirect: 302 }, { kind: "redirect" }],
      [{ status: 404 }, { kind: "http", status: 404 }],
      [{ notJira: true }, { kind: "not_jira" }],
      [{ unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }],
    ] as const) {
      jira.setScript(script);
      expect(await reply(await call("POST", "/admin/jira/check", { baseUrl: `https://${HOST}` }))).toEqual([200, { result }]);
    }
  });

  it("AC-14 {} khi chưa lưu → 409 jira_url_not_set; địa chỉ sai → 400 invalid_jira_url; không gọi cổng. {} khi đã lưu → dùng địa chỉ đã lưu", async () => {
    expect(await reply(await call("POST", "/admin/jira/check", {}))).toEqual([409, { error: "jira_url_not_set" }]);
    expect(await reply(await call("POST", "/admin/jira/check", { baseUrl: HOST }))).toEqual([400, { error: "invalid_jira_url", reason: "not_absolute" }]);
    expect(await reply(await call("POST", "/admin/jira/check", { baseUrl: "  " }))).toEqual([400, { error: "invalid_jira_url", reason: "empty" }]);
    expect(jira.stats().calls).toBe(0);
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}/jira` });
    expect((await call("POST", "/admin/jira/check", {})).status).toBe(200);
    expect(jira.lastBaseUrl()).toBe(`https://${HOST}/jira`);
  });

  it("AC-16 log không chứa host, đường dẫn, phiên bản", async () => {
    await call("PUT", "/admin/jira", { baseUrl: `https://${HOST}/jira` });
    await call("POST", "/admin/jira/check", {});
    jira.setScript({ status: 500 });
    await call("POST", "/admin/jira/check", {});
    jira.setScript({ unreachable: "dns" });
    await call("POST", "/admin/jira/check", { baseUrl: `http://${HOST}` });
    expect(lines).toEqual([
      "[jira] URL_SET by=42 scheme=https",
      "[jira] SERVER_CHECK result=ok pat=supported",
      "[jira] SERVER_CHECK result=http status=500",
      "[jira] SERVER_CHECK result=unreachable reason=dns",
    ]);
    expect(lines.join("\n")).not.toMatch(/example|\/jira\b|9\.12/);
  });
});
