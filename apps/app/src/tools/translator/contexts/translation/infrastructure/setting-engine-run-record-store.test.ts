import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SettingEngineRunRecordStore } from "./setting-engine-run-record-store.ts";

const mk = () => {
  const settings = new SqliteSettingStore(openAppStorage({ path: ":memory:" }));
  return { settings, store: new SettingEngineRunRecordStore(settings) };
};

describe("SettingEngineRunRecordStore (AC-21)", () => {
  it("chưa có → null; ghi rồi đọc lại; ghi đè", () => {
    const { store } = mk();
    expect(store.last()).toBeNull();
    store.record({ at: "2026-12-01T03:00:00.000Z", outcome: "timeout" });
    store.record({ at: "2026-12-01T03:05:00.000Z", outcome: "ok" });
    expect(store.last()).toEqual({ at: "2026-12-01T03:05:00.000Z", outcome: "ok" });
  });
  it("dữ liệu hỏng hoặc outcome lạ → null", () => {
    const { settings, store } = mk();
    settings.set("translation.lastEngineRun", "{");
    expect(store.last()).toBeNull();
    settings.set("translation.lastEngineRun", JSON.stringify({ at: "x", outcome: "boom" }));
    expect(store.last()).toBeNull();
  });
});

describe("072 AC-14 provider", () => {
  it("ghi rồi đọc lại provider", () => {
    const { store } = mk();
    store.record({ at: "2026-12-01T03:00:00.000Z", outcome: "process_failed", provider: "anthropic-api" });
    expect(store.last()).toEqual({ at: "2026-12-01T03:00:00.000Z", outcome: "process_failed", provider: "anthropic-api" });
    store.record({ at: "2026-12-01T03:05:00.000Z", outcome: "ok", provider: "claude-cli" });
    expect(store.last()).toEqual({ at: "2026-12-01T03:05:00.000Z", outcome: "ok", provider: "claude-cli" });
  });
  it("bản ghi cũ { at, outcome } → provider vắng, không lỗi; provider lạ → vắng", () => {
    const { settings, store } = mk();
    settings.set("translation.lastEngineRun", JSON.stringify({ at: "2026-12-01T03:00:00.000Z", outcome: "timeout" }));
    const old = store.last();
    expect(old).toEqual({ at: "2026-12-01T03:00:00.000Z", outcome: "timeout" });
    expect(old && "provider" in old).toBe(false);
    settings.set("translation.lastEngineRun", JSON.stringify({ at: "2026-12-01T03:00:00.000Z", outcome: "ok", provider: "agent-sdk" }));
    expect(store.last()).toEqual({ at: "2026-12-01T03:00:00.000Z", outcome: "ok" });
  });
});

describe("116 mã lỗi key của job", () => {
  it("key_rejected, rate_limited, key_unavailable ghi rồi đọc lại được", () => {
    const { store } = mk();
    for (const outcome of ["key_rejected", "rate_limited", "key_unavailable"] as const) {
      store.record({ at: "2026-12-01T03:00:00.000Z", outcome, provider: "anthropic-api" });
      expect(store.last()).toEqual({ at: "2026-12-01T03:00:00.000Z", outcome, provider: "anthropic-api" });
    }
  });
});

describe("116 keySource", () => {
  it("ghi rồi đọc lại nguồn key; bản ghi không có hoặc giá trị lạ → vắng", () => {
    const { settings, store } = mk();
    store.record({ at: "2026-12-01T03:00:00.000Z", outcome: "key_rejected", provider: "anthropic-api", keySource: "user" });
    expect(store.last()).toEqual({ at: "2026-12-01T03:00:00.000Z", outcome: "key_rejected", provider: "anthropic-api", keySource: "user" });
    settings.set("translation.lastEngineRun", JSON.stringify({ at: "2026-12-01T03:00:00.000Z", outcome: "rate_limited", provider: "anthropic-api", keySource: "boom" }));
    expect(store.last()).toEqual({ at: "2026-12-01T03:00:00.000Z", outcome: "rate_limited", provider: "anthropic-api" });
  });
});
