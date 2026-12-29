import { homedir } from "node:os";
import { buildRealSessionReading, sessionReviewRuntime } from "../../../../composition-root.ts";
import { CoachFolder } from "../coach-folder.ts";
import { exitProcess } from "../session-scan/exit-process.ts";
import { readHookSetting } from "../session-scan/hook-setting.ts";
import { REVIEW_FILES } from "./review-record.ts";
import { runSessionReviewSafely } from "./run-session-review.ts";

const reading = buildRealSessionReading();
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());

const code = await runSessionReviewSafely({
  argv: process.argv.slice(2),
  platform: process.platform,
  home: homedir(),
  configDir: process.env["CLAUDE_CONFIG_DIR"] || null,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  ...reading,
  folder: new CoachFolder(homedir(), REVIEW_FILES),
  hookSetting: () => readHookSetting(homedir()),
  runtime: sessionReviewRuntime(),
  now: () => performance.now(),
  today: () => Date.now(),
  signal: controller.signal,
});
await exitProcess(code, () => reading.files.hasPending());
