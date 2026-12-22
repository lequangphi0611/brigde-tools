import { nextBaseline } from "./new-version-logic.ts";

/** Ảnh chụp bất biến: mốc phiên bản của tab và phiên bản của lần kiểm thành công gần nhất (129 D-2, D-3). */
export interface VersionSnapshot {
  readonly baseline: string | null;
  readonly latest: string | null;
}

export interface VersionStore {
  /** Ghi một lần kiểm **thành công**. Lần kiểm hỏng không gọi hàm này (không đổi gì, D-3). */
  readonly record: (version: string) => void;
  readonly snapshot: () => VersionSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
}

/**
 * State của Gợi ý bản mới, giữ **ngoài** cache của TanStack Query (D-8): `queryClient.clear()` khi đăng xuất / đổi mật khẩu xoá cache
 * nhưng không được đặt lại mốc. `use-new-version.ts` giữ một store cấp module = một store cho mỗi lần tải trang.
 */
export function createVersionStore(): VersionStore {
  let current: VersionSnapshot = { baseline: null, latest: null };
  const listeners = new Set<() => void>();
  return {
    record(version) {
      const next = { baseline: nextBaseline(current.baseline, version), latest: version };
      if (next.baseline === current.baseline && next.latest === current.latest) return;
      current = next;
      for (const listener of [...listeners]) listener();
    },
    snapshot: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
