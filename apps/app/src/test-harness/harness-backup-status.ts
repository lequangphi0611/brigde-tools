import type { BackupStatus } from "../shared/infrastructure/backup/backup-status.ts";

/** Trạng thái sao lưu của app fake (156): fake không sao lưu thật; e2e đặt qua `POST /__test__/backup-status`, `reset()` về không lỗi. */
export class HarnessBackupStatus {
  private current: BackupStatus | null = null;
  get(): BackupStatus | null {
    return this.current;
  }
  set(status: BackupStatus | null): void {
    this.current = status;
  }
  reset(): void {
    this.current = null;
  }
}
