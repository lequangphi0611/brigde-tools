import { LONG_AGENT_MS, LONG_WAIT_MS, MANY_REDS, type AgentFact, type CommandFact, type DossierFacts } from "../../../shared/dossier/dossier-facts.ts";
import type { CommandRun, RunOutcome, SessionTimeline } from "../../../shared/timeline/session-timeline.ts";
import { activeMs } from "./lane-time.ts";

const waited = (t: SessionTimeline, kind: "command" | "agent", label: string | null): number => t.segments.reduce((n, s) => (s.kind === kind && s.label === label ? n + s.ms : n), 0);
const longestLoop = (t: SessionTimeline, label: string): number => Math.max(0, ...t.loops.filter((l) => l.label === label && !l.inAgent).map((l) => l.ownReds));
const ran = (x: { readonly outcome: RunOutcome }): boolean => x.outcome !== "blocked" && x.outcome !== "refused";
const runsOf = (t: SessionTimeline, label: string): readonly CommandRun[] => t.commands.filter((c) => c.label === label && !c.inAgent);

/** `others`: các session đem so được, không kể session này. `labels`: nhãn trong hồ sơ → nhãn trong dòng thời gian. */
export function factsOf(t: SessionTimeline, others: readonly SessionTimeline[], labels: ReadonlyMap<string, string>, noteSessions: DossierFacts["noteSessions"]): DossierFacts {
  const sameProject = others.filter((o) => o.project === t.project);
  const commands = [...labels].flatMap(([label, code]): readonly CommandFact[] => {
    const all = runsOf(t, code);
    if (all.length === 0) return [];
    const runs = all.filter(ran);
    const also = sameProject.filter((o) => runsOf(o, code).some(ran));
    return [
      {
        label,
        waitMs: waited(t, "command", code),
        runs: runs.length,
        stopped: all.length - runs.length,
        reds: runs.filter((c) => c.check && c.outcome === "failed").length,
        longestLoop: longestLoop(t, code),
        others: also.length,
        othersSlow: also.filter((o) => waited(o, "command", code) >= LONG_WAIT_MS).length,
        othersRed: also.filter((o) => longestLoop(o, code) >= MANY_REDS).length,
      },
    ];
  });
  const agents = [...labels].flatMap(([label, code]): readonly AgentFact[] => {
    const waitMs = waited(t, "agent", code);
    const calls = (x: SessionTimeline) => x.agents.filter((a) => a.label === code && !a.inAgent && ran(a));
    if (waitMs === 0 && calls(t).length === 0) return [];
    const also = sameProject.filter((o) => calls(o).length > 0);
    return [{ label, waitMs, runs: calls(t).length, others: also.length, othersSlow: also.filter((o) => waited(o, "agent", code) >= LONG_AGENT_MS).length }];
  });
  const mixed = waited(t, "agent", null);
  return { workMs: activeMs(t.totals), commands, agents: mixed === 0 ? agents : [...agents, { label: null, waitMs: mixed, runs: 0, others: 0, othersSlow: 0 }], noteSessions };
}
