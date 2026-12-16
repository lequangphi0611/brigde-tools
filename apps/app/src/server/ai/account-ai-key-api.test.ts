import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import {
  DeleteAppAiKey,
  DeleteUserAiKey,
  GetAiKeyInUse,
  GetAiSettings,
  GetUserAiKey,
  ResolveAiCredential,
  SaveAiBaseUrl,
  SaveAppAiKey,
  SaveUserAiKey,
  type AiSecretsDeps,
} from "../../contexts/ai-secrets/application/ai-secrets.ts";
import { GetAiProvider, SelectAiProvider } from "../../contexts/ai-secrets/application/ai-provider.ts";
import { AiProviderSetting } from "../../contexts/ai-secrets/application/ai-provider-setting.ts";
import { GetSharedKeyScope, SetSharedKeyScope, SharedKeyScopeSetting } from "../../contexts/ai-secrets/application/shared-key-scope.ts";
import { SHARED_KEY_FEATURES } from "../tool-catalog.ts";
import { CheckAiConnection, CheckUserAiConnection } from "../../contexts/ai-secrets/application/check-ai-connection.ts";
import { baseUrlFingerprint } from "../../contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { FakeAiGateway } from "../../contexts/ai-secrets/infrastructure/fake-ai-gateway.ts";
import { SqliteAiSecretRepository } from "../../contexts/ai-secrets/infrastructure/sqlite-ai-secret-repository.ts";
import { MasterKeyStoreError, type MasterKeyStore } from "../../shared/ports/master-key-store.port.ts";
import { AesGcmSecretCipher } from "../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";
import { ACCOUNT_AI_KEY_MAX_BODY_BYTES } from "./account-ai-key-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const BASE = "/api/account/ai-key";
const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
const TOKEN2 = "sk-user2-0123456789abcdefQRST";
const APPTOKEN = "sk-app-0123456789abcdefAAAA";
const URL_ = "https://litellm.corp-test.local";
const HOST = "litellm.corp-test.local";
const SECRETS = [TOKEN1, TOKEN2, APPTOKEN, "0123456789abcdef", URL_, HOST, "https://li…al", baseUrlFingerprint(URL_)];
/** Thêm cho log: không đuôi che, không model. */
const LOG_SECRETS = [...SECRETS, "WXYZ", "QRST", "corp-model-x", "id-trong-danh-sach"];

let deps: Deps;
let app: ReturnType<typeof createApp>;
let lines: string[];
let errors: unknown[][];
let gateway: FakeAiGateway;
let masterKeys: MasterKeyStore;

function wire(keys: MasterKeyStore): void {
  masterKeys = keys;
  gateway = new FakeAiGateway();
  const sealDeps: AiSecretsDeps = { repository: new SqliteAiSecretRepository(deps.storage), cipher: new AesGcmSecretCipher(keys), clock: deps.clock, log: (l) => lines.push(l) };
  const provider = new AiProviderSetting(deps.settings);
  const scope = new SharedKeyScopeSetting(deps.settings, SHARED_KEY_FEATURES);
  const checkConnection = new CheckAiConnection({ ...sealDeps, credentials: new ResolveAiCredential(sealDeps), gateway });
  app = createApp({
    ...deps,
    aiSettings: {
      getSettings: new GetAiSettings(sealDeps, baseUrlFingerprint),
      saveBaseUrl: new SaveAiBaseUrl(sealDeps),
      saveAppKey: new SaveAppAiKey(sealDeps),
      deleteAppKey: new DeleteAppAiKey(sealDeps, provider),
      getProvider: new GetAiProvider(sealDeps, provider),
      selectProvider: new SelectAiProvider(sealDeps, provider),
      checkConnection,
      getSharedKeyScope: new GetSharedKeyScope(scope),
      setSharedKeyScope: new SetSharedKeyScope(sealDeps, scope),
    },
    accountAiKey: {
      getKey: new GetUserAiKey(sealDeps),
      saveKey: new SaveUserAiKey(sealDeps),
      deleteKey: new DeleteUserAiKey(sealDeps),
      checkKey: new CheckUserAiConnection(checkConnection),
      getKeyInUse: new GetAiKeyInUse(sealDeps, scope),
    },
  });
}

const adminCookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
let memberSeq = 0;
/** Member chưa được cấp tool nào; trả cookie và userId. */
async function member(): Promise<{ cookie: string; id: number }> {
  const username = `mem${++memberSeq}`;
  const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
  const created = await post("/accounts", { username, password: "mem-pass-12345", role: "member" });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: number };
  const { token } = (await (await post("/sessions", { username })).json()) as { token: string };
  return { cookie: `${deps.identity.cookieName}=${token}`, id };
}

const call = (method: string, path: string, cookie: string | null, body?: unknown, headers: Record<string, string> = method === "GET" ? {} : JSON_HEADERS) =>
  app.request(`${path.startsWith("/api/") ? "" : BASE}${path}`, {
    method,
    headers: { ...headers, ...(cookie ? { cookie } : {}) },
    ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  });
const adminSettings = async () => (await (await call("GET", "/api/admin/ai-settings", adminCookie())).json()) as { baseUrl: { state: string }; appKey: Record<string, unknown> };

beforeEach(() => {
  deps = buildDeps("fake");
  lines = [];
  errors = [];
  memberSeq = 0;
  wire(new InMemoryMasterKeyStore()); // createApp tự in cảnh báo serveStatic (thiếu web/dist) nên chặn console.error SAU khi dựng
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a));
});
afterEach(() => vi.restoreAllMocks());

describe("073 AC-13 quyền và hợp đồng HTTP", () => {
  it("không phiên → 401 cho cả bốn route", async () => {
    for (const [m, p, b] of [["GET", "", undefined], ["PUT", "", { token: TOKEN1, model: "m1" }], ["DELETE", "", {}], ["POST", "/check", {}]] as const) {
      expect((await call(m, p, null, b)).status, `${m} ${p}`).toBe(401);
    }
    expect(lines).toEqual([]);
  });

  it("member chưa được cấp tool nào: cả bốn route 200, Cache-Control: no-store, không lộ", async () => {
    const mem = await member();
    const get = await call("GET", "", mem.cookie);
    expect([get.status, await get.json()]).toEqual([200, { key: { state: "not_set" }, appBaseUrl: "not_set" }]);
    expect(get.headers.get("cache-control")).toContain("no-store");
    const put = await call("PUT", "", mem.cookie, { token: TOKEN1, model: "corp/Fast-Alias@2" });
    const putText = await put.text();
    expect(put.status).toBe(200);
    expect(JSON.parse(putText)).toEqual({ key: { state: "set", masked: "sk-…WXYZ", model: "corp/Fast-Alias@2", authHeader: "bearer", updatedAt: expect.any(String) }, appBaseUrl: "not_set" });
    for (const s of SECRETS) expect(putText).not.toContain(s);
    const check = await call("POST", "/check", mem.cookie, {});
    expect([check.status, await check.json()]).toEqual([200, { result: "base_url_not_set" }]);
    const del = await call("DELETE", "", mem.cookie, {});
    expect([del.status, await del.json()]).toEqual([200, { key: { state: "not_set" }, appBaseUrl: "not_set" }]);
    for (const res of [put, check, del]) expect(res.headers.get("cache-control")).toContain("no-store");
    expect(gateway.stats().calls).toBe(0);
  });

  it("không phải JSON → 415 cho PUT/DELETE/POST", async () => {
    const mem = await member();
    for (const [m, p] of [["PUT", ""], ["DELETE", ""], ["POST", "/check"]] as const) {
      expect((await call(m, p, mem.cookie, "{}", { "content-type": "text/plain" })).status, `${m} ${p}`).toBe(415);
    }
  });

  it("body hỏng, trường thừa (owner, userId), kiểu sai → 400 invalid_input, no-store, không lộ, không console.error, không log", async () => {
    const mem = await member();
    const other = await member();
    const bad: Array<["PUT" | "POST" | "DELETE", string, unknown]> = [
      ["PUT", "", `{"token":"${TOKEN1}"`],
      ["PUT", "", "[]"],
      ["PUT", "", "null"],
      ["PUT", "", ""],
      ["PUT", "", { token: TOKEN1, model: "m1", authHeader: "basic" }],
      ["PUT", "", { token: TOKEN1, model: "m1", owner: "app" }],
      ["PUT", "", { token: TOKEN1, model: "m1", userId: other.id }],
      ["PUT", "", { token: 5, model: "m1" }],
      ["PUT", "", { token: TOKEN1 }],
      ["POST", "/check", `{"token":"${TOKEN1}"`],
      ["POST", "/check", "[]"],
      ["POST", "/check", { authHeader: "basic" }],
      ["POST", "/check", { token: TOKEN1, owner: "app" }],
      ["DELETE", "", { owner: "app" }],
      ["DELETE", "", "[]"],
      ["DELETE", "", ""],
    ];
    for (const [m, p, b] of bad) {
      const label = `${m} ${p} ${typeof b === "string" ? b.slice(0, 12) : JSON.stringify(b)}`;
      const res = await call(m, p, mem.cookie, b);
      const text = await res.text();
      expect([res.status, JSON.parse(text)], label).toEqual([400, { error: "invalid_input" }]);
      expect(res.headers.get("cache-control"), label).toContain("no-store");
      for (const s of SECRETS) expect(text, label).not.toContain(s);
    }
    expect((await (await call("GET", "", mem.cookie)).json()).key).toEqual({ state: "not_set" });
    expect((await (await call("GET", "", other.cookie)).json()).key).toEqual({ state: "not_set" });
    expect((await adminSettings()).appKey).toEqual({ state: "not_set" });
    expect(errors).toEqual([]);
    expect(lines).toEqual([]);
    expect(gateway.stats().calls).toBe(0);
  });

  it("lỗi nghiệp vụ: invalid_token (body không lặp lại token), invalid_model, token_required → 400", async () => {
    const mem = await member();
    const res = await call("PUT", "", mem.cookie, { token: "sk-abc\r\nX-Evil: 1", model: "m1" });
    const text = await res.text();
    expect([res.status, JSON.parse(text)]).toEqual([400, { error: "invalid_token" }]);
    expect(text).not.toMatch(/sk-abc|X-Evil/);
    expect(await (await call("PUT", "", mem.cookie, { token: TOKEN1, model: "   " })).json()).toEqual({ error: "invalid_model" });
    expect(await (await call("PUT", "", mem.cookie, { model: "m1" })).json()).toEqual({ error: "token_required" });
    expect(await (await call("POST", "/check", mem.cookie, { token: "short" })).json()).toEqual({ error: "invalid_token" });
  });

  it("lỗi ghi khoá chủ → 500 secret_store_unavailable, không ghi DB, không lộ", async () => {
    const failing: MasterKeyStore = {
      read: () => ({ ok: false, reason: "missing" }),
      ensure: () => {
        throw new MasterKeyStoreError("EACCES");
      },
    };
    wire(failing);
    const mem = await member();
    const res = await call("PUT", "", mem.cookie, { token: TOKEN1, model: "m1" });
    const text = await res.text();
    expect([res.status, JSON.parse(text)]).toEqual([500, { error: "secret_store_unavailable" }]);
    for (const s of SECRETS) expect(text).not.toContain(s);
    expect(deps.storage.raw.prepare("SELECT COUNT(*) AS n FROM ai_key").get()).toEqual({ n: 0 });
    expect(lines).toEqual(["[ai-secrets] FAIL reason=secret_store_unavailable code=EACCES"]);
  });
});

describe("114 AC-8 GET /api/account/ai-key/in-use", () => {
  const IN_USE = "/api/account/ai-key/in-use";
  const read = async (cookie: string | null) => {
    const res = await call("GET", IN_USE, cookie);
    const text = await res.text();
    for (const s of [...SECRETS, "app-m", "m1"]) expect(text).not.toContain(s);
    return { status: res.status, body: JSON.parse(text) as unknown, cacheControl: res.headers.get("cache-control") };
  };

  it("không phiên → 401", async () => {
    expect((await call("GET", IN_USE, null)).status).toBe(401);
  });

  it("member chưa được cấp tool nào: 200 nguồn key / lý do, Cache-Control: no-store, không bí mật, không log", async () => {
    const mem = await member();
    expect(await read(mem.cookie)).toEqual({ status: 200, body: { source: "none", reason: "key_not_set" }, cacheControl: expect.stringContaining("no-store") });
    expect((await call("PUT", "", mem.cookie, { token: TOKEN1, model: "m1" })).status).toBe(200);
    expect((await read(mem.cookie)).body).toEqual({ source: "none", reason: "base_url_not_set" });
    expect((await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ })).status).toBe(200);
    expect((await read(mem.cookie)).body).toEqual({ source: "user" });
    expect((await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" })).status).toBe(200);
    expect((await call("DELETE", "", mem.cookie, {})).status).toBe(200);
    expect((await read(mem.cookie)).body).toEqual({ source: "app" });
    lines.length = 0;
    await read(mem.cookie);
    expect(lines).toEqual([]);
    expect(gateway.stats().calls).toBe(0);
    expect(errors).toEqual([]);
  });

  it("mỗi người chỉ thấy key đang dùng của chính mình; GET /api/account/ai-key giữ đúng dạng 073", async () => {
    const [a, b] = [await member(), await member()];
    await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ });
    await call("PUT", "", a.cookie, { token: TOKEN1, model: "m1" });
    expect((await read(a.cookie)).body).toEqual({ source: "user" });
    expect((await read(b.cookie)).body).toEqual({ source: "none", reason: "key_not_set" });
    await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" });
    expect((await read(b.cookie)).body).toEqual({ source: "app" });
    const view = await call("GET", "", b.cookie);
    expect(await view.json()).toEqual({ key: { state: "not_set" }, appBaseUrl: "set" });
  });
});

describe("115 AC-6 GET /api/account/ai-key/in-use: excludedFeatures", () => {
  const IN_USE = "/api/account/ai-key/in-use";
  const read = async (cookie: string) => (await (await call("GET", IN_USE, cookie)).json()) as unknown;
  const setWorklog = async (shared: boolean) => expect((await call("PUT", "/api/admin/ai-settings/shared-key-scope", adminCookie(), { feature: "worklog", shared })).status).toBe(200);

  it("chỉ khi source = app và có tính năng tắt; bật lại thì không còn trường; key riêng → { source: user }", async () => {
    const mem = await member();
    await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ });
    await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" });
    expect(await read(mem.cookie)).toEqual({ source: "app" });
    await setWorklog(false);
    expect(await read(mem.cookie)).toEqual({ source: "app", excludedFeatures: ["worklog"] });
    expect((await call("PUT", "", mem.cookie, { token: TOKEN1, model: "m1" })).status).toBe(200);
    expect(await read(mem.cookie)).toEqual({ source: "user" });
    expect((await call("DELETE", "", mem.cookie, {})).status).toBe(200);
    await call("DELETE", "/api/admin/ai-settings/app-key", adminCookie(), {});
    expect(await read(mem.cookie)).toEqual({ source: "none", reason: "key_not_set" });
    await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" });
    await setWorklog(true);
    expect(await read(mem.cookie)).toEqual({ source: "app" });
  });
});

describe("115 lắp ráp ở composition root: phạm vi key chung qua HTTP áp cho Deps.userAiCredentials", () => {
  it("admin tắt worklog → resolveForUser(mem, worklog) = shared_key_off; key riêng không bị ảnh hưởng; bật lại → key app", async () => {
    app = createApp(deps);
    const mem = await member();
    await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ });
    await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" });
    expect((await call("PUT", "/api/admin/ai-settings/shared-key-scope", adminCookie(), { feature: "worklog", shared: false })).status).toBe(200);
    expect(deps.userAiCredentials.resolveForUser(mem.id, "worklog")).toEqual({ ok: false, reason: "shared_key_off" });
    expect(await (await call("GET", "/api/account/ai-key/in-use", mem.cookie)).json()).toEqual({ source: "app", excludedFeatures: ["worklog"] });
    expect((await call("PUT", "", mem.cookie, { token: TOKEN1, model: "m1" })).status).toBe(200);
    expect(deps.userAiCredentials.resolveForUser(mem.id, "worklog")).toMatchObject({ ok: true, keySource: "user" });
    expect((await call("DELETE", "", mem.cookie, {})).status).toBe(200);
    expect((await call("PUT", "/api/admin/ai-settings/shared-key-scope", adminCookie(), { feature: "worklog", shared: true })).status).toBe(200);
    expect(deps.userAiCredentials.resolveForUser(mem.id, "worklog")).toMatchObject({ ok: true, credential: { token: APPTOKEN }, keySource: "app" });
    expect(() => deps.userAiCredentials.resolveForUser(mem.id, "translate-all")).toThrow();
  });
});

describe("073 trần byte của thân JSON", () => {
  it("Content-Length quá trần → 400 invalid_input, không lưu", async () => {
    const mem = await member();
    // Thân hợp lệ nếu không tính độ dài (khoảng trắng độn sau JSON): chỉ trần byte mới làm nó bị từ chối.
    const pad = " ".repeat(ACCOUNT_AI_KEY_MAX_BODY_BYTES);
    for (const [m, p, b] of [["PUT", "", `{"token":"${TOKEN1}","model":"m1"}${pad}`], ["POST", "/check", `{}${pad}`], ["DELETE", "", `{}${pad}`]] as const) {
      const res = await call(m, p, mem.cookie, b);
      expect([res.status, await res.json()], `${m} ${p}`).toEqual([400, { error: "invalid_input" }]);
    }
    expect((await (await call("GET", "", mem.cookie)).json()).key).toEqual({ state: "not_set" });
  });

  it("thân chunked (không Content-Length) vượt trần → 400, luồng bị huỷ trước khi đọc hết", async () => {
    const mem = await member();
    let pulled = 0;
    let cancelled = false;
    const chunk = new TextEncoder().encode(" ".repeat(4096));
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        if (pulled > 100) controller.close();
        else controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    const res = await app.request(BASE, { method: "PUT", headers: { ...JSON_HEADERS, cookie: mem.cookie }, body: stream, duplex: "half" } as RequestInit);
    expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    expect(cancelled).toBe(true);
    expect(pulled).toBeLessThan(10);
  });

  it("thân hợp lệ lớn nhất (token 512 ký tự escape, model 200 code point ngoài BMP escape) lọt trần", async () => {
    const mem = await member();
    const token = "sk-" + "a".repeat(509);
    const model = "😀".repeat(200);
    const escaped = `{"token":"${[...token].map((ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`).join("")}","model":"${[...model]
      .map((ch) => [ch.charCodeAt(0), ch.charCodeAt(1)].map((u) => `\\u${u.toString(16)}`).join(""))
      .join("")}","authHeader":"x-api-key"}`;
    expect(new TextEncoder().encode(escaped).byteLength).toBeLessThan(ACCOUNT_AI_KEY_MAX_BODY_BYTES);
    const res = await call("PUT", "", mem.cookie, escaped);
    expect(res.status).toBe(200);
    expect((await res.json()).key).toMatchObject({ state: "set", model, authHeader: "x-api-key" });
  });
});

describe("073 AC-10/AC-11 cô lập theo người, độc lập với key của app", () => {
  it("chủ key luôn từ phiên: mỗi người thấy key của mình; kiểm thử không rơi sang key của app", async () => {
    expect((await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ })).status).toBe(200);
    expect((await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" })).status).toBe(200);
    const mem1 = await member();
    const mem2 = await member();
    expect((await call("PUT", "", mem2.cookie, { token: TOKEN2, model: "m2" })).status).toBe(200);
    gateway.setScript({ models: ["x"], acceptToken: APPTOKEN });
    expect(await (await call("POST", "/check", mem1.cookie, {})).json()).toEqual({ result: "key_not_set" });
    expect(gateway.stats().calls).toBe(0);
    expect((await call("PUT", "", mem1.cookie, { token: TOKEN1, model: "m1" })).status).toBe(200);
    expect((await (await call("GET", "", mem1.cookie)).json()).key).toMatchObject({ masked: "sk-…WXYZ" });
    expect((await (await call("GET", "", mem2.cookie)).json()).key).toMatchObject({ masked: "sk-…QRST" });
    expect((await adminSettings()).appKey).toMatchObject({ state: "set", masked: "sk-…AAAA", model: "app-m" });
  });

  it("admin: key cá nhân khác key của app; xoá key cá nhân khi provider = anthropic-api vẫn 200", async () => {
    expect((await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ })).status).toBe(200);
    expect((await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" })).status).toBe(200);
    expect((await call("PUT", "/api/admin/ai-settings/provider", adminCookie(), { provider: "anthropic-api" })).status).toBe(200);
    const before = (await adminSettings()).appKey;
    const put = await call("PUT", "", adminCookie(), { token: TOKEN1, model: "m1" });
    expect((await put.json()).key).toMatchObject({ state: "set", masked: "sk-…WXYZ" });
    const del = await call("DELETE", "", adminCookie(), {});
    expect([del.status, await del.json()]).toEqual([200, { key: { state: "not_set" }, appBaseUrl: "set" }]);
    expect((await adminSettings()).appKey).toEqual(before);
  });

  it("AC-12 mất khoá chủ: needs_reentry giữ dạng che/model/header; kiểm thử không gọi gateway; nhập lại → set", async () => {
    const mem = await member();
    expect((await call("PUT", "", mem.cookie, { token: TOKEN1, model: "m1", authHeader: "x-api-key" })).status).toBe(200);
    (masterKeys as InMemoryMasterKeyStore).lose();
    expect(await (await call("GET", "", mem.cookie)).json()).toEqual({
      key: { state: "needs_reentry", masked: "sk-…WXYZ", model: "m1", authHeader: "x-api-key", updatedAt: expect.any(String) },
      appBaseUrl: "not_set",
    });
    expect((await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ })).status).toBe(200);
    expect(await (await call("POST", "/check", mem.cookie, {})).json()).toEqual({ result: "key_needs_reentry" });
    expect(gateway.stats().calls).toBe(0);
    const put = await call("PUT", "", mem.cookie, { token: TOKEN1, model: "m1" });
    expect((await put.json()).key).toMatchObject({ state: "set", authHeader: "x-api-key" });
  });
});

describe("073 AC-16 không lộ qua log (HTTP)", () => {
  it("chuỗi thao tác của member: đúng các dòng KEY_SAVED/KEY_DELETED/CHECK … key=user; không bí mật; console.error rỗng", async () => {
    expect((await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ })).status).toBe(200);
    const mem = await member();
    lines.length = 0;
    const id = mem.id;
    await call("PUT", "", mem.cookie, { token: TOKEN1, model: "corp-model-x" });
    await call("PUT", "", mem.cookie, { model: "corp-model-x", authHeader: "x-api-key" });
    await call("PUT", "", mem.cookie, { token: TOKEN2, model: "corp-model-x" });
    await call("PUT", "", mem.cookie, { token: "bad", model: "corp-model-x" });
    await call("PUT", "", mem.cookie, `{"token":"${TOKEN1}"`);
    gateway.setScript({ models: ["corp-model-x", "id-trong-danh-sach"], acceptToken: TOKEN2 });
    await call("POST", "/check", mem.cookie, {});
    await call("POST", "/check", mem.cookie, { token: TOKEN2 });
    await call("POST", "/check", mem.cookie, { token: TOKEN1 });
    gateway.setScript({ unreachable: "tls_untrusted" });
    await call("POST", "/check", mem.cookie, {});
    await call("POST", "/check", mem.cookie, `{"token":"${TOKEN1}"`);
    await call("DELETE", "", mem.cookie, {});
    await call("DELETE", "", mem.cookie, {});
    expect(lines.map((l) => l.replace(/ ms=\d+/, ""))).toEqual([
      `[ai-secrets] KEY_SAVED owner=user:${id} by=${id} token=replaced`,
      `[ai-secrets] KEY_SAVED owner=user:${id} by=${id} token=kept`,
      `[ai-secrets] KEY_SAVED owner=user:${id} by=${id} token=replaced`,
      `[ai-secrets] CHECK by=${id} source=saved result=ok models=2 listed=yes key=user`,
      `[ai-secrets] CHECK by=${id} source=form result=ok models=2 listed=- key=user`,
      `[ai-secrets] CHECK by=${id} source=form result=key_rejected status=401 models=0 listed=- key=user`,
      `[ai-secrets] CHECK by=${id} source=saved result=unreachable reason=tls_untrusted models=0 listed=- cause=none key=user`,
      `[ai-secrets] KEY_DELETED owner=user:${id} by=${id}`,
    ]);
    const all = lines.join("\n");
    for (const s of LOG_SECRETS) expect(all).not.toContain(s);
    expect(errors).toEqual([]);
  });

  it("dòng của key của app không đổi ngoài key=app ở CHECK", async () => {
    expect((await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ })).status).toBe(200);
    lines.length = 0;
    await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" });
    await call("POST", "/api/admin/ai-settings/check", adminCookie(), {});
    await call("DELETE", "/api/admin/ai-settings/app-key", adminCookie(), {});
    expect(lines.map((l) => l.replace(/ ms=\d+/, ""))).toEqual([
      "[ai-secrets] KEY_SAVED owner=app by=1 token=replaced",
      "[ai-secrets] CHECK by=1 source=saved result=ok models=0 listed=no key=app",
      "[ai-secrets] KEY_DELETED owner=app by=1",
    ]);
  });
});

describe("073 lắp ráp ở composition root (nhánh fake, không dựng lại)", () => {
  it("route dùng kho của Deps; Deps.userAiCredentials giải đúng key của người dùng (114: chưa có key riêng → key chung của app)", async () => {
    app = createApp(deps);
    const mem = await member();
    expect((await call("PUT", "/api/admin/ai-settings/base-url", adminCookie(), { baseUrl: URL_ })).status).toBe(200);
    expect(deps.userAiCredentials.resolveForUser(mem.id, "worklog")).toEqual({ ok: false, reason: "key_not_set" });
    expect((await call("PUT", "/api/admin/ai-settings/app-key", adminCookie(), { token: APPTOKEN, model: "app-m" })).status).toBe(200);
    expect(deps.userAiCredentials.resolveForUser(mem.id, "worklog")).toMatchObject({ ok: true, credential: { token: APPTOKEN, model: "app-m" }, keySource: "app" });
    expect((await call("PUT", "", mem.cookie, { token: TOKEN1, model: "m1", authHeader: "x-api-key" })).status).toBe(200);
    expect(deps.userAiCredentials.resolveForUser(mem.id, "worklog")).toEqual({ ok: true, credential: { token: TOKEN1, baseUrl: URL_, model: "m1", authHeader: "x-api-key" }, keySource: "user" });
    expect("resolve" in deps.userAiCredentials).toBe(false); // port không có lối chọn chủ key
    expect((await call("DELETE", "", mem.cookie, {})).status).toBe(200);
    expect(deps.userAiCredentials.resolveForUser(mem.id, "worklog")).toMatchObject({ ok: true, keySource: "app" });
  });
});
