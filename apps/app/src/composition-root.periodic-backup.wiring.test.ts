import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { startup } from "./startup.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";

// 156: nhánh thật lắp bản sao định kỳ (adapter SQLite thật, thư mục tạm, hẹn giờ tiêm); app fake không có lịch.

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("156 buildDeps: bản sao định kỳ", () => {
  it("fake: không có lịch sao lưu (AC-10)", () => {
    expect(buildDeps("fake").periodicBackup).toBeUndefined();
  });

  it("thật: lịch chỉ chạy khi start; lỗi đi tới /status; thành công thì có bản trong <dataDir>/backups và hết lỗi", () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "backup-wiring-"));
    dirs.push(dataDir);
    writeFileSync(path.join(dataDir, "config.json"), "{}");
    const started = startup({ env: { GH_HOST: "ghe.test", APP_DATA_DIR: dataDir }, platform: process.platform, homedir: dataDir });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const lines: string[] = [];
    const timers: Array<{ fn: () => void; ms: number }> = [];
    let free = 0;
    try {
      const deps = buildDeps("real", {
        config: started.config, storage: started.storage, dataDir, gh: setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghe.test" }).config, ghHost: "ghe.test", log: (l) => void lines.push(l),
        backupSchedule: (fn, ms) => (timers.push({ fn, ms }), () => {}), backupFreeBytes: () => free,
      });
      expect(timers).toEqual([]);
      deps.periodicBackup!.start();
      expect(timers.map((t) => t.ms)).toEqual([120_000]);
      timers.at(-1)!.fn();
      const folder = path.join(dataDir, "backups");
      expect(deps.queries.status.get().backup).toEqual({ reason: "low_disk", lastGoodAt: null, folder });
      expect(deps.queries.status.summary().problems).toContain("backup_failed");
      expect(lines).toContain("[backup] FAIL reason=low_disk");

      free = Number.MAX_SAFE_INTEGER;
      timers.at(-1)!.fn();
      expect(readdirSync(folder)).toEqual([expect.stringMatching(/^auto-\d{8}-\d{6}\.db$/)]);
      expect(deps.queries.status.get().backup).toBeNull();
      expect(deps.queries.status.summary().problems).not.toContain("backup_failed");
      deps.periodicBackup!.stop();
    } finally {
      started.storage.close();
      started.instanceLock.release();
    }
  });
});
