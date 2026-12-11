import { describe, expect, it } from "vitest";
import { FakeTranslator, TranslationFailure } from "@app/core-translate";
import { EngineCallLog, RecordingEngine } from "./recording-engine.ts";
import { ScriptedTranslator } from "./scripted-translator.ts";

const request = { direction: { from: "ja", to: "vi" }, segments: [{ id: "a", text: "ログイン" }], context: { glossary: [] } } as const;

describe("071 D-9 RecordingEngine", () => {
  it("ghi { provider, model } mỗi lần được gọi rồi chuyển cho translator bên trong", async () => {
    const log = new EngineCallLog();
    const inner = new ScriptedTranslator(new FakeTranslator());
    const cli = new RecordingEngine("claude-cli", null, inner, log);
    const api = new RecordingEngine("anthropic-api", "team-default", inner, log);
    expect((await cli.translate(request)).segments).toEqual([{ id: "a", text: "[vi] ログイン" }]);
    await api.translate(request);
    expect(log.list()).toEqual([
      { provider: "claude-cli", model: null },
      { provider: "anthropic-api", model: "team-default" },
    ]);
  });

  it("ghi trước lỗi nạp và trước hold của ScriptedTranslator", async () => {
    const log = new EngineCallLog();
    const inner = new ScriptedTranslator(new FakeTranslator());
    const engine = new RecordingEngine("anthropic-api", "m", inner, log);
    inner.failNext(1, "process_failed");
    await expect(engine.translate(request)).rejects.toBeInstanceOf(TranslationFailure);
    expect(log.list()).toHaveLength(1);
    inner.hold();
    const pending = engine.translate(request);
    await new Promise((r) => setTimeout(r, 5));
    expect(log.list()).toHaveLength(2);
    inner.release();
    await pending;
  });

  it("list() trả bản sao; reset() xoá", async () => {
    const log = new EngineCallLog();
    log.record({ provider: "claude-cli", model: null });
    const snapshot = log.list();
    log.reset();
    expect(snapshot).toHaveLength(1);
    expect(log.list()).toEqual([]);
  });
});
