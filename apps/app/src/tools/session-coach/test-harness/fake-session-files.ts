import { SessionFileError, type SessionDirEntry, type SessionFileCallOptions, type SessionFileErrorCode, type SessionFileInfo, type SessionFiles } from "../shared/ports/session-files.port.ts";

type Node = { readonly kind: "file"; readonly bytes: Uint8Array; readonly mtimeMs: number } | { readonly kind: "directory" } | { readonly kind: "link" };

/** Hệ file trong bộ nhớ cho test (200). Nhận cả `/` và `\`; thư mục cha tự có khi thêm file. */
export class FakeSessionFiles implements SessionFiles {
  private readonly nodes = new Map<string, Node>();
  private readonly failures = new Map<string, SessionFileErrorCode>();
  /** Mọi thao tác đã gọi, theo thứ tự: `list <đường dẫn>`, `info …`, `read …`. */
  readonly calls: string[] = [];
  chunkBytes = 64;
  /** Gọi trước mỗi khối đọc, để test đẩy đồng hồ hay huỷ giữa chừng. */
  beforeChunk: () => void = () => {};

  private static key(path: string): string {
    return path.replaceAll("\\", "/").replace(/\/+$/, "");
  }

  private parents(key: string): void {
    for (let at = key.lastIndexOf("/"); at > 0; at = key.lastIndexOf("/", at - 1)) {
      const parent = key.slice(0, at);
      if (!this.nodes.has(parent)) this.nodes.set(parent, { kind: "directory" });
    }
  }

  file(path: string, content: string | Uint8Array, mtimeMs = Number.MAX_SAFE_INTEGER): this {
    const key = FakeSessionFiles.key(path);
    this.nodes.set(key, { kind: "file", bytes: typeof content === "string" ? new TextEncoder().encode(content) : content, mtimeMs });
    this.parents(key);
    return this;
  }

  directory(path: string): this {
    const key = FakeSessionFiles.key(path);
    this.nodes.set(key, { kind: "directory" });
    this.parents(key);
    return this;
  }

  link(path: string): this {
    const key = FakeSessionFiles.key(path);
    this.nodes.set(key, { kind: "link" });
    this.parents(key);
    return this;
  }

  fail(path: string, code: SessionFileErrorCode): this {
    this.failures.set(FakeSessionFiles.key(path), code);
    return this;
  }

  private enter(op: string, path: string): string {
    this.calls.push(`${op} ${path}`);
    const key = FakeSessionFiles.key(path);
    const failure = this.failures.get(key);
    if (failure !== undefined) throw new SessionFileError(failure);
    return key;
  }

  async list(dir: string, _o: SessionFileCallOptions): Promise<readonly SessionDirEntry[]> {
    const key = this.enter("list", dir);
    if (this.nodes.get(key)?.kind !== "directory") throw new SessionFileError("not_found");
    return [...this.nodes]
      .filter(([k]) => k.startsWith(`${key}/`) && !k.slice(key.length + 1).includes("/"))
      .map(([k, n]) => ({ name: k.slice(key.length + 1), kind: n.kind }))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  async info(file: string, _o: SessionFileCallOptions): Promise<SessionFileInfo> {
    const n = this.nodes.get(this.enter("info", file));
    if (n?.kind !== "file") throw new SessionFileError("not_found");
    return { size: n.bytes.length, mtimeMs: n.mtimeMs };
  }

  async *read(file: string, _o: SessionFileCallOptions): AsyncGenerator<Uint8Array> {
    const n = this.nodes.get(this.enter("read", file));
    if (n?.kind !== "file") throw new SessionFileError("not_found");
    for (let at = 0; at < n.bytes.length; at += this.chunkBytes) {
      this.beforeChunk();
      yield n.bytes.subarray(at, at + this.chunkBytes);
    }
  }
}
