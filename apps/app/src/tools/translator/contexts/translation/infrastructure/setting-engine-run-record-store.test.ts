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
