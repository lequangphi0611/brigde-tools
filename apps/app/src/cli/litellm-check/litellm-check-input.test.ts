import { describe, expect, it } from "vitest";
import { baseUrlHash, basePathOf, parseLiteLlmCheckArgv, readLiteLlmCheckInput, validateBaseUrl, type TtyInput } from "./litellm-check-input.ts";

const KEY = "sk-admin-SECRET-123";

function sink() {
  const parts: string[] = [];
  return { write: (c: string) => void parts.push(c), text: () => parts.join("") };
}

function fakeStdin(isTTY: boolean, typed: string[] = []): TtyInput & { raw: boolean[] } {
  const listeners: ((c: string | Buffer) => void)[] = [];
  const raw: boolean[] = [];
  let next = 0;
  return {
    isTTY,
    raw,
    setRawMode: (m) => void raw.push(m),
    resume: () => {
      // gõ sau khi listener đã gắn
      queueMicrotask(() => {
        while (next < typed.length) {
          const t = typed[next++] as string;
          for (const l of [...listeners]) l(t);
          if (/[\r\n\u0003]/.test(t)) break;
        }
      });
    },
    pause: () => {},
    on: (_e, cb) => void listeners.push(cb),
    removeListener: (_e, cb) => void listeners.splice(listeners.indexOf(cb), 1),
  };
}

async function read(env: Record<string, string>, opts: { argv?: string[]; tty?: boolean; typed?: string[] } = {}) {
  const stdout = sink();
  const stderr = sink();
  const stdin = fakeStdin(opts.tty ?? false, opts.typed);
  const result = await readLiteLlmCheckInput({ argv: opts.argv ?? [], env, stdin, stdout, stderr });
  return { result, stdout: stdout.text(), stderr: stderr.text(), stdin };
}

const GOOD = { LITELLM_CHECK_BASE_URL: "https://litellm.noibo.example", LITELLM_CHECK_TOKEN: KEY };

describe("argv (AC-2)", () => {
  it.each([
    [["--token", "x"]],
    [["--key", "x"]],
    [["--base-url", "x"]],
    [["--model"]],
    [["--model", "a://b"]],
    [["--timeout", "4"]],
    [["--timeout", "301"]],
    [["--timeout", "abc"]],
    [["--lạ"]],
    [["positional"]],
  ])("%j -> usage", (argv) => {
    expect(parseLiteLlmCheckArgv(argv)).toEqual({ kind: "usage" });
  });
  it("hợp lệ; '--' của pnpm bị bỏ", () => {
    expect(parseLiteLlmCheckArgv(["--", "--model", "claude-sonnet-4-5", "--timeout", "30"])).toEqual({ kind: "ok", model: "claude-sonnet-4-5", timeoutSec: 30 });
    expect(parseLiteLlmCheckArgv([])).toEqual({ kind: "ok", model: undefined, timeoutSec: 60 });
    expect(parseLiteLlmCheckArgv(["--help"])).toEqual({ kind: "help" });
  });
});

describe("readLiteLlmCheckInput", () => {
  it("AC-1: thiếu token (không TTY) -> token_unset exit 2; rỗng/khoảng trắng cũng vậy", async () => {
    for (const t of [undefined, "", "   "]) {
      const { result, stdout, stderr } = await read({ LITELLM_CHECK_BASE_URL: GOOD.LITELLM_CHECK_BASE_URL, ...(t === undefined ? {} : { LITELLM_CHECK_TOKEN: t }) });
      expect(result).toEqual({ ok: false, exit: 2, code: "token_unset" });
      expect(stdout + stderr).not.toContain("noibo");
    }
  });
  it("AC-1: thiếu base URL -> base_url_unset", async () => {
    expect((await read({ LITELLM_CHECK_TOKEN: KEY })).result).toEqual({ ok: false, exit: 2, code: "base_url_unset" });
  });
  it.each(["http://litellm.noibo.example", "https://u:p@litellm.noibo.example", "https://litellm.noibo.example?a=1", "https://litellm.noibo.example#x", "litellm.noibo.example", "not a url"])(
    "AC-1: base URL %s -> base_url_invalid, output không chứa giá trị",
    async (url) => {
      const { result, stdout, stderr } = await read({ LITELLM_CHECK_BASE_URL: url, LITELLM_CHECK_TOKEN: KEY });
      expect(result).toEqual({ ok: false, exit: 2, code: "base_url_invalid" });
      expect(stdout + stderr).not.toContain(url);
    },
  );
  it("đầu vào hợp lệ, URL chuẩn hoá không có / cuối, model từ env", async () => {
    const { result } = await read({ LITELLM_CHECK_BASE_URL: "https://litellm.noibo.example/proxy/", LITELLM_CHECK_TOKEN: ` ${KEY} `, LITELLM_CHECK_MODEL: "claude-sonnet-4-5" });
    expect(result).toEqual({ ok: true, input: { baseUrl: "https://litellm.noibo.example/proxy", token: KEY, model: "claude-sonnet-4-5", timeoutSec: 60 } });
  });
  it("--model thắng env; model env sai -> usage", async () => {
    const a = await read({ ...GOOD, LITELLM_CHECK_MODEL: "claude-a" }, { argv: ["--model", "claude-b"] });
    expect(a.result).toMatchObject({ ok: true, input: { model: "claude-b" } });
    expect((await read({ ...GOOD, LITELLM_CHECK_MODEL: "a://b" })).result).toEqual({ ok: false, exit: 2, code: "usage" });
  });
  it("AC-2: usage ra stderr, --help ra stdout exit 0", async () => {
    const u = await read(GOOD, { argv: ["--token", KEY] });
    expect(u.result).toEqual({ ok: false, exit: 2, code: "usage" });
    expect(u.stderr).toContain("Cach dung");
    expect(u.stderr + u.stdout).not.toContain(KEY);
    const h = await read(GOOD, { argv: ["--help"] });
    expect(h.result).toEqual({ ok: false, exit: 0, code: null });
    expect(h.stdout).toContain("Cach dung");
  });
  it("AC-2: TTY hỏi key không hiện ký tự; Backspace xoá; model bỏ trống -> undefined", async () => {
    const { result, stdout, stderr, stdin } = await read({ LITELLM_CHECK_BASE_URL: GOOD.LITELLM_CHECK_BASE_URL }, { tty: true, typed: ["sk-adm", "x", "\u007f", "in-SECRET-123", "\r", "\r"] });
    expect(result).toEqual({ ok: true, input: { baseUrl: "https://litellm.noibo.example", token: KEY, model: undefined, timeoutSec: 60 } });
    expect(stdout + stderr).not.toContain("SECRET");
    expect(stdout + stderr).not.toContain("sk-adm");
    expect(stdin.raw).toContain(true);
    expect(stdin.raw.at(-1)).toBe(false);
  });
  it("AC-2: TTY hỏi model có hiện ký tự", async () => {
    const { result, stdout } = await read(GOOD, { tty: true, typed: ["claude-a", "\r"] });
    expect(result).toMatchObject({ ok: true, input: { model: "claude-a" } });
    expect(stdout).toContain("claude-a");
  });
  it("AC-2: Ctrl+C khi đang hỏi -> exit 130", async () => {
    const { result } = await read({ LITELLM_CHECK_BASE_URL: GOOD.LITELLM_CHECK_BASE_URL }, { tty: true, typed: ["sk", "\u0003"] });
    expect(result).toEqual({ ok: false, exit: 130, code: null });
  });
});

describe("băm và basePath (AC-11)", () => {
  it("băm 8 hex, ổn định theo URL chuẩn hoá", () => {
    expect(baseUrlHash("https://litellm.noibo.example/")).toMatch(/^[0-9a-f]{8}$/);
    expect(baseUrlHash("https://litellm.noibo.example/")).toBe(baseUrlHash("https://LITELLM.noibo.example"));
    expect(baseUrlHash("https://a.example")).not.toBe(baseUrlHash("https://b.example"));
  });
  // 067 AC-19: bảng vectơ GIỐNG HỆT contexts/ai-secrets/infrastructure/base-url-fingerprint.test.ts (hai bên khoá cùng một dấu vân).
  it.each([
    ["https://litellm.corp-test.local", "5afb497f"],
    ["https://litellm.corp-test.local/", "5afb497f"],
    ["https://LiteLLM.Corp-Test.local", "5afb497f"],
    ["https://litellm.corp-test.local/litellm", "fc9b99f2"],
    ["https://litellm.corp-test.local:8443/litellm/", "7d460090"],
  ])("vectơ dấu vân chung với 067: %s → %s", (input, hash) => {
    expect(baseUrlHash(input)).toBe(hash);
  });
  it("basePath", () => {
    expect(basePathOf("https://x.example")).toBe("none");
    expect(basePathOf("https://x.example/")).toBe("none");
    expect(basePathOf("https://x.example/proxy/v1")).toBe("v1");
    expect(basePathOf("https://x.example/v1/")).toBe("v1");
    expect(basePathOf("https://x.example/proxy")).toBe("other");
  });
  it("validateBaseUrl trả undefined cho URL xấu", () => {
    expect(validateBaseUrl("")).toBeUndefined();
    expect(validateBaseUrl("https://x.example/a/")).toBe("https://x.example/a");
  });
});
