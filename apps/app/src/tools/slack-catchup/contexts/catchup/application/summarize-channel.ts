import { CHANNEL_NOTES_SCHEMA, parseChunkOutput, type CheckedPoint, type ChunkCheck, type NoteGroup, type ThreadVerdict } from "../domain/channel-notes.ts";
import type { ChannelTranscript } from "../domain/channel-transcript.ts";
import { DEFAULT_CHUNK_CHARS, planSummaryChunks, retryChunkOf, type SummaryChunk } from "../domain/summary-chunks.ts";
import { SUMMARY_SYSTEM_PROMPT, summaryContent, type CatchupReader } from "../domain/summary-prompt.ts";
import type { VnDateWindow } from "../domain/vn-date-window.ts";
import { CATCHUP_AI_STOP_REASONS, type CatchupAi, type CatchupAiFailureReason } from "./catchup-ai.port.ts";

/**
 * Tóm từng channel (171, ADR-0072, bước 1 và 2 của hướng B): chia bản ghi thành phần, mỗi phần một lần gọi AI; code kiểm mã tin và
 * phán quyết thread; thread thiếu phán quyết thì hỏi lại đúng một lần với chỉ các thread đó. Lỗi dừng (`CATCHUP_AI_STOP_REASONS`) thì
 * không gọi thêm; lỗi khác chỉ làm hỏng phần đang gọi. (176) `concurrency` > 1 thì nhiều phần chạy cùng lúc; mã ý vẫn theo thứ tự phần. Không log, không lưu: kết quả trả cho người gọi (172 lệnh chấm thử, 176 chạy nền).
 */

/** Ý của channel, mã ý `p<n>` theo thứ tự trên cả channel. */
export interface ChannelPoint {
  readonly code: string;
  readonly group: NoteGroup;
  readonly text: string;
  readonly messageCodes: readonly string[];
}

export interface ChannelSummaryCoverage {
  /** Số tin, số thread, số tin bị cắt của bản ghi. */
  readonly messages: number;
  readonly threads: number;
  readonly truncated: number;
  readonly chunks: number;
  /** Phần gọi AI lỗi tạm (không dừng), không có ý nào. */
  readonly chunksFailed: number;
  /** Phần không có kết quả vì đã dừng: phần gặp lỗi dừng ở lần gọi đầu và các phần sau nó. */
  readonly chunksNotRun: number;
  /** Số lần gọi AI, kể cả hỏi lại. */
  readonly aiCalls: number;
  readonly retries: number;
  /** Mã tin gốc của thread không có phán quyết sau khi hỏi lại (hoặc thuộc phần lỗi, phần chưa gọi). */
  readonly threadsUnjudged: readonly string[];
  /**
   * Mã tin gốc của thread đã có phán quyết mà không ý nào dẫn tới: AI nói `nothing`, hoặc nói `has_points` nhưng không đưa ý dùng được. AI có
   * thể phán sai, hoặc nghe theo một câu trong tin nhắn, nên người đọc phải thấy các thread này.
   */
  readonly threadsWithoutPoints: readonly string[];
  /** Số tin không nằm trong phần nào gọi AI thành công. */
  readonly messagesUnsummarized: number;
  /** Số tin trong khoảng ngày mà AI đã đọc nhưng không ý nào dẫn tới, kể cả tin lẻ (tin lẻ không có phán quyết). */
  readonly messagesUncited: number;
  readonly invalidCodes: number;
  readonly droppedPoints: number;
  readonly unknownThreads: number;
}

export type ChannelSummaryStatus = "done" | "partial" | "stopped";

export interface ChannelSummary {
  /** `done`: mọi phần gọi thành công; `partial`: có phần lỗi; `stopped`: dừng vì `stopReason`. */
  readonly status: ChannelSummaryStatus;
  readonly stopReason: CatchupAiFailureReason | null;
  readonly points: readonly ChannelPoint[];
  /** Phán quyết theo mã tin gốc của thread, theo thứ tự thread trong channel. */
  readonly verdicts: readonly { readonly threadCode: string; readonly verdict: ThreadVerdict }[];
  readonly coverage: ChannelSummaryCoverage;
  /** Model mà gateway báo ở lần gọi thành công gần nhất. */
  readonly model: string | null;
}

export interface SummarizeChannelInput {
  readonly transcript: ChannelTranscript;
  readonly reader: CatchupReader;
  readonly window: VnDateWindow;
  readonly people?: ReadonlyMap<string, string>;
  readonly signal?: AbortSignal;
  /** Ngân sách ký tự mỗi phần; mặc định `DEFAULT_CHUNK_CHARS`. */
  readonly chunkChars?: number;
  /** Số phần chạy cùng lúc; mặc định 1. */
  readonly concurrency?: number;
  /** Số phần đã xong (kể cả phần lỗi) trên tổng số; gọi một lần lúc bắt đầu với `done = 0`. */
  readonly onProgress?: (progress: { readonly done: number; readonly total: number }) => void;
}

type Asked = { readonly ok: true; readonly check: ChunkCheck; readonly model: string | null } | { readonly ok: false; readonly reason: CatchupAiFailureReason };

export class SummarizeChannel {
  constructor(private readonly ai: CatchupAi) {}

  async run(input: SummarizeChannelInput): Promise<ChannelSummary> {
    const chunks = planSummaryChunks(input.transcript, input.chunkChars ?? DEFAULT_CHUNK_CHARS);
    /** Ý theo phần, để mã ý không phụ thuộc phần nào xong trước. */
    const pointsOf: CheckedPoint[][] = chunks.map(() => []);
    const verdicts = new Map<string, ThreadVerdict>();
    const covered = new Set<string>();
    let stopReason: CatchupAiFailureReason | null = null;
    let model: string | null = null;
    let chunksFailed = 0;
    let chunksRun = 0;
    let aiCalls = 0;
    let retries = 0;
    let invalidCodes = 0;
    let droppedPoints = 0;
    let unknownThreads = 0;

    const absorb = (index: number, check: ChunkCheck): void => {
      pointsOf[index]?.push(...check.points);
      for (const [t, v] of check.verdicts) if (verdicts.get(t) !== "has_points") verdicts.set(t, v);
      invalidCodes += check.invalidCodes;
      droppedPoints += check.droppedPoints;
      unknownThreads += check.unknownThreads;
    };
    const ask = async (chunk: SummaryChunk, task: "summarize_channel" | "judge_missing_threads"): Promise<Asked> => {
      if (input.signal?.aborted) return { ok: false, reason: "aborted" };
      const content = summaryContent({ chunk, reader: input.reader, window: input.window, task, ...(input.people ? { people: input.people } : {}) });
      const r = await this.ai.call({ systemPrompt: SUMMARY_SYSTEM_PROMPT, content, outputSchema: CHANNEL_NOTES_SCHEMA }, input.signal ? { signal: input.signal } : {});
      if (r.ok || r.sent !== false) aiCalls++;
      if (!r.ok) return r;
      const parsed = parseChunkOutput(r.output, chunk);
      return parsed.ok ? { ok: true, check: parsed.check, model: r.model } : { ok: false, reason: "bad_output" };
    };

    const stop = (reason: CatchupAiFailureReason): void => {
      stopReason ??= reason;
    };
    /** Thread đang được phần khác hỏi lại: không hỏi hai lần cùng lúc. */
    const asking = new Set<string>();
    const runChunk = async (chunk: SummaryChunk, index: number): Promise<void> => {
      const first = await ask(chunk, "summarize_channel");
      if (!first.ok) {
        // Phần gặp lỗi dừng không có kết quả nào: tính là phần chưa chạy.
        if (CATCHUP_AI_STOP_REASONS.has(first.reason)) return stop(first.reason);
        chunksRun++;
        chunksFailed++;
        return;
      }
      chunksRun++;
      model = first.model ?? model;
      absorb(index, first.check);
      for (const m of chunk.messages) covered.add(m.code);
      // Thread bị chia nhiều phần đã có phán quyết ở phần khác thì không hỏi lại.
      const missing = first.check.missingThreads.filter((t) => !verdicts.has(t) && !asking.has(t));
      if (missing.length === 0 || stopReason !== null) return;
      if (input.signal?.aborted) return stop("aborted");
      retries++;
      for (const t of missing) asking.add(t);
      const again = await ask(retryChunkOf(chunk, missing), "judge_missing_threads");
      for (const t of missing) asking.delete(t);
      if (!again.ok) {
        if (CATCHUP_AI_STOP_REASONS.has(again.reason)) stop(again.reason);
        return;
      }
      model = again.model ?? model;
      absorb(index, again.check);
    };

    let next = 0;
    let finished = 0;
    input.onProgress?.({ done: 0, total: chunks.length });
    const lane = async (): Promise<void> => {
      while (stopReason === null) {
        const index = next++;
        const chunk = chunks[index];
        if (chunk === undefined) return;
        await runChunk(chunk, index);
        input.onProgress?.({ done: ++finished, total: chunks.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(input.concurrency ?? 1, chunks.length) }, lane));

    const threadOrder = [...new Set(chunks.flatMap((c) => c.threadCodes))];
    const messages = new Map(chunks.flatMap((c) => c.messages.map((m) => [m.code, m] as const)));
    const cited = new Set(pointsOf.flat().flatMap((p) => p.messageCodes));
    const citedThreads = new Set([...cited].map((code) => messages.get(code)?.threadCode));
    const { transcript } = input;
    return {
      status: stopReason !== null ? "stopped" : chunksFailed > 0 ? "partial" : "done",
      stopReason,
      points: pointsOf.flat().map((p, i) => ({ code: `p${i + 1}`, group: p.group, text: p.text, messageCodes: p.messageCodes })),
      verdicts: threadOrder.flatMap((t) => {
        const v = verdicts.get(t);
        return v === undefined ? [] : [{ threadCode: t, verdict: v }];
      }),
      coverage: {
        messages: transcript.messages,
        threads: transcript.threads,
        truncated: transcript.truncated,
        chunks: chunks.length,
        chunksFailed,
        chunksNotRun: chunks.length - chunksRun,
        aiCalls,
        retries,
        threadsUnjudged: threadOrder.filter((t) => !verdicts.has(t)),
        threadsWithoutPoints: threadOrder.filter((t) => verdicts.has(t) && !citedThreads.has(t)),
        messagesUnsummarized: [...messages.keys()].filter((c) => !covered.has(c)).length,
        messagesUncited: [...messages.values()].filter((m) => covered.has(m.code) && !m.beforePeriod && !cited.has(m.code)).length,
        invalidCodes,
        droppedPoints,
        unknownThreads,
      },
      model,
    };
  }
}
