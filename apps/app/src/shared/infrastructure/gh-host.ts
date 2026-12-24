import type { SettingStore } from "../ports/setting-store.port.ts";

/** Máy chủ GitHub (`ghHost`, 181): chọn nguồn và chặn đổi máy chủ khi DB đã có dữ liệu. */

/** Máy chủ đã ghi nhận của dữ liệu trong DB. */
export const GH_HOST_SETTING_KEY = "platform.ghHost";

/** Câu chỉ lối ra khi không có máy chủ ở đâu cả; không chứa đường dẫn hay tên máy chủ. */
export const GH_HOST_UNSET_HINT = 'thêm khoá "ghHost" vào config.json trong thư mục dữ liệu, hoặc đặt biến GH_HOST';

export type GhHostSource = "env" | "config";

export interface ResolvedGhHost {
  readonly host: string;
  readonly source: GhHostSource;
  /** Biến và `config.json` cùng có nhưng khác nhau. */
  readonly mismatch: boolean;
}

export function sameGhHost(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Biến `GH_HOST` (giữ nguyên giá trị, không kiểm định dạng) thắng khoá `ghHost`; không có ở đâu → null. */
export function resolveGhHost(envValue: string | undefined, configHost: string | undefined): ResolvedGhHost | null {
  if (envValue) return { host: envValue, source: "env", mismatch: configHost !== undefined && !sameGhHost(envValue, configHost) };
  if (configHost !== undefined) return { host: configHost, source: "config", mismatch: false };
  return null;
}

export interface AcceptGhHostInput {
  readonly settings: SettingStore;
  readonly host: string;
  /** `ghHostRenamedFrom` của `config.json`: máy chủ chỉ đổi tên. */
  readonly renamedFrom?: string;
  readonly hasProjects: () => boolean;
}

/** Ghi nhận máy chủ đang dùng; false (không ghi gì) khi khác máy chủ đã ghi nhận mà DB đang có project và không phải đổi tên. */
export function acceptGhHost({ settings, host, renamedFrom, hasProjects }: AcceptGhHostInput): boolean {
  const stored = settings.get(GH_HOST_SETTING_KEY);
  if (stored !== null) {
    if (sameGhHost(stored, host)) return true;
    const renamed = renamedFrom !== undefined && sameGhHost(renamedFrom, stored);
    if (!renamed && hasProjects()) return false;
  }
  settings.set(GH_HOST_SETTING_KEY, host.trim());
  return true;
}
