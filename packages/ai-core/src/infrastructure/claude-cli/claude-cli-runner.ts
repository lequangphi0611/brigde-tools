import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CliConfig } from "./cli-config.ts";
import { killProcessTree } from "./kill-process-tree.ts";

// Chạy Claude CLI cài trên máy người dùng (ADR-0003; chiến lược lấy từ p-quizzz). Dùng chung cho mọi tính năng AI.
// An toàn: không shell, nội dung đi qua stdin (không bao giờ ở argv), cwd là thư mục tạm rỗng (không CLAUDE.md,
// không file repo), model không có tool hay MCP server.

export type CliFailureReason = "timeout" | "bad_output" | "process_failed" | "aborted";

/** Một lần chạy thất bại. Adapter map sang lỗi của port mình. `stderrTail` chỉ để ghi log local khi chẩn đoán, không hiển thị UI. */
export class CliRunFailure extends Error {
  readonly hasCustomMessage: boolean;
  constructor(
    readonly reason: CliFailureReason,
    message?: string,
    readonly stderrTail: string = "",
  ) {
    super(message ?? reason);
    this.name = "CliRunFailure";
    this.hasCustomMessage = message !== undefined;
  }
}

/** Luôn nối SAU args của người dùng. */
export function fixedArgs(schema: object, systemPrompt: string): string[] {
  return [
    "-p",
    "--tools", "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--output-format", "json",
    "--json-schema", JSON.stringify(schema),
    "--system-prompt", systemPrompt,
  ];
}

const MAX_OUTPUT = 2_000_000;
const STDERR_TAIL = 4_000;
const EXIT_GRACE_MS = 300;
const START_FAILED = "Không chạy được Claude CLI (kiểm tra cấu hình)";

type Envelope = { type?: unknown; is_error?: boolean; structured_output?: unknown; result?: unknown; modelUsage?: Record<string, unknown>; usage?: { output_tokens?: unknown } | null };

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isObject(v: unknown): v is Envelope {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Với `--verbose`, output là mảng event; envelope là item `result` cuối cùng. */
function resultIn(v: unknown): Envelope | undefined {
  if (Array.isArray(v)) {
    for (let i = v.length - 1; i >= 0; i--) {
      const e: unknown = v[i];
      if (isObject(e) && e.type === "result") return e;
    }
    return undefined;
  }
  return isObject(v) ? v : undefined;
}

/** Envelope trong stdout. Script bọc CLI có thể in log riêng → lấy dòng cuối chứa object `type: "result"`. */
export function findEnvelope(stdout: string): Envelope | undefined {
  const whole = resultIn(tryParse(stdout.trim()));
  if (whole) return whole;
  const lines = stdout.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!.trim();
    if (!line.startsWith("{") && !line.startsWith("[")) continue;
    const found = resultIn(tryParse(line));
    if (found?.type === "result") return found;
  }
  return undefined;
}

/** 121: `outputTokens` lấy từ `usage.output_tokens` của envelope nếu hợp lệ. */
export type CliRunResult = { body: unknown; model: string | null; outputTokens?: number };

/** Kết quả `--output-format json`: structured output, hoặc JSON trong text result. Chưa validate theo schema. */
export function readCliResult(stdout: string): CliRunResult {
  const envelope = findEnvelope(stdout);
  if (!envelope) throw new CliRunFailure("bad_output");
  if (envelope.is_error) throw new CliRunFailure("process_failed");
  let body = envelope.structured_output;
  if (body === undefined && typeof envelope.result === "string") {
    const m = /\{[\s\S]*\}/.exec(envelope.result);
    try {
      body = m ? JSON.parse(m[0]) : undefined;
    } catch {
      body = undefined;
    }
  }
  const model = envelope.modelUsage ? (Object.keys(envelope.modelUsage)[0] ?? null) : null;
  const out = isObject(envelope.usage) ? (envelope.usage as { output_tokens?: unknown }).output_tokens : undefined;
  return typeof out === "number" && Number.isInteger(out) && out >= 0 ? { body, model, outputTokens: out } : { body, model };
}

export interface RunClaudeCliInput {
  config: Pick<CliConfig, "command" | "args" | "timeoutSeconds"> & Partial<Pick<CliConfig, "env">>;
  schema: object;
  systemPrompt: string;
  /** Toàn bộ user prompt. Chỉ đi qua stdin. */
  stdin: string;
  /** Huỷ (006b, ADR-0020): abort → kill cả cây process, ném `CliRunFailure("aborted")`. Đã abort trước khi gọi thì không spawn. */
  signal?: AbortSignal;
}

/** Chạy CLI một lần từ thư mục tạm rỗng. Ném `CliRunFailure`. */
export async function runClaudeCli(input: RunClaudeCliInput): Promise<CliRunResult> {
  const { config, signal } = input;
  if (signal?.aborted) throw new CliRunFailure("aborted");
  const cwd = await mkdtemp(join(tmpdir(), "ghit-ai-"));
  try {
    const stdout = await run(config.command, [...config.args, ...fixedArgs(input.schema, input.systemPrompt)], input.stdin, cwd, config.timeoutSeconds * 1000, config.env ?? {}, signal);
    return readCliResult(stdout);
  } finally {
    // Dọn dẹp là phụ: trên Windows thư mục có thể còn bị giữ (hook/process con của CLI chưa thoát, antivirus) → EPERM.
    // Không được để lỗi dọn dẹp thay thế kết quả dịch hoặc CliRunFailure thật. Thư mục tạm rỗng sót lại là vô hại.
    await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

function run(command: string, args: string[], stdin: string, cwd: string, timeoutMs: number, env: Record<string, string>, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, { cwd, env: { ...process.env, ...env }, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    } catch {
      reject(new CliRunFailure("process_failed", START_FAILED));
      return;
    }
    const out: Buffer[] = [];
    let size = 0;
    let err = "";
    let timedOut = false;
    let overflow = false;
    let aborted = false;
    const onAbort = () => {
      aborted = true;
      killProcessTree(child);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    child.stdout.on("data", (b: Buffer) => {
      if (overflow) return;
      size += b.length;
      if (size > MAX_OUTPUT) {
        overflow = true; // output quá lớn là output hỏng, không phải lỗi process
        killProcessTree(child);
      } else out.push(b);
    });
    // Giữ đuôi stderr để chẩn đoán (Task Scheduler: PATH, xác thực, encoding). Không đưa ra UI.
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (s: string) => {
      err = (err + s).slice(-STDERR_TAIL);
    });
    child.on("error", () => {
      cleanup();
      reject(new CliRunFailure(aborted ? "aborted" : "process_failed", aborted ? undefined : START_FAILED, err));
    });
    let settled = false;
    const settle = (code: number | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (aborted) return reject(new CliRunFailure("aborted", undefined, err));
      if (timedOut) return reject(new CliRunFailure("timeout", undefined, err));
      if (overflow) return reject(new CliRunFailure("bad_output", undefined, err));
      if (code !== 0) return reject(new CliRunFailure("process_failed", undefined, err));
      resolve(Buffer.concat(out).toString("utf8"));
    };
    child.on("close", settle);
    // Cháu có thể giữ pipe nên `close` không tới dù cha đã chết: khi đã chủ động kill, không chờ pipe quá một khoảng ngắn.
    child.on("exit", (code) => {
      if (!aborted && !timedOut && !overflow) return;
      setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        settle(code);
      }, EXIT_GRACE_MS).unref();
    });
    child.stdin.on("error", () => {}); // CLI có thể thoát trước khi đọc hết; 'close' sẽ báo
    child.stdin.end(stdin, "utf8");
  });
}

export type ClaudeCliProbeResult =
  | { readonly ok: true; readonly version: string | null }
  | { readonly ok: false; readonly reason: "not_found" | "timeout" | "process_failed" };

const PROBE_TIMEOUT_MS = 30_000;
const PROBE_MAX_STDOUT = 64 * 1024;
const VERSION_MAX_CHARS = 80;

/** Dòng đầu stdout, bỏ chuỗi CSI (`ESC [ … m`) rồi ký tự điều khiển, tối đa 80 ký tự in được; không có gì thì null. */
function cleanVersion(stdout: string): string | null {
  const first = stdout.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = first.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim().slice(0, VERSION_MAX_CHARS).trim();
  return cleaned === "" ? null : cleaned;
}

/**
 * Kiểm Claude CLI chạy được mà không gọi model (009, ADR-0019): `<command> <args> --version`.
 * Cùng quy tắc an toàn như `runClaudeCli` (không shell, cwd tạm rỗng, stdin rỗng, có timeout + kill) và không bao giờ trả stderr.
 * Không ném lỗi: mọi thất bại là `{ ok: false, reason }`. `options.timeoutMs` chỉ để test (mặc định 30 giây).
 */
export async function probeClaudeCliVersion(
  config: Pick<CliConfig, "command" | "args"> & Partial<Pick<CliConfig, "env">>,
  options: { timeoutMs?: number } = {},
): Promise<ClaudeCliProbeResult> {
  let cwd: string;
  try {
    cwd = await mkdtemp(join(tmpdir(), "ghit-ai-"));
  } catch {
    return { ok: false, reason: "process_failed" };
  }
  try {
    return await probe(config.command, [...config.args, "--version"], cwd, options.timeoutMs ?? PROBE_TIMEOUT_MS, config.env ?? {});
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

function probe(command: string, args: string[], cwd: string, timeoutMs: number, env: Record<string, string>): Promise<ClaudeCliProbeResult> {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { cwd, env: { ...process.env, ...env }, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    } catch {
      resolve({ ok: false, reason: "not_found" });
      return;
    }
    const out: Buffer[] = [];
    let size = 0;
    let timedOut = false;
    let settled = false;
    const finish = (r: ClaudeCliProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (b: Buffer) => {
      if (size >= PROBE_MAX_STDOUT) return;
      out.push(b.subarray(0, PROBE_MAX_STDOUT - size));
      size += b.length;
    });
    child.stderr.on("data", () => {}); // bỏ: không bao giờ trả stderr
    // Theo hợp đồng spec: mọi lỗi `error` của spawn (ENOENT, EACCES, ENOEXEC…) đều quy về `not_found`.
    child.on("error", () => finish({ ok: false, reason: "not_found" }));
    child.on("close", (code) => {
      if (timedOut) return finish({ ok: false, reason: "timeout" });
      if (code !== 0) return finish({ ok: false, reason: "process_failed" });
      finish({ ok: true, version: cleanVersion(Buffer.concat(out).toString("utf8")) });
    });
    child.stdin.on("error", () => {});
    child.stdin.end();
  });
}
