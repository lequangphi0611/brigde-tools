import { createHash } from "node:crypto";
import fs from "node:fs";
import type { ZipArchive, ZipExtractResult, ZipListResult } from "../zip-archive.port.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

export interface TarZipArchiveOptions {
  /** bsdtar (GNU tar không đọc zip), đường dẫn tuyệt đối. */
  readonly executable: string;
  readonly prefixArgs?: readonly string[] | undefined;
  readonly run?: RunProcess | undefined;
}

const LIST_TIMEOUT_MS = 60_000;
const EXTRACT_TIMEOUT_MS = 10 * 60_000;

/** Zip phát hành qua bsdtar của hệ điều hành, không shell, không tìm trong PATH (ADR-0027). Không đưa stderr ra ngoài. */
export class TarZipArchive implements ZipArchive {
  private readonly executable: string;
  private readonly prefixArgs: readonly string[];
  private readonly run: RunProcess;

  constructor(options: TarZipArchiveOptions) {
    this.executable = options.executable;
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

/** `/usr/bin/tar` của macOS (182). Locale C (vd phiên SSH) làm bsdtar báo lỗi với tên file ngoài ASCII; macOS luôn có `en_US.UTF-8`. */
export function macTarZipArchive(run?: RunProcess): TarZipArchive {
  return new TarZipArchive({ executable: "/usr/bin/env", prefixArgs: ["LC_ALL=en_US.UTF-8", "/usr/bin/tar"], run });
}
