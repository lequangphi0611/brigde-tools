import fs from "node:fs";
import path from "node:path";
import { FileMasterKeyStore } from "../../../shared/infrastructure/secrets/file-master-key-store.ts";
import { openDatabase } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../shared/infrastructure/sqlite/storage-error.ts";
import { systemClock } from "../../../shared/ports/clock.port.ts";
import type { RestoreTarget } from "../restore-target.port.ts";

const STAGING_SUFFIX = ".restoring-";

function fsyncPath(target: string): void {
  const fd = fs.openSync(target, "r");
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

/** `dataDir` của máy mới trên file hệ thống POSIX (180). */
export class NodeRestoreTarget implements RestoreTarget {
  private stopGuarding: (() => void) | null = null;

  /** Ctrl+C hay đóng Terminal khi thư mục tạm đang có bản rõ: xoá nó rồi mới thoát. */
  private guard(staging: string): void {
    const onSignal = (): void => {
      fs.rmSync(staging, { recursive: true, force: true });
      process.exit(130);
    };
    for (const signal of SIGNALS) process.once(signal, onSignal);
    this.stopGuarding = () => {
      for (const signal of SIGNALS) process.off(signal, onSignal);
      this.stopGuarding = null;
    };
  }

  isFree(dataDir: string): boolean {
    try {
      return fs.readdirSync(dataDir).length === 0;
    } catch (e) {
      // Có mà không đọc được, hoặc không phải thư mục: coi như có dữ liệu.
      return (e as NodeJS.ErrnoException).code === "ENOENT" && fs.lstatSync(dataDir, { throwIfNoEntry: false }) === undefined;
    }
  }

  removeLeftovers(dataDir: string): void {
    const parent = path.dirname(dataDir);
    const prefix = path.basename(dataDir) + STAGING_SUFFIX;
    let names: string[];
    try {
      names = fs.readdirSync(parent);
    } catch {
      return;
    }
    for (const name of names) if (name.startsWith(prefix)) fs.rmSync(path.join(parent, name), { recursive: true, force: true });
    this.stopGuarding?.();
  }

  createStaging(dataDir: string): string {
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
    // mkdtemp tạo thư mục với quyền 0700.
    const staging = fs.mkdtempSync(dataDir + STAGING_SUFFIX);
    this.guard(staging);
    return staging;
  }

  ensurePrivateDir(dir: string): void {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  commit(staging: string, dataDir: string): void {
    for (const entry of fs.readdirSync(staging, { recursive: true, withFileTypes: true })) fsyncPath(path.join(entry.parentPath, entry.name));
    fsyncPath(staging);
    // POSIX: đổi tên lên một thư mục rỗng thì được, lên thư mục có dữ liệu thì bị từ chối.
    fs.renameSync(staging, dataDir);
    this.stopGuarding?.();
    fsyncPath(path.dirname(dataDir));
  }

  schemaVersion(dbFile: string): number | null {
    try {
      const db = openDatabase(dbFile, { readOnly: true });
      try {
        return db.schemaVersion();
      } finally {
        db.close();
      }
    } catch (e) {
      if (e instanceof StorageError && e.reason === "corrupt") return null;
      throw e;
    } finally {
      for (const suffix of ["-wal", "-shm"]) fs.rmSync(dbFile + suffix, { force: true });
    }
  }

  masterKeyId(secretsDir: string): string | null {
    const read = new FileMasterKeyStore(secretsDir, systemClock).read();
    return read.ok ? read.key.keyId : null;
  }
}
