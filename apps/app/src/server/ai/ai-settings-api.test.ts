import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DeleteAppAiKey, GetAiSettings, ResolveAiCredential, SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "../../contexts/ai-secrets/application/ai-secrets.ts";
import { AiProviderSetting } from "../../contexts/ai-secrets/application/ai-provider-setting.ts";
import { CheckAiConnection } from "../../contexts/ai-secrets/application/check-ai-connection.ts";
import { MasterKeyStoreError, type MasterKeyStore } from "../../contexts/ai-secrets/application/master-key-store.port.ts";
import { AesGcmSecretCipher } from "../../contexts/ai-secrets/infrastructure/aes-gcm-secret-cipher.ts";
import { baseUrlFingerprint } from "../../contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { FakeAiGateway } from "../../contexts/ai-secrets/infrastructure/fake-ai-gateway.ts";
import { InMemoryMasterKeyStore } from "../../contexts/ai-secrets/infrastructure/in-memory-master-key-store.ts";
import { SqliteAiSecretRepository } from "../../contexts/ai-secrets/infrastructure/sqlite-ai-secret-repository.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const BASE = "/api/admin/ai-settings";
const SECRETS = [TOKEN, "0123456789abcdef", "WXYZ", URL_, "litellm.corp-test.local", "corp-model-x"];

let deps: Deps;
let lines: string[];
let app: ReturnType<typeof createApp>;
let masterKeys: MasterKeyStore;
let errors: unknown[][];
let gateway: FakeAiGateway;

function wire(keys: MasterKeyStore): void {
  masterKeys = keys;
  gateway = new FakeAiGateway();
  const sealDeps: AiSecretsDeps = { repository: new SqliteAiSecretRepository(deps.storage), cipher: new AesGcmSecretCipher(keys), clock: deps.clock, log: (l) => lines.push(l) };
  app = createApp({
    ...deps,
    aiSettings: {
      getSettings: new GetAiSettings(sealDeps, baseUrlFingerprint),
      saveBaseUrl: new SaveAiBaseUrl(sealDeps),
      saveAppKey: new SaveAppAiKey(sealDeps),
      deleteAppKey: new DeleteAppAiKey(sealDeps, new AiProviderSetting(deps.settings)),
      checkConnection: new CheckAiConnection({ ...sealDeps, credentials: new ResolveAiCredential(sealDeps), gateway }),
    },
  });
}
const cookie = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const call = (method: string, path: string, body?: unknown) =>
  app.request(`${BASE}${path}`, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie: cookie() }, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });

beforeEach(() => {
  deps = buildDeps("fake");
  lines = [];
  errors = [];
  wire(new InMemoryMasterKeyStore()); // createApp tự in cảnh báo serveStatic (thiếu web/dist) nên chặn console.error SAU khi dựng
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a));
});
afterEach(() => vi.restoreAllMocks());

describe("067 AC-11 body hỏng", () => {
  it("JSON cụt chứa token, mảng, authHeader lạ, trường thừa, sai kiểu → 400 invalid_input, không lộ, không console.error", async () => {
    const bodies: unknown[] = [`{"token":"${TOKEN}"`, "[]", "null", { token: TOKEN, model: "m", authHeader: "basic" }, { token: TOKEN, model: "m", extra: 1 }, { token: 5, model: "m" }, { token: TOKEN }];
    for (const body of bodies) {
      const res = await call("PUT", "/app-key", body);
      expect(res.status).toBe(400);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ error: "invalid_input" });
      expect(res.headers.get("cache-control")).toContain("no-store");
      for (const s of SECRETS) expect(text).not.toContain(s);
    }
    const res = await call("PUT", "/base-url", { baseUrl: 1 });
    expect(res.status).toBe(400);
    expect(errors).toEqual([]);
    expect(lines).toEqual([]);
  });
});

describe("067 AC-17 log qua HTTP", () => {
  it("chuỗi thao tác: đúng dòng [ai-secrets] với by=<userId>, không bí mật; console.error rỗng", async () => {
    const steps: Array<[string, string, unknown]> = [
      ["PUT", "/base-url", { baseUrl: URL_ }],
      ["PUT", "/app-key", { token: TOKEN, model: "corp-model-x" }],
      ["PUT", "/app-key", { token: "sk-other-0123456789abcdefQRST", model: "corp-model-x" }],
      ["PUT", "/app-key", { model: "corp-model-x", authHeader: "x-api-key" }],
      ["PUT", "/app-key", { token: "bad", model: "corp-model-x" }],
      ["PUT", "/app-key", `{"token":"${TOKEN}"`],
      ["PUT", "/base-url", { baseUrl: "http://litellm.corp-test.local" }],
      ["DELETE", "/app-key", {}],
      ["DELETE", "/app-key", {}],
    ];
    for (const [m, p, b] of steps) await call(m, p, b);
    (masterKeys as InMemoryMasterKeyStore).lose();
    expect((await call("GET", "")).status).toBe(200);
    expect(lines).toEqual([
      "[ai-secrets] MASTER_KEY_CREATED keyId=" + /keyId=([0-9a-f]{8})/.exec(lines[0] ?? "")?.[1],
      "[ai-secrets] BASE_URL_SAVED by=1",
      "[ai-secrets] KEY_SAVED owner=app by=1 token=replaced",
      "[ai-secrets] KEY_SAVED owner=app by=1 token=replaced",
      "[ai-secrets] KEY_SAVED owner=app by=1 token=kept",
      "[ai-secrets] KEY_DELETED owner=app by=1",
    ]);
    const all = lines.join("\n");
    for (const s of SECRETS) expect(all).not.toContain(s);
    expect(JSON.stringify(errors)).not.toContain("sk-");
    expect(errors).toEqual([]);
  });
});

describe("067 D-6 route", () => {
  it("GET/PUT/DELETE có Cache-Control: no-store và trả dạng che", async () => {
    for (const [m, p, b] of [["GET", "", undefined], ["PUT", "/base-url", { baseUrl: URL_ }], ["PUT", "/app-key", { token: TOKEN, model: "m" }], ["DELETE", "/app-key", {}]] as const) {
      const res = await call(m, p, b);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");
      const text = await res.text();
      for (const s of [TOKEN, "0123456789abcdef", URL_, "litellm.corp-test.local"]) expect(text).not.toContain(s);
    }
  });

  it("lỗi ghi khoá chủ → 500 secret_store_unavailable, không ghi DB, không lộ", async () => {
    vi.restoreAllMocks();
    wire({ read: () => ({ ok: false, reason: "missing" }), ensure: () => { throw new MasterKeyStoreError("EACCES"); } });
    for (const [p, b] of [["/base-url", { baseUrl: URL_ }], ["/app-key", { token: TOKEN, model: "m" }]] as const) {
      const res = await call("PUT", p, b);
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: "secret_store_unavailable" });
    }
    expect(deps.storage.raw.prepare("SELECT (SELECT count(*) FROM ai_key) + (SELECT count(*) FROM ai_base_url) AS n").get()).toEqual({ n: 0 });
    expect(lines).toEqual(["[ai-secrets] FAIL reason=secret_store_unavailable code=EACCES", "[ai-secrets] FAIL reason=secret_store_unavailable code=EACCES"]);
  });

  it("không phiên → 401, thiếu content-type JSON → 415", async () => {
    expect((await app.request(BASE)).status).toBe(401);
    const res = await app.request(`${BASE}/base-url`, { method: "PUT", headers: { cookie: cookie(), "content-type": "text/plain" }, body: URL_ });
    expect(res.status).toBe(415);
  });
});

describe("068 AC-16 hợp đồng HTTP của POST …/check", () => {
  const TOKEN2 = "sk-other-0123456789abcdefQRST";
  const MODEL = "corp/Fast-Alias@2";

  it("body sai → 400 invalid_input; token xấu → 400 invalid_token; không gọi gateway, no-store, không lộ, không 500", async () => {
    await call("PUT", "/base-url", { baseUrl: URL_ });
    await call("PUT", "/app-key", { token: TOKEN, model: MODEL });
    const invalid: unknown[] = [`{"token":"${TOKEN}"`, "[]", "null", "{}x", { token: TOKEN, extra: 1 }, { authHeader: "basic" }, { token: 5 }, { authHeader: null }];
    for (const body of invalid) {
      const res = await call("POST", "/check", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.headers.get("cache-control")).toContain("no-store");
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ error: "invalid_input" });
      for (const s of SECRETS) expect(text).not.toContain(s);
    }
    const evil = await call("POST", "/check", { token: "sk-abc\r\nX-Evil: 1" });
    expect(evil.status).toBe(400);
    expect(evil.headers.get("cache-control")).toContain("no-store");
    const evilText = await evil.text();
    expect(JSON.parse(evilText)).toEqual({ error: "invalid_token" });
    expect(evilText).not.toContain("X-Evil");
    expect(gateway.stats().calls).toBe(0);
    expect(errors).toEqual([]);
  });

  it("vắng token → key đã lưu (modelListed); có token → form, không lưu, dùng kiểu header gửi lên", async () => {
    await call("PUT", "/base-url", { baseUrl: URL_ });
    await call("PUT", "/app-key", { token: TOKEN, model: MODEL });
    const before = await (await call("GET", "")).json();
    gateway.setScript({ models: [MODEL], acceptToken: TOKEN });

    const saved = await call("POST", "/check", {});
    expect(saved.status).toBe(200);
    expect(saved.headers.get("cache-control")).toContain("no-store");
    const savedText = await saved.text();
    expect(JSON.parse(savedText)).toEqual({ result: "ok", source: "saved", models: [MODEL], truncated: false, modelListed: true });
    expect(gateway.stats()).toEqual({ calls: 1, lastAuthHeader: "bearer" });

    const form = await call("POST", "/check", { token: TOKEN, authHeader: "x-api-key" });
    expect(form.status).toBe(200);
    const formJson = await form.json();
    expect(formJson).toEqual({ result: "ok", source: "form", models: [MODEL], truncated: false });
    expect(gateway.stats()).toEqual({ calls: 2, lastAuthHeader: "x-api-key" });

    const rejected = await call("POST", "/check", { token: TOKEN2 });
    expect(await rejected.json()).toEqual({ result: "key_rejected", status: 401 });
    expect(await (await call("GET", "")).json()).toEqual(before);
    for (const s of [...SECRETS, TOKEN2, "QRST"]) expect(savedText).not.toContain(s);
  });

  it("tiền kiểm không đạt → 200 với mã, không gọi gateway", async () => {
    expect(await (await call("POST", "/check", {})).json()).toEqual({ result: "base_url_not_set" });
    await call("PUT", "/base-url", { baseUrl: URL_ });
    expect(await (await call("POST", "/check", {})).json()).toEqual({ result: "key_not_set" });
    expect(gateway.stats().calls).toBe(0);
  });

  it("truyền AbortSignal của request tới gateway", async () => {
    await call("PUT", "/base-url", { baseUrl: URL_ });
    await call("PUT", "/app-key", { token: TOKEN, model: MODEL });
    const seen: Array<AbortSignal | undefined> = [];
    const original = gateway.list.bind(gateway);
    vi.spyOn(gateway, "list").mockImplementation((target, opts) => {
      seen.push(opts.signal);
      return original(target, opts);
    });
    const controller = new AbortController();
    const res = await app.request(`${BASE}/check`, { method: "POST", headers: { ...JSON_HEADERS, cookie: cookie() }, body: "{}", signal: controller.signal });
    expect(res.status).toBe(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeInstanceOf(AbortSignal);
  });

  it("không phiên → 401; content-type không phải JSON → 415", async () => {
    expect((await app.request(`${BASE}/check`, { method: "POST", headers: JSON_HEADERS, body: "{}" })).status).toBe(401);
    const res = await app.request(`${BASE}/check`, { method: "POST", headers: { cookie: cookie(), "content-type": "text/plain" }, body: "{}" });
    expect(res.status).toBe(415);
    expect(gateway.stats().calls).toBe(0);
  });
});

describe("068 AC-19 không lộ qua log (HTTP)", () => {
  it("mỗi lần gọi hợp lệ đúng một dòng CHECK; 400 không sinh dòng; không bí mật, không model/id; console.error rỗng", async () => {
    await call("PUT", "/base-url", { baseUrl: URL_ });
    await call("PUT", "/app-key", { token: TOKEN, model: "corp-model-x" });
    lines.length = 0;
    gateway.setScript({ models: ["corp-model-x", "id-trong-danh-sach"], acceptToken: TOKEN });
    await call("POST", "/check", {});
    await call("POST", "/check", { token: TOKEN });
    await call("POST", "/check", { token: "sk-other-0123456789abcdefQRST" });
    gateway.setScript({ unreachable: "tls_untrusted" });
    await call("POST", "/check", {});
    await call("POST", "/check", `{"token":"${TOKEN}"`);
    await call("POST", "/check", { token: "bad" });
    expect(lines).toHaveLength(4);
    expect(lines.map((l) => l.replace(/ ms=\d+$/, ""))).toEqual([
      "[ai-secrets] CHECK by=1 source=saved result=ok models=2 listed=yes",
      "[ai-secrets] CHECK by=1 source=form result=ok models=2 listed=-",
      "[ai-secrets] CHECK by=1 source=form result=key_rejected status=401 models=0 listed=-",
      "[ai-secrets] CHECK by=1 source=saved result=unreachable reason=tls_untrusted models=0 listed=-",
    ]);
    const all = lines.join("\n");
    for (const s of [...SECRETS, "QRST", "id-trong-danh-sach"]) expect(all).not.toContain(s);
    expect(errors).toEqual([]);
  });
});
