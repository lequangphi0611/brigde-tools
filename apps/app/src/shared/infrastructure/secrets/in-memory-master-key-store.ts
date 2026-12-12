import { randomBytes } from "node:crypto";
import type { MasterKey, MasterKeyEnsured, MasterKeyRead, MasterKeyStore } from "../../ports/master-key-store.port.ts";
import { masterKeyIdOf } from "./master-key-id.ts";

type State = { kind: "missing" } | { kind: "invalid" } | { kind: "key"; key: MasterKey };

/** Khoá chủ trong bộ nhớ cho nhánh fake và test (067; kernel từ 087). Điều khiển được: `lose()`, `corrupt()`, `replaceWithOtherKey()`. */
export class InMemoryMasterKeyStore implements MasterKeyStore {
  private state: State = { kind: "missing" };

  private static newKey(): MasterKey {
    const bytes = new Uint8Array(randomBytes(32));
    return { keyId: masterKeyIdOf(bytes), bytes };
  }

  read(): MasterKeyRead {
    return this.state.kind === "key" ? { ok: true, key: this.state.key } : { ok: false, reason: this.state.kind };
  }

  ensure(): MasterKeyEnsured {
    if (this.state.kind === "key") return { key: this.state.key, created: false, setAside: false };
    const setAside = this.state.kind === "invalid";
    const key = InMemoryMasterKeyStore.newKey();
    this.state = { kind: "key", key };
    return { key, created: true, setAside };
  }

  /** Mất khoá chủ (file bị xoá). */
  lose(): void {
    this.state = { kind: "missing" };
  }

  /** Khoá chủ sai định dạng. */
  corrupt(): void {
    this.state = { kind: "invalid" };
  }

  /** Thay bằng một khoá hợp lệ khác (K2). */
  replaceWithOtherKey(): void {
    this.state = { kind: "key", key: InMemoryMasterKeyStore.newKey() };
  }
}
