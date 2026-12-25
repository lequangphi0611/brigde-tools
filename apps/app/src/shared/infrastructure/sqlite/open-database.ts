import type { DatabaseSync } from "node:sqlite";
import { DatabaseSync as Sqlite } from "node:sqlite";
import { StorageError, sqliteErrorInfo } from "./storage-error.ts";

const SQLITE_CORRUPT = 11;
const SQLITE_NOTADB = 26;

export interface Database {
  /** Truy cập `DatabaseSync` bên dưới cho repository adapter. */
  readonly raw: DatabaseSync;
  /** Chạy fn trong `BEGIN IMMEDIATE … COMMIT`; ném lỗi thì ROLLBACK và ném lại nguyên vẹn. Không lồng. */
  transaction<T>(fn: () => T): T;
  schemaVersion(): number;
  /** Chuyển file sang journal_mode=WAL (không làm gì với ":memory:"). Ghi header, nên chỉ gọi sau khi kiểm xong. */
  enableWal(): void;
  close(): void;
}

export function isCorruptionCode(code: number | undefined): boolean {
  if (code === undefined) return false;
  const primary = code & 0xff;
  return primary === SQLITE_CORRUPT || primary === SQLITE_NOTADB;
}

function enableWalOn(raw: DatabaseSync, path: string): void {
  if (path !== ":memory:") raw.exec("PRAGMA journal_mode = WAL");
}

export function transactionOn(raw: DatabaseSync, fn: () => unknown): unknown {
  if (raw.isTransaction) throw new Error("transaction lồng nhau không được hỗ trợ");
  raw.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    raw.exec("COMMIT");
    return result;
  } catch (e) {
    // node:sqlite để transaction mở khi exec lỗi giữa chừng: rollback tường minh.
    try {
      if (raw.isTransaction) raw.exec("ROLLBACK");
    } catch {
      // bỏ qua: ném lỗi gốc thay vì lỗi ROLLBACK
    }
    throw e;
  }
}

/**
 * Mở DB (file hoặc ":memory:") với pragma chuẩn và kiểm hỏng. Không xoá/đổi tên/ghi đè file.
 * node:sqlite mở file rác không lỗi ngay; lỗi chỉ xuất hiện ở câu lệnh đầu tiên nên mọi bước nằm trong try.
 * `readOnly`: mở chỉ đọc (070), không bật WAL; file phải có sẵn.
 */
export function openDatabase(path: string, opts: { wal?: boolean; readOnly?: boolean } = {}): Database {
  const readOnly = opts.readOnly ?? false;
  // Chỉ đọc: SQLite từ chối mọi câu lệnh ghi (kể cả đổi journal_mode), nên không bật WAL.
  const wal = !readOnly && (opts.wal ?? true);
  let raw: DatabaseSync | undefined;
  try {
    raw = readOnly ? new Sqlite(path, { readOnly: true }) : new Sqlite(path);
    raw.exec("PRAGMA foreign_keys = ON");
    raw.exec("PRAGMA busy_timeout = 5000");
    // Chữ đã xoá phải biến mất khỏi file (177 AC-6). SQLite dời hàng giữa các trang ngay lúc ghi, nên bật lúc xoá là quá muộn.
    if (!readOnly) raw.exec("PRAGMA secure_delete = ON");
    const check = raw.prepare("PRAGMA quick_check").all() as Array<Record<string, unknown>>;
    const ok = check.length === 1 && Object.values(check[0] ?? {})[0] === "ok";
    if (!ok) {
      throw new StorageError("corrupt", "File DB không qua quick_check", { sqliteCode: SQLITE_CORRUPT });
    }
    // WAL ghi header file: chỉ đổi sau khi quick_check OK (opts.wal=false để caller kiểm thêm rồi tự gọi enableWal).
    if (wal) enableWalOn(raw, path);
  } catch (e) {
    try {
      raw?.close();
    } catch {
      // bỏ qua: đang báo lỗi gốc
    }
    if (e instanceof StorageError) throw e;
    const info = sqliteErrorInfo(e);
    if (isCorruptionCode(info.sqliteCode)) {
      throw new StorageError("corrupt", "File DB hỏng hoặc không phải SQLite", info);
    }
    throw new StorageError("open_failed", "Không mở được DB", info);
  }
  const db = raw;
  return {
    raw: db,
    transaction: <T>(fn: () => T): T => transactionOn(db, fn) as T,
    schemaVersion: () => {
      const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
      return row.user_version;
    },
    enableWal: () => enableWalOn(db, path),
    close: () => db.close(),
  };
}
