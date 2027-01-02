import type { StorageSizes, StorageSizesReading } from "../../ports/storage-sizes.port.ts";
import type { Database } from "./open-database.ts";

/** Chỉ mục tính cho bảng của nó; `sqlite_schema` không có hàng của chính nó nên giữ nguyên tên. */
const TABLES_SQL = `SELECT COALESCE(s.tbl_name, d.name) AS "table", SUM(d.pgsize) AS bytes
  FROM (SELECT name, pgsize FROM dbstat WHERE aggregate = TRUE) d LEFT JOIN sqlite_schema s ON s.name = d.name
  GROUP BY 1 ORDER BY 1`;

/** Đo cỡ DB bằng bảng ảo `dbstat` có sẵn trong SQLite của Node từ 22.16. */
export class SqliteStorageSizes implements StorageSizes {
  constructor(private readonly db: Database) {}

  read(): StorageSizesReading {
    const pragma = (name: "page_size" | "page_count" | "freelist_count"): number => (this.db.raw.prepare(`PRAGMA ${name}`).get() as Record<string, number>)[name]!;
    const pageSize = pragma("page_size");
    return { totalBytes: pragma("page_count") * pageSize, freeBytes: pragma("freelist_count") * pageSize, tables: this.tables() };
  }

  private tables(): StorageSizesReading["tables"] {
    try {
      return (this.db.raw.prepare(TABLES_SQL).all() as unknown as { table: string; bytes: number }[]).map(({ table, bytes }) => ({ table, bytes }));
    } catch (e) {
      if (e instanceof Error && e.message.includes("no such table: dbstat")) return null;
      throw e;
    }
  }
}
