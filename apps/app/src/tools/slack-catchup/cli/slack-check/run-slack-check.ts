import { selectChannels } from "../../contexts/catchup/domain/channel-selection.ts";
import { classifyHistory, countRepliesInRange } from "../../contexts/catchup/domain/channel-measure.ts";
import { printableScope, slackScopeCheck } from "../../contexts/catchup/domain/slack-scopes.ts";
import { parseSlackUserToken } from "../../contexts/catchup/domain/slack-user-token.ts";
import { parseSlackAllowedDomain, slackHostForDisplay, slackWorkspaceMatch } from "../../contexts/catchup/domain/slack-workspace.ts";
import type { VnDateWindow } from "../../contexts/catchup/domain/vn-date-window.ts";
import { DEFAULT_PAGE_LIMIT, SlackChannelReader, SLACK_CALL_TIMEOUT_MS } from "../../contexts/catchup/application/slack-channel-reader.ts";
import { SlackCallBudget, type ReadResult, type Wait } from "../../contexts/catchup/application/slack-retry.ts";
import type { SlackChannel, SlackGateway, SlackPage, SlackUserToken } from "../../shared/ports/slack-gateway.port.ts";
import { envPart, failurePart, line, yesNo } from "./slack-check-line.ts";
import { parseSlackCheckArgv, readHiddenLine, USAGE, type Sink, type TtyInput } from "./slack-check-input.ts";

/**
 * Lệnh đo Slack `slack-check` (170). Thuần theo deps để test: không đọc `process`, không ghi file, không lưu gì.
 * Exit: 0 xong, 1 lỗi hoặc một phần, 2 sai cách dùng/đầu vào, 3 dừng vì kiểm bảo mật (scope, workspace, channel), 130 Ctrl+C.
 */
export interface RunSlackCheckOptions {
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly stdin: TtyInput;
  readonly stdout: Sink;
  readonly stderr: Sink;
  readonly createGateway: () => SlackGateway;
  readonly wait: Wait;
  /** Mốc ms đơn điệu. */
  readonly now: () => number;
  /** Huỷ bởi Ctrl+C khi đang chạy. */
  readonly signal: AbortSignal;
}

const MAX_CHANNEL_LIST_PAGES = 50;
const slackTs = (seconds: number): string => `${seconds}.000000`;

export async function runSlackCheck(o: RunSlackCheckOptions): Promise<number> {
  const args = parseSlackCheckArgv(o.argv);
  if (args.kind === "help") {
    o.stdout.write(USAGE);
    return 0;
  }
  if (args.kind === "usage") {
    o.stderr.write(USAGE);
    return 2;
  }
  const gateway = o.createGateway();
  if (args.kind === "reach") return reach(o, gateway);

  if (o.stdin.isTTY !== true) {
    o.stdout.write(line("FAIL token_needs_tty"));
    return 2;
  }
  const domainRaw = await readHiddenLine(o.stdin, o.stdout, "Nhap domain Slack duoc phep (vd tencongty, tencongty.slack.com hoac tencongty.enterprise.slack.com; khong hien chu): ");
  if (domainRaw === null) return aborted(o);
  const domain = parseSlackAllowedDomain(domainRaw);
  if (domain === null) {
    o.stdout.write(line("FAIL domain_invalid"));
    return 2;
  }
  const tokenRaw = await readHiddenLine(o.stdin, o.stdout, "Nhap user token Slack (xoxp-..., khong hien chu): ");
  if (tokenRaw === null) return aborted(o);
  const parsedToken = parseSlackUserToken(tokenRaw);
  if (!parsedToken.ok) {
    o.stdout.write(line("FAIL", parsedToken.reason));
    return 2;
  }
  const token = parsedToken.token;

  const started = o.now();
  const budget = new SlackCallBudget({ wait: o.wait, now: o.now, deadline: started + args.maxMinutes * 60_000, signal: o.signal });

  const auth = await budget.call(() => gateway.authTest(token, { timeoutMs: SLACK_CALL_TIMEOUT_MS, signal: o.signal }));
  if (auth.kind !== "ok") return endEarly(o, auth, "auth");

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
  o.stdout.write(line("WORKSPACE status=match", `enterprise=${yesNo(auth.value.enterpriseId !== null)}`, `enterpriseInstall=${yesNo(auth.value.isEnterpriseInstall)}`));

  const listed = await listChannels(gateway, token, budget, o.signal);
  if (listed.kind !== "ok") return endEarly(o, listed, "channels");
  const selection = selectChannels(args.channels, listed.value.channels);
  if (!selection.ok) {
    o.stdout.write(line("STOP channel_not_member", `index=${selection.index}`));
    return 3;
  }
  const sel = selection.channels;
  o.stdout.write(
    line(
      "CHANNELS",
      `selected=${sel.length}`,
      `private=${sel.filter((c) => c.isPrivate).length}`,
      `orgShared=${sel.filter((c) => c.isOrgShared).length}`,
      `extShared=${sel.filter((c) => c.isExtShared).length}`,
      `available=${listed.value.channels.length}`,
      `listCalls=${listed.value.calls}`,
    ),
  );

  const reader = new SlackChannelReader(gateway, budget);
  let failed = 0;
  let notRead = 0;
  let stoppedAt: number | null = null;
  for (const [i, channel] of sel.entries()) {
    const label = `ch${i + 1}`;
    if (stoppedAt !== null) {
      o.stdout.write(line("CHANNEL", label, "status=not_read"));
      notRead++;
      continue;
    }
    const r = await measureChannel(reader, token, channel, args.window, args.maxThreads, o.now);
    if (r.status === "aborted") return aborted(o);
    o.stdout.write(line("CHANNEL", label, ...r.parts));
    if (r.status !== "ok") failed++;
    if (r.status === "deadline") stoppedAt = i;
  }
  const s = budget.stats;
  o.stdout.write(line("RATE", `rateLimited=${s.rateLimited}`, `maxRetryAfterSec=${s.maxRetryAfterSec}`, `waitedMs=${s.waitedMs}`));
  const ms = Math.round(o.now() - started);
  if (failed > 0 || notRead > 0) {
    o.stdout.write(line("PARTIAL", `channels=${sel.length}`, `failed=${failed}`, `notRead=${notRead}`, `calls=${s.calls}`, `ms=${ms}`));
    return 1;
  }
  o.stdout.write(line("OK", `channels=${sel.length}`, `calls=${s.calls}`, `ms=${ms}`));
  return 0;
}

async function reach(o: RunSlackCheckOptions, gateway: SlackGateway): Promise<number> {
  const started = o.now();
  const r = await gateway.probe({ timeoutMs: SLACK_CALL_TIMEOUT_MS, signal: o.signal });
  if (o.signal.aborted) return aborted(o);
  const ms = Math.round(o.now() - started);
  if (r.ok) {
    o.stdout.write(line("REACH OK", `ms=${ms}`, envPart(o.env)));
    return 0;
  }
  o.stdout.write(line("REACH FAIL", failurePart(r.failure), `ms=${ms}`, envPart(o.env)));
  return 1;
}

function aborted(o: RunSlackCheckOptions): number {
  o.stdout.write(line("ABORTED"));
  return 130;
}

function endEarly(o: RunSlackCheckOptions, r: Exclude<ReadResult<unknown>, { kind: "ok" }>, step: string): number {
  if (r.kind === "stopped") {
    if (r.reason === "aborted") return aborted(o);
    o.stdout.write(line("FAIL", step, r.reason === "deadline" ? "deadline" : "page_cap"));
    return 1;
  }
  o.stdout.write(line("FAIL", step, failurePart(r.failure)));
  return 1;
}

/** `users.conversations` mọi trang (170; lệnh chấm thử 172 dùng lại). */
export async function listChannels(
  gateway: SlackGateway,
  token: SlackUserToken,
  budget: SlackCallBudget,
  signal: AbortSignal,
): Promise<ReadResult<{ channels: SlackChannel[]; calls: number }>> {
  const channels: SlackChannel[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_CHANNEL_LIST_PAGES; page++) {
    const at: string | null = cursor;
    const r: ReadResult<SlackPage<SlackChannel>> = await budget.call(() => gateway.listMyChannels(token, at, { timeoutMs: SLACK_CALL_TIMEOUT_MS, signal }));
    if (r.kind !== "ok") return r;
    channels.push(...r.value.items);
    if (!r.value.hasMore || r.value.nextCursor === null) return { kind: "ok", value: { channels, calls: page + 1 } };
    cursor = r.value.nextCursor;
  }
  return { kind: "stopped", reason: "page_cap" };
}

interface ChannelOutcome {
  readonly status: "ok" | "failed" | "rate_limited" | "deadline" | "aborted";
  readonly parts: readonly string[];
}

async function measureChannel(
  reader: SlackChannelReader,
  token: SlackUserToken,
  channel: SlackChannel,
  window: VnDateWindow,
  maxThreads: number,
  now: () => number,
): Promise<ChannelOutcome> {
  const started = now();
  const history = await reader.history(token, channel.id, slackTs(window.readStart), slackTs(window.rangeEnd));
  let historyCalls = history.calls;
  let repliesCalls = 0;
  const stopped = (r: Exclude<ReadResult<unknown>, { kind: "ok" }>): ChannelOutcome => {
    const calls = [`historyCalls=${historyCalls}`, `repliesCalls=${repliesCalls}`, `ms=${Math.round(now() - started)}`];
    if (r.kind === "stopped") {
      if (r.reason === "aborted") return { status: "aborted", parts: [] };
      return { status: r.reason === "deadline" ? "deadline" : "failed", parts: [`status=${r.reason}`, ...calls] };
    }
    const status = r.failure.kind === "rate_limited" ? "rate_limited" : "failed";
    return { status, parts: [`status=${status}`, failurePart(r.failure), ...calls] };
  };
  if (history.kind !== "ok") return stopped(history);
  historyCalls = history.value.calls;
  const c = classifyHistory(history.value.messages, window);
  const active = [...c.threadsInRange, ...c.oldThreads];
  const toRead = active.slice(0, maxThreads);
  let replies = 0;
  let maxPerCall = history.value.maxPerCall;
  for (const threadTs of toRead) {
    const r = await reader.replies(token, channel.id, threadTs, slackTs(window.rangeStart), slackTs(window.rangeEnd));
    repliesCalls += r.calls;
    if (r.kind !== "ok") return stopped(r);
    maxPerCall = Math.max(maxPerCall, r.value.maxPerCall);
    replies += countRepliesInRange(r.value.messages, threadTs, window);
  }
  return {
    status: "ok",
    parts: [
      "status=ok",
      `messages=${c.messagesInRange}`,
      `threads=${c.threadsInRange.length}`,
      `replies=${replies}`,
      `oldThreads=${c.oldThreads.length}`,
      `lookbackNeededDays=${c.lookbackNeededDays}`,
      `latestReplyMissing=${c.latestReplyMissing}`,
      `threadsSkipped=${active.length - toRead.length}`,
      `historyCalls=${historyCalls}`,
      `repliesCalls=${repliesCalls}`,
      `maxPerCall=${maxPerCall}`,
      `limitRequested=${DEFAULT_PAGE_LIMIT}`,
      `lookbackDays=${window.lookbackDays}`,
      `ms=${Math.round(now() - started)}`,
    ],
  };
}

/** Bọc lỗi ngoài dự kiến (170 AC-12): một dòng `FAIL internal`, không stack, không dữ liệu. */
export async function runSlackCheckSafely(o: RunSlackCheckOptions): Promise<number> {
  try {
    return await runSlackCheck(o);
  } catch {
    o.stdout.write(line("FAIL internal"));
    return 1;
  }
}
