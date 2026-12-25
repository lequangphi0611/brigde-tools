import { z } from "zod";
import type { MemoAiCallStat } from "../contexts/catchup/application/memo-ai-calls.ts";
import type { MemoChannelNotes, MemoContent, MemoResult } from "../contexts/catchup/application/memo-repository.port.ts";
import type { ChannelSummary } from "../contexts/catchup/application/summarize-channel.ts";
import { NOTE_GROUPS } from "../contexts/catchup/domain/channel-notes.ts";
import { dedupeMemoPoints, memoCrossCheck, memoPointCode, type MemoItem, type MemoPoint } from "../contexts/catchup/domain/memo-merge.ts";
import type { MessageRef } from "../contexts/catchup/domain/memo-run.ts";

/**
 * Memo đã có kết quả để gieo (177f): AI giả luôn ghép đủ và dẫn đủ nên e2e không dựng được ý bị rơi, ghép lỗi hay độ phủ thiếu qua
 * đường thật. Chỉ dựng đúng dạng mà `createMemo` lưu; mã tin, ý bị rơi, việc chờ tôi bị gộp chỗ khác và `covered` do code tính.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int().min(0).max(1_000_000);
const group = z.enum(NOTE_GROUPS);
const text = z.string().min(1).max(2_000);
/** Không kiểm dạng `ts`: `ts` sai dạng là ca link `null`. */
const ts = z.string().min(1).max(40);
const message = z.object({ ts, threadTs: ts.optional() }).strict();

const channelSchema = z
  .object({
    workspaceId: z.number().int().positive(),
    channelId: z.string().regex(/^[A-Z0-9]{2,20}$/),
    /** Vắng thì lấy tên trong Slack giả. */
    name: z.string().max(100).optional(),
    read: z.enum(["ok", "not_connected", "needs_reentry", "workspace_not_found", "slack_unreachable", "slack_error", "slack_rate_limited", "timeout", "too_many_messages"]),
    counts: z
      .object({ messages: count, threadsRead: count, threadsSkipped: count, oldThreads: count, lookbackDays: count, lookbackNeededDays: count, messagesWithoutText: count.nullable() })
      .partial()
      .strict()
      .optional(),
    points: z.array(z.object({ group, text, messages: z.array(message).max(20) }).strict()).max(100).default([]),
    /** `null` = AI chưa tóm channel này (`summary = null`). */
    coverage: z
      .object({ chunks: count, chunksFailed: count, chunksNotRun: count, truncated: count, messagesUnsummarized: count, messagesUncited: count, discardedPoints: count, threadsUnjudged: z.array(ts).max(50), threadsWithoutPoints: z.array(ts).max(50) })
      .partial()
      .strict()
      .nullable()
      .optional(),
    mentions: z.array(z.object({ ts, threadTs: ts.optional(), kind: z.enum(["tag", "name"]) }).strict()).max(100).default([]),
  })
  .strict();

export const seedMemoSchema = z
  .object({
    username: z.string().min(1).max(100).optional(),
    from: day,
    to: day,
    status: z.enum(["done", "partial", "failed"]),
    reason: z.string().max(60).nullable().optional(),
    /** Số lần gọi AI ghi vào memo; vắng = 1 khi có tin, 0 khi không. */
    aiCalls: z.number().int().min(0).max(20).optional(),
    channels: z.array(channelSchema).min(1).max(5),
    /** Vắng: không ý nào thì `skipped`, có ý thì `done` với mỗi ý một mục. */
    merge: z
      .object({
        status: z.enum(["done", "skipped", "too_large", "failed", "stopped"]),
        reason: z.string().max(60).nullable().optional(),
        discardedItems: count.optional(),
        /** `pointCodes` dạng `ch<n>-p<m>`: channel thứ n, ý thứ m của channel đó. */
        items: z.array(z.object({ group, text, pointCodes: z.array(z.string().max(20)).max(50) }).strict()).max(300).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type SeedMemoInput = z.infer<typeof seedMemoSchema>;
type SeedChannel = SeedMemoInput["channels"][number];

/** Chỗ của mọi tin được dẫn trong channel, mã `m<n>` theo thứ tự `ts`; `codeOf` tra mã theo `ts`. */
function messagesOf(channel: SeedChannel): { readonly refs: readonly MessageRef[]; readonly codeOf: (ts: string) => string } {
  const threadOf = new Map<string, string | null>();
  for (const m of [...channel.points.flatMap((p) => p.messages), ...channel.mentions]) threadOf.set(m.ts, m.threadTs ?? threadOf.get(m.ts) ?? null);
  for (const root of [...(channel.coverage?.threadsUnjudged ?? []), ...(channel.coverage?.threadsWithoutPoints ?? [])]) if (!threadOf.has(root)) threadOf.set(root, null);
  const refs = [...threadOf].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })).map(([at, threadTs], i) => ({ code: `m${i + 1}`, ts: at, threadTs }));
  const codes = new Map(refs.map((r) => [r.ts, r.code]));
  return { refs, codeOf: (at) => codes.get(at)! };
}

export function seededResult(input: SeedMemoInput): Pick<MemoResult, "content" | "channels"> {
  const works = input.channels.map((channel, i) => ({ channel, label: `ch${i + 1}`, ...messagesOf(channel) }));
  const summaries = works.map(({ channel, refs, codeOf }): ChannelSummary | null => {
    if (channel.read !== "ok" || channel.coverage === null) return null;
    const c = channel.coverage ?? {};
    const threadsUnjudged = (c.threadsUnjudged ?? []).map(codeOf);
    const threadsWithoutPoints = (c.threadsWithoutPoints ?? []).map(codeOf);
    const incomplete = (c.chunksFailed ?? 0) + (c.chunksNotRun ?? 0) + (c.messagesUnsummarized ?? 0) > 0;
    return {
      status: incomplete ? "partial" : "done",
      stopReason: null,
      points: channel.points.map((p, i) => ({ code: `p${i + 1}`, group: p.group, text: p.text, messageCodes: p.messages.map((m) => codeOf(m.ts)) })),
      verdicts: threadsWithoutPoints.map((threadCode) => ({ threadCode, verdict: "nothing" as const })),
      coverage: {
        messages: channel.counts?.messages ?? refs.length,
        threads: channel.counts?.threadsRead ?? 0,
        truncated: c.truncated ?? 0,
        chunks: c.chunks ?? 1,
        chunksFailed: c.chunksFailed ?? 0,
        chunksNotRun: c.chunksNotRun ?? 0,
        aiCalls: c.chunks ?? 1,
        retries: 0,
        threadsUnjudged,
        threadsWithoutPoints,
        messagesUnsummarized: c.messagesUnsummarized ?? 0,
        messagesUncited: c.messagesUncited ?? 0,
        invalidCodes: 0,
        droppedPoints: c.discardedPoints ?? 0,
        unknownThreads: 0,
      },
      model: "fake-model",
    };
  });

  const { points, duplicates } = dedupeMemoPoints(
    works.flatMap(({ label }, i): MemoPoint[] => (summaries[i]?.points ?? []).map((p) => ({ code: memoPointCode(label, p.code), channel: label, group: p.group, text: p.text, messageCodes: p.messageCodes }))),
  );
  // Vắng = 0 như memo mới; `null` = memo tạo trước khi có số này (AC-22).
  const countDefaults = { threadsRead: 0, threadsSkipped: 0, oldThreads: 0, lookbackDays: 30, lookbackNeededDays: 0, messagesWithoutText: 0 as number | null };
  const channelNotes = works.map(({ channel, refs }, i): MemoChannelNotes => ({
    read: channel.read,
    counts:
      channel.read !== "ok"
        ? null
        : { messages: refs.length, ...countDefaults, ...definedOnly(channel.counts ?? {}) },
    summary: summaries[i] ?? null,
    messages: channel.read === "ok" ? refs : [],
  }));
  // Như `createMemo`: không đọc được channel nào thì không có người đọc, nên không có bước gộp.
  if (!input.channels.some((c) => c.read === "ok")) return { content: null, channels: channelNotes };

  const status = input.merge?.status ?? (points.length === 0 ? "skipped" : "done");
  const items: readonly MemoItem[] =
    status !== "done" ? [] : (input.merge?.items ?? points.map((p) => ({ group: p.group, text: p.text, pointCodes: [p.code] })));
  const cross = memoCrossCheck(points, items);
  const covered = new Set(points.filter((p) => cross.cited.has(p.code)).flatMap((p) => p.messageCodes.map((m) => `${p.channel}:${m}`)));
  const content: MemoContent = {
    status,
    reason: (input.merge?.reason ?? null) as MemoContent["reason"],
    items,
    duplicates,
    invalidCodes: 0,
    droppedItems: input.merge?.discardedItems ?? 0,
    model: status === "done" ? "fake-model" : null,
    droppedPoints: cross.dropped.map((p) => p.code),
    waitingMoved: cross.waitingMoved.map((p) => p.code),
    mentions: works.flatMap(({ channel, label, codeOf }) =>
      channel.read !== "ok" ? [] : channel.mentions.map((m) => ({ channel: label, code: codeOf(m.ts), kind: m.kind, covered: covered.has(`${label}:${codeOf(m.ts)}`) })),
    ),
  };
  return { content, channels: channelNotes };
}

const definedOnly = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };

export function seededAiCalls(input: SeedMemoInput): readonly MemoAiCallStat[] {
  const calls = input.aiCalls ?? (input.channels.some((c) => c.points.length + c.mentions.length > 0 || (c.counts?.messages ?? 0) > 0) ? 1 : 0);
  return Array.from({ length: calls }, () => ({ step: "summarize", channel: "ch1", attempt: 1, contentChars: 100, result: "ok", inputTokens: 100, outputTokens: 20, ms: 10 }) as MemoAiCallStat);
}
