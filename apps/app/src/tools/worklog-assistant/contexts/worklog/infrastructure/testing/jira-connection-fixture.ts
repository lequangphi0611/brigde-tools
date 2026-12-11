import { openAppStorage } from "../../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { InMemoryMasterKeyStore } from "../../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { SecretCipher } from "../../../../../../shared/ports/secret-cipher.port.ts";
import { ControllableClock } from "../../../../../../shared/testing/controllable-clock.ts";
import { MemorySettingStore } from "../../../../../../shared/testing/memory-setting-store.ts";
import type { JiraConnectionDeps } from "../../application/jira-credentials.ts";
import { JIRA_BASE_URL_SETTING_KEY } from "../../application/jira-setup.ts";
import { SqliteJiraConnectionRepository } from "../sqlite-jira-connection-repository.ts";

/**
 * Đồ dựng cho test application/HTTP của Kết nối Jira (089): SQLite `:memory:` thật, kernel bí mật do test truyền vào (L16: chỉ file test
 * dựng adapter kernel bằng `new`), `SettingStore` trong bộ nhớ, đồng hồ điều khiển được, log ghi vào mảng. Chỉ test dùng.
 */
export interface JiraConnectionFixture {
  readonly db: Database;
  readonly repository: SqliteJiraConnectionRepository;
  readonly masterKeys: InMemoryMasterKeyStore;
  readonly settings: MemorySettingStore;
  readonly clock: ControllableClock;
  readonly lines: string[];
  readonly deps: JiraConnectionDeps;
  /** Đặt địa chỉ Jira hiện tại (đã chuẩn hoá) như admin đã lưu (088). */
  setJiraUrl(url: string): void;
}

export function jiraConnectionFixture(kernel: { readonly masterKeys: InMemoryMasterKeyStore; readonly cipher: SecretCipher }): JiraConnectionFixture {
  const db = openAppStorage({ path: ":memory:" });
  const repository = new SqliteJiraConnectionRepository(db);
  const { masterKeys } = kernel;
  const settings = new MemorySettingStore();
  const clock = new ControllableClock();
  const lines: string[] = [];
  const deps: JiraConnectionDeps = {
    repository,
    cipher: kernel.cipher,
    settings,
    unitOfWork: new SqliteUnitOfWork(db),
    clock,
    log: (l) => lines.push(l),
  };
  return { db, repository, masterKeys, settings, clock, lines, deps, setJiraUrl: (url) => settings.set(JIRA_BASE_URL_SETTING_KEY, url) };
}
