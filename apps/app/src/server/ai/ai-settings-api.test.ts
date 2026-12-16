import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DeleteAppAiKey, GetAiSettings, ResolveAiCredential, SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "../../contexts/ai-secrets/application/ai-secrets.ts";
import { GetAiProvider, SelectAiProvider } from "../../contexts/ai-secrets/application/ai-provider.ts";
import { AiProviderSetting } from "../../contexts/ai-secrets/application/ai-provider-setting.ts";
import { CheckAiConnection } from "../../contexts/ai-secrets/application/check-ai-connection.ts";
import { GetSharedKeyScope, SetSharedKeyScope, SharedKeyScopeSetting } from "../../contexts/ai-secrets/application/shared-key-scope.ts";
import { SHARED_KEY_FEATURES } from "../tool-catalog.ts";
import { SHARED_KEY_SCOPE_MAX_BODY_BYTES } from "./ai-settings-api.ts";
import { MasterKeyStoreError, type MasterKeyStore } from "../../shared/ports/master-key-store.port.ts";
import { AesGcmSecretCipher } from "../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { baseUrlFingerprint } from "../../contexts/ai-secrets/infrastructure/base-url-fingerprint.ts";
import { FakeAiGateway } from "../../contexts/ai-secrets/infrastructure/fake-ai-gateway.ts";
import { InMemoryMasterKeyStore } from "../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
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
  const provider = new AiProviderSetting(deps.settings);
  const scope = new SharedKeyScopeSetting(deps.settings, SHARED_KEY_FEATURES);
  app = createApp({
    ...deps,
    aiSettings: {
      getSettings: new GetAiSettings(sealDeps, baseUrlFingerprint),
      saveBaseUrl: new SaveAiBaseUrl(sealDeps),
      saveAppKey: new SaveAppAiKey(sealDeps),
      deleteAppKey: new DeleteAppAiKey(sealDeps, provider),
      getProvider: new GetAiProvider(sealDeps, provider),
      selectProvider: new SelectAiProvider(sealDeps, provider),
      checkConnection: new CheckAiConnection({ ...sealDeps, credentials: new ResolveAiCredential(sealDeps), gateway }),
      getSharedKeyScope: new GetSharedKeyScope(scope),
      setSharedKeyScope: new SetSharedKeyScope(sealDeps, scope),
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
    expect(lines.map((l) => l.replace(/ ms=\d+/, ""))).toEqual([
      "[ai-secrets] CHECK by=1 source=saved result=ok models=2 listed=yes key=app",
      "[ai-secrets] CHECK by=1 source=form result=ok models=2 listed=- key=app",
      "[ai-secrets] CHECK by=1 source=form result=key_rejected status=401 models=0 listed=- key=app",
      "[ai-secrets] CHECK by=1 source=saved result=unreachable reason=tls_untrusted models=0 listed=- cause=none key=app", // 072 D-7: cause nối cuối (fake: none); 073: key=app sau cùng
    ]);
    const all = lines.join("\n");
    for (const s of [...SECRETS, "QRST", "id-trong-danh-sach"]) expect(all).not.toContain(s);
    expect(errors).toEqual([]);
  });
});

describe("071 GET|PUT /api/admin/ai-settings/provider, 409 khi xoá key", () => {
  const fullConfig = async () => {
    expect((await call("PUT", "/base-url", { baseUrl: URL_ })).status).toBe(200);
    expect((await call("PUT", "/app-key", { token: TOKEN, model: "corp-model-x" })).status).toBe(200);
    lines.length = 0;
  };
  const readProvider = async () => (await (await call("GET", "/provider")).json()) as { provider: string; api: unknown };
  async function memberCookie(username: string): Promise<string> {
    const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    await post("/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
    const { token } = (await (await post("/sessions", { username })).json()) as { token: string };
    return `${deps.identity.cookieName}=${token}`;
  }

  it("AC-14 GET: setting vắng / lạ → claude-cli; api available theo kho; GET /api/admin/ai-settings giữ nguyên dạng { baseUrl, appKey }", async () => {
    let res = await call("GET", "/provider");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ provider: "claude-cli", api: { available: false, reason: "base_url_not_set" } });
    deps.settings.set("ai.provider", "agent-sdk");
    expect(await readProvider()).toEqual({ provider: "claude-cli", api: { available: false, reason: "base_url_not_set" } });
    await fullConfig();
    expect(await readProvider()).toEqual({ provider: "claude-cli", api: { available: true } });
    res = await call("GET", "");
    expect(Object.keys((await res.json()) as object).sort()).toEqual(["appKey", "baseUrl"]);
  });

  it("AC-4 PUT anthropic-api bị từ chối theo thứ tự base URL rồi key; provider giữ claude-cli; log PROVIDER_REJECTED không lộ", async () => {
    const expectRejected = async (reason: string) => {
      const res = await call("PUT", "/provider", { provider: "anthropic-api" });
      expect(res.status).toBe(409);
      expect(res.headers.get("cache-control")).toContain("no-store");
      expect(await res.json()).toEqual({ error: "provider_unavailable", reason });
      expect((await readProvider()).provider).toBe("claude-cli");
    };
    await expectRejected("base_url_not_set");
    await call("PUT", "/base-url", { baseUrl: URL_ });
    await expectRejected("key_not_set");
    await call("PUT", "/app-key", { token: TOKEN, model: "corp-model-x" });
    (masterKeys as InMemoryMasterKeyStore).lose();
    lines.length = 0;
    await expectRejected("base_url_needs_reentry");
    expect(lines).toEqual(["[ai-secrets] PROVIDER_REJECTED by=1 reason=base_url_needs_reentry"]);
    for (const s of SECRETS) expect(lines.join("\n")).not.toContain(s);
  });

  it("AC-4 PUT claude-cli luôn 200 kể cả kho trống; chọn API khi đủ cấu hình → 200 view; chọn lại → 200; log PROVIDER_SET", async () => {
    let res = await call("PUT", "/provider", { provider: "claude-cli" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ provider: "claude-cli", api: { available: false, reason: "base_url_not_set" } });
    await fullConfig();
    res = await call("PUT", "/provider", { provider: "anthropic-api" });
    expect([res.status, await res.json()]).toEqual([200, { provider: "anthropic-api", api: { available: true } }]);
    res = await call("PUT", "/provider", { provider: "anthropic-api" });
    expect(res.status).toBe(200);
    expect(await readProvider()).toEqual({ provider: "anthropic-api", api: { available: true } });
    expect(lines).toEqual(["[ai-secrets] PROVIDER_SET by=1 provider=anthropic-api", "[ai-secrets] PROVIDER_SET by=1 provider=anthropic-api"]);
    const text = JSON.stringify(await readProvider());
    for (const s of SECRETS) expect(text).not.toContain(s);
  });

  it("AC-4 body sai (thiếu provider, giá trị lạ, trường thừa, không JSON) → 400 invalid_input, không ghi, không console.error", async () => {
    for (const body of [{}, { provider: "agent-sdk" }, { provider: "claude-cli", extra: 1 }, "{not json", "null", "[]", { provider: 1 }]) {
      const res = await call("PUT", "/provider", body);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
      expect(res.headers.get("cache-control")).toContain("no-store");
    }
    expect(deps.settings.get("ai.provider")).toBeNull();
    expect(lines).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("AC-4 member gọi GET/PUT → 403; không phiên → 401; thiếu Content-Type → 415", async () => {
    const member = await memberCookie("m1");
    for (const method of ["GET", "PUT"]) {
      const res = await app.request(`${BASE}/provider`, { method, headers: { ...(method === "PUT" ? JSON_HEADERS : {}), cookie: member }, ...(method === "PUT" ? { body: JSON.stringify({ provider: "claude-cli" }) } : {}) });
      expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    }
    expect((await app.request(`${BASE}/provider`)).status).toBe(401);
    expect((await app.request(`${BASE}/provider`, { method: "PUT", headers: { cookie: cookie() }, body: JSON.stringify({ provider: "claude-cli" }) })).status).toBe(415);
    expect(deps.settings.get("ai.provider")).toBeNull();
  });

  it("AC-10 DELETE …/app-key khi provider anthropic-api → 409 provider_in_use, no-store, key giữ nguyên, log; về claude-cli thì xoá được", async () => {
    await fullConfig();
    await call("PUT", "/provider", { provider: "anthropic-api" });
    lines.length = 0;
    let res = await call("DELETE", "/app-key", {});
    expect(res.status).toBe(409);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ error: "provider_in_use" });
    expect(((await (await call("GET", "")).json()) as { appKey: { state: string } }).appKey.state).toBe("set");
    expect(lines).toEqual(["[ai-secrets] KEY_DELETE_REJECTED owner=app by=1 reason=provider_in_use"]);
    await call("PUT", "/provider", { provider: "claude-cli" });
    res = await call("DELETE", "/app-key", {});
    expect(res.status).toBe(200);
    expect(((await res.json()) as { appKey: { state: string } }).appKey.state).toBe("not_set");
  });
});

describe("115 AC-7 GET|PUT /api/admin/ai-settings/shared-key-scope", () => {
  const SCOPE = "/shared-key-scope";
  // (116) Danh mục có thêm `member-translate`, bật mặc định và không đổi khi tắt/bật worklog.
  const ON = { features: [{ feature: "worklog", shared: true }, { feature: "member-translate", shared: true }] };
  const OFF = { features: [{ feature: "worklog", shared: false }, { feature: "member-translate", shared: true }] };
  const reply = async (res: Response) => [res.status, await res.json()] as const;
  async function memberCookie(username: string): Promise<string> {
    const post = (path: string, body: unknown) => app.request(`/__test__/identity${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    await post("/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
    const { token } = (await (await post("/sessions", { username })).json()) as { token: string };
    return `${deps.identity.cookieName}=${token}`;
  }

  it("GET mặc định: mọi tính năng bật; no-store; không log", async () => {
    const res = await call("GET", SCOPE);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await reply(res)).toEqual([200, ON]);
    expect(lines).toEqual([]);
  });

  it("PUT tắt rồi bật: 200 cùng dạng GET, no-store, setting + dòng SHARED_SCOPE_SET; cùng giá trị hai lần → body như nhau", async () => {
    const first = await call("PUT", SCOPE, { feature: "worklog", shared: false });
    expect(first.headers.get("cache-control")).toContain("no-store");
    expect(await reply(first)).toEqual([200, OFF]);
    expect(await reply(await call("PUT", SCOPE, { feature: "worklog", shared: false }))).toEqual([200, OFF]);
    expect(deps.settings.get("ai.sharedKeyOff.worklog")).toBe("off");
    expect(await reply(await call("GET", SCOPE))).toEqual([200, OFF]);
    expect(await reply(await call("PUT", SCOPE, { feature: "worklog", shared: true }))).toEqual([200, ON]);
    expect(deps.settings.get("ai.sharedKeyOff.worklog")).toBeNull();
    expect(lines).toEqual([
      "[ai-secrets] SHARED_SCOPE_SET by=1 feature=worklog shared=off",
      "[ai-secrets] SHARED_SCOPE_SET by=1 feature=worklog shared=off",
      "[ai-secrets] SHARED_SCOPE_SET by=1 feature=worklog shared=on",
    ]);
  });

  it("116 AC-14: tắt member-translate độc lập với worklog; setting ai.sharedKeyOff.member-translate + dòng SHARED_SCOPE_SET", async () => {
    const off = { features: [{ feature: "worklog", shared: true }, { feature: "member-translate", shared: false }] };
    expect(await reply(await call("PUT", SCOPE, { feature: "member-translate", shared: false }))).toEqual([200, off]);
    expect(deps.settings.get("ai.sharedKeyOff.member-translate")).toBe("off");
    expect(deps.settings.get("ai.sharedKeyOff.worklog")).toBeNull();
    expect(await reply(await call("GET", SCOPE))).toEqual([200, off]);
    expect(lines).toEqual(["[ai-secrets] SHARED_SCOPE_SET by=1 feature=member-translate shared=off"]);
  });

  it("thân sai → 400 invalid_input; mã ngoài danh mục → 400 unknown_feature; không ghi, không log, không console.error", async () => {
    for (const body of [{}, { feature: "worklog" }, { shared: false }, { feature: "worklog", shared: "no" }, { feature: "worklog", shared: false, extra: 1 }, { feature: 1, shared: false }, "{not json", "null", "[]"]) {
      const res = await call("PUT", SCOPE, body);
      expect(res.headers.get("cache-control")).toContain("no-store");
      expect(await reply(res), JSON.stringify(body)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await reply(await call("PUT", SCOPE, { feature: "translate-all", shared: false }))).toEqual([400, { error: "unknown_feature" }]);
    expect(await reply(await call("GET", SCOPE))).toEqual([200, ON]);
    expect(deps.settings.get("ai.sharedKeyOff.translate-all")).toBeNull();
    expect(lines).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("thân quá SHARED_KEY_SCOPE_MAX_BODY_BYTES → 400 invalid_input, không ghi", async () => {
    const body = `{"feature":"worklog","shared":false}${" ".repeat(SHARED_KEY_SCOPE_MAX_BODY_BYTES)}`;
    expect(await reply(await call("PUT", SCOPE, body))).toEqual([400, { error: "invalid_input" }]);
    expect(deps.settings.get("ai.sharedKeyOff.worklog")).toBeNull();
  });

  it("member → 403; không phiên → 401; thiếu Content-Type → 415; GET /api/admin/ai-settings không có trường phạm vi", async () => {
    const member = await memberCookie("m115");
    for (const method of ["GET", "PUT"]) {
      const res = await app.request(`${BASE}${SCOPE}`, { method, headers: { ...(method === "PUT" ? JSON_HEADERS : {}), cookie: member }, ...(method === "PUT" ? { body: JSON.stringify({ feature: "worklog", shared: false }) } : {}) });
      expect(await reply(res)).toEqual([403, { error: "forbidden" }]);
      expect((await app.request(`${BASE}${SCOPE}`, { method, ...(method === "PUT" ? { headers: JSON_HEADERS, body: "{}" } : {}) })).status).toBe(401);
    }
    expect((await app.request(`${BASE}${SCOPE}`, { method: "PUT", headers: { cookie: cookie() }, body: JSON.stringify({ feature: "worklog", shared: false }) })).status).toBe(415);
    expect(deps.settings.get("ai.sharedKeyOff.worklog")).toBeNull();
    await call("PUT", SCOPE, { feature: "worklog", shared: false });
    expect(Object.keys((await (await call("GET", "")).json()) as object).sort()).toEqual(["appKey", "baseUrl"]);
  });
});
