import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import type { Clock } from "../../ports/clock.port.ts";

export const LOG_MAX_BYTES = 1024 * 1024;
export const LOG_MAX_FILES = 5;

export interface FileLineLogOptions {
  /** Thư mục chứa `app.log` (`<dataDir>/logs`); tạo nếu chưa có. */
  readonly dir: string;
  readonly clock: Clock;
  /** Dòng lỗi ra stderr; mặc định `console.error`. */
  readonly onFailure?: (line: string) => void;
  /** Chỉ test tiêm ngưỡng nhỏ; production dùng hằng cố định. */
  readonly maxBytes?: number;
  readonly maxFiles?: number;
}

export interface FileLineLog {
  /** Ghi một dòng (tiền tố giờ ISO UTC). Không bao giờ ném lỗi. */
  write(line: string): void;
  readonly filePath: string;
}

function errorCode(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "unknown";
}

/**
 * Ghi từng dòng vào `app.log` bằng `appendFileSync` (không giữ handle để Windows đổi tên được), xoay vòng theo kích thước.
 * Lỗi ghi: in đúng một dòng `[log] FAIL code=<errno>` tới khi ghi lại được; không ghi message/stack. (009, AC-25…AC-29)
 */
export function createFileLineLog(options: FileLineLogOptions): FileLineLog {
  const maxBytes = options.maxBytes ?? LOG_MAX_BYTES;
  const maxFiles = options.maxFiles ?? LOG_MAX_FILES;
  const onFailure = options.onFailure ?? ((line: string) => console.error(line));
  const filePath = path.join(options.dir, "app.log");
  const rotated = (n: number) => path.join(options.dir, `app.${n}.log`);
  let writeFailing = false;
  let rotateFailing = false;

  function report(e: unknown): void {
    try {
      onFailure(`[log] FAIL code=${errorCode(e)}`);
    } catch {
      // không để lỗi in làm dừng app
    }
  }

  function failWrite(e: unknown): void {
    if (writeFailing) return;
    writeFailing = true;
    report(e);
  }

  function failRotate(e: unknown): void {
    if (rotateFailing) return;
    rotateFailing = true;
    report(e);
  }

  function rotateIfNeeded(): void {
    let size: number;
    try {
      size = statSync(filePath).size;
    } catch {
      return; // chưa có file
    }
    if (size < maxBytes) return;
    try {
      for (let n = maxFiles - 1; n >= 2; n--) {
        try {
          renameSync(rotated(n - 1), rotated(n));
        } catch (e) {
          if (errorCode(e) !== "ENOENT") throw e;
        }
      }
      renameSync(filePath, rotated(1));
      rotateFailing = false; // chỉ reset khi xoay thành công
    } catch (e) {
      failRotate(e); // vẫn ghi vào app.log hiện tại, thử xoay lại ở lần sau
    }
  }

  return {
    filePath,
    write(line) {
      try {
        mkdirSync(options.dir, { recursive: true });
        rotateIfNeeded();
        appendFileSync(filePath, `${options.clock.now().toISOString()} ${line}\n`, "utf8");
        writeFailing = false;
      } catch (e) {
        failWrite(e);
      }
    },
  };
}
