import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, type Database } from "./open-database.ts";
import { SqliteStorageSizes } from "./sqlite-storage-sizes.ts";

let db: Database;
afterEach(() => db.close());
const open = (): SqliteStorageSizes => {
  db = openDatabase(":memory:");
  db.raw.exec("CREATE TABLE a (id INTEGER PRIMARY KEY, t TEXT NOT NULL); CREATE INDEX a_t ON a (t); CREATE TABLE b (k TEXT PRIMARY KEY NOT NULL, v TEXT) STRICT");
  return new SqliteStorageSizes(db);
};
const fill = (rows: number): void => {
  for (let i = 0; i < rows; i++) db.raw.prepare("INSERT INTO a (t) VALUES (?)").run(`${i}`.padEnd(900, "x"));
};

describe("SqliteStorageSizes (228 AC-1)", () => {
  it("chỉ mục tính cho bảng của nó, kể cả chỉ mục tự sinh; các bảng cộng chỗ trống bằng cỡ file", () => {
    const sizes = open();
    fill(500);
    const { totalBytes, freeBytes, tables } = sizes.read();
    expect(tables!.map((t) => t.table)).toEqual(["a", "b", "sqlite_schema"]);
    expect(tables!.reduce((n, t) => n + t.bytes, freeBytes)).toBe(totalBytes);
    const own = (db.raw.prepare("SELECT SUM(pgsize) n FROM dbstat WHERE name = 'a'").get() as { n: number }).n;
    expect(tables![0]!.bytes).toBeGreaterThan(own * 1.5);
  });

  it("xoá dữ liệu thì bảng nhỏ đi, chỗ trống tăng, tổng giữ nguyên", () => {
    const sizes = open();
    fill(500);
    const before = sizes.read();
    db.raw.exec("DELETE FROM a WHERE id > 50");
    const after = sizes.read();
    expect(after.totalBytes).toBe(before.totalBytes);
    expect(after.freeBytes).toBeGreaterThan(before.totalBytes / 2);
    expect(after.tables![0]!.bytes).toBeLessThan(before.tables![0]!.bytes / 2);
  });

  it("Node không có dbstat thì vẫn có tổng; lỗi khác thì ném", () => {
    const sizes = open();
    const real = db.raw.prepare.bind(db.raw);
    const failing = (message: string): void => {
      db.raw.prepare = ((sql: string) => {
        if (sql.includes("dbstat")) throw new Error(message);
        return real(sql);
      }) as typeof db.raw.prepare;
    };
    failing("no such table: dbstat");
    expect(sizes.read()).toEqual({ totalBytes: expect.any(Number), freeBytes: 0, tables: null });
    failing("disk I/O error");
    expect(() => sizes.read()).toThrow("disk I/O error");
  });
});
