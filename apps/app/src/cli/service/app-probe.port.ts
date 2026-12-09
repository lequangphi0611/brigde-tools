export type ProbeResult = "app" | "other" | "none";

/**
 * Port: hỏi cổng cục bộ có app của mình không (Host đúng ADR-0014). 029: `GET /api/health` có `app: "bridge-tools"` → `app`,
 * không thì lùi về `GET /api/status/summary` có `problems` (app trước 029) → `app`; kết nối được mà không phải app → `other`; không kết nối / quá hạn → `none`. Không ném.
 */
export interface AppProbe {
  responds(port: number, timeoutMs: number): Promise<ProbeResult>;
  /** `build.version` từ `/api/health`, thiếu thì từ `GET /api/status` (020b health check). Lỗi/thiếu trường → null. Không ném. */
  buildVersion(port: number): Promise<string | null>;
}
