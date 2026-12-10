import path from "node:path";
import { normalizeUrl } from "./sdk-check-input.ts";

/** Đọc settings Claude Code của máy (user + managed) CHỈ để báo tên biến, enum và so khớp băm; không bao giờ trả giá trị. */

export type FileState = "present" | "absent" | "invalid";
export type UrlRelation = "same" | "different" | "none";

export interface SettingsSection {
  state: FileState;
  envNames: string[];
  envOther: number;
  baseUrl: UrlRelation;
  apiKeyHelper: boolean;
  hooks: string[];
  allowedProviders: string[];
  forceLoginMethod: string | null;
  forceLoginOrgUUID: "set" | "unset";
}

export interface MachineSettings {
  user: SettingsSection;
  managed: SettingsSection;
}

export interface MachineSettingsPaths {
  user: string;
  managed: string[];
}

export function machineSettingsPaths(platform: NodeJS.Platform, env: Readonly<Record<string, string | undefined>>, homedir: string): MachineSettingsPaths {
  if (platform === "win32") {
    const home = env["USERPROFILE"] ?? homedir;
    return {
      user: path.win32.join(home, ".claude", "settings.json"),
      managed: [
        path.win32.join(env["ProgramFiles"] ?? "C:\\Program Files", "ClaudeCode", "managed-settings.json"),
        path.win32.join(env["ProgramData"] ?? "C:\\ProgramData", "ClaudeCode", "managed-settings.json"),
      ],
    };
  }
  return {
    user: path.posix.join(homedir, ".claude", "settings.json"),
    managed: [platform === "darwin" ? "/Library/Application Support/ClaudeCode/managed-settings.json" : "/etc/claude-code/managed-settings.json"],
  };
}

const ENV_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
const HOOK_NAME = /^[A-Za-z]{1,40}$/;
const PROVIDERS = new Set(["firstParty", "bedrock", "vertex", "foundry", "anthropicAws", "anthropicGoogleCloud", "mantle", "gateway", "customEndpoint"]);
const LOGIN_METHODS = new Set(["claudeai", "console"]);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const EMPTY = (state: FileState): SettingsSection => ({
  state, envNames: [], envOther: 0, baseUrl: "none", apiKeyHelper: false, hooks: [], allowedProviders: [], forceLoginMethod: null, forceLoginOrgUUID: "unset",
});

function summarize(json: unknown, adminBaseUrl: string): SettingsSection {
  if (!isRecord(json)) return EMPTY("invalid");
  const s = EMPTY("present");
  const env = isRecord(json["env"]) ? json["env"] : {};
  const names = Object.keys(env);
  s.envNames = names.filter((n) => ENV_NAME.test(n)).sort();
  s.envOther = names.length - s.envNames.length;
  const url = env["ANTHROPIC_BASE_URL"];
  if (typeof url === "string" && url.trim() !== "") s.baseUrl = normalizeUrl(url.trim()) === normalizeUrl(adminBaseUrl) ? "same" : "different";
  const helper = json["apiKeyHelper"];
  s.apiKeyHelper = typeof helper === "string" ? helper.trim() !== "" : helper !== undefined && helper !== null && helper !== false;
  if (isRecord(json["hooks"])) s.hooks = Object.keys(json["hooks"]).filter((n) => HOOK_NAME.test(n)).sort();
  const ap = json["allowedProviders"];
  if (Array.isArray(ap)) s.allowedProviders = [...new Set(ap.map((p) => (typeof p === "string" && PROVIDERS.has(p) ? p : "other")))].sort();
  const flm = json["forceLoginMethod"];
  if (typeof flm === "string") s.forceLoginMethod = LOGIN_METHODS.has(flm) ? flm : "other";
  const org = json["forceLoginOrgUUID"];
  s.forceLoginOrgUUID = (typeof org === "string" && org !== "") || (Array.isArray(org) && org.length > 0) ? "set" : "unset";
  return s;
}

async function readSection(readFile: (p: string) => Promise<string | null>, candidates: readonly string[], adminBaseUrl: string): Promise<SettingsSection> {
  let invalid = false;
  for (const p of candidates) {
    let text: string | null;
    try {
      text = await readFile(p);
    } catch {
      invalid = true;
      continue;
    }
    if (text === null) continue;
    let json: unknown;
    try {
      json = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
      invalid = true;
      continue;
    }
    const s = summarize(json, adminBaseUrl);
    if (s.state === "present") return s;
    invalid = true;
  }
  return EMPTY(invalid ? "invalid" : "absent");
}

/** `readFile` trả `null` khi file không tồn tại. */
export async function readMachineSettings(deps: {
  readFile: (p: string) => Promise<string | null>;
  paths: MachineSettingsPaths;
  adminBaseUrl: string;
}): Promise<MachineSettings> {
  return {
    user: await readSection(deps.readFile, [deps.paths.user], deps.adminBaseUrl),
    managed: await readSection(deps.readFile, deps.paths.managed, deps.adminBaseUrl),
  };
}
