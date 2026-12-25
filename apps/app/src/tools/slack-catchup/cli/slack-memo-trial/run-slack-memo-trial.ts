import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dataDirSource, resolveDataDir } from "../../../../shared/infrastructure/data-dir.ts";
import type { CatchupAiFailureReason } from "../../contexts/catchup/application/catchup-ai.port.ts";
import { listChannels } from "../../contexts/catchup/application/list-channels.ts";
import { lookupPeople } from "../../contexts/catchup/application/lookup-people.ts";
import { MemoAiCalls, MEMO_AI_CONCURRENCY } from "../../contexts/catchup/application/memo-ai-calls.ts";
import { MergeMemo, type MemoChannelInput } from "../../contexts/catchup/application/merge-memo.ts";
import { readChannelTranscript, type ChannelTranscriptRead } from "../../contexts/catchup/application/read-channel-transcript.ts";
import { SlackChannelReader, SLACK_CALL_TIMEOUT_MS } from "../../contexts/catchup/application/slack-channel-reader.ts";
import { SlackCallBudget, type ReadResult, type Wait } from "../../contexts/catchup/application/slack-retry.ts";
import { SummarizeChannel, type ChannelSummary } from "../../contexts/catchup/application/summarize-channel.ts";
import { selectChannels } from "../../contexts/catchup/domain/channel-selection.ts";
import { transcriptMessages } from "../../contexts/catchup/domain/channel-transcript.ts";
import { printableScope, slackScopeCheck } from "../../contexts/catchup/domain/slack-scopes.ts";
import { parseSlackUserToken } from "../../contexts/catchup/domain/slack-user-token.ts";
import { parseSlackAllowedDomain, slackHostForDisplay, slackWorkspaceMatch } from "../../contexts/catchup/domain/slack-workspace.ts";
import { parseCatchupReader, periodOf } from "../../contexts/catchup/domain/summary-prompt.ts";
import { readHiddenLine, type Sink, type TtyInput } from "../slack-check/slack-check-input.ts";
import { failurePart, yesNo } from "../slack-check/slack-check-line.ts";
import { parseTrialArgv, TRIAL_USAGE } from "./trial-args.ts";
import { renderMemoFile, renderPointsFile, renderScoringFile, TRIAL_FILES, type TrialReportChannel } from "./trial-report.ts";
import type { SlackMemoTrialRuntime, SlackMemoTrialRuntimeFactory } from "./trial-runtime.ts";

/**
 * Lệnh chấm thử `slack-memo-trial` (172): chạy trọn hướng B trên một kỳ nghỉ đã qua và ghi file để user so memo gộp với danh sách ý.
 * Màn hình chỉ in mã, số đếm, thời gian, số thứ tự channel, tên scope đã lọc và đường dẫn thư mục file (không token, domain, tên channel,
 * tên người hay nội dung tin). Thứ tự: kiểm AI (credential + khoá gateway) → hỏi domain, token → kiểm scope, workspace, channel → đọc
 * Slack → tra tên người → AI tóm các channel song song → AI gộp → ghi file. (176) Gọi AI qua `MemoAiCalls` như lúc tạo memo trong app.
 * Exit: 0 xong, 1 lỗi hoặc một phần, 2 sai cách dùng/đầu vào, 3 dừng vì kiểm bảo mật (scope, workspace, channel, khoá gateway), 130 Ctrl+C.
 */
export const PREFIX = "slack-memo-trial";
export const TRIAL_DIR = "catchup-trial";

export interface RunSlackMemoTrialOptions {
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform?: string;
  readonly homedir?: string;
  readonly stdin: TtyInput;
  readonly stdout: Sink;
  readonly stderr: Sink;
  readonly runtime: SlackMemoTrialRuntimeFactory;
  readonly wait: Wait;
  /** Mốc ms đơn điệu. */
  readonly now: () => number;
  /** Giờ thật, cho tên thư mục file và dòng "Tạo lúc". */
  readonly clock: () => Date;
  readonly signal: AbortSignal;
}

const line = (...parts: Array<string | number>): string => `${[PREFIX, ...parts].join(" ")}\n`;

/** Tên model do gateway báo, chỉ ký tự an toàn để in; lạ → `other`. */
export function printableModel(model: string | null): string {
  if (model === null) return "none";
  return /^[A-Za-z0-9._:\/@-]{1,80}$/.test(model) ? model : "other";
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Số đo gọi AI của cả lần chạy (176): `none` khi gateway không báo số token. */
function aiStatsParts({ stats, waits }: MemoAiCalls): string[] {
  const sum = (key: "inputTokens" | "outputTokens"): string => {
    const known = stats.flatMap((c) => c[key] ?? []);
    return known.length === 0 ? "none" : String(known.reduce((a, b) => a + b, 0));
  };
  return [
    `calls=${stats.length}`,
    `resent=${stats.filter((c) => c.attempt === 2).length}`,
    `waits=${waits.count}`,
    `waitedMs=${waits.ms}`,
    `inputTokens=${sum("inputTokens")}`,
    `outputTokens=${sum("outputTokens")}`,
    `slowestMs=${stats.reduce((max, c) => Math.max(max, c.ms), 0)}`,
  ];
}

class Aborted extends Error {}

export async function runSlackMemoTrial(o: RunSlackMemoTrialOptions): Promise<number> {
  const args = parseTrialArgv(o.argv);
  if (args.kind === "help") {
    o.stdout.write(TRIAL_USAGE);
    return 0;
  }
  if (args.kind === "usage") {
    o.stderr.write(TRIAL_USAGE);
    return 2;
  }
  const platform = o.platform ?? process.platform;
  let dataDir: string;
  try {
    dataDir = resolveDataDir(o.env, platform, o.homedir ?? os.homedir());
  } catch {
    o.stdout.write(line("FAIL data_dir_invalid", `data=${dataDirSource(o.env, platform)}`));
    return 2;
  }
  const trialRoot = path.join(dataDir, TRIAL_DIR);

  if (args.kind === "delete") {
    const existed = await stat(trialRoot).then(
      () => true,
      () => false,
    );
    await rm(trialRoot, { recursive: true, force: true });
    o.stdout.write(line("DELETED", `existed=${yesNo(existed)}`));
    return 0;
  }

  const opened = o.runtime.open(dataDir);
  if (!opened.ok) {
    o.stdout.write(line(`FAIL storage:${opened.reason}`, ...(opened.sqliteCode !== undefined ? [`code=${opened.sqliteCode}`] : [])));
    return 2;
  }
  try {
    return await runWithRuntime(o, args, opened.runtime, trialRoot);
  } catch (e) {
    if (e instanceof Aborted) {
      o.stdout.write(line("ABORTED"));
      return 130;
    }
    throw e;
  } finally {
    opened.runtime.close();
  }
}

type RunArgs = Extract<ReturnType<typeof parseTrialArgv>, { kind: "run" }>;

async function runWithRuntime(o: RunSlackMemoTrialOptions, args: RunArgs, runtime: SlackMemoTrialRuntime, trialRoot: string): Promise<number> {
  // 1. AI trước Slack: credential của app và khoá gateway, để không đọc Slack vô ích. Không gọi AI.
  const ai = runtime.checkAi(args.gateway);
  if (!ai.ok) {
    if (ai.reason === "gateway_not_confirmed" || ai.reason === "gateway_changed") {
      o.stdout.write(line("STOP", ai.reason));
      return 3;
    }
    o.stdout.write(line(`FAIL credential:${ai.reason}`));
    return 2;
  }
  o.stdout.write(line("AI status=ok gateway=match"));

  // 2. Domain và token từ bàn phím, không hiện chữ.
  if (o.stdin.isTTY !== true) {
    o.stdout.write(line("FAIL token_needs_tty"));
    return 2;
  }
  const domainRaw = await readHiddenLine(o.stdin, o.stdout, "Nhap domain Slack duoc phep (vd tencongty, tencongty.slack.com hoac tencongty.enterprise.slack.com; khong hien chu): ");
  if (domainRaw === null) throw new Aborted();
  const domain = parseSlackAllowedDomain(domainRaw);
  if (domain === null) {
    o.stdout.write(line("FAIL domain_invalid"));
    return 2;
  }
  const tokenRaw = await readHiddenLine(o.stdin, o.stdout, "Nhap user token Slack (xoxp-..., khong hien chu): ");
  if (tokenRaw === null) throw new Aborted();
  const parsedToken = parseSlackUserToken(tokenRaw);
  if (!parsedToken.ok) {
    o.stdout.write(line("FAIL", parsedToken.reason));
    return 2;
  }
  const token = parsedToken.token;

  // 3. Scope, workspace, channel như slack-check.
  const started = o.now();
  const gateway = o.runtime.createGateway();
  const budget = new SlackCallBudget({ wait: o.wait, now: o.now, deadline: started + args.maxMinutes * 60_000, signal: o.signal });
  const endEarly = (r: Exclude<ReadResult<unknown>, { kind: "ok" }>, step: string): number => {
    if (r.kind === "stopped") {
      if (r.reason === "aborted") throw new Aborted();
      o.stdout.write(line("FAIL", step, r.reason));
      return 1;
    }
    o.stdout.write(line("FAIL", step, failurePart(r.failure)));
    return 1;
  };
  const auth = await budget.call(() => gateway.authTest(token, { timeoutMs: SLACK_CALL_TIMEOUT_MS, signal: o.signal }));
  if (auth.kind !== "ok") return endEarly(auth, "auth");
  const scopes = slackScopeCheck(auth.value.scopes);
  if (scopes.kind === "unreadable") {
    o.stdout.write(line("STOP scope_unreadable"));
    return 3;
  }
  if (scopes.kind === "extra") {
    o.stdout.write(line("STOP scope_extra", `scopes=${scopes.extra.map(printableScope).join(",")}`));
    return 3;
  }
  o.stdout.write(line("SCOPES", scopes.kind === "ok" ? "status=ok" : `status=missing scopes=${scopes.missing.join(",")}`));
  // Như lúc lưu token trong app (`checkSlackAuth`): token loại này đọc được cả workspace ngoài danh sách.
  if (auth.value.isEnterpriseInstall) {
    o.stdout.write(line("STOP org_wide_token"));
    return 3;
  }
  const ws = slackWorkspaceMatch(auth.value.url, domain);
  if (ws.kind === "unreadable") {
    o.stdout.write(line("STOP workspace_unreadable"));
    return 3;
  }
  if (ws.kind === "mismatch") {
    if (args.showHost) {
      const host = slackHostForDisplay(auth.value.url);
      o.stdout.write(line("HOST", `host=${host ?? "unprintable"}`, "(chi de ban xem; dong nay co domain, khong dan vao chat)"));
    }
    o.stdout.write(line("STOP workspace_mismatch", `hostKind=${ws.hostKind}`));
    return 3;
  }
  const workspaceUrl = auth.value.url ?? "";
  o.stdout.write(line("WORKSPACE status=match"));
  const self = parseCatchupReader({ slackUserId: auth.value.userId ?? "", callNames: args.callNames });
  if (!self.ok) {
    o.stdout.write(line("FAIL reader", self.reason));
    return 1;
  }
  const listed = await listChannels(gateway, token, budget);
  if (listed.kind !== "ok") return endEarly(listed, "channels");
  const selection = selectChannels(args.channels, listed.value.channels);
  if (!selection.ok) {
    o.stdout.write(line("STOP channel_not_member", `index=${selection.index}`));
    return 3;
  }
  const sel = selection.channels;
  // Tin của channel chung với tổ chức khác không được gửi tới gateway (user chốt 2026-12-24, tạm thời). Slack không nói rõ thì cũng dừng.
  const blocked = sel.findIndex((c) => c.isExtShared !== false);
  if (blocked !== -1) {
    o.stdout.write(line(sel[blocked]?.isExtShared === null ? "STOP channel_sharing_unknown" : "STOP channel_external", `index=${blocked + 1}`));
    return 3;
  }
  o.stdout.write(line("CHANNELS", `selected=${sel.length}`, `private=${sel.filter((c) => c.isPrivate).length}`));

  // 4. Đọc Slack thành bản ghi, từng channel.
  const reader = new SlackChannelReader(gateway, budget);
  const reads: Array<{ status: string; read: ChannelTranscriptRead | null }> = [];
  let slackStopped = false;
  for (const [i, channel] of sel.entries()) {
    const label = `ch${i + 1}`;
    if (slackStopped) {
      reads.push({ status: "not_read", read: null });
      o.stdout.write(line("READ", label, "status=not_read"));
      continue;
    }
    const t0 = o.now();
    const r = await readChannelTranscript(reader, token, channel.id, args.window, args.maxThreads);
    const ms = `ms=${Math.round(o.now() - t0)}`;
    if (r.kind === "ok") {
      const v = r.value;
      reads.push({ status: "ok", read: v });
      o.stdout.write(
        line(
          "READ",
          label,
          "status=ok",
          `messages=${v.transcript.messages}`,
          `threads=${v.transcript.threads}`,
          `truncated=${v.transcript.truncated}`,
          `threadsSkipped=${v.threadsSkipped}`,
          `oldThreads=${v.oldThreads}`,
          `lookbackNeededDays=${v.lookbackNeededDays}`,
          `lookbackDays=${args.window.lookbackDays}`,
          `calls=${r.calls}`,
          ms,
        ),
      );
      continue;
    }
    if (r.kind === "stopped") {
      if (r.reason === "aborted") throw new Aborted();
      if (r.reason === "deadline") slackStopped = true;
      reads.push({ status: r.reason, read: null });
      o.stdout.write(line("READ", label, `status=${r.reason}`, `calls=${r.calls}`, ms));
      continue;
    }
    const status = r.failure.kind === "rate_limited" ? "rate_limited" : "failed";
    reads.push({ status, read: null });
    o.stdout.write(line("READ", label, `status=${status}`, failurePart(r.failure), `calls=${r.calls}`, ms));
  }

  // 5. Tên người viết tin (users.info), kể cả tên của chính người đọc.
  const authors = reads.flatMap((x) => (x.read ? transcriptMessages(x.read.transcript).map((m) => m.userId) : [])).filter((u): u is string => u !== null);
  const people = await lookupPeople(gateway, budget, token, [self.reader.slackUserId, ...authors]);
  if (people.stopped === "aborted") throw new Aborted();
  o.stdout.write(line("PEOPLE", `named=${people.people.size}`, `missing=${people.missing}`, `calls=${people.calls}`, `stopped=${people.stopped ?? "none"}`));
  const s = budget.stats;
  o.stdout.write(line("RATE", `rateLimited=${s.rateLimited}`, `maxRetryAfterSec=${s.maxRetryAfterSec}`, `waitedMs=${s.waitedMs}`, `slackCalls=${s.calls}`));
  const readerWithName = parseCatchupReader({ slackUserId: self.reader.slackUserId, name: people.people.get(self.reader.slackUserId) ?? null, callNames: self.reader.callNames });
  const memoReader = readerWithName.ok ? readerWithName.reader : self.reader;

  // 6. AI tóm các channel cùng lúc, chung một trần số lần gọi; lỗi dừng thì không gọi thêm.
  const calls = new MemoAiCalls(runtime.buildAi(args.gateway), { wait: o.wait, now: o.now, signal: o.signal });
  const summarized = await Promise.all(
    reads.map(async ({ read }, i) => {
      if (read === null) return null;
      const t0 = o.now();
      const ai = calls.of("summarize", `ch${i + 1}`);
      const summary = await new SummarizeChannel(ai).run({ transcript: read.transcript, reader: memoReader, window: args.window, people: people.people, signal: o.signal, concurrency: MEMO_AI_CONCURRENCY });
      return { summary, ms: Math.round(o.now() - t0) };
    }),
  );
  if (o.signal.aborted) throw new Aborted();
  const summaries: ReadonlyArray<ChannelSummary | null> = summarized.map((x) => x?.summary ?? null);
  const stopReason: CatchupAiFailureReason | null = summaries.find((x) => x?.stopReason != null)?.stopReason ?? null;
  let model: string | null = summaries.reduce<string | null>((m, x) => x?.model ?? m, null);
  for (const [i, x] of summarized.entries()) {
    const label = `ch${i + 1}`;
    if (x === null) {
      o.stdout.write(line("SUMMARY", label, "status=not_run"));
      continue;
    }
    const { summary, ms } = x;
    const c = summary.coverage;
    o.stdout.write(
      line(
        "SUMMARY",
        label,
        `status=${summary.status}`,
        `stopReason=${summary.stopReason ?? "none"}`,
        `points=${summary.points.length}`,
        `chunks=${c.chunks}`,
        `chunksFailed=${c.chunksFailed}`,
        `chunksNotRun=${c.chunksNotRun}`,
        `aiCalls=${c.aiCalls}`,
        `retries=${c.retries}`,
        `threadsUnjudged=${c.threadsUnjudged.length}`,
        `messagesUnsummarized=${c.messagesUnsummarized}`,
        `invalidCodes=${c.invalidCodes}`,
        `droppedPoints=${c.droppedPoints}`,
        `ms=${ms}`,
      ),
    );
  }

  // 7. AI gộp memo; code tìm ý bị rơi và tin nhắc tên.
  const t0 = o.now();
  const channels: MemoChannelInput[] = sel.map((_, i) => ({ label: `ch${i + 1}`, summary: summaries[i] ?? null, transcript: reads[i]?.read?.transcript ?? null }));
  const memo = await new MergeMemo(calls.of("merge", null)).run({ channels, reader: memoReader, window: args.window, signal: o.signal, stopReason });
  if (o.signal.aborted) throw new Aborted();
  model = memo.model ?? model;
  const uncovered = memo.mentions.filter((m) => !m.covered).length;
  o.stdout.write(
    line(
      "MERGE",
      `status=${memo.status}`,
      `reason=${memo.reason ?? "none"}`,
      `items=${memo.items.length}`,
      `points=${memo.points.length}`,
      `dropped=${memo.droppedPoints.length}`,
      `waitingMoved=${memo.waitingMoved.length}`,
      `duplicates=${memo.duplicates}`,
      `invalidCodes=${memo.invalidCodes}`,
      `droppedItems=${memo.droppedItems}`,
      `mentions=${memo.mentions.length}`,
      `mentionsUncovered=${uncovered}`,
      `aiCalls=${memo.aiCalls}`,
      `ms=${Math.round(o.now() - t0)}`,
    ),
  );

  o.stdout.write(line("AI_STATS", ...aiStatsParts(calls)));

  // 8. Ba file chấm trong thư mục mới.
  const generatedAt = o.clock();
  const reportChannels: TrialReportChannel[] = sel.map((c, i) => ({
    label: `ch${i + 1}`,
    id: c.id,
    name: c.name,
    isPrivate: c.isPrivate,
    readStatus: reads[i]?.status ?? "not_read",
    read: reads[i]?.read ?? null,
    summary: summaries[i] ?? null,
  }));
  const report = { generatedAt, period: periodOf(args.window), lookbackDays: args.window.lookbackDays, workspaceUrl, channels: reportChannels, memo, people: people.people, model };
  const outDir = path.join(trialRoot, stamp(generatedAt));
  try {
    await mkdir(trialRoot, { recursive: true });
    await mkdir(outDir);
    await writeFile(path.join(outDir, TRIAL_FILES.memo), renderMemoFile(report), { encoding: "utf8", flag: "wx" });
    await writeFile(path.join(outDir, TRIAL_FILES.points), renderPointsFile(report), { encoding: "utf8", flag: "wx" });
    await writeFile(path.join(outDir, TRIAL_FILES.scoring), renderScoringFile(report), { encoding: "utf8", flag: "wx" });
  } catch (e) {
    const code = typeof (e as { code?: unknown })?.code === "string" ? (e as { code: string }).code : "other";
    o.stdout.write(line("FAIL output_write", `code=${/^[A-Z0-9_]{1,20}$/.test(code) ? code : "other"}`));
    return 1;
  }
  o.stdout.write(line("FILES", `count=3`, `out=${outDir}`));

  const complete = reads.every((x) => x.status === "ok") && summaries.every((x) => x?.status === "done") && (memo.status === "done" || memo.status === "skipped");
  const totals = [
    `channels=${sel.length}`,
    `aiCalls=${calls.stats.length}`,
    `points=${memo.points.length}`,
    `dropped=${memo.droppedPoints.length}`,
    `waitingMoved=${memo.waitingMoved.length}`,
    `mentionsUncovered=${uncovered}`,
    `model=${printableModel(model)}`,
    `ms=${Math.round(o.now() - started)}`,
  ];
  if (!complete) {
    o.stdout.write(line("PARTIAL", ...totals, `stopReason=${stopReason ?? memo.reason ?? "none"}`));
    return 1;
  }
  o.stdout.write(line("OK", ...totals));
  return 0;
}

/** Bọc lỗi ngoài dự kiến: một dòng `FAIL internal`, không stack, không dữ liệu. */
export async function runSlackMemoTrialSafely(o: RunSlackMemoTrialOptions): Promise<number> {
  try {
    return await runSlackMemoTrial(o);
  } catch {
    o.stdout.write(line("FAIL internal"));
    return 1;
  }
}
