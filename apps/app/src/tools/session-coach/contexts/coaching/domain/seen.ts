import { LONG_AGENT_MS, LONG_WAIT_MS, MANY_REDS } from "../../../shared/dossier/dossier-facts.ts";
import { duration } from "../../../shared/dossier/duration.ts";
import type { TimeEntry } from "../../../shared/dossier/session-dossier.ts";
import type { SentDossier } from "./check-findings.ts";
import { REPEATED_SESSIONS, type CoachFinding, type DraftFinding } from "./finding.ts";

/** Phần "thấy gì" của phát hiện (203 AC-7): mọi con số ở đây do code tính từ dòng thời gian, không lấy từ AI. */
export type Measured = Pick<CoachFinding, "seen" | "repeated" | "recheck">;

const minutes = (ms: number): string => `${Math.round(ms / 60_000)} phút`;
/** "Chưa có session nào khác…", "3 trong 7 session khác…". */
const among = (n: number, of: number, did: string, also: string): string =>
  of === 0 ? `Chưa có session khác nào ${did} để so.` : n === 0 ? `${of} session khác có ${did}, không session nào ${also}.` : `${n} trong ${of} session khác có ${did} cũng ${also}.`;

/** Nhãn gom nhiều lệnh không gọi được tên: hai session cùng có nó không có nghĩa là cùng một lệnh. */
const VAGUE: ReadonlySet<string> = new Set(["other", "multi"]);

function bottleneck(f: DraftFinding, sent: SentDossier): Measured {
  const { facts, dossier } = sent;
  const cited = dossier.entries.filter((e): e is TimeEntry => e.kind === "time" && f.evidence.includes(e.id));
  const share = facts.workMs > 0 ? ` trong ${duration(facts.workMs)} làm việc` : "";
  const seen: string[] = [];
  let [most, main] = [0, ""];
  const commands = facts.commands.filter((c) => cited.some((e) => e.what === "command" && e.label === c.label)).sort((a, b) => b.waitMs - a.waitMs);
  for (const [i, c] of commands.slice(0, 2).entries()) {
    const vague = VAGUE.has(c.label);
    const name = vague ? "các lệnh tool không nhận ra tên" : `\`${c.label}\``;
    seen.push(`Chờ ${name} tổng ${duration(c.waitMs)}${i === 0 ? share : ""}: chạy ${c.runs} lần${c.reds === 0 ? "" : `, đỏ ${c.reds} lần`}. Số phút này có thể gồm cả lúc chờ bạn duyệt quyền.`);
    if (main === "") main = `số phút chờ ${name}`;
    if (vague) continue;
    seen.push(among(c.othersSlow, c.others, "chạy lệnh này", `chờ nó từ ${minutes(LONG_WAIT_MS)} trở lên`));
    if (c.othersRed > 0) seen.push(`${c.othersRed} session khác cũng có vòng đỏ từ ${MANY_REDS} lần với lệnh này.`);
    // Đếm theo điều session này thật sự có: chờ lâu, hay đỏ nhiều.
    const same = 1 + Math.max(c.waitMs >= LONG_WAIT_MS ? c.othersSlow : 0, c.reds >= MANY_REDS ? c.othersRed : 0);
    if (same > most) most = same;
  }
  if (cited.some((e) => e.what === "agent")) {
    const a = facts.agent;
    seen.push(`Chờ agent tổng ${duration(a.waitMs)}${commands.length === 0 ? share : ""}, ${a.runs} lần gọi.`);
    seen.push(among(a.othersSlow, a.others, "gọi agent", `chờ từ ${minutes(LONG_AGENT_MS)} trở lên`));
    if (a.waitMs >= LONG_AGENT_MS) most = Math.max(most, 1 + a.othersSlow);
    if (main === "") main = "số phút chờ agent";
  }
  const tools = cited.filter((e) => e.what === "tool");
  if (tools.length > 0) {
    seen.push(`Chờ tool khác (web, MCP) ở các đoạn dưới đây: ${duration(tools.reduce((n, e) => n + e.ms, 0))}. Tool chưa so loại này với session khác.`);
    if (main === "") main = "số phút chờ tool đó";
  }
  return { seen, repeated: most >= REPEATED_SESSIONS, recheck: `${main} ở vài session sau có giảm không` };
}

function correction(f: DraftFinding, sent: SentDossier): Measured {
  const here = f.evidence.filter((id) => sent.dossier.entries.some((e) => e.id === id && e.kind === "spoken" && e.by === "user"));
  const notes = f.evidence.filter((id) => id.startsWith("n"));
  const away = new Set(notes.flatMap((id) => sent.facts.noteSessions[id] ?? [])).size;
  const total = away + (here.length > 0 ? 1 : 0);
  const seen = [
    ...(here.length > 0 ? [`Trong session này: ${here.length} câu của bạn (${here.join(", ")}).`] : []),
    ...(away > 0 ? [`Ở session khác: ${away} session có câu được AI coi là cùng ý (${notes.join(", ")}).`] : ["Chưa thấy câu cùng ý ở session khác."]),
  ];
  return { seen, repeated: total >= REPEATED_SESSIONS, recheck: "bạn còn phải nhắc điều này ở vài session sau không" };
}

export const measure = (f: DraftFinding, sent: SentDossier): Measured => (f.kind === "bottleneck" ? bottleneck(f, sent) : correction(f, sent));
