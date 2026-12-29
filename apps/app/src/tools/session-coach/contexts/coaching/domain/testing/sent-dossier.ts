import type { CommandFact, DossierFacts } from "../../../../shared/dossier/dossier-facts.ts";
import type { DossierEntry, ElsewhereNote, SessionDossier } from "../../../../shared/dossier/session-dossier.ts";
import type { SentDossier } from "../check-findings.ts";

const MIN = 60_000;
type Said = { readonly by: "user" | "claude" | "brief"; readonly text: string | null };
type Timed = { readonly what: "claude" | "command" | "agent" | "tool" | "user" | "idle" | "unknown"; readonly min: number; readonly label?: string; readonly red?: boolean };

export const command = (label: string, o: Partial<CommandFact> = {}): CommandFact => ({ label, waitMs: 24 * MIN, runs: 6, stopped: 0, reds: 0, longestLoop: 0, others: 0, othersSlow: 0, othersRed: 0, ...o });

/** Hồ sơ đã gửi, tự dựng cho test (203): mỗi phần tử thành dòng `d1`, `d2`…; `notes` thành `n1`… */
export function sentDossier(items: ReadonlyArray<Said | Timed>, o: { readonly facts?: Partial<DossierFacts>; /** Câu, các session có nó, và câu giống nó trong session này. */ readonly notes?: ReadonlyArray<readonly [string, readonly number[], string?]>; readonly assessed?: boolean } = {}): SentDossier {
  let at = 0;
  const entries = items.map((x, i): DossierEntry => {
    const id = `d${i + 1}`;
    if ("by" in x) return { kind: "spoken", id, at, by: x.by, excerpt: x.text as never, withheld: x.text === null ? "secret" : null, cut: false, cues: [], agent: null };
    const e: DossierEntry = { kind: "time", id, at, ms: x.min * MIN, what: x.what, label: x.label ?? null, outcome: x.red === undefined ? null : x.red ? "failed" : "passed", why: null, shortRuns: 0 };
    at += e.ms;
    return e;
  });
  const notes = o.notes ?? [];
  const text = [
    "# Hồ sơ một session Claude Code",
    ...entries.map((e) => (e.kind === "spoken" ? `${e.id} | phút 0 | ${e.by}: «${e.excerpt ?? "[đã giữ lại]"}»` : `${e.id} | phút 0 | ${e.what} ${e.label ?? ""}: ${e.ms / MIN} phút`)),
    ...notes.map(([said, s], i) => `n${i + 1} | ${s.length} session | «${said}»`),
    "",
  ].join("\n");
  const none = { user: 0, claude: 0, brief: 0, corrections: 0, time: 0, timeMs: 0, agents: 0, reasons: 0 };
  const dossier: SessionDossier = {
    version: 1,
    ms: at,
    totals: { claude: 0, command: 0, agent: 0, tool: 0, user: 0, idle: 0, unknown: 0 },
    startCut: false,
    pullRequest: null,
    work: null,
    reasons: [],
    agents: [],
    entries,
    elsewhere: notes.map(([said, s, like], i): ElsewhereNote => ({ id: `n${i + 1}`, excerpt: said as never, cut: false, sessions: s.length, like: like ?? null })),
    assessed: o.assessed ?? true,
    omitted: none,
  };
  return { text, dossier, facts: { workMs: at, commands: [], agents: [], noteSessions: Object.fromEntries(notes.map(([, s], i) => [`n${i + 1}`, s])), ...o.facts } };
}

export const finding = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: "bottleneck",
  title: "Chạy lại cả bộ test sau mỗi lần sửa nhỏ",
  why: "Có vẻ Claude không biết cách chạy riêng một file.",
  otherwise: "Có thể thay đổi chạm nhiều nơi.",
  evidence: ["d1"],
  fix: { place: "claude_md", text: "Khi đang sửa, chạy `pnpm test <file>`." },
  ...o,
});
