import { LONG_AGENT_MS, LONG_WAIT_MS, MANY_REDS, type CommandFact, type DossierFacts } from "../../../shared/dossier/dossier-facts.ts";
import type { SessionTimeline } from "../../../shared/timeline/session-timeline.ts";
import { activeMs } from "./lane-time.ts";

const waited = (t: SessionTimeline, label: string): number => t.segments.reduce((n, s) => (s.kind === "command" && s.label === label ? n + s.ms : n), 0);
const redLoop = (t: SessionTimeline, label: string): boolean => t.loops.some((l) => l.label === label && l.reds >= MANY_REDS);

/** `others`: các session đem so được, không kể session này. `labels`: nhãn trong hồ sơ → nhãn trong dòng thời gian. */
export function factsOf(t: SessionTimeline, others: readonly SessionTimeline[], labels: ReadonlyMap<string, string>, noteSessions: DossierFacts["noteSessions"]): DossierFacts {
  const sameProject = others.filter((o) => o.project === t.project);
  const commands = [...labels].flatMap(([label, code]): readonly CommandFact[] => {
    const runs = t.commands.filter((c) => c.label === code && !c.inAgent && c.outcome !== "blocked" && c.outcome !== "refused");
    if (runs.length === 0) return [];
    const ran = sameProject.filter((o) => o.commands.some((c) => c.label === code && !c.inAgent));
    return [
      {
        label,
        waitMs: waited(t, code),
        runs: runs.length,
        reds: runs.filter((c) => c.check && c.outcome === "failed").length,
        others: ran.length,
        othersSlow: ran.filter((o) => waited(o, code) >= LONG_WAIT_MS).length,
        othersRed: ran.filter((o) => redLoop(o, code)).length,
      },
    ];
  });
  const withAgent = others.filter((o) => o.agents.length > 0);
  return {
    workMs: activeMs(t.totals),
    commands,
    agent: { waitMs: t.totals.agent, runs: t.agents.filter((a) => a.outcome !== "blocked" && a.outcome !== "refused").length, others: withAgent.length, othersSlow: withAgent.filter((o) => o.totals.agent >= LONG_AGENT_MS).length },
    noteSessions,
  };
}
