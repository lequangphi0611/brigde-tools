import { describe, expect, it } from "vitest";
import { FakeTranslator, TranslationFailure } from "@app/core-translate";
import { ScriptedTranslator } from "./scripted-translator.ts";

const request = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;

describe("ScriptedTranslator", () => {
  it("ném lỗi đã nạp đúng số lần rồi chuyển cho translator bên trong", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    t.failNext(2, "timeout");
    await expect(t.translate(request)).rejects.toMatchObject({ reason: "timeout" });
    await expect(t.translate(request)).rejects.toBeInstanceOf(TranslationFailure);
    expect(t.pendingFailures).toBe(0);
    expect((await t.translate(request)).segments[0]!.text).toBe("[vi] ログイン");
  });
  it("reset xoá lỗi đã nạp", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    t.failNext(3, "bad_output");
    t.reset();
    await expect(t.translate(request)).resolves.toBeDefined();
  });

  it("hold: lần gọi treo tới release, rồi chạy tiếp (kể cả lỗi đã nạp)", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    t.hold();
    let done = false;
    const p = t.translate(request).then((r) => {
      done = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(done).toBe(false);
    t.release();
    expect((await p).segments[0]!.text).toBe("[vi] ログイン");
    // đã tắt hold: gọi tiếp không treo
    await expect(t.translate(request)).resolves.toBeDefined();
  });
  it("release thả mọi lần gọi đang treo; reset cũng thả và xoá hold", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    t.hold();
    const a = t.translate(request);
    const b = t.translate(request);
    t.reset();
    await expect(Promise.all([a, b])).resolves.toHaveLength(2);
    await expect(t.translate(request)).resolves.toBeDefined();
  });
  it("hold rồi failNext: lỗi ném sau khi thả", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    t.hold();
    t.failNext(1, "timeout");
    const p = t.translate(request);
    t.release();
    await expect(p).rejects.toMatchObject({ reason: "timeout" });
  });
});
