import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseBackupError } from "../../ports/database-backup.port.ts";
import { SqliteDatabaseBackup } from "./sqlite-database-backup.ts";

const dirs: string[] = [];
function tmp(): string {
  const d = fs.mkdtempSync(path.join(tmpdir(), "db-backup-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** DB WAL có dữ liệu chỉ nằm trong -wal (mô phỏng kill cứng: chép app.db + -wal khi kết nối còn mở, không chép -shm). */
function crashedWalDb(): string {
  const src = tmp();
  const db = new DatabaseSync(path.join(src, "app.db"));
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("CREATE TABLE t (v TEXT)");
  db.exec("PRAGMA user_version = 11");
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.exec("PRAGMA wal_autocheckpoint = 0");
  db.exec("INSERT INTO t VALUES ('in-wal')");
  const dir = tmp();
  fs.copyFileSync(path.join(src, "app.db"), path.join(dir, "app.db"));
  fs.copyFileSync(path.join(src, "app.db-wal"), path.join(dir, "app.db-wal"));
  db.close();
  return dir;
}

function values(file: string): string[] {
  const db = new DatabaseSync(file);
  try {
    return (db.prepare("SELECT v FROM t ORDER BY rowid").all() as Array<{ v: string }>).map((r) => r.v);
  } finally {
    db.close();
  }
}

const adapter = new SqliteDatabaseBackup();

describe("SqliteDatabaseBackup (AC-11, SQLite thật)", () => {
  it("snapshot gộp cả dữ liệu trong WAL vào một file duy nhất, giữ user_version", () => {
    const dir = crashedWalDb();
    const backup = path.join(dir, "b.db");
    expect(adapter.snapshot(path.join(dir, "app.db"), backup)).toEqual({ schemaVersion: 11 });
    expect(fs.existsSync(`${backup}-wal`)).toBe(false);
    expect(values(backup)).toEqual(["in-wal"]);
  });

  it("mã lỗi: backup_exists, corrupt, write_failed", () => {
    const dir = crashedWalDb();
    const dbFile = path.join(dir, "app.db");
    const backup = path.join(dir, "b.db");
    adapter.snapshot(dbFile, backup);
    expect(() => adapter.snapshot(dbFile, backup)).toThrowError(expect.objectContaining({ code: "backup_exists" }));

    const bad = path.join(tmp(), "app.db");
    fs.writeFileSync(bad, "đây không phải SQLite ".repeat(200));
    expect(() => adapter.snapshot(bad, path.join(dir, "c.db"))).toThrowError(expect.objectContaining({ code: "corrupt" }));

    expect(() => adapter.snapshot(dbFile, path.join(dir, "không-có-thư-mục", "d.db"))).toThrowError(expect.objectContaining({ code: "write_failed" }));
    expect(() => adapter.snapshot(dbFile, path.join(dir, "e.db"))).not.toThrow(DatabaseBackupError);
  });

  it("restore xoá -wal/-shm cũ trước khi thay: DB đúng như bản sao, không dữ liệu ghi sau", () => {
    const dir = tmp();
    const dbFile = path.join(dir, "app.db");
    const db = new DatabaseSync(dbFile);
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE t (v TEXT)");
    db.exec("INSERT INTO t VALUES ('before')");
    const backup = path.join(dir, "b.db");
    adapter.snapshot(dbFile, backup);
    db.exec("PRAGMA wal_autocheckpoint = 0");
    db.exec("INSERT INTO t VALUES ('after')");
    expect(fs.existsSync(`${dbFile}-wal`)).toBe(true);
    db.close();
    // đảm bảo có -wal lạ để kiểm xoá
    fs.writeFileSync(`${dbFile}-wal`, Buffer.alloc(4120, 1));
    fs.writeFileSync(`${dbFile}-shm`, Buffer.alloc(32768, 1));

    adapter.restore(backup, dbFile);

    expect(fs.existsSync(`${dbFile}-wal`)).toBe(false);
    expect(fs.existsSync(`${dbFile}-shm`)).toBe(false);
    expect(fs.existsSync(`${dbFile}.restore-tmp`)).toBe(false);
    expect(values(dbFile)).toEqual(["before"]);
    const check = new DatabaseSync(dbFile);
    expect((check.prepare("PRAGMA quick_check").get() as { quick_check: string }).quick_check).toBe("ok");
    check.close();
  });

  it("restore: bản sao không có -> backup_missing, app.db không đổi", () => {
    const dir = tmp();
    const dbFile = path.join(dir, "app.db");
    fs.writeFileSync(dbFile, "x");
    expect(() => adapter.restore(path.join(dir, "none.db"), dbFile)).toThrowError(expect.objectContaining({ code: "backup_missing" }));
    expect(fs.readFileSync(dbFile, "utf8")).toBe("x");
  });

  it("schemaVersion: không có file = null; đọc user_version không ghi gì vào file", () => {
    const dir = crashedWalDb();
    const dbFile = path.join(dir, "app.db");
    expect(adapter.schemaVersion(path.join(dir, "none.db"))).toBeNull();
    const before = fs.readFileSync(dbFile);
    const walBefore = fs.readFileSync(`${dbFile}-wal`);
    expect(adapter.schemaVersion(dbFile)).toBe(11);
    expect(fs.readFileSync(dbFile).equals(before)).toBe(true);
    expect(fs.readFileSync(`${dbFile}-wal`).equals(walBefore)).toBe(true);
  });
});

/** Chương trình khác giữ khoá độc quyền trên `app.db` (kiểu DB Browser đang ghi). */
function exclusivelyLockedDb(): { dbFile: string; release: () => void } {
  const dbFile = path.join(tmp(), "app.db");
  const holder = new DatabaseSync(dbFile);
  holder.exec("PRAGMA journal_mode = WAL");
  holder.exec("PRAGMA locking_mode = EXCLUSIVE");
  holder.exec("CREATE TABLE t (v TEXT)");
  holder.exec("INSERT INTO t VALUES ('x')");
  return { dbFile, release: () => holder.close() };
}

describe("SqliteDatabaseBackup phân loại lỗi và độ bền (156)", () => {
  it("156 AC-8: DB bị khoá độc quyền -> busy sau khoảng 1 giây chờ, không phải corrupt, không để lại file", () => {
    const { dbFile, release } = exclusivelyLockedDb();
    const backup = path.join(path.dirname(dbFile), "b.db");
    try {
      const started = performance.now();
      expect(() => adapter.snapshot(dbFile, backup)).toThrowError(expect.objectContaining({ code: "busy" }));
      const waited = performance.now() - started;
      expect(waited).toBeGreaterThan(800);
      expect(waited).toBeLessThan(4000);
      expect(fs.existsSync(backup)).toBe(false);
    } finally {
      release();
    }
    expect(adapter.snapshot(dbFile, backup)).toEqual({ schemaVersion: 0 });
  });

  it("156 AC-8: lỗi mở không phải hỏng cũng không phải khoá -> open_failed", () => {
    const dir = tmp();
    const asDirectory = path.join(dir, "app.db");
    fs.mkdirSync(asDirectory);
    expect(() => adapter.snapshot(asDirectory, path.join(dir, "b.db"))).toThrowError(expect.objectContaining({ code: "open_failed" }));
  });

  it("156 AC-6, AC-8: hỏng cấu trúc (quick_check không đạt) -> corrupt, không tạo bản sao", () => {
    const dir = tmp();
    const dbFile = path.join(dir, "app.db");
    const db = new DatabaseSync(dbFile);
    db.exec("CREATE TABLE t (v TEXT)");
    const insert = db.prepare("INSERT INTO t VALUES (?)");
    for (let i = 0; i < 200; i++) insert.run("x".repeat(500));
    db.close();
    const bytes = fs.readFileSync(dbFile);
    bytes.fill(0xab, 4096 * 3, 4096 * 6);
    fs.writeFileSync(dbFile, bytes);
    expect(() => adapter.snapshot(dbFile, path.join(dir, "b.db"))).toThrowError(expect.objectContaining({ code: "corrupt" }));
    expect(fs.existsSync(path.join(dir, "b.db"))).toBe(false);
  });

  it("156 AC-7: fsync bản sao lỗi -> write_failed, không để lại file", () => {
    const dir = crashedWalDb();
    const backup = path.join(dir, "b.db");
    const fsync = vi.spyOn(fs, "fsyncSync").mockImplementation(() => {
      throw new Error("EIO");
    });
    try {
      expect(() => adapter.snapshot(path.join(dir, "app.db"), backup)).toThrowError(expect.objectContaining({ code: "write_failed" }));
      expect(fsync).toHaveBeenCalledTimes(1);
    } finally {
      fsync.mockRestore();
    }
    expect(fs.existsSync(backup)).toBe(false);
  });

  it("156 AC-3: kết nối app đang mở (WAL) -> bản sao một file, đủ dữ liệu trong WAL, app ghi tiếp được", () => {
    const dir = tmp();
    const dbFile = path.join(dir, "app.db");
    const app = new DatabaseSync(dbFile);
    app.exec("PRAGMA journal_mode = WAL");
    app.exec("PRAGMA wal_autocheckpoint = 0");
    app.exec("CREATE TABLE t (v TEXT)");
    app.exec("PRAGMA user_version = 7");
    app.exec("INSERT INTO t VALUES ('committed')");
    expect(fs.statSync(`${dbFile}-wal`).size).toBeGreaterThan(0);
    const out = tmp();
    expect(adapter.snapshot(dbFile, path.join(out, "b.db.tmp"))).toEqual({ schemaVersion: 7 });
    expect(fs.readdirSync(out)).toEqual(["b.db.tmp"]);
    app.exec("INSERT INTO t VALUES ('after')");
    expect((app.prepare("SELECT count(*) AS n FROM t").get() as { n: number }).n).toBe(2);
    app.close();
    expect(values(path.join(out, "b.db.tmp"))).toEqual(["committed"]);
  });
});
