import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabaseBackup } from "./sqlite-database-backup.ts";

const database = new SqliteDatabaseBackup();
let dir: string;
let file: string;
const cleanups: Array<() => void> = [];
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(tmpdir(), "bt-gop-"));
  file = path.join(dir, "app.db");
});
afterEach(() => {
  for (const f of cleanups.splice(0)) f();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** DB có 200 hàng chỉ nằm trong WAL, như khi app bị dừng cứng. */
function crashedDatabase(): void {
  const live = path.join(dir, "live.db");
  const db = new DatabaseSync(live);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE t (x TEXT)");
  for (let i = 0; i < 200; i++) db.prepare("INSERT INTO t VALUES (?)").run(`hàng ${i}`);
  fs.copyFileSync(live, file);
  fs.copyFileSync(`${live}-wal`, `${file}-wal`);
  db.close();
}
const rows = (f: string) => {
  const db = new DatabaseSync(f, { readOnly: true });
  try {
    return (db.prepare("SELECT count(*) n FROM t").get() as { n: number }).n;
  } finally {
    db.close();
  }
};

describe("SqliteDatabaseBackup.consolidate (183, AC-4)", () => {
  it("app bị dừng cứng: dữ liệu trong WAL vào hết app.db, đọc riêng file đó là đủ", () => {
    crashedDatabase();
    expect(fs.statSync(`${file}-wal`).size).toBeGreaterThan(0);
    database.consolidate(file);
    expect(fs.existsSync(`${file}-wal`)).toBe(false);
    const alone = path.join(dir, "mot-minh.db");
    fs.copyFileSync(file, alone);
    expect(rows(alone)).toBe(200);
  });

  it("còn chương trình khác đang đọc → busy, không báo xong", () => {
    crashedDatabase();
    const reader = new DatabaseSync(file);
    cleanups.push(() => reader.close());
    reader.exec("BEGIN; SELECT count(*) FROM t");
    expect(() => database.consolidate(file)).toThrow(expect.objectContaining({ code: "busy" }) as Error);
  });

  it("DB hỏng mà còn WAL → corrupt, cả hai file không đổi", () => {
    crashedDatabase();
    // Gộp hết vào app.db rồi ghi thêm một hàng: app.db có nội dung để phá, WAL có hàng mới.
    const db = new DatabaseSync(file);
    for (let i = 0; i < 500; i++) db.prepare("INSERT INTO t VALUES (?)").run("x".repeat(100));
    db.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA wal_autocheckpoint = 0; INSERT INTO t VALUES ('mới')");
    fs.copyFileSync(file, `${file}.x`);
    fs.copyFileSync(`${file}-wal`, `${file}.x-wal`);
    db.close();
    const bad = `${file}.x`;
    const bytes = fs.readFileSync(bad);
    bytes.fill(0xff, 8192, 12288);
    fs.writeFileSync(bad, bytes);
    const before = [bad, `${bad}-wal`].map((f) => fs.readFileSync(f));
    expect(before[1]!.length).toBeGreaterThan(0);
    expect(() => database.consolidate(bad)).toThrow(expect.objectContaining({ code: "corrupt" }) as Error);
    expect([bad, `${bad}-wal`].map((f) => fs.readFileSync(f)).every((b, i) => b.equals(before[i]!))).toBe(true);
  });

  it("DB hỏng → corrupt, file không đổi; không có file → missing, không tạo file", () => {
    const db = new DatabaseSync(file);
    db.exec("CREATE TABLE t (x TEXT)");
    for (let i = 0; i < 500; i++) db.prepare("INSERT INTO t VALUES (?)").run("x".repeat(100));
    db.close();
    const bytes = fs.readFileSync(file);
    bytes.fill(0xff, 4096, 12288);
    fs.writeFileSync(file, bytes);
    expect(() => database.consolidate(file)).toThrow(expect.objectContaining({ code: "corrupt" }) as Error);
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    const missing = path.join(dir, "khong-co.db");
    expect(() => database.consolidate(missing)).toThrow(expect.objectContaining({ code: "missing" }) as Error);
    expect(fs.existsSync(missing)).toBe(false);
  });
});
