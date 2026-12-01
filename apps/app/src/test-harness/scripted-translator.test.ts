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
});
