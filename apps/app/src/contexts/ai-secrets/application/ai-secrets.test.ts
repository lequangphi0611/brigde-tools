import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { AiKeyOwner, SealedSecret, StoredAiKey } from "../domain/ai-key.ts";
import type { AiSecretRepository, StoredAiBaseUrl } from "./ai-secret-repository.port.ts";
import { DeleteAppAiKey, GetAiSettings, ReadAiSecretsState, ResolveAiCredential, SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "./ai-secrets.ts";
import { MasterKeyStoreError } from "./master-key-store.port.ts";
import type { OpenResult, SealContext, SealOutcome, SecretCipher } from "./secret-cipher.port.ts";

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";

class FakeRepo implements AiSecretRepository {
  base: StoredAiBaseUrl | null = null;
  keys = new Map<string, StoredAiKey>();
  baseUrl() {
    return this.base;
  }
  saveBaseUrl(sealedUrl: SealedSecret, at: string, by: number | null) {
    this.base = { sealedUrl, updatedAt: at, updatedBy: by };
  }
  keyOf(owner: AiKeyOwner) {
    return this.keys.get(owner) ?? null;
  }
  saveKey(r: StoredAiKey) {
    this.keys.set(r.owner, r);
  }
  deleteKey(owner: AiKeyOwner) {
    return this.keys.delete(owner);
  }
}

/** Cipher giả: "niêm phong" = gắn keyId + ngữ cảnh; khoá chủ điều khiển được. */
class FakeCipher implements SecretCipher {
  keyId: string | null = "K1";
  failOnSeal: string | null = null;
  private n = 1;
  lose() {
    this.keyId = null;
  }
  seal(plain: string, ctx: SealContext): SealOutcome {
    if (this.failOnSeal) throw new MasterKeyStoreError(this.failOnSeal);
    const created = this.keyId === null;
    if (created) this.keyId = `K${++this.n}`;
    return { sealed: `v1:${this.keyId}:${ctx.field}:${ctx.owner}:${plain}`, masterKey: { key: { keyId: this.keyId as string, bytes: new Uint8Array(32) }, created, setAside: false } };
  }
  open(sealed: SealedSecret, ctx: SealContext): OpenResult {
    const [, id, field, owner, ...rest] = sealed.split(":");
    if (this.keyId === null) return { ok: false, reason: "master_key_missing" };
    if (id !== this.keyId) return { ok: false, reason: "master_key_mismatch" };
    if (field !== ctx.field || owner !== ctx.owner) return { ok: false, reason: "unreadable" };
    return { ok: true, plain: rest.join(":") };
  }
}

describe("067 ai-secrets use cases", () => {
  let repo: FakeRepo;
  let cipher: FakeCipher;
  let clock: ControllableClock;
  let lines: string[];
  let deps: AiSecretsDeps;
  let get: GetAiSettings;
  let saveUrl: SaveAiBaseUrl;
  let saveKey: SaveAppAiKey;
  let del: DeleteAppAiKey;
  let resolver: ResolveAiCredential;

  beforeEach(() => {
    repo = new FakeRepo();
    cipher = new FakeCipher();
    clock = new ControllableClock();
    lines = [];
    deps = { repository: repo, cipher, clock, log: (l) => lines.push(l) };
    get = new GetAiSettings(deps, () => "deadbeef");
    saveUrl = new SaveAiBaseUrl(deps);
    saveKey = new SaveAppAiKey(deps);
    del = new DeleteAppAiKey(deps);
    resolver = new ResolveAiCredential(deps);
  });

  it("chưa cấu hình: not_set cả hai", () => {
    expect(get.read()).toEqual({ baseUrl: { state: "not_set" }, appKey: { state: "not_set" } });
  });

  it("AC-2 lưu base URL: dạng che + dấu vân, không bản rõ trong bản ghi", () => {
    expect(saveUrl.save("  https://litellm.corp-test.local/ ", 7)).toEqual({ ok: true });
    expect(get.read().baseUrl).toEqual({ state: "set", masked: "https://li…al", fingerprint: "deadbeef", updatedAt: "2026-12-01T03:00:00.000Z" });
    expect(lines).toEqual(["[ai-secrets] BASE_URL_SAVED by=7"]);
  });

  it("AC-3 base URL sai: trả lý do, giữ giá trị cũ, không log", () => {
    saveUrl.save(URL_, 1);
    lines.length = 0;
    expect(saveUrl.save("http://x.example", 1)).toEqual({ ok: false, error: "invalid_base_url", reason: "not_https" });
    expect(resolver.resolve("app")).toMatchObject({ ok: false, reason: "key_not_set" });
    expect(get.read().baseUrl.state).toBe("set");
    expect(lines).toEqual([]);
  });

  it("AC-4 lưu key lần đầu: header mặc định bearer, token che", () => {
    expect(saveKey.save({ token: TOKEN, model: "corp/Fast-Alias@2" }, 3)).toEqual({ ok: true });
    expect(get.read().appKey).toEqual({ state: "set", masked: "sk-…WXYZ", model: "corp/Fast-Alias@2", authHeader: "bearer", updatedAt: "2026-12-01T03:00:00.000Z" });
    expect(lines).toEqual(["[ai-secrets] KEY_SAVED owner=app by=3 token=replaced"]);
    expect(repo.keys.get("app")?.sealedToken).not.toBe(TOKEN);
  });

  it("AC-5/6 token và model sai: không lưu", () => {
    expect(saveKey.save({ token: "short", model: "m" }, 1)).toEqual({ ok: false, error: "invalid_token" });
    expect(saveKey.save({ token: TOKEN, model: "  " }, 1)).toEqual({ ok: false, error: "invalid_model" });
    expect(get.read().appKey.state).toBe("not_set");
    expect(lines).toEqual([]);
  });

  it("AC-7 đổi model/header giữ token; thay token giữ header; createdAt giữ nguyên", () => {
    saveUrl.save(URL_, 1);
    saveKey.save({ token: TOKEN, model: "m1" }, 1);
    clock.set("2026-12-02T00:00:00Z");
    expect(saveKey.save({ model: "m2", authHeader: "x-api-key" }, 2)).toEqual({ ok: true });
    expect(get.read().appKey).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: "m2", authHeader: "x-api-key" });
    expect(lines.at(-1)).toBe("[ai-secrets] KEY_SAVED owner=app by=2 token=kept");
    expect(saveKey.save({ token: "sk-other-0123456789abcdefQRST", model: "m2" }, 2)).toEqual({ ok: true });
    expect(get.read().appKey).toMatchObject({ masked: "sk-…QRST", authHeader: "x-api-key" });
    expect(repo.keys.get("app")?.createdAt).toBe("2026-12-01T03:00:00.000Z");
    const r = resolver.resolve("app");
    expect(r).toEqual({ ok: true, credential: { token: "sk-other-0123456789abcdefQRST", baseUrl: URL_, model: "m2", authHeader: "x-api-key" } });
  });

  it("AC-8 cần token khi chưa có key hoặc cần nhập lại; không ghi", () => {
    expect(saveKey.save({ model: "m1" }, 1)).toEqual({ ok: false, error: "token_required" });
    expect(repo.keys.size).toBe(0);
    saveKey.save({ token: TOKEN, model: "m1" }, 1);
    cipher.lose();
    const before = repo.keys.get("app");
    expect(saveKey.save({ model: "m9" }, 1)).toEqual({ ok: false, error: "token_required" });
    expect(repo.keys.get("app")).toBe(before);
  });

  it("AC-9 xoá key idempotent, base URL không đổi, log chỉ khi có hàng", () => {
    saveUrl.save(URL_, 1);
    saveKey.save({ token: TOKEN, model: "m1" }, 1);
    lines.length = 0;
    expect(del.delete(5)).toEqual({ deleted: true });
    expect(del.delete(5)).toEqual({ deleted: false });
    expect(get.read()).toMatchObject({ appKey: { state: "not_set" }, baseUrl: { state: "set" } });
    expect(lines).toEqual(["[ai-secrets] KEY_DELETED owner=app by=5"]);
  });

  it("AC-12 mất khoá chủ: cần nhập lại, vẫn hiện dạng che của key; lưu key tạo khoá mới, base URL vẫn cần nhập lại", () => {
    saveUrl.save(URL_, 1);
    saveKey.save({ token: TOKEN, model: "m1" }, 1);
    cipher.lose();
    expect(get.read()).toMatchObject({ baseUrl: { state: "needs_reentry" }, appKey: { state: "needs_reentry", masked: "sk-…WXYZ", model: "m1", authHeader: "bearer" } });
    expect(resolver.resolve("app")).toEqual({ ok: false, reason: "key_needs_reentry" });
    lines.length = 0;
    expect(saveKey.save({ token: TOKEN, model: "m1" }, 1)).toEqual({ ok: true });
    expect(lines).toEqual(["[ai-secrets] MASTER_KEY_CREATED keyId=K2", "[ai-secrets] KEY_SAVED owner=app by=1 token=replaced"]);
    expect(get.read()).toMatchObject({ baseUrl: { state: "needs_reentry" }, appKey: { state: "set" } });
    expect(resolver.resolve("app")).toEqual({ ok: false, reason: "base_url_needs_reentry" });
    saveUrl.save(URL_, 1);
    expect(resolver.resolve("app").ok).toBe(true);
  });

  it("AC-16 resolve: key_not_set, base_url_not_set, ok", () => {
    expect(resolver.resolve("app")).toEqual({ ok: false, reason: "key_not_set" });
    saveKey.save({ token: TOKEN, model: "m" }, 1);
    expect(resolver.resolve("app")).toEqual({ ok: false, reason: "base_url_not_set" });
    saveUrl.save(URL_, 1);
    expect(resolver.resolve("app")).toEqual({ ok: true, credential: { token: TOKEN, baseUrl: URL_, model: "m", authHeader: "bearer" } });
  });

  it("lỗi ghi khoá chủ: secret_store_unavailable, không ghi DB, log chỉ mã", () => {
    cipher.failOnSeal = "EACCES";
    expect(saveUrl.save(URL_, 1)).toEqual({ ok: false, error: "secret_store_unavailable" });
    expect(saveKey.save({ token: TOKEN, model: "m" }, 1)).toEqual({ ok: false, error: "secret_store_unavailable" });
    expect(repo.base).toBeNull();
    expect(repo.keys.size).toBe(0);
    expect(lines).toEqual(["[ai-secrets] FAIL reason=secret_store_unavailable code=EACCES", "[ai-secrets] FAIL reason=secret_store_unavailable code=EACCES"]);
  });

  it("AC-17 STATE lúc khởi động + NEEDS_REENTRY; không dòng nào chứa bí mật", () => {
    new ReadAiSecretsState(deps).run();
    saveUrl.save(URL_, 1);
    saveKey.save({ token: TOKEN, model: "model-bí-mật" }, 1);
    del.delete(1);
    saveKey.save({ token: TOKEN, model: "model-bí-mật" }, 1);
    saveKey.save({ token: "bad", model: "m" }, 1);
    cipher.lose();
    new ReadAiSecretsState(deps).run();
    expect(lines).toContain("[ai-secrets] STATE baseUrl=not_set appKey=not_set");
    expect(lines.slice(-3)).toEqual(["[ai-secrets] STATE baseUrl=needs_reentry appKey=needs_reentry", "[ai-secrets] NEEDS_REENTRY field=base_url owner=app reason=master_key_missing", "[ai-secrets] NEEDS_REENTRY field=token owner=app reason=master_key_missing"]);
    const all = lines.join("\n");
    for (const secret of [TOKEN, "0123456789abcdef", "WXYZ", URL_, "litellm", "model-bí-mật", "deadbeef"]) expect(all).not.toContain(secret);
  });
});
