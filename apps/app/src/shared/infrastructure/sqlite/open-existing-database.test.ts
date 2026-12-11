import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import { ExistingDatabaseError, openExistingDatabase } from "./open-existing-database.ts";

const root = mkdtempSync(path.join(tmpdir(), "bt-existing-db-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;

/** DB WAL có bảng `t` một hàng, ở phiên bản schema cho trước. */
function makeDb(version: number): string {
  const file = path.join(root, `db-${++n}.db`);
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("CREATE TABLE t (x INTEGER)");
  db.exec("INSERT INTO t VALUES (1)");
  db.exec(`PRAGMA user_version = ${version}`);
  db.close();
  return file;
}

const codeOf = (fn: () => unknown): { code: string; detail: readonly string[] } => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ExistingDatabaseError);
    return { code: (e as ExistingDatabaseError).code, detail: (e as ExistingDatabaseError).detail };
  }
  throw new Error("không ném");
};

describe("openExistingDatabase (060 D-6, 070 D-4)", () => {
  it("không có file → db_missing, không tạo file", () => {
    const file = path.join(root, "none.db");
    expect(codeOf(() => openExistingDatabase(file, { minSchemaVersion: 19, readOnly: true })).code).toBe("db_missing");
    expect(() => readFileSync(file)).toThrow();
  });

  it("schema cũ hơn / mới hơn code → schema_outdated / schema_too_new kèm số", () => {
    expect(codeOf(() => openExistingDatabase(makeDb(18), { minSchemaVersion: 19, latestMigration: 21 }))).toEqual({ code: "schema_outdated", detail: ["db=18", "need=19"] });
    expect(codeOf(() => openExistingDatabase(makeDb(22), { minSchemaVersion: 19, latestMigration: 21 }))).toEqual({ code: "schema_too_new", detail: ["db=22", "code=21"] });
  });

  it("file rác → db_corrupt", () => {
    const file = path.join(root, "junk.db");
    writeFileSync(file, Buffer.alloc(4096, 7));
    expect(codeOf(() => openExistingDatabase(file, { minSchemaVersion: 1, readOnly: true })).code).toBe("db_corrupt");
  });

  it("readOnly: đọc được, mọi câu lệnh ghi bị SQLite từ chối, file DB không đổi byte", () => {
    const file = makeDb(19);
    const before = readFileSync(file);
    const db = openExistingDatabase(file, { minSchemaVersion: 19, latestMigration: 19, readOnly: true });
    try {
      expect((db.raw.prepare("SELECT count(*) AS c FROM t").get() as { c: number }).c).toBe(1);
      expect(() => db.raw.exec("INSERT INTO t VALUES (2)")).toThrow(/readonly/);
      expect(() => db.raw.exec("PRAGMA user_version = 20")).toThrow(/readonly/);
    } finally {
      db.close();
    }
    expect(readFileSync(file).equals(before)).toBe(true);
  });

  it("readOnly vẫn đọc được khi một kết nối khác đang ghi (WAL)", () => {
    const file = makeDb(19);
    const writer = new DatabaseSync(file);
    writer.exec("INSERT INTO t VALUES (2)");
    const db = openExistingDatabase(file, { minSchemaVersion: 19, latestMigration: 19, readOnly: true });
    try {
      expect((db.raw.prepare("SELECT count(*) AS c FROM t").get() as { c: number }).c).toBe(2);
    } finally {
      db.close();
      writer.close();
    }
  });
});
