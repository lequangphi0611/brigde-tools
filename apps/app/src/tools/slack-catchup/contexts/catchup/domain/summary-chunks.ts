import { MAX_MESSAGE_CHARS, type ChannelTranscript, type TranscriptMessage } from "./channel-transcript.ts";

/**
 * Chia bản ghi channel thành phần vừa một lần gọi AI (171, ADR-0072). Thuần. Cỡ một tin = số ký tự của chữ + phần khung cố định.
 * Luật: giữ thứ tự; thread nằm trọn một phần khi vừa; thread dài hơn một phần thì chia thành nhiều phần liên tiếp, phần sau có lại
 * tin gốc làm bối cảnh. Mỗi tin (trừ tin gốc lặp lại) nằm ở đúng một phần.
 */
export const DEFAULT_CHUNK_CHARS = 40_000;
/** Phần khung ước tính của một tin trong nội dung gửi AI (khoá JSON, mã, thread, tác giả, tên, giờ; đo ≈ 175 ký tự). 172 đo lại. */
export const MESSAGE_OVERHEAD_CHARS = 200;
/** Ngân sách nhỏ nhất: đủ cho tin gốc lặp lại cộng một trả lời dài nhất. */
export const MIN_CHUNK_CHARS = 2 * (MAX_MESSAGE_CHARS + MESSAGE_OVERHEAD_CHARS);

export interface ChunkMessage extends TranscriptMessage {
  /** Mã tin gốc của thread chứa tin này; `null` = tin lẻ. Tin gốc của thread có `threadCode` = mã của chính nó. */
  readonly threadCode: string | null;
  /** Tin gốc lặp lại ở phần sau của một thread bị chia (chỉ để làm bối cảnh). */
  readonly repeated: boolean;
}

export interface SummaryChunk {
  readonly messages: readonly ChunkMessage[];
  /** Mã tin gốc của các thread có mặt trong phần này: AI phải phán quyết từng thread. */
  readonly threadCodes: readonly string[];
}

export const messageCharsOf = (m: { readonly text: string }): number => [...m.text].length + MESSAGE_OVERHEAD_CHARS;

export function planSummaryChunks(transcript: ChannelTranscript, budgetChars: number = DEFAULT_CHUNK_CHARS): SummaryChunk[] {
  if (!Number.isInteger(budgetChars) || budgetChars < MIN_CHUNK_CHARS) throw new RangeError(`budgetChars phải là số nguyên ≥ ${MIN_CHUNK_CHARS}`);
  const chunks: SummaryChunk[] = [];
  let current: ChunkMessage[] = [];
  let used = 0;
  const flush = (): void => {
    if (current.length === 0) return;
    const threadCodes = [...new Set(current.map((m) => m.threadCode).filter((c): c is string => c !== null))];
    chunks.push({ messages: current, threadCodes });
    current = [];
    used = 0;
  };
  const add = (ms: readonly ChunkMessage[]): void => {
    current.push(...ms);
    used += ms.reduce((n, m) => n + messageCharsOf(m), 0);
  };

  for (const item of transcript.items) {
    const group: ChunkMessage[] =
      item.kind === "message"
        ? [{ ...item.message, threadCode: null, repeated: false }]
        : [item.root, ...item.replies].map((m) => ({ ...m, threadCode: item.root.code, repeated: false }));
    const size = group.reduce((n, m) => n + messageCharsOf(m), 0);
    if (used + size <= budgetChars) {
      add(group);
      continue;
    }
    flush();
    if (size <= budgetChars) {
      add(group);
      continue;
    }
    // Thread dài hơn một phần: tin gốc + các trả lời vừa ngân sách; phần sau mở bằng tin gốc lặp lại.
    const [root, ...replies] = group;
    if (root === undefined) continue;
    add([root]);
    for (const reply of replies) {
      if (used + messageCharsOf(reply) > budgetChars) {
        flush();
        add([{ ...root, repeated: true }]);
      }
      add([reply]);
    }
  }
  flush();
  return chunks;
}

/** Phần hỏi lại (171): chỉ tin của các thread còn thiếu phán quyết, giữ thứ tự; các thread này là thread phải phán quyết. */
export function retryChunkOf(chunk: SummaryChunk, missingThreads: readonly string[]): SummaryChunk {
  const missing = new Set(missingThreads);
  const threadCodes = chunk.threadCodes.filter((t) => missing.has(t));
  return { messages: chunk.messages.filter((m) => m.threadCode !== null && missing.has(m.threadCode)), threadCodes };
}
