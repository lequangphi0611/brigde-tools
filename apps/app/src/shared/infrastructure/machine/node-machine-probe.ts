import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import type { MachineProbe, MachineReading } from "../../ports/machine-probe.port.ts";

/** Nhịp đo app đứng: bộ đo của Node tính cả nhịp này vào số đo nên phải trừ ra. */
const STALL_RESOLUTION_MS = 100;

interface CpuTotals {
  readonly busy: number;
  readonly all: number;
}

/** Thứ đọc từ hệ điều hành; test tiêm bản giả. */
export interface MachineSources {
  readonly cpus: () => readonly { readonly times: Readonly<Record<"user" | "nice" | "sys" | "idle" | "irq", number>> }[];
  readonly freeRam: () => number;
  readonly totalRam: () => number;
  readonly appRam: () => number;
  readonly disk: (dir: string) => { readonly bavail: number; readonly blocks: number; readonly bsize: number };
  /** Cỡ file; vắng file → `undefined`. */
  readonly fileSize: (file: string) => number | undefined;
  /** Lần đứng lâu nhất từ lần hỏi trước (ms), gồm cả nhịp đo. */
  readonly longestDelayMs: () => number;
}

/** Bộ đo chỉ bật khi app thật dựng probe; không giữ tiến trình sống. */
function eventLoopDelay(): () => number {
  const histogram = monitorEventLoopDelay({ resolution: STALL_RESOLUTION_MS });
  histogram.enable();
  return () => {
    const max = histogram.max / 1e6;
    histogram.reset();
    return max;
  };
}

const systemSources = (): MachineSources => ({
  cpus: os.cpus,
  freeRam: os.freemem,
  totalRam: os.totalmem,
  appRam: () => process.memoryUsage.rss(),
  disk: (dir) => fs.statfsSync(dir),
  fileSize: (file) => fs.statSync(file, { throwIfNoEntry: false })?.size,
  longestDelayMs: eventLoopDelay(),
});

/**
 * Đọc máy bằng API có sẵn của Node, chạy như nhau trên Windows, macOS và Linux (222; không thêm gói ngoài). Trên macOS "RAM trống" không gồm phần hệ
 * điều hành đang giữ tạm, nên RAM đang dùng có thể cao hơn số ở Activity Monitor.
 */
export class NodeMachineProbe implements MachineProbe {
  private readonly dbFile: string;
  private readonly sources: MachineSources;
  private lastCpu: CpuTotals;

  constructor(
    private readonly dataDir: string,
    sources?: MachineSources,
  ) {
    this.dbFile = path.join(dataDir, "app.db");
    this.sources = sources ?? systemSources();
    this.lastCpu = this.cpuTotals();
  }

  read(): MachineReading {
    const s = this.sources;
    const disk = quiet(() => s.disk(this.dataDir));
    const db = quiet(() => s.fileSize(this.dbFile)) ?? null;
    return {
      cpuPercent: this.cpuPercent(),
      ramUsedBytes: s.totalRam() - s.freeRam(),
      ramTotalBytes: s.totalRam(),
      appRamBytes: s.appRam(),
      diskFreeBytes: disk ? disk.bavail * disk.bsize : null,
      diskTotalBytes: disk ? disk.blocks * disk.bsize : null,
      dbBytes: db === null ? null : db + (quiet(() => s.fileSize(`${this.dbFile}-wal`)) ?? 0),
      longestStallMs: Math.max(0, Math.round(s.longestDelayMs() - STALL_RESOLUTION_MS)),
    };
  }

  /** Bộ đếm của hệ điều hành cộng dồn từ lúc bật máy: lấy phần tăng thêm từ lần đọc trước. Không tăng (máy ảo không cho đọc) → `null`. */
  private cpuPercent(): number | null {
    const now = this.cpuTotals();
    const all = now.all - this.lastCpu.all;
    const busy = now.busy - this.lastCpu.busy;
    this.lastCpu = now;
    return all > 0 ? Math.min(100, Math.max(0, Math.round((busy / all) * 100))) : null;
  }

  private cpuTotals(): CpuTotals {
    let busy = 0;
    let all = 0;
    for (const { times } of this.sources.cpus()) {
      const total = times.user + times.nice + times.sys + times.idle + times.irq;
      all += total;
      busy += total - times.idle;
    }
    return { busy, all };
  }
}

function quiet<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}
