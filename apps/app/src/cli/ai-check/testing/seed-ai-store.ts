import path from "node:path";
import { AiProviderSetting } from "../../../contexts/ai-secrets/application/ai-provider-setting.ts";
import { SaveAiBaseUrl, SaveAppAiKey, type AiSecretsDeps } from "../../../contexts/ai-secrets/application/ai-secrets.ts";
import { AesGcmSecretCipher } from "../../../contexts/ai-secrets/infrastructure/aes-gcm-secret-cipher.ts";
import { FileMasterKeyStore } from "../../../contexts/ai-secrets/infrastructure/file-master-key-store.ts";
import { SqliteAiSecretRepository } from "../../../contexts/ai-secrets/infrastructure/sqlite-ai-secret-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { systemClock } from "../../../shared/ports/clock.port.ts";

/** Đồ giả cho test của `ai-check` (không phải test, không lắp vào lệnh): dựng `<dataDir>/app.db` đủ migration + Kho bí mật AI thật. */
export const AI_CHECK_CRED = { token: "sk-test-0123456789abcdefWXYZ", baseUrl: "https://litellm.corp-test.local", model: "corp/Fast-Alias@2" } as const;

export interface SeedOptions {
  readonly baseUrl?: string | null;
  readonly key?: boolean;
  readonly provider?: "claude-cli" | "anthropic-api";
}

export function seedAiStore(dataDir: string, opts: SeedOptions = {}): void {
  const storage = openAppStorage({ path: path.join(dataDir, "app.db") });
  try {
    const deps: AiSecretsDeps = {
      repository: new SqliteAiSecretRepository(storage),
      cipher: new AesGcmSecretCipher(new FileMasterKeyStore(path.join(dataDir, "secrets"), systemClock)),
      clock: systemClock,
      log: () => {},
    };
    const baseUrl = opts.baseUrl === undefined ? AI_CHECK_CRED.baseUrl : opts.baseUrl;
    if (baseUrl !== null && !new SaveAiBaseUrl(deps).save(baseUrl, 1).ok) throw new Error("seed base url");
    if ((opts.key ?? true) && !new SaveAppAiKey(deps).save({ token: AI_CHECK_CRED.token, model: AI_CHECK_CRED.model }, 1).ok) throw new Error("seed key");
    if (opts.provider !== undefined) new AiProviderSetting(new SqliteSettingStore(storage)).write(opts.provider);
    storage.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    storage.close();
  }
}
