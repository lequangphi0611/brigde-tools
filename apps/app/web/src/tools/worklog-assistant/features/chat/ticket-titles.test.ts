import { describe, expect, it } from "vitest";
import { ticketTitlesOutcomeOf, type TicketTitlesOutcome } from "./api.ts";
import { createTitleLoader, savedTicketKeys, titlesSettled, titleLang, titleOf, uncheckedKeys } from "./ticket-titles.ts";

const ok = (key: string, summary: string | null = `T ${key}`) => ({ key, status: "ok" as const, summary });

/** `fetch` giả: mỗi lần gọi giữ lại để test trả lời khi muốn. */
function fake() {
  const calls: Array<{ keys: readonly string[]; signal: AbortSignal; reply: (o: TicketTitlesOutcome) => Promise<void> }> = [];
  const fetch = (keys: readonly string[], signal: AbortSignal) =>
    new Promise<TicketTitlesOutcome>((resolve) => {
      calls.push({
        keys,
        signal,
        reply: async (o) => {
          resolve(o);
          await new Promise((r) => setTimeout(r, 0));
        },
      });
    });
  const answer = async (i: number) => calls[i]!.reply({ kind: "ok", tickets: calls[i]!.keys.map((k) => ok(k)), stopped: false });
  return { calls, fetch, answer, asked: () => calls.map((c) => c.keys) };
}

describe("ticketTitlesOutcomeOf", () => {
  it("200: danh sách và có dừng hay không", () => {
    const tickets = [ok("SM-1"), { key: "SM-2", status: "unchecked", summary: null }];
    expect(ticketTitlesOutcomeOf({ status: 200, json: { tickets, stopped: { kind: "redirect" } } })).toEqual({ kind: "ok", tickets, stopped: true });
    expect(ticketTitlesOutcomeOf({ status: 200, json: { tickets: [], stopped: null } })).toMatchObject({ stopped: false });
  });
  it("409 là chưa dùng được kết nối; mã khác, thân hỏng, không trả lời là lỗi", () => {
    expect(ticketTitlesOutcomeOf({ status: 409, json: { error: "needs_reentry" } })).toEqual({ kind: "blocked", reason: "needs_reentry" });
    expect(ticketTitlesOutcomeOf({ status: 409, json: { error: "not_connected" } })).toEqual({ kind: "blocked", reason: "not_connected" });
    for (const r of [null, { status: 500, json: {} }, { status: 200, json: { tickets: [{ key: "A" }] } }]) expect(ticketTitlesOutcomeOf(r)).toEqual({ kind: "failed" });
  });
});

describe("savedTicketKeys", () => {
  it("bỏ dòng chưa có ticket và khoá trùng, giữ thứ tự", () => {
    expect(savedTicketKeys([{ logTicket: "SM-2" }, { logTicket: null }, { logTicket: "SM-1" }, { logTicket: "SM-2" }])).toEqual(["SM-2", "SM-1"]);
  });
});

describe("createTitleLoader", () => {
  it("nhóm 5 khoá, tuần tự; khoá đang hỏi hiện loading", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    const keys = Array.from({ length: 7 }, (_, i) => `SM-${i + 1}`);
    void l.ask(keys);
    expect(f.asked()).toEqual([keys.slice(0, 5)]);
    expect(titleOf(l.get(), "SM-6")).toEqual({ status: "loading" });
    await f.answer(0);
    expect(titleOf(l.get(), "SM-1")).toEqual({ status: "ok", summary: "T SM-1" });
    expect(f.asked()[1]).toEqual(["SM-6", "SM-7"]);
  });

  it("đã có kết quả thì không hỏi lại; unchecked thì hỏi lại và trong lúc đó vẫn là unchecked", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    void l.ask(["A-1", "A-2", "A-3", "A-4"]);
    await f.calls[0]!.reply({
      kind: "ok",
      tickets: [ok("A-1", null), { key: "A-2", status: "not_found", summary: null }, { key: "A-3", status: "forbidden", summary: null }, { key: "A-4", status: "unchecked", summary: null }],
      stopped: true,
    });
    void l.ask(["A-1", "A-2", "A-3", "A-4"]);
    expect(f.asked()[1]).toEqual(["A-4"]);
    expect(titleOf(l.get(), "A-4")).toEqual({ status: "unchecked" });
    expect(uncheckedKeys(l.get(), ["A-1", "A-4"])).toEqual(["A-4"]);
  });

  it("nhóm có stopped thì thôi các nhóm sau, khoá còn lại là unchecked; không phản hồi cũng vậy", async () => {
    for (const reply of ["stopped", "failed"] as const) {
      const f = fake();
      const l = createTitleLoader(f.fetch);
      const keys = Array.from({ length: 7 }, (_, i) => `SM-${i + 1}`);
      void l.ask(keys);
      await f.calls[0]!.reply(reply === "failed" ? { kind: "failed" } : { kind: "ok", tickets: keys.slice(0, 5).map((k) => ok(k)), stopped: true });
      expect(f.calls).toHaveLength(1);
      expect(titleOf(l.get(), "SM-7")).toEqual({ status: "unchecked" });
    }
  });

  it("409: thôi các nhóm sau, chỉ mã, giữ tiêu đề đã có; needs_reentry được báo", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    l.seed([{ key: "Z-1", summary: "đã biết" }, { key: "Z-2", summary: null }]);
    void l.ask(["Z-1", "Z-2", "Z-3", "Z-4", "Z-5", "Z-6", "Z-7"]);
    expect(f.asked()[0]).not.toContain("Z-1");
    await f.calls[0]!.reply({ kind: "blocked", reason: "needs_reentry" });
    expect(f.calls).toHaveLength(1);
    expect(titleOf(l.get(), "Z-3")).toBeNull();
    expect(titleOf(l.get(), "Z-1")).toEqual({ status: "ok", summary: "đã biết" });
    expect(l.get().needsReentry).toBe(true);
  });

  it("huỷ khi đổi ngày: request bị abort, trả lời về sau bị bỏ", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    void l.ask(["A-1"]);
    l.cancel();
    expect(f.calls[0]!.signal.aborted).toBe(true);
    await f.answer(0);
    expect(titleOf(l.get(), "A-1")).toBeNull();
    void l.ask(["B-1"]);
    expect(f.asked()[1]).toEqual(["B-1"]);
  });

  it("đọc lại: hỏi mọi ticket chưa có tiêu đề (unchecked, not_found, forbidden), xong thì trả về", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    void l.ask(["A-1", "A-2", "A-3"]);
    await f.calls[0]!.reply({ kind: "ok", tickets: [ok("A-1"), { key: "A-2", status: "not_found", summary: null }, { key: "A-3", status: "unchecked", summary: null }], stopped: true });
    let done = false;
    void l.retry(["A-1", "A-2", "A-3"]).then(() => (done = true));
    expect(f.asked()[1]).toEqual(["A-2", "A-3"]);
    expect(titleOf(l.get(), "A-3")).toEqual({ status: "loading" });
    await f.answer(1);
    expect(done).toBe(true);
  });

  it("reset bỏ hết; seed không đè thành rỗng", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    l.seed([{ key: "A-1", summary: "x" }]);
    l.seed([{ key: "A-1", summary: null }]);
    expect(titleOf(l.get(), "A-1")).toEqual({ status: "ok", summary: "x" });
    l.reset();
    expect(titleOf(l.get(), "A-1")).toBeNull();
  });

  it("seed khoá của nhóm đang hỏi không làm ticket phía sau bị bỏ qua", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    const keys = Array.from({ length: 7 }, (_, i) => `SM-${i + 1}`);
    void l.ask(keys);
    l.seed([{ key: "SM-1", summary: "từ khối Đã log" }, { key: "SM-2", summary: "từ khối Đã log" }]);
    await f.answer(0);
    expect(f.asked()[1]).toEqual(["SM-6", "SM-7"]);
  });

  it("unchecked, not_found, failed, 409 không đè tiêu đề đã seed", async () => {
    for (const reply of ["tickets", "stopped", "failed", "blocked"] as const) {
      const f = fake();
      const l = createTitleLoader(f.fetch);
      const keys = Array.from({ length: 7 }, (_, i) => `SM-${i + 1}`);
      void l.ask(keys);
      l.seed([{ key: "SM-1", summary: "đã biết" }, { key: "SM-6", summary: "cũng biết" }]);
      const tickets = keys.slice(0, 5).map((key) => ({ key, status: "not_found" as const, summary: null }));
      await f.calls[0]!.reply(reply === "failed" ? { kind: "failed" } : reply === "blocked" ? { kind: "blocked", reason: "not_connected" } : { kind: "ok", tickets, stopped: reply === "stopped" });
      expect(titleOf(l.get(), "SM-1"), reply).toEqual({ status: "ok", summary: "đã biết" });
      expect(titleOf(l.get(), "SM-6"), reply).toEqual({ status: "ok", summary: "cũng biết" });
    }
  });
});

describe("titleLang", () => {
  it('có kana thì "ja"; còn lại không đặt', () => {
    expect(titleLang("ログイン画面の修正")).toBe("ja");
    expect(titleLang("Sửa form đăng nhập")).toBeUndefined();
    expect(titleLang("会議")).toBeUndefined();
  });
});

describe("titlesSettled (205: khi nào được nhìn trước)", () => {
  it("chưa hỏi hay đang đọc thì chưa; đủ kết quả thì rồi", async () => {
    const f = fake();
    const l = createTitleLoader(f.fetch);
    expect(titlesSettled(l.get(), ["A-1"])).toBe(false);
    void l.ask(["A-1"]);
    expect(titlesSettled(l.get(), ["A-1"])).toBe(false);
    await f.answer(0);
    expect(titlesSettled(l.get(), ["A-1"])).toBe(true);
  });

  it("bị chặn (mất kết nối, rồi nối lại ở tab khác) và không còn gì đang đọc là đã dừng", async () => {
    for (const reason of ["not_connected", "needs_reentry"] as const) {
      const f = fake();
      const l = createTitleLoader(f.fetch);
      void l.ask(["A-1"]);
      await f.calls[0]!.reply({ kind: "blocked", reason });
      expect(titlesSettled(l.get(), ["A-1"])).toBe(true);
      void l.ask(["A-1"]);
      expect(titlesSettled(l.get(), ["A-1"])).toBe(false);
    }
  });
});
