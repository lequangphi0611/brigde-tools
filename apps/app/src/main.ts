import { homedir } from "node:os";
import { serve } from "@hono/node-server";
import { wireMain } from "./main-wiring.ts";
import { createLifecycle } from "./lifecycle.ts";
import { closeHttpServer } from "./server/close-server.ts";
import { createApp } from "./server/app.ts";
import { lowercaseHostHeader } from "./server/host-header.ts";
import { startup } from "./startup.ts";
import { createFileLineLog } from "./shared/infrastructure/logging/file-line-log.ts";
import { readBuildInfo } from "./shared/infrastructure/build-info.ts";
import { systemClock } from "./shared/ports/clock.port.ts";

const port = Number(process.env.PORT ?? 4317);
const mode = process.env.APP_ADAPTERS;

const wired = wireMain({
  mode,
  port,
  startup: () => startup({ env: process.env, platform: process.platform, homedir: homedir() }),
  createFileLog: createFileLineLog,
  clock: systemClock,
  buildInfo: readBuildInfo(),
  out: (line) => console.log(line),
});
if (!wired.ok) {
  for (const line of wired.lines) console.error(line);
  process.exit(wired.exitCode);
}
const { deps, lifecycleDeps, log, bind, listenLines } = wired;
const app = createApp(deps);
const lifecycle = createLifecycle({
  deps: lifecycleDeps,
  log,
  closeServer: () => closeHttpServer(server),
  exit: (code) => process.exit(code),
  drain: (done) => process.stdout.write("", () => process.stderr.write("", () => done())),
});
const server = serve({ fetch: app.fetch, hostname: bind, port }, () => {
  for (const line of listenLines) log(line);
  lifecycle.onListening();
});
// 032: chạy trước listener của hono (đăng ký lúc tạo server) để `Host: BRIDGE-PC:4317` không bị thư viện từ chối 400.
server.prependListener("request", lowercaseHostHeader);
server.on("error", (e) => lifecycle.onServerError(e, port));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => lifecycle.shutdown());
