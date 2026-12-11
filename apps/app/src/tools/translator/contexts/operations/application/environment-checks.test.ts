import { describe, expect, it } from "vitest";
import { GitHubFailure } from "../../../shared/ports/github-gateway.port.ts";
import type { AiProviderCheck, AiProviderName, ClaudeCliCheck } from "../domain/environment-report.ts";
import { EnvironmentChecks } from "./environment-checks.ts";

const clock = { now: () => new Date("2026-12-01T03:00:00Z") };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function build(
  over: {
    github?: () => Promise<{ login: string }>;
    claude?: () => Promise<ClaudeCliCheck>;
    ai?: () => Promise<AiProviderCheck>;
    selected?: () => AiProviderName;
    timeoutMs?: { github?: number; claude?: number; ai?: number };
  } = {},
) {
  const calls = { github: 0, claude: 0 };
  const aiCalls = { check: 0 };
  const checks = new EnvironmentChecks({
    github: { checkAccess: () => (calls.github++, (over.github ?? (async () => ({ login: "u" })))()) },
    claude: { check: () => (calls.claude++, (over.claude ?? (async () => ({ status: "ok", version: "1" } as const)))()) },
    ai: {
      selected: over.selected ?? (() => "claude-cli"),
      check: () => (aiCalls.check++, (over.ai ?? (async (): Promise<AiProviderCheck> => ({ provider: "claude-cli" })))()),
    },
    clock,
    ...(over.timeoutMs ? { timeoutMs: over.timeoutMs } : {}),
  });
  return { checks, calls, aiCalls };
}

describe("EnvironmentChecks (AC-18)", () => {
  it("never → checking (giữ last cũ) → done; checkedAt từ Clock", async () => {
    const gh = deferred<{ login: string }>();
    const { checks } = build({ github: () => gh.promise });
    expect(checks.current()).toEqual({ state: "never", last: null });
    const p = checks.run();
    expect(checks.current()).toEqual({ state: "checking", last: null });
    gh.resolve({ login: "u" });
    const report = await p;
    expect(report).toEqual({ checkedAt: "2026-12-01T03:00:00.000Z", github: { status: "ok", login: "u" }, claudeCli: { status: "ok", version: "1" }, ai: { provider: "claude-cli" } });
    expect(checks.current()).toEqual({ state: "done", last: report });

  });

  it("lần chạy thứ hai khi đang chạy vẫn thấy last của lần trước", async () => {
    let n = 0;
    const gh = deferred<{ login: string }>();
    const { checks } = build({ github: () => (n++ === 0 ? Promise.resolve({ login: "a" }) : gh.promise) });
    const first = await checks.run();
    const p = checks.run();
    expect(checks.current()).toEqual({ state: "checking", last: first });
    gh.resolve({ login: "b" });
    await p;
  });

  it("hai mục chạy song song", async () => {
    const gh = deferred<{ login: string }>();
    const cl = deferred<ClaudeCliCheck>();
    const { checks, calls } = build({ github: () => gh.promise, claude: () => cl.promise });
    const p = checks.run();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual({ github: 1, claude: 1 });
    gh.resolve({ login: "u" });
    cl.resolve({ status: "ok", version: null });
    await p;
  });

  it("run() khi đang chạy trả cùng promise, mỗi probe chạy một lần", async () => {
    const gh = deferred<{ login: string }>();
    const { checks, calls } = build({ github: () => gh.promise });
    const a = checks.run();
    const b = checks.run();
    expect(b).toBe(a);
    gh.resolve({ login: "u" });
    await a;
    expect(calls).toEqual({ github: 1, claude: 1 });
    await checks.run();
    expect(calls).toEqual({ github: 2, claude: 2 });
  });

  it("GitHubFailure → fail với mã của nó", async () => {
    const { checks } = build({ github: () => Promise.reject(new GitHubFailure("scope_missing")) });
    expect((await checks.run()).github).toEqual({ status: "fail", reason: "scope_missing" });
  });

  it("probe ném lỗi bất ngờ → process_failed, mục kia giữ kết quả, không reject", async () => {
    const a = build({ github: () => Promise.reject(new Error("boom")) });
    expect(await a.checks.run()).toMatchObject({ github: { status: "fail", reason: "process_failed" }, claudeCli: { status: "ok" } });
    const b = build({ claude: () => Promise.reject(new Error("boom")) });
    expect(await b.checks.run()).toMatchObject({ github: { status: "ok" }, claudeCli: { status: "not_runnable", reason: "process_failed" } });
    const c = build({ claude: () => { throw new Error("sync"); } });
    expect((await c.checks.run()).claudeCli).toEqual({ status: "not_runnable", reason: "process_failed" });
  });

  it("mỗi mục có timeout riêng", async () => {
    const never = new Promise<never>(() => undefined);
    const { checks } = build({ github: () => never, claude: () => never, timeoutMs: { github: 5, claude: 5 } });
    expect(await checks.run()).toMatchObject({ github: { status: "fail", reason: "timeout" }, claudeCli: { status: "not_runnable", reason: "timeout" } });
  });

  it("reset về never và bỏ kết quả lần đang chạy", async () => {
    const gh = deferred<{ login: string }>();
    const { checks } = build({ github: () => gh.promise });
    const p = checks.run();
    checks.reset();
    expect(checks.current()).toEqual({ state: "never", last: null });
    gh.resolve({ login: "u" });
    await p;
    expect(checks.current()).toEqual({ state: "never", last: null });
  });

  it("execute reject bất ngờ không kẹt ở checking", async () => {
    const checks = new EnvironmentChecks({
      github: { checkAccess: async () => ({ login: "u" }) },
      claude: { check: async () => ({ status: "ok", version: "1" }) },
      ai: { selected: () => "claude-cli", check: async () => ({ provider: "claude-cli" }) },
      clock: { now: () => { throw new Error("clock"); } },
    });
    await expect(checks.run()).rejects.toThrow("clock");
    expect(checks.current()).toEqual({ state: "never", last: null });
  });
});

describe("072 AC-12 EnvironmentChecks có mục AI", () => {
  const apiOk: AiProviderCheck = { provider: "anthropic-api", api: { status: "ok", modelListed: true } };

  it("ba mục chạy song song; kết quả AI vào report", async () => {
    const gh = deferred<{ login: string }>();
    const cl = deferred<ClaudeCliCheck>();
    const ai = deferred<AiProviderCheck>();
    const { checks, calls, aiCalls } = build({ github: () => gh.promise, claude: () => cl.promise, ai: () => ai.promise });
    const p = checks.run();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual({ github: 1, claude: 1 });
    expect(aiCalls.check).toBe(1);
    ai.resolve(apiOk);
    gh.resolve({ login: "u" });
    cl.resolve({ status: "ok", version: null });
    expect((await p).ai).toEqual(apiOk);
  });

  it("mục AI treo quá lưới timeout → api fail unreachable timeout (provider đọc lại); hai mục kia không ảnh hưởng", async () => {
    const never = new Promise<never>(() => undefined);
    const { checks } = build({ ai: () => never, selected: () => "anthropic-api", timeoutMs: { ai: 5 } });
    expect(await checks.run()).toMatchObject({
      github: { status: "ok", login: "u" },
      claudeCli: { status: "ok", version: "1" },
      ai: { provider: "anthropic-api", api: { status: "fail", result: "unreachable", network: "timeout" } },
    });
    const cli = build({ ai: () => never, selected: () => "claude-cli", timeoutMs: { ai: 5 } });
    expect((await cli.checks.run()).ai).toEqual({ provider: "claude-cli" });
  });

  it("probe ném lỗi bất ngờ (async hay sync) → api fail unreachable network; run() không reject", async () => {
    const a = build({ ai: () => Promise.reject(new Error("boom https://litellm.corp-test.local")), selected: () => "anthropic-api" });
    const report = await a.checks.run();
    expect(report.ai).toEqual({ provider: "anthropic-api", api: { status: "fail", result: "unreachable", network: "network" } });
    expect(report.github).toEqual({ status: "ok", login: "u" });
    expect(JSON.stringify(report)).not.toContain("corp-test");
    const b = build({ ai: () => { throw new Error("sync"); }, selected: () => "anthropic-api" });
    expect((await b.checks.run()).ai).toMatchObject({ api: { result: "unreachable", network: "network" } });
    const c = build({ ai: () => Promise.reject(new Error("x")), selected: () => { throw new Error("db"); } });
    expect((await c.checks.run()).ai).toEqual({ provider: "claude-cli" });
  });

  it("lời gọi chồng dùng chung một lần chạy: probe AI gọi một lần", async () => {
    const ai = deferred<AiProviderCheck>();
    const { checks, aiCalls } = build({ ai: () => ai.promise });
    const a = checks.run();
    const b = checks.run();
    expect(b).toBe(a);
    ai.resolve(apiOk);
    await a;
    expect(aiCalls.check).toBe(1);
  });

  it("current() giữ ai của lần kiểm cuối (cả khi đang kiểm lại); reset() về never", async () => {
    let n = 0;
    const second = deferred<AiProviderCheck>();
    const { checks } = build({ ai: () => (n++ === 0 ? Promise.resolve(apiOk) : second.promise) });
    await checks.run();
    expect(checks.current().last?.ai).toEqual(apiOk);
    const p = checks.run();
    expect(checks.current()).toMatchObject({ state: "checking", last: { ai: apiOk } });
    second.resolve({ provider: "claude-cli" });
    await p;
    expect(checks.current().last?.ai).toEqual({ provider: "claude-cli" });
    checks.reset();
    expect(checks.current()).toEqual({ state: "never", last: null });
  });
});
