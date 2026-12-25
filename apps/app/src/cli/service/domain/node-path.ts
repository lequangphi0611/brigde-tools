import path from "node:path";
import { durablePathDirs } from "./session-path.ts";

export interface NodePathInput {
  /** `process.execPath`. */
  readonly execPath: string;
  /** PATH của phiên cài. */
  readonly pathEnv: string | undefined;
  readonly sourceDir: string;
  /** Ném khi đường dẫn không tồn tại. */
  readonly realpath: (p: string) => string;
}

/** Đường dẫn node bền (AC-4): mục `node` đầu tiên trong PATH trỏ cùng file với `execPath`; không có thì `execPath`. */
export function pickNodePath({ execPath, pathEnv, sourceDir, realpath }: NodePathInput): string {
  const real = (p: string): string | null => {
    try {
      return realpath(p);
    } catch {
      return null;
    }
  };
  const target = real(execPath) ?? execPath;
  const found = durablePathDirs((pathEnv ?? "").split(":"), sourceDir)
    .map((dir) => path.posix.join(dir, "node"))
    .find((candidate) => real(candidate) === target);
  return found ?? execPath;
}
