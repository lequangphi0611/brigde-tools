import { acquireInstanceLock } from "../../../shared/infrastructure/instance-lock.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { DirLock, DirLockHandle } from "../dir-lock.port.ts";

/** Khoá thư mục bằng cơ chế ADR-0015 (`acquireInstanceLock` với tên file tuỳ chọn). Không mở được file khoá → ném mã ngắn. */
export class NodeDirLock implements DirLock {
  constructor(private readonly clock: Clock) {}

  acquire(dir: string, fileName: string): DirLockHandle | "busy" {
    const result = acquireInstanceLock(dir, this.clock, fileName);
    if (result.ok) return { release: () => result.release() };
    if (result.reason === "already_running") return "busy";
    throw new Error(`dir_lock:${result.code}`);
  }
}
