/**
 * Báo cáo parity của `translate-parity` (070, D-6, D-7): kết quả từng mẫu, số liệu tóm tắt T1/T2/T3/G17, `report.json`,
 * `side-by-side.txt`. Hàm thuần, không I/O.
 *
 * Báo cáo chứa nội dung issue (nguồn + hai bản dịch) nên nhạy cảm như bộ mẫu. Không bao giờ có: token, base URL,
 * message lỗi (có thể chứa nội dung gateway), `stderrTail` của Claude CLI, trường thừa của file mẫu.
 */

import type { AiCallFailureReason } from "@app/ai-core";
import { protect, TranslationFailure, type TranslationResult } from "@app/core-translate";
import { countJapaneseChars } from "../translate-issue/issue-input.ts";
import type { SampleInputError } from "./parity-samples.ts";

export const REPORT_VERSION = 1;
export const SIDES = ["claude-cli", "anthropic-api"] as const;
export type Side = (typeof SIDES)[number];

/** Kết quả một lần gọi provider: `ok`, lý do của `AiCallFailure`, hoặc `internal` (lỗi khác). */
export type CallResult = "ok" | AiCallFailureReason | "internal";

export interface CallRecord {
  readonly ms: number;
  readonly result: CallResult;
  /** Số request HTTP của lần gọi (chỉ phía API; 2 = đã lùi sang JSON qua prompt). */
  readonly requests?: number;
}

export interface SideResult {
  readonly outcome: "ok" | "fail";
  /** `translate:<reason>` | `aborted` | `internal` (chỉ khi `fail`). */
  readonly code?: string;
  readonly detail?: string;
  /** Chỉ phía API: `diagnostic` đã lọc bởi provider (069). */
  readonly diagnostic?: string;
  /** Thời gian dịch cả mẫu ở phía này. */
  readonly ms: number;
  readonly calls: readonly CallRecord[];
  /** Model báo về (của lô đầu), `null` khi lỗi hoặc không có gì cần dịch. */
  readonly model: string | null;
  /** Chữ Nhật còn sót trong bản dịch (0 khi `fail`). */
  readonly jaLeft: number;
  /** Bản dịch theo id đoạn, chỉ khi `ok`. */
  readonly translations?: Readonly<Record<string, string>>;
}

export interface SegmentSource {
  readonly id: string;
  readonly text: string;
}

export interface SampleResult {
  /** Tên file (không đường dẫn). */
  readonly file: string;
  readonly segments: number;
  readonly srcChars: number;
  readonly jaChars: number;
  readonly inputError?: SampleInputError;
  /** Đoạn nguồn theo thứ tự request; chỉ dùng cho `side-by-side.txt`, không vào `report.json`. */
  readonly source: readonly SegmentSource[];
  /** Vắng khi `inputError`. */
  readonly sides?: Readonly<Record<Side, SideResult>>;
}

/**
 * Số ký tự kana/kanji còn trong các bản dịch, sau khi che phần giữ nguyên (code block, inline code, URL…). D-7.
 * Chỉ là số liệu, không làm lần dịch thất bại.
 */
export function countJaLeft(texts: Iterable<string>): number {
  let n = 0;
  for (const t of texts) n += countJapaneseChars(protect(t).masked);
  return n;
}

/** Kết quả một phía khi dịch xong. */
export function sideResultOk(result: TranslationResult, ms: number, calls: readonly CallRecord[]): SideResult {
  const translations: Record<string, string> = {};
  for (const s of result.segments) translations[s.id] = s.text;
  return { outcome: "ok", ms, calls, model: result.model, jaLeft: countJaLeft(Object.values(translations)), translations };
}

/**
 * Kết quả một phía khi dịch lỗi. `TranslationFailure` → `translate:<reason>` + `detail`; `diagnostic` (= `stderrTail`) chỉ giữ
 * ở phía API (đã lọc bởi 069) — `stderrTail` của Claude CLI có thể chứa đường dẫn/host nên bỏ. `AbortError` → `aborted`;
 * lỗi khác → `internal`. Message lỗi không bao giờ được giữ.
 */
export function sideResultFail(side: Side, error: unknown, ms: number, calls: readonly CallRecord[]): SideResult {
  const base = { outcome: "fail", ms, calls, model: null, jaLeft: 0 } as const;
  if (error instanceof TranslationFailure) {
    return {
      ...base,
      code: `translate:${error.reason}`,
      ...(error.detail !== undefined ? { detail: error.detail } : {}),
      ...(side === "anthropic-api" && error.stderrTail ? { diagnostic: error.stderrTail } : {}),
    };
  }
  if ((error as { name?: unknown } | null)?.name === "AbortError") return { ...base, code: "aborted" };
  return { ...base, code: "internal" };
}

/** Trung vị: phần tử giữa sau khi sắp tăng; số phần tử chẵn → trung bình hai phần tử giữa, làm tròn xuống. Rỗng → `null`. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : Math.floor((s[mid - 1]! + s[mid]!) / 2);
}

export interface MsStats {
  readonly median: number;
  readonly max: number;
}

function msStats(values: readonly number[]): MsStats | null {
  const m = median(values);
  return m === null ? null : { median: m, max: Math.max(...values) };
}

export interface SideSummary {
  /** Số mẫu có kết quả ở phía này (`ok` + `fail`; không tính lỗi đầu vào và `aborted`). */
  readonly translated: number;
  readonly ok: number;
  readonly fail: number;
  /** Số mẫu bị huỷ giữa chừng (Ctrl+C); không vào T1/T2/T3. */
  readonly aborted: number;
  /** T1: `ok / translated`, hai số thập phân; `null` khi không có mẫu nào. */
  readonly passRate: number | null;
  /** T1: số mẫu `ok` có `jaLeft > 0`. */
  readonly jaLeftSamples: number;
  /** T2: số lỗi theo `code/detail` (hoặc `code` khi không có detail), khoá sắp tăng. */
  readonly errors: Readonly<Record<string, number>>;
  /** T3: `ms` theo mẫu. */
  readonly msPerSample: MsStats | null;
  /** T3: `ms` theo lần gọi. */
  readonly msPerCall: MsStats | null;
}

export interface ApiSideSummary extends SideSummary {
  /** G17: số lần gọi có 2 request (đã lùi sang JSON qua prompt). */
  readonly fallbackCalls: number;
  /** Trung vị `ms` của lần gọi 1 request. */
  readonly msMedian1Request: number | null;
  /** Trung vị `ms` của lần gọi 2 request (lần lùi). */
  readonly msMedian2Requests: number | null;
  /** Số mẫu lỗi có `diagnostic` chứa `stop=max_tokens`. */
  readonly stopMaxTokens: number;
  /** Tập model gateway báo về, sắp tăng. */
  readonly modelsReported: readonly string[];
}

export interface ParitySummary {
  /** Số file mẫu (gồm cả mẫu lỗi đầu vào). */
  readonly samples: number;
  /** File không phải `*.json` trong thư mục mẫu. */
  readonly ignored: number;
  readonly inputErrors: number;
  readonly "claude-cli": SideSummary;
  readonly "anthropic-api": ApiSideSummary;
}

const errorKey = (r: SideResult): string => (r.detail !== undefined ? `${r.code}/${r.detail}` : r.code ?? "internal");
const isAborted = (r: SideResult): boolean => r.code === "aborted";

function sideSummary(results: readonly SideResult[]): SideSummary {
  const counted = results.filter((r) => !isAborted(r));
  const ok = counted.filter((r) => r.outcome === "ok");
  const fail = counted.filter((r) => r.outcome === "fail");
  const errorCounts = new Map<string, number>();
  for (const r of fail) errorCounts.set(errorKey(r), (errorCounts.get(errorKey(r)) ?? 0) + 1);
  const errors: Record<string, number> = {};
  for (const k of [...errorCounts.keys()].sort()) errors[k] = errorCounts.get(k)!;
  const calls = results.flatMap((r) => r.calls).filter((c) => c.result !== "aborted");
  return {
    translated: counted.length,
    ok: ok.length,
    fail: fail.length,
    aborted: results.length - counted.length,
    passRate: counted.length === 0 ? null : Math.round((ok.length / counted.length) * 100) / 100,
    jaLeftSamples: ok.filter((r) => r.jaLeft > 0).length,
    errors,
    msPerSample: msStats(counted.map((r) => r.ms)),
    msPerCall: msStats(calls.map((c) => c.ms)),
  };
}

function apiSideSummary(results: readonly SideResult[]): ApiSideSummary {
  const calls = results.flatMap((r) => r.calls).filter((c) => c.result !== "aborted");
  const fallback = calls.filter((c) => (c.requests ?? 0) >= 2);
  const single = calls.filter((c) => c.requests === 1);
  const counted = results.filter((r) => !isAborted(r));
  const models = new Set(counted.map((r) => r.model).filter((m): m is string => m !== null));
  return {
    ...sideSummary(results),
    fallbackCalls: fallback.length,
    msMedian1Request: median(single.map((c) => c.ms)),
    msMedian2Requests: median(fallback.map((c) => c.ms)),
    stopMaxTokens: counted.filter((r) => r.outcome === "fail" && (r.diagnostic ?? "").includes("stop=max_tokens")).length,
    modelsReported: [...models].sort(),
  };
}

/** Số liệu tóm tắt cho mỗi phía, trên các mẫu không lỗi đầu vào (D-7). */
export function summarize(samples: readonly SampleResult[], ignored: number): ParitySummary {
  const ofSide = (side: Side) => samples.flatMap((s) => (s.sides ? [s.sides[side]] : []));
  return {
    samples: samples.length,
    ignored,
    inputErrors: samples.filter((s) => s.inputError !== undefined).length,
    "claude-cli": sideSummary(ofSide("claude-cli")),
    "anthropic-api": apiSideSummary(ofSide("anthropic-api")),
  };
}

export interface ParityRun {
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly interrupted: boolean;
  /** Model trong `args` của cấu hình Claude CLI (`--model`), `null` khi không có. */
  readonly cliConfiguredModel: string | null;
  /** Model đã yêu cầu ở phía API: `--model` hoặc model của key. */
  readonly apiRequestedModel: string;
  /** `maxOutputTokens` của provider API (đã áp mặc định). */
  readonly apiMaxOutputTokens: number;
  readonly ignored: number;
  readonly samples: readonly SampleResult[];
}

function sideJson(side: Side, r: SideResult): Record<string, unknown> {
  return {
    outcome: r.outcome,
    ...(r.code !== undefined ? { code: r.code } : {}),
    ...(r.detail !== undefined ? { detail: r.detail } : {}),
    ...(side === "anthropic-api" && r.diagnostic !== undefined ? { diagnostic: r.diagnostic } : {}),
    ms: r.ms,
    calls: r.calls.map((c) => ({ ms: c.ms, result: c.result, ...(c.requests !== undefined ? { requests: c.requests } : {}) })),
    model: r.model,
    jaLeft: r.jaLeft,
    ...(r.outcome === "ok" && r.translations ? { translations: { ...r.translations } } : {}),
  };
}

/** Đối tượng của `report.json` (D-6). */
export function buildReport(run: ParityRun): Record<string, unknown> {
  return {
    version: REPORT_VERSION,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    interrupted: run.interrupted,
    cli: { configuredModel: run.cliConfiguredModel },
    api: { requestedModel: run.apiRequestedModel, maxOutputTokens: run.apiMaxOutputTokens },
    summary: summarize(run.samples, run.ignored),
    samples: run.samples.map((s) => ({
      file: s.file,
      segments: s.segments,
      srcChars: s.srcChars,
      jaChars: s.jaChars,
      ...(s.inputError !== undefined ? { inputError: s.inputError } : {}),
      ...(s.sides ? Object.fromEntries(SIDES.map((side) => [side, sideJson(side, s.sides![side])])) : {}),
    })),
  };
}

/** Nội dung `report.json`: UTF-8 không BOM, thụt 2, kết thúc bằng xuống dòng. */
export function formatReportJson(run: ParityRun): string {
  return JSON.stringify(buildReport(run), null, 2) + "\n";
}

const BOM = "﻿";

const ms = (s: MsStats | null): string => (s === null ? "-" : `trung vị ${s.median}, lớn nhất ${s.max}`);
const num = (n: number | null): string => (n === null ? "-" : String(n));

function summaryLines(label: Side, s: SideSummary): string[] {
  const errors = Object.entries(s.errors).map(([k, n]) => `${k} × ${n}`);
  return [
    `${label}: ok=${s.ok} fail=${s.fail}${s.aborted > 0 ? ` aborted=${s.aborted}` : ""} passRate=${s.passRate === null ? "-" : s.passRate.toFixed(2)} jaLeftSamples=${s.jaLeftSamples}`,
    `  ms theo mẫu: ${ms(s.msPerSample)}; ms theo lần gọi: ${ms(s.msPerCall)}`,
    `  Lỗi: ${errors.length === 0 ? "không" : errors.join(", ")}`,
  ];
}

function resultPart(side: Side, r: SideResult): string {
  const outcome = r.outcome === "ok" ? "ok" : errorKey(r);
  return `${side} ${outcome} ${r.ms} ms jaLeft=${r.jaLeft}`;
}

/** Nội dung `side-by-side.txt` (D-6): BOM UTF-8 (Notepad đọc đúng), tóm tắt, rồi mỗi mẫu một khối để admin chấm tay. */
export function formatSideBySide(run: ParityRun): string {
  const summary = summarize(run.samples, run.ignored);
  const api = summary["anthropic-api"];
  const lines: string[] = [
    "Báo cáo parity translate-parity (nội dung issue: không commit, không gửi đi)",
    `Bắt đầu: ${run.startedAt}  Kết thúc: ${run.finishedAt}${run.interrupted ? "  (bị ngắt giữa chừng)" : ""}`,
    `claude-cli: model trong cấu hình ${run.cliConfiguredModel ?? "(không đặt)"}`,
    `anthropic-api: model yêu cầu ${run.apiRequestedModel}, max_tokens ${run.apiMaxOutputTokens}, model báo về ${api.modelsReported.length === 0 ? "-" : api.modelsReported.join(", ")}`,
    `Mẫu: ${summary.samples} (lỗi đầu vào ${summary.inputErrors}, file bỏ qua ${summary.ignored})`,
    "",
    "Tóm tắt",
    ...summaryLines("claude-cli", summary["claude-cli"]),
    ...summaryLines("anthropic-api", api),
    `  Lùi JSON qua prompt: ${api.fallbackCalls} lần gọi; trung vị ms 1 request ${num(api.msMedian1Request)}, 2 request ${num(api.msMedian2Requests)}; stop=max_tokens ${api.stopMaxTokens}`,
  ];
  const total = run.samples.length;
  run.samples.forEach((s, i) => {
    lines.push("", `##### ${s.file} (${i + 1}/${total})`);
    if (s.inputError !== undefined || !s.sides) {
      lines.push(`(lỗi đầu vào: ${s.inputError ?? "internal"})`);
      return;
    }
    const sides = s.sides;
    for (const seg of s.source) {
      lines.push(`--- ${seg.id} | nguồn ---`, seg.text);
      for (const side of SIDES) {
        const r = sides[side];
        lines.push(`--- ${seg.id} | ${side} ---`);
        lines.push(r.outcome === "ok" ? (r.translations?.[seg.id] ?? "") : `(lỗi: ${r.code ?? "internal"}${r.detail !== undefined ? ` ${r.detail}` : ""})`);
      }
    }
    lines.push(`Kết quả: ${SIDES.map((side) => resultPart(side, sides[side])).join(" | ")}`);
    lines.push("Chấm (tốt hơn / ngang / kém hơn):");
  });
  return BOM + lines.join("\n") + "\n";
}

/** Tên thư mục báo cáo mặc định theo giờ UTC: `YYYYMMDDTHHmmssZ`. */
export function reportDirName(at: Date): string {
  if (Number.isNaN(at.getTime())) throw new Error("reportDirName: thời điểm không hợp lệ");
  return at.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "");
}
