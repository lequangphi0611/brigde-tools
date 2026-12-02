import { homedir } from "node:os";
import { serve } from "@hono/node-server";
import { buildDeps, type Deps } from "./composition-root.ts";
import { createLifecycle } from "./lifecycle.ts";
import { createApp } from "./server/app.ts";
import { startup } from "./startup.ts";
import path from "node:path";
import { createFileLineLog } from "./shared/infrastructure/logging/file-line-log.ts";
import { createTeeLog } from "./shared/infrastructure/logging/tee-log.ts";
import { systemClock } from "./shared/ports/clock.port.ts";

const port = Number(process.env.PORT ?? 4317);
const mode = process.env.APP_ADAPTERS;

let deps: Deps;
let instanceLock: { release(): void } | undefined;
// Chỉ nhánh thật, sau khi startup ok (đã giữ khoá instance): dòng log đi cả stdout lẫn <dataDir>/logs/app.log (009 Phần B).
let log: (line: string) => void = (line) => console.log(line);
if (mode === "fake") {
  deps = buildDeps(mode);
} else {
  const started = startup({ env: process.env, platform: process.platform, homedir: homedir() });
  if (!started.ok) {
    for (const line of started.lines) console.error(line);
    process.exit(started.exitCode);
  }
  instanceLock = started.instanceLock;
  const fileLog = createFileLineLog({ dir: path.join(started.dataDir, "logs"), clock: systemClock });
  log = createTeeLog({ out: (line) => console.log(line), file: fileLog });
  deps = buildDeps(mode, { config: started.config, storage: started.storage, port, log, logFile: fileLog.filePath });
}

const app = createApp(deps);
// Fake (có `harness`) không tự kiểm môi trường khi khởi động: e2e bấm "Kiểm lại" (009).
const { environmentChecks, ...depsWithoutChecks } = deps;
const lifecycleDeps = deps.harness ? depsWithoutChecks : { ...depsWithoutChecks, environmentChecks };
const lifecycle = createLifecycle({
  deps: instanceLock ? { ...lifecycleDeps, instanceLock } : lifecycleDeps,
  log,
  closeServer: () => void server.close(),
  exit: (code) => process.exit(code),
  drain: (done) => process.stdout.write("", () => process.stderr.write("", () => done())),
});
const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, () => {
  log(`listening on http://127.0.0.1:${port} (adapters=${mode ?? "real"})`);
  lifecycle.onListening();
});
server.on("error", (e) => lifecycle.onServerError(e, port));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => lifecycle.shutdown());
