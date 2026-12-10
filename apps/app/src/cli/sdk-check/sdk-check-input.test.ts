import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { baseUrlHash, parseSdkCheckArgv, readSdkCheckInput, USAGE, validateBaseUrl, type TtyInput } from "./sdk-check-input.ts";

function sinks() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: { write: (c: string) => void out.push(c) }, stderr: { write: (c: string) => void err.push(c) } };
}

class FakeStdin extends EventEmitter implements TtyInput {
  isTTY: boolean;
  raw = false;
  constructor(tty: boolean) {
    super();
    this.isTTY = tty;
  }
  setRawMode(m: boolean) {
    this.raw = m;
  }
  setEncoding() {}
  resume() {}
  pause() {}
}

const OK_ENV = { SDK_CHECK_BASE_URL: "https://litellm.noibo.example/v1", SDK_CHECK_TOKEN: "sk-admin-SECRET-123" };

describe("064 AC-1 đầu vào", () => {
  const run = async (env: Record<string, string>, argv: string[] = []) => {
    const s = sinks();
    const r = await readSdkCheckInput({ argv, env, stdin: new FakeStdin(false), stdout: s.stdout, stderr: s.stderr });
    return { r, text: s.out.join("") + s.err.join("") };
  };

  it("thiếu / rỗng / khoảng trắng token → token_unset exit 2", async () => {
    for (const t of [undefined, "", "   "]) {
      const { r } = await run({ SDK_CHECK_BASE_URL: OK_ENV.SDK_CHECK_BASE_URL, ...(t === undefined ? {} : { SDK_CHECK_TOKEN: t }) });
      expect(r).toEqual({ ok: false, exit: 2, code: "token_unset" });
    }
  });
  it("thiếu base URL → base_url_unset", async () => {
    expect((await run({ SDK_CHECK_TOKEN: "k" })).r).toEqual({ ok: false, exit: 2, code: "base_url_unset" });
  });
  it.each(["http://gw.example", "https://u:p@gw.example", "https://gw.example/?a=1", "https://gw.example/#f", "https://gw.example?", "gw.example", "/v1", "https://"])(
    "base URL sai %s → base_url_invalid, output không chứa giá trị",
    async (u) => {
      const { r, text } = await run({ SDK_CHECK_BASE_URL: u, SDK_CHECK_TOKEN: "sk-admin-SECRET-123" });
      expect(r).toEqual({ ok: false, exit: 2, code: "base_url_invalid" });
      expect(text).not.toContain("gw.example");
      expect(text).not.toContain("SECRET");
    },
  );
  it("hợp lệ → input, mặc định cờ", async () => {
    const { r } = await run(OK_ENV);
    expect(r).toMatchObject({ ok: true, input: { baseUrl: OK_ENV.SDK_CHECK_BASE_URL, token: OK_ENV.SDK_CHECK_TOKEN, args: { model: "sonnet", timeoutSec: 180, canaryTimeoutSec: 60, skipModels: false, raw: false } } });
  });
  it("băm base URL ổn định, bỏ / cuối", () => {
    expect(baseUrlHash("https://a.example/v1/")).toBe(baseUrlHash("https://a.example/v1"));
    expect(baseUrlHash("https://a.example")).toMatch(/^[0-9a-f]{8}$/);
    expect(validateBaseUrl("https://a.example/v1")).toBe("https://a.example/v1");
  });
});

describe("064 AC-2 argv và hỏi ẩn", () => {
  it.each([["--token", "x"], ["--key", "x"], ["--lạ"], ["--timeout", "5"], ["--timeout", "601"], ["--canary-timeout", "4"], ["--claude", "rel/claude"], ["--model"], ["--model", "https://x.example"], ["--model", "--raw"]])(
    "argv %j → usage exit 2, USAGE ra stderr, không echo giá trị",
    async (...argv) => {
      const s = sinks();
      const r = await readSdkCheckInput({ argv: argv.flat(), env: OK_ENV, stdin: new FakeStdin(false), stdout: s.stdout, stderr: s.stderr });
      expect(r).toEqual({ ok: false, exit: 2, code: "usage" });
      expect(s.err.join("")).toBe(USAGE);
      expect(s.out.join("")).toBe("");
    },
  );
  it("cờ hợp lệ", () => {
    expect(parseSdkCheckArgv(["--", "--model", "claude-x", "--timeout", "30", "--canary-timeout", "10", "--claude", "C:\\a\\claude.exe", "--skip-models", "--raw"])).toEqual({
      kind: "ok", args: { model: "claude-x", timeoutSec: 30, canaryTimeoutSec: 10, claudePath: "C:\\a\\claude.exe", skipModels: true, raw: true },
    });
    expect(parseSdkCheckArgv(["--help"])).toEqual({ kind: "help" });
  });

  it("TTY, token vắng: gõ key rồi Enter → không ký tự key nào ra output, raw mode bật rồi tắt", async () => {
    const s = sinks();
    const stdin = new FakeStdin(true);
    const p = readSdkCheckInput({ argv: [], env: { SDK_CHECK_BASE_URL: OK_ENV.SDK_CHECK_BASE_URL }, stdin, stdout: s.stdout, stderr: s.stderr });
    await new Promise((r) => setImmediate(r));
    expect(stdin.raw).toBe(true);
    stdin.emit("data", "sk-adm");
    stdin.emit("data", "xx\u007f\u007fin-SECRET\r");
    const r = await p;
    expect(r).toMatchObject({ ok: true, input: { token: "sk-admin-SECRET" } });
    expect(stdin.raw).toBe(false);
    const text = s.out.join("") + s.err.join("");
    expect(text).not.toMatch(/sk-|SECRET|adm/);
    expect(text).toContain("Nhập virtual key");
  });
  it("TTY, base URL vắng: hỏi có hiện ký tự; sai → base_url_invalid", async () => {
    const s = sinks();
    const stdin = new FakeStdin(true);
    const p = readSdkCheckInput({ argv: [], env: { SDK_CHECK_TOKEN: "k" }, stdin, stdout: s.stdout, stderr: s.stderr });
    await new Promise((r) => setImmediate(r));
    stdin.emit("data", "http://x\n");
    expect(await p).toEqual({ ok: false, exit: 2, code: "base_url_invalid" });
  });
  it("Ctrl+C khi đang hỏi → exit 130, không có input", async () => {
    const s = sinks();
    const stdin = new FakeStdin(true);
    const p = readSdkCheckInput({ argv: [], env: { SDK_CHECK_BASE_URL: OK_ENV.SDK_CHECK_BASE_URL }, stdin, stdout: s.stdout, stderr: s.stderr });
    await new Promise((r) => setImmediate(r));
    stdin.emit("data", "ab\u0003");
    expect(await p).toEqual({ ok: false, exit: 130, code: "cancelled" });
    expect(stdin.raw).toBe(false);
  });
  it("TTY, Enter ngay (rỗng) → token_unset", async () => {
    const s = sinks();
    const stdin = new FakeStdin(true);
    const p = readSdkCheckInput({ argv: [], env: { SDK_CHECK_BASE_URL: OK_ENV.SDK_CHECK_BASE_URL }, stdin, stdout: s.stdout, stderr: s.stderr });
    await new Promise((r) => setImmediate(r));
    stdin.emit("data", "\r");
    expect(await p).toEqual({ ok: false, exit: 2, code: "token_unset" });
  });
});
