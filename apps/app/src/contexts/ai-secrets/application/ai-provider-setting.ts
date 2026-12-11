import type { SettingStore } from "../../../shared/ports/setting-store.port.ts";
import { AI_PROVIDER_SETTING_KEY, aiProviderOf, type AiProviderId } from "../domain/ai-provider.ts";

/**
 * Setting "provider AI của app" (071, D-1): khoá `ai.provider` trong `SettingStore`. Đồng bộ, đọc lại mỗi lần (không cache:
 * đổi radio có hiệu lực ở lần đọc kế tiếp). Vắng hoặc giá trị lạ đọc thành `claude-cli`. Không log.
 */
export class AiProviderSetting {
  constructor(private readonly settings: SettingStore) {}

  read(): AiProviderId {
    return aiProviderOf(this.settings.get(AI_PROVIDER_SETTING_KEY));
  }

  write(provider: AiProviderId): void {
    this.settings.set(AI_PROVIDER_SETTING_KEY, provider);
  }
}
