import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SettingPollRecordStore } from "./setting-poll-record-store.ts";

const AT = "2026-12-01T03:00:00.000Z";

describe("SettingPollRecordStore (AC-17)", () => {
  it("chưa có gì → null", () => {
    const store = new SettingPollRecordStore(new SqliteSettingStore(openAppStorage({ path: ":memory:" })));
    expect(store.last()).toBeNull();
    expect(store.lastSuccessAt()).toBeNull();
  });

  it("success ghi cả lastPoll và lastPollSuccessAt; FAIL chỉ ghi lastPoll", () => {
    const store = new SettingPollRecordStore(new SqliteSettingStore(openAppStorage({ path: ":memory:" })));
    store.record({ finishedAt: AT, status: "OK" }, true);
    store.record({ finishedAt: "2026-12-01T03:05:00.000Z", status: "FAIL", reason: "github:network" }, false);
    expect(store.last()).toEqual({ finishedAt: "2026-12-01T03:05:00.000Z", status: "FAIL", reason: "github:network" });
    expect(store.lastSuccessAt()).toBe(AT);
  });

  it("dữ liệu hỏng → null", () => {
    const settings = new SqliteSettingStore(openAppStorage({ path: ":memory:" }));
    const store = new SettingPollRecordStore(settings);
    settings.set("tracking.lastPoll", "not json");
    expect(store.last()).toBeNull();
    settings.set("tracking.lastPoll", JSON.stringify({ finishedAt: AT, status: "WAT" }));
    expect(store.last()).toBeNull();
  });

  it("đọc lại sau khi mở lại DB file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "poll-record-"));
    try {
      const file = path.join(dir, "app.db");
      const first = openAppStorage({ path: file });
      new SettingPollRecordStore(new SqliteSettingStore(first)).record({ finishedAt: AT, status: "PARTIAL" }, true);
      first.close();
      const second = openAppStorage({ path: file });
      const store = new SettingPollRecordStore(new SqliteSettingStore(second));
      expect(store.last()).toEqual({ finishedAt: AT, status: "PARTIAL" });
      expect(store.lastSuccessAt()).toBe(AT);
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
