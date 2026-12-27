import type { CommandRun, RedLoop, TimeSegment } from "../../../shared/timeline/session-timeline.ts";
import { activeMs, totalsIn } from "./lane-time.ts";
import type { WorkCommand } from "./work-command.ts";

/** Một lần chạy lệnh, kèm phần chỉ có ở bộ nhớ. */
export interface LoopRun {
  readonly run: CommandRun;
  readonly command: WorkCommand;
  /** `null`: không có kết quả. */
  readonly end: number | null;
  /** Luồng gọi lệnh: session chính hay từng agent. */
  readonly lane: number;
  /** Thư mục và gói mà lệnh chạy: `pnpm test` ở hai gói là hai lệnh. */
  readonly place: string;
}
export interface EditSpan {
  readonly start: number;
  readonly end: number;
}

const parts = (base: string): readonly string[] => base.split(" + ");

/**
 * Vòng đỏ rồi chạy lại của từng lệnh kiểm (211 AC-6). Một lần chạy lại phải bắt đầu **sau** khi lần trước xong, trong cùng luồng và cùng chỗ: ba
 * agent cùng chạy test một lúc không phải là chạy lại ba lần. Lần chạy không rõ xanh hay đỏ thì bỏ qua. `taskStarts`: lúc chuyển sang việc khác.
 */
export function redLoops(runs: readonly LoopRun[], edits: readonly EditSpan[], segments: readonly TimeSegment[], taskStarts: readonly number[]): readonly RedLoop[] {
  type Open = { readonly label: string; readonly lane: number; readonly place: string; readonly start: number; last: number; reds: number; withoutEdit: number; full: boolean };
  const open = new Map<string, Open>();
  const out: RedLoop[] = [];
  const close = (key: string, o: Open, end: number, closed: boolean): void => {
    out.push({ label: o.label, start: o.start, end, ms: activeMs(totalsIn(segments, o.start, end)), reds: o.reds, closed, withoutEdit: o.withoutEdit });
    open.delete(key);
  };
  const editing = runs.filter((r) => r.command.mayEdit);
  // Sửa và chạy test có thể nằm chung một lượt của Claude, khi đó lần sửa xong sau lúc gọi lệnh một chút.
  const changed = (o: Open, r: LoopRun): boolean => edits.some((e) => e.end > o.last && e.start <= r.run.start) || editing.some((e) => (e.end ?? e.run.start) > o.last && e.run.start <= r.run.start);
  for (const r of runs) {
    const { run, command, end } = r;
    if (!run.check || end === null || run.background || (run.outcome !== "passed" && run.outcome !== "failed")) continue;
    for (const [key, o] of [...open]) if (taskStarts.some((t) => t >= o.last && t <= run.start)) close(key, o, o.last, false);
    const key = `${r.lane}|${r.place}|${command.base}`;
    const mine = open.get(key);
    if (mine !== undefined && run.start < mine.last) continue;
    if (mine !== undefined && !changed(mine, r)) mine.withoutEdit++;
    if (run.outcome === "failed") {
      if (mine === undefined) open.set(key, { label: command.base, lane: r.lane, place: r.place, start: run.start, last: end, reds: 1, withoutEdit: 0, full: !command.partial });
      else {
        mine.reds++;
        mine.last = end;
        mine.full ||= !command.partial;
      }
      continue;
    }
    if (command.partial) {
      // Cả bộ từng đỏ thì chạy một phần mà xanh chưa nói lên gì.
      if (mine?.full === false) close(key, mine, end, true);
      else if (mine !== undefined) mine.last = end;
      continue;
    }
    // `pnpm lint && pnpm test` xanh thì xong cả hai; nó đỏ thì không biết của lệnh nào nên là vòng riêng.
    const green = new Set(parts(command.base));
    for (const [k, o] of [...open]) if (o.place === r.place && run.start >= o.last && parts(o.label).every((p) => green.has(p))) close(k, o, end, true);
  }
  for (const [key, o] of [...open]) close(key, o, o.last, false);
  return out.sort((a, b) => a.start - b.start);
}
