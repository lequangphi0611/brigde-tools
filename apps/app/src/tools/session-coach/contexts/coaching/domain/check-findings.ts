import type { DossierFacts } from "../../../shared/dossier/dossier-facts.ts";
import type { DossierEntry, SessionDossier, TimeEntry } from "../../../shared/dossier/session-dossier.ts";
import { linked, pasteable, prose, title, unsafeFix } from "./ai-text.ts";
import { MAX_FINDINGS, type DraftFinding, type DropReason, type FindingKind, type FixPlace } from "./finding.ts";

/** Hồ sơ đã gửi: chữ đúng từng ký tự AI nhận, và dữ liệu của nó trên máy này. */
export interface SentDossier {
  readonly text: string;
  readonly dossier: SessionDossier;
  readonly facts: DossierFacts;
}

export interface CheckedFindings {
  readonly kept: readonly DraftFinding[];
  readonly dropped: readonly DropReason[];
}

const KINDS: ReadonlySet<unknown> = new Set<FindingKind>(["bottleneck", "repeated_correction"]);
const PLACES: ReadonlySet<unknown> = new Set<FixPlace>(["claude_md", "skill", "agent_brief", "env", "command", "habit"]);
/** Dưới mức này thì sửa cũng không đáng công. */
const SMALL_MS = 3 * 60_000;
/** Trần chữ của cách sửa, có ghi trong lời dặn. Ba phát hiện dài nhất vẫn vừa `CRITIQUE_ROOM`. */
export const FIX_LIMIT = { chars: 1_000, lines: 40 } as const;
/** AI đặt tiêu đề chỉ có số thì phát hiện vẫn dùng được: code đặt thay. */
const PLAIN_TITLE: Readonly<Record<FindingKind, string>> = { bottleneck: "Chỗ phải chờ hoặc phải làm đi làm lại", repeated_correction: "Điều bạn phải nhắc hoặc sửa Claude" };

/** Mỗi dòng có mã trong bản đã gửi. Admin xoá dòng nào trước khi gửi thì dòng đó không làm chứng được nữa. */
export function linesOf(text: string): ReadonlyMap<string, string> {
  return new Map([...text.matchAll(/^([dn]\d{1,4}) \| .*$/gm)].map((m) => [m[1] as string, m[0]]));
}

const isObject = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);
const isTime = (e: DossierEntry): e is TimeEntry => e.kind === "time";
/** Lệnh, agent, tool: Claude chờ. `claude`: Claude tự làm, chỉ là nghẽn khi đi cùng thứ khác. */
const WAITS: ReadonlySet<TimeEntry["what"]> = new Set(["command", "agent", "tool"]);

/** Dòng dẫn ra có chứng minh được loại phát hiện này không; trả phần dùng được. */
function supporting(kind: FindingKind, cited: readonly string[], sent: SentDossier, lines: ReadonlyMap<string, string>): readonly string[] | DropReason {
  const entries = new Map(sent.dossier.entries.map((e) => [e.id, e]));
  const said = (id: string): boolean => {
    const e = entries.get(id);
    return id.startsWith("n") || (e?.kind === "spoken" && e.excerpt !== null && e.excerpt !== "");
  };
  if (kind === "repeated_correction") {
    const byUser = cited.filter((id) => said(id) && (id.startsWith("n") || (entries.get(id) as { by?: string }).by === "user"));
    // AI dẫn câu trong session này thì câu gần giống ở session khác cũng là bằng chứng, dù AI không nhắc tới.
    const alike = sent.dossier.elsewhere.flatMap((n) => (n.like !== null && byUser.includes(n.like) && lines.has(n.id) ? [n.id] : []));
    return byUser.length === 0 ? "no_evidence" : [...new Set([...cited.filter((id) => said(id) || entries.get(id)?.kind === "time"), ...alike])];
  }
  const time = cited.flatMap((id) => entries.get(id) ?? []).filter(isTime);
  // Dòng "chưa rõ" không chứng minh gì, nhưng dẫn thêm nó thì không làm hỏng các dòng khác.
  const useful = time.filter((e) => e.what !== "user" && e.what !== "idle" && e.what !== "unknown");
  const waits = useful.filter((e) => WAITS.has(e.what));
  if (waits.length === 0) return time.some((e) => e.what === "unknown") ? "mostly_unknown" : time.length > 0 && useful.length === 0 ? "waiting_for_user" : "no_evidence";
  const labels = new Set(waits.map((e) => e.label));
  const commands = sent.facts.commands.filter((c) => labels.has(c.label));
  const agents = sent.facts.agents.filter((a) => waits.some((e) => e.what === "agent" && e.label === a.label)).reduce((n, a) => n + a.waitMs, 0);
  const waited = Math.max(waits.reduce((n, e) => n + e.ms, 0), commands.reduce((n, c) => n + c.waitMs, 0) + agents);
  if (waited < SMALL_MS && !commands.some((c) => c.reds >= 2)) return "too_small";
  return cited.filter((id) => useful.some((e) => e.id === id) || said(id));
}

function read(v: unknown, sent: SentDossier, lines: ReadonlyMap<string, string>): Omit<DraftFinding, "id"> | DropReason {
  if (!isObject(v) || !isObject(v.fix)) return "bad_shape";
  const { kind, evidence, fix } = v;
  const words = [v.title, v.why, v.otherwise, fix.text];
  if (!KINDS.has(kind) || !PLACES.has(fix.place) || !Array.isArray(evidence) || !words.every((w) => typeof w === "string")) return "bad_shape";
  const text = pasteable(fix.text as string, FIX_LIMIT.chars, FIX_LIMIT.lines);
  if (text === null || (v.why as string).trim() === "") return "bad_shape";
  const heading = title(v.title as string, 110) || PLAIN_TITLE[kind as FindingKind];
  const [why, otherwise] = [prose(v.why as string, 300), prose(v.otherwise as string, 200)];
  // Kiểm đúng chữ sẽ in: kiểm chữ gốc thì bước làm sạch có thể ghép ra thứ chưa được kiểm.
  if ([heading, why, otherwise].some(linked) || unsafeFix(text)) return "unsafe_fix";
  // AI hay viết `d12`, `[d12]`, `d12, d15` trong một chuỗi.
  const cited = [...new Set(evidence.flatMap((e) => (typeof e === "string" ? (e.toLowerCase().match(/\b[dn]\d{1,4}\b/g) ?? []) : [])))].filter((id) => lines.has(id));
  if (cited.length === 0) return "no_evidence";
  const proof = supporting(kind as FindingKind, cited, sent, lines);
  if (typeof proof === "string") return proof;
  return { kind: kind as FindingKind, title: heading, why, otherwise, evidence: proof, fix: { place: fix.place as FixPlace, text } };
}

const itemsOf = (output: unknown, key: string): readonly unknown[] | null => (isObject(output) && Array.isArray(output[key]) ? (output[key] as readonly unknown[]) : null);

/** Kiểm câu trả lời của người soi (203 AC-5). `null`: câu trả lời không theo khuôn. */
export function checkFindings(output: unknown, sent: SentDossier): CheckedFindings | null {
  const items = itemsOf(output, "findings");
  if (items === null) return null;
  const lines = linesOf(sent.text);
  const kept: DraftFinding[] = [];
  const dropped: DropReason[] = [];
  const about = new Set<string>();
  for (const item of items.slice(0, 20)) {
    const f = read(item, sent, lines);
    if (typeof f === "string") {
      dropped.push(f);
      continue;
    }
    const key = `${f.kind}|${[...f.evidence].sort().join()}`;
    if (about.has(key)) dropped.push("duplicate");
    else if (kept.length === MAX_FINDINGS) dropped.push("over_limit");
    else {
      about.add(key);
      kept.push({ id: `f${kept.length + 1}`, ...f });
    }
  }
  return { kept, dropped };
}

export interface Verdict {
  readonly verdict: "keep" | "lower" | "drop";
  readonly otherwise: string;
}

/** Kiểm câu trả lời của người phản biện (203 AC-6). Phát hiện nào không được nói tới thì coi như bị bác: im lặng không phải là đồng ý. `null`: không theo khuôn. */
export function readVerdicts(output: unknown, findings: readonly DraftFinding[]): ReadonlyMap<string, Verdict> | null {
  const items = itemsOf(output, "verdicts");
  if (items === null) return null;
  const out = new Map<string, Verdict>();
  for (const v of items) {
    if (!isObject(v) || typeof v.id !== "string" || !findings.some((f) => f.id === v.id)) continue;
    const verdict = v.verdict === "keep" || v.verdict === "lower" ? v.verdict : "drop";
    const said = typeof v.otherwise === "string" ? prose(v.otherwise, 200) : "";
    const words = linked(said) ? "" : said;
    const before = out.get(v.id);
    // Nói hai lần về một phát hiện thì lấy lời nặng hơn.
    const weight = { keep: 0, lower: 1, drop: 2 } as const;
    if (before === undefined || weight[verdict] > weight[before.verdict]) out.set(v.id, { verdict, otherwise: words });
  }
  return out;
}
