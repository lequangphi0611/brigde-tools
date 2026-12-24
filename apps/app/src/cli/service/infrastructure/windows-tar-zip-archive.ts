import path from "node:path";
import type { RunProcess } from "./run-process.ts";
import { TarZipArchive } from "./tar-zip-archive.ts";

export interface WindowsTarZipArchiveOptions {
  /** `%SystemRoot%`; `tar.exe` luôn lấy từ `<SystemRoot>\System32` (Git for Windows đưa GNU tar vào PATH, GNU tar không đọc zip). */
  readonly systemRoot?: string | undefined;
  /** Test: thay executable (node + fake-tar.mjs). */
  readonly executable?: string;
  readonly prefixArgs?: readonly string[];
  readonly run?: RunProcess;
}

/** `%SystemRoot%\System32\tar.exe` (bsdtar). */
export class WindowsTarZipArchive extends TarZipArchive {
  constructor(options: WindowsTarZipArchiveOptions = {}) {
    const root = options.systemRoot ?? process.env["SystemRoot"] ?? "C:\\Windows";
    super({ executable: options.executable ?? path.win32.join(root, "System32", "tar.exe"), prefixArgs: options.prefixArgs, run: options.run });
  }
}
