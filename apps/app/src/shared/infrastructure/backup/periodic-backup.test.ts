import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { DatabaseBackupError, type DatabaseBackup } from "../../ports/database-backup.port.ts";
import { ControllableClock } from "../../testing/controllable-clock.ts";
import { SqliteDatabaseBackup } from "../sqlite/sqlite-database-backup.ts";
import { PeriodicBackup, type PeriodicBackupOptions } from "./periodic-backup.ts";

const HOUR = 3_600_000;
const MIB = 1024 * 1024;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** Adapter giả: ghi file tạm rồi (tuỳ chọn) ném lỗi giữa chừng. */
class FakeDatabase implements DatabaseBackup {
  error: unknown = null;
  calls = 0;
  schemaVersion() {
    return 1;
  }
  snapshot(_dbFile: string, backupFile: string) {
    this.calls++;
    fs.writeFileSync(backupFile, "copy");
    if (this.error) throw this.error;
    return { schemaVersion: 1 };
  }
  restore() {}
}

function setup(over: Partial<PeriodicBackupOptions> = {}, nowIso = "2026-12-01T03:00:00.000Z") {
  const dataDir = fs.mkdtempSync(path.join(tmpdir(), "periodic-backup-"));
  dirs.push(dataDir);
  fs.writeFileSync(path.join(dataDir, "app.db"), "db");
  const clock = new ControllableClock();
  clock.set(nowIso);
  const database = new FakeDatabase();
  const lines: string[] = [];
  const timers: Array<{ fn: () => void; ms: number; cancelled: boolean }> = [];
  let changes = 0;
  const backup = new PeriodicBackup({
    dataDir,
    database,
    clock,
    log: (l) => void lines.push(l),
    freeBytes: () => 10_000 * MIB,
    onChange: () => void changes++,
    schedule: (fn, ms) => {
      const t = { fn, ms, cancelled: false };
      timers.push(t);
      return () => void (t.cancelled = true);
    },
    ...over,
  });
  const folder = path.join(dataDir, "backups");
  const list = () => (fs.existsSync(folder) ? fs.readdirSync(folder).sort() : []);
  const seed = (...names: string[]) => {
    fs.mkdirSync(folder, { recursive: true });
    for (const n of names) fs.writeFileSync(path.join(folder, n), "old");
  };
  const fire = () => timers.at(-1)!.fn();
  return { dataDir, folder, clock, database, lines, timers, backup, list, seed, fire, changes: () => changes };
}

describe("PeriodicBackup: lịch (156 AC-1, AC-2)", () => {
  it("kiểm lần đầu sau 2 phút rồi mỗi giờ; mỗi ngày UTC một bản, khởi động lại không sinh thêm", () => {
    const s = setup({}, "2026-12-01T03:00:00.000Z");
    s.backup.start();
    expect(s.timers.map((t) => t.ms)).toEqual([120_000]);
    expect(s.database.calls).toBe(0);
    s.fire();
    expect(s.list()).toEqual(["auto-20261201-030000.db"]);
    expect(s.timers.at(-1)!.ms).toBe(HOUR);
    const printed = s.lines.length;
    for (let h = 4; h < 24; h++) {
      s.clock.set(`2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`);
      s.fire();
    }
    expect(s.list()).toHaveLength(1);
    expect(s.lines).toHaveLength(printed); // lượt chưa đến hạn không in gì
    s.backup.stop();

    const again = new PeriodicBackup({ dataDir: s.dataDir, database: s.database, clock: s.clock, log: () => {}, freeBytes: () => 10_000 * MIB });
    again.run();
    expect(s.list()).toHaveLength(1);
    s.clock.set("2026-12-02T00:00:00.000Z");
    again.run();
    expect(s.list()).toEqual(["auto-20261201-030000.db", "auto-20261202-000000.db"]);
  });

  it("nghỉ 60 ngày: đúng một bản của hôm nay, không bù, không xoá bản cũ", () => {
    const s = setup();
    s.seed("auto-20261002-030000.db");
    s.backup.run();
    expect(s.list()).toEqual(["auto-20261002-030000.db", "auto-20261201-030000.db"]);
  });

  it("AC-10: stop huỷ hẹn giờ, lượt đã hẹn không chạy và không hẹn thêm", () => {
    const s = setup();
    s.backup.start();
    s.backup.stop();
    expect(s.timers[0]!.cancelled).toBe(true);
    s.fire();
    expect(s.database.calls).toBe(0);
    expect(s.timers).toHaveLength(1);
  });
});

describe("PeriodicBackup: thành công (156 AC-4, AC-9, AC-10)", () => {
  it("dọn file tạm dở và bản thừa, in OK với tên file, mb, ms, kept; không lỗi", () => {
    let ms = 100;
    const s = setup({ monotonicMs: () => (ms += 25) });
    s.seed("auto-20261130-030000.db.tmp", "auto-20261130-030000.db.tmp-journal", "app-20261101-000000.db", "ghi-chu.txt");
    for (let d = 10; d <= 30; d++) s.seed(`auto-202611${d}-030000.db`);
    s.backup.run();
    const autos = s.list().filter((n) => n.startsWith("auto-"));
    expect(autos).not.toContain("auto-20261130-030000.db.tmp");
    expect(autos.every((n) => n.endsWith(".db"))).toBe(true);
    expect(autos).toContain("auto-20261201-030000.db");
    expect(s.list()).toEqual(expect.arrayContaining(["app-20261101-000000.db", "ghi-chu.txt"]));
    expect(s.lines).toEqual([`[backup] OK file=auto-20261201-030000.db mb=1 ms=25 kept=${autos.length}`]);
    expect(s.backup.status()).toBeNull();
    expect(s.changes()).toBe(0);
  });

  it("dọn bản thừa lỗi: WARN prune_failed, lượt vẫn thành công", () => {
    const s = setup();
    for (let d = 10; d <= 30; d++) s.seed(`auto-202611${d}-030000.db`);
    // Một "bản" là thư mục không rỗng: xoá bằng rm không đệ quy sẽ lỗi.
    fs.mkdirSync(path.join(s.folder, "auto-20261001-030000.db", "x"), { recursive: true });
    s.seed("auto-20261002-030000.db", "auto-20261003-030000.db");
    fs.mkdirSync(path.join(s.folder, "auto-20260901-030000.db", "x"), { recursive: true });
    for (const d of ["20260801", "20260802"]) s.seed(`auto-${d}-030000.db`);
    s.backup.run();
    expect(s.lines[0]).toBe("[backup] WARN prune_failed");
    expect(s.lines[1]).toMatch(/^\[backup\] OK file=auto-20261201-030000\.db /);
    expect(s.lines).toHaveLength(2);
    expect(s.list()).not.toContain("auto-20260801-030000.db"); // file xoá được vẫn bị xoá
    expect(s.backup.status()).toBeNull();
  });
});

describe("PeriodicBackup: lỗi (156 AC-6, AC-7, AC-10)", () => {
  const OLD = ["auto-20261001-030000.db", "auto-20261129-030000.db", "auto-20261130-020300.db"];

  it.each([
    [new DatabaseBackupError("corrupt"), "corrupt"],
    [new DatabaseBackupError("busy"), "busy"],
    [new DatabaseBackupError("open_failed"), "open_failed"],
    [new DatabaseBackupError("write_failed"), "write_failed"],
    [new DatabaseBackupError("backup_exists"), "internal"],
    [new Error("C:\\bi-mat\\app.db: disk I/O error"), "internal"],
  ])("%s -> reason=%s: không bản mới, không xoá bản cũ, log chỉ có mã", (error, reason) => {
    const s = setup();
    s.seed(...OLD);
    s.database.error = error;
    expect(() => s.backup.run()).not.toThrow();
    expect(s.list()).toEqual(OLD);
    expect(s.lines).toEqual([`[backup] FAIL reason=${reason}`]);
    expect(s.backup.status()).toEqual({ reason, lastGoodAt: "2026-11-30T02:03:00.000Z", folder: s.folder });
    expect(s.changes()).toBe(1);
  });

  it("221 lượt sao lưu hỏng được báo là lỗi hệ thống kèm mã; lượt tốt thì không", () => {
    const reported: unknown[] = [];
    let free = 1;
    const s = setup({ freeBytes: () => free, errors: { report: (e) => void reported.push(e) } });
    s.backup.run();
    expect(reported).toEqual([{ kind: "system", tool: "app", code: "backup_failed", detail: "low_disk", source: "backup", userId: null }]);
    free = 10_000 * MIB;
    s.backup.run();
    expect(reported).toHaveLength(1);
  });

  it("ổ gần đầy: low_disk, không gọi snapshot, không tạo thư mục hay xoá gì; đủ chỗ thì chạy", () => {
    let free = 500 * MIB + 2 + 3 - 1; // app.db 2 byte + wal 3 byte
    const s = setup({ freeBytes: () => free });
    fs.writeFileSync(path.join(s.dataDir, "app.db-wal"), "wal");
    s.backup.run();
    expect(s.database.calls).toBe(0);
    expect(fs.existsSync(s.folder)).toBe(false);
    expect(s.backup.status()).toEqual({ reason: "low_disk", lastGoodAt: null, folder: s.folder });
    free += 1;
    s.backup.run();
    expect(s.list()).toHaveLength(1);
  });

  it("lượt một giờ sau thử lại; thành công thì hết lỗi và báo thay đổi", () => {
    const s = setup();
    s.backup.start();
    s.database.error = new DatabaseBackupError("write_failed");
    s.fire();
    expect(s.backup.status()?.reason).toBe("write_failed");
    expect(s.timers.at(-1)!.ms).toBe(HOUR);
    s.database.error = null;
    s.clock.set("2026-12-01T04:00:00.000Z");
    s.fire();
    expect(s.backup.status()).toBeNull();
    expect(s.list()).toEqual(["auto-20261201-040000.db"]);
    expect(s.changes()).toBe(2);
  });

  it("ngoại lệ bất ngờ ở chỗ khác (đọc chỗ trống, log) không ném ra ngoài và vẫn hẹn lượt sau", () => {
    const s = setup({
      freeBytes: () => {
        throw new Error("statfs");
      },
    });
    s.backup.start();
    s.fire();
    expect(s.lines).toEqual(["[backup] FAIL reason=internal"]);
    expect(s.timers).toHaveLength(2);

    const broken = setup({
      log: () => {
        throw new Error("log");
      },
    });
    broken.backup.start();
    expect(() => broken.fire()).not.toThrow();
    expect(broken.timers).toHaveLength(2);
  });

  it("không có app.db: open_failed, không tạo DB trống", () => {
    const s = setup();
    fs.rmSync(path.join(s.dataDir, "app.db"));
    s.backup.run();
    expect(s.backup.status()?.reason).toBe("open_failed");
    expect(fs.existsSync(path.join(s.dataDir, "app.db"))).toBe(false);
  });

  it("đổi tên bị chặn: write_failed, file tạm bị bỏ, không có file mang tên hoàn chỉnh", () => {
    const s = setup({
      rename: () => {
        throw new Error("EPERM");
      },
    });
    s.backup.run();
    expect(s.database.calls).toBe(1);
    expect(s.list()).toEqual([]);
    expect(s.lines).toEqual(["[backup] FAIL reason=write_failed"]);
  });
});

describe("PeriodicBackup với SQLite thật (156 AC-3, AC-6)", () => {
  it("app đang mở DB: thư mục chỉ có đúng một bản; DB hỏng thì reason=corrupt và bản cũ còn nguyên", () => {
    const s = setup();
    const dbFile = path.join(s.dataDir, "app.db");
    fs.rmSync(dbFile);
    const app = new DatabaseSync(dbFile);
    app.exec("PRAGMA journal_mode = WAL");
    app.exec("CREATE TABLE t (v TEXT)");
    app.exec("INSERT INTO t VALUES ('a')");
    const real = new PeriodicBackup({ dataDir: s.dataDir, database: new SqliteDatabaseBackup(), clock: s.clock, log: (l) => void s.lines.push(l) });
    real.run();
    expect(s.list()).toEqual(["auto-20261201-030000.db"]);
    app.exec("INSERT INTO t VALUES ('b')");
    app.close();

    fs.writeFileSync(dbFile, "đây không phải SQLite ".repeat(200));
    s.clock.set("2026-12-02T03:00:00.000Z");
    real.run();
    expect(s.list()).toEqual(["auto-20261201-030000.db"]);
    expect(real.status()?.reason).toBe("corrupt");
  });
});
