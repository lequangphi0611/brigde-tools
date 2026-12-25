import { NOTE_GROUPS } from "../domain/channel-notes.ts";
import { dedupeMemoPoints, memoPointCode, type MemoItem, type MemoPoint } from "../domain/memo-merge.ts";
import type { MessageRef } from "../domain/memo-run.ts";
import type { MentionKind } from "../domain/reader-mentions.ts";
import { slackMessageLink, slackMessageTime } from "../domain/slack-message-link.ts";
import type { MemoChannel, MemoChannelNotes, MemoContent, MemoRecord, StoredMemoResult } from "./memo-repository.port.ts";
import type { ChannelSummary, ChannelSummaryCoverage } from "./summarize-channel.ts";

/** Tin gốc của một ý: chỉ thời điểm và link mở trên Slack, không có chữ hay người viết. */
export interface MemoSource {
  /** Giờ gửi tin, ISO UTC; `null` khi `ts` đã lưu sai dạng. */
  readonly at: string | null;
  /** Do code dựng, không bao giờ lấy từ chữ của AI; `null` khi không dựng được link hợp lệ. */
  readonly link: string | null;
  /** Là trả lời trong một thread. */
  readonly inThread: boolean;
}

export interface MemoPointView extends Pick<MemoPoint, "code" | "channel" | "group" | "text"> {
  readonly sources: readonly MemoSource[];
}

export interface MemoCoverageView {
  /** Nhãn channel; `read` (đọc được không) nằm ở `MemoView.channels`. */
  readonly channel: string;
  /** Phần đọc Slack; `null` khi không đọc được channel. `messagesWithoutText` là `null` ở memo cũ: không biết, không phải 0. */
  readonly counts: (NonNullable<MemoChannelNotes["counts"]> & { readonly messagesWithoutText: number | null }) | null;
  /** Phần AI tóm; `null` khi channel chưa được tóm. */
  readonly summary:
    | (Pick<ChannelSummary, "status" | "stopReason"> &
        Pick<ChannelSummaryCoverage, "chunks" | "chunksFailed" | "chunksNotRun" | "truncated" | "messagesUnsummarized" | "messagesUncited"> & {
          /** Số thread trong bản ghi đưa cho AI; `null` ở memo lưu thiếu số này. */
          readonly threads: number | null;
          /** Ý AI trả về nhưng không dẫn được tin có thật nên bị bỏ. */
          readonly discardedPoints: number;
          /** Thread AI không cho phán quyết: cần tự mở đọc. */
          readonly threadsUnjudged: readonly MemoSource[];
          /** Thread AI đã đọc mà không ý nào dẫn tới, thường vì AI cho là không có gì: AI có thể sai, nên phải cho người đọc thấy. */
          readonly threadsWithoutPoints: readonly MemoSource[];
        })
    | null;
}

/** Nội dung một memo để đọc (177). Mục, ý bị rơi và việc chờ tôi bị gộp sang nhóm khác đều trỏ tới `points` bằng mã ý. */
export interface MemoDetail {
  /** Bước gộp; `null` khi chưa tới bước đó. Khác `done`, `skipped` thì `items` rỗng và mọi ý nằm ở `droppedPoints`. */
  readonly merge: (Pick<MemoContent, "status" | "reason" | "model"> & { readonly discardedItems: number }) | null;
  /** Theo thứ tự nhóm của memo (việc đang chờ tôi trước), trong nhóm giữ thứ tự AI đưa. */
  readonly items: readonly MemoItem[];
  /** Mọi ý của mọi channel, đã bỏ ý trùng hẳn: mỗi ý hoặc được một mục dẫn, hoặc nằm ở `droppedPoints`. */
  readonly points: readonly MemoPointView[];
  readonly droppedPoints: readonly string[];
  readonly waitingMoved: readonly string[];
  readonly mentions: ReadonlyArray<{ readonly channel: string; readonly kind: MentionKind; readonly covered: boolean; readonly source: MemoSource | null }>;
  readonly coverage: readonly MemoCoverageView[];
}

/** Dựng nội dung đọc từ phần đã lưu. `null` khi memo không có kết quả (đang chạy, đã huỷ, gián đoạn, lỗi trước khi có kết quả). Thuần. */
export function memoDetailOf(record: Pick<MemoRecord, "channels">, stored: StoredMemoResult): MemoDetail | null {
  const { content } = stored;
  if (content === null && stored.channels.every((notes) => notes === null)) return null;
  const works = record.channels.map((channel, i) => {
    const notes = stored.channels[i] ?? null;
    return { channel, notes, sourceOf: sourcesOf(channel, notes?.messages ?? []) };
  });
  const sourceIn = (label: string, code: string): MemoSource | null => works.find((w) => w.channel.label === label)?.sourceOf(code) ?? null;
  const all = works.flatMap(({ channel: { label }, notes }): MemoPoint[] =>
    (notes?.summary?.points ?? []).map((p) => ({ code: memoPointCode(label, p.code), channel: label, group: p.group, text: p.text, messageCodes: p.messageCodes })),
  );
  return {
    merge: content === null ? null : { status: content.status, reason: content.reason, model: content.model, discardedItems: content.droppedItems },
    items: NOTE_GROUPS.flatMap((group) => (content?.items ?? []).filter((item) => item.group === group)),
    points: dedupeMemoPoints(all).points.map(({ code, channel, group, text, messageCodes }) => ({ code, channel, group, text, sources: messageCodes.flatMap((m) => sourceIn(channel, m) ?? []) })),
    droppedPoints: content?.droppedPoints ?? [],
    waitingMoved: content?.waitingMoved ?? [],
    mentions: (content?.mentions ?? []).map(({ channel, code, kind, covered }) => ({ channel, kind, covered, source: sourceIn(channel, code) })),
    coverage: works.map(({ channel, notes, sourceOf }) => ({ channel: channel.label, counts: countsView(notes?.counts ?? null), summary: summaryCoverage(notes?.summary ?? null, sourceOf) })),
  };
}

type SourceOf = (code: string) => MemoSource | null;

const countsView = (counts: MemoChannelNotes["counts"]): MemoCoverageView["counts"] =>
  counts === null ? null : { ...counts, messagesWithoutText: counts.messagesWithoutText ?? null };

function sourcesOf(channel: MemoChannel, messages: readonly MessageRef[]): SourceOf {
  const refs = new Map(messages.map((m) => [m.code, m]));
  return (code) => {
    const ref = refs.get(code);
    if (ref === undefined) return null;
    return { at: slackMessageTime(ref.ts), link: slackMessageLink(`https://${channel.workspaceHost}/`, channel.channelId, ref.ts, ref.threadTs), inThread: ref.threadTs !== null };
  };
}

function summaryCoverage(summary: ChannelSummary | null, sourceOf: SourceOf): MemoCoverageView["summary"] {
  if (summary === null) return null;
  const { threads, chunks, chunksFailed, chunksNotRun, truncated, messagesUnsummarized, messagesUncited, droppedPoints, threadsUnjudged, threadsWithoutPoints } = summary.coverage;
  return {
    status: summary.status,
    stopReason: summary.stopReason,
    threads: threads ?? null,
    chunks,
    chunksFailed,
    chunksNotRun,
    truncated,
    messagesUnsummarized,
    messagesUncited,
    discardedPoints: droppedPoints,
    threadsUnjudged: threadsUnjudged.flatMap((code) => sourceOf(code) ?? []),
    threadsWithoutPoints: threadsWithoutPoints.flatMap((code) => sourceOf(code) ?? []),
  };
}
