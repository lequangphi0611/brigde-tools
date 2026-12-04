import http from "node:http";
import type { AppProbe, ProbeResult } from "../app-probe.port.ts";

/** `GET http://127.0.0.1:<port>/api/status/summary`; JSON object có `problems` → app của mình. Không ném. */
export class HttpAppProbe implements AppProbe {
  responds(port: number, timeoutMs: number): Promise<ProbeResult> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (r: ProbeResult) => {
        if (done) return;
        done = true;
        resolve(r);
      };
      const req = http.get({ host: "127.0.0.1", port, path: "/api/status/summary", headers: { Host: `127.0.0.1:${port}` }, timeout: timeoutMs }, (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > 1_000_000) {
            req.destroy();
            finish("other");
          } else chunks.push(c);
        });
        res.on("end", () => {
          try {
            const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            finish(typeof body === "object" && body !== null && "problems" in body ? "app" : "other");
          } catch {
            finish("other");
          }
        });
        res.on("error", () => finish("other"));
      });
      req.on("timeout", () => {
        req.destroy();
        finish("none");
      });
      req.on("error", () => finish("none"));
    });
  }
}
