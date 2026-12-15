import { assertValidSettingKey, type SettingStore } from "../ports/setting-store.port.ts";

/** `SettingStore` trong bộ nhớ cho unit test (kiểm mẫu khoá như adapter thật); `writes` đếm mọi lần ghi/xoá. */
export class MemorySettingStore implements SettingStore {
  readonly values = new Map<string, string>();
  writes = 0;

  get(key: string): string | null {
    assertValidSettingKey(key);
    return this.values.get(key) ?? null;
  }

  set(key: string, value: string): void {
    assertValidSettingKey(key);
    this.writes++;
    this.values.set(key, value);
  }

  delete(key: string): void {
    assertValidSettingKey(key);
    this.writes++;
    this.values.delete(key);
  }
}
