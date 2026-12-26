import { open, readdir, stat } from "node:fs/promises";
import type { Dirent } from "node:fs";
import { SessionFileError, type SessionDirEntry, type SessionFileCallOptions, type SessionFileInfo, type SessionFiles } from "../../../shared/ports/session-files.port.ts";

export const READ_CHUNK_BYTES = 1024 * 1024;

const kindOf = (d: Dirent): SessionDirEntry["kind"] => (d.isSymbolicLink() ? "link" : d.isFile() ? "file" : d.isDirectory() ? "directory" : "other");

function toSessionFileError(e: unknown): SessionFileError {
  if (e instanceof SessionFileError) return e;
  const code = (e as NodeJS.ErrnoException | null)?.code;
  if (code === "ENOENT" || code === "ENOTDIR") return new SessionFileError("not_found");
  if (code === "EACCES" || code === "EPERM") return new SessionFileError("no_access");
  if (code === "ETIMEDOUT") return new SessionFileError("timeout");
  return new SessionFileError("io_error");
}

/** Đua một thao tác với hạn giờ. Thao tác quá hạn không huỷ được, nó vẫn chiếm một luồng của libuv (200 D-7). */
export async function within<T>(work: Promise<T>, timeoutMs: number, late?: (value: T) => void): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  let expired = false;
  const timeout = new Promise<never>((_, fail) => {
    timer = setTimeout(() => {
      expired = true;
      fail(new SessionFileError("timeout"));
    }, timeoutMs);
  });
  work.then(
    (v) => {
      if (expired) late?.(v);
    },
    () => {},
  );
  try {
    return await Promise.race([work, timeout]);
  } catch (e) {
    throw toSessionFileError(e);
  } finally {
    clearTimeout(timer);
  }
}

/** Đọc transcript bằng `node:fs` (200, ADR-0080), kể cả `\\wsl.localhost\…` trên Windows. Mở với cờ `r`. */
export class NodeSessionFiles implements SessionFiles {
  private running = 0;

  /** Còn thao tác chưa trả về, tức có thể đang treo: khi đó `process.exit` cũng treo theo (200 D-7). */
  hasPending(): boolean {
    return this.running > 0;
  }

  private call<T>(work: Promise<T>, timeoutMs: number, late?: (value: T) => void): Promise<T> {
    this.running++;
    const end = (): void => void this.running--;
    work.then(end, end);
    return within(work, timeoutMs, late);
  }

  async list(dir: string, o: SessionFileCallOptions): Promise<readonly SessionDirEntry[]> {
    const entries = await this.call(readdir(dir, { withFileTypes: true }), o.timeoutMs);
    return entries.map((d) => ({ name: d.name, kind: kindOf(d) })).sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  async info(file: string, o: SessionFileCallOptions): Promise<SessionFileInfo> {
    const s = await this.call(stat(file), o.timeoutMs);
    return { size: s.size, mtimeMs: s.mtimeMs };
  }

  async *read(file: string, o: SessionFileCallOptions): AsyncGenerator<Uint8Array> {
    const handle = await this.call(open(file, "r"), o.timeoutMs, (h) => void h.close().catch(() => {}));
    let hung = false;
    try {
      const buffer = new Uint8Array(READ_CHUNK_BYTES);
      for (;;) {
        const { bytesRead } = await this.call(handle.read(buffer, 0, buffer.length, null), o.timeoutMs);
        if (bytesRead === 0) return;
        yield buffer.subarray(0, bytesRead);
      }
    } catch (e) {
      hung = e instanceof SessionFileError && e.code === "timeout";
      throw e;
    } finally {
      // Đóng file đang treo sẽ chờ thao tác đó mãi, nên không đợi.
      const closing = handle.close().catch(() => {});
      if (!hung) await closing;
    }
  }
}
