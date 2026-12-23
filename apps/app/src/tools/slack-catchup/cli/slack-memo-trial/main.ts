import { slackMemoTrialRuntime } from "../../../../composition-root.ts";
import { runSlackMemoTrialSafely } from "./run-slack-memo-trial.ts";

// Ctrl+C khi đang chạy: huỷ request Slack, lần chờ và lần gọi AI đang chạy (lúc gõ token, Ctrl+C do readHiddenLine bắt ở raw mode).
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });

const code = await runSlackMemoTrialSafely({
  argv: process.argv.slice(2),
  env: process.env,
  stdin: process.stdin,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  runtime: slackMemoTrialRuntime(),
  wait,
  now: () => performance.now(),
  clock: () => new Date(),
  signal: controller.signal,
});
process.exitCode = code;
process.stdin.pause();
