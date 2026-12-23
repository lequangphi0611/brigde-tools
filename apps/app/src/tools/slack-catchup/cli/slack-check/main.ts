import { buildRealSlackGateway } from "../../../../composition-root.ts";
import { runSlackCheckSafely } from "./run-slack-check.ts";

// Ctrl+C khi đang đọc: huỷ request và lần chờ đang chạy (lúc gõ token, Ctrl+C do readHiddenLine bắt ở raw mode).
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

const code = await runSlackCheckSafely({
  argv: process.argv.slice(2),
  env: process.env,
  stdin: process.stdin,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  createGateway: buildRealSlackGateway,
  wait,
  now: () => performance.now(),
  signal: controller.signal,
});
process.exitCode = code;
process.stdin.pause();
