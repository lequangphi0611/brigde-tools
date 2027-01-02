import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { MEASURE_INTERVAL_MS } from "./contexts/monitoring/application/measure-machine.ts";
import { SqliteTranslationJobRepository } from "./tools/translator/contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { startup } from "./startup.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";

// 222: nhánh thật lắp nhịp đọc máy (đọc máy thật, thư mục tạm, hẹn giờ tiêm) và ghi nốt số đo lúc tắt.

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("222 buildDeps: đo tốc độ và máy", () => {
  it("AC-6, AC-8 nhánh thật: nhịp chỉ chạy khi start, ghi số của máy và số đo đang gộp; stop ghi nốt lần gọi GitHub vừa xong", async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "speed-wiring-"));
    dirs.push(dataDir);
    writeFileSync(path.join(dataDir, "config.json"), "{}");
    const started = startup({ env: { GH_HOST: "ghe.test", APP_DATA_DIR: dataDir }, platform: process.platform, homedir: dataDir });
    if (!started.ok) throw new Error(started.lines.join("\n"));
    const timers: Array<{ fn: () => void; ms: number }> = [];
    try {
      const deps = buildDeps("real", {
        config: started.config, storage: started.storage, dataDir, gh: setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghe.test" }).config, ghHost: "ghe.test", log: () => {},
        measureSchedule: (fn, ms) => (timers.push({ fn, ms }), () => {}),
      });
      const rows = (sql: string) => started.storage.raw.prepare(sql).all() as Array<Record<string, unknown>>;
      expect(timers).toEqual([]);
      deps.speed.start();
      expect(timers.map((t) => t.ms)).toEqual([MEASURE_INTERVAL_MS]);
      timers[0]!.fn();
      const [machine] = rows("SELECT * FROM machine_day");
      expect(machine!["db_bytes"]).toBeGreaterThan(0);
      expect(machine!["disk_free_bytes"]).toBeGreaterThan(0);
      expect(rows("SELECT kind, tool, name, count FROM speed_hour")).toEqual([{ kind: "wait", tool: "app", name: "stall", count: 1 }]);

      // 226: trang Tốc độ đọc đúng số đó, và hỏi đúng hàng đợi của app
      const at = new Date(Date.now() - 20 * 60_000).toISOString();
      new SqliteTranslationJobRepository(started.storage).enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A"], reason: "new_issue", occurredAt: at });
      const view = deps.speedOverview.overview.execute();
      expect(view.machine.recent).toMatchObject({ measuredDays: 1, ramTotalBytes: machine!["ram_total_bytes"], diskFreeBytes: machine!["disk_free_bytes"] });
      expect(view.app.days.at(-1)!.longestStallMs).not.toBeNull();
      expect(view.queue).toMatchObject({ waiting: 1, over: true });

      // 228: trang Dữ liệu đọc đúng file DB, số của máy và thư mục sao lưu thật; dấu mở board ghi vào đúng DB
      const backups = path.join(dataDir, "backups");
      mkdirSync(backups);
      writeFileSync(path.join(backups, "auto-20261201-000000.db"), "x".repeat(64));
      const data = deps.dataOverview.overview.execute();
      expect(data).toMatchObject({ growth: null, disk: { freeBytes: machine!["disk_free_bytes"] }, backups: { files: 1, bytes: 64 }, boards: { countedSince: null, idle: [] } });
      expect(data.kinds!.reduce((n, k) => n + k.bytes, 0)).toBe(data.totalBytes);
      started.storage.raw.exec("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('org:o/2', 'o', 'org', 2, 1)");
      deps.usage.boardOpened("user:1", { kind: "all" }, { board: 1 });
      expect(deps.dataOverview.overview.execute().boards.countedSince).not.toBeNull();

      await deps.inspectProject("https://ghe.test/orgs/o/projects/1", { kind: "all" } as never);
      expect(rows("SELECT * FROM speed_hour WHERE kind = 'external'")).toEqual([]);
      deps.speed.stop();
      expect(rows("SELECT tool, name, count, failed FROM speed_hour WHERE kind = 'external'")).toEqual([{ tool: "translator", name: "github", count: 1, failed: 0 }]);
    } finally {
      started.storage.close();
      started.instanceLock.release();
    }
  });
});
