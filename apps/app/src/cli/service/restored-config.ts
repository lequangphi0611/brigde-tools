import { loadAppConfig } from "../../shared/infrastructure/app-config.ts";
import { restoredAppConfig } from "./domain/restore-config.ts";
import { isValidPort, type ServiceConfig } from "./domain/service-config.ts";

export type RestoredConfig = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly field: string };

/** `config.json` cho máy mới, đã qua bộ kiểm của app. Dùng ở cả hai phía: `pack` (183) báo sớm đúng thứ mà `restore` (180) sẽ từ chối. */
export function checkRestoredConfig(oldConfig: string, oldService: ServiceConfig): RestoredConfig {
  const text = restoredAppConfig(oldConfig, oldService.env["GH_HOST"]);
  if (text === null) return { ok: false, field: "(root)" };
  const loaded = loadAppConfig({ dataDir: "/", readFile: () => text, platform: "darwin" });
  if (!loaded.ok) return { ok: false, field: loaded.error.code === "config_invalid" ? loaded.error.field : "(root)" };
  if (loaded.config.ghHost === undefined) return { ok: false, field: "ghHost" };
  return isValidPort(oldService.port) ? { ok: true, text } : { ok: false, field: "port" };
}
