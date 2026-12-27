import { describe, expect, it } from "vitest";
import type { BoardDto, LayoutCommand, Spot, WriteResult } from "./api.ts";
import { createSpotQueue } from "./spot-sender.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const ok: WriteResult<unknown> = { kind: "ok", data: {} };
const failed: WriteResult<unknown> = { kind: "http", status: 500, code: "internal" };
const changed: WriteResult<unknown> = { kind: "http", status: 409, code: "layout_changed" };
const unclear: WriteResult<unknown> = { kind: "unclear" };
const at = (x: number): Spot => ({ x, y: 0 });
const board = (layout: BoardDto["layout"], spots: Array<[number, Spot]>): BoardDto => ({
  layout,
  stickies: spots.map(([id, spot]) => ({ id, name: `S${id}`, color: 1, parent: null, position: id, spot, doneCount: 0, tasks: [] })),
  today: { day: "2026-01-01", items: [], previous: null }, plan: { day: "2026-01-02", items: [] }, signals: [],
});
const free: LayoutCommand = { layout: "free", spots: [{ stickyId: 1, x: 5, y: 0 }] };

function queue() {
  const sent: string[] = [];
  const answers: Array<(r: WriteResult<unknown>) => void> = [];
  const log: string[] = [];
  let read: BoardDto | null = null;
  const send = (what: string) => {
    sent.push(what);
    return new Promise<WriteResult<unknown>>((resolve) => answers.push(resolve));
  };
  const q = createSpotQueue({
    putSpot: (id, spot) => send(`${id}@${spot.x}`),
    putLayout: (command) => send(command.layout === "free" && command.spots ? "free+spots" : command.layout),
    savedSpot: (id, spot) => Promise.resolve(void log.push(`saved ${id}@${spot.x}`)),
    savedLayout: (command) => Promise.resolve(void log.push(`saved ${command.layout}`)),
    reread: () => Promise.resolve(read),
    moveFailed: (move, reason) => Promise.resolve(void log.push(`${reason} ${move.name}`)),
    settled: () => undefined,
  });
  return {
    q,
    sent,
    log,
    reads: (next: BoardDto | null) => void (read = next),
    /** Trả lời lệnh thứ `index` trong số chưa trả lời. */
    answer: async (r: WriteResult<unknown>, index = 0) => {
      answers.splice(index, 1)[0]!(r);
      await settle();
    },
  };
}
const move = (q: ReturnType<typeof queue>["q"], id: number, x: number) => q.move({ stickyId: id, name: `S${id}`, spot: at(x) });

describe("hàng lệnh dời (159 AC-9)", () => {
  it("mỗi sticky một PUT đang chạy, giữ chỗ cuối; sticky khác gửi song song", async () => {
    const { q, sent, answer } = queue();
    move(q, 1, 10);
    move(q, 1, 20);
    move(q, 1, 30);
    move(q, 2, 40);
    expect(sent).toEqual(["1@10", "2@40"]);
    await answer(ok);
    expect(sent).toEqual(["1@10", "2@40", "1@30"]);
    await answer(ok);
    await answer(ok);
    expect(q.snapshot().steps).toEqual([]);
  });

  it("lỗi: bỏ chỗ chờ và báo theo tên", async () => {
    const { q, log, answer } = queue();
    move(q, 1, 10);
    await answer(failed);
    expect(log).toEqual(["failed S1"]);
    expect(q.snapshot().steps).toEqual([]);
  });

  it("lỗi nhưng đã có chỗ mới hơn thì gửi tiếp, không báo", async () => {
    const { q, sent, log, answer } = queue();
    move(q, 1, 10);
    move(q, 1, 20);
    await answer(failed);
    expect(sent).toEqual(["1@10", "1@20"]);
    expect(log).toEqual([]);
  });

  it("mất câu trả lời: đọc lại thấy đúng chỗ thì xong, không thì báo", async () => {
    const saved = queue();
    saved.reads(board("free", [[1, at(10)]]));
    move(saved.q, 1, 10);
    await saved.answer(unclear);
    expect(saved.log).toEqual(["saved 1@10"]);

    const lost = queue();
    lost.reads(board("free", [[1, at(0)]]));
    move(lost.q, 1, 10);
    await lost.answer(unclear);
    expect(lost.log).toEqual(["failed S1"]);

    const offline = queue();
    move(offline.q, 1, 10);
    await offline.answer(unclear);
    expect(offline.log).toEqual(["failed S1"]);
  });

  it("layout_changed bỏ mọi lần dời đang chờ, chỉ báo một lần", async () => {
    const { q, sent, log, answer } = queue();
    move(q, 1, 10);
    move(q, 2, 20);
    move(q, 2, 30);
    await answer(changed);
    await answer(ok);
    expect(sent).toEqual(["1@10", "2@20"]);
    expect(log).toEqual(["changed S1"]);
    expect(q.snapshot().steps).toEqual([]);
  });

  it("sticky không còn: báo gone, không gửi tiếp chỗ của nó", async () => {
    const { q, sent, log, answer } = queue();
    move(q, 1, 10);
    move(q, 1, 20);
    await answer({ kind: "http", status: 404, code: "sticky_not_found" });
    expect(sent).toEqual(["1@10"]);
    expect(log).toEqual(["gone S1"]);
  });
});

describe("đổi kiểu bảng trong hàng lệnh (159 AC-9)", () => {
  it("chờ các lần dời trước; lần dời sau chờ nó", async () => {
    const { q, sent, answer } = queue();
    move(q, 1, 10);
    void q.setLayout({ layout: "grid" });
    void q.setLayout({ layout: "free" });
    move(q, 1, 20);
    expect(sent).toEqual(["1@10"]);
    await answer(ok);
    expect(sent).toEqual(["1@10", "grid"]);
    await answer(ok);
    expect(sent).toEqual(["1@10", "grid", "free"]);
    await answer(ok);
    expect(sent).toEqual(["1@10", "grid", "free", "1@20"]);
  });

  it("sang tự do lỗi thì bỏ mọi lần dời chờ", async () => {
    const { q, sent, answer } = queue();
    const outcome = q.setLayout(free);
    move(q, 2, 20);
    await answer(failed);
    expect(await outcome).toBe("failed");
    expect(sent).toEqual(["free+spots"]);
    expect(q.snapshot().steps).toEqual([]);
  });

  it("bảng đã tự do ở nơi khác: changed, cả khi câu trả lời bị mất", async () => {
    const refused = queue();
    const first = refused.q.setLayout(free);
    await refused.answer(changed);
    expect(await first).toBe("changed");

    const lost = queue();
    lost.reads(board("free", [[1, at(99)]]));
    const second = lost.q.setLayout(free);
    await lost.answer(unclear);
    expect(await second).toBe("changed");
  });

  it("mất câu trả lời mà đọc lại thấy đã đổi thì ok, và gửi tiếp", async () => {
    const { q, sent, reads, answer } = queue();
    reads(board("free", [[1, at(5)]]));
    const outcome = q.setLayout(free);
    move(q, 2, 20);
    await answer(unclear);
    expect(await outcome).toBe("ok");
    expect(sent).toEqual(["free+spots", "2@20"]);
  });

  it("đổi người: xoá hàng, câu trả lời cũ không làm gì, lệnh chờ không gửi", async () => {
    const { q, sent, log, answer } = queue();
    move(q, 1, 10);
    const outcome = q.setLayout({ layout: "grid" });
    move(q, 1, 20);
    q.reset();
    expect(await outcome).toBe("dropped");
    await answer(unclear);
    expect(sent).toEqual(["1@10"]);
    expect(log).toEqual([]);
    move(q, 3, 30);
    expect(sent).toEqual(["1@10", "3@30"]);
  });
});
