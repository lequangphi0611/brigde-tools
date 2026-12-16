import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { GatewayModelsOutcome } from "../domain/ai-connection.ts";
import type { AiGatewayModels, GatewayListOptions, GatewayTarget } from "./ai-gateway-models.port.ts";
import { ResolveAiCredential, ResolveUserAiCredential, SaveAiBaseUrl, SaveAppAiKey, SaveUserAiKey, type AiSecretsDeps } from "./ai-secrets.ts";
import { AI_CHECK_TIMEOUT_MS, CheckAiConnection, CheckUserAiConnection } from "./check-ai-connection.ts";
import { FakeCipher, FakeRepo, FakeSettings } from "./testing/fake-secret-store.ts";
import { SharedKeyScopeSetting } from "./shared-key-scope.ts";

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const TOKEN2 = "sk-other-0123456789abcdefQRST";
const URL_ = "https://litellm.corp-test.local";
const MODEL = "corp/Fast-Alias@2";

class StubGateway implements AiGatewayModels {
  outcome: GatewayModelsOutcome = { kind: "ok", ids: [] };
  calls: { target: GatewayTarget; opts: GatewayListOptions }[] = [];
  throwOnCall = false;
  async list(target: GatewayTarget, opts: GatewayListOptions): Promise<GatewayModelsOutcome> {
    this.calls.push({ target, opts });
    if (this.throwOnCall) throw new Error(`boom ${target.token} ${target.baseUrl}`);
    return this.outcome;
  }
}

describe("068 CheckAiConnection", () => {
  let cipher: FakeCipher;
  let deps: AiSecretsDeps;
  let lines: string[];
  let gateway: StubGateway;
  let check: CheckAiConnection;
  let elapsed: number;

  const saveUrl = () => expect(new SaveAiBaseUrl(deps).save(URL_, 1)).toEqual({ ok: true });
  const saveKey = (model = MODEL, authHeader: "bearer" | "x-api-key" = "bearer", token = TOKEN) => expect(new SaveAppAiKey(deps).save({ token, model, authHeader }, 1)).toEqual({ ok: true });

  beforeEach(() => {
    cipher = new FakeCipher();
    lines = [];
    deps = { repository: new FakeRepo(), cipher, clock: new ControllableClock(), log: (l) => lines.push(l) };
    gateway = new StubGateway();
    elapsed = 0;
    let t = 1000;
    check = new CheckAiConnection({ ...deps, credentials: new ResolveAiCredential(deps), gateway, monotonicMs: () => (t += elapsed) });
  });

  const run = async (input: { token?: string; authHeader?: "bearer" | "x-api-key" } = {}, signal?: AbortSignal) => {
    lines.length = 0; // chỉ đếm dòng của lần kiểm thử này
    return check.check(input, 9, signal ? { signal } : {});
  };

  describe("AC-11 tiền kiểm: base URL trước, rồi key; không gọi gateway", () => {
    it("chưa có gì → base_url_not_set", async () => {
      expect(await run()).toEqual({ ok: true, check: { result: "base_url_not_set" } });
      expect(gateway.calls).toHaveLength(0);
    });
    it("có key, chưa có base URL → base_url_not_set (kể cả token form)", async () => {
      saveKey();
      expect(await run()).toEqual({ ok: true, check: { result: "base_url_not_set" } });
      expect(await run({ token: TOKEN })).toEqual({ ok: true, check: { result: "base_url_not_set" } });
      expect(gateway.calls).toHaveLength(0);
    });
    it("có base URL, chưa có key → key_not_set (saved)", async () => {
      saveUrl();
      expect(await run()).toEqual({ ok: true, check: { result: "key_not_set" } });
      expect(gateway.calls).toHaveLength(0);
    });
    it("AC-14 mất khoá chủ: base URL cần nhập lại được báo trước key", async () => {
      saveUrl();
      saveKey();
      cipher.lose();
      expect(await run()).toEqual({ ok: true, check: { result: "base_url_needs_reentry" } });
      expect(await run({ token: TOKEN })).toEqual({ ok: true, check: { result: "base_url_needs_reentry" } });
      saveUrl(); // khoá mới; key cũ vẫn không mở được
      expect(await run()).toEqual({ ok: true, check: { result: "key_needs_reentry" } });
      expect(gateway.calls).toHaveLength(0);
    });
  });

  describe("AC-8/AC-9 nguồn saved", () => {
    beforeEach(() => {
      saveUrl();
      saveKey(MODEL, "bearer");
    });

    it("ok + modelListed=true; gọi đúng base URL, token, header đã lưu, timeout 15 s", async () => {
      gateway.outcome = { kind: "ok", ids: [MODEL, "x"] };
      expect(await run()).toEqual({ ok: true, check: { result: "ok", source: "saved", models: [MODEL, "x"], truncated: false, modelListed: true } });
      expect(gateway.calls).toHaveLength(1);
      expect(gateway.calls[0]?.target).toEqual({ baseUrl: URL_, token: TOKEN, authHeader: "bearer" });
      expect(gateway.calls[0]?.opts.timeoutMs).toBe(15_000);
      expect(AI_CHECK_TIMEOUT_MS).toBe(15_000);
    });

    it("authHeader của body bị bỏ qua với nguồn saved", async () => {
      await run({ authHeader: "x-api-key" });
      expect(gateway.calls[0]?.target.authHeader).toBe("bearer");
    });

    it("model không có trong danh sách (so nguyên văn, phân biệt hoa thường) → modelListed=false", async () => {
      gateway.outcome = { kind: "ok", ids: ["corp/fast-alias@2"] };
      expect(await run()).toMatchObject({ ok: true, check: { result: "ok", modelListed: false } });
    });

    it("modelListed so với ids gốc, kể cả id bị loại khỏi gợi ý", async () => {
      gateway.outcome = { kind: "ok", ids: Array.from({ length: 600 }, (_, i) => `a${String(i).padStart(3, "0")}`).concat([MODEL]) };
      const r = await run();
      expect(r).toMatchObject({ ok: true, check: { result: "ok", truncated: true, modelListed: true } });
      if (r.ok && r.check.result === "ok") expect(r.check.models).toHaveLength(500);
    });

    it("gợi ý: gộp trùng, sắp xếp, bỏ id không hợp lệ", async () => {
      gateway.outcome = { kind: "ok", ids: [MODEL, "claude-sonnet-x", "gpt-4o", MODEL, " bad"] };
      expect(await run()).toMatchObject({ ok: true, check: { models: ["claude-sonnet-x", MODEL, "gpt-4o"] } });
    });

    it.each<[GatewayModelsOutcome, unknown]>([
      [{ kind: "http", status: 401 }, { result: "key_rejected", status: 401 }],
      [{ kind: "http", status: 403 }, { result: "access_denied", status: 403 }],
      [{ kind: "http", status: 404 }, { result: "not_found", status: 404 }],
      [{ kind: "http", status: 429 }, { result: "rate_limited", status: 429 }],
      [{ kind: "http", status: 502 }, { result: "gateway_error", status: 502 }],
      [{ kind: "http", status: 302 }, { result: "bad_response" }],
      [{ kind: "bad_response" }, { result: "bad_response" }],
    ])("thất bại %j → %j", async (outcome, expected) => {
      gateway.outcome = outcome;
      expect(await run()).toEqual({ ok: true, check: expected });
    });

    it("072 D-7: unreachable → check không đổi (không cause), cause trả riêng cho người gọi nội bộ", async () => {
      gateway.outcome = { kind: "unreachable", reason: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN" };
      expect(await run()).toEqual({ ok: true, check: { result: "unreachable", reason: "tls_untrusted" }, cause: "SELF_SIGNED_CERT_IN_CHAIN" });
      gateway.outcome = { kind: "unreachable", reason: "timeout", cause: null };
      expect(await run()).toEqual({ ok: true, check: { result: "unreachable", reason: "timeout" }, cause: null });
    });

    it("gateway ném bất ngờ → unreachable/network, không lộ lỗi", async () => {
      gateway.throwOnCall = true;
      expect(await run()).toEqual({ ok: true, check: { result: "unreachable", reason: "network" }, cause: null });
      expect(lines.join("\n")).not.toMatch(/0123456789abcdef|corp-test|boom/);
    });

    it("truyền signal xuống gateway", async () => {
      const ac = new AbortController();
      await run({}, ac.signal);
      expect(gateway.calls[0]?.opts.signal).toBe(ac.signal);
    });
  });

  describe("AC-6/AC-12/AC-16 nguồn form (token đang gõ, không lưu)", () => {
    it("chưa có key: dùng token form, header mặc định bearer, không modelListed, không lưu gì", async () => {
      saveUrl();
      gateway.outcome = { kind: "ok", ids: ["gpt-4o"] };
      expect(await run({ token: `  ${TOKEN}  ` })).toEqual({ ok: true, check: { result: "ok", source: "form", models: ["gpt-4o"], truncated: false } });
      expect(gateway.calls[0]?.target).toEqual({ baseUrl: URL_, token: TOKEN, authHeader: "bearer" });
      expect(deps.repository.keyOf("app")).toBeNull();
    });

    it("header: body ?? header của key đã lưu (kể cả cần nhập lại) ?? bearer", async () => {
      saveUrl();
      saveKey("m1", "x-api-key");
      await run({ token: TOKEN2 });
      expect(gateway.calls[0]?.target).toEqual({ baseUrl: URL_, token: TOKEN2, authHeader: "x-api-key" });
      await run({ token: TOKEN2, authHeader: "bearer" });
      expect(gateway.calls[1]?.target.authHeader).toBe("bearer");
      const before = deps.repository.keyOf("app");
      cipher.lose();
      saveUrl();
      await run({ token: TOKEN });
      expect(gateway.calls[2]?.target.authHeader).toBe("x-api-key");
      expect(deps.repository.keyOf("app")).toEqual(before); // không đổi trạng thái key
    });

    it("token sai → invalid_token trước mọi tiền kiểm, không gọi gateway, không log", async () => {
      expect(await run({ token: "sk-abc\r\nX-Evil: 1" })).toEqual({ ok: false, error: "invalid_token" });
      expect(await run({ token: "short" })).toEqual({ ok: false, error: "invalid_token" });
      expect(gateway.calls).toHaveLength(0);
      expect(lines).toEqual([]);
    });
  });

  describe("AC-19 dòng CHECK", () => {
    const SECRET = /0123456789abcdef|WXYZ|QRST|corp-test|litellm\.|corp\/Fast|gpt-4o|claude-sonnet-x|deadbeef/;

    it("ok saved: một dòng đủ trường, không bí mật/model/id", async () => {
      saveUrl();
      saveKey();
      gateway.outcome = { kind: "ok", ids: [MODEL, "claude-sonnet-x", "gpt-4o", MODEL, " bad"] };
      elapsed = 37;
      await run();
      expect(lines).toEqual(["[ai-secrets] CHECK by=9 source=saved result=ok models=3 listed=yes ms=37 key=app"]);
    });

    it("form, 401, unreachable, tiền kiểm: mỗi lần đúng một dòng", async () => {
      await run({ token: TOKEN });
      expect(lines).toEqual(["[ai-secrets] CHECK by=9 source=form result=base_url_not_set models=0 listed=- ms=0 key=app"]);
      saveUrl();
      saveKey("m-khong-co");
      gateway.outcome = { kind: "ok", ids: [MODEL] };
      await run();
      expect(lines).toEqual(["[ai-secrets] CHECK by=9 source=saved result=ok models=1 listed=no ms=0 key=app"]);
      gateway.outcome = { kind: "ok", ids: [MODEL, "gpt-4o"] };
      await run({ token: TOKEN2 });
      expect(lines).toEqual(["[ai-secrets] CHECK by=9 source=form result=ok models=2 listed=- ms=0 key=app"]);
      gateway.outcome = { kind: "http", status: 401 };
      await run({ token: TOKEN2 });
      expect(lines).toEqual(["[ai-secrets] CHECK by=9 source=form result=key_rejected status=401 models=0 listed=- ms=0 key=app"]);
      gateway.outcome = { kind: "unreachable", reason: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN" };
      await run();
      expect(lines).toEqual(["[ai-secrets] CHECK by=9 source=saved result=unreachable reason=tls_untrusted models=0 listed=- ms=0 cause=SELF_SIGNED_CERT_IN_CHAIN key=app"]);
      gateway.outcome = { kind: "unreachable", reason: "timeout", cause: null };
      await run();
      expect(lines).toEqual(["[ai-secrets] CHECK by=9 source=saved result=unreachable reason=timeout models=0 listed=- ms=0 cause=none key=app"]);
    });

    it("072 D-4: by=system (kiểm môi trường của app), một dòng mỗi lần", async () => {
      saveUrl();
      saveKey();
      gateway.outcome = { kind: "ok", ids: [MODEL] };
      lines.length = 0;
      await check.check({}, "system");
      expect(lines).toEqual(["[ai-secrets] CHECK by=system source=saved result=ok models=1 listed=yes ms=0 key=app"]);
      gateway.outcome = { kind: "unreachable", reason: "dns", cause: "ENOTFOUND" };
      lines.length = 0;
      await check.check({}, "system");
      expect(lines).toEqual(["[ai-secrets] CHECK by=system source=saved result=unreachable reason=dns models=0 listed=- ms=0 cause=ENOTFOUND key=app"]);
    });

    it("không dòng nào chứa bí mật, đuôi che, dấu vân, model hay id", async () => {
      const all: string[] = [];
      saveUrl();
      saveKey();
      for (const o of [{ kind: "ok", ids: [MODEL, "gpt-4o", "claude-sonnet-x"] }, { kind: "http", status: 401 }, { kind: "unreachable", reason: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN" }] as GatewayModelsOutcome[]) {
        gateway.outcome = o;
        await run();
        all.push(...lines);
        await run({ token: TOKEN2 });
        all.push(...lines);
      }
      expect(all).toHaveLength(6);
      for (const l of all) expect(l).not.toMatch(SECRET);
    });
  });
});

describe("073 CheckUserAiConnection (key của người gọi)", () => {
  const TOKEN1 = "sk-user1-0123456789abcdefWXYZ";
  const APPTOKEN = "sk-app-0123456789abcdefAAAA";
  let cipher: FakeCipher;
  let deps: AiSecretsDeps;
  let lines: string[];
  let gateway: StubGateway;
  let user: CheckUserAiConnection;

  beforeEach(() => {
    cipher = new FakeCipher();
    lines = [];
    deps = { repository: new FakeRepo(), cipher, clock: new ControllableClock(), log: (l) => lines.push(l) };
    gateway = new StubGateway();
    user = new CheckUserAiConnection(new CheckAiConnection({ ...deps, credentials: new ResolveAiCredential(deps), gateway, monotonicMs: () => 0 }));
  });
  const saveUrl = () => expect(new SaveAiBaseUrl(deps).save(URL_, 1)).toEqual({ ok: true });
  const saveApp = () => expect(new SaveAppAiKey(deps).save({ token: APPTOKEN, model: "app-m", authHeader: "x-api-key" }, 1)).toEqual({ ok: true });
  const saveUser = (userId: number, input: { token?: string; model: string; authHeader?: "bearer" | "x-api-key" }) => expect(new SaveUserAiKey(deps).save(userId, input)).toEqual({ ok: true });
  const run = async (userId: number, input: { token?: string; authHeader?: "bearer" | "x-api-key" } = {}) => {
    lines.length = 0;
    return user.check(userId, input);
  };

  it("AC-9 chưa có base URL (dù có key) → base_url_not_set; có base URL, chưa có key → key_not_set; 0 lần gọi", async () => {
    saveUser(7, { token: TOKEN1, model: "m1" });
    expect(await run(7)).toEqual({ ok: true, check: { result: "base_url_not_set" } });
    expect(lines).toEqual(["[ai-secrets] CHECK by=7 source=saved result=base_url_not_set models=0 listed=- ms=0 key=user"]);
    saveUrl();
    expect(await run(8)).toEqual({ ok: true, check: { result: "key_not_set" } });
    expect(lines).toEqual(["[ai-secrets] CHECK by=8 source=saved result=key_not_set models=0 listed=- ms=0 key=user"]);
    expect(gateway.calls).toHaveLength(0);
  });

  it("AC-10 không bao giờ rơi sang key của app hay của người khác", async () => {
    saveUrl();
    saveApp();
    saveUser(8, { token: "sk-user2-0123456789abcdefQRST", model: "m2" });
    gateway.outcome = { kind: "ok", ids: ["x"] };
    expect(await run(7)).toEqual({ ok: true, check: { result: "key_not_set" } });
    expect(gateway.calls).toHaveLength(0);
  });

  it("114 AC-10 kiểm thử vẫn chỉ key cá nhân, dù resolveForUser đã rơi sang key chung", async () => {
    saveUrl();
    saveApp();
    expect(new ResolveUserAiCredential(deps, new SharedKeyScopeSetting(new FakeSettings(), ["worklog"])).resolveForUser(8, "worklog")).toMatchObject({ ok: true, keySource: "app" });
    gateway.outcome = { kind: "ok", ids: ["app-m"] };
    expect(await run(8)).toEqual({ ok: true, check: { result: "key_not_set" } });
    expect(gateway.calls).toHaveLength(0);
  });

  it("AC-7 saved: gọi bằng key của chính người đó; modelListed theo model của key đó", async () => {
    saveUrl();
    saveApp();
    saveUser(7, { token: TOKEN1, model: "m-a" });
    gateway.outcome = { kind: "ok", ids: ["m-a"] };
    expect(await run(7)).toEqual({ ok: true, check: { result: "ok", source: "saved", models: ["m-a"], truncated: false, modelListed: true } });
    expect(gateway.calls[0]?.target).toEqual({ baseUrl: URL_, token: TOKEN1, authHeader: "bearer" });
    expect(lines).toEqual(["[ai-secrets] CHECK by=7 source=saved result=ok models=1 listed=yes ms=0 key=user"]);
    gateway.outcome = { kind: "ok", ids: ["app-m"] };
    expect(await run(7)).toMatchObject({ ok: true, check: { modelListed: false } });
  });

  it("AC-6 form: header = body ?? header của key của CHÍNH người đó ?? bearer (không lấy của app)", async () => {
    saveUrl();
    saveApp(); // app dùng x-api-key
    await run(7, { token: TOKEN1 });
    expect(gateway.calls[0]?.target).toEqual({ baseUrl: URL_, token: TOKEN1, authHeader: "bearer" });
    saveUser(7, { token: TOKEN1, model: "m1", authHeader: "x-api-key" });
    cipher.lose();
    saveUrl(); // khoá mới: key của người dùng cần nhập lại nhưng header vẫn đọc được
    await run(7, { token: TOKEN1 });
    expect(gateway.calls[1]?.target.authHeader).toBe("x-api-key");
    expect(lines).toEqual(["[ai-secrets] CHECK by=7 source=form result=ok models=0 listed=- ms=0 key=user"]);
    expect(await run(7)).toEqual({ ok: true, check: { result: "key_needs_reentry" } });
    expect(gateway.calls).toHaveLength(2);
  });

  it("AC-8 kết quả lỗi phân loại như 068; dòng có key=user, không bí mật", async () => {
    saveUrl();
    saveUser(7, { token: TOKEN1, model: "m1" });
    gateway.outcome = { kind: "http", status: 401 };
    expect(await run(7)).toEqual({ ok: true, check: { result: "key_rejected", status: 401 } });
    gateway.outcome = { kind: "unreachable", reason: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN" };
    expect(await run(7)).toEqual({ ok: true, check: { result: "unreachable", reason: "tls_untrusted" }, cause: "SELF_SIGNED_CERT_IN_CHAIN" });
    expect(lines).toEqual(["[ai-secrets] CHECK by=7 source=saved result=unreachable reason=tls_untrusted models=0 listed=- ms=0 cause=SELF_SIGNED_CERT_IN_CHAIN key=user"]);
    expect(await run(7, { token: "bad" })).toEqual({ ok: false, error: "invalid_token" });
    expect(lines).toEqual([]);
  });

  it("truyền signal xuống gateway", async () => {
    saveUrl();
    saveUser(7, { token: TOKEN1, model: "m1" });
    const ac = new AbortController();
    await user.check(7, {}, { signal: ac.signal });
    expect(gateway.calls[0]?.opts.signal).toBe(ac.signal);
  });
});
