import { LONG_AGENT_MS, LONG_WAIT_MS, MANY_REDS, type AgentFact, type CommandFact } from "../../../shared/dossier/dossier-facts.ts";
import { duration } from "../../../shared/dossier/duration.ts";
import type { TimeEntry } from "../../../shared/dossier/session-dossier.ts";
import type { SentDossier } from "./check-findings.ts";
import { REPEATED_SESSIONS, type CoachFinding, type DraftFinding } from "./finding.ts";

/** Phần "thấy gì" của phát hiện (203 AC-7): mọi con số ở đây do code tính từ dòng thời gian, không lấy từ AI. */
export type Measured = Pick<CoachFinding, "seen" | "repeated" | "recheck">;

/** Một thứ được dẫn làm bằng chứng: `sessions` là số session có **cùng chuyện đó**, tính cả session này. */
interface Subject {
  readonly ms: number;
  readonly seen: readonly string[];
  readonly sessions: number;
  readonly recheck: string;
}

const minutes = (ms: number): string => `${Math.round(ms / 60_000)} phút`;
/** So trên số đã làm tròn như số in ra, để không có câu "chờ 5 phút" cạnh câu "chưa tới 5 phút". */
const reaches = (ms: number, level: number): boolean => Math.round(ms / 60_000) * 60_000 >= level;

/** So với session khác. Chỉ viết "cũng" khi chính session này đạt mức đó. */
function compared(o: { readonly here: boolean; readonly slow: number; readonly others: number; readonly did: string; readonly level: string }): string {
  if (o.others === 0) return `Chưa có session khác nào cùng dự án ${o.did} để so.`;
  if (o.here) return o.slow === 0 ? `${o.others} session khác cùng dự án có ${o.did}, không session nào chờ từ ${o.level} trở lên.` : `${o.slow} trong ${o.others} session khác cùng dự án có ${o.did} cũng chờ từ ${o.level} trở lên.`;
  return `Session này chờ chưa tới ${o.level}${o.slow === 0 ? "" : `; ${o.slow} trong ${o.others} session khác cùng dự án có ${o.did} thì chờ lâu hơn mức đó`}.`;
}

/** Nhãn gom nhiều lệnh không gọi được tên: hai session cùng có nó không có nghĩa là cùng một lệnh. */
const VAGUE: ReadonlySet<string> = new Set(["other", "multi"]);

function commandSubject(c: CommandFact): Subject {
  const vague = VAGUE.has(c.label);
  const name = vague ? "các lệnh tool không nhận ra tên" : `\`${c.label}\``;
  const slow = reaches(c.waitMs, LONG_WAIT_MS);
  const looped = c.longestLoop >= MANY_REDS;
  const runs = [c.runs === 0 ? "không chạy được lần nào" : `chạy ${c.runs} lần`, ...(c.reds === 0 ? [] : [`đỏ ${c.reds} lần`]), ...(c.stopped === 0 ? [] : [`${c.stopped} lần bị chặn hoặc bị từ chối`])].join(", ");
  return {
    ms: c.waitMs,
    seen: [
      `Chờ ${name} tổng ${duration(c.waitMs)}: ${runs}. Số phút này có thể gồm cả lúc chờ bạn duyệt quyền.`,
      ...(looped ? [`Có một vòng đỏ ${c.longestLoop} lần: đỏ, sửa, chạy lại đúng lệnh đó.${c.othersRed === 0 || vague ? "" : ` ${c.othersRed} session khác cùng dự án cũng có vòng đỏ từ ${MANY_REDS} lần với lệnh này.`}`] : []),
      ...(vague || c.runs === 0 ? [] : [compared({ here: slow, slow: c.othersSlow, others: c.others, did: "chạy lệnh này", level: minutes(LONG_WAIT_MS) })]),
    ],
    sessions: vague ? 1 : 1 + Math.max(slow ? c.othersSlow : 0, looped ? c.othersRed : 0),
    recheck: looped && !vague ? `số lần ${name} đỏ rồi phải chạy lại ở vài session sau có giảm không` : `số phút chờ ${name} ở vài session sau có giảm không`,
  };
}

function agentSubject(a: AgentFact): Subject {
  if (a.label === null) return { ms: a.waitMs, seen: [`Chờ nhiều agent chạy cùng lúc: ${duration(a.waitMs)}. Không tách được cho từng agent.`], sessions: 1, recheck: "số phút chờ agent ở vài session sau có giảm không" };
  const slow = reaches(a.waitMs, LONG_AGENT_MS);
  return {
    ms: a.waitMs,
    seen: [`Chờ agent \`${a.label}\` tổng ${duration(a.waitMs)}, gọi ${a.runs} lần.`, compared({ here: slow, slow: a.othersSlow, others: a.others, did: "gọi agent này", level: minutes(LONG_AGENT_MS) })],
    sessions: 1 + (slow ? a.othersSlow : 0),
    recheck: `số phút chờ agent \`${a.label}\` ở vài session sau có giảm không`,
  };
}

function bottleneck(f: DraftFinding, sent: SentDossier): Measured {
  const { facts, dossier } = sent;
  const cited = dossier.entries.filter((e): e is TimeEntry => e.kind === "time" && f.evidence.includes(e.id));
  const is = (what: TimeEntry["what"], label: string | null): boolean => cited.some((e) => e.what === what && e.label === label);
  const tools = cited.filter((e) => e.what === "tool").reduce((n, e) => n + e.ms, 0);
  const subjects = [
    ...facts.commands.filter((c) => is("command", c.label)).map(commandSubject),
    ...facts.agents.filter((a) => is("agent", a.label)).map(agentSubject),
    ...(tools > 0 ? [{ ms: tools, seen: [`Chờ tool khác (web, MCP) ở các đoạn dưới đây: ${duration(tools)}. Chưa so được loại này với session khác.`], sessions: 1, recheck: "số phút chờ tool đó ở vài session sau có giảm không" }] : []),
  ].sort((a, b) => b.ms - a.ms);
  // Phát hiện nói về thứ tốn nhiều phút nhất trong các dòng nó dẫn; thứ dẫn kèm không được làm nó thành "lặp lại".
  const main = subjects[0];
  if (main === undefined) return { seen: [], repeated: false, recheck: "" };
  const share = facts.workMs > 0 ? [`Cả session dài ${duration(facts.workMs)}, không kể lúc nghỉ.`] : [];
  return { seen: [...main.seen, ...subjects.slice(1, 3).flatMap((s) => s.seen.slice(0, 1)), ...share], repeated: main.sessions >= REPEATED_SESSIONS, recheck: main.recheck };
}

function correction(f: DraftFinding, sent: SentDossier): Measured {
  const here = f.evidence.filter((id) => sent.dossier.entries.some((e) => e.id === id && e.kind === "spoken" && e.by === "user"));
  const notes = f.evidence.filter((id) => id.startsWith("n"));
  const away = new Set(notes.flatMap((id) => sent.facts.noteSessions[id] ?? [])).size;
  const total = away + (here.length > 0 ? 1 : 0);
  const seen = [
    ...(here.length > 0 ? [`Trong session này: ${here.length} câu của bạn (${here.join(", ")}).`] : []),
    ...(away > 0 ? [`Ở session khác: ${away} session có câu gần giống hoặc được AI coi là cùng ý (${notes.join(", ")}).`] : ["Không có câu nào ở session khác được dẫn ra, nên chưa biết có lặp lại không."]),
  ];
  return { seen, repeated: total >= REPEATED_SESSIONS, recheck: "bạn còn phải nhắc điều này ở vài session sau không" };
}

export const measure = (f: DraftFinding, sent: SentDossier): Measured => (f.kind === "bottleneck" ? bottleneck(f, sent) : correction(f, sent));
