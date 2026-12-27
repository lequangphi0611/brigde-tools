import { codeOf, projectCode, type ShellName } from "../../../shared/signals/friction-signal.ts";
import { TIMELINE_VERSION, type AgentRun, type CommandRun, type PullRequestMark, type RunOutcome, type SessionTimeline, type TimeSegment } from "../../../shared/timeline/session-timeline.ts";
import { FILE_TOOL_LIMIT_MS, limitOf, splitLane, totalsIn, type BackgroundSpan, type CallKind, type LaneCall, type LaneMark, type Waited } from "./lane-time.ts";
import { redLoops, type EditSpan, type LoopRun } from "./red-loops.ts";
import { judgeRun } from "./run-outcome.ts";
import { sessionOf } from "./session-id.ts";
import { isBackgrounded } from "./shell-error.ts";
import { firstLines, refusalOf, type HookRunRule } from "./tool-refusal.ts";
import { shellCallOf, type LineHeader, type MessageSide, type SessionEvent } from "./transcript-line.ts";
import { taskBranch } from "./task-branch.ts";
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
  finished: boolean;
  background: boolean;
  readonly timeoutMs: number | null;
  readonly shell: ShellName | null;
  readonly command: WorkCommand | null;
  /** Tool sửa file của dự án. */
  readonly edits: boolean;
  /** Tool MCP tạo PR: nhánh ghi trong lời gọi, trống khi không ghi. */
  readonly opensPullRequest: { readonly head: string | null } | null;
  readonly branch: string | null;
  /** Tool chờ một việc nền: id của việc đó. */
  readonly waitsFor: string | null;
  readonly cwd: string | null;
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
  /** `agentBranch`: agent tạo PR đang đứng ở nhánh nào; không có khi session chính tự tạo. */
  readonly created: Array<{ from: number; at: number; key: string | null; agentBranch?: string | null }>;
  startCut: boolean;
}

const FILE_TOOLS: ReadonlySet<string> = new Set(["Read", "Edit", "Write", "MultiEdit", "NotebookEdit", "NotebookRead", "Glob", "Grep", "LS", "TodoWrite", "TodoRead", "ToolSearch", "TaskCreate", "TaskUpdate", "TaskGet", "TaskList", "EnterPlanMode"]);
const EDIT_TOOLS: ReadonlySet<string> = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const ASK_TOOLS: ReadonlySet<string> = new Set(["AskUserQuestion", "ExitPlanMode"]);
const WAIT_TOOLS: ReadonlySet<string> = new Set(["TaskOutput", "BashOutput", "AgentOutputTool"]);
const KNOWN_TOOLS: ReadonlySet<string> = new Set(["WebFetch", "WebSearch", "Skill", "SendMessage", "Monitor", "EnterWorktree", "ExitWorktree", "KillShell", "TaskStop", "Workflow", "LSP"]);
const KNOWN_AGENTS: ReadonlySet<string> = new Set(["Explore", "Plan", "general-purpose", "claude", "fork", "statusline-setup"]);
/** Kế hoạch, ghi nhớ, nháp ở thư mục tạm: không phải sửa code của dự án. */
const NOT_PROJECT_FILE = /[\\/]\.claude[\\/](?:plans|projects)[\\/]|^(?:\/private)?\/tmp\/|^\/var\/folders\/|[\\/]AppData[\\/]Local[\\/]Temp[\\/]/i;
const MCP_PULL_REQUEST = /^mcp__.*create_(?:pull|merge)_request$/;
const PULL_REQUEST_URL = /https?:\/\/[^\s"'<>]{1,200}?\/([^\s"'<>/]{1,100}\/[^\s"'<>/]{1,100})\/(?:-\/)?(?:pull|merge_requests)\/(\d{1,9})/;
/** Lệnh tạo PR in địa chỉ trên một dòng riêng; địa chỉ nằm giữa câu khác là PR có sẵn mà lệnh khác nhắc tới. */
const PULL_REQUEST_LINE = /^[ \t]*(https?:\/\/[^\s"'<>]{1,300}\/(?:pull|merge_requests)\/\d{1,9})[ \t]*$/gm;
/** `gh` và `glab` báo PR có sẵn, rồi in địa chỉ của nó. Tên PR chứa "already exists" thì không phải câu này. */
const ALREADY_EXISTS = /^[^\n]{0,40}\ba pull request for branch [^\n]*already exists:?[ \t]*$|\bopen merge request already exists for this source branch\b/im;
const MAX_HOOK_TEXTS = 5_000;
const MAX_LINE_CHARS = 300;

/** Worktree do Claude Code tạo nằm trong `.claude/worktrees/` của dự án: vẫn là dự án đó. */
export const projectRoot = (project: string): string => project.replace(/--claude-worktrees-.*$/, "");

/** `owner/repo#12`, để link và output của lệnh tạo PR so được với nhau. */
function pullRequestKey(text: string): string | null {
  const m = PULL_REQUEST_URL.exec(text) ?? /^([^\s#]{0,200})#(\d{1,9})$/.exec(text);
  return m === null ? null : `${m[1]}#${m[2]}`.toLowerCase();
}

/** Kết quả của tool MCP là JSON có thể nhắc PR khác trong phần mô tả: chỉ tin trường địa chỉ, hoặc khi cả kết quả chỉ nhắc một PR. */
function mcpPullRequestUrl(text: string): string | undefined {
  const named = /"(?:html_url|web_url)"\s*:\s*"(https?:[^"\s]{1,300}\/(?:pull|merge_requests)\/\d{1,9})"/.exec(text)?.[1];
  if (named !== undefined) return named;
  const all = [...text.slice(0, 20_000).matchAll(new RegExp(PULL_REQUEST_URL, "g"))].map((m) => m[0]);
  return new Set(all.map(pullRequestKey)).size === 1 ? all[0] : undefined;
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
    if (session === undefined) this.sessions.set(id, (session = { project: projectRoot(s.project), viaSdk: false, main: laneOf(null), agents: new Map(), branches: [], links: [], created: [], startCut: false }));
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

  /** Có dòng cũ hơn khoảng ngày được đọc. */
  takeOlder(s: TimelineSource): void {
    if (!s.subagent && !TimelineCollector.foreign(s)) this.at(s).session.startCut = true;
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
        this.addCall(event, lane, at, s.header);
        return;
      case "tool_result":
        if (mark !== undefined) mark.kind = "result";
        if (at !== null) this.closeCall(event, session, at, s);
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

  private addCall(e: Extract<SessionEvent, { kind: "tool_use" }>, lane: Lane, start: number, { cwd, branch }: LineHeader): void {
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
      finished: false,
      background: e.input.run_in_background === true || command?.detached === true,
      timeoutMs: typeof timeout === "number" && Number.isFinite(timeout) ? timeout : null,
      shell: shell?.shell ?? null,
      command,
      edits: EDIT_TOOLS.has(e.tool) && !NOT_PROJECT_FILE.test(inputText(e.input, "file_path", "notebook_path") ?? ""),
      opensPullRequest: MCP_PULL_REQUEST.test(e.tool) ? { head: inputText(e.input, "head", "source_branch", "sourceBranch") } : null,
      branch,
      waitsFor: WAIT_TOOLS.has(e.tool) ? inputText(e.input, "task_id", "bash_id", "agentId", "agent_id") : null,
      cwd,
      taskId: null,
    };
    lane.calls.push(c);
    this.calls.set(e.toolUseId, c);
  }

  private closeCall(e: Extract<SessionEvent, { kind: "tool_result" }>, session: Session, at: number, s: TimelineSource): void {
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
      c.finished = judged.finished && !c.background;
      if (refusal?.reason === "hook" && this.hookTexts.length < MAX_HOOK_TEXTS) this.hookTexts.push(firstLines(refusal.text).map((l) => l.slice(0, MAX_LINE_CHARS)));
    } else c.outcome = refusal === null ? "passed" : refusal.reason === "user_refused" ? "refused" : refusal.reason === "hook" || refusal.reason === "permission" || refusal.reason === "invalid_input" ? "blocked" : "failed";
    this.notePullRequest(c, e, session, s);
  }

  private notePullRequest(c: Call, e: Extract<SessionEvent, { kind: "tool_result" }>, session: Session, s: TimelineSource): void {
    const by = c.command?.createsPullRequest ?? null;
    if (c.end === null || c.background || (by === null && c.opensPullRequest === null) || c.outcome === "failed" || c.outcome === "blocked" || c.outcome === "refused") return;
    // `cd ../docs && gh pr create`: PR của repo khác.
    if (by !== null && !sameTree(c.cwd, by.directory)) return;
    // `--head nhánh-khác`: PR của việc khác. `git checkout -b x && gh pr create` thì nhánh đổi ngay trong lệnh.
    const head = (by === null ? (c.opensPullRequest?.head ?? null) : by.head)?.replace(/^[^:]*:/, "") ?? null;
    if (head !== null && !head.startsWith("$") && head !== c.branch && head !== s.header.branch) return;
    // Hook chạy hộ trả kết quả bằng đường lỗi nhưng `outcome` là `passed`.
    if (e.isError && c.outcome !== "passed") return;
    if (ALREADY_EXISTS.test(e.text)) return;
    const url = by === null ? mcpPullRequestUrl(e.text) : [...e.text.slice(-20_000).matchAll(PULL_REQUEST_LINE)].at(-1)?.[1];
    if (url === undefined && (by?.how === "hidden" || c.outcome !== "passed" || /already exists|failed|aborted/i.test(e.text))) return;
    session.created.push({ from: c.start, at: c.end, key: url === undefined ? null : pullRequestKey(url), ...(s.subagent ? { agentBranch: s.header.branch } : {}) });
  }

  finish(): CollectedTimelines {
    const waited = new Map<string, Waited>();
    // Server và lệnh theo dõi file không bao giờ "xong": chúng dừng lúc nào không nói lên Claude đang chờ gì.
    for (const c of this.calls.values()) if (c.taskId !== null && c.command?.service !== true && (c.kind === "agent" || c.kind === "command")) waited.set(c.taskId, { kind: c.kind, label: c.label });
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

/** Hai lời gọi cùng luồng chồng nhau: lời gọi xong sau có thể đã phải đợi lời gọi xong trước. */
const heldUpBy = (c: Call, lane: Lane): readonly Call[] => (c.end === null ? [] : lane.calls.filter((x) => x !== c && x.end !== null && x.end > c.start && x.end < (c.end as number) && x.start < (c.end as number)));

function splitOf(lane: Lane, waited: ReadonlyMap<string, Waited>, working: ReadonlyMap<Call, readonly BackgroundSpan[]>, background: readonly BackgroundSpan[] = []): readonly TimeSegment[] {
  const marks = lane.marks.map((m): LaneMark => {
    const finished = m.taskId === undefined ? undefined : waited.get(m.taskId);
    return finished === undefined ? m : { ...m, finished };
  });
  const calls = lane.calls.map((c): LaneCall => {
    const target = c.waitsFor === null ? undefined : waited.get(c.waitsFor);
    if (target !== undefined) return { ...c, ...target };
    const spans = working.get(c);
    if (spans !== undefined) return { ...c, working: spans };
    if (c.kind !== "command" && c.kind !== "tool") return c;
    // Đi cùng một lần sửa file đang chờ duyệt: lúc đó không phải lệnh đang chạy.
    const held = heldUpBy(c, lane).filter((x) => x.kind === "ask" || (x.kind === "file" && (x.end as number) - x.start > FILE_TOOL_LIMIT_MS));
    return held.length === 0 ? c : { ...c, start: Math.max(c.start, ...held.map((x) => x.end as number)) };
  });
  return splitLane(marks, calls, background);
}

const JOIN_MS = 60_000;

/** Lúc agent thật sự làm việc: không kể nghỉ và chưa rõ. Khoảng hở dưới một phút (khởi động, trả kết quả) vẫn là đang làm. */
function workingSpans(segments: readonly TimeSegment[], label: string): readonly BackgroundSpan[] {
  const out: BackgroundSpan[] = [];
  for (const s of segments) {
    if (s.kind === "idle" || (s.kind === "unknown" && s.ms > JOIN_MS)) continue;
    const p = out.at(-1);
    if (p !== undefined && s.start - p.end <= JOIN_MS) out[out.length - 1] = { ...p, end: s.start + s.ms };
    else out.push({ start: s.start, end: s.start + s.ms, label });
  }
  return out;
}

/** Git Bash trên Windows viết `C:\\x` là `/c/x`. */
const splitPath = (p: string): readonly string[] =>
  p
    .replaceAll("\\", "/")
    .replace(/^\/([A-Za-z])(?=\/|$)/, "$1:")
    .replace(/^[A-Za-z]:/, (d) => d.toLowerCase())
    .split("/")
    .filter((x) => x !== "" && x !== ".");
/** Thư mục sau `cd`; không đoán được (nháy, biến, `~`, `-`) thì `null`. */
function resolved(cwd: string | null, target: string | null): string | null {
  if (target === null) return cwd === null ? null : splitPath(cwd).join("/");
  if (/^[~$%-]/.test(target)) return null;
  const absolute = /^(?:[\\/]|[A-Za-z]:)/.test(target);
  if (!absolute && cwd === null) return null;
  const out: string[] = [];
  for (const x of absolute ? splitPath(target) : [...splitPath(cwd as string), ...splitPath(target)]) {
    if (x === "..") out.pop();
    else out.push(x);
  }
  return out.join("/");
}
/** `target` vẫn nằm trong hay bao ngoài thư mục đang làm; không đọc được `target` thì coi là không. */
function sameTree(cwd: string | null, target: string | null): boolean {
  if (target === null || /^\$\(git rev-parse --show-toplevel\)$/.test(target)) return true;
  if (cwd === null) return false;
  const [from, to] = [`${resolved(cwd, null)}/`, resolved(cwd, target)];
  return to !== null && (from.startsWith(`${to}/`) || `${to}/`.startsWith(from));
}

function timelineOf(id: string, s: Session, waited: ReadonlyMap<string, Waited>): SessionTimeline | null {
  if (s.main.marks.length < 2) return null;
  const { start: t0, end: t1 } = span(s.main.marks);
  const lanes = [s.main, ...s.agents.values()];
  const agentLanes = new Map([...s.agents.values()].flatMap((l) => (l.agentId === null ? [] : [[l.agentId, l] as const])));
  const agentCalls = lanes.flatMap((l) => l.calls.filter((c) => c.kind === "agent")).sort((a, b) => a.start - b.start);
  const linked = new Map<Lane, number>();
  const background: BackgroundSpan[] = [];
  const working = new Map<Call, readonly BackgroundSpan[]>();
  const agents = agentCalls.map((c, i): AgentRun => {
    const lane = c.taskId === null ? undefined : agentLanes.get(c.taskId);
    const base = { start: c.start - t0, label: c.label, background: c.background, outcome: c.background ? ("unknown" as const) : c.outcome };
    if (lane === undefined || linked.has(lane)) return { ...base, ms: null, totals: null };
    linked.set(lane, i);
    const segments = splitOf(lane, waited, new Map());
    const spans = workingSpans(segments, c.label);
    if (c.background) background.push(...spans);
    // Lời gọi bắt đầu trước dòng đầu và xong sau dòng cuối của agent một chút.
    else working.set(c, spans.map((w) => ({ ...w, start: w.start - JOIN_MS, end: w.end + JOIN_MS })));
    return { ...base, ms: spans.reduce((n, w) => n + w.end - w.start, 0), totals: totalsIn(segments) };
  });
  const segments = splitOf(s.main, waited, working, background).map((x) => ({ ...x, start: x.start - t0 }));
  const runs = lanes.flatMap((lane, k) =>
    lane.calls.flatMap((c): LoopRun[] => {
      if (c.command === null) return [];
      const known = c.end !== null && !c.background && c.outcome !== "refused";
      const ms = known && heldUpBy(c, lane).length === 0 ? (c.end as number) - c.start : null;
      const run: CommandRun = { start: c.start - t0, ms, label: c.label, check: c.command.check, outcome: c.outcome, finished: c.finished, background: c.background, overLimit: known && (c.end as number) - c.start > limitOf(c), byHook: c.byHook, agent: linked.get(lane) ?? null, inAgent: lane !== s.main };
      const checks = c.command.checks.map((x) => ({ base: x.base, place: `${resolved(c.cwd, x.directory) ?? x.directory ?? ""}|${x.scope}`, select: x.select }));
      return [{ run, checks, mayEdit: c.command.mayEdit, end: c.end === null ? null : c.end - t0, lane: k }];
    }),
  );
  runs.sort((a, b) => a.run.start - b.run.start);
  const edits = lanes.flatMap((l) => l.calls.flatMap((c): EditSpan[] => (c.edits && c.outcome === "passed" && c.end !== null ? [{ start: c.start - t0, end: c.end - t0 }] : []))).sort((a, b) => a.end - b.end);
  return {
    version: TIMELINE_VERSION,
    session: id,
    project: projectCode(s.project),
    startedAt: new Date(t0).toISOString(),
    endedAt: new Date(t1).toISOString(),
    startCut: s.startCut,
    viaSdk: s.viaSdk,
    totals: totalsIn(segments),
    segments,
    commands: runs.map((r) => r.run),
    agents,
    unlinkedAgents: s.agents.size - linked.size,
    loops: redLoops(runs, edits, segments, taskStarts(s.branches).map((at) => at - t0)),
    prompts: s.main.marks.flatMap((m) => (m.kind === "typed" ? [m.at - t0] : [])).sort((a, b) => a - b),
    edits: edits.map((e) => e.end),
    pullRequests: pullRequestsOf(s, t0, t1),
  };
}

/** Lúc chuyển từ nhánh của một việc sang nhánh của việc khác; ghé nhánh chung rồi quay lại thì không tính. */
function taskStarts(marks: readonly BranchMark[]): readonly number[] {
  const out: number[] = [];
  let current: string | null = null;
  for (const m of [...marks].sort((a, b) => a.at - b.at)) {
    const branch = taskBranch(m.branch);
    if (branch === null || branch === current) continue;
    if (current !== null) out.push(m.at);
    current = branch;
  }
  return out;
}

const NEAR_MS = 5 * 60_000;

const branchAt = (marks: readonly BranchMark[], at: number): string | null => [...marks].sort((a, b) => a.at - b.at).filter((m) => m.at <= at).at(-1)?.branch ?? null;

/** Gộp hai nguồn tin: lệnh tạo PR thấy được, và dòng Claude Code ghi session gắn với PR. Thấy lúc tạo thì tin lúc đó. */
function pullRequestsOf(s: Session, t0: number, t1: number): readonly PullRequestMark[] {
  const links = new Map<string, number | null>();
  for (const l of s.links) {
    const seen = links.get(l.key);
    links.set(l.key, seen === undefined || seen === null ? l.at : l.at === null ? seen : Math.min(seen, l.at));
  }
  const out: PullRequestMark[] = [];
  for (const c of [...s.created].sort((a, b) => a.at - b.at)) {
    // Agent ở worktree riêng tạo PR cho nhánh của nó, không phải nhánh session đang đứng.
    if (c.agentBranch !== undefined && (c.agentBranch === null || c.agentBranch !== branchAt(s.branches, c.from))) continue;
    // Session đã gắn với PR này từ trước khi gọi lệnh: PR có sẵn.
    const linkedAt = c.key === null ? undefined : links.get(c.key);
    if (typeof linkedAt === "number" && linkedAt < c.from) continue;
    const key = c.key ?? [...links].find(([, at]) => at !== null && Math.abs(at - c.at) <= NEAR_MS)?.[0] ?? null;
    if (key !== null) links.delete(key);
    const code = key === null ? null : codeOf(key);
    if (code !== null && out.some((x) => x.code === code)) continue;
    out.push({ code, from: c.from - t0, at: c.at - t0, evidence: "created" });
  }
  for (const [key, at] of links) {
    // Dòng này có thể ghi ngay sau dòng hội thoại cuối, hoặc được chép lại từ lần mở trước.
    const inside = at === null ? null : Math.min(t1, Math.max(t0, at)) - t0;
    out.push({ code: codeOf(key), from: inside, at: inside, evidence: "linked" });
  }
  return out.sort((a, b) => (a.at ?? Number.POSITIVE_INFINITY) - (b.at ?? Number.POSITIVE_INFINITY));
}
