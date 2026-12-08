import { ToastFailure, type Notifier } from "../../tools/translator/shared/ports/notifier.port.ts";

export const USAGE = `Cách dùng:
  pnpm -s toast-check [--port <n>]

  Gửi một toast thử qua PowerShell thật (Windows). Không đọc DB, không cần GH_HOST.
  Dòng cuối chỉ có mã và số: "[toast] OK ms=<n>" hoặc "[toast] FAIL reason=<mã>[ code=<n>]".
`;

export interface Sink {
  write(chunk: string): void;
}

export interface RunToastCheckOptions {
  argv: readonly string[];
  stdout: Sink;
  stderr: Sink;
  notifier: Notifier;
  /** Đo thời gian (ms); mặc định `performance.now`. */
  elapsedClock?: () => number;
}

/** Toast cố định của bước 0 trong bảng kiểm Windows (spec 007). */
export function checkToast(port: number) {
  return {
    title: "[007] Thử toast: Lỗi đăng nhập — tiếng Việt đúng dấu",
    body: "Issue mới · Dự án thử",
    openUrl: `http://localhost:${port}/`,
  };
}

function parsePort(argv: readonly string[]): number | null | "none" {
  if (argv.length === 0) return 4317;
  if (argv.length !== 2 || argv[0] !== "--port") return "none";
  if (!/^\d+$/.test(argv[1]!)) return "none";
  const n = Number(argv[1]);
  return n >= 1 && n <= 65535 ? n : "none";
}

/** Trả exit code: 0 gửi được, 1 gửi lỗi, 2 sai tham số. */
export async function runToastCheck(options: RunToastCheckOptions): Promise<number> {
  const { stdout, stderr, notifier } = options;
  const port = parsePort(options.argv);
  if (port === "none" || port === null) {
    stderr.write(USAGE);
    return 2;
  }
  const timer = options.elapsedClock ?? (() => performance.now());
  const started = timer();
  try {
    await notifier.notify(checkToast(port));
  } catch (e) {
    const failure = e instanceof ToastFailure ? e : null;
    const reason = failure?.reason ?? "internal";
    const code = failure?.exitCode !== undefined ? ` code=${failure.exitCode}` : "";
    stdout.write(`[toast] FAIL reason=${reason}${code}\n`);
    return 1;
  }
  stdout.write(`[toast] OK ms=${Math.max(0, Math.round(timer() - started))}\n`);
  return 0;
}
