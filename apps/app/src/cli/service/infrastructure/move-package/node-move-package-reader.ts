import { createHash, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CHECK_BYTES, CHECK_PART, MANIFEST_FILE, MANIFEST_MAX_BYTES, parseManifest, partAad, SEAL_OVERHEAD_BYTES, type MoveManifest } from "../../domain/move-package.ts";
import { MovePackageCorruptError, type LockedPackage, type MovePackageReader, type UnlockedPackage } from "../../move-package.port.ts";
import { deriveMoveKey, openBytes, openFile, type DeriveKey } from "./sealed-file.ts";
import { sealedPartFile } from "./move-package-writer.ts";

function sizeOf(file: string): number | null {
  try {
    const s = fs.lstatSync(file);
    return s.isFile() ? s.size : null;
  } catch {
    return null;
  }
}

/** Đọc gói chuyển máy đã giải nén (180, ADR-0074). */
export class NodeMovePackageReader implements MovePackageReader {
  constructor(private readonly deriveKey: DeriveKey = deriveMoveKey) {}

  open(packageDir: string): LockedPackage | null {
    const file = path.join(packageDir, MANIFEST_FILE);
    const size = sizeOf(file);
    if (size === null) return null;
    if (size > MANIFEST_MAX_BYTES) throw new MovePackageCorruptError();
    const bytes = fs.readFileSync(file);
    const manifest = parseManifest(bytes.toString("utf8"));
    if (!manifest) throw new MovePackageCorruptError();
    // Thiếu file hay sai cỡ thì biết ngay, khỏi bắt người dùng nhập mật khẩu.
    for (const part of [{ name: CHECK_PART, size: CHECK_BYTES }, ...manifest.parts]) {
      if (sizeOf(sealedPartFile(packageDir, part.name)) !== part.size + SEAL_OVERHEAD_BYTES) throw new MovePackageCorruptError();
    }
    return { manifest, unlock: (passphrase) => this.unlock(packageDir, manifest, bytes, passphrase) };
  }

  private async unlock(packageDir: string, manifest: MoveManifest, manifestBytes: Buffer, passphrase: string): Promise<UnlockedPackage | null> {
    const key = await this.deriveKey(passphrase, manifest.salt);
    const digest = openBytes(fs.readFileSync(sealedPartFile(packageDir, CHECK_PART)), key, partAad(manifest.packageId, CHECK_PART));
    if (digest === null) {
      key.fill(0);
      return null;
    }
    const expected = createHash("sha256").update(manifestBytes).digest();
    if (digest.length !== expected.length || !timingSafeEqual(digest, expected)) {
      key.fill(0);
      throw new MovePackageCorruptError();
    }
    const listed = (part: string): { file: string; aad: string } => {
      if (!manifest.parts.some((p) => p.name === part)) throw new MovePackageCorruptError();
      return { file: sealedPartFile(packageDir, part), aad: partAad(manifest.packageId, part) };
    };
    return {
      manifest,
      readText: async (part) => {
        const { file, aad } = listed(part);
        const plain = openBytes(await fs.promises.readFile(file), key, aad);
        if (plain === null) throw new MovePackageCorruptError();
        return plain.toString("utf8");
      },
      extract: async (part, toFile) => {
        const { file, aad } = listed(part);
        await openFile(file, toFile, key, aad);
      },
      close: () => void key.fill(0),
    };
  }
}
