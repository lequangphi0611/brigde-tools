import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ZipArchive, ZipExtractResult, ZipListResult } from "../zip-archive.port.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

export interface WindowsTarZipArchiveOptions {
  /** `%SystemRoot%`; `tar.exe` luôn lấy từ `<SystemRoot>\System32` (Git for Windows đưa GNU tar vào PATH, GNU tar không đọc zip). */
  readonly systemRoot?: string | undefined;
  /** Test: thay executable (node + fake-tar.mjs). */
  readonly executable?: string;
  readonly prefixArgs?: readonly string[];
  readonly run?: RunProcess;
}

const LIST_TIMEOUT_MS = 60_000;
const EXTRACT_TIMEOUT_MS = 10 * 60_000;

/** Zip phát hành qua `%SystemRoot%\System32\tar.exe` (bsdtar), không shell, không tìm trong PATH (ADR-0027). Không đưa stderr ra ngoài. */
export class WindowsTarZipArchive implements ZipArchive {
  private readonly executable: string;
  private readonly prefixArgs: readonly string[];
  private readonly run: RunProcess;

  constructor(options: WindowsTarZipArchiveOptions = {}) {
    const root = options.systemRoot ?? process.env["SystemRoot"] ?? "C:\\Windows";
    this.executable = options.executable ?? path.win32.join(root, "System32", "tar.exe");
    this.prefixArgs = options.prefixArgs ?? [];
    this.run = options.run ?? runProcess;
  }

  async list(zipFile: string): Promise<ZipListResult> {
    const outcome = await this.run(this.executable, [...this.prefixArgs, "-tf", zipFile], { timeoutMs: LIST_TIMEOUT_MS });
    if (outcome.code !== 0) return { ok: false, exitCode: outcome.code };
    return { ok: true, entries: outcome.stdout.split(/\r?\n/).filter((line) => line !== "") };
  }

  async extract(zipFile: string, toDir: string): Promise<ZipExtractResult> {
    const outcome = await this.run(this.executable, [...this.prefixArgs, "-xf", zipFile, "--strip-components=1", "-C", toDir], { timeoutMs: EXTRACT_TIMEOUT_MS });
    return outcome.code === 0 ? { ok: true } : { ok: false, exitCode: outcome.code };
  }

  sha256(file: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = createHash("sha256");
      const stream = fs.createReadStream(file);
      stream.on("data", (chunk) => hash.update(chunk));
      stream.on("error", reject);
      stream.on("end", () => resolve(hash.digest("hex")));
    });
  }
}
