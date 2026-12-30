import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import type { SpeedRepository } from "../application/speed-repository.port.ts";
import { mergeMachineDay, type MachineDay } from "../domain/machine.ts";
import { dayOfHour, type SpeedDay, type SpeedHour, type SpeedKind, type SpeedSeries, type SpeedTotals } from "../domain/speed.ts";

interface SpeedRow {
  at: string;
  kind: SpeedKind;
  tool: string;
  name: string;
  count: number;
  failed: number;
  limited: number;
  total_ms: number;
  max_ms: number;
  over_1s: number;
  over_2s: number;
  over_3s: number;
  over_5s: number;
  over_10s: number;
}
interface MachineRow {
  day: VnDate;
  cpu_peak_percent: number | null;
  cpu_peak_at: string | null;
  ram_peak_bytes: number;
  ram_total_bytes: number;
  app_ram_peak_bytes: number;
  disk_free_bytes: number | null;
  disk_total_bytes: number | null;
  db_bytes: number | null;
  read_at: string;
}

const SPEED_COLUMNS = "kind, tool, name, count, failed, limited, total_ms, max_ms, over_1s, over_2s, over_3s, over_5s, over_10s";
const MACHINE_COLUMNS = "day, cpu_peak_percent, cpu_peak_at, ram_peak_bytes, ram_total_bytes, app_ram_peak_bytes, disk_free_bytes, disk_total_bytes, db_bytes, read_at";

/** Bảng `speed_hour`, `speed_day`, `machine_day` (migration 0055). Nơi duy nhất ngoài migration nhắc tới ba bảng này. */
export class SqliteSpeedRepository implements SpeedRepository {
  constructor(private readonly db: Database) {}

  add(hour: SpeedHour): void {
    this.upsert("speed_hour", "hour", hour.hour, hour);
    this.upsert("speed_day", "day", dayOfHour(hour.hour), hour);
  }

  addMachine(part: MachineDay): void {
    const earlier = this.db.raw.prepare(`SELECT ${MACHINE_COLUMNS} FROM machine_day WHERE day = ?`).get(part.day) as unknown as MachineRow | undefined;
    const d = earlier ? mergeMachineDay(machineOf(earlier), part) : part;
    this.db.raw
      .prepare(`INSERT OR REPLACE INTO machine_day (${MACHINE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(d.day, d.cpuPeakPercent, d.cpuPeakAt, d.ramPeakBytes, d.ramTotalBytes, d.appRamPeakBytes, d.diskFreeBytes, d.diskTotalBytes, d.dbBytes, d.readAt);
  }

  deleteBefore(hour: string, day: VnDate): void {
    this.db.raw.prepare("DELETE FROM speed_hour WHERE hour < ?").run(hour);
    this.db.raw.prepare("DELETE FROM speed_day WHERE day < ?").run(day);
    this.db.raw.prepare("DELETE FROM machine_day WHERE day < ?").run(day);
  }

  hoursSince(from: string, kind?: SpeedKind): SpeedHour[] {
    return this.since("speed_hour", "hour", from, kind).map((r) => ({ hour: r.at, ...speedOf(r) }));
  }

  daysSince(from: VnDate): SpeedDay[] {
    return this.since("speed_day", "day", from).map((r) => ({ day: r.at as VnDate, ...speedOf(r) }));
  }

  firstMachineDay(): VnDate | null {
    return (this.db.raw.prepare("SELECT min(day) AS day FROM machine_day").get() as { day: VnDate | null }).day;
  }

  machineSince(from: VnDate): MachineDay[] {
    const rows = this.db.raw.prepare(`SELECT ${MACHINE_COLUMNS} FROM machine_day WHERE day >= ? ORDER BY day DESC`).all(from) as unknown as MachineRow[];
    return rows.map(machineOf);
  }

  private upsert(table: "speed_hour" | "speed_day", column: "hour" | "day", at: string, s: SpeedSeries & SpeedTotals): void {
    this.db.raw
      .prepare(
        `INSERT INTO ${table} (${column}, ${SPEED_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (${column}, kind, tool, name) DO UPDATE SET count = count + excluded.count, failed = failed + excluded.failed,
           limited = limited + excluded.limited, total_ms = total_ms + excluded.total_ms, max_ms = max(max_ms, excluded.max_ms),
           over_1s = over_1s + excluded.over_1s, over_2s = over_2s + excluded.over_2s, over_3s = over_3s + excluded.over_3s,
           over_5s = over_5s + excluded.over_5s, over_10s = over_10s + excluded.over_10s`,
      )
      .run(at, s.kind, s.tool, s.name, s.count, s.failed, s.limited, s.totalMs, s.maxMs, ...s.slower);
  }

  private since(table: "speed_hour" | "speed_day", column: "hour" | "day", from: string, kind: SpeedKind | null = null): SpeedRow[] {
    return this.db.raw
      .prepare(`SELECT ${column} AS at, ${SPEED_COLUMNS} FROM ${table} WHERE ${column} >= ? AND (? IS NULL OR kind = ?) ORDER BY ${column} DESC, kind, tool, name`)
      .all(from, kind, kind) as unknown as SpeedRow[];
  }
}

const speedOf = (r: SpeedRow): SpeedSeries & SpeedTotals => ({
  kind: r.kind,
  tool: r.tool,
  name: r.name,
  count: r.count,
  failed: r.failed,
  limited: r.limited,
  totalMs: r.total_ms,
  maxMs: r.max_ms,
  slower: [r.over_1s, r.over_2s, r.over_3s, r.over_5s, r.over_10s],
});

const machineOf = (r: MachineRow): MachineDay => ({
  day: r.day,
  cpuPeakPercent: r.cpu_peak_percent,
  cpuPeakAt: r.cpu_peak_at,
  ramPeakBytes: r.ram_peak_bytes,
  ramTotalBytes: r.ram_total_bytes,
  appRamPeakBytes: r.app_ram_peak_bytes,
  diskFreeBytes: r.disk_free_bytes,
  diskTotalBytes: r.disk_total_bytes,
  dbBytes: r.db_bytes,
  readAt: r.read_at,
});
