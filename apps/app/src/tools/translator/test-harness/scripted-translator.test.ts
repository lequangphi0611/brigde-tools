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
  it("116: failNext có detail → TranslationFailure mang detail; không detail → detail undefined", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    t.failNext(1, "process_failed", "key_rejected");
    await expect(t.translate(request)).rejects.toMatchObject({ reason: "process_failed", detail: "key_rejected" });
    t.failNext(1, "process_failed");
    await expect(t.translate(request)).rejects.toMatchObject({ reason: "process_failed", detail: undefined });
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

  it("010 AC-15 setOutputs: khớp đúng text nguồn trả bản cố định, mục khác qua translator bên trong, giữ thứ tự", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    t.setOutputs({ "ログイン画面が崩れる": "Màn hình đăng nhập bị vỡ" });
    const out = await t.translate({
      ...request,
      segments: [{ id: "a", text: "ログイン画面が崩れる" }, { id: "b", text: "別の課題D" }, { id: "c", text: "ログイン画面が崩れる " }],
    });
    expect(out.segments).toEqual([
      { id: "a", text: "Màn hình đăng nhập bị vỡ" },
      { id: "b", text: "[vi] 別の課題D" },
      { id: "c", text: "[vi] ログイン画面が崩れる " },
    ]);
    const only = await t.translate({ ...request, segments: [{ id: "a", text: "ログイン画面が崩れる" }] });
    expect(only.segments).toEqual([{ id: "a", text: "Màn hình đăng nhập bị vỡ" }]);
  });

  it("010 reset xoá bản cố định; failNext và hold vẫn áp trước", async () => {
    const t = new ScriptedTranslator(new FakeTranslator());
    const req = { ...request, segments: [{ id: "a", text: "ログイン" }] };
    t.setOutputs({ ログイン: "Đăng nhập" });
    t.failNext(1, "timeout");
    await expect(t.translate(req)).rejects.toMatchObject({ reason: "timeout" });
    expect((await t.translate(req)).segments[0]!.text).toBe("Đăng nhập");
    t.hold();
    const p = t.translate(req);
    t.release();
    expect((await p).segments[0]!.text).toBe("Đăng nhập");
    t.reset();
    expect((await t.translate(req)).segments[0]!.text).toBe("[vi] ログイン");
  });
});
