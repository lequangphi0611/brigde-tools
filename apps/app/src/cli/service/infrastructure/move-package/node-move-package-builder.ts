import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { MOVE_NAME_PATTERN, SETUP_SCRIPT, SOURCE_DIR } from "../../domain/move-package.ts";
import type { MovePackageBuilder, PublishedPackage, SealRequest } from "../../move-package-builder.port.ts";
import { runProcess, type RunProcess } from "../run-process.ts";
import { writeMovePackage } from "./move-package-writer.ts";
import { deriveMoveKey, type DeriveKey } from "./sealed-file.ts";

const WORK_DIR = "pack-tmp";
const ARCHIVE_SUFFIX = ".tar.gz";
const PARTIAL_SUFFIX = `${ARCHIVE_SUFFIX}.partial`;
const TAR_TIMEOUT_MS = 60 * 60_000;

/** Lỗi có `code` an toàn để in, như lỗi của `fs`. */
class BuildError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** `%SystemRoot%\System32\tar.exe`: Git for Windows đưa GNU tar vào PATH, GNU tar hiểu `C:` là tên máy. */
export function windowsTarPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.win32.join(env["SystemRoot"] ?? "C:\\Windows", "System32", "tar.exe");
}

export interface NodeMovePackageBuilderOptions {
  readonly tar: string;
  readonly run?: RunProcess;
  /** Test tiêm hàm nhanh. */
  readonly deriveKey?: DeriveKey;
  readonly rename?: (from: string, to: string) => void;
}

async function sha256Of(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 1024 * 1024 })) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

function flush(file: string): void {
  // Windows cần quyền ghi để fsync.
  const fd = fs.openSync(file, "r+");
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

const RENAME_TRIES = 10;
const RENAME_WAIT_MS = 300;

/** Trên Windows, phần mềm diệt virus có thể giữ file vừa tạo trong giây lát: chờ rồi thử lại thay vì bỏ cả gói. */
async function renameWithRetry(from: string, to: string, rename: (from: string, to: string) => void = fs.renameSync): Promise<void> {
  for (let left = RENAME_TRIES - 1; ; left--) {
    try {
      return rename(from, to);
    } catch (e) {
      if (left === 0 || !["EPERM", "EACCES", "EBUSY"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
    }
    await new Promise((resolve) => setTimeout(resolve, RENAME_WAIT_MS));
  }
}

/** Dựng gói chuyển máy trong `<installRoot>/pack-tmp` (183). */
export class NodeMovePackageBuilder implements MovePackageBuilder {
  constructor(private readonly options: NodeMovePackageBuilderOptions) {}

  listSource(releaseDir: string, filter: (relativePath: string) => boolean): readonly string[] {
    const files: string[] = [];
    const walk = (relativeDir: string): void => {
      for (const entry of fs.readdirSync(path.join(releaseDir, relativeDir), { withFileTypes: true })) {
        const relative = path.join(relativeDir, entry.name);
        // Liên kết (kể cả junction) không phải thư mục hay file thường: không đi theo.
        if (!(entry.isDirectory() || entry.isFile()) || !filter(relative)) continue;
        if (entry.isDirectory()) walk(relative);
        else files.push(relative);
      }
    };
    walk("");
    return files;
  }

  removeLeftovers(installRoot: string, downloadsDir: string): void {
    fs.rmSync(path.join(installRoot, WORK_DIR), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    let names: string[];
    try {
      names = fs.readdirSync(downloadsDir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name.endsWith(PARTIAL_SUFFIX) && MOVE_NAME_PATTERN.test(name.slice(0, -PARTIAL_SUFFIX.length))) fs.rmSync(path.join(downloadsDir, name), { force: true });
    }
  }

  copySource(installRoot: string, name: string, releaseDir: string, files: readonly string[]): string {
    const packageDir = path.join(installRoot, WORK_DIR, name);
    const sourceDir = path.join(packageDir, SOURCE_DIR);
    fs.mkdirSync(sourceDir, { recursive: true });
    for (const dir of new Set(files.map((file) => path.dirname(file)))) fs.mkdirSync(path.join(sourceDir, dir), { recursive: true });
    for (const file of files) fs.copyFileSync(path.join(releaseDir, file), path.join(sourceDir, file));
    // Bản cài từ git trên Windows có thể mang CRLF: `sh` của macOS không chạy được.
    const setup = fs.readFileSync(path.join(releaseDir, "scripts", "service", SETUP_SCRIPT), "utf8").replaceAll("\r\n", "\n");
    fs.writeFileSync(path.join(packageDir, SETUP_SCRIPT), setup, { mode: 0o755 });
    return packageDir;
  }

  async seal({ packageDir, header, passphrase, parts }: SealRequest): Promise<readonly string[]> {
    const manifest = await writeMovePackage({ packageDir, header, passphrase, parts, deriveKey: this.options.deriveKey ?? deriveMoveKey });
    return parts.map(({ name }) => name).filter((name) => !manifest.parts.some((sealed) => sealed.name === name));
  }

  async publish(packageDir: string, downloadsDir: string, checkpoint: () => void): Promise<PublishedPackage> {
    const workDir = path.dirname(packageDir);
    const name = path.basename(packageDir);
    // Chỉ đưa tên tương đối cho tar: đường dẫn có chữ ngoài ASCII (tên user) không chắc tới được tar.exe nguyên vẹn.
    const outcome = await (this.options.run ?? runProcess)(this.options.tar, ["-czf", `${name}${ARCHIVE_SUFFIX}`, name], { cwd: workDir, timeoutMs: TAR_TIMEOUT_MS });
    if (outcome.code !== 0) throw new BuildError(`tar_${outcome.failure ?? `exit_${outcome.code}`}`);
    checkpoint();

    const archive = path.join(workDir, `${name}${ARCHIVE_SUFFIX}`);
    flush(archive);
    const { size } = fs.statSync(archive);
    const sha256 = await sha256Of(archive);
    const partial = path.join(downloadsDir, `${name}${PARTIAL_SUFFIX}`);
    fs.mkdirSync(downloadsDir, { recursive: true });
    try {
      await renameWithRetry(archive, partial, this.options.rename);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
      // Downloads ở ổ khác: chép rồi kiểm lại, vì lệnh cho máy mới so với bản đã nằm ở Downloads.
      fs.copyFileSync(archive, partial, fs.constants.COPYFILE_EXCL);
      flush(partial);
      if ((await sha256Of(partial)) !== sha256) throw new BuildError("copy_mismatch");
    }
    const file = path.join(downloadsDir, `${name}${ARCHIVE_SUFFIX}`);
    checkpoint();
    await renameWithRetry(partial, file, this.options.rename);
    return { file, size, sha256 };
  }
}
