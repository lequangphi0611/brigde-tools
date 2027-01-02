import type { SlackCallFailure, SlackGateway } from "../../../shared/ports/slack-gateway.port.ts";
import { transcriptMessages, type ChannelTranscript } from "../domain/channel-transcript.ts";
import { memoOutcome, messageRefs, type ChannelReadStatus } from "../domain/memo-run.ts";
import { slackCallRefusal } from "../domain/slack-connection.ts";
import { parseCatchupReader, type CatchupReader } from "../domain/summary-prompt.ts";
import { vnDateWindow, type VnDateWindow } from "../domain/vn-date-window.ts";
import { CATCHUP_AI_KEY_FAILURES, type CatchupAi, type CatchupKeySource } from "./catchup-ai.port.ts";
import { lookupPeople } from "./lookup-people.ts";
import type { MemoAiSource } from "./memo-ai-source.port.ts";
import { MemoAiCalls, MEMO_AI_CONCURRENCY, type MemoAiCallStat } from "./memo-ai-calls.ts";
import type { MemoChannel, MemoChannelNotes, MemoContent, MemoResult } from "./memo-repository.port.ts";
import { MergeMemo, type CatchupMemo } from "./merge-memo.ts";
import { readChannelTranscript, type ChannelTranscriptRead } from "./read-channel-transcript.ts";
import { SlackChannelReader } from "./slack-channel-reader.ts";
import type { SlackCredential, SlackCredentials } from "./slack-credentials.ts";
import { SlackCallBudget, type Wait } from "./slack-retry.ts";
import { SummarizeChannel, type ChannelSummary } from "./summarize-channel.ts";

/** Số ngày đọc lùi để bắt thread cũ có trả lời mới: mức đã dùng khi đo (170, 172). */
export const MEMO_LOOKBACK_DAYS = 30;
/** Trần thời gian phần đọc Slack của một memo; hết thì channel còn lại ghi `timeout` và memo vẫn làm với phần đã đọc. */
export const MEMO_READ_DEADLINE_MS = 30 * 60_000;

export interface MemoProgress {
  /** `reading` đếm channel, `summarizing` đếm phần gửi AI, `merging` là một lần gọi cuối. */
  readonly step: "reading" | "summarizing" | "merging";
  readonly done: number;
  readonly total: number;
  /** Đang chờ vì bên đó giới hạn tần suất hoặc quá tải. */
  readonly waiting: "slack" | "gateway" | null;
}

export interface MemoDraft {
  readonly from: string;
  readonly to: string;
  readonly callNames: readonly string[];
  readonly channels: readonly MemoChannel[];
}

export interface CreateMemoInput {
  readonly userId: number;
  /** Đã qua `checkSelection`. */
  readonly draft: MemoDraft;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: MemoProgress) => void;
}

export interface CreatedMemo {
  /** `null` khi bị huỷ. */
  readonly result: Omit<MemoResult, "finishedAt"> | null;
  readonly aiCalls: readonly MemoAiCallStat[];
  /** Key của lần gọi bị từ chối vì chính key đó; vắng = không lần nào. */
  readonly rejectedKey?: CatchupKeySource;
}

export interface CreateMemoDeps {
  readonly credentials: Pick<SlackCredentials, "forUser" | "reportFailure">;
  readonly slack: Pick<SlackGateway, "history" | "replies" | "userInfo">;
  readonly ai: Pick<MemoAiSource, "forUser">;
  readonly wait: Wait;
  /** Mốc ms đơn điệu. */
  readonly now: () => number;
}

interface ChannelWork {
  readonly channel: MemoChannel;
  readonly status: ChannelReadStatus;
  readonly read: ChannelTranscriptRead | null;
}

/**
 * Các bước của một memo (176): đọc Slack từng channel → tên người viết → AI tóm các channel song song → AI gộp → code đối chiếu. Channel hay
 * phần lỗi chỉ làm memo thiếu; lỗi dừng của AI thì giữ phần đã tóm. Bản ghi channel chỉ sống trong hàm này. Không ghi DB, không log.
 */
export async function createMemo(deps: CreateMemoDeps, input: CreateMemoInput): Promise<CreatedMemo> {
  const { draft, signal, userId } = input;
  const ranged = vnDateWindow(draft.from, draft.to, MEMO_LOOKBACK_DAYS);
  if (!ranged.ok) throw new Error("khoảng ngày chưa kiểm");
  const window = ranged.window;
  const progress = progressReporter(input.onProgress, draft.channels.length);

  const budget = new SlackCallBudget({ wait: progress.waitingOn("slack", deps.wait), now: deps.now, deadline: deps.now() + MEMO_READ_DEADLINE_MS, signal });
  const readWorks = await readChannels(deps, userId, draft.channels, window, budget, progress);
  if (signal.aborted) return { result: null, aiCalls: [] };
  const people = await readPeople(deps, userId, readWorks, draft.callNames, budget);
  if (signal.aborted) return { result: null, aiCalls: [] };
  const works = readWorks.map((w) => (w.read === null || people.has(w.channel.workspaceId) ? w : lostConnection(deps, userId, w.channel)));

  // Ghi ở dưới `MemoAiCalls`: nó thay kết quả của lần gọi bằng lý do dừng chung, mất nguồn key.
  const ai = deps.ai.forUser(userId);
  let rejectedKey: CatchupKeySource | undefined;
  const watched: CatchupAi = {
    call: async (request, options) => {
      const result = await ai.call(request, options);
      if (!result.ok && CATCHUP_AI_KEY_FAILURES.has(result.reason)) rejectedKey = result.keySource;
      return result;
    },
  };
  const calls = new MemoAiCalls(watched, { wait: progress.waitingOn("gateway", deps.wait), now: deps.now, signal });
  const summaries = await summarizeAll(calls, works, people, window, signal, progress);
  if (signal.aborted) return { result: null, aiCalls: calls.stats };

  progress.at("merging", 0, 1);
  const stopReason = summaries.find((s) => s?.stopReason != null)?.stopReason ?? null;
  const readerOf = (w: ChannelWork): CatchupReader | undefined => people.get(w.channel.workspaceId)?.reader;
  const reader = works.map(readerOf).find((r) => r !== undefined);
  const memo =
    reader === undefined
      ? null
      : await new MergeMemo(calls.of("merge", null)).run({
          channels: works.map((w, i) => {
            const own = readerOf(w);
            return { label: w.channel.label, summary: summaries[i] ?? null, transcript: w.read?.transcript ?? null, ...(own ? { reader: own } : {}) };
          }),
          reader,
          window,
          signal,
          stopReason,
        });
  if (signal.aborted) return { result: null, aiCalls: calls.stats };

  const outcome = memoOutcome({
    reads: works.map((w) => w.status),
    summaries: summaries.flatMap((s) => (s === null ? [] : [{ status: s.status, stopReason: s.stopReason, points: s.points.length }])),
    merge: memo ?? { status: "skipped", reason: null },
  });
  return {
    result: { ...outcome, content: memo === null ? null : contentOf(memo), channels: works.map((w, i) => notesOf(w, summaries[i] ?? null, memo, window)) },
    aiCalls: calls.stats,
    ...(rejectedKey ? { rejectedKey } : {}),
  };
}

/** Đọc lần lượt; token giải lại cho từng channel, nên kết nối bị xoá hay hỏng giữa chừng thì channel sau không đọc nữa. */
async function readChannels(deps: CreateMemoDeps, userId: number, channels: readonly MemoChannel[], window: VnDateWindow, budget: SlackCallBudget, progress: ProgressReporter): Promise<readonly ChannelWork[]> {
  const reader = new SlackChannelReader(deps.slack, budget);
  const works: ChannelWork[] = [];
  for (const channel of channels) {
    if (budget.signal.aborted) break;
    progress.at("reading", works.length, channels.length);
    works.push({ channel, ...(await readOne(deps, userId, channel, reader, window)) });
  }
  return works;
}

async function readOne(deps: CreateMemoDeps, userId: number, channel: MemoChannel, reader: SlackChannelReader, window: VnDateWindow): Promise<Pick<ChannelWork, "status" | "read">> {
  const credential = deps.credentials.forUser(userId, channel.workspaceId);
  if (!credential.ok) return { status: credential.reason, read: null };
  const r = await readChannelTranscript(reader, credential.token, channel.channelId, window);
  if (r.kind === "ok") return { status: "ok", read: r.value };
  if (r.kind === "failed") return { status: failedRead(deps, credential, r.failure), read: null };
  return { status: r.reason === "page_cap" ? "too_many_messages" : "timeout", read: null };
}

function failedRead(deps: CreateMemoDeps, credential: SlackCredential, failure: SlackCallFailure): ChannelReadStatus {
  deps.credentials.reportFailure(credential, failure);
  const { reason } = slackCallRefusal(failure);
  return reason === "token_rejected" ? "needs_reentry" : reason;
}

/** Đọc xong rồi mới mất kết nối (chủ vừa xoá token): không biết ai là người đọc nên không tóm được. Ghi đúng lý do, không để memo tính là đủ. */
function lostConnection(deps: CreateMemoDeps, userId: number, channel: MemoChannel): ChannelWork {
  const credential = deps.credentials.forUser(userId, channel.workspaceId);
  return { channel, status: credential.ok ? "slack_error" : credential.reason, read: null };
}

interface WorkspacePeople {
  readonly reader: CatchupReader;
  readonly names: ReadonlyMap<string, string>;
}

/** Tên người viết và người đọc theo từng workspace: mã người của Slack chỉ có nghĩa trong workspace đã đọc. Thiếu tên không chặn memo. */
async function readPeople(deps: CreateMemoDeps, userId: number, works: readonly ChannelWork[], callNames: readonly string[], budget: SlackCallBudget): Promise<ReadonlyMap<number, WorkspacePeople>> {
  const people = new Map<number, WorkspacePeople>();
  for (const workspaceId of new Set(works.flatMap((w) => (w.read === null ? [] : [w.channel.workspaceId])))) {
    const credential = deps.credentials.forUser(userId, workspaceId);
    if (!credential.ok) continue;
    const authors = works.flatMap((w) => (w.channel.workspaceId === workspaceId && w.read !== null ? transcriptMessages(w.read.transcript).map((m) => m.userId) : []));
    const { people: names } = await lookupPeople(deps.slack, budget, credential.token, [credential.slackUserId, ...authors.filter((id): id is string => id !== null)]);
    const reader = parseCatchupReader({ slackUserId: credential.slackUserId, name: names.get(credential.slackUserId) ?? null, callNames });
    if (reader.ok) people.set(workspaceId, { reader: reader.reader, names });
  }
  return people;
}

/** Mọi channel cùng lúc; `MemoAiCalls` giữ trần chung và dừng tất cả khi gặp lỗi dừng. */
async function summarizeAll(calls: MemoAiCalls, works: readonly ChannelWork[], people: ReadonlyMap<number, WorkspacePeople>, window: VnDateWindow, signal: AbortSignal, progress: ProgressReporter): Promise<ReadonlyArray<ChannelSummary | null>> {
  const counts = works.map(() => ({ done: 0, total: 0 }));
  const report = (): void => progress.at("summarizing", counts.reduce((n, c) => n + c.done, 0), counts.reduce((n, c) => n + c.total, 0));
  return Promise.all(
    works.map(async ({ channel, read }, i) => {
      const who = people.get(channel.workspaceId);
      if (read === null || who === undefined) return null;
      return new SummarizeChannel(calls.of("summarize", channel.label)).run({
        transcript: read.transcript,
        reader: who.reader,
        people: who.names,
        window,
        signal,
        concurrency: MEMO_AI_CONCURRENCY,
        onProgress: (p) => {
          counts[i] = p;
          report();
        },
      });
    }),
  );
}

function contentOf(memo: CatchupMemo): MemoContent {
  const { status, reason, items, duplicates, invalidCodes, droppedItems, mentions, model } = memo;
  return { status, reason, items, duplicates, invalidCodes, droppedItems, mentions, model, droppedPoints: memo.droppedPoints.map((p) => p.code), waitingMoved: memo.waitingMoved.map((p) => p.code) };
}

function notesOf({ channel, status, read }: ChannelWork, summary: ChannelSummary | null, memo: CatchupMemo | null, window: VnDateWindow): MemoChannelNotes {
  return {
    read: status,
    counts:
      read === null
        ? null
        : {
            messages: read.transcript.messages,
            threadsRead: read.threadsRead,
            threadsSkipped: read.threadsSkipped,
            oldThreads: read.oldThreads,
            lookbackDays: window.lookbackDays,
            lookbackNeededDays: read.lookbackNeededDays,
            messagesWithoutText: read.transcript.withoutText,
          },
    summary,
    messages: read === null ? [] : citedMessages(read.transcript, channel.label, summary, memo),
  };
}

/** Chỉ giữ chỗ của tin mà màn đọc cần mở: tin của ý, tin nhắc tên, thread chưa được AI phán quyết, thread không có ý nào. */
function citedMessages(transcript: ChannelTranscript, label: string, summary: ChannelSummary | null, memo: CatchupMemo | null) {
  return messageRefs(
    transcript,
    new Set([
      ...(summary?.points.flatMap((p) => p.messageCodes) ?? []),
      ...(summary?.coverage.threadsUnjudged ?? []),
      ...(summary?.coverage.threadsWithoutPoints ?? []),
      ...(memo?.mentions.flatMap((m) => (m.channel === label ? [m.code] : [])) ?? []),
    ]),
  );
}

interface ProgressReporter {
  at(step: MemoProgress["step"], done: number, total: number): void;
  /** `wait` có báo đang chờ bên nào trong lúc chờ. */
  waitingOn(side: "slack" | "gateway", wait: Wait): Wait;
}

function progressReporter(report: (progress: MemoProgress) => void, channels: number): ProgressReporter {
  let now: MemoProgress = { step: "reading", done: 0, total: channels, waiting: null };
  const set = (change: Partial<MemoProgress>): void => {
    now = { ...now, ...change };
    report(now);
  };
  return {
    at: (step, done, total) => set({ step, done, total }),
    waitingOn: (waiting, wait) => async (ms, signal) => {
      set({ waiting });
      await wait(ms, signal);
      set({ waiting: null });
    },
  };
}
