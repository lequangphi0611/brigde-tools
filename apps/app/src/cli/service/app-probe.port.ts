export type ProbeResult = "app" | "other" | "none";

/**
 * Port: hỏi cổng cục bộ có app của mình không (`GET http://127.0.0.1:<port>/api/status/summary`, Host đúng ADR-0014).
 * JSON có `problems` → `app`; kết nối được mà không phải app → `other`; không kết nối / quá hạn → `none`. Không ném.
 */
export interface AppProbe {
  responds(port: number, timeoutMs: number): Promise<ProbeResult>;
  /** `GET /api/status` → `build.version` (020b health check). Lỗi/thiếu trường → null. Không ném. */
  buildVersion(port: number): Promise<string | null>;
}
