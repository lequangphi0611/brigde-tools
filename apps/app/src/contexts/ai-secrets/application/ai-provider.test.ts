import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { GetAiProvider, SelectAiProvider } from "./ai-provider.ts";
import { AiProviderSetting } from "./ai-provider-setting.ts";
import { DeleteAppAiKey, ResolveAiCredential, SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "./ai-secrets.ts";
import { FakeCipher, FakeRepo, FakeSettings } from "./testing/fake-secret-store.ts";

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const MODEL = "team-default";
const SECRETS = [TOKEN, "0123456789abcdef", "WXYZ", URL_, "litellm.corp-test.local", MODEL];

describe("071 provider AI của app (use case)", () => {
  let repo: FakeRepo;
  let cipher: FakeCipher;
  let settings: FakeSettings;
  let lines: string[];
  let deps: AiSecretsDeps;
  let setting: AiProviderSetting;
  let get: GetAiProvider;
  let select: SelectAiProvider;
  let del: DeleteAppAiKey;
  let resolver: ResolveAiCredential;

  const fullConfig = () => {
    new SaveAiBaseUrl(deps).save(URL_, 1);
    new SaveAppAiKey(deps).save({ token: TOKEN, model: MODEL }, 1);
    lines.length = 0;
  };

  beforeEach(() => {
    repo = new FakeRepo();
    cipher = new FakeCipher();
    settings = new FakeSettings();
    lines = [];
    deps = { repository: repo, cipher, clock: new ControllableClock(), log: (l) => lines.push(l) };
    setting = new AiProviderSetting(settings);
    get = new GetAiProvider(deps, setting);
    select = new SelectAiProvider(deps, setting);
    del = new DeleteAppAiKey(deps, setting);
    resolver = new ResolveAiCredential(deps);
  });

  describe("AC-14 setting vắng hoặc lạ", () => {
    it("vắng → claude-cli; lạ (agent-sdk) → claude-cli; ghi đúng khoá ai.provider", () => {
      expect(setting.read()).toBe("claude-cli");
      expect(get.read().provider).toBe("claude-cli");
      settings.set("ai.provider", "agent-sdk");
      expect(setting.read()).toBe("claude-cli");
      expect(get.read().provider).toBe("claude-cli");
      setting.write("anthropic-api");
      expect(settings.values.get("ai.provider")).toBe("anthropic-api");
      expect(setting.read()).toBe("anthropic-api");
    });

    it("view: available true khi đủ cấu hình, available false + reason khi không", () => {
      expect(get.read()).toEqual({ provider: "claude-cli", api: { available: false, reason: "base_url_not_set" } });
      new SaveAiBaseUrl(deps).save(URL_, 1);
      expect(get.read().api).toEqual({ available: false, reason: "key_not_set" });
      new SaveAppAiKey(deps).save({ token: TOKEN, model: MODEL }, 1);
      expect(get.read()).toEqual({ provider: "claude-cli", api: { available: true } });
      cipher.lose();
      expect(get.read().api).toEqual({ available: false, reason: "base_url_needs_reentry" });
      expect(lines.filter((l) => l.includes("PROVIDER"))).toEqual([]); // đọc không log
    });
  });

  describe("AC-4 chọn provider", () => {
    it("kho trống / chỉ base URL / mất khoá chủ: từ chối anthropic-api theo thứ tự base URL rồi key; setting không đổi; log PROVIDER_REJECTED", () => {
      expect(select.select("anthropic-api", 7)).toEqual({ ok: false, error: "provider_unavailable", reason: "base_url_not_set" });
      new SaveAiBaseUrl(deps).save(URL_, 1);
      lines.length = 0;
      expect(select.select("anthropic-api", 7)).toEqual({ ok: false, error: "provider_unavailable", reason: "key_not_set" });
      new SaveAppAiKey(deps).save({ token: TOKEN, model: MODEL }, 1);
      cipher.lose();
      lines.length = 0;
      expect(select.select("anthropic-api", 7)).toEqual({ ok: false, error: "provider_unavailable", reason: "base_url_needs_reentry" });
      expect(settings.values.has("ai.provider")).toBe(false);
      expect(get.read().provider).toBe("claude-cli");
      expect(lines).toEqual(["[ai-secrets] PROVIDER_REJECTED by=7 reason=base_url_needs_reentry"]);
    });

    it("lý do từ chối khớp kết quả resolve: chọn được đúng khi resolve(app) ok", () => {
      fullConfig();
      expect(resolver.resolve("app").ok).toBe(true);
      expect(select.select("anthropic-api", 3)).toEqual({ ok: true, view: { provider: "anthropic-api", api: { available: true } } });
      expect(lines).toEqual(["[ai-secrets] PROVIDER_SET by=3 provider=anthropic-api"]);
      expect(get.read().provider).toBe("anthropic-api");
    });

    it("claude-cli luôn chọn được kể cả kho trống; chọn lại giá trị đang có → ok, vẫn log", () => {
      expect(select.select("claude-cli", 2)).toEqual({ ok: true, view: { provider: "claude-cli", api: { available: false, reason: "base_url_not_set" } } });
      expect(select.select("claude-cli", 2).ok).toBe(true);
      fullConfig();
      expect(select.select("anthropic-api", 2).ok).toBe(true);
      expect(select.select("anthropic-api", 2).ok).toBe(true);
      expect(lines).toEqual(["[ai-secrets] PROVIDER_SET by=2 provider=anthropic-api", "[ai-secrets] PROVIDER_SET by=2 provider=anthropic-api"]);
      expect(select.select("claude-cli", 2)).toEqual({ ok: true, view: { provider: "claude-cli", api: { available: true } } });
      expect(settings.values.get("ai.provider")).toBe("claude-cli");
    });

    it("đang chọn API mà credential mất: view giữ anthropic-api, api unavailable (cảnh báo AC-9)", () => {
      fullConfig();
      select.select("anthropic-api", 1);
      cipher.lose();
      expect(get.read()).toEqual({ provider: "anthropic-api", api: { available: false, reason: "base_url_needs_reentry" } });
    });
  });

  describe("AC-10 chặn xoá key khi đang dùng API", () => {
    it("provider anthropic-api → provider_in_use, key giữ nguyên, log KEY_DELETE_REJECTED", () => {
      fullConfig();
      select.select("anthropic-api", 4);
      lines.length = 0;
      expect(del.delete(4)).toEqual({ ok: false, error: "provider_in_use" });
      expect(repo.keys.has("app")).toBe(true);
      expect(resolver.resolve("app").ok).toBe(true);
      expect(lines).toEqual(["[ai-secrets] KEY_DELETE_REJECTED owner=app by=4 reason=provider_in_use"]);
    });

    it("provider claude-cli (kể cả giá trị lạ) → xoá như 067", () => {
      fullConfig();
      settings.set("ai.provider", "agent-sdk");
      expect(del.delete(4)).toEqual({ ok: true, deleted: true });
      expect(del.delete(4)).toEqual({ ok: true, deleted: false });
      expect(lines).toEqual(["[ai-secrets] KEY_DELETED owner=app by=4"]);
    });

    it("chuyển về claude-cli rồi xoá được", () => {
      fullConfig();
      select.select("anthropic-api", 4);
      expect(del.delete(4).ok).toBe(false);
      select.select("claude-cli", 4);
      expect(del.delete(4)).toEqual({ ok: true, deleted: true });
    });
  });

  it("AC-11 dòng [ai-secrets] PROVIDER_* / KEY_DELETE_REJECTED không chứa token, base URL, host, model", () => {
    fullConfig();
    select.select("anthropic-api", 1);
    del.delete(1);
    select.select("claude-cli", 1);
    cipher.lose();
    select.select("anthropic-api", 1);
    const all = lines.join("\n");
    expect(lines).toHaveLength(4);
    for (const s of SECRETS) expect(all).not.toContain(s);
  });
});
