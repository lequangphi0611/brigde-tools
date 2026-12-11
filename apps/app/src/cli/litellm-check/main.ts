import { runLiteLlmCheckSafely } from "./run-litellm-check.ts";

const code = await runLiteLlmCheckSafely({
  argv: process.argv.slice(2),
  env: process.env,
  execArgv: process.execArgv,
  nodeVersion: process.version,
  platform: process.platform,
  stdin: process.stdin,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
});
process.exitCode = code;
process.stdin.pause();
