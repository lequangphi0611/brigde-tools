import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DeleteAppAiKey, GetAiSettings, ResolveAiCredential, SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "../../contexts/ai-secrets/application/ai-secrets.ts";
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
      deleteAppKey: new DeleteAppAiKey(sealDeps),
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
