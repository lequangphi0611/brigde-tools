import { codeOf, projectCode, type ShellName } from "../../../shared/signals/friction-signal.ts";
import { TIMELINE_VERSION, type AgentRun, type CommandRun, type PullRequestMark, type RunOutcome, type SessionTimeline, type TimeSegment } from "../../../shared/timeline/session-timeline.ts";
import { activeMs, limitOf, splitLane, totalsIn, type BackgroundSpan, type CallKind, type LaneCall, type LaneMark, type Waited } from "./lane-time.ts";
import { redLoops } from "./red-loops.ts";
import { judgeRun } from "./run-outcome.ts";
import { sessionOf } from "./session-id.ts";
import { isBackgrounded } from "./shell-error.ts";
import { firstLines, refusalOf, type HookRunRule } from "./tool-refusal.ts";
import { shellCallOf, type LineHeader, type MessageSide, type SessionEvent } from "./transcript-line.ts";
import { workCommandOf, type PrivateNames, type WorkCommand } from "./work-command.ts";

export interface TimelineSource {
  readonly header: LineHeader;
  readonly subagent: boolean;
  readonly project: string;
  readonly file: string;
  /** Vị trí của dòng trong file: sự kiện của dòng phụ không được sửa mốc của dòng hội thoại trước nó. */
  readonly endOffset: number;
}

/** Nhánh git đổi lúc nào; chữ thô, chỉ ở bộ nhớ. */
export interface BranchMark {
  readonly at: number;
  readonly branch: string | null;
}

export interface CollectedTimelines {
  readonly timelines: readonly SessionTimeline[];
  readonly branches: ReadonlyMap<string, readonly BranchMark[]>;
  /** Mấy dòng đầu câu trả về của hook, chữ thô: để tìm câu đánh dấu "hook chạy hộ". */
  readonly hookTexts: ReadonlyArray<readonly string[]>;
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };
interface Call {
  readonly kind: CallKind;
  label: string;
  readonly start: number;
  end: number | null;
  outcome: RunOutcome;
  byHook: boolean;
  background: boolean;
  readonly timeoutMs: number | null;
  readonly shell: ShellName | null;
  readonly command: WorkCommand | null;
  /** Tool sửa file, không tính file kế hoạch của chế độ lập kế hoạch. */
  readonly edits: boolean;
  /** Tool MCP tạo PR. */
  readonly opensPullRequest: boolean;
  /** Tool chờ một việc nền: id của việc đó. */
  readonly waitsFor: string | null;
  taskId: string | null;
}
interface Lane {
  readonly agentId: string | null;
  readonly marks: Array<Writable<LaneMark> & { readonly line: string; taskId?: string }>;
  readonly calls: Call[];
}
interface Session {
  readonly project: string;
  viaSdk: boolean;
  readonly main: Lane;
  readonly agents: Map<string, Lane>;
  readonly branches: BranchMark[];
  readonly links: Array<{ at: number | null; key: string }>;
  readonly created: Array<{ at: number; key: string | null }>;
}

const FILE_TOOLS: ReadonlySet<string> = new Set(["Read", "Edit", "Write", "MultiEdit", "NotebookEdit", "NotebookRead", "Glob", "Grep", "LS", "TodoWrite", "TodoRead", "ToolSearch", "TaskCreate", "TaskUpdate", "TaskGet", "TaskList", "EnterPlanMode"]);
const EDIT_TOOLS: ReadonlySet<string> = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const ASK_TOOLS: ReadonlySet<string> = new Set(["AskUserQuestion", "ExitPlanMode"]);
const WAIT_TOOLS: ReadonlySet<string> = new Set(["TaskOutput", "BashOutput", "AgentOutputTool"]);
const KNOWN_TOOLS: ReadonlySet<string> = new Set(["WebFetch", "WebSearch", "Skill", "SendMessage", "Monitor", "EnterWorktree", "ExitWorktree", "KillShell", "TaskStop", "Workflow", "LSP"]);
const KNOWN_AGENTS: ReadonlySet<string> = new Set(["Explore", "Plan", "general-purpose", "claude", "fork", "statusline-setup"]);
const PLAN_FILE = /[\\/]\.claude[\\/]plans[\\/]/;
const MCP_PULL_REQUEST = /^mcp__.*create_(?:pull|merge)_request$/;
const PULL_REQUEST_URL = /https?:\/\/[^\s"'<>]{1,200}?\/([^\s"'<>/]{1,100}\/[^\s"'<>/]{1,100})\/(?:-\/)?(?:pull|merge_requests)\/(\d{1,9})/;
const MAX_HOOK_TEXTS = 5_000;
const MAX_LINE_CHARS = 300;

/** Worktree do Claude Code tạo nằm trong `.claude/worktrees/` của dự án: vẫn là dự án đó. */
export const projectRoot = (project: string): string => project.replace(/--claude-worktrees-.*$/, "");

/** `owner/repo#12`, để link và output của lệnh tạo PR so được với nhau. */
function pullRequestKey(text: string): string | null {
  const m = PULL_REQUEST_URL.exec(text) ?? /^([^\s#]{0,200})#(\d{1,9})$/.exec(text);
  return m === null ? null : `${m[1]}#${m[2]}`.toLowerCase();
}

const lineOf = (s: TimelineSource): string => `${s.endOffset}|${s.file}`;
const laneOf = (agentId: string | null): Lane => ({ agentId, marks: [], calls: [] });
const inputText = (input: Readonly<Record<string, unknown>>, ...keys: readonly string[]): string | null => {
  for (const k of keys) if (typeof input[k] === "string" && input[k] !== "") return input[k];
  return null;
};

/**
 * Dựng dòng thời gian của mọi session trong **một** nguồn (211). Nhận dòng và sự kiện theo thứ tự trong file, nối lời gọi với kết quả và với
 * file của agent khi đọc xong. Chữ thô được đổi thành nhãn ngay lúc nhận.
 */
export class TimelineCollector {
  private readonly sessions = new Map<string, Session>();
  private readonly calls = new Map<string, Call>();
  private readonly hookTexts: Array<readonly string[]> = [];
  private readonly names: PrivateNames;
  private readonly hookRules: readonly HookRunRule[];

  constructor(names: PrivateNames, hookRules: readonly HookRunRule[] = []) {
    this.names = names;
    this.hookRules = hookRules;
  }

  private at(s: TimelineSource): { readonly session: Session; readonly lane: Lane } {
    const id = sessionOf(s);
    let session = this.sessions.get(id);
    if (session === undefined) this.sessions.set(id, (session = { project: projectRoot(s.project), viaSdk: false, main: laneOf(null), agents: new Map(), branches: [], links: [], created: [] }));
    if (!s.subagent) return { session, lane: session.main };
    let lane = session.agents.get(s.file);
    if (lane === undefined) session.agents.set(s.file, (lane = laneOf(/agent-([^\\/]+)\.jsonl$/.exec(s.file)?.[1] ?? null)));
    return { session, lane };
  }

  /** Bản cũ ghi luồng agent lẫn trong file chính: không phải việc của session chính. */
  private static foreign(s: TimelineSource): boolean {
    return s.header.sidechain && !s.subagent;
  }

  takeMessage(from: MessageSide, s: TimelineSource): void {
    const { at } = s.header;
    if (at === null || TimelineCollector.foreign(s)) return;
    const { session, lane } = this.at(s);
    // Dòng user không có sự kiện nào: ở session chính là người dùng chỉ dán ảnh, ở agent là lời giao việc.
    const line = lineOf(s);
    lane.marks.push(from === "assistant" ? { at, line, kind: "assistant", calls: false } : { at, line, kind: s.subagent ? "machine" : "typed" });
    if (s.subagent) return;
    if (s.header.entrypoint?.startsWith("sdk") === true) session.viaSdk = true;
    if (session.branches.at(-1)?.branch !== s.header.branch) session.branches.push({ at, branch: s.header.branch });
  }

  take(event: SessionEvent, s: TimelineSource): void {
    if (TimelineCollector.foreign(s)) return;
    const { at } = s.header;
    const { session, lane } = this.at(s);
    const last = lane.marks.at(-1);
    const mark = last?.line === lineOf(s) ? last : undefined;
    switch (event.kind) {
      case "tool_use":
        if (at === null || this.calls.has(event.toolUseId)) return;
        if (mark !== undefined) mark.calls = true;
        this.addCall(event, lane, at);
        return;
      case "tool_result":
        if (mark !== undefined) mark.kind = "result";
        if (at !== null) this.closeCall(event, session, at);
        return;
      case "machine_text":
        if (mark === undefined) return;
        mark.kind = "machine";
        if (event.task !== undefined) mark.taskId = event.task.id;
        return;
      case "pull_request": {
        const key = pullRequestKey(event.pullRequest);
        if (key !== null) session.links.push({ at, key });
        return;
      }
      default:
    }
  }

  private addCall(e: Extract<SessionEvent, { kind: "tool_use" }>, lane: Lane, start: number): void {
    const shell = shellCallOf(e);
    const command = shell === null ? null : workCommandOf(shell.command, shell.shell, this.names);
    const agent = e.tool === "Agent" || e.tool === "Task";
    const kind: CallKind = shell !== null ? "command" : agent ? "agent" : ASK_TOOLS.has(e.tool) ? "ask" : FILE_TOOLS.has(e.tool) ? "file" : "tool";
    const type = inputText(e.input, "subagent_type") ?? "general-purpose";
    const label = command?.label ?? (agent ? (KNOWN_AGENTS.has(type) ? type : this.names.code("agent", type)) : KNOWN_TOOLS.has(e.tool) || FILE_TOOLS.has(e.tool) ? e.tool : e.tool.startsWith("mcp__") ? "mcp" : "other");
    const { timeout } = e.input;
    const c: Call = {
      kind,
      label,
      start,
      end: null,
      outcome: "unknown",
      byHook: false,
      background: e.input.run_in_background === true || command?.detached === true,
      timeoutMs: typeof timeout === "number" && Number.isFinite(timeout) ? timeout : null,
      shell: shell?.shell ?? null,
      command,
      edits: EDIT_TOOLS.has(e.tool) && !PLAN_FILE.test(inputText(e.input, "file_path", "notebook_path") ?? ""),
      opensPullRequest: MCP_PULL_REQUEST.test(e.tool),
      waitsFor: WAIT_TOOLS.has(e.tool) ? inputText(e.input, "task_id", "bash_id", "agentId", "agent_id") : null,
      taskId: null,
    };
    lane.calls.push(c);
    this.calls.set(e.toolUseId, c);
  }

  private closeCall(e: Extract<SessionEvent, { kind: "tool_result" }>, session: Session, at: number): void {
    const c = this.calls.get(e.toolUseId);
    if (c === undefined || c.end !== null) return;
    c.end = Math.max(at, c.start);
    c.taskId = e.launched?.id ?? null;
    if (e.launched?.background === true) c.background = true;
    const refusal = e.isError ? refusalOf(e.text) : null;
    if (c.shell !== null && c.command !== null) {
      if (isBackgrounded(e.text)) c.background = true;
      const judged = judgeRun(e, c.shell, c.command, this.hookRules);
      // Lệnh chạy nền trả về ngay: chưa biết xanh hay đỏ.
      c.outcome = c.background && !e.isError ? "unknown" : judged.outcome;
      c.byHook = judged.byHook;
      if (refusal?.reason === "hook" && this.hookTexts.length < MAX_HOOK_TEXTS) this.hookTexts.push(firstLines(refusal.text).map((l) => l.slice(0, MAX_LINE_CHARS)));
    } else c.outcome = refusal === null ? "passed" : refusal.reason === "user_refused" ? "refused" : refusal.reason === "hook" || refusal.reason === "permission" || refusal.reason === "invalid_input" ? "blocked" : "failed";
    this.notePullRequest(c, e, session);
  }

  private notePullRequest(c: Call, e: Extract<SessionEvent, { kind: "tool_result" }>, session: Session): void {
    if (c.end === null || c.background || (!c.opensPullRequest && c.command?.createsPullRequest !== true)) return;
    // Hook chạy hộ trả kết quả bằng đường lỗi nhưng `outcome` là `passed`.
    if ((c.outcome !== "passed" && c.outcome !== "unknown") || (e.isError && c.outcome !== "passed") || /already exists/i.test(e.text)) return;
    const key = PULL_REQUEST_URL.test(e.text) ? pullRequestKey(e.text) : null;
    if (key === null && (c.outcome !== "passed" || c.command?.exitShown === false)) return;
    session.created.push({ at: c.end, key });
  }

  finish(): CollectedTimelines {
    const waited = new Map<string, Waited>();
    for (const c of this.calls.values()) if (c.taskId !== null && (c.kind === "agent" || c.kind === "command")) waited.set(c.taskId, { kind: c.kind, label: c.label });
    const timelines: SessionTimeline[] = [];
    const branches = new Map<string, readonly BranchMark[]>();
    for (const [id, s] of this.sessions) {
      const t = timelineOf(id, s, waited);
      if (t === null) continue;
      timelines.push(t);
      branches.set(id, [...s.branches].sort((a, b) => a.at - b.at));
    }
    timelines.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.session.localeCompare(b.session));
    return { timelines, branches, hookTexts: this.hookTexts };
  }
}

const span = (marks: readonly LaneMark[]): { readonly start: number; readonly end: number } => {
  let [start, end] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const m of marks) {
    if (m.at < start) start = m.at;
    if (m.at > end) end = m.at;
  }
  return { start, end };
};

function splitOf(lane: Lane, waited: ReadonlyMap<string, Waited>, background: readonly BackgroundSpan[] = []): readonly TimeSegment[] {
  const marks = lane.marks.map((m): LaneMark => {
    const finished = m.taskId === undefined ? undefined : waited.get(m.taskId);
    return finished === undefined ? m : { ...m, finished };
  });
  const calls = lane.calls.map((c): LaneCall => {
    const target = c.waitsFor === null ? undefined : waited.get(c.waitsFor);
    return target === undefined ? c : { ...c, ...target, byHook: true };
  });
  return splitLane(marks, calls, background);
}

/** Agent chạy nền có thể được gọi tiếp sau một lúc nằm yên: chỉ tính lúc nó làm việc. */
function workingSpans(segments: readonly TimeSegment[], label: string): readonly BackgroundSpan[] {
  const out: BackgroundSpan[] = [];
  for (const s of segments) {
    if (s.kind === "idle" || s.why === "background") continue;
    const p = out.at(-1);
    if (p !== undefined && p.end === s.start) out[out.length - 1] = { ...p, end: s.start + s.ms };
    else out.push({ start: s.start, end: s.start + s.ms, label });
  }
  return out;
}

function timelineOf(id: string, s: Session, waited: ReadonlyMap<string, Waited>): SessionTimeline | null {
  if (s.main.marks.length < 2) return null;
  const { start: t0, end: t1 } = span(s.main.marks);
  const lanes = [s.main, ...s.agents.values()];
  const agentLanes = new Map([...s.agents.values()].flatMap((l) => (l.agentId === null ? [] : [[l.agentId, l] as const])));
  const agentCalls = lanes.flatMap((l) => l.calls.filter((c) => c.kind === "agent")).sort((a, b) => a.start - b.start);
  const linked = new Map<Lane, number>();
  const background: BackgroundSpan[] = [];
  const agents = agentCalls.map((c, i): AgentRun => {
    const lane = c.taskId === null ? undefined : agentLanes.get(c.taskId);
    const base = { start: c.start - t0, label: c.label, background: c.background, outcome: c.background ? ("unknown" as const) : c.outcome };
    if (lane === undefined || linked.has(lane)) return { ...base, ms: null, totals: null };
    linked.set(lane, i);
    const segments = splitOf(lane, waited);
    if (c.background) background.push(...workingSpans(segments, c.label));
    const totals = totalsIn(segments.filter((x) => x.why !== "background"));
    return { ...base, ms: activeMs(totals), totals };
  });
  const segments = splitOf(s.main, waited, background).map((x) => ({ ...x, start: x.start - t0 }));
  const runs = lanes.flatMap((lane) =>
    lane.calls.flatMap((c) => {
      if (c.command === null) return [];
      const ms = c.end === null || c.background || c.outcome === "refused" ? null : c.end - c.start;
      const run: CommandRun = { start: c.start - t0, ms, label: c.label, check: c.command.check, outcome: c.outcome, background: c.background, overLimit: ms !== null && ms > limitOf(c), byHook: c.byHook, agent: linked.get(lane) ?? null, inAgent: lane !== s.main };
      return [{ run, command: c.command }];
    }),
  );
  runs.sort((a, b) => a.run.start - b.run.start);
  const edits = lanes.flatMap((l) => l.calls.flatMap((c) => (c.edits && c.outcome === "passed" && c.end !== null ? [c.end - t0] : []))).sort((a, b) => a - b);
  return {
    version: TIMELINE_VERSION,
    session: id,
    project: projectCode(s.project),
    startedAt: new Date(t0).toISOString(),
    endedAt: new Date(t1).toISOString(),
    viaSdk: s.viaSdk,
    totals: totalsIn(segments),
    segments,
    commands: runs.map((r) => r.run),
    agents,
    unlinkedAgents: s.agents.size - linked.size,
    loops: redLoops(runs, edits, segments),
    prompts: s.main.marks.flatMap((m) => (m.kind === "typed" ? [m.at - t0] : [])).sort((a, b) => a - b),
    edits,
    pullRequests: pullRequestsOf(s, t0),
  };
}

const NEAR_MS = 5 * 60_000;

/** Gộp hai nguồn tin: lệnh tạo PR thấy được, và dòng Claude Code ghi session gắn với PR. Thấy lúc tạo thì tin lúc đó. */
function pullRequestsOf(s: Session, t0: number): readonly PullRequestMark[] {
  const links = new Map<string, number | null>();
  for (const l of s.links) {
    const seen = links.get(l.key);
    links.set(l.key, seen === undefined || seen === null ? l.at : l.at === null ? seen : Math.min(seen, l.at));
  }
  const out: PullRequestMark[] = [];
  for (const c of [...s.created].sort((a, b) => a.at - b.at)) {
    const key = c.key ?? [...links].find(([, at]) => at !== null && Math.abs(at - c.at) <= NEAR_MS)?.[0] ?? null;
    if (key !== null) links.delete(key);
    const code = key === null ? null : codeOf(key);
    if (code !== null && out.some((x) => x.code === code)) continue;
    out.push({ code, at: c.at - t0, evidence: "created" });
  }
  for (const [key, at] of links) out.push({ code: codeOf(key), at: at === null ? null : Math.max(0, at - t0), evidence: "linked" });
  return out.sort((a, b) => (a.at ?? Number.POSITIVE_INFINITY) - (b.at ?? Number.POSITIVE_INFINITY));
}
