import http from "node:http";
import type { AppProbe, ProbeResult } from "../app-probe.port.ts";

type Fetched = { readonly kind: "json"; readonly body: unknown } | { readonly kind: "other" } | { readonly kind: "none" };

const MAX_BYTES = 1_000_000;

/** `GET http://127.0.0.1:<port><path>` với Host đúng (ADR-0014). Kết nối không được / quá hạn → `none`; trả lời không phải JSON → `other`. Không ném. */
function getJson(port: number, path: string, timeoutMs: number): Promise<Fetched> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: Fetched) => {
      if (done) return;
      done = true;
      resolve(r);
    };
    const req = http.get({ host: "127.0.0.1", port, path, headers: { Host: `127.0.0.1:${port}` }, timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_BYTES) {
          req.destroy();
          finish({ kind: "other" });
        } else chunks.push(c);
      });
      res.on("end", () => {
        try {
          finish({ kind: "json", body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        } catch {
          finish({ kind: "other" });
        }
      });
      res.on("error", () => finish({ kind: "other" }));
    });
    req.on("timeout", () => {
      req.destroy();
      finish({ kind: "none" });
    });
    req.on("error", () => finish({ kind: "none" }));
  });
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Dò app qua HTTP (029, D-11). `GET /api/health` (công khai) có `app === "bridge-tools"` → app của mình; app trước 029 không
 * có route đó (hoặc không có `app`) nên lùi về `GET /api/status/summary` có `problems`. `buildVersion` đọc `build.version`
 * từ `/api/health`, thiếu thì lùi về `/api/status` (rollback về bản trước 029).
 */
export class HttpAppProbe implements AppProbe {
  async responds(port: number, timeoutMs: number): Promise<ProbeResult> {
    const health = await getJson(port, "/api/health", timeoutMs);
    if (health.kind === "none") return "none";
    if (health.kind === "json" && isObject(health.body) && health.body["app"] === "bridge-tools") return "app";
    const summary = await getJson(port, "/api/status/summary", timeoutMs);
    if (summary.kind === "none") return "none";
    return summary.kind === "json" && isObject(summary.body) && "problems" in summary.body ? "app" : "other";
  }

  async buildVersion(port: number): Promise<string | null> {
    for (const path of ["/api/health", "/api/status"]) {
      const res = await getJson(port, path, 3_000);
      if (res.kind !== "json" || !isObject(res.body)) continue;
      const build = res.body["build"];
      const version = isObject(build) ? build["version"] : undefined;
      if (typeof version === "string" && version !== "") return version;
    }
    return null;
  }
}
