import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SettingQueuePauseStore } from "../infrastructure/setting-queue-pause-store.ts";
import { PauseQueue, ResumeQueue } from "./pause-queue.ts";

describe("006b PauseQueue / ResumeQueue", () => {
  const setup = () => {
    const settings = new SqliteSettingStore(openAppStorage({ path: ":memory:" }));
    const store = new SettingQueuePauseStore(settings);
    const logs: string[] = [];
    const deps = { store, log: (l: string) => void logs.push(l) };
    return { settings, store, logs, pause: new PauseQueue(deps), resume: new ResumeQueue(deps) };
  };
  it("mặc định không tạm dừng; pause/resume đổi cờ bền (khoá translation.queuePaused) và log một lần mỗi lần đổi", () => {
    const { settings, store, logs, pause, resume } = setup();
    expect(store.isPaused()).toBe(false);
    pause.run();
    pause.run();
    expect(store.isPaused()).toBe(true);
    expect(settings.get("translation.queuePaused")).toBe("1");
    resume.run();
    resume.run();
    expect(store.isPaused()).toBe(false);
    expect(settings.get("translation.queuePaused")).toBeNull();
    expect(logs).toEqual(["[queue] PAUSE", "[queue] RESUME"]);
  });
  it("log ném lỗi không đổi kết quả", () => {
    const { store } = setup();
    new PauseQueue({ store, log: () => { throw new Error("x"); } }).run();
    expect(store.isPaused()).toBe(true);
  });
});
