// @story: 067
import { createHash } from "node:crypto";
import { test, expect, type Harness } from "../support/harness";
import type { APIRequestContext, APIResponse, PlaywrightWorkerArgs } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

const T0 = "2026-12-10T01:00:00.000Z";
const BASE = "/api/admin/ai-settings";
const TOKEN = "sk-test-0123456789abcdefWXYZ";
const TOKEN_MIDDLE = "0123456789abcdef";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
const MODEL = "corp/Fast-Alias@2";
const SECRETS = [TOKEN, TOKEN_MIDDLE, URL_, HOST];

const fingerprintOf = (u: string) => createHash("sha256").update(u).digest("hex").slice(0, 8);

/** Gửi JSON (có content-type), kiểm Cache-Control: no-store với mọi response của 4 route. */
async function send(api: APIRequestContext, method: "PUT" | "DELETE", path: string, data: unknown): Promise<APIResponse> {
  const res = await api.fetch(`${BASE}${path}`, { method, headers: { "content-type": "application/json" }, data });
  expect(res.headers()["cache-control"], `${method} ${path}`).toContain("no-store");
  return res;
}
/** Gửi chuỗi thô làm body JSON (để thử JSON cụt). */
async function sendRaw(api: APIRequestContext, path: string, raw: string): Promise<APIResponse> {
  const res = await api.fetch(`${BASE}${path}`, { method: "PUT", headers: { "content-type": "application/json" }, data: raw });
  expect(res.headers()["cache-control"]).toContain("no-store");
  return res;
}
async function view(api: APIRequestContext) {
  const res = await api.get(BASE);
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  return { res, json: await res.json(), text: await res.text() };
}
const putBaseUrl = (api: APIRequestContext, baseUrl: string) => send(api, "PUT", "/base-url", { baseUrl });
const putKey = (api: APIRequestContext, body: Record<string, unknown>) => send(api, "PUT", "/app-key", body);

function expectNoSecrets(text: string, extra: string[] = []) {
  for (const s of [...SECRETS, ...extra]) expect(text).not.toContain(s);
}

async function requestAs(playwright: Playwright, harness: Harness, baseURL: string, username: string): Promise<APIRequestContext> {
  const s = await harness.createSession(username);
  return playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `${s.cookieName}=${s.token}`, origin: baseURL } });
}

test("AC-1 Chưa cấu hình gì", async ({ context , harness }) => {
  const { res, json } = await view(context.request);
  expect(json).toEqual({ baseUrl: { state: "not_set" }, appKey: { state: "not_set" } });
  expect(res.headers()["cache-control"]).toContain("no-store");
});

test("AC-2 Lưu base URL hợp lệ, chỉ trả dạng che", async ({ context, harness }) => {
  await harness.setClock(T0);
  const api = context.request;
  const res = await putBaseUrl(api, `  ${URL_}/  `);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.baseUrl).toMatchObject({ state: "set", masked: "https://li…al", fingerprint: fingerprintOf(URL_) });
  expect(body.baseUrl.fingerprint).toMatch(/^[0-9a-f]{8}$/);
  expect(new Date(body.baseUrl.updatedAt).getTime()).toBe(new Date(T0).getTime());
  expectNoSecrets(JSON.stringify(body));
  const again = await view(api);
  expect(again.json.baseUrl).toEqual(body.baseUrl);
  expectNoSecrets(again.text);
});

const BAD_URLS: Array<[string, string, string]> = [
  ["rỗng", "", "empty"],
  ["chỉ khoảng trắng", "   ", "empty"],
  ["http", `http://${HOST}`, "not_https"],
  ["không scheme", HOST, "not_absolute"],
  ["đường dẫn", "/v1/messages", "not_absolute"],
  ["có user:pass", `https://u:p@${HOST}`, "has_credentials"],
  ["có query", `${URL_}/?a=1`, "has_query"],
  ["có fragment", `${URL_}/#x`, "has_fragment"],
  ["kết thúc /v1", `${URL_}/v1`, "v1_suffix"],
  ["quá dài", `https://${"a".repeat(2050)}`, "too_long"],
];
test("AC-3 Base URL không hợp lệ bị từ chối kèm lý do, không lặp lại giá trị", async ({ context, harness }) => {
  await harness.setClock(T0);
  const api = context.request;
  const first = await putBaseUrl(api, URL_);
  expect(first.status()).toBe(200);
  const saved = (await first.json()).baseUrl;
  for (const [label, input, reason] of BAD_URLS) {
    const res = await putBaseUrl(api, input);
    expect(res.status(), label).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text), label).toEqual({ error: "invalid_base_url", reason });
    if (input.trim() !== "") expect(text, label).not.toContain(input.trim());
  }
  expect((await view(api)).json.baseUrl).toEqual(saved);
});

test("AC-4 Lưu key của app lần đầu với model tên tuỳ ý", async ({ context, harness }) => {
  await harness.setClock(T0);
  const res = await putKey(context.request, { token: TOKEN, model: MODEL });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.appKey).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: MODEL, authHeader: "bearer" });
  expect(new Date(body.appKey.updatedAt).getTime()).toBe(new Date(T0).getTime());
  expect(body.appKey).not.toHaveProperty("token");
  expectNoSecrets(JSON.stringify(body));
  expectNoSecrets((await view(context.request)).text);
});

test("AC-5 Token sai dạng bị từ chối, không lưu", async ({ context , harness }) => {
  const api = context.request;
  const bad = ["short", "sk-abc def0123456789", "sk-abc\r\nX-Evil: 1", "sk-ｋｅｙ0123456789", `sk-${"a".repeat(510)}`];
  for (const token of bad) {
    const res = await putKey(api, { token, model: "m1" });
    expect(res.status(), token.slice(0, 20)).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "invalid_token" });
    expect(text).not.toContain(token);
  }
  expect((await view(api)).json.appKey).toEqual({ state: "not_set" });
});

test("AC-6 Model sai dạng bị từ chối", async ({ context , harness }) => {
  const api = context.request;
  for (const model of ["", "   ", "m".repeat(201), "a\u0000b"]) {
    const res = await putKey(api, { token: TOKEN, model });
    expect(res.status(), JSON.stringify(model.slice(0, 10))).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "invalid_model" });
    expectNoSecrets(text);
  }
  expect((await view(api)).json.appKey).toEqual({ state: "not_set" });
});

test("AC-7 Thay key, đổi model và kiểu header", async ({ context , harness }) => {
  const api = context.request;
  expect((await putKey(api, { token: TOKEN, model: "m1" })).status()).toBe(200);

  const r1 = await putKey(api, { model: "m2", authHeader: "x-api-key" });
  expect(r1.status()).toBe(200);
  expect((await r1.json()).appKey).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: "m2", authHeader: "x-api-key" });

  const r2 = await putKey(api, { token: "sk-other-0123456789abcdefQRST", model: "m2" });
  expect(r2.status()).toBe(200);
  const text = await r2.text();
  expect(JSON.parse(text).appKey).toMatchObject({ state: "set", masked: "sk-…QRST", model: "m2", authHeader: "x-api-key" });
  expect(text).not.toContain("sk-other-0123456789abcdefQRST");
  expect((await view(api)).json.appKey).toMatchObject({ masked: "sk-…QRST", authHeader: "x-api-key" });
});

test("AC-8 Cần token khi chưa có key dùng được", async ({ context , harness }) => {
  const api = context.request;
  const res = await putKey(api, { model: "m1" });
  expect(res.status()).toBe(400);
  expect(await res.json()).toEqual({ error: "token_required" });
  expect((await view(api)).json.appKey).toEqual({ state: "not_set" });
});

test("AC-9 Xoá key", async ({ context , harness }) => {
  const api = context.request;
  const urlView = (await (await putBaseUrl(api, URL_)).json()).baseUrl;
  expect((await putKey(api, { token: TOKEN, model: "m1" })).status()).toBe(200);

  const del = await send(api, "DELETE", "/app-key", {});
  expect(del.status()).toBe(200);
  const body = await del.json();
  expect(body.appKey).toEqual({ state: "not_set" });
  expect(body.baseUrl).toEqual(urlView);

  const again = await send(api, "DELETE", "/app-key", {});
  expect(again.status()).toBe(200);
  expect((await again.json()).appKey).toEqual({ state: "not_set" });
  expect((await view(api)).json.baseUrl).toEqual(urlView);
});

test("AC-10 Chỉ admin", async ({ context, harness, playwright, baseURL }) => {
  const admin = context.request;
  await harness.createAccount({ username: "mem1", password: "mem1-pass-12345", role: "member" });
  await harness.setAccess("mem1", [{ tool: "translator", projects: ["org:fake/1"] }]);
  const member = await requestAs(playwright, harness, baseURL!, "mem1");

  const attempts = async (api: APIRequestContext) => [
    await api.get(BASE),
    await api.fetch(`${BASE}/base-url`, { method: "PUT", headers: { "content-type": "application/json" }, data: { baseUrl: URL_ } }),
    await api.fetch(`${BASE}/app-key`, { method: "PUT", headers: { "content-type": "application/json" }, data: { token: TOKEN, model: "m1" } }),
    await api.fetch(`${BASE}/app-key`, { method: "DELETE", headers: { "content-type": "application/json" }, data: {} }),
  ];
  for (const res of await attempts(member)) {
    expect(res.status()).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  }
  expect((await view(admin)).json).toEqual({ baseUrl: { state: "not_set" }, appKey: { state: "not_set" } });

  const anon = await playwright.request.newContext({ baseURL: baseURL! });
  for (const res of await attempts(anon)) expect(res.status()).toBe(401);

  const noJson = await admin.fetch(`${BASE}/base-url`, { method: "PUT", headers: { "content-type": "text/plain" }, data: URL_ });
  expect(noJson.status()).toBe(415);
  expect((await view(admin)).json.baseUrl).toEqual({ state: "not_set" });
  await member.dispose();
  await anon.dispose();
});

test("AC-11 Body hỏng không lộ, không 500", async ({ context , harness }) => {
  const api = context.request;
  const responses = [
    await sendRaw(api, "/app-key", `{"token":"${TOKEN}"`),
    await sendRaw(api, "/app-key", "[]"),
    await putKey(api, { token: TOKEN, model: "m", authHeader: "basic" }),
  ];
  for (const res of responses) {
    expect(res.status()).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "invalid_input" });
    expectNoSecrets(text);
  }
  expect((await view(api)).json.appKey).toEqual({ state: "not_set" });
});

test("AC-12 Mất khoá chủ thì cần nhập lại, app vẫn chạy", async ({ context, harness }) => {
  const api = context.request;
  await harness.setClock(T0);
  expect((await putBaseUrl(api, URL_)).status()).toBe(200);
  expect((await putKey(api, { token: TOKEN, model: MODEL, authHeader: "x-api-key" })).status()).toBe(200);

  await harness.setAiMasterKey("lost");

  const { json, text } = await view(api);
  expect(json.baseUrl).toMatchObject({ state: "needs_reentry" });
  expect(json.baseUrl).not.toHaveProperty("masked");
  expect(json.appKey).toMatchObject({ state: "needs_reentry", masked: "sk-…WXYZ", model: MODEL, authHeader: "x-api-key" });
  expectNoSecrets(text);
  expect((await api.get("/api/status")).status()).toBe(200);
  expect((await api.get("/api/issues")).status()).toBe(200);

  // Key "cần nhập lại" thì thiếu token bị từ chối.
  const noToken = await putKey(api, { model: "m1" });
  expect(noToken.status()).toBe(400);
  expect(await noToken.json()).toEqual({ error: "token_required" });

  const saved = await putKey(api, { token: TOKEN, model: "m1" });
  expect(saved.status()).toBe(200);
  const after = await saved.json();
  expect(after.appKey).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: "m1" });
  expect(after.baseUrl).toMatchObject({ state: "needs_reentry" });

  const re = await putBaseUrl(api, URL_);
  expect(re.status()).toBe(200);
  expect((await re.json()).baseUrl).toMatchObject({ state: "set", masked: "https://li…al" });
  expect((await view(api)).json.appKey.state).toBe("set");
});

test("AC-12 (khoá chủ hỏng) cũng cần nhập lại", async ({ context, harness }) => {
  const api = context.request;
  await putBaseUrl(api, URL_);
  await putKey(api, { token: TOKEN, model: "m1" });
  await harness.setAiMasterKey("corrupt");
  const { json } = await view(api);
  expect(json.baseUrl.state).toBe("needs_reentry");
  expect(json.appKey.state).toBe("needs_reentry");
});

test("AC-18 Không lộ qua các response khác", async ({ context , harness }) => {
  const api = context.request;
  expect((await putBaseUrl(api, URL_)).status()).toBe(200);
  expect((await putKey(api, { token: TOKEN, model: MODEL })).status()).toBe(200);
  const fingerprint = fingerprintOf(URL_);
  for (const path of ["/api/status", "/api/status/summary", "/api/session", "/api/health", "/api/admin/members"]) {
    const res = await api.get(path);
    expect(res.status(), path).toBe(200);
    const text = await res.text();
    expectNoSecrets(text, ["WXYZ", fingerprint, MODEL]);
  }
});
