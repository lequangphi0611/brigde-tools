/**
 * Đối số dòng lệnh của `translate-parity` (070, D-2). Hàm thuần, không I/O.
 * Không có cờ nhận key hay base URL (key trên dòng lệnh vào lịch sử shell): mọi cờ lạ, kể cả `--key`, `--token`,
 * `--base-url`, đều là `usage`. Kết quả không bao giờ giữ giá trị bị từ chối.
 */

import { MAX_SAMPLES } from "./parity-samples.ts";

export const PARITY_USAGE = `Cách dùng:
  pnpm -s translate-parity <thư mục mẫu> [--config <path>] [--out <thư mục>] [--model <tên>] [--max-tokens <n>]
  pnpm -s translate-parity --help

  <thư mục mẫu>  các file *.json ngay trong thư mục (tối đa ${MAX_SAMPLES} file), mỗi file xuất bằng:
                 gh issue view <số> --repo <owner/repo> --json title,body,comments > <số>.json
  --config       cấu hình Claude CLI cho cả hai phía (maxInputChars, timeoutSeconds); mặc định như translate-issue
  --out          thư mục báo cáo (chưa có hoặc rỗng); mặc định <dataDir>/parity/<giờ UTC>/
  --model        model cho phía API trong lần chạy này (mặc định: model của key app trong Kho bí mật AI)
  --max-tokens   trần token output của phía API, 1024–64000 (mặc định của provider)

  Key và base URL chỉ lấy từ Kho bí mật AI (chủ key app), không nhận qua dòng lệnh hay biến môi trường.
  Báo cáo chứa nội dung issue: nhạy cảm như bộ mẫu, không commit, không gửi đi.
`;

export const MAX_TOKENS_MIN = 1_024;
export const MAX_TOKENS_MAX = 64_000;

export interface ParityArgs {
  /** Như người dùng gõ (chưa resolve theo cwd). */
  readonly samplesDir: string;
  readonly config?: string;
  readonly out?: string;
  /** Đã bỏ khoảng trắng đầu/cuối và đã kiểm. */
  readonly model?: string;
  readonly maxTokens?: number;
}

export type ParsedParityArgs = { readonly help: true } | { readonly usage: true } | ({ readonly ok: true } & ParityArgs);

type ValueFlag = "--config" | "--out" | "--model" | "--max-tokens";
const VALUE_FLAGS: ReadonlySet<string> = new Set<ValueFlag>(["--config", "--out", "--model", "--max-tokens"]);

/**
 * Model ghi đè: như `parseAiKeyModel` của Kho bí mật AI (bỏ khoảng trắng đầu/cuối, 1–200 code point, không ký tự điều khiển)
 * và không chứa `://` (chặn dán nhầm URL). Không hợp lệ → `undefined`.
 */
export function parseModelOverride(raw: string): string | undefined {
  const m = raw.trim();
  const length = [...m].length;
  if (length < 1 || length > 200) return undefined;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(m)) return undefined;
  if (m.includes("://")) return undefined;
  return m;
}

/** Số nguyên thập phân trong [1024, 64000]; ngoài ra → `undefined`. */
export function parseMaxTokens(raw: string): number | undefined {
  if (!/^[0-9]{1,6}$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= MAX_TOKENS_MIN && n <= MAX_TOKENS_MAX ? n : undefined;
}

/** `--` bị bỏ qua (pnpm chuyển tiếp). Cờ lặp lại, thiếu giá trị, giá trị bắt đầu bằng `--`, hơn một thư mục mẫu → `usage`. */
export function parseParityArgv(argv: readonly string[]): ParsedParityArgs {
  const args = argv.filter((a) => a !== "--");
  const values = new Map<ValueFlag, string>();
  let samplesDir: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--help" || a === "-h") return { help: true };
    if (VALUE_FLAGS.has(a)) {
      const v = args[i + 1];
      if (v === undefined || v.startsWith("--") || values.has(a as ValueFlag)) return { usage: true };
      values.set(a as ValueFlag, v);
      i++;
    } else if (a.startsWith("-") || samplesDir !== undefined) {
      return { usage: true };
    } else {
      samplesDir = a;
    }
  }
  if (samplesDir === undefined || samplesDir === "") return { usage: true };

  const rawModel = values.get("--model");
  const model = rawModel === undefined ? undefined : parseModelOverride(rawModel);
  if (rawModel !== undefined && model === undefined) return { usage: true };
  const rawMaxTokens = values.get("--max-tokens");
  const maxTokens = rawMaxTokens === undefined ? undefined : parseMaxTokens(rawMaxTokens);
  if (rawMaxTokens !== undefined && maxTokens === undefined) return { usage: true };
  const config = values.get("--config");
  const out = values.get("--out");
  return {
    ok: true,
    samplesDir,
    ...(config !== undefined ? { config } : {}),
    ...(out !== undefined ? { out } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
  };
}
