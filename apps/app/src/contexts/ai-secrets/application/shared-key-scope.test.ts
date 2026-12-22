import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import { DeleteAppAiKey, GetAiKeyInUse, GetAiSettings, ResolveAiCredential, ResolveUserAiCredential, SaveAiBaseUrl, SaveAppAiKey, SaveUserAiKey, type AiSecretsDeps } from "./ai-secrets.ts";
import { AiProviderSetting } from "./ai-provider-setting.ts";
import { SelectAiProvider } from "./ai-provider.ts";
import { CheckAiConnection } from "./check-ai-connection.ts";
import { GetSharedKeyScope, SetSharedKeyScope, SharedKeyScopeSetting } from "./shared-key-scope.ts";
import { FakeCipher, FakeRepo } from "./testing/fake-secret-store.ts";
import type { AiKeyOwner } from "../domain/ai-key.ts";
import type { AiGatewayModels } from "./ai-gateway-models.port.ts";

const URL_ = "https://litellm.corp-test.internal";
const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
const APPTOKEN = "sk-app-0123456789abcdefAAAA";

describe("115 AC-9 phạm vi key chung: use case và port", () => {
  let repo: FakeRepo & { reads: AiKeyOwner[] };
  let cipher: FakeCipher;
  let lines: string[];
  let deps: AiSecretsDeps;
  let settings: MemorySettingStore;
  let scope: SharedKeyScopeSetting;
  let users: ResolveUserAiCredential;
  let inUse: GetAiKeyInUse;
  let getScope: GetSharedKeyScope;
  let setScope: SetSharedKeyScope;

  beforeEach(() => {
    const r = new FakeRepo() as FakeRepo & { reads: AiKeyOwner[] };
    r.reads = [];
    const keyOf = r.keyOf.bind(r);
    r.keyOf = (owner: AiKeyOwner) => {
      r.reads.push(owner);
      return keyOf(owner);
    };
    repo = r;
    cipher = new FakeCipher();
    lines = [];
    deps = { repository: repo, cipher, clock: new ControllableClock(), log: (l) => lines.push(l) };
    settings = new MemorySettingStore();
    scope = new SharedKeyScopeSetting(settings, ["worklog"]);
    users = new ResolveUserAiCredential(deps, scope);
    inUse = new GetAiKeyInUse(deps, scope);
    getScope = new GetSharedKeyScope(scope);
    setScope = new SetSharedKeyScope(deps, scope);
    expect(new SaveAiBaseUrl(deps).save(URL_, 1)).toEqual({ ok: true });
    expect(new SaveAppAiKey(deps).save({ token: APPTOKEN, model: "app-m" }, 1)).toEqual({ ok: true });
    expect(new SaveUserAiKey(deps).save(7, { token: TOKEN1, model: "m1" })).toEqual({ ok: true });
    lines.length = 0;
    repo.reads.length = 0;
  });

  it("mặc định (không khoá setting): mọi tính năng dùng key chung", () => {
    expect(getScope.read()).toEqual({ features: [{ feature: "worklog", shared: true }] });
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: true, credential: { token: APPTOKEN, baseUrl: URL_, model: "app-m", authHeader: "bearer" }, keySource: "app" });
    expect(inUse.read(8)).toEqual({ source: "app" });
    expect(inUse.read(7)).toEqual({ source: "user" });
    expect(settings.writes).toBe(0);
  });

  it("tắt worklog: setting off + một dòng log; người chưa có key riêng → shared_key_off, key app không được đọc; người có key riêng không ảnh hưởng", () => {
    expect(setScope.set("worklog", false, 1)).toEqual({ ok: true, scope: { features: [{ feature: "worklog", shared: false }] } });
    expect(settings.values.get("ai.sharedKeyOff.worklog")).toBe("off");
    expect(lines).toEqual(["[ai-secrets] SHARED_SCOPE_SET by=1 feature=worklog shared=off"]);
    expect(getScope.read()).toEqual({ features: [{ feature: "worklog", shared: false }] });

    repo.reads.length = 0;
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "shared_key_off" });
    expect(repo.reads).not.toContain("app");
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: true, credential: { token: TOKEN1, baseUrl: URL_, model: "m1", authHeader: "bearer" }, keySource: "user" });
    expect(inUse.read(8)).toEqual({ source: "app", excludedFeatures: ["worklog"] });
    expect(inUse.read(7)).toEqual({ source: "user" });
    expect(lines).toHaveLength(1); // đọc/giải không log
  });

  it("bật lại: xoá khoá setting, lần gọi kế tiếp lại dùng key chung; đặt cùng giá trị hai lần cho cùng kết quả", () => {
    setScope.set("worklog", false, 1);
    expect(setScope.set("worklog", false, 1)).toEqual({ ok: true, scope: { features: [{ feature: "worklog", shared: false }] } });
    expect(setScope.set("worklog", true, 2)).toEqual({ ok: true, scope: { features: [{ feature: "worklog", shared: true }] } });
    expect(settings.values.has("ai.sharedKeyOff.worklog")).toBe(false);
    expect(setScope.set("worklog", true, 2)).toEqual({ ok: true, scope: { features: [{ feature: "worklog", shared: true }] } });
    expect(lines).toEqual([
      "[ai-secrets] SHARED_SCOPE_SET by=1 feature=worklog shared=off",
      "[ai-secrets] SHARED_SCOPE_SET by=1 feature=worklog shared=off",
      "[ai-secrets] SHARED_SCOPE_SET by=2 feature=worklog shared=on",
      "[ai-secrets] SHARED_SCOPE_SET by=2 feature=worklog shared=on",
    ]);
    expect(users.resolveForUser(8, "worklog")).toMatchObject({ ok: true, keySource: "app" });
    expect(inUse.read(8)).toEqual({ source: "app" });
  });

  it("mã ngoài danh mục: set → unknown_feature, không ghi, không log; resolveForUser ném lỗi lập trình", () => {
    expect(setScope.set("x", false, 1)).toEqual({ ok: false, error: "unknown_feature" });
    expect(setScope.set("translate-all", true, 1)).toEqual({ ok: false, error: "unknown_feature" });
    expect(settings.writes).toBe(0);
    expect(lines).toEqual([]);
    expect(() => users.resolveForUser(8, "x")).toThrow();
    expect(() => users.resolveForUser(7, "")).toThrow();
  });

  it("khoá mồ côi (ngoài danh mục) và giá trị khác \"off\" bị bỏ qua", () => {
    settings.set("ai.sharedKeyOff.old", "off");
    expect(getScope.read()).toEqual({ features: [{ feature: "worklog", shared: true }] });
    expect(inUse.read(8)).toEqual({ source: "app" });
    settings.set("ai.sharedKeyOff.worklog", "on");
    expect(getScope.read()).toEqual({ features: [{ feature: "worklog", shared: true }] });
    expect(users.resolveForUser(8, "worklog")).toMatchObject({ ok: true, keySource: "app" });
  });

  it("thứ tự lý do khi tính năng tắt: key riêng needs_reentry thắng; key app chưa có hoặc base URL chưa đặt vẫn shared_key_off", () => {
    setScope.set("worklog", false, 1);
    expect(new DeleteAppAiKey(deps, new AiProviderSetting(settings)).delete(1)).toEqual({ ok: true, deleted: true });
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "shared_key_off" });
    expect(inUse.read(8)).toEqual({ source: "none", reason: "key_not_set" }); // "Key đang dùng" theo key, không theo tính năng
    cipher.lose();
    new SaveAiBaseUrl(deps).save(URL_, 1);
    new SaveAppAiKey(deps).save({ token: APPTOKEN, model: "app-m" }, 1);
    expect(users.resolveForUser(7, "worklog")).toEqual({ ok: false, reason: "key_needs_reentry" });
    expect(users.resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "shared_key_off" });

    const empty: AiSecretsDeps = { ...deps, repository: new FakeRepo() };
    expect(new ResolveUserAiCredential(empty, scope).resolveForUser(8, "worklog")).toEqual({ ok: false, reason: "shared_key_off" });
  });

  it("excludedFeatures theo thứ tự danh mục, chỉ khi source = app", () => {
    const many = new SharedKeyScopeSetting(settings, ["worklog", "member-translate", "coach"]);
    const set = new SetSharedKeyScope(deps, many);
    set.set("coach", false, 1);
    set.set("worklog", false, 1);
    expect(new GetSharedKeyScope(many).read()).toEqual({
      features: [
        { feature: "worklog", shared: false },
        { feature: "member-translate", shared: true },
        { feature: "coach", shared: false },
      ],
    });
    const view = new GetAiKeyInUse(deps, many);
    expect(view.read(8)).toEqual({ source: "app", excludedFeatures: ["worklog", "coach"] });
    expect(view.read(7)).toEqual({ source: "user" });
    expect(new ResolveUserAiCredential(deps, many).resolveForUser(8, "member-translate")).toMatchObject({ ok: true, keySource: "app" });
    expect(JSON.stringify(view.read(8))).not.toContain(APPTOKEN);
  });

  it("danh mục sai (trùng, mã không hợp lệ) → ném lúc dựng", () => {
    expect(() => new SharedKeyScopeSetting(settings, ["worklog", "worklog"])).toThrow();
    expect(() => new SharedKeyScopeSetting(settings, ["Bad Id"])).toThrow();
    expect(() => new SharedKeyScopeSetting(settings, [""])).toThrow();
  });

  it("resolve(\"app\"), CheckAiConnection, SelectAiProvider, DeleteAppAiKey, GetAiSettings như trước 115 khi worklog tắt", async () => {
    setScope.set("worklog", false, 1);
    expect(new ResolveAiCredential(deps).resolve("app")).toEqual({ ok: true, credential: { token: APPTOKEN, baseUrl: URL_, model: "app-m", authHeader: "bearer" } });
    expect(new GetAiSettings(deps, () => "fp").read().appKey).toMatchObject({ state: "set" });
    const provider = new AiProviderSetting(settings);
    expect(new SelectAiProvider(deps, provider).select("anthropic-api", 1)).toMatchObject({ ok: true });
    expect(new DeleteAppAiKey(deps, provider).delete(1)).toEqual({ ok: false, error: "provider_in_use" });
    const gateway: AiGatewayModels = { list: async () => ({ kind: "ok", ids: ["app-m"] }) };
    const check = new CheckAiConnection({ ...deps, credentials: new ResolveAiCredential(deps), gateway, monotonicMs: () => 0 });
    expect(await check.check({}, 1)).toMatchObject({ ok: true, check: { result: "ok" } });
  });
});
