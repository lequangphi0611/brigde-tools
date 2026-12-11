import { homedir } from "node:os";
import { runAiCheckSafely } from "./run-ai-check.ts";

// Nối runAiCheck với process (072, D-6). Không đọc stdin, không tham số bắt buộc.
const code = await runAiCheckSafely({
  argv: process.argv.slice(2),
  env: process.env,
  platform: process.platform,
  homedir: homedir(),
  execArgv: process.execArgv,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
});
process.exitCode = code;
