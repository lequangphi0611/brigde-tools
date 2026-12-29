import type { RunOutcome, TimeKind, TimeSegment, TimeTotals, UnknownReason } from "../../../shared/timeline/session-timeline.ts";

/**
 * Chia thời gian của một luồng (session chính, hoặc một agent) sao cho **mỗi lúc thuộc đúng một loại** (211, ADR-0084). Thuần số: nhận
 * mốc của các dòng và khoảng của các lời gọi, không biết gì về chữ hay định dạng.
 */
export const IDLE_MS = 30 * 60_000;
/** Hạn tối đa mặc định của tool shell trong Claude Code; tool web, MCP cũng dùng mốc này. */
export const COMMAND_LIMIT_MS = 10 * 60_000;
/** Đọc, tìm, sửa file mất chưa tới một giây; lâu hơn mốc này thì đang chờ thứ khác. */
export const FILE_TOOL_LIMIT_MS = 20_000;

/** `typed`: người dùng gõ khi Claude đã dừng; `machine`: chữ Claude Code tạo (báo việc nền xong, hẹn giờ, nội dung chèn thêm). */
export interface LaneMark {
  readonly at: number;
  readonly kind: "assistant" | "result" | "typed" | "machine";
  /** Chỉ `assistant`: dòng có lời gọi tool, tức lượt chưa xong. */
  readonly calls?: boolean;
  /** Chỉ `machine`: việc nền vừa xong là lệnh hay agent nào. */
  readonly finished?: Waited;
}

export interface Waited {
  readonly kind: "command" | "agent";
  readonly label: string;
}

/** `ask`: tool hỏi người dùng; `file`: đọc, tìm, sửa file. */
export type CallKind = "ask" | "agent" | "command" | "tool" | "file";

export interface LaneCall {
  readonly kind: CallKind;
  readonly label: string;
  readonly start: number;
  /** `null`: không thấy kết quả. */
  readonly end: number | null;
  readonly outcome: RunOutcome;
  readonly byHook: boolean;
  /** Hạn giờ Claude đặt cho lệnh; `null` khi không đặt. */
  readonly timeoutMs: number | null;
  /** Chỉ `agent`, khi có file riêng của nó: lúc nó thật sự làm việc. */
  readonly working?: readonly BackgroundSpan[];
}

/** Agent chạy nền, theo file riêng của nó. */
export interface BackgroundSpan {
  readonly start: number;
  readonly end: number;
  readonly label: string;
}

/** Quá mốc này thì phần dư là `unknown`: máy ngủ, chờ duyệt, hay chạy lâu thật đều để lại dấu vết như nhau. */
export function limitOf(c: LaneCall): number {
  if (c.kind === "ask" || c.kind === "file") return Number.POSITIVE_INFINITY;
  if (c.kind === "agent") return c.working === undefined ? IDLE_MS : Number.POSITIVE_INFINITY;
  return c.byHook ? Number.POSITIVE_INFINITY : Math.max(c.timeoutMs ?? 0, COMMAND_LIMIT_MS);
}

type Slice = Pick<TimeSegment, "kind" | "label" | "why">;
const slice = (kind: TimeKind, label: string | null = null, why: UnknownReason | null = null): Slice => ({ kind, label, why });
const PRIORITY: Readonly<Record<CallKind, number>> = { ask: 4, agent: 3, command: 2, tool: 1, file: 0 };

function during(c: LaneCall & { readonly end: number }, at: number): Slice {
  if (c.kind === "ask" || c.outcome === "refused") return slice("user");
  if (c.kind === "agent" && c.working !== undefined && !c.working.some((w) => w.start <= at && at < w.end)) return slice("unknown", c.label, "agent_silent");
  if (c.kind !== "file") return at < c.start + limitOf(c) ? slice(c.kind, c.label) : slice("unknown", c.label, "over_limit");
  return c.end - c.start > FILE_TOOL_LIMIT_MS ? slice("unknown", null, "slow_file_tool") : slice("claude");
}

/** Loại đáng nói nhất. Cùng loại mà một lời gọi đang im thì lời gọi đang có hoạt động cho biết session chờ gì. */
function foremost(live: ReadonlyArray<LaneCall & { readonly end: number }>, at: number): Slice {
  const top = Math.max(...live.map((c) => PRIORITY[c.kind]));
  const said = live.filter((c) => PRIORITY[c.kind] === top).map((c) => during(c, at));
  return said.find((s) => s.kind !== "unknown") ?? (said[0] as Slice);
}

const hasEnd = (c: LaneCall): c is LaneCall & { readonly end: number } => c.end !== null;

/** `marks` không cần xếp sẵn. Mốc `start` của đoạn trả về là epoch ms. */
export function splitLane(marks: readonly LaneMark[], calls: readonly LaneCall[], background: readonly BackgroundSpan[] = []): readonly TimeSegment[] {
  const rows = [...marks].sort((a, b) => a.at - b.at);
  const first = rows[0];
  const last = rows.at(-1);
  if (first === undefined || last === undefined) return [];
  const done = calls.filter(hasEnd).sort((a, b) => a.start - b.start);
  const lost = new Set(calls.filter((c) => c.end === null).map((c) => c.start));
  const points = [...new Set([...rows.map((m) => m.at), ...done.flatMap((c) => [c.start, c.end, c.start + limitOf(c), ...(c.working ?? []).flatMap((w) => [w.start, w.end])]), ...background.flatMap((b) => [b.start, b.end])])]
    .filter((p) => p >= first.at && p <= last.at)
    .sort((a, b) => a - b);
  const out: TimeSegment[] = [];
  let live: Array<LaneCall & { readonly end: number }> = [];
  let row = 0;
  let call = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i] as number, points[i + 1] as number];
    while (row + 1 < rows.length && (rows[row + 1] as LaneMark).at <= a) row++;
    while (call < done.length && (done[call] as LaneCall).start <= a) live.push(done[call++] as LaneCall & { readonly end: number });
    live = live.filter((c) => c.end > a);
    const now = live.length > 0 ? foremost(live, a) : gap(rows, row, a, background, lost);
    const p = out.at(-1);
    if (p !== undefined && p.start + p.ms === a && p.kind === now.kind && p.label === now.label && p.why === now.why) out[out.length - 1] = { ...p, ms: b - p.start };
    else out.push({ ...now, start: a, ms: b - a });
  }
  // Nhiều lần chờ liền nhau (vd gõ lệnh `/…` giữa chừng) cộng lại quá mốc cũng là nghỉ.
  return out.map((s) => (s.kind === "user" && s.ms > IDLE_MS ? { ...s, kind: "idle" as const } : s));
}

/** Khoảng không có lời gọi nào đang chạy: dòng kế tiếp nói lúc đó đang chờ ai. */
function gap(rows: readonly LaneMark[], row: number, at: number, background: readonly BackgroundSpan[], lost: ReadonlySet<number>): Slice {
  const [prev, next] = [rows[row] as LaneMark, rows[row + 1] as LaneMark];
  const agent = background.find((b) => b.start <= at && at < b.end);
  const long = next.at - prev.at > IDLE_MS;
  // Lời gọi không có kết quả rồi có dòng mới: không biết lệnh đã chạy tới đâu.
  if (next.kind === "result" || (prev.kind === "assistant" && lost.has(prev.at))) return long ? slice("idle") : slice("unknown", null, "no_result");
  if (next.kind === "typed") return agent === undefined ? slice("user") : slice("agent", agent.label);
  if (next.kind === "machine" && prev.kind === "assistant") {
    if (agent !== undefined) return slice("agent", agent.label);
    // Chỉ biết lúc việc nền báo xong. Lâu thì có thể máy đã ngủ, hoặc việc xong từ sớm.
    if (next.finished !== undefined) return long ? slice("unknown", next.finished.label, "background") : slice(next.finished.kind, next.finished.label);
    return prev.calls === true ? slice("claude") : long ? slice("idle") : slice("unknown", null, "background");
  }
  return long ? slice("idle") : slice("claude");
}

export const NO_TIME: TimeTotals = { claude: 0, command: 0, agent: 0, tool: 0, user: 0, idle: 0, unknown: 0 };

/** Cộng theo loại trong `[from, to)`. */
export function totalsIn(segments: readonly TimeSegment[], from = Number.NEGATIVE_INFINITY, to = Number.POSITIVE_INFINITY): TimeTotals {
  const t = { ...NO_TIME };
  for (const s of segments) {
    const ms = Math.min(to, s.start + s.ms) - Math.max(from, s.start);
    if (ms > 0) t[s.kind] += ms;
  }
  return t;
}

export function addTotals(a: TimeTotals, b: TimeTotals): TimeTotals {
  return { claude: a.claude + b.claude, command: a.command + b.command, agent: a.agent + b.agent, tool: a.tool + b.tool, user: a.user + b.user, idle: a.idle + b.idle, unknown: a.unknown + b.unknown };
}

/** Mọi thứ trừ lúc nghỉ. */
export const activeMs = (t: TimeTotals): number => knownMs(t) + t.unknown;
/** Thời gian làm việc biết rõ là gì. */
export const knownMs = (t: TimeTotals): number => t.claude + t.command + t.agent + t.tool + t.user;
