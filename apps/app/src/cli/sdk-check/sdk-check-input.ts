import { createHash } from "node:crypto";
import path from "node:path";

export const USAGE = `Cách dùng:
  pnpm -s sdk-check [--model <tên>] [--timeout <10-600>] [--canary-timeout <5-300>] [--claude <đường dẫn tuyệt đối>] [--skip-models] [--raw]

  Đầu vào: biến SDK_CHECK_BASE_URL (https://…) và SDK_CHECK_TOKEN (virtual key). Nếu vắng và đang chạy trong terminal thì lệnh tự hỏi
  (key không hiện ký tự). Không có cờ nhận key hay base URL qua dòng lệnh.
  Dòng cuối chỉ có mã và số đếm. --raw in thêm stderr của Claude Code ra stderr (key vẫn bị che; có thể chứa host; không gửi lại).
`;

export const FAKE_TOKEN = "sdk-check-invalid-token";
export const CANARY_BASE_URL = "https://sdk-check.invalid";

export interface SdkCheckArgs {
  model: string;
  timeoutSec: number;
  canaryTimeoutSec: number;
  claudePath: string | undefined;
  skipModels: boolean;
  raw: boolean;
}

export type ParsedArgv = { kind: "ok"; args: SdkCheckArgs } | { kind: "help" } | { kind: "usage" };

function intIn(v: string | undefined, min: number, max: number): number | undefined {
  if (v === undefined || !/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return n >= min && n <= max ? n : undefined;
}

export function parseSdkCheckArgv(argv: readonly string[]): ParsedArgv {
  const list = argv.filter((a) => a !== "--");
  const args: SdkCheckArgs = { model: "sonnet", timeoutSec: 180, canaryTimeoutSec: 60, claudePath: undefined, skipModels: false, raw: false };
  for (let i = 0; i < list.length; i++) {
    const a = list[i] as string;
    if (a === "--help") return { kind: "help" };
    if (a === "--skip-models") args.skipModels = true;
    else if (a === "--raw") args.raw = true;
    else if (a === "--model" || a === "--timeout" || a === "--canary-timeout" || a === "--claude") {
      const v = list[i + 1];
      if (v === undefined || v.startsWith("--")) return { kind: "usage" };
      i++;
      if (a === "--model") {
        if (!/^[A-Za-z0-9._:/-]{1,64}$/.test(v) || v.includes("://")) return { kind: "usage" };
        args.model = v;
      } else if (a === "--timeout") {
        const n = intIn(v, 10, 600);
        if (n === undefined) return { kind: "usage" };
        args.timeoutSec = n;
      } else if (a === "--canary-timeout") {
        const n = intIn(v, 5, 300);
        if (n === undefined) return { kind: "usage" };
        args.canaryTimeoutSec = n;
      } else {
        if (!(path.posix.isAbsolute(v) || path.win32.isAbsolute(v))) return { kind: "usage" };
        args.claudePath = v;
      }
    } else return { kind: "usage" };
  }
  return { kind: "ok", args };
}

/** URL tuyệt đối `https:`, không user:pass@, không query, không fragment. Trả URL đã trim hoặc undefined. */
export function validateBaseUrl(raw: string): string | undefined {
  const s = raw.trim();
  if (s === "" || s.includes("?") || s.includes("#")) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.search !== "" || u.hash !== "" || u.host === "") return undefined;
    return s;
  } catch {
    return undefined;
  }
}

/** 8 ký tự hex đầu của sha256 của URL đã chuẩn hoá (`new URL(x).href` bỏ `/` cuối). */
export function baseUrlHash(url: string): string {
  return createHash("sha256").update(normalizeUrl(url)).digest("hex").slice(0, 8);
}

export function normalizeUrl(url: string): string {
  try {
    return new URL(url).href.replace(/\/$/, "");
  } catch {
    return url;
  }
}

export interface TtyInput {
  isTTY?: boolean;
  setRawMode?(mode: boolean): unknown;
  setEncoding?(enc: string): unknown;
  resume(): unknown;
  pause(): unknown;
  on(event: "data", cb: (chunk: string | Buffer) => void): unknown;
  removeListener(event: "data", cb: (chunk: string | Buffer) => void): unknown;
}
export interface Sink {
  write(chunk: string): void;
}

/** Đọc một dòng từ terminal ở raw mode; `echo=false` không ghi ký tự nào của giá trị ra output. `null` = Ctrl+C. */
export function readLine(stdin: TtyInput, out: Sink, label: string, echo: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    let buf = "";
    const finish = (v: string | null) => {
      stdin.removeListener("data", onData);
      stdin.setRawMode?.(false);
      stdin.pause();
      out.write("\n");
      resolve(v);
    };
    const onData = (chunk: string | Buffer) => {
      for (const ch of chunk.toString()) {
        if (ch === "\u0003") return finish(null);
        if (ch === "\r" || ch === "\n") return finish(buf);
        if (ch === "\u007f" || ch === "\b") {
          if (buf.length > 0) {
            buf = buf.slice(0, -1);
            if (echo) out.write("\b \b");
          }
        } else if (ch >= " ") {
          buf += ch;
          if (echo) out.write(ch);
        }
      }
    };
    out.write(label);
    stdin.setRawMode?.(true);
    stdin.setEncoding?.("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}

export interface ReadInputOptions {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  stdin: TtyInput;
  stdout: Sink;
  stderr: Sink;
}

export interface SdkCheckInput {
  args: SdkCheckArgs;
  baseUrl: string;
  token: string;
}

export type ReadInputResult = { ok: true; input: SdkCheckInput } | { ok: false; exit: number; code: string | null };

/** Đọc đầu vào theo D-2. Không bao giờ ghi giá trị đã nhập ra output; mọi lỗi chỉ là mã. */
export async function readSdkCheckInput(options: ReadInputOptions): Promise<ReadInputResult> {
  const { env, stdin, stdout, stderr } = options;
  const parsed = parseSdkCheckArgv(options.argv);
  if (parsed.kind === "help") {
    stdout.write(USAGE);
    return { ok: false, exit: 0, code: null };
  }
  if (parsed.kind === "usage") {
    stderr.write(USAGE);
    return { ok: false, exit: 2, code: "usage" };
  }
  const tty = stdin.isTTY === true;

  let baseRaw = (env["SDK_CHECK_BASE_URL"] ?? "").trim();
  if (baseRaw === "") {
    if (!tty) return { ok: false, exit: 2, code: "base_url_unset" };
    const v = await readLine(stdin, stdout, "Nhập base URL của LiteLLM (https://…): ", true);
    if (v === null) return { ok: false, exit: 130, code: "cancelled" };
    baseRaw = v.trim();
    if (baseRaw === "") return { ok: false, exit: 2, code: "base_url_unset" };
  }
  const baseUrl = validateBaseUrl(baseRaw);
  if (baseUrl === undefined) return { ok: false, exit: 2, code: "base_url_invalid" };

  let token = (env["SDK_CHECK_TOKEN"] ?? "").trim();
  if (token === "") {
    if (!tty) return { ok: false, exit: 2, code: "token_unset" };
    const v = await readLine(stdin, stdout, "Nhập virtual key (không hiện ký tự): ", false);
    if (v === null) return { ok: false, exit: 130, code: "cancelled" };
    token = v.trim();
    if (token === "") return { ok: false, exit: 2, code: "token_unset" };
  }
  return { ok: true, input: { args: parsed.args, baseUrl, token } };
}
