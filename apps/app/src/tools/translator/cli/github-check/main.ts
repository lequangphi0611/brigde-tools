import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createInterface, type Interface } from "node:readline";
import { buildRealGitHubGateway } from "../../../../composition-root.ts";
import { readConfigGhHost, type ConfigGhHost } from "../../../../shared/infrastructure/app-config.ts";
import { resolveDataDir } from "../../../../shared/infrastructure/data-dir.ts";
import { runGithubCheckSafely } from "./run-github-check.ts";

// 110 `--assign-probe`: đọc Enter từ stdin. Chỉ mở readline khi thật sự chờ (lệnh khác không giữ stdin), đóng khi xong.
let rl: Interface | undefined;
let closed = false;
let pending = 0;
const waiters: Array<(ok: boolean) => void> = [];
function waitForUser(): Promise<boolean> {
  if (!rl) {
    rl = createInterface({ input: process.stdin });
    rl.on("line", () => {
      const w = waiters.shift();
      if (w) w(true);
      else pending++;
    });
    rl.on("close", () => {
      closed = true;
      for (const w of waiters.splice(0)) w(false);
    });
  }
  if (pending > 0) {
    pending--;
    return Promise.resolve(true);
  }
  if (closed) return Promise.resolve(false);
  return new Promise((resolve) => waiters.push(resolve));
}

function configGhHost(): ConfigGhHost {
  let dataDir: string;
  try {
    dataDir = resolveDataDir(process.env, process.platform, homedir());
  } catch {
    return { kind: "absent" };
  }
  return readConfigGhHost(dataDir, (p) => readFileSync(p, "utf8"));
}

const code = await runGithubCheckSafely({
  argv: process.argv.slice(2),
  env: process.env,
  stdout: { write: (c) => void process.stdout.write(c) },
  stderr: { write: (c) => void process.stderr.write(c) },
  createGateway: (opts) => buildRealGitHubGateway(opts),
  configGhHost,
  waitForUser,
});
rl?.close();
process.exitCode = code;
