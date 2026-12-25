import type { VnDateWindow } from "./vn-date-window.ts";

/**
 * Bản ghi channel (171, ADR-0072): tin đã đọc của một channel, xếp theo thời gian, mỗi tin một mã tin `m<n>` để AI dẫn lại. Thuần.
 * Tin gốc = tin không thuộc thread hoặc chính tin mở thread. Thread = tin gốc + ít nhất một trả lời trong khoảng ngày.
 * Mã tin chỉ sống trong một lần tạo memo; `ts` giữ lại để dựng link tin gốc (177).
 */
export const MAX_MESSAGE_CHARS = 4_000;
/** Loại tin hệ thống không mang nội dung cần tóm. */
export const SKIPPED_SUBTYPES: readonly string[] = ["channel_join", "channel_leave"];

/** Dạng tối thiểu của tin Slack mà bản ghi cần (khớp `SlackMessage` của port, không import port). */
export interface TranscriptSource {
  readonly ts: string;
  readonly threadTs: string | null;
  readonly replyCount: number;
  readonly userId: string | null;
  readonly subtype: string | null;
  readonly text: string;
}

export interface TranscriptMessage {
  /** Mã tin `m<n>`, đánh theo thời gian trên cả channel. */
  readonly code: string;
  readonly ts: string;
  readonly userId: string | null;
  readonly text: string;
  /** Tin nằm trước khoảng ngày (tin gốc của thread cũ có trả lời mới), chỉ để làm bối cảnh. */
  readonly beforePeriod: boolean;
}

export type TranscriptItem =
  | { readonly kind: "message"; readonly message: TranscriptMessage }
  | { readonly kind: "thread"; readonly root: TranscriptMessage; readonly replies: readonly TranscriptMessage[] };

export interface ChannelTranscript {
  /** Theo thời gian của tin gốc. */
  readonly items: readonly TranscriptItem[];
  /** Số tin (kể cả tin gốc của thread cũ). */
  readonly messages: number;
  readonly threads: number;
  /** Số tin bị cắt vì dài hơn `MAX_MESSAGE_CHARS`. */
  readonly truncated: number;
  /** Số tin không có chữ trong khoảng ngày (thẻ của bot, file, ảnh), trong tin gốc và trả lời đã đọc (177 AC-22). Không gửi AI. */
  readonly withoutText: number;
}

export interface TranscriptInput {
  /** Tin đọc từ `conversations.history` của cửa sổ đọc. */
  readonly history: readonly TranscriptSource[];
  /** Tin đọc từ `conversations.replies`, theo `ts` của tin mở thread (có thể gồm cả tin mở thread). */
  readonly replies: ReadonlyMap<string, readonly TranscriptSource[]>;
  readonly window: VnDateWindow;
}

const seconds = (ts: string): number => Number(ts);
const isRoot = (m: TranscriptSource): boolean => m.threadTs === null || m.threadTs === m.ts;
const inPeriod = (ts: string, w: VnDateWindow): boolean => seconds(ts) >= w.rangeStart && seconds(ts) < w.rangeEnd;
const hasText = (m: TranscriptSource): boolean => m.text.trim() !== "";
const isSystem = (m: TranscriptSource): boolean => m.subtype !== null && SKIPPED_SUBTYPES.includes(m.subtype);
const keep = (m: TranscriptSource): boolean => hasText(m) && !isSystem(m);
const byTs = (a: { ts: string }, b: { ts: string }): number => seconds(a.ts) - seconds(b.ts) || (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0);

interface Draft {
  readonly root: TranscriptSource;
  readonly replies: readonly TranscriptSource[];
}

/**
 * Dựng bản ghi: tin gốc trong khoảng ngày; tin gốc trước khoảng chỉ khi có trả lời trong khoảng (bối cảnh của thread cũ); trả lời chỉ
 * khi nằm trong khoảng. Bỏ tin rỗng và tin hệ thống (`SKIPPED_SUBTYPES`), bỏ trùng theo `ts`. Tin gốc trong khoảng mà mọi trả lời ở
 * ngoài khoảng là tin lẻ.
 */
export function buildChannelTranscript(input: TranscriptInput): ChannelTranscript {
  const { window } = input;
  const seenRoots = new Set<string>();
  const drafts: Draft[] = [];
  for (const m of input.history) {
    if (!isRoot(m) || seenRoots.has(m.ts)) continue;
    seenRoots.add(m.ts);
    const seenReplies = new Set<string>();
    const replies = (input.replies.get(m.ts) ?? []).filter((r) => {
      if (r.ts === m.ts || seenReplies.has(r.ts) || !keep(r) || !inPeriod(r.ts, window)) return false;
      seenReplies.add(r.ts);
      return true;
    });
    const rootInPeriod = inPeriod(m.ts, window);
    const rootBefore = seconds(m.ts) < window.rangeStart;
    if (rootInPeriod ? !keep(m) && replies.length === 0 : !(rootBefore && replies.length > 0)) continue;
    drafts.push({ root: m, replies: [...replies].sort(byTs) });
  }
  drafts.sort((a, b) => byTs(a.root, b.root));

  const all = drafts.flatMap((d) => [d.root, ...d.replies]).sort(byTs);
  const codeOf = new Map<string, string>();
  all.forEach((m, i) => codeOf.set(m.ts, `m${i + 1}`));
  let truncated = 0;
  const toMessage = (m: TranscriptSource): TranscriptMessage => {
    const chars = [...m.text];
    const text = chars.length > MAX_MESSAGE_CHARS ? `${chars.slice(0, MAX_MESSAGE_CHARS - 1).join("")}…` : m.text;
    if (chars.length > MAX_MESSAGE_CHARS) truncated++;
    return { code: codeOf.get(m.ts) ?? "", ts: m.ts, userId: m.userId, text, beforePeriod: seconds(m.ts) < window.rangeStart };
  };

  let threads = 0;
  const items: TranscriptItem[] = drafts.map((d) => {
    if (d.replies.length === 0) return { kind: "message", message: toMessage(d.root) };
    threads++;
    return { kind: "thread", root: toMessage(d.root), replies: d.replies.map(toMessage) };
  });
  return { items, messages: all.length, threads, truncated, withoutText: countWithoutText(input) };
}

/** Đếm theo `ts`: một tin có mặt cả trong history lẫn replies vẫn là một. */
function countWithoutText({ history, replies, window }: TranscriptInput): number {
  const read = [...history.filter(isRoot), ...[...replies.values()].flat()];
  return new Set(read.filter((m) => !hasText(m) && !isSystem(m) && inPeriod(m.ts, window)).map((m) => m.ts)).size;
}

/** Mọi tin của bản ghi theo thời gian (tin gốc trước trả lời của nó). */
export function transcriptMessages(t: ChannelTranscript): TranscriptMessage[] {
  return t.items.flatMap((it) => (it.kind === "message" ? [it.message] : [it.root, ...it.replies]));
}
