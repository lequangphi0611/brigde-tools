import { NETWORK_ENV_NAMES } from "./move-package.ts";

/** File trong `dataDir` ghi dữ liệu này tới từ gói nào, và giữ những gì lần chạy lại cần (180, ADR-0076 mục 12). */
export const RESTORE_STATE_FILE = "restore.json";
const FORMAT = 1;

interface RestoreIdentity {
  readonly packageId: string;
  readonly name: string;
  readonly port: number;
}

/** Dữ liệu đã nhận, app chưa chạy. Có thể chứa token (cấu hình Claude CLI): file 0600, rút gọn khi xong. */
export interface PendingRestore extends RestoreIdentity {
  readonly done: false;
  readonly commit: string | null;
  /** Biến mang từ `service.json` cũ (`carriedServiceEnv`). */
  readonly env: Readonly<Record<string, string>>;
  readonly droppedEnv: readonly string[];
  readonly networkEnv: readonly string[];
  /** Nội dung gốc của cấu hình Claude CLI, viết lại ở mỗi lần chạy vì `claude` có thể vừa được cài. */
  readonly claudeConfig: string | null;
  /** Có file `--settings` đã khôi phục. */
  readonly claudeSettings: boolean;
}

export type RestoreState = PendingRestore | (RestoreIdentity & { readonly done: true });

export function serializeRestoreState(state: RestoreState): string {
  const { packageId, name, port } = state;
  return JSON.stringify(state.done ? { format: FORMAT, packageId, name, port, done: true } : { format: FORMAT, ...state }, null, 2) + "\n";
}

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Thiếu, hỏng hay sai dạng → null: dữ liệu đó không được coi là của gói. */
export function parseRestoreState(text: string | null): RestoreState | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const { packageId, name, port, commit, env, droppedEnv, networkEnv, claudeConfig, claudeSettings } = r;
  if (r["format"] !== FORMAT || typeof packageId !== "string" || typeof name !== "string" || typeof port !== "number") return null;
  if (r["done"] === true) return { packageId, name, port, done: true };
  if (r["done"] !== false || (commit !== null && typeof commit !== "string")) return null;
  if (typeof env !== "object" || env === null || !Object.values(env).every((v) => typeof v === "string")) return null;
  if (!strings(droppedEnv) || !strings(networkEnv) || !networkEnv.every((n) => NETWORK_ENV_NAMES.includes(n))) return null;
  if ((claudeConfig !== null && typeof claudeConfig !== "string") || typeof claudeSettings !== "boolean") return null;
  return { packageId, name, port, done: false, commit, env: env as Record<string, string>, droppedEnv, networkEnv, claudeConfig, claudeSettings };
}
