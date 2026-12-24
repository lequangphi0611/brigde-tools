import { describe, expect, it } from "vitest";
import type { CatchupAi, CatchupAiCall, CatchupAiRequest } from "./catchup-ai.port.ts";
import { MAX_GATEWAY_WAIT_SEC, MemoAiCalls } from "./memo-ai-calls.ts";

const OK: CatchupAiCall = { ok: true, output: {}, model: "m", usage: { inputTokens: 10, outputTokens: 2 } };
const limited = (retryAfterSec?: number): CatchupAiCall => ({ ok: false, reason: "rate_limited", ...(retryAfterSec === undefined ? {} : { retryAfterSec }) });
const request = (content: string): CatchupAiRequest => ({ systemPrompt: "s", content, outputSchema: {} });
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** AI điều khiển tay: mỗi request nằm chờ tới khi test trả lời; bị cắt thì trả `aborted` như adapter thật. */
class ManualAi {
  readonly open: Array<{ content: string; answer: (call: CatchupAiCall) => void }> = [];
  readonly sent: string[] = [];
  readonly port: CatchupAi = {
    call: ({ content }, { signal }) =>
      new Promise((resolve) => {
        this.sent.push(content);
        const entry = {
          content,
          answer: (call: CatchupAiCall) => {
            this.open.splice(this.open.indexOf(entry), 1);
            resolve(call);
          },
        };
        this.open.push(entry);
        signal?.addEventListener("abort", () => entry.answer({ ok: false, reason: "aborted" }), { once: true });
      }),
  };
  answer(content: string, call: CatchupAiCall): Promise<void> {
    const entry = this.open.find((e) => e.content === content);
    if (entry === undefined) throw new Error(`không có request ${content} đang chờ`);
    entry.answer(call);
    return settle();
  }
  get waiting(): string[] {
    return this.open.map((e) => e.content);
  }
}

function setup(concurrency = 3) {
  const ai = new ManualAi();
  const abort = new AbortController();
  const waits: number[] = [];
  let at = 0;
  const calls = new MemoAiCalls(ai.port, {
    concurrency,
    signal: abort.signal,
    now: () => at,
    wait: async (ms) => {
      waits.push(ms);
      at += ms;
    },
  });
  const results = new Map<string, CatchupAiCall>();
  const send = (...contents: string[]): Promise<void> => {
    for (const c of contents) void calls.of("summarize", "ch1").call(request(c), {}).then((r) => results.set(c, r));
    return settle();
  };
  return { ai, abort, waits, calls, results, send };
}

describe("176 AC-5 gọi AI song song", () => {
  it("không quá concurrency request cùng lúc, theo thứ tự gọi; xong một thì gửi tiếp một", async () => {
    const t = setup();
    await t.send("a", "b", "c", "d", "e");
    expect(t.ai.waiting).toEqual(["a", "b", "c"]);
    await t.ai.answer("b", OK);
    expect(t.ai.waiting).toEqual(["a", "c", "d"]);
    for (const c of ["a", "c", "d", "e"]) await t.ai.answer(c, OK);
    expect([t.ai.sent, t.results.size]).toEqual([["a", "b", "c", "d", "e"], 5]);
  });

  it("key bị từ chối giữa chừng: cắt request đang chạy, không gửi request còn lại, mọi lần gọi nhận cùng lý do; kết quả đã có vẫn giữ", async () => {
    const t = setup();
    await t.send("a", "b", "c", "d");
    await t.ai.answer("a", OK);
    await t.ai.answer("b", { ok: false, reason: "key_rejected" });
    expect([t.ai.sent, t.ai.waiting]).toEqual([["a", "b", "c", "d"], []]);
    await t.send("e");
    expect(t.ai.sent).not.toContain("e");
    expect(t.results.get("a")).toEqual(OK);
    // Request xếp hàng không lọt ra khi chỗ vừa trống vì lỗi dừng.
    const queued = setup(1);
    await queued.send("x", "y");
    await queued.ai.answer("x", { ok: false, reason: "gateway_changed" });
    expect([queued.ai.sent, queued.results.get("y")]).toEqual([["x"], { ok: false, reason: "gateway_changed", sent: false }]);
    for (const c of ["b", "c", "d"]) expect(t.results.get(c)).toEqual({ ok: false, reason: "key_rejected" });
    expect(t.results.get("e")).toEqual({ ok: false, reason: "key_rejected", sent: false });
    expect(t.calls.stats.map((s) => s.result)).toEqual(["ok", "key_rejected", "aborted", "aborted"]);
  });

  it("người dùng huỷ: cắt request đang chạy, không gửi thêm; huỷ từ trước thì không gửi gì", async () => {
    const t = setup(1);
    await t.send("a", "b");
    t.abort.abort();
    await settle();
    expect([t.ai.sent, t.results.get("a"), t.results.get("b")]).toEqual([["a"], { ok: false, reason: "aborted" }, { ok: false, reason: "aborted", sent: false }]);
    const late = new MemoAiCalls(t.ai.port, { signal: t.abort.signal, now: () => 0, wait: async () => {} });
    expect(await late.of("merge", null).call(request("z"), {})).toEqual({ ok: false, reason: "aborted", sent: false });
    expect(t.ai.sent).toEqual(["a"]);
  });

  it("lỗi tạm không ảnh hưởng request khác; port ném lỗi thành failed", async () => {
    const t = setup();
    await t.send("a", "b");
    await t.ai.answer("a", { ok: false, reason: "timeout" });
    expect([t.results.get("a"), t.ai.waiting]).toEqual([{ ok: false, reason: "timeout" }, ["b"]]);
    const calls = new MemoAiCalls({ call: () => Promise.reject(new Error("x")) }, { signal: new AbortController().signal, now: () => 0, wait: async () => {} });
    expect(await calls.of("merge", null).call(request("a"), {})).toEqual({ ok: false, reason: "failed" });
  });
});

describe("176 AC-6 gọi lại khi gateway bảo chờ", () => {
  it("429 có số giây: chờ đủ rồi gửi lại đúng request đó; trong lúc chờ không gửi request mới; sau đó chạy từng request một", async () => {
    const t = setup(2);
    await t.send("a", "b", "c", "d");
    await t.ai.answer("a", limited(7));
    // `b` vẫn đang chạy: chỗ duy nhất còn lại là của nó.
    expect([t.ai.waiting, t.waits]).toEqual([["b"], []]);
    await t.ai.answer("b", OK);
    expect(t.waits).toEqual([7_000]);
    expect(t.ai.waiting).toHaveLength(1);
    while (t.ai.open.length > 0) {
      expect(t.ai.open).toHaveLength(1);
      await t.ai.answer(t.ai.open[0]!.content, OK);
    }
    expect(t.ai.sent.filter((c) => c === "a")).toHaveLength(2);
    expect([...t.results.values()].every((r) => r.ok)).toBe(true);
    expect(t.calls.stats.filter((s) => s.attempt === 2)).toHaveLength(1);
    expect(t.calls.waits).toEqual({ count: 1, ms: 7_000 });
  });

  it("quá tải (failed) có số giây: gọi lại; vẫn lỗi thì chỉ hỏng request đó", async () => {
    const t = setup();
    await t.send("a");
    await t.ai.answer("a", { ok: false, reason: "failed", retryAfterSec: 3 });
    await t.ai.answer("a", { ok: false, reason: "failed", retryAfterSec: 3 });
    expect([t.ai.sent, t.results.get("a")]).toEqual([["a", "a"], { ok: false, reason: "failed", retryAfterSec: 3 }]);
    await t.send("b");
    expect(t.ai.waiting).toEqual(["b"]);
  });

  it("gọi lại mà vẫn 429, không bảo chờ bao lâu, hay bảo chờ quá lâu: dừng cả memo, không gọi thêm", async () => {
    const twice = setup();
    await twice.send("a");
    await twice.ai.answer("a", limited(1));
    await twice.ai.answer("a", limited(1));
    await twice.send("b");
    expect([twice.ai.sent, twice.results.get("b")]).toEqual([["a", "a"], { ok: false, reason: "rate_limited", sent: false }]);
    for (const first of [limited(), limited(MAX_GATEWAY_WAIT_SEC + 1)]) {
      const t = setup();
      await t.send("a");
      await t.ai.answer("a", first);
      await t.send("b");
      expect([t.ai.sent, t.waits, t.results.get("b")]).toEqual([["a"], [], { ok: false, reason: "rate_limited", sent: false }]);
    }
  });

  it("huỷ trong lúc chờ: không gửi lại", async () => {
    const sent: string[] = [];
    const abort = new AbortController();
    const calls = new MemoAiCalls(
      { call: async ({ content }) => (sent.push(content), limited(30)) },
      { signal: abort.signal, now: () => 0, wait: async () => abort.abort() },
    );
    expect(await calls.of("summarize", "ch1").call(request("a"), {})).toEqual({ ok: false, reason: "aborted" });
    expect(sent).toEqual(["a"]);
  });
});

describe("176 AC-8 số đo từng request", () => {
  it("bước, channel, lần gọi, số ký tự, token, thời gian; không có nội dung", async () => {
    const answers = [limited(2), OK, { ok: true, output: {}, model: null } as const];
    let at = 0;
    const calls = new MemoAiCalls(
      { call: async () => ((at += 40), answers.shift()!) },
      { signal: new AbortController().signal, now: () => at, wait: async (ms) => void (at += ms) },
    );
    await calls.of("summarize", "ch2").call(request("NOI-DUNG-SLACK"), {});
    await calls.of("merge", null).call(request("xy"), {});
    expect(calls.stats).toEqual([
      { step: "summarize", channel: "ch2", attempt: 1, contentChars: 14, result: "rate_limited", inputTokens: null, outputTokens: null, ms: 40 },
      { step: "summarize", channel: "ch2", attempt: 2, contentChars: 14, result: "ok", inputTokens: 10, outputTokens: 2, ms: 40 },
      { step: "merge", channel: null, attempt: 1, contentChars: 2, result: "ok", inputTokens: null, outputTokens: null, ms: 40 },
    ]);
    expect(JSON.stringify(calls.stats)).not.toContain("NOI-DUNG");
  });
});
