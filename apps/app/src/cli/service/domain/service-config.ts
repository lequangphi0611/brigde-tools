/** `<installRoot>\service.json` (020a): không bí mật. `env` chép từ phiên lúc cài (task không thấy `$env:` của phiên). */
export interface ServiceConfig {
  readonly port: number;
  readonly nodePath: string;
  readonly taskName: string;
  readonly env: Readonly<Record<string, string>>;
  readonly installedAt: string;
}

export function serializeServiceConfig(config: ServiceConfig): string {
  return JSON.stringify(config, null, 2) + "\n";
}

/** Thiếu/hỏng/sai dạng → null (BOM được bỏ). */
export function parseServiceConfig(text: string | null): ServiceConfig | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const env = r["env"];
  if (typeof r["port"] !== "number" || !Number.isInteger(r["port"]) || r["port"] < 1 || r["port"] > 65535) return null;
  if (typeof r["nodePath"] !== "string" || r["nodePath"] === "") return null;
  if (typeof r["taskName"] !== "string" || r["taskName"] === "") return null;
  if (typeof r["installedAt"] !== "string") return null;
  if (typeof env !== "object" || env === null || Array.isArray(env)) return null;
  if (!Object.values(env).every((v) => typeof v === "string")) return null;
  return { port: r["port"], nodePath: r["nodePath"], taskName: r["taskName"], env: env as Record<string, string>, installedAt: r["installedAt"] };
}

export const MIN_PORT = 1024;
export const MAX_PORT = 65535;
export const DEFAULT_PORT = 4317;

export function isValidPort(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_PORT && n <= MAX_PORT;
}
