import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NodeMachineProbe, type MachineSources } from "./node-machine-probe.ts";

const core = (busy: number, idle: number) => ({ times: { user: busy, nice: 0, sys: 0, idle, irq: 0 } });

function sources(over: Partial<MachineSources> = {}): MachineSources {
  return {
    cpus: () => [core(0, 0)], freeRam: () => 9, totalRam: () => 16, appRam: () => 2, disk: () => ({ bavail: 10, blocks: 25, bsize: 4 }),
    fileSize: (f) => (f.endsWith("-wal") ? 5 : 30), longestDelayMs: () => 350, ...over,
  };
}

describe("NodeMachineProbe (222)", () => {
  it("AC-6 CPU là phần tăng thêm từ lần đọc trước, tính trên mọi nhân; app đứng đã trừ nhịp đo; DB gồm cả file ghi tạm", () => {
    const steps = [[core(1_000, 9_000), core(0, 10_000)], [core(1_060, 9_040), core(8, 10_092)], [core(1_060, 9_040), core(8, 10_092)]];
    const probe = new NodeMachineProbe("/data", sources({ cpus: () => steps.shift()! }));
    expect(probe.read()).toEqual({ cpuPercent: 34, ramUsedBytes: 7, ramTotalBytes: 16, appRamBytes: 2, diskFreeBytes: 40, diskTotalBytes: 100, dbBytes: 35, longestStallMs: 250 });
    expect(probe.read().cpuPercent).toBeNull();
  });

  it("không đọc được ổ đĩa hay DB thì số đó là null, không ném", () => {
    const boom = () => {
      throw new Error("EPERM");
    };
    expect(new NodeMachineProbe("/data", sources({ disk: boom, fileSize: boom, longestDelayMs: () => 0 })).read()).toMatchObject({ diskFreeBytes: null, diskTotalBytes: null, dbBytes: null, longestStallMs: 0 });
    expect(new NodeMachineProbe("/data", sources({ fileSize: () => undefined })).read().dbBytes).toBeNull();
  });

  it("đọc máy thật: số hợp lý, và thấy lúc app đứng", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bt-machine-"));
    try {
      writeFileSync(path.join(dir, "app.db"), "12345");
      const probe = new NodeMachineProbe(dir);
      await new Promise((r) => setTimeout(r, 150));
      const until = performance.now() + 400;
      while (performance.now() < until);
      await new Promise((r) => setTimeout(r, 150));
      const r = probe.read();
      expect(r.cpuPercent === null || (r.cpuPercent >= 0 && r.cpuPercent <= 100)).toBe(true);
      expect(r.ramUsedBytes).toBeGreaterThan(0);
      expect(r.ramUsedBytes).toBeLessThanOrEqual(r.ramTotalBytes);
      expect(r.appRamBytes).toBeGreaterThan(1_000_000);
      expect(r.diskTotalBytes!).toBeGreaterThan(0);
      expect(r.dbBytes).toBe(5);
      expect(r.longestStallMs).toBeGreaterThan(200);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
