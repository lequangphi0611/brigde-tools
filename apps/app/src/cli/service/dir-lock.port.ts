export interface DirLockHandle {
  release(): void;
}

/**
 * Port: khoá theo thư mục (adapter thật bọc `acquireInstanceLock`, ADR-0015). Dùng cho `deploy.lock` (installRoot) và `instance.lock` (dataDir).
 * `"busy"` = process khác đang giữ. Lỗi khác (không mở được file khoá) ném.
 */
export interface DirLock {
  acquire(dir: string, fileName: string): DirLockHandle | "busy";
}
