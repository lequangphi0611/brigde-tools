import fs from "node:fs";
import path from "node:path";
import { DatabaseBackupError, type DatabaseBackup } from "../../ports/database-backup.port.ts";
import type { ErrorReporter } from "../../ports/error-reporter.port.ts";
import type { Clock } from "../../ports/clock.port.ts";
import type { BackupStatus } from "./backup-status.ts";
import {
  filesToDelete, isBackupDue, isLeftoverTempFile, isPeriodicBackupFile, newestBackupAt, periodicBackupFileName, requiredFreeBytes,
} from "./periodic-backup-rules.ts";

const FIRST_CHECK_MS = 2 * 60_000;
const CHECK_INTERVAL_MS = 60 * 60_000;
const MIB = 1024 * 1024;
/** Mã của adapter được giữ nguyên; mã khác và ngoại lệ bất ngờ là `internal`. */
const ADAPTER_REASONS = new Set(["corrupt", "busy", "open_failed", "write_failed"]);

export interface PeriodicBackupOptions {
  readonly dataDir: string;
  readonly database: DatabaseBackup;
  readonly clock: Clock;
  readonly log: (line: string) => void;
  /** Gọi khi trạng thái lỗi xuất hiện, đổi hoặc hết (để báo UI tải lại). */
  readonly onChange?: () => void;
  /** Báo lượt sao lưu hỏng (221). `tool` = id tool nền tảng. */
  readonly errors?: ErrorReporter;
  /** Hẹn giờ; trả hàm huỷ. Mặc định `setTimeout`. */
  readonly schedule?: (fn: () => void, delayMs: number) => () => void;
  /** Chỗ trống của ổ chứa dữ liệu. Mặc định `fs.statfsSync(dataDir)`. */
  readonly freeBytes?: () => number;
  /** Đồng hồ đơn điệu cho `ms` trong log. */
  readonly monotonicMs?: () => number;
  /** Đổi tên file tạm thành bản sao (test tiêm lỗi). */
  readonly rename?: (from: string, to: string) => void;
}

function defaultSchedule(fn: () => void, delayMs: number): () => void {
  const timer = setTimeout(fn, delayMs);
  return () => clearTimeout(timer);
}

class LowDisk extends Error {}

/**
 * Lượt sao lưu định kỳ + lịch (156, ADR-0062): mỗi ngày UTC một bản `auto-*.db` trong `<dataDir>/backups` khi app đang chạy.
 * Thứ tự một lượt (D-5): dọn file tạm sót → kiểm chỗ trống → snapshot (kiểm nguồn, `VACUUM INTO`, fsync, kiểm bản sao) → đổi tên
 * → dọn bản thừa. Lỗi ở bước nào thì không bản cũ nào bị xoá. Cả lượt đồng bộ nên không chạy chồng và không dở dang khi tắt êm.
 * Không bao giờ ném ra ngoài; dòng log chỉ có tên file, số và mã (không đường dẫn, không message gốc).
 */
export class PeriodicBackup {
  private readonly folder: string;
  private readonly dbFile: string;
  private failure: BackupStatus | null = null;
  private cancel: (() => void) | null = null;
  private stopped = false;

  constructor(private readonly options: PeriodicBackupOptions) {
    this.folder = path.join(options.dataDir, "backups");
    this.dbFile = path.join(options.dataDir, "app.db");
  }

  /** Kiểm lần đầu sau 2 phút, rồi mỗi giờ. */
  start(): void {
    if (this.stopped || this.cancel) return;
    this.arm(FIRST_CHECK_MS);
  }

  stop(): void {
    this.stopped = true;
    this.cancel?.();
    this.cancel = null;
  }

  status(): BackupStatus | null {
    return this.failure;
  }

  /** Một lượt kiểm; chưa đến hạn thì không làm gì và không in gì. */
  run(): void {
    try {
      this.attempt();
    } catch (e) {
      this.fail(e);
    }
  }

  private arm(delayMs: number): void {
    const schedule = this.options.schedule ?? defaultSchedule;
    this.cancel = schedule(() => {
      if (this.stopped) return;
      try {
        this.run();
      } finally {
        this.arm(CHECK_INTERVAL_MS);
      }
    }, delayMs);
  }

  private attempt(): void {
    const now = this.options.clock.now().toISOString();
    const names = this.listFolder();
    if (!isBackupDue(names, now)) return;
    for (const name of names.filter(isLeftoverTempFile)) removeQuietly(path.join(this.folder, name));
    this.assertFreeSpace();
    const name = periodicBackupFileName(now);
    const monotonicMs = this.options.monotonicMs ?? (() => performance.now());
    const started = monotonicMs();
    const size = this.copy(name);
    const ms = Math.round(monotonicMs() - started);
    const recovered = this.failure !== null;
    this.failure = null;
    const kept = this.prune(name);
    this.line(`[backup] OK file=${name} mb=${Math.ceil(size / MIB)} ms=${ms} kept=${kept}`);
    if (recovered) this.changed();
  }

  /** `app.db` phải có sẵn: mở file vắng bằng SQLite sẽ tạo một DB trống rồi "sao lưu" nó. */
  private assertFreeSpace(): void {
    let dbBytes: number;
    try {
      dbBytes = fs.statSync(this.dbFile).size;
    } catch {
      throw new DatabaseBackupError("open_failed");
    }
    const walBytes = fs.statSync(`${this.dbFile}-wal`, { throwIfNoEntry: false })?.size ?? 0;
    const freeBytes = this.options.freeBytes ?? (() => {
      const stats = fs.statfsSync(this.options.dataDir);
      return stats.bavail * stats.bsize;
    });
    if (freeBytes() < requiredFreeBytes(dbBytes, walBytes)) throw new LowDisk();
  }

  /** Ghi file tạm rồi đổi tên; trả cỡ bản sao (byte). */
  private copy(name: string): number {
    const target = path.join(this.folder, name);
    const temp = `${target}.tmp`;
    try {
      try {
        fs.mkdirSync(this.folder, { recursive: true });
      } catch {
        throw new DatabaseBackupError("write_failed");
      }
      this.options.database.snapshot(this.dbFile, temp);
      let size: number;
      try {
        size = fs.statSync(temp).size;
        (this.options.rename ?? fs.renameSync)(temp, target);
      } catch {
        throw new DatabaseBackupError("write_failed");
      }
      return size;
    } catch (e) {
      removeQuietly(temp);
      removeQuietly(`${temp}-journal`);
      throw e;
    }
  }

  /** Dọn bản thừa; lỗi chỉ cảnh báo. Trả số bản định kỳ còn lại. */
  private prune(justCreated: string): number {
    let failed = false;
    let kept = 1;
    try {
      const names = this.listFolder();
      const doomed = filesToDelete(names, justCreated);
      kept = names.filter(isPeriodicBackupFile).length;
      for (const name of doomed) {
        try {
          fs.rmSync(path.join(this.folder, name), { force: true });
          kept--;
        } catch {
          failed = true;
        }
      }
    } catch {
      failed = true;
    }
    if (failed) this.line("[backup] WARN prune_failed");
    return kept;
  }

  private fail(e: unknown): void {
    const reason = e instanceof LowDisk ? "low_disk" : e instanceof DatabaseBackupError && ADAPTER_REASONS.has(e.code) ? e.code : "internal";
    let lastGoodAt: string | null = null;
    try {
      lastGoodAt = newestBackupAt(this.listFolder());
    } catch {
      // không đọc được thư mục: coi như chưa biết bản nào
    }
    this.failure = { reason, lastGoodAt, folder: this.folder };
    this.options.errors?.report({ kind: "system", tool: "app", code: "backup_failed", detail: reason, source: "backup", userId: null });
    this.line(`[backup] FAIL reason=${reason}`);
    this.changed();
  }

  private listFolder(): string[] {
    try {
      return fs.readdirSync(this.folder);
    } catch (e) {
      if ((e as { code?: string }).code === "ENOENT") return [];
      throw e;
    }
  }

  private line(text: string): void {
    try {
      this.options.log(text);
    } catch {
      // ghi log lỗi không được làm dừng app
    }
  }

  private changed(): void {
    try {
      this.options.onChange?.();
    } catch {
      // báo UI lỗi không được làm dừng app
    }
  }
}

function removeQuietly(file: string): void {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // bỏ qua: lượt sau dọn lại
  }
}
