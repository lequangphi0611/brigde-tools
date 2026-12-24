import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CHECK_PART, DATA_DIR, isPartName, MANIFEST_FILE, partAad, SALT_BYTES, serializeManifest, type MoveManifest, type MovePart } from "../../domain/move-package.ts";
import { deriveMoveKey, sealBytes, sealFile, type DeriveKey } from "./sealed-file.ts";

/**
 * Một phần cần niêm phong: từ file gốc (theo luồng, không có bản rõ tạm) hoặc từ chuỗi trong bộ nhớ.
 * `optional` (183, cho log): file nhỏ, đọc cả vào bộ nhớ trước khi ghi gì; không đọc được thì bỏ phần đó, bản kê không có tên nó.
 */
export type MovePartSource = { readonly name: string; readonly file: string; readonly optional?: boolean } | { readonly name: string; readonly text: string };

export interface WriteMovePackageOptions {
  /** Thư mục gói, phải có sẵn và chưa có bản kê; mã nguồn và `setup-mac.sh` do người gọi chép vào. */
  readonly packageDir: string;
  readonly header: Pick<MoveManifest, "name" | "createdAt" | "appVersion" | "commit">;
  readonly passphrase: string;
  readonly parts: readonly MovePartSource[];
  /** Test tiêm hàm nhanh; mặc định scrypt của ADR-0074. */
  readonly deriveKey?: DeriveKey;
}

export function sealedPartFile(packageDir: string, part: string): string {
  return path.join(packageDir, DATA_DIR, `${part}.sealed`);
}

function readOrNull(file: string): Buffer | null {
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

/** Ghi `data/` rồi `manifest.json` của gói chuyển máy (180; lệnh `pack` của 183 dùng). Chỉ ghi phần đã niêm phong. */
export async function writeMovePackage(options: WriteMovePackageOptions): Promise<MoveManifest> {
  const { packageDir, header, passphrase, parts } = options;
  const unknown = parts.find((p) => !isPartName(p.name));
  if (unknown) throw new Error(`tên phần không hợp lệ: ${unknown.name}`);
  const packageId = randomBytes(16).toString("hex");
  const salt = new Uint8Array(randomBytes(SALT_BYTES));
  const key = await (options.deriveKey ?? deriveMoveKey)(passphrase, salt);
  try {
    fs.mkdirSync(path.join(packageDir, DATA_DIR), { recursive: true });
    const sealed: MovePart[] = [];
    for (const part of parts) {
      const to = sealedPartFile(packageDir, part.name);
      const aad = partAad(packageId, part.name);
      if ("file" in part && !part.optional) sealed.push({ name: part.name, size: await sealFile(part.file, to, key, aad) });
      else {
        const plain = "text" in part ? Buffer.from(part.text, "utf8") : readOrNull(part.file);
        if (plain === null) continue;
        fs.writeFileSync(to, sealBytes(plain, key, aad), { flag: "wx", mode: 0o600 });
        sealed.push({ name: part.name, size: plain.length });
      }
    }
    const manifest: MoveManifest = { ...header, packageId, salt, parts: sealed };
    const bytes = Buffer.from(serializeManifest(manifest), "utf8");
    const digest = createHash("sha256").update(bytes).digest();
    fs.writeFileSync(sealedPartFile(packageDir, CHECK_PART), sealBytes(digest, key, partAad(packageId, CHECK_PART)), { flag: "wx", mode: 0o600 });
    fs.writeFileSync(path.join(packageDir, MANIFEST_FILE), bytes, { flag: "wx" });
    return manifest;
  } finally {
    key.fill(0);
  }
}
