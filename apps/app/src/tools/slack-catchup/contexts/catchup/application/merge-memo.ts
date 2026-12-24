import { transcriptMessages, type ChannelTranscript } from "../domain/channel-transcript.ts";
import {
  dedupeMemoPoints,
  MAX_MERGE_CONTENT_CHARS,
  MEMO_SCHEMA,
  memoCrossCheck,
  memoPointCode,
  MERGE_SYSTEM_PROMPT,
  mergeContent,
  parseMemoOutput,
  type MemoItem,
  type MemoPoint,
} from "../domain/memo-merge.ts";
import { findReaderMentions, type MentionKind } from "../domain/reader-mentions.ts";
import type { CatchupReader } from "../domain/summary-prompt.ts";
import type { VnDateWindow } from "../domain/vn-date-window.ts";
import { CATCHUP_AI_STOP_REASONS, type CatchupAi, type CatchupAiFailureReason } from "./catchup-ai.port.ts";
import type { ChannelSummary } from "./summarize-channel.ts";

/**
 * Gộp memo (172, ADR-0072 bước 3 và 4 của hướng B): ý của mọi channel (mã ý có tiền tố channel, bỏ ý trùng hẳn) → một lần gọi AI viết
 * memo theo 5 nhóm có dẫn mã ý → code kiểm mã, tìm ý bị rơi, ý "việc đang chờ tôi" bị gộp sang nhóm khác, và tin nhắc tên người đọc
 * mà không ý nào được dẫn trong memo chạm tới. Không hỏi lại, không log, không lưu (176 lưu kết quả này).
 */

export interface MemoChannelInput {
  /** `ch1`…`ch5`. */
  readonly label: string;
  /** `null` = channel không đọc được hoặc chưa tóm (vẫn có mặt để memo biết channel thiếu). */
  readonly summary: ChannelSummary | null;
  readonly transcript: ChannelTranscript | null;
  /** Người đọc ở workspace của channel này (176: mã Slack của một người có thể khác nhau giữa hai workspace); vắng → `MergeMemoInput.reader`. */
  readonly reader?: CatchupReader;
}

export interface MemoMention {
  readonly channel: string;
  /** Mã tin `m<n>` trong channel đó. */
  readonly code: string;
  readonly kind: MentionKind;
  /** Có ý (được memo dẫn) dựa vào tin này. */
  readonly covered: boolean;
}

/**
 * `done`: memo gộp xong; `skipped`: không có ý nào để gộp; `too_large`: nội dung vượt trần, không gọi AI; `failed`: lần gọi lỗi tạm hoặc
 * đầu ra hỏng; `stopped`: lỗi dừng (khoá gateway, credential, giới hạn, huỷ), kể cả khi bước tóm đã dừng trước đó.
 */
export type CatchupMemoStatus = "done" | "skipped" | "too_large" | "failed" | "stopped";

export interface CatchupMemo {
  readonly status: CatchupMemoStatus;
  readonly reason: CatchupAiFailureReason | null;
  readonly items: readonly MemoItem[];
  /** Ý đã đưa vào bước gộp (sau khi bỏ trùng). */
  readonly points: readonly MemoPoint[];
  /** Ý không được mục nào dẫn (khi memo không `done`: mọi ý). */
  readonly droppedPoints: readonly MemoPoint[];
  readonly waitingMoved: readonly MemoPoint[];
  readonly duplicates: number;
  readonly invalidCodes: number;
  readonly droppedItems: number;
  readonly mentions: readonly MemoMention[];
  readonly aiCalls: number;
  readonly model: string | null;
}

export interface MergeMemoInput {
  readonly channels: readonly MemoChannelInput[];
  readonly reader: CatchupReader;
  readonly window: VnDateWindow;
  readonly signal?: AbortSignal;
  /** Lỗi dừng đã gặp ở bước tóm: không gọi AI nữa, memo `stopped` với lý do này. */
  readonly stopReason?: CatchupAiFailureReason | null;
}

export class MergeMemo {
  constructor(private readonly ai: CatchupAi) {}

  async run(input: MergeMemoInput): Promise<CatchupMemo> {
    const all: MemoPoint[] = input.channels.flatMap((c) =>
      (c.summary?.points ?? []).map((p) => ({ code: memoPointCode(c.label, p.code), channel: c.label, group: p.group, text: p.text, messageCodes: p.messageCodes })),
    );
    const { points, duplicates } = dedupeMemoPoints(all);
    type Outcome = Partial<Pick<CatchupMemo, "items" | "invalidCodes" | "droppedItems" | "waitingMoved" | "droppedPoints">>;
    const finish = (status: CatchupMemoStatus, reason: CatchupAiFailureReason | null, outcome: Outcome = {}, aiCalls = 0, model: string | null = null): CatchupMemo => {
      const droppedPoints = outcome.droppedPoints ?? points;
      const dropped = new Set(droppedPoints.map((p) => p.code));
      const cited = new Set(points.map((p) => p.code).filter((c) => !dropped.has(c)));
      return {
        status,
        reason,
        items: outcome.items ?? [],
        points,
        droppedPoints,
        waitingMoved: outcome.waitingMoved ?? [],
        duplicates,
        invalidCodes: outcome.invalidCodes ?? 0,
        droppedItems: outcome.droppedItems ?? 0,
        mentions: mentionsOf(input, points, cited),
        aiCalls,
        model,
      };
    };

    if (input.stopReason) return finish("stopped", input.stopReason);
    if (points.length === 0) return finish("skipped", null);
    if (input.signal?.aborted) return finish("stopped", "aborted");
    const content = mergeContent({
      points,
      reader: input.reader,
      window: input.window,
      channels: input.channels.map((c) => ({ channel: c.label, status: c.summary?.status ?? "not_read" })),
    });
    if (content.length > MAX_MERGE_CONTENT_CHARS) return finish("too_large", null);

    const r = await this.ai.call({ systemPrompt: MERGE_SYSTEM_PROMPT, content, outputSchema: MEMO_SCHEMA }, input.signal ? { signal: input.signal } : {});
    if (!r.ok) return finish(CATCHUP_AI_STOP_REASONS.has(r.reason) ? "stopped" : "failed", r.reason, {}, r.sent === false ? 0 : 1);
    const parsed = parseMemoOutput(r.output, new Set(points.map((p) => p.code)));
    if (!parsed.ok) return finish("failed", "bad_output", {}, 1, r.model);
    const cross = memoCrossCheck(points, parsed.check.items);
    return finish(
      "done",
      null,
      { items: parsed.check.items, invalidCodes: parsed.check.invalidCodes, droppedItems: parsed.check.droppedItems, droppedPoints: cross.dropped, waitingMoved: cross.waitingMoved },
      1,
      r.model,
    );
  }
}

/** Tin nhắc tên của mọi channel; `covered` khi một ý được memo dẫn có mã tin đó. */
function mentionsOf(input: MergeMemoInput, points: readonly MemoPoint[], citedPoints: ReadonlySet<string>): MemoMention[] {
  const coveredCodes = new Set(points.filter((p) => citedPoints.has(p.code)).flatMap((p) => p.messageCodes.map((m) => `${p.channel}:${m}`)));
  return input.channels.flatMap((c) =>
    c.transcript === null ? [] : findReaderMentions(transcriptMessages(c.transcript), c.reader ?? input.reader).map((m) => ({ channel: c.label, code: m.code, kind: m.kind, covered: coveredCodes.has(`${c.label}:${m.code}`) })),
  );
}
