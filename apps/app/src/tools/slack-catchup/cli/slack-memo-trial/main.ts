import { slackMemoTrialRuntime } from "../../../../composition-root.ts";
import { abortableWait } from "../../contexts/catchup/infrastructure/abortable-wait.ts";
import { runSlackMemoTrialSafely } from "./run-slack-memo-trial.ts";

// Ctrl+C khi đang chạy: huỷ request Slack, lần chờ và lần gọi AI đang chạy (lúc gõ token, Ctrl+C do readHiddenLine bắt ở raw mode).
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());

const code = await runSlackMemoTrialSafely({
  argv: process.argv.slice(2),
  env: process.env,
  stdin: process.stdin,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  runtime: slackMemoTrialRuntime(),
  wait: abortableWait,
  now: () => performance.now(),
  clock: () => new Date(),
  signal: controller.signal,
});
process.exitCode = code;
process.stdin.pause();
