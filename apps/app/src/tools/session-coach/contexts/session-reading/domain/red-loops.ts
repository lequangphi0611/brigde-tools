import type { CommandRun, RedLoop, TimeSegment } from "../../../shared/timeline/session-timeline.ts";
import { activeMs, totalsIn } from "./lane-time.ts";
import type { WorkCommand } from "./work-command.ts";

const parts = (base: string): readonly string[] => base.split(" + ");

/**
 * Vòng đỏ rồi chạy lại của từng lệnh kiểm (211 AC-6). Lần chạy không rõ xanh hay đỏ thì bỏ qua. `pnpm lint && pnpm test` xanh thì đóng vòng của
 * cả hai lệnh, nhưng nó đỏ thì không biết của lệnh nào nên là vòng riêng.
 */
export function redLoops(runs: ReadonlyArray<{ readonly run: CommandRun; readonly command: WorkCommand }>, edits: readonly number[], segments: readonly TimeSegment[]): readonly RedLoop[] {
  /** `full`: có lần chạy cả bộ mà đỏ. */
  type Open = { readonly start: number; last: number; reds: number; withoutEdit: number; full: boolean };
  const open = new Map<string, Open>();
  const out: RedLoop[] = [];
  const close = (label: string, o: Open, end: number, closed: boolean): void => {
    out.push({ label, start: o.start, end, ms: activeMs(totalsIn(segments, o.start, end)), reds: o.reds, closed, withoutEdit: o.withoutEdit });
    open.delete(label);
  };
  const changed = (from: number, to: number): boolean => edits.some((e) => e > from && e <= to) || runs.some((r) => r.command.mayEdit && r.run.start >= from && r.run.start < to);
  for (const { run, command } of runs) {
    if (!run.check || run.ms === null || (run.outcome !== "passed" && run.outcome !== "failed")) continue;
    const end = run.start + run.ms;
    const mine = open.get(command.base);
    if (mine !== undefined && !changed(mine.last, run.start)) mine.withoutEdit++;
    if (run.outcome === "failed") {
      if (mine === undefined) open.set(command.base, { start: run.start, last: end, reds: 1, withoutEdit: 0, full: !command.partial });
      else {
        mine.reds++;
        mine.full ||= !command.partial;
        mine.last = end;
      }
      continue;
    }
    if (command.partial) {
      // Cả bộ từng đỏ thì chạy một phần mà xanh chưa nói lên gì.
      if (mine?.full === false) close(command.base, mine, end, true);
      else if (mine !== undefined) mine.last = end;
      continue;
    }
    const green = new Set(parts(command.base));
    for (const [label, o] of [...open]) if (parts(label).every((p) => green.has(p))) close(label, o, end, true);
  }
  for (const [label, o] of [...open]) close(label, o, o.last, false);
  return out.sort((a, b) => a.start - b.start);
}
