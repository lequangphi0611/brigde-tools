import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { DeleteAppAiKey, DeleteUserAiKey, GetAiKeyInUse, GetAiSettings, GetUserAiKey, ReadAiSecretsState, ResolveAiCredential, ResolveUserAiCredential, SaveAiBaseUrl, SaveAppAiKey, SaveUserAiKey, type AiSecretsDeps } from "./ai-secrets.ts";
import type { UserAiCredentialSource } from "./user-ai-credential-source.port.ts";
import { AiProviderSetting } from "./ai-provider-setting.ts";
import { SelectAiProvider } from "./ai-provider.ts";
import { aiKeyInUseOf } from "../domain/secret-state.ts";
import { FakeCipher, FakeRepo, FakeSettings } from "./testing/fake-secret-store.ts";
import { SharedKeyScopeSetting } from "./shared-key-scope.ts";

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";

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
    del = new DeleteAppAiKey(deps, new AiProviderSetting(new FakeSettings()));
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
    expect(del.delete(5)).toEqual({ ok: true, deleted: true });
    expect(del.delete(5)).toEqual({ ok: true, deleted: false });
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

describe("073 key AI cá nhân theo chủ user:<id>", () => {
  const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
  const TOKEN2 = "sk-user2-0123456789abcdefQRST";
  const APPTOKEN = "sk-app-0123456789abcdefAAAA";
  let repo: FakeRepo;
  let cipher: FakeCipher;
  let clock: ControllableClock;
  let lines: string[];
  let deps: AiSecretsDeps;
  let getUser: GetUserAiKey;
  let saveUser: SaveUserAiKey;
  let delUser: DeleteUserAiKey;
  let saveApp: SaveAppAiKey;
  let saveUrl: SaveAiBaseUrl;
  let users: UserAiCredentialSource;
  let settings: FakeSettings;

  beforeEach(() => {
    repo = new FakeRepo();
    cipher = new FakeCipher();
    clock = new ControllableClock();
    lines = [];
    deps = { repository: repo, cipher, clock, log: (l) => lines.push(l) };
    getUser = new GetUserAiKey(deps);
    saveUser = new SaveUserAiKey(deps);
    delUser = new DeleteUserAiKey(deps);
    saveApp = new SaveAppAiKey(deps);
    saveUrl = new SaveAiBaseUrl(deps);
    settings = new FakeSettings();
    users = new ResolveUserAiCredential(deps, new SharedKeyScopeSetting(settings, ["worklog"]));
  });

  it("AC-1 chưa có gì: key not_set, appBaseUrl chỉ trạng thái", () => {
    expect(getUser.read(7)).toEqual({ key: { state: "not_set" }, appBaseUrl: "not_set" });
    saveUrl.save(URL_, 1);
    expect(getUser.read(7)).toEqual({ key: { state: "not_set" }, appBaseUrl: "set" });
    expect(JSON.stringify(getUser.read(7))).not.toMatch(/litellm|corp-test|deadbeef/);
  });

  it("AC-2 lưu lần đầu (không cần base URL): bản ghi user:7, by=7, key của app không đổi", () => {
    expect(saveUser.save(7, { token: TOKEN1, model: "corp/Fast-Alias@2" })).toEqual({ ok: true });
    expect(getUser.read(7)).toEqual({
      key: { state: "set", masked: "sk-…WXYZ", model: "corp/Fast-Alias@2", authHeader: "bearer", updatedAt: "2026-12-01T03:00:00.000Z" },
      appBaseUrl: "not_set",
    });
    expect(repo.keys.get("user:7")).toMatchObject({ owner: "user:7", updatedBy: 7 });
    expect(repo.keys.has("app")).toBe(false);
    expect(new GetAiSettings(deps, () => "x").read().appKey).toEqual({ state: "not_set" });
    expect(lines).toEqual(["[ai-secrets] KEY_SAVED owner=user:7 by=7 token=replaced"]);
  });

  it("AC-3/AC-4 cùng thứ tự kiểm như key của app: invalid_token → invalid_model → token_required", () => {
    expect(saveUser.save(7, { token: "sk-abc\r\nX-Evil: 1", model: "   " })).toEqual({ ok: false, error: "invalid_token" });
    expect(saveUser.save(7, { token: TOKEN1, model: "   " })).toEqual({ ok: false, error: "invalid_model" });
    expect(saveUser.save(7, { model: "m1" })).toEqual({ ok: false, error: "token_required" });
    expect(repo.keys.size).toBe(0);
    expect(lines).toEqual([]);
  });

  it("AC-4 đổi model + header giữ token; thay token giữ header; header lấy từ key của CHÍNH chủ đó", () => {
    saveApp.save({ token: APPTOKEN, model: "app-m", authHeader: "x-api-key" }, 1);
    expect(saveUser.save(7, { token: TOKEN1, model: "m1" })).toEqual({ ok: true });
    expect(getUser.read(7).key).toMatchObject({ authHeader: "bearer" }); // không lấy x-api-key của app
    clock.set("2026-12-02T00:00:00Z");
    expect(saveUser.save(7, { model: "m2", authHeader: "x-api-key" })).toEqual({ ok: true });
    expect(getUser.read(7).key).toMatchObject({ state: "set", masked: "sk-…WXYZ", model: "m2", authHeader: "x-api-key" });
    expect(saveUser.save(7, { token: TOKEN2, model: "m2" })).toEqual({ ok: true });
    expect(getUser.read(7).key).toMatchObject({ masked: "sk-…QRST", authHeader: "x-api-key", updatedAt: "2026-12-02T00:00:00.000Z" });
    expect(repo.keys.get("user:7")?.createdAt).toBe("2026-12-01T03:00:00.000Z");
    expect(lines.slice(-3)).toEqual([
      "[ai-secrets] KEY_SAVED owner=user:7 by=7 token=replaced",
      "[ai-secrets] KEY_SAVED owner=user:7 by=7 token=kept",
      "[ai-secrets] KEY_SAVED owner=user:7 by=7 token=replaced",
    ]);
  });

  it("AC-5/AC-11 xoá idempotent, không chặn provider_in_use, key của app và người khác giữ nguyên", () => {
    saveUrl.save(URL_, 1);
    saveApp.save({ token: APPTOKEN, model: "app-m" }, 1);
    settings.set("ai.provider", "anthropic-api");
    saveUser.save(7, { token: TOKEN1, model: "m1" });
    saveUser.save(8, { token: TOKEN2, model: "m2" });
    lines.length = 0;
    expect(delUser.delete(7)).toEqual({ deleted: true });
    expect(delUser.delete(7)).toEqual({ deleted: false });
    expect(getUser.read(7)).toEqual({ key: { state: "not_set" }, appBaseUrl: "set" });
    expect(getUser.read(8).key).toMatchObject({ masked: "sk-…QRST" });
    expect(new GetAiSettings(deps, () => "x").read().appKey).toMatchObject({ state: "set", masked: "sk-…AAAA" });
    expect(lines).toEqual(["[ai-secrets] KEY_DELETED owner=user:7 by=7"]);
  });

  it("AC-10 cô lập: mỗi người chỉ thấy key của mình", () => {
    saveApp.save({ token: APPTOKEN, model: "app-m" }, 1);
    saveUser.save(8, { token: TOKEN2, model: "m2" });
    expect(getUser.read(7).key).toEqual({ state: "not_set" });
    saveUser.save(7, { token: TOKEN1, model: "m1" });
    expect(getUser.read(7).key).toMatchObject({ masked: "sk-…WXYZ" });
    expect(getUser.read(8).key).toMatchObject({ masked: "sk-…QRST" });
  });

  it("AC-12 mất khoá chủ: cần nhập lại (giữ dạng che, model, header); nhập lại token → set, header giữ", () => {
    saveUser.save(7, { token: TOKEN1, model: "m1", authHeader: "x-api-key" });
    cipher.lose();
    expect(getUser.read(7)).toEqual({
      key: { state: "needs_reentry", masked: "sk-…WXYZ", model: "m1", authHeader: "x-api-key", updatedAt: "2026-12-01T03:00:00.000Z" },
      appBaseUrl: "not_set",
    });
    expect(saveUser.save(7, { model: "m1" })).toEqual({ ok: false, error: "token_required" });
    expect(saveUser.save(7, { token: TOKEN1, model: "m1" })).toEqual({ ok: true });
    expect(getUser.read(7).key).toMatchObject({ state: "set", authHeader: "x-api-key" });
  });

  it("lỗi ghi khoá chủ → secret_store_unavailable, không ghi DB", () => {
    cipher.failOnSeal = "EACCES";
    expect(saveUser.save(7, { token: TOKEN1, model: "m1" })).toEqual({ ok: false, error: "secret_store_unavailable" });
    expect(repo.keys.size).toBe(0);
    expect(lines).toEqual(["[ai-secrets] FAIL reason=secret_store_unavailable code=EACCES"]);
  });

  it("AC-14 resolveForUser: key của đúng user + base URL của app (114, ADR-0052: chưa có key riêng → key chung của app)", () => {
    saveUrl.save(URL_, 1);
    saveApp.save({ token: APPTOKEN, model: "app-m" }, 1);
    saveUser.save(7, { token: TOKEN1, model: "m1", authHeader: "x-api-key" });
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: true, credential: { token: TOKEN1, baseUrl: URL_, model: "m1", authHeader: "x-api-key" }, keySource: "user" });
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: true, credential: { token: APPTOKEN, baseUrl: URL_, model: "app-m", authHeader: "bearer" }, keySource: "app" });
    // thay/xoá có hiệu lực ở lần gọi kế tiếp (không cache)
    saveUser.save(7, { token: TOKEN2, model: "m9" });
    expect(users.resolveForUser(7, "worklog")).toMatchObject({ ok: true, credential: { token: TOKEN2, model: "m9" }, keySource: "user" });
    delUser.delete(7);
    expect(users.resolveForUser(7, "worklog")).toMatchObject({ ok: true, credential: { token: APPTOKEN }, keySource: "app" });
    expect(() => users.resolveForUser(0, "worklog")).toThrow();
  });

  it("AC-14 resolveForUser: chưa có base URL → base_url_not_set; khoá chủ mất → key_needs_reentry; không log", () => {
    saveUser.save(7, { token: TOKEN1, model: "m1" });
    lines.length = 0;
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: false, reason: "base_url_not_set" });
    saveUrl.save(URL_, 1);
    cipher.lose();
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: false, reason: "key_needs_reentry" });
    expect(lines).toEqual(["[ai-secrets] BASE_URL_SAVED by=1"]);
  });

  it("AC-16 không dòng nào chứa bí mật, đuôi che hay model", () => {
    saveUrl.save(URL_, 1);
    saveUser.save(7, { token: TOKEN1, model: "model-bí-mật" });
    saveUser.save(7, { model: "model-bí-mật-2" });
    saveUser.save(7, { token: TOKEN2, model: "model-bí-mật-2" });
    saveUser.save(7, { token: "bad", model: "m" });
    delUser.delete(7);
    const all = lines.join("\n");
    for (const secret of [TOKEN1, TOKEN2, "0123456789abcdef", "WXYZ", "QRST", URL_, "litellm", "model-bí-mật"]) expect(all).not.toContain(secret);
  });
});

describe("114 AC-10 luật key chung trong resolveForUser; key đang dùng", () => {
  const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
  const TOKEN9 = "sk-user9-0123456789abcdefNNNN";
  const APPTOKEN = "sk-app-0123456789abcdefAAAA";
  const SECRETS = [TOKEN1, TOKEN9, APPTOKEN, "0123456789abcdef", URL_, "litellm", "app-m", "m1"];
  let repo: FakeRepo;
  let cipher: FakeCipher;
  let lines: string[];
  let deps: AiSecretsDeps;
  let users: ResolveUserAiCredential;
  let inUse: GetAiKeyInUse;
  let settings: FakeSettings;

  beforeEach(() => {
    repo = new FakeRepo();
    cipher = new FakeCipher();
    lines = [];
    deps = { repository: repo, cipher, clock: new ControllableClock(), log: (l) => lines.push(l) };
    settings = new FakeSettings();
    users = new ResolveUserAiCredential(deps, new SharedKeyScopeSetting(settings, ["worklog"]));
    inUse = new GetAiKeyInUse(deps, new SharedKeyScopeSetting(settings, ["worklog"]));
  });
  const saveUrl = () => expect(new SaveAiBaseUrl(deps).save(URL_, 1)).toEqual({ ok: true });
  const saveApp = () => expect(new SaveAppAiKey(deps).save({ token: APPTOKEN, model: "app-m" }, 1)).toEqual({ ok: true });
  const saveUser = (id: number, token: string, model: string, authHeader?: "bearer" | "x-api-key") =>
    expect(new SaveUserAiKey(deps).save(id, { token, model, ...(authHeader ? { authHeader } : {}) })).toEqual({ ok: true });

  it("key riêng → keySource user; chưa có key riêng → key app, keySource app", () => {
    saveUrl();
    saveApp();
    saveUser(7, TOKEN1, "m1", "x-api-key");
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: true, credential: { token: TOKEN1, baseUrl: URL_, model: "m1", authHeader: "x-api-key" }, keySource: "user" });
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: true, credential: { token: APPTOKEN, baseUrl: URL_, model: "app-m", authHeader: "bearer" }, keySource: "app" });
    expect(inUse.read(7)).toEqual({ source: "user" });
    expect(inUse.read(8)).toEqual({ source: "app" });
  });

  it("key app xoá → key_not_set; key app needs_reentry → key_not_set", () => {
    saveUrl();
    saveApp();
    expect(new DeleteAppAiKey(deps, new AiProviderSetting(settings)).delete(1)).toEqual({ ok: true, deleted: true });
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "key_not_set" });
    saveApp();
    cipher.lose();
    saveUrl(); // khoá chủ mới: base URL dùng được, key app cần nhập lại
    expect(new GetAiSettings(deps, () => "x").read().appKey).toMatchObject({ state: "needs_reentry" });
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "key_not_set" });
    expect(inUse.read(8)).toEqual({ source: "none", reason: "key_not_set" });
  });

  it("key riêng needs_reentry → key_needs_reentry dù key app đã lưu (không rơi)", () => {
    saveUrl();
    saveApp();
    saveUser(7, TOKEN1, "m1");
    cipher.lose();
    saveUrl();
    saveApp(); // key app nhập lại bằng khoá chủ mới; key của 7 vẫn niêm phong bằng khoá cũ
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: false, reason: "key_needs_reentry" });
    expect(users.resolveForUser(8, "worklog")).toMatchObject({ ok: true, keySource: "app" });
    expect(inUse.read(7)).toEqual({ source: "none", reason: "key_needs_reentry" });
  });

  it("base URL xét sau khi chọn key; lý do key thắng", () => {
    saveApp();
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "base_url_not_set" });
    saveUser(7, TOKEN1, "m1");
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: false, reason: "base_url_not_set" });
    new DeleteAppAiKey(deps, new AiProviderSetting(settings)).delete(1);
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "key_not_set" });
  });

  it("không bao giờ trả key của người dùng khác", () => {
    saveUrl();
    saveUser(9, TOKEN9, "m9");
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "key_not_set" });
    saveApp();
    expect(users.resolveForUser(8, "worklog")).toMatchObject({ ok: true, credential: { token: APPTOKEN }, keySource: "app" });
    expect(JSON.stringify(users.resolveForUser(8, "worklog"))).not.toContain(TOKEN9);
  });

  it("GetAiKeyInUse cùng source/reason với resolveForUser (phạm vi mặc định, 115) ở mọi tổ hợp; không bí mật; không log", () => {
    const states = ["not_set", "set", "needs_reentry"] as const;
    let seen = 0;
    for (const base of states)
      for (const user of states)
        for (const app of states) {
          repo = new FakeRepo();
          cipher = new FakeCipher();
          deps = { repository: repo, cipher, clock: new ControllableClock(), log: (l) => lines.push(l) };
          users = new ResolveUserAiCredential(deps, new SharedKeyScopeSetting(settings, ["worklog"]));
          inUse = new GetAiKeyInUse(deps, new SharedKeyScopeSetting(settings, ["worklog"]));
          // Thứ tự lưu: bí mật "needs_reentry" lưu trước rồi mất khoá chủ; bí mật "set" lưu sau bằng khoá chủ mới.
          const seed = { base: () => saveUrl(), user: () => saveUser(7, TOKEN1, "m1"), app: () => saveApp() };
          const pick = { base, user, app };
          for (const k of ["base", "user", "app"] as const) if (pick[k] === "needs_reentry") seed[k]();
          if (Object.values(pick).includes("needs_reentry")) cipher.lose();
          for (const k of ["base", "user", "app"] as const) if (pick[k] === "set") seed[k]();
          const r = users.resolveForUser(7, "worklog");
          const view = inUse.read(7);
          expect(view).toEqual(r.ok ? { source: r.keySource } : { source: "none", reason: r.reason });
          expect(view, `${base}/${user}/${app}`).toEqual(aiKeyInUseOf(base, user, app));
          const json = JSON.stringify(view);
          for (const secret of SECRETS) expect(json).not.toContain(secret);
          seen++;
        }
    expect(seen).toBe(27);
    expect(lines.filter((l) => !/KEY_SAVED|BASE_URL_SAVED|MASTER_KEY/.test(l))).toEqual([]);
  });

  it("resolveForUser không log; resolve(\"app\"), SelectAiProvider, DeleteAppAiKey như trước 114", () => {
    saveUrl();
    saveApp();
    lines.length = 0;
    users.resolveForUser(7, "worklog");
    users.resolveForUser(8, "worklog");
    expect(lines).toEqual([]);
    expect(new ResolveAiCredential(deps).resolve("app")).toEqual({ ok: true, credential: { token: APPTOKEN, baseUrl: URL_, model: "app-m", authHeader: "bearer" } });
    const provider = new AiProviderSetting(settings);
    expect(new SelectAiProvider(deps, provider).select("anthropic-api", 1)).toMatchObject({ ok: true });
    expect(new DeleteAppAiKey(deps, provider).delete(1)).toEqual({ ok: false, error: "provider_in_use" });
    expect(new SelectAiProvider(deps, provider).select("claude-cli", 1)).toMatchObject({ ok: true });
    expect(new DeleteAppAiKey(deps, provider).delete(1)).toEqual({ ok: true, deleted: true });
    expect(new SelectAiProvider(deps, provider).select("anthropic-api", 1)).toEqual({ ok: false, error: "provider_unavailable", reason: "key_not_set" });
  });
});
