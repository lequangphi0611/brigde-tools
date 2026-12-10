import type { DeleteAppAiKey, GetAiSettings, SaveAiBaseUrl, SaveAppAiKey } from "../../contexts/ai-secrets/application/ai-secrets.ts";

/** Phần của `Deps` mà route Cài đặt AI dùng (067, D-6). */
export interface AiSettingsApiDeps {
  readonly getSettings: GetAiSettings;
  readonly saveBaseUrl: SaveAiBaseUrl;
  readonly saveAppKey: SaveAppAiKey;
  readonly deleteAppKey: DeleteAppAiKey;
}
