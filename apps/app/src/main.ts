import { homedir } from "node:os";
import { serve } from "@hono/node-server";
import { buildDeps, type Deps } from "./composition-root.ts";
import { createLifecycle } from "./lifecycle.ts";
import { createApp } from "./server/app.ts";
import { startup } from "./startup.ts";

const port = Number(process.env.PORT ?? 4317);
const mode = process.env.APP_ADAPTERS;

let deps: Deps;
let instanceLock: { release(): void } | undefined;
if (mode === "fake") {
  deps = buildDeps(mode);
} else {
  const started = startup({ env: process.env, platform: process.platform, homedir: homedir() });
  if (!started.ok) {
    for (const line of started.lines) console.error(line);
    process.exit(started.exitCode);
  }
  instanceLock = started.instanceLock;
  deps = buildDeps(mode, { config: started.config, storage: started.storage, port });
}

const app = createApp(deps);
// Fake (có `harness`) không tự kiểm môi trường khi khởi động: e2e bấm "Kiểm lại" (009).
const { environmentChecks, ...depsWithoutChecks } = deps;
const lifecycleDeps = deps.harness ? depsWithoutChecks : { ...depsWithoutChecks, environmentChecks };
const lifecycle = createLifecycle({
  deps: instanceLock ? { ...lifecycleDeps, instanceLock } : lifecycleDeps,
  log: (line) => console.log(line),
  closeServer: () => void server.close(),
  exit: (code) => process.exit(code),
  drain: (done) => process.stdout.write("", () => process.stderr.write("", () => done())),
});
const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, () => {
  console.log(`listening on http://127.0.0.1:${port} (adapters=${mode ?? "real"})`);
  lifecycle.onListening();
});
server.on("error", (e) => lifecycle.onServerError(e, port));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => lifecycle.shutdown());
