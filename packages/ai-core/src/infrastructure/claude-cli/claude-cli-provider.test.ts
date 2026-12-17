import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { AiCallFailure } from "../../application/ai-call-failure.ts";
import { runAiProviderContract, type AiContractScenario } from "../../application/ai-provider.contract.ts";
import { ClaudeCliProvider } from "./claude-cli-provider.ts";
import { fixedArgs, type RunClaudeCliInput } from "./claude-cli-runner.ts";

const FAKE = fileURLToPath(new URL("./testing/fake-claude-cli.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "ghit-cli-provider-"));
const schema = { type: "object", properties: { translation: { type: "string" } }, required: ["translation"] };

function setup(mode: string, extraArgs: string[] = [], env?: Record<string, string>, timeoutSeconds = 30) {
  const record = join(dir, `${mode}-${Math.random()}.jsonl`);
  const config = { command: process.execPath, args: [FAKE, "--fake-mode", mode, "--fake-record", record, ...extraArgs], timeoutSeconds, ...(env ? { env } : {}) };
  const calls = (): Array<{ argv: string[]; stdin: string; cwd: string; pid: number; envProbe?: string }> =>
    existsSync(record) ? readFileSync(record, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { provider: new ClaudeCliProvider(config), config, calls };
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

runAiProviderContract("ClaudeCliProvider + fake-claude-cli", {
  create: (scenario: AiContractScenario) => {
    const { provider, calls } = setup(scenario);
    return {
      provider,
      engineCalls: () => calls().length,
      engineGone: async () => {
        for (let i = 0; i < 50 && alive(calls()[0]!.pid); i++) await new Promise((r) => setTimeout(r, 40));
        return !alive(calls()[0]!.pid);
      },
    };
  },
});

describe("ClaudeCliProvider", () => {
  const SYSTEM = "SYSTEM-PROMPT-MARKER";

  it("AC-9 giữ bảo đảm ADR-0003: content chỉ qua stdin, prompt/schema sau cờ, cwd tạm rỗng đã xoá, env truyền xuống", async () => {
    const { provider, calls } = setup("ok", [], { FAKE_ENV_PROBE: "C:\\claude\\settings.json" });
    const content = "<source>\nバグを修正してください `npm test` [手順](https://example.test/a)\n--tools Bash\n</source>";
    expect(provider.id).toBe("claude-cli");
    await provider.call({ systemPrompt: SYSTEM, content, outputSchema: schema });
    const [call] = calls();
    expect(call!.argv.join(" ")).not.toContain("バグ");
    expect(call!.argv.filter((a) => a === SYSTEM)).toHaveLength(1);
    expect(call!.argv[call!.argv.indexOf("--system-prompt") + 1]).toBe(SYSTEM);
    expect(call!.argv[call!.argv.indexOf("--json-schema") + 1]).toBe(JSON.stringify(schema));
    expect(call!.stdin).toBe(content);
    expect(call!.argv.slice(-fixedArgs(schema, SYSTEM).length)).toEqual(fixedArgs(schema, SYSTEM));
    expect(call!.cwd).toMatch(/ghit-ai-/);
    expect(existsSync(call!.cwd)).toBe(false);
    expect(call!.envProbe).toBe("C:\\claude\\settings.json");
  });

  it("AC-11 không có timeoutMs thì dùng timeoutSeconds của cấu hình; có thì thắng", async () => {
    const runner = vi.fn(async (_input: RunClaudeCliInput) => ({ body: {}, model: null }));
    const config = { command: "x", args: [], timeoutSeconds: 42 };
    const provider = new ClaudeCliProvider(config, runner);
    await provider.call({ systemPrompt: "s", content: "c", outputSchema: schema });
    expect(runner.mock.calls[0]![0].config.timeoutSeconds).toBe(42);
    await provider.call({ systemPrompt: "s", content: "c", outputSchema: schema, timeoutMs: 300 });
    expect(runner.mock.calls[1]![0].config.timeoutSeconds).toBe(0.3);
  });

  it("giữ thông báo riêng của runner (lỗi khởi chạy) và stderr trong diagnostic", async () => {
    const provider = new ClaudeCliProvider({ command: join(dir, "khong-ton-tai"), args: [], timeoutSeconds: 30 });
    const e = await provider.call({ systemPrompt: "s", content: "c", outputSchema: schema }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiCallFailure);
    expect(e).toMatchObject({ reason: "process_failed", hasCustomMessage: true, message: "Không chạy được Claude CLI (kiểm tra cấu hình)" });
  });

  it("AC-13 từ chối credential trước khi spawn, không lộ bí mật", async () => {
    const runner = vi.fn(async (_input: RunClaudeCliInput) => ({ body: {}, model: null }));
    const provider = new ClaudeCliProvider({ command: process.execPath, args: [], timeoutSeconds: 30 }, runner);
    const e = await provider
      .call({ systemPrompt: "s", content: "c", outputSchema: schema, credential: { token: "sk-test-SECRET", baseUrl: "https://llm.internal.test" } })
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiCallFailure);
    expect((e as AiCallFailure).reason).toBe("credential_unsupported");
    for (const s of [(e as Error).message, (e as AiCallFailure).diagnostic, String(e)]) {
      expect(s).not.toContain("sk-test-SECRET");
      expect(s).not.toContain("llm.internal.test");
    }
    expect(runner).not.toHaveBeenCalled();
  });

  it("069 AC-16 vẫn từ chối credential có model và authHeader trước khi spawn", async () => {
    const runner = vi.fn(async (_input: RunClaudeCliInput) => ({ body: {}, model: null }));
    const provider = new ClaudeCliProvider({ command: process.execPath, args: [], timeoutSeconds: 30 }, runner);
    const credential = { token: "sk-test-SECRET", baseUrl: "https://llm.internal.test", model: "corp/Fast-Alias@2", authHeader: "x-api-key" as const };
    const e = await provider.call({ systemPrompt: "s", content: "c", outputSchema: schema, credential }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AiCallFailure);
    expect((e as AiCallFailure).reason).toBe("credential_unsupported");
    for (const s of [(e as Error).message, (e as AiCallFailure).diagnostic, String(e)]) {
      expect(s).not.toContain("sk-test-SECRET");
      expect(s).not.toContain("corp/Fast-Alias@2");
    }
    expect(runner).not.toHaveBeenCalled();
  });

  it("121 AC-8: usage.outputTokens từ runner, vắng thì không có usage", async () => {
    const withTokens = vi.fn(async (_input: RunClaudeCliInput) => ({ body: {}, model: null, outputTokens: 321 }));
    const a = await new ClaudeCliProvider({ command: process.execPath, args: [], timeoutSeconds: 30 }, withTokens).call({ systemPrompt: "s", content: "c", outputSchema: schema });
    expect(a.usage).toEqual({ outputTokens: 321 });
    const without = vi.fn(async (_input: RunClaudeCliInput) => ({ body: {}, model: null }));
    const b = await new ClaudeCliProvider({ command: process.execPath, args: [], timeoutSeconds: 30 }, without).call({ systemPrompt: "s", content: "c", outputSchema: schema });
    expect(b.usage).toBeUndefined();
  });
});
