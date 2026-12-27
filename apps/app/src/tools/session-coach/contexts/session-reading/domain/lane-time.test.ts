import { describe, expect, it } from "vitest";
import type { TimeSegment } from "../../../shared/timeline/session-timeline.ts";
import { activeMs, splitLane, totalsIn, type BackgroundSpan, type LaneCall, type LaneMark } from "./lane-time.ts";

const M = 60_000;
const mark = (at: number, kind: LaneMark["kind"], o: Partial<LaneMark> = {}): LaneMark => ({ at: at * M, kind, ...o });
const call = (kind: LaneCall["kind"], start: number, end: number | null, o: Partial<LaneCall> = {}): LaneCall => ({ kind, label: kind, start: start * M, end: end === null ? null : end * M, outcome: "passed", byHook: false, timeoutMs: null, ...o });
const shown = (s: readonly TimeSegment[]): string[] => s.map((x) => `${x.start / M}+${x.ms / M} ${x.kind}${x.why === null ? "" : `:${x.why}`}${x.label === null ? "" : ` ${x.label}`}`);
const split = (marks: LaneMark[], calls: LaneCall[] = [], background: BackgroundSpan[] = []) => shown(splitLane(marks, calls, background));

describe("splitLane (211 AC-1, AC-2)", () => {
  it("mỗi lúc một loại, phủ kín từ dòng đầu tới dòng cuối", () => {
    const marks = [mark(0, "typed"), mark(2, "assistant", { calls: true }), mark(6, "result"), mark(7, "assistant"), mark(12, "typed"), mark(13, "assistant")];
    const segments = splitLane(marks, [call("command", 2, 6, { label: "pnpm test" })]);
    expect(shown(segments)).toEqual(["0+2 claude", "2+4 command pnpm test", "6+1 claude", "7+5 user", "12+1 claude"]);
    const t = totalsIn(segments);
    expect(Object.values(t).reduce((a, b) => a + b, 0)).toBe(13 * M);
    expect(totalsIn(segments, 3 * M, 8 * M)).toMatchObject({ command: 3 * M, claude: M, user: M });
  });

  it("nhiều lời gọi chồng nhau: hỏi user, rồi agent, rồi lệnh, rồi tool", () => {
    const marks = [mark(0, "assistant", { calls: true }), mark(10, "result")];
    expect(split(marks, [call("tool", 0, 10), call("command", 0, 8), call("agent", 1, 6), call("ask", 2, 3)])).toEqual(["0+1 command command", "1+1 agent agent", "2+1 user", "3+3 agent agent", "6+2 command command", "8+2 tool tool"]);
  });

  it("chờ user quá 30 phút là nghỉ, kể cả khi bị cắt bởi lệnh /… giữa chừng; đúng 30 phút thì chưa", () => {
    expect(split([mark(0, "assistant"), mark(20, "typed"), mark(20, "typed"), mark(45, "typed")])).toEqual(["0+45 idle"]);
    expect(split([mark(0, "assistant"), mark(30, "typed")])).toEqual(["0+30 user"]);
  });

  it("Claude im hơn 30 phút giữa lượt là nghỉ (máy ngủ), còn nói đều đều thì không", () => {
    expect(split([mark(0, "typed"), mark(50, "assistant")])).toEqual(["0+50 idle"]);
    expect(split([mark(0, "typed"), ...Array.from({ length: 6 }, (_, i) => mark(10 * (i + 1), "assistant"))])).toEqual(["0+60 claude"]);
  });

  it("lệnh dài hơn hạn giờ: phần dư là chưa rõ; đặt hạn dài hơn hoặc do hook chạy thì tính hết là lệnh", () => {
    const marks = [mark(0, "assistant", { calls: true }), mark(25, "result")];
    expect(split(marks, [call("command", 0, 25)])).toEqual(["0+10 command command", "10+15 unknown:over_limit command"]);
    expect(split(marks, [call("command", 0, 25, { timeoutMs: 30 * M })])).toEqual(["0+25 command command"]);
    expect(split(marks, [call("command", 0, 25, { byHook: true })])).toEqual(["0+25 command command"]);
  });

  it("sửa file nhanh là việc của Claude, lâu bất thường thì chưa rõ; user từ chối lệnh là chờ user", () => {
    const marks = [mark(0, "assistant", { calls: true }), mark(2, "result")];
    expect(split([mark(0, "assistant", { calls: true }), mark(0.1, "result"), mark(2, "assistant")], [call("file", 0, 0.1)])).toEqual(["0+2 claude"]);
    expect(split(marks, [call("file", 0, 2)])).toEqual(["0+2 unknown:slow_file_tool"]);
    expect(split(marks, [call("command", 0, 2, { outcome: "refused" })])).toEqual(["0+2 user"]);
  });

  it("Claude đã dừng rồi được đánh thức: chờ đúng việc vừa xong, agent nền đang chạy, hoặc chưa rõ", () => {
    const woken = (o: Partial<LaneMark> = {}): LaneMark[] => [mark(0, "typed"), mark(1, "assistant"), mark(9, "machine", o), mark(10, "assistant")];
    expect(split(woken({ finished: { kind: "command", label: "make verify" } }))).toEqual(["0+1 claude", "1+8 command make verify", "9+1 claude"]);
    expect(split(woken(), [], [{ start: 0, end: 5 * M, label: "Explore" }])).toEqual(["0+1 claude", "1+4 agent Explore", "5+4 unknown:background", "9+1 claude"]);
    expect(split(woken())).toEqual(["0+1 claude", "1+8 unknown:background", "9+1 claude"]);
  });

  it("agent nền còn chạy trong lúc chờ user là chờ agent; chữ chèn giữa lượt vẫn là Claude làm", () => {
    expect(split([mark(0, "assistant"), mark(20, "typed")], [], [{ start: -5 * M, end: 12 * M, label: "Plan" }])).toEqual(["0+12 agent Plan", "12+8 user"]);
    expect(split([mark(0, "result"), mark(1, "machine"), mark(2, "assistant")])).toEqual(["0+2 claude"]);
  });

  it("lời gọi không có kết quả: chưa rõ, không tính là lệnh chạy", () => {
    expect(split([mark(0, "assistant", { calls: true }), mark(8, "machine"), mark(9, "assistant")], [call("command", 0, null)])).toEqual(["0+8 unknown:no_result", "8+1 claude"]);
    expect(split([mark(0, "assistant"), mark(8, "result")])).toEqual(["0+8 unknown:no_result"]);
  });

  it("dưới hai dòng thì không có gì; dòng không theo thứ tự giờ vẫn ra đúng", () => {
    expect(splitLane([], [])).toEqual([]);
    expect(splitLane([mark(3, "typed")], [])).toEqual([]);
    expect(split([mark(4, "assistant"), mark(0, "typed")])).toEqual(["0+4 claude"]);
  });

  it("ngẫu nhiên: các đoạn luôn nối liền, tổng bằng cả session, không đoạn âm", () => {
    let seed = 7;
    const rnd = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 400; round++) {
      const kinds = ["assistant", "result", "typed", "machine"] as const;
      const marks = Array.from({ length: 2 + rnd(12) }, () => mark(rnd(120), kinds[rnd(4)] ?? "typed", { calls: rnd(2) === 0 }));
      const calls = Array.from({ length: rnd(6) }, () => {
        const start = rnd(120);
        return call((["ask", "agent", "command", "tool", "file"] as const)[rnd(5)] ?? "tool", start, rnd(5) === 0 ? null : start + rnd(60), { outcome: rnd(6) === 0 ? "refused" : "passed" });
      });
      const background = Array.from({ length: rnd(3) }, () => ({ start: rnd(100) * M, end: (100 + rnd(40)) * M, label: "x" }));
      const segments = splitLane(marks, calls, background);
      const at = marks.map((m) => m.at);
      const [from, to] = [Math.min(...at), Math.max(...at)];
      let expected = from;
      for (const s of segments) {
        expect(s.start).toBe(expected);
        expect(s.ms).toBeGreaterThan(0);
        expect((s.kind === "unknown") === (s.why !== null)).toBe(true);
        expected = s.start + s.ms;
      }
      expect(expected).toBe(to);
      const t = totalsIn(segments);
      expect(activeMs(t) + t.idle).toBe(to - from);
    }
  });
});
