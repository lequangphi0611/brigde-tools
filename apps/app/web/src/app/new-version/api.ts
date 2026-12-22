import { getJson } from "../../shared/api/get-json.ts";
import { loadWithTimeout, REQUEST_TIMEOUT_MS } from "../../shared/api/polled.ts";
import { parseServerVersion } from "./new-version-logic.ts";

/**
 * Thân `GET /api/health` (029 D-11, ADR-0026), khai báo lại phía web (web không import server). Web chỉ đọc `build.version`;
 * CLI `service` cũng đọc route này, nên đổi hình sau này phải giữ `build.version` cho cả hai (129 D-1).
 */
export interface HealthBuildDto {
  readonly ok: boolean;
  readonly app: string;
  readonly build: { readonly version: string; readonly commit: string | null };
}

/**
 * Query **bật** của Gợi ý bản mới (129 D-4): kiểm khi shell gắn, khi tab hiện lại / cửa sổ focus, và ở mọi `invalidateAll` của luồng đẩy
 * (luồng mở/nối lại sau deploy). Không có chủ đề đẩy nào trỏ tới khoá này.
 */
export const serverVersionQueryKey = ["app", "server-version"] as const;

const HEALTH_URL = "/api/health";

/** `build.version` của server. Lỗi mạng, timeout 10 giây, status khác 200, thân sai hình → ném (lần kiểm hỏng, D-1). */
export async function fetchServerVersion(signal?: AbortSignal, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<string> {
  const r = await loadWithTimeout(
    (s) =>
      getJson(HEALTH_URL, s, (json) => {
        const version = parseServerVersion(json);
        if (version === null) throw new Error("health: thiếu build.version");
        return version;
      }),
    signal,
    timeoutMs,
  );
  if (r.kind !== "ok") throw new Error("health: không tải được");
  return r.data;
}
