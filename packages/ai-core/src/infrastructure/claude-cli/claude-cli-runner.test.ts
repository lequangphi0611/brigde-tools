import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { checkCliConfig } from "./cli-config.ts";
import { existsSync } from "node:fs";
import { fixedArgs, findEnvelope, probeClaudeCliVersion, readCliResult, runClaudeCli } from "./claude-cli-runner.ts";

const FAKE = fileURLToPath(new URL("./testing/fake-claude-cli.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "ghit-cli-test-"));
const schema = { type: "object", properties: { translation: { type: "string" } }, required: ["translation"] };
const SYSTEM = "translate";

function setup(mode: string, timeoutSeconds = 30, env?: Record<string, string>) {
  const record = join(dir, `${mode}-${Math.random()}.jsonl`);
  const config = { command: process.execPath, args: [FAKE, "--fake-mode", mode, "--fake-record", record], timeoutSeconds, ...(env ? { env } : {}) };
  const calls = () => readFileSync(record, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { run: (stdin: string) => runClaudeCli({ config, schema, systemPrompt: SYSTEM, stdin }), calls };
}

describe("runClaudeCli", () => {
  it("gửi nội dung qua stdin (không qua argv), cờ an toàn ở cuối, chạy từ thư mục tạm rỗng", async () => {
    const { run, calls } = setup("ok");
    const text = "<source>\nバグを修正してください `npm test`\n</source>";
    await expect(run(text)).resolves.toEqual({ body: { translation: "[vi] バグを修正してください `npm test`" }, model: "fake-model" });
    const [call] = calls();
    expect(call.argv.slice(-fixedArgs(schema, SYSTEM).length)).toEqual(fixedArgs(schema, SYSTEM));
    expect(call.argv[call.argv.indexOf("--tools") + 1]).toBe("");
    expect(call.argv.join(" ")).not.toContain("バグ");
    expect(call.stdin).toBe(text); // UTF-8 tiếng Nhật đi nguyên vẹn
    expect(call.cwd).toMatch(/ghit-ai-/);
  });

  it("truyền biến môi trường trong config cho process CLI", async () => {
    const { run, calls } = setup("ok", 30, { FAKE_ENV_PROBE: "C:\\claude\\settings.json" });
    await run("<source>a</source>");
    expect(calls()[0].envProbe).toBe("C:\\claude\\settings.json");
  });

  it("đọc được envelope khi script bọc in log trước", async () => {
    await expect(setup("wrapped").run("<source>a</source>")).resolves.toMatchObject({ body: { translation: "[vi] a" } });
  });

  it("map lỗi thành lý do ngắn, giữ đuôi stderr để chẩn đoán", async () => {
    await expect(setup("garbage").run("x")).rejects.toMatchObject({ reason: "bad_output" });
    await expect(setup("fail").run("x")).rejects.toMatchObject({ reason: "process_failed", stderrTail: "fake: not logged in\n" });
  });

  it("kill CLI bị treo khi hết thời gian", async () => {
    const started = Date.now();
    await expect(setup("hang", 10).run("x")).rejects.toMatchObject({ reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 20_000);

  it("AC-B15 abort sau khi spawn → CliRunFailure aborted nhanh, process giả đã chết", async () => {
    const record = join(dir, `hang-abort-${Math.random()}.jsonl`);
    const config = { command: process.execPath, args: [FAKE, "--fake-mode", "hang", "--fake-record", record], timeoutSeconds: 60 };
    const ac = new AbortController();
    const started = Date.now();
    const p = runClaudeCli({ config, schema, systemPrompt: SYSTEM, stdin: "x", signal: ac.signal });
    const assertion = expect(p).rejects.toMatchObject({ reason: "aborted" });
    await vi.waitFor(() => expect(existsSync(record)).toBe(true));
    ac.abort();
    await assertion;
    expect(Date.now() - started).toBeLessThan(2_000);
    const [call] = JSON.parse(`[${readFileSync(record, "utf8").trim().split("\n").join(",")}]`);
    expect(() => process.kill(call.pid, 0)).toThrow(expect.objectContaining({ code: "ESRCH" }));
    expect(existsSync(call.cwd)).toBe(false);
    expect(call.cwd).toMatch(/ghit-ai-/);
  });

  it("abort khi cháu giữ pipe (không có close) vẫn reject nhanh và dọn thư mục tạm", async () => {
    const record = join(dir, `orphan-${Math.random()}.jsonl`);
    const config = { command: process.execPath, args: [FAKE, "--fake-mode", "orphan", "--fake-record", record], timeoutSeconds: 60 };
    const ac = new AbortController();
    const started = Date.now();
    const p = runClaudeCli({ config, schema, systemPrompt: SYSTEM, stdin: "x", signal: ac.signal });
    const assertion = expect(p).rejects.toMatchObject({ reason: "aborted" });
    await vi.waitFor(() => expect(existsSync(record)).toBe(true));
    ac.abort();
    await assertion;
    expect(Date.now() - started).toBeLessThan(4_000);
    const [call] = JSON.parse(`[${readFileSync(record, "utf8").trim().split("\n").join(",")}]`);
    expect(existsSync(call.cwd)).toBe(false);
  });

  it("AC-B15 signal đã abort trước khi gọi → không spawn", async () => {
    const record = join(dir, `pre-abort-${Math.random()}.jsonl`);
    const config = { command: process.execPath, args: [FAKE, "--fake-record", record], timeoutSeconds: 30 };
    const ac = new AbortController();
    ac.abort();
    await expect(runClaudeCli({ config, schema, systemPrompt: SYSTEM, stdin: "x", signal: ac.signal })).rejects.toMatchObject({ reason: "aborted" });
    expect(existsSync(record)).toBe(false);
  });

  it("command không tồn tại → process_failed có thông báo hướng dẫn", async () => {
    await expect(
      runClaudeCli({ config: { command: join(dir, "nope.exe"), args: [], timeoutSeconds: 10 }, schema, systemPrompt: SYSTEM, stdin: "x" }),
    ).rejects.toMatchObject({ reason: "process_failed", message: "Không chạy được Claude CLI (kiểm tra cấu hình)" });
  });
});

describe("findEnvelope", () => {
  it("lấy item result cuối trong mảng event (--verbose)", () => {
    expect(findEnvelope(JSON.stringify([{ type: "system" }, { type: "result", result: "ok" }]))).toEqual({ type: "result", result: "ok" });
  });
});

describe("checkCliConfig", () => {
  it("điền mặc định", () => {
    expect(checkCliConfig({ command: "claude" })).toEqual({ ok: true, config: { command: "claude", args: [], timeoutSeconds: 300, concurrency: 2, maxInputChars: 30_000, env: {} } });
  });
  it("từ chối tên biến môi trường không hợp lệ", () => {
    expect(checkCliConfig({ command: "claude", env: { "BAD-NAME": "x" } }).ok).toBe(false);
  });
  it("từ chối cờ cấp tool hoặc cờ app tự đặt", () => {
    expect(checkCliConfig({ command: "claude", args: ["--dangerously-skip-permissions"] })).toMatchObject({ ok: false });
    expect(checkCliConfig({ command: "claude", args: ["--allowedTools=Bash"] })).toMatchObject({ ok: false });
    expect(checkCliConfig({ command: "claude", args: ["--model", "sonnet"] })).toMatchObject({ ok: true });
  });
  it("trên Windows từ chối .cmd/.bat", () => {
    expect(checkCliConfig({ command: "C:\\npm\\claude.cmd" }, "win32")).toMatchObject({ ok: false });
    expect(checkCliConfig({ command: "C:\\npm\\claude.cmd" }, "linux")).toMatchObject({ ok: true });
  });
});

describe("probeClaudeCliVersion (009 AC-20)", () => {
  const probeConfig = (mode: string, extra: string[] = []) => {
    const record = join(dir, `probe-${mode}-${Math.random()}.jsonl`);
    const config = { command: process.execPath, args: [FAKE, "--fake-mode", mode, "--fake-record", record, ...extra] };
    const calls = () => readFileSync(record, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    return { config, calls };
  };

  it("argv = args của cấu hình + --version (không -p, không cờ cố định), stdin rỗng, cwd tạm rỗng đã xoá sau đó", async () => {
    const { config, calls } = probeConfig("ok");
    await expect(probeClaudeCliVersion(config)).resolves.toEqual({ ok: true, version: "0.0.0-fake (Claude Code)" });
    const [call] = calls();
    // argv ghi lại không gồm đường dẫn script (args[0])
    expect(call.argv).toEqual([...config.args.slice(1), "--version"]);
    expect(call.argv).not.toContain("-p");
    expect(call.argv).not.toContain("--tools");
    expect(call.argv).not.toContain("--output-format");
    expect(call.stdin).toBe("");
    expect(call.cwd).toMatch(/ghit-ai-/);
    expect(existsSync(call.cwd)).toBe(false);
  });

  it("truyền env của cấu hình", async () => {
    const { config, calls } = probeConfig("ok");
    await probeClaudeCliVersion({ ...config, env: { FAKE_ENV_PROBE: "x" } });
    expect(calls()[0].envProbe).toBe("x");
  });

  it("làm sạch phiên bản: dòng đầu, bỏ ký tự điều khiển, tối đa 80 ký tự; stdout rỗng → version null", async () => {
    const long = "v".repeat(200);
    await expect(probeClaudeCliVersion(probeConfig("ok", ["--fake-version", `\u001b[1m2.1.0\u0007 (Claude Code)`]).config)).resolves.toEqual({ ok: true, version: "2.1.0 (Claude Code)" });
    await expect(probeClaudeCliVersion(probeConfig("ok", ["--fake-version", long]).config)).resolves.toEqual({ ok: true, version: "v".repeat(80) });
    await expect(probeClaudeCliVersion(probeConfig("ok", ["--fake-version", ""]).config)).resolves.toEqual({ ok: true, version: null });
  });

  it("command không tồn tại → not_found; exit ≠ 0 → process_failed (không trả stderr)", async () => {
    await expect(probeClaudeCliVersion({ command: join(dir, "nope.exe"), args: [] })).resolves.toEqual({ ok: false, reason: "not_found" });
    const r = await probeClaudeCliVersion(probeConfig("fail").config);
    expect(r).toEqual({ ok: false, reason: "process_failed" });
    expect(JSON.stringify(r)).not.toContain("not logged in");
  });

  it("hang → timeout (kill)", async () => {
    const started = Date.now();
    await expect(probeClaudeCliVersion(probeConfig("hang").config, { timeoutMs: 300 })).resolves.toEqual({ ok: false, reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe("readCliResult usage (121)", () => {
  const env = (usage: unknown) => JSON.stringify({ type: "result", structured_output: { a: 1 }, usage });
  it("lấy usage.output_tokens hợp lệ, bỏ qua giá trị khác", () => {
    expect(readCliResult(env({ output_tokens: 77 })).outputTokens).toBe(77);
    for (const u of [undefined, null, {}, { output_tokens: -1 }, { output_tokens: 1.2 }, { output_tokens: "3" }]) {
      expect(readCliResult(env(u)).outputTokens).toBeUndefined();
    }
  });
});
