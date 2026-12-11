import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extractConfiguredModel, loadCliConfig, type AiCredential, type CliConfig } from "@app/ai-core";
import { CLI_CONFIG_FIELDS } from "@app/core-translate";
import { DEFAULT_CLAUDE_CLI_CONFIG } from "../../../../shared/infrastructure/app-config.ts";
import { dataDirSource, resolveDataDir } from "../../../../shared/infrastructure/data-dir.ts";
import { systemClock, type Clock } from "../../../../shared/ports/clock.port.ts";
import { PARITY_USAGE, parseParityArgv } from "./parity-args.ts";
import { createCallMeter, createCountingFetch, type FetchLike } from "./parity-measure.ts";
import {
  formatReportJson,
  formatSideBySide,
  reportDirName,
  sideResultFail,
  sideResultOk,
  SIDES,
  summarize,
  type CallRecord,
  type ParityRun,
  type SampleResult,
  type Side,
  type SideResult,
} from "./parity-report.ts";
import type { ParityRuntime, ParityRuntimeFactory, ParityStorageReason } from "./parity-runtime.ts";
import { listSamples, parseSampleBytes, sampleRequest, sampleStats } from "./parity-samples.ts";
import { formatParityStatusLine, statusFieldsOf, type ParityStatusFields } from "./status-line.ts";

export interface Sink {
  write(chunk: string): void;
}

export interface RunTranslateParityOptions {
  argv: readonly string[];
  /** Chỉ đọc biến của `dataDir` (APP_DATA_DIR, LOCALAPPDATA, XDG_DATA_HOME); không bao giờ đọc biến cho key/base URL. */
  env: Readonly<Record<string, string | undefined>>;
  /** Thư mục người dùng đứng khi gõ lệnh; đường dẫn tương đối tính theo đây. */
  cwd: string;
  platform?: string;
  homedir?: string;
  stdout: Sink;
  stderr: Sink;
  /** Chỗ lắp adapter (composition root ở `main.ts`, giả trong test). */
  runtime: ParityRuntimeFactory;
  /** Huỷ (Ctrl+C): dừng lần gọi đang chạy, không bắt đầu mẫu mới, ghi báo cáo dở, exit 130. */
  signal?: AbortSignal;
  /** Giờ của báo cáo (`startedAt`, `finishedAt`, tên thư mục mặc định). */
  clock?: Clock;
  /** Đồng hồ đo độ trễ (ms); mặc định `performance.now`. */
  elapsed?: () => number;
  /** `fetch` bên trong của phía API (mặc định `globalThis.fetch`); lệnh bọc nó bằng `fetch` đếm. */
  fetch?: FetchLike;
}

const STORAGE_EXIT: Record<ParityStorageReason, number> = { db_missing: 2, schema_outdated: 2, schema_too_new: 2, db_corrupt: 1, open_failed: 1 };
export const INTERRUPTED_EXIT = 130;

/** Giá trị `code` an toàn từ lỗi Node; không có hoặc lạ thì bỏ. */
function safeCode(e: unknown): string | undefined {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === "string" && /^[A-Za-z0-9_]+$/.test(c) ? c : undefined;
}

function abortError(): Error {
  return Object.assign(new Error("aborted"), { name: "AbortError" });
}

/** Lần gọi đang chạy lúc huỷ (lần cuối, nếu không `ok`) ghi `aborted` để không vào T3; các lần trước giữ nguyên. */
function markLastCallAborted(calls: readonly CallRecord[]): CallRecord[] {
  const last = calls.at(-1);
  if (last === undefined || last.result === "ok") return [...calls];
  return [...calls.slice(0, -1), { ...last, result: "aborted" }];
}

type OutputDir = { ok: true; dir: string } | { ok: false; exit: number; code: "output_exists" | "output_write"; errno?: string };

/** `--out`: chưa có thì tạo, có sẵn thì phải là thư mục rỗng. Mặc định: `<dataDir>/parity/<UTC>/`, thư mục lá phải mới. */
async function prepareOutputDir(out: string | undefined, dataDir: string, at: Date): Promise<OutputDir> {
  const writeFail = (e: unknown): OutputDir => {
    const errno = safeCode(e);
    return { ok: false, exit: 1, code: "output_write", ...(errno ? { errno } : {}) };
  };
  if (out !== undefined) {
    try {
      const entries = await readdir(out);
      return entries.length === 0 ? { ok: true, dir: out } : { ok: false, exit: 2, code: "output_exists" };
    } catch (e) {
      const errno = safeCode(e);
      if (errno === "ENOTDIR") return { ok: false, exit: 2, code: "output_exists" };
      if (errno !== "ENOENT") return writeFail(e);
    }
    try {
      await mkdir(out, { recursive: true });
      return { ok: true, dir: out };
    } catch (e) {
      return writeFail(e);
    }
  }
  const parent = path.join(dataDir, "parity");
  const dir = path.join(parent, reportDirName(at));
  try {
    await mkdir(parent, { recursive: true });
    await mkdir(dir);
    return { ok: true, dir };
  } catch (e) {
    return safeCode(e) === "EEXIST" ? { ok: false, exit: 2, code: "output_exists" } : writeFail(e);
  }
}

/** Điều phối `translate-parity` (070, D-3). Trả exit code; không đụng `process`. */
export async function runTranslateParity(options: RunTranslateParityOptions): Promise<number> {
  const { env, cwd, stdout, stderr, signal } = options;
  const platform = options.platform ?? process.platform;
  const homedir = options.homedir ?? os.homedir();
  const clock = options.clock ?? systemClock;
  const elapsed = options.elapsed ?? (() => performance.now());
  const fields: ParityStatusFields = {};

  const finish = (exit: number, outcome: "OK" | "FAIL", code?: string): number => {
    stdout.write(formatParityStatusLine({ outcome, ...(code !== undefined ? { code } : {}), fields }) + "\n");
    return exit;
  };
  const fail = (exit: number, code: string, extra: ParityStatusFields = {}): number => {
    Object.assign(fields, extra);
    return finish(exit, "FAIL", code);
  };

  // 1. argv. Lỗi ở đây thì chưa đọc gì.
  const parsed = parseParityArgv(options.argv);
  if ("help" in parsed) {
    stdout.write(PARITY_USAGE);
    return 0;
  }
  if ("usage" in parsed) {
    stderr.write(PARITY_USAGE);
    return fail(2, "usage");
  }
  const samplesDir = path.resolve(cwd, parsed.samplesDir);
  const configPath = parsed.config !== undefined ? path.resolve(cwd, parsed.config) : DEFAULT_CLAUDE_CLI_CONFIG;
  const outDir = parsed.out !== undefined ? path.resolve(cwd, parsed.out) : undefined;

  // 2. Bộ mẫu.
  const list = await listSamples(samplesDir);
  if (!list.ok) return fail(2, list.error);

  // 3. Cấu hình Claude CLI (cho cả hai phía).
  const loaded = await loadCliConfig(configPath);
  if (!loaded.ok) {
    const field = loaded.field !== undefined && CLI_CONFIG_FIELDS.some((f) => f === loaded.field) ? { field: loaded.field } : {};
    return fail(2, "translate:not_configured", field);
  }
  const config: CliConfig = loaded.config;

  // 4. dataDir, mở app.db chỉ đọc.
  const source = dataDirSource(env, platform);
  let dataDir: string;
  try {
    dataDir = resolveDataDir(env, platform, homedir);
  } catch {
    return fail(2, "data_dir_invalid", { data: source });
  }
  fields.data = source;
  const opened = options.runtime.open(dataDir);
  if (!opened.ok) return fail(STORAGE_EXIT[opened.reason], `storage:${opened.reason}`, opened.sqliteCode !== undefined ? { code: opened.sqliteCode } : {});
  const runtime: ParityRuntime = opened.runtime;

  try {
    // 5. Credential của chủ key app (Kho bí mật AI). `--model` thay model của key cho lần chạy này.
    const resolved = runtime.resolveAppCredential();
    if (!resolved.ok) return fail(2, `credential:${resolved.reason}`);
    const credential: AiCredential = { ...resolved.credential, ...(parsed.model !== undefined ? { model: parsed.model } : {}) };
    const requestedModel = credential.model ?? resolved.credential.model;

    // 6. Thư mục báo cáo.
    const startedAt = clock.now();
    const prepared = await prepareOutputDir(outDir, dataDir, startedAt);
    if (!prepared.ok) return fail(prepared.exit, prepared.code, prepared.errno ? { code: prepared.errno } : {});
    const reportDir = prepared.dir;

    // Hai translator không cache, mỗi phía bọc lớp đo; phía API đi qua `fetch` đếm.
    const counter = createCountingFetch(options.fetch ?? ((input, init) => globalThis.fetch(input, init)));
    const meter = createCallMeter({ elapsed, requestCount: counter.count });
    const built = options.runtime.buildTranslators({
      config,
      credential,
      ...(parsed.maxTokens !== undefined ? { maxOutputTokens: parsed.maxTokens } : {}),
      fetch: counter.fetch,
      measure: (side, provider) => meter.wrap(side, provider),
    });

    // 7. Từng mẫu theo thứ tự; mỗi mẫu CLI rồi API, tuần tự. Lỗi một phía không chặn phía kia hay mẫu kế.
    const samples: SampleResult[] = [];
    for (const file of list.files) {
      if (signal?.aborted) break;
      let bytes: Buffer;
      try {
        bytes = await readFile(path.join(samplesDir, file));
      } catch {
        samples.push({ file, segments: 0, srcChars: 0, jaChars: 0, inputError: "input_unreadable", source: [] });
        continue;
      }
      const sample = parseSampleBytes(bytes);
      if (!sample.ok) {
        samples.push({ file, segments: 0, srcChars: 0, jaChars: 0, inputError: sample.error, source: [] });
        continue;
      }
      const request = sampleRequest(sample.sample);
      const sides = {} as Record<Side, SideResult>;
      for (const side of SIDES) {
        meter.take();
        if (signal?.aborted) {
          // Bị ngắt trước khi phía này bắt đầu: ghi `aborted` (không gọi), không vào T1/T2/T3.
          sides[side] = sideResultFail(side, abortError(), 0, []);
          continue;
        }
        const t0 = elapsed();
        const ms = (): number => Math.max(0, Math.round(elapsed() - t0));
        try {
          const result = await built.translators[side].translate(request, signal ? { signal } : {});
          sides[side] = sideResultOk(result, ms(), meter.take());
        } catch (e) {
          const calls = meter.take();
          // Ctrl+C: tiến trình `claude` con cũng nhận SIGINT và có thể thoát trước listener huỷ của runner → provider ném
          // `process_failed` thay vì `aborted`. Đã huỷ thì ghi `aborted` (lần gọi đang chạy cũng `aborted`), không vào T1/T2/T3.
          sides[side] = signal?.aborted ? sideResultFail(side, abortError(), ms(), markLastCallAborted(calls)) : sideResultFail(side, e, ms(), calls);
        }
      }
      samples.push({ file, ...sampleStats(request), source: request.segments.map((s) => ({ id: s.id, text: s.text })), sides });
    }
    const interrupted = signal?.aborted === true;

    // 8. Ghi báo cáo, in đường dẫn và dòng trạng thái.
    const run: ParityRun = {
      startedAt: startedAt.toISOString(),
      finishedAt: clock.now().toISOString(),
      interrupted,
      cliConfiguredModel: extractConfiguredModel(config.args) || null,
      apiRequestedModel: requestedModel,
      apiMaxOutputTokens: built.apiMaxOutputTokens,
      ignored: list.ignored,
      samples,
    };
    Object.assign(fields, statusFieldsOf(summarize(samples, list.ignored)), { data: source });
    stdout.write(`Báo cáo: ${path.resolve(reportDir)}\n`);
    try {
      await writeFile(path.join(reportDir, "report.json"), formatReportJson(run), "utf8");
      await writeFile(path.join(reportDir, "side-by-side.txt"), formatSideBySide(run), "utf8");
    } catch (e) {
      const errno = safeCode(e);
      return fail(1, "output_write", errno ? { code: errno } : {});
    }
    return interrupted ? finish(INTERRUPTED_EXIT, "FAIL", "interrupted") : finish(0, "OK");
  } finally {
    try {
      runtime.close();
    } catch {
      // đang kết thúc; không để lỗi đóng che kết quả
    }
  }
}

/** Lớp ngoài cùng cho `main`: lỗi không lường trước vẫn ra một dòng trạng thái `internal`, không in message/stack. */
export async function runTranslateParitySafely(options: RunTranslateParityOptions): Promise<number> {
  try {
    return await runTranslateParity(options);
  } catch (e) {
    const name = e instanceof Error && /^[A-Za-z0-9_]+$/.test(e.name) ? e.name : undefined;
    try {
      options.stdout.write(formatParityStatusLine({ outcome: "FAIL", code: "internal", fields: name ? { code: name } : {} }) + "\n");
    } catch {
      // stdout hỏng: chỉ còn exit code
    }
    return 1;
  }
}
