import { randomBytes } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
import path from "node:path";
import type { Clock } from "../../ports/clock.port.ts";
import { MasterKeyStoreError, type MasterKey, type MasterKeyEnsured, type MasterKeyRead, type MasterKeyStore } from "../../ports/master-key-store.port.ts";
import { masterKeyIdOf } from "./master-key-id.ts";

export const MASTER_KEY_FILE_NAME = "ai-master.key";
const PREFIX = "bt-master-v1:";
const KEY_BYTES = 32;

type Loaded = { kind: "ok"; key: MasterKey } | { kind: "missing" } | { kind: "invalid" } | { kind: "error"; code: string };

const codeOf = (e: unknown): string => {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === "string" ? c : "unknown";
};

/**
 * Khoá chủ là file `<secretsDir>/ai-master.key` (067, D-2, ADR-0040; kernel từ 087, ADR-0043): `bt-master-v1:<base64 của 32 byte>`.
 * Một file cho MỌI loại bí mật của app; tên giữ nguyên từ 067 (đổi tên là bước chuyển trên máy thật, ngoài phạm vi 087).
 * Đọc mỗi lần (không cache). Tạo lười bằng mở độc quyền `wx` + fsync; không bao giờ ghi đè khoá dùng được;
 * file sai định dạng được dời sang `ai-master.key.invalid-<YYYYMMDDTHHmmssZ>` (không xoá).
 * Thông điệp lỗi không chứa đường dẫn hay khoá.
 */
export class FileMasterKeyStore implements MasterKeyStore {
  private readonly file: string;

  constructor(
    private readonly secretsDir: string,
    private readonly clock: Clock,
  ) {
    this.file = path.join(secretsDir, MASTER_KEY_FILE_NAME);
  }

  private load(): Loaded {
    let text: string;
    try {
      text = readFileSync(this.file, "utf8");
    } catch (e) {
      const code = codeOf(e);
      return code === "ENOENT" ? { kind: "missing" } : { kind: "error", code };
    }
    const line = text.trim();
    if (!line.startsWith(PREFIX)) return { kind: "invalid" };
    const body = line.slice(PREFIX.length);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return { kind: "invalid" };
    const bytes = Buffer.from(body, "base64");
    if (bytes.length !== KEY_BYTES || bytes.toString("base64") !== body) return { kind: "invalid" };
    return { kind: "ok", key: { keyId: masterKeyIdOf(bytes), bytes: new Uint8Array(bytes) } };
  }

  read(): MasterKeyRead {
    const l = this.load();
    if (l.kind === "ok") return { ok: true, key: l.key };
    return { ok: false, reason: l.kind === "missing" ? "missing" : "invalid" };
  }

  ensure(): MasterKeyEnsured {
    const first = this.load();
    if (first.kind === "ok") return { key: first.key, created: false, setAside: false };
    if (first.kind === "error") throw new MasterKeyStoreError(first.code);
    let setAside = false;
    try {
      mkdirSync(this.secretsDir, { recursive: true, mode: 0o700 });
      if (first.kind === "invalid") {
        renameSync(this.file, this.freeSetAsidePath());
        setAside = true;
      }
      const bytes = randomBytes(KEY_BYTES);
      const fd = openSync(this.file, "wx", 0o600);
      try {
        writeSync(fd, `${PREFIX}${bytes.toString("base64")}\n`);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      return { key: { keyId: masterKeyIdOf(bytes), bytes: new Uint8Array(bytes) }, created: true, setAside };
    } catch (e) {
      if (codeOf(e) === "EEXIST") {
        // Tiến trình khác vừa tạo xong: dùng khoá đó, không ghi đè.
        const again = this.load();
        if (again.kind === "ok") return { key: again.key, created: false, setAside };
      }
      throw new MasterKeyStoreError(codeOf(e));
    }
  }

  private freeSetAsidePath(): string {
    const stamp = this.clock.now().toISOString().replace(/\.\d+Z$/, "Z").replaceAll("-", "").replaceAll(":", "");
    const base = `${this.file}.invalid-${stamp}`;
    if (!existsSync(base)) return base;
    for (let n = 2; ; n++) {
      const candidate = `${base}-${n}`;
      if (!existsSync(candidate)) return candidate;
    }
  }
}
