import type { CommandRun, RedLoop, TimeSegment } from "../../../shared/timeline/session-timeline.ts";
import { activeMs, totalsIn } from "./lane-time.ts";

/** Lệnh kiểm nào, ở chỗ nào, trên phần nào. `select` trống là cả bộ. */
export interface LoopCheck {
  readonly base: string;
  readonly place: string;
  readonly select: string;
}
/** Một lần chạy lệnh, kèm phần chỉ có ở bộ nhớ. */
export interface LoopRun {
  readonly run: CommandRun;
  readonly checks: readonly LoopCheck[];
  /** Có thể đã đổi file. */
  readonly mayEdit: boolean;
  /** `null`: không có kết quả. */
  readonly end: number | null;
  /** Luồng gọi lệnh: session chính hay từng agent. */
  readonly lane: number;
}
export interface EditSpan {
  readonly start: number;
  readonly end: number;
}

interface Open {
  readonly label: string;
  readonly lane: number;
  readonly needs: readonly LoopCheck[];
  readonly start: number;
  last: number;
  /** Lần chạy gần nhất chọn gì: chỉ chạy lại **đúng** thứ đó mà không sửa mới là chạy lại vô ích. */
  lastKey: string;
  reds: number;
  ownReds: number;
  readonly inAgent: boolean;
  withoutEdit: number;
}

const sameCommand = (a: LoopCheck, b: LoopCheck): boolean => a.base === b.base && a.place === b.place;
const covers = (green: LoopCheck, need: LoopCheck): boolean => sameCommand(green, need) && (green.select === "" || green.select === need.select);
/** Cả bộ đang đỏ mà chạy riêng một file của nó: vẫn là vòng đó, đang thu hẹp để sửa. */
const narrows = (r: LoopRun, o: Open): boolean => o.lane === r.lane && o.needs.length === 1 && r.checks.length === 1 && (o.needs[0] as LoopCheck).select === "" && sameCommand(r.checks[0] as LoopCheck, o.needs[0] as LoopCheck);

/**
 * Vòng đỏ rồi chạy lại của từng lệnh kiểm (211 AC-6). Một lần chạy lại phải bắt đầu **sau** khi lần trước xong, trong cùng luồng, cùng chỗ và
 * cùng phần được chọn: ba agent cùng chạy test một lúc, hay ba file test khác nhau mỗi file đỏ một lần, không phải là chạy lại ba lần. Lần chạy
 * không rõ xanh hay đỏ thì bỏ qua. `taskStarts`: lúc chuyển sang việc khác.
 */
export function redLoops(runs: readonly LoopRun[], edits: readonly EditSpan[], segments: readonly TimeSegment[], taskStarts: readonly number[]): readonly RedLoop[] {
  const open = new Map<string, Open>();
  const out: RedLoop[] = [];
  const close = (key: string, o: Open, end: number, closed: boolean): void => {
    out.push({ label: o.label, start: o.start, end, ms: activeMs(totalsIn(segments, o.start, end)), reds: o.reds, ownReds: o.ownReds, inAgent: o.inAgent, closed, withoutEdit: o.withoutEdit });
    open.delete(key);
  };
  const editing = runs.filter((r) => r.mayEdit);
  // Sửa và chạy test có thể nằm chung một lượt của Claude, khi đó lần sửa xong sau lúc gọi lệnh một chút.
  const changed = (o: Open, r: LoopRun): boolean => edits.some((e) => e.end > o.last && e.start <= r.run.start) || editing.some((e) => (e.end ?? e.run.start) > o.last && e.run.start <= r.run.start);
  const again = (o: Open, r: LoopRun, key: string, end: number): void => {
    if (o.lastKey === key && !changed(o, r)) o.withoutEdit++;
    o.last = end;
    o.lastKey = key;
  };
  for (const r of runs) {
    const { run, end } = r;
    if (r.checks.length === 0 || end === null || run.background || (run.outcome !== "passed" && run.outcome !== "failed")) continue;
    for (const [k, o] of [...open]) if (taskStarts.some((t) => t >= o.last && t <= run.start)) close(k, o, o.last, false);
    const key = JSON.stringify([r.lane, ...r.checks.map((c) => [c.base, c.place, c.select])]);
    if (run.outcome === "failed") {
      const mine = open.get(key) ?? [...open.values()].find((o) => narrows(r, o));
      if (mine === undefined) open.set(key, { label: run.label, lane: r.lane, needs: r.checks, start: run.start, last: end, lastKey: key, reds: 1, ownReds: 1, inAgent: run.inAgent, withoutEdit: 0 });
      else if (run.start >= mine.last) {
        mine.reds++;
        if (run.label === mine.label) mine.ownReds++;
        again(mine, r, key, end);
      }
      continue;
    }
    // `pnpm lint && pnpm test` xanh thì xong cả hai; nó đỏ thì không biết của lệnh nào nên là vòng riêng.
    for (const [k, o] of [...open]) {
      if (run.start < o.last) continue;
      const done = o.needs.every((n) => r.checks.some((c) => covers(c, n)));
      if (done || narrows(r, o)) again(o, r, key, end);
      if (done) close(k, o, end, true);
    }
  }
  for (const [key, o] of [...open]) close(key, o, o.last, false);
  return out.sort((a, b) => a.start - b.start);
}
