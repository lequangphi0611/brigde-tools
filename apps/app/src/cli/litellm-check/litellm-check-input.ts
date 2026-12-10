import { createHash } from "node:crypto";

/** Đầu vào của `litellm-check` (064, D-2): argv, biến môi trường, hỏi tại terminal. Không bao giờ ghi giá trị đã nhập ra output. */

export const USAGE = `Cach dung:
  pnpm -s litellm-check [--model <ten>] [--timeout <5-300 giay moi request>]

  Dau vao: LITELLM_CHECK_BASE_URL (https://..., khong kem /v1), LITELLM_CHECK_TOKEN (virtual key), LITELLM_CHECK_MODEL (hoac --model).
  Neu vang va dang chay trong terminal thi lenh tu hoi (key khong hien ky tu). Khong co co nhan key hay base URL qua dong lenh.
  Bo trong model: chi liet ke model va chay phep thu loi re. Dong output chi co ma va so dem.
`;

export interface LiteLlmCheckInput {
  baseUrl: string;
  token: string;
  /** `undefined` = chế độ chỉ liệt kê. */
  model: string | undefined;
  timeoutSec: number;
}

export type ParsedArgv = { kind: "ok"; model: string | undefined; timeoutSec: number } | { kind: "help" } | { kind: "usage" };

const MODEL_PATTERN = /^[A-Za-z0-9._:/@-]{1,128}$/;

export function isValidModelArg(v: string): boolean {
  return MODEL_PATTERN.test(v) && !v.includes("://");
}

export function parseLiteLlmCheckArgv(argv: readonly string[]): ParsedArgv {
  const list = argv.filter((a) => a !== "--");
  let model: string | undefined;
  let timeoutSec = 60;
  for (let i = 0; i < list.length; i++) {
    const a = list[i] as string;
    if (a === "--help") return { kind: "help" };
    if (a === "--model" || a === "--timeout") {
      const v = list[i + 1];
      if (v === undefined || v.startsWith("--")) return { kind: "usage" };
      i++;
      if (a === "--model") {
        if (!isValidModelArg(v)) return { kind: "usage" };
        model = v;
      } else {
        if (!/^\d{1,4}$/.test(v)) return { kind: "usage" };
        const n = Number(v);
        if (n < 5 || n > 300) return { kind: "usage" };
        timeoutSec = n;
      }
    } else return { kind: "usage" };
  }
  return { kind: "ok", model, timeoutSec };
}

/** URL tuyệt đối `https:`, không user:pass@, không query, không fragment. Trả URL chuẩn hoá (không `/` cuối) hoặc `undefined`. */
export function validateBaseUrl(raw: string): string | undefined {
  const s = raw.trim();
  if (s === "" || s.includes("?") || s.includes("#")) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.search !== "" || u.hash !== "" || u.host === "") return undefined;
    return normalizeUrl(s);
  } catch {
    return undefined;
  }
}

/** `new URL(x).href` bỏ `/` cuối. */
export function normalizeUrl(url: string): string {
  try {
    return new URL(url).href.replace(/\/$/, "");
  } catch {
    return url;
  }
}

/** 8 hex đầu của sha256 của URL đã chuẩn hoá. */
export function baseUrlHash(url: string): string {
  return createHash("sha256").update(normalizeUrl(url)).digest("hex").slice(0, 8);
}

export type BasePath = "none" | "v1" | "other";

export function basePathOf(url: string): BasePath {
  try {
    const p = new URL(url).pathname.replace(/\/+$/, "");
    return p === "" ? "none" : /(^|\/)v1$/.test(p) ? "v1" : "other";
  } catch {
    return "other";
  }
}

export interface TtyInput {
  isTTY?: boolean;
  setRawMode?(mode: boolean): unknown;
  setEncoding?(enc: BufferEncoding): unknown;
  resume(): unknown;
  pause(): unknown;
  on(event: "data", cb: (chunk: string | Buffer) => void): unknown;
  removeListener(event: "data", cb: (chunk: string | Buffer) => void): unknown;
}
export interface Sink {
  write(chunk: string): void;
}

/** Đọc một dòng ở raw mode; `echo=false` không ghi ký tự nào của giá trị ra output. `null` = Ctrl+C. */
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

export type ReadInputResult = { ok: true; input: LiteLlmCheckInput } | { ok: false; exit: number; code: string | null };

export async function readLiteLlmCheckInput(options: ReadInputOptions): Promise<ReadInputResult> {
  const { env, stdin, stdout, stderr } = options;
  const parsed = parseLiteLlmCheckArgv(options.argv);
  if (parsed.kind === "help") {
    stdout.write(USAGE);
    return { ok: false, exit: 0, code: null };
  }
  if (parsed.kind === "usage") {
    stderr.write(USAGE);
    return { ok: false, exit: 2, code: "usage" };
  }
  const tty = stdin.isTTY === true;

  let baseRaw = (env["LITELLM_CHECK_BASE_URL"] ?? "").trim();
  if (baseRaw === "") {
    if (!tty) return { ok: false, exit: 2, code: "base_url_unset" };
    const v = await readLine(stdin, stdout, "Nhap base URL cua LiteLLM (https://..., khong kem /v1): ", true);
    if (v === null) return { ok: false, exit: 130, code: null };
    baseRaw = v.trim();
    if (baseRaw === "") return { ok: false, exit: 2, code: "base_url_unset" };
  }
  const baseUrl = validateBaseUrl(baseRaw);
  if (baseUrl === undefined) return { ok: false, exit: 2, code: "base_url_invalid" };

  let token = (env["LITELLM_CHECK_TOKEN"] ?? "").trim();
  if (token === "") {
    if (!tty) return { ok: false, exit: 2, code: "token_unset" };
    const v = await readLine(stdin, stdout, "Nhap virtual key (khong hien ky tu): ", false);
    if (v === null) return { ok: false, exit: 130, code: null };
    token = v.trim();
    if (token === "") return { ok: false, exit: 2, code: "token_unset" };
  }

  let model = parsed.model;
  if (model === undefined) {
    const fromEnv = (env["LITELLM_CHECK_MODEL"] ?? "").trim();
    if (fromEnv !== "") {
      if (!isValidModelArg(fromEnv)) {
        stderr.write(USAGE);
        return { ok: false, exit: 2, code: "usage" };
      }
      model = fromEnv;
    } else if (tty) {
      const v = await readLine(stdin, stdout, "Nhap model (bo trong de chi liet ke model): ", true);
      if (v === null) return { ok: false, exit: 130, code: null };
      const t = v.trim();
      if (t !== "") {
        if (!isValidModelArg(t)) {
          stderr.write(USAGE);
          return { ok: false, exit: 2, code: "usage" };
        }
        model = t;
      }
    }
  }
  return { ok: true, input: { baseUrl, token, model, timeoutSec: parsed.timeoutSec } };
}
