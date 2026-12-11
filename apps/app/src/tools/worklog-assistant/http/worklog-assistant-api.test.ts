import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiRouter } from "../../../server/api-route.ts";
import { AesGcmSecretCipher } from "../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { SecretCipher } from "../../../shared/ports/secret-cipher.port.ts";
import type { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import { CheckJiraConnection } from "../contexts/worklog/application/check-jira-connection.ts";
import { CheckJiraServer } from "../contexts/worklog/application/check-jira-server.ts";
import { DeleteJiraToken, GetJiraConnection, SaveJiraToken } from "../contexts/worklog/application/jira-connection.ts";
import { JiraCredentials } from "../contexts/worklog/application/jira-credentials.ts";
import { ListJiraLinks, RemoveJiraLink } from "../contexts/worklog/application/jira-links.ts";
import { GetJiraSetup, SetJiraBaseUrl } from "../contexts/worklog/application/jira-setup.ts";
import { jiraConnectionFixture, type JiraConnectionFixture } from "../contexts/worklog/infrastructure/testing/jira-connection-fixture.ts";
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
let fx: JiraConnectionFixture<InMemoryMasterKeyStore>;
let actor: number;

function build(cipher?: SecretCipher) {
  app = new Hono();
  const masterKeys = new InMemoryMasterKeyStore();
  fx = jiraConnectionFixture({ masterKeys, cipher: cipher ?? new AesGcmSecretCipher(masterKeys) });
  settings = fx.settings;
  lines = fx.lines;
  jira = new FakeJiraGateway();
  actor = 42;
  const log = fx.deps.log;
  const deps = fx.deps;
  const credentials = new JiraCredentials(deps);
  const getJiraConnection = new GetJiraConnection(deps);
  const listJiraLinks = new ListJiraLinks({ ...deps, accountNames: { usernamesOf: (ids) => new Map(ids.filter((id) => id !== 99).map((id) => [id, `user${id}`])) } });
  const api = createApiRouter(app);
  registerWorklogAssistantApi(
    api,
    {
      getJiraSetup: new GetJiraSetup({ settings }),
      setJiraBaseUrl: new SetJiraBaseUrl({ settings, log }),
      checkJiraServer: new CheckJiraServer({ settings, gateway: jira, log }),
      getJiraConnection,
      saveJiraToken: new SaveJiraToken({ ...deps, gateway: jira }),
      deleteJiraToken: new DeleteJiraToken(deps),
      checkJiraConnection: new CheckJiraConnection({ credentials, gateway: jira, connection: getJiraConnection, log }),
      listJiraLinks,
      removeJiraLink: new RemoveJiraLink({ ...deps, list: listJiraLinks }),
    },
    () => actor,
  );
  table = api.table;
}

beforeEach(() => build());

const call = (method: string, path: string, body?: unknown) =>
  app.request(`${API}${path}`, { method, headers: method === "GET" ? {} : JSON_HEADERS, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
const reply = async (res: Response) => [res.status, await res.json()];

describe("088 D-2 route của Worklog Assistant", () => {
  it("mười route: bốn của 088 D-2 + sáu của 089 D-6, metadata đúng", () => {
    expect(table).toEqual([
      { method: "GET", path: "/api/worklog-assistant/setup", tool: "worklog-assistant", access: "read" },
      { method: "GET", path: "/api/worklog-assistant/admin/jira", tool: "worklog-assistant", access: "read", adminOnly: true },
      { method: "PUT", path: "/api/worklog-assistant/admin/jira", tool: "worklog-assistant", access: "write" },
      { method: "POST", path: "/api/worklog-assistant/admin/jira/check", tool: "worklog-assistant", access: "write" },
      { method: "GET", path: "/api/worklog-assistant/connection", tool: "worklog-assistant", access: "read" },
      { method: "PUT", path: "/api/worklog-assistant/connection", tool: "worklog-assistant", access: "self" },
      { method: "DELETE", path: "/api/worklog-assistant/connection", tool: "worklog-assistant", access: "self" },
      { method: "POST", path: "/api/worklog-assistant/connection/check", tool: "worklog-assistant", access: "self" },
      { method: "GET", path: "/api/worklog-assistant/admin/links", tool: "worklog-assistant", access: "read", adminOnly: true },
      { method: "DELETE", path: "/api/worklog-assistant/admin/links/:userId", tool: "worklog-assistant", access: "write" },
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

const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" };
const URL_A = `https://${HOST}/jira`;
/** Chuỗi không bao giờ được tới trình duyệt (089 D-6). */
const FORBIDDEN = [T_MAI, T_AN, "0123456789abcdef", J_MAI.key, J_MAI.name, J_AN.key, J_AN.name, HOST];

const as = (userId: number) => {
  actor = userId;
};
const send = async (method: string, path: string, body?: unknown) => {
  const res = await call(method, path, body);
  const text = await res.text();
  for (const s of FORBIDDEN) expect(text, `${method} ${path} chứa ${s}`).not.toContain(s);
  expect(res.headers.get("cache-control"), `${method} ${path} no-store`).toBe("no-store");
  return [res.status, JSON.parse(text)] as const;
};
function seed() {
  fx.setJiraUrl(URL_A);
  jira.setMyself(T_MAI, { user: J_MAI });
  jira.setMyself(T_AN, { user: J_AN });
}

describe("089 D-6 kết nối Jira của chính người gọi", () => {
  it("GET /connection: chưa đặt địa chỉ → 409; chưa kết nối → { state: not_connected, link: null }", async () => {
    expect(await send("GET", "/connection")).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    expect(await send("GET", "/connection")).toEqual([200, { state: "not_connected", link: null }]);
    expect(jira.stats().myselfCalls).toBe(0);
  });

  it("PUT /connection: 200 view chỉ có displayName/linkedAt; lưu cho đúng currentUserId; GET trả cùng view", async () => {
    seed();
    as(7);
    fx.clock.set("2026-12-11T01:00:00.000Z");
    const view = { state: "connected", masked: "…WXYZ", updatedAt: "2026-12-11T01:00:00.000Z", link: { displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z" } };
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([200, view]);
    expect(await send("GET", "/connection")).toEqual([200, view]);
    expect(fx.repository.linkOf(7)).not.toBeNull();
    as(8);
    expect(await send("GET", "/connection")).toEqual([200, { state: "not_connected", link: null }]);
    expect(lines).toEqual(["[jira] PAT_SAVED by=7 link=created"]);
  });

  it("PUT /connection: thân sai hay có trường thừa (userId, jiraKey, baseUrl) → 400 invalid_input, không gọi Jira", async () => {
    seed();
    for (const body of ["{oops", "[]", "null", {}, { token: 1 }, { token: T_MAI, userId: 8 }, { token: T_MAI, jiraKey: "x" }, { token: T_MAI, baseUrl: URL_A }]) {
      expect(await send("PUT", "/connection", body), JSON.stringify(body)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(jira.stats().myselfCalls).toBe(0);
    expect(lines).toEqual([]);
  });

  it("PUT /connection: mã lỗi và status theo D-6", async () => {
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    expect(await send("PUT", "/connection", { token: "has space here" })).toEqual([400, { error: "invalid_token" }]);
    expect(jira.stats().myselfCalls).toBe(0);
    jira.setMyself(T_MAI, { status: 401 });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "unauthorized" } }]);
    jira.setMyself(T_MAI, { redirect: 302 });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "redirect" } }]);
    jira.setMyself(T_MAI, { status: 502 });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "http", status: 502 } }]);
    jira.setMyself(T_MAI, { unreachable: "dns" });
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([422, { error: "jira_check_failed", check: { kind: "unreachable", reason: "dns" } }]);
    jira.setMyself(T_MAI, { user: J_MAI });
    as(7);
    expect((await send("PUT", "/connection", { token: T_MAI }))[0]).toBe(200);
    expect(await send("PUT", "/connection", { token: T_AN })).toEqual([409, { error: "identity_mismatch" }]);
    as(8);
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([409, { error: "identity_linked_elsewhere" }]);
  });

  it("PUT /connection: không niêm phong được → 500 secret_store_unavailable", async () => {
    build({
      seal: () => {
        throw new Error("EACCES");
      },
      open: () => ({ ok: false, reason: "master_key_missing" }),
    });
    seed();
    expect(await send("PUT", "/connection", { token: T_MAI })).toEqual([500, { error: "secret_store_unavailable" }]);
  });

  it("DELETE /connection: thân {} → 200 view giữ liên kết; idempotent; thân khác → 400", async () => {
    seed();
    as(7);
    fx.clock.set("2026-12-11T01:00:00.000Z");
    await send("PUT", "/connection", { token: T_MAI });
    const view = { state: "not_connected", link: { displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z" } };
    expect(await send("DELETE", "/connection", {})).toEqual([200, view]);
    expect(await send("DELETE", "/connection", {})).toEqual([200, view]);
    expect(await send("DELETE", "/connection", { userId: 8 })).toEqual([400, { error: "invalid_input" }]);
    expect(await send("DELETE", "/connection", "{oops")).toEqual([400, { error: "invalid_input" }]);
  });

  it("POST /connection/check: 409 khi chưa đặt / chưa kết nối / cần nhập lại; 200 { result, connection }", async () => {
    expect(await send("POST", "/connection/check", {})).toEqual([409, { error: "jira_url_not_set" }]);
    seed();
    as(7);
    expect(await send("POST", "/connection/check", {})).toEqual([409, { error: "not_connected" }]);
    expect(await send("POST", "/connection/check", { userId: 8 })).toEqual([400, { error: "invalid_input" }]);
    await send("PUT", "/connection", { token: T_MAI });
    const [status, body] = await send("POST", "/connection/check", {});
    expect(status).toBe(200);
    expect(body).toMatchObject({ result: { kind: "ok" }, connection: { state: "connected", masked: "…WXYZ" } });
    expect(Object.keys(body).sort()).toEqual(["connection", "result"]);
    jira.setMyself(T_MAI, { status: 401 });
    expect(await send("POST", "/connection/check", {})).toMatchObject([200, { result: { kind: "unauthorized" }, connection: { state: "needs_reentry", reason: "jira_rejected" } }]);
    expect(await send("POST", "/connection/check", {})).toEqual([409, { error: "needs_reentry" }]);
    expect(jira.stats().myselfCalls).toBe(3);
  });
});

describe("089 D-6 liên kết của thành viên (admin)", () => {
  it("GET /admin/links: { links } không key/name/dạng che; DELETE gỡ liên kết + PAT, log by=<admin>", async () => {
    seed();
    expect(await send("GET", "/admin/links")).toEqual([200, { links: [] }]);
    as(7);
    fx.clock.set("2026-12-11T01:00:00.000Z");
    await send("PUT", "/connection", { token: T_MAI });
    as(99);
    fx.clock.set("2026-12-11T02:00:00.000Z");
    await send("PUT", "/connection", { token: T_AN });
    as(1);
    const [status, body] = await send("GET", "/admin/links");
    expect(status).toBe(200);
    expect(body).toEqual({
      links: [
        { userId: 7, username: "user7", displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z", token: "connected" },
        { userId: 99, username: "#99", displayName: J_AN.displayName, linkedAt: "2026-12-11T02:00:00.000Z", token: "connected" },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("…");
    lines.length = 0;
    expect(await send("DELETE", "/admin/links/7", {})).toEqual([200, { links: [expect.objectContaining({ userId: 99 })] }]);
    expect(fx.repository.patOf(7)).toBeNull();
    expect(lines).toEqual(["[jira] LINK_REMOVED user=7 by=1 pat=deleted"]);
    expect(await send("DELETE", "/admin/links/7", {})).toEqual([404, { error: "link_not_found" }]);
  });

  it("DELETE /admin/links/:userId: id sai hay thân khác {} → 400 invalid_input", async () => {
    seed();
    for (const id of ["0", "-1", "abc", "1.5", "007", "99999999999999999999"]) {
      expect(await send("DELETE", `/admin/links/${id}`, {}), id).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await send("DELETE", "/admin/links/7", { userId: 8 })).toEqual([400, { error: "invalid_input" }]);
  });
});
