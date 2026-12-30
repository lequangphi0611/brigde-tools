import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDeps, machineNotifierOf } from "./composition-root.ts";
import { startup } from "./startup.ts";
import { ToastFailure, type Notifier, type Toast } from "./tools/translator/shared/ports/notifier.port.ts";

// 227: nhánh thật xét việc nặng sau mỗi nhịp đo, đọc trạng thái sao lưu thật và gửi qua bộ gửi toast có sẵn.

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("227 buildDeps: việc nặng", () => {
  it("AC-7 sao lưu hỏng mà chưa có bản nào: nhịp đo kế tiếp báo một lần; app chạy lại không báo nữa", async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "attention-wiring-"));
    dirs.push(dataDir);
    writeFileSync(path.join(dataDir, "config.json"), "{}");
    const boot = async (expected: number): Promise<Toast[]> => {
      const started = startup({ env: { GH_HOST: "ghe.test", APP_DATA_DIR: dataDir }, platform: process.platform, homedir: dataDir });
      if (!started.ok) throw new Error(started.lines.join("\n"));
      const beats: (() => void)[] = [];
      const backups: (() => void)[] = [];
      const lines: string[] = [];
      const sent: Toast[] = [];
      try {
        const deps = buildDeps("real", {
          config: started.config, storage: started.storage, dataDir, ghHost: "ghe.test", port: 4317, log: (l) => void lines.push(l),
          notifier: { notify: async (t) => void sent.push(t) }, backupFreeBytes: () => 0,
          backupSchedule: (fn) => (backups.push(fn), () => {}), measureSchedule: (fn) => (beats.push(fn), () => {}),
        });
        deps.speed.start();
        deps.periodicBackup!.start();
        backups[0]!();
        beats[0]!();
        await vi.waitFor(() => expect(lines.filter((l) => l.startsWith("[attention]"))).toHaveLength(expected));
        await new Promise((r) => setImmediate(r));
        expect(deps.attention.board.open().items.filter((i) => i.kind === "backup")).toMatchObject([{ level: "now", reason: "low_disk", lastGoodAt: null }]);
        deps.speed.stop();
        return sent.filter((t) => t.title.includes("lưu dữ liệu"));
      } finally {
        started.storage.close();
        started.instanceLock.release();
      }
    };
    expect(await boot(1)).toEqual([{ title: "Sao lưu dữ liệu bị lỗi", body: "Chưa có bản sao lưu nào dùng được.", openUrl: "http://localhost:4317/admin/attention" }]);
    expect(await boot(0)).toEqual([]);
  });

  it.each([
    [new ToastFailure("unsupported_platform"), { kind: "unsupported" }],
    [new ToastFailure("timeout"), { kind: "failed", reason: "timeout" }],
    [new Error("C:\\bi-mat"), { kind: "failed", reason: "internal" }],
  ])("AC-8 bộ gửi ném %s", async (error, expected) => {
    const notifier: Notifier = { notify: async () => { throw error; } };
    expect(await machineNotifierOf(notifier, "http://localhost:1").show({ title: "a", body: "b", path: "/x" })).toEqual(expected);
  });
});
