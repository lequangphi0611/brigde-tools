import { homedir } from "node:os";
import { buildRealSessionReading } from "../../../../composition-root.ts";
import { exitProcess } from "./exit-process.ts";
import { readHookSetting } from "./hook-setting.ts";
import { runSessionScanSafely } from "./run-session-scan.ts";
import { HomeScanOutput } from "./scan-output.ts";

const reading = buildRealSessionReading();
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());

const code = await runSessionScanSafely({
  argv: process.argv.slice(2),
  platform: process.platform,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  ...reading,
  output: new HomeScanOutput(homedir()),
  hookSetting: () => readHookSetting(homedir()),
  now: () => performance.now(),
  today: () => Date.now(),
  signal: controller.signal,
});
await exitProcess(code, () => reading.files.hasPending());
