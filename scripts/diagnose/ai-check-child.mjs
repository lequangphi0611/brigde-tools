// Mục `ai-check` của `pnpm diagnose` (072, D-6): spawn lệnh tsx `apps/app/src/cli/ai-check/main.ts` của repo (cần `pnpm install`),
// in lại các dòng `ai-check …` (đã an toàn: chỉ mã). Tách khỏi index.mjs để test được với spawn giả và process thật.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { AI_CHECK_TIMEOUT_MS, aiCheckCommand, aiCheckSayLines, aiCheckSpawnFailure, findTsx } from "./checks.mjs";

/**
 * Trả các dòng `{ level, detail }` cho `say("ai-check", …)` và `stderr` của lệnh con (chỉ để in với `--raw`).
 * Không thấy `tsx` → một dòng `SKIP needs_pnpm_install`, không spawn. Quá hạn → `FAIL spawn:timeout` (spawnSync kill lệnh con).
 * `shell: false`, env của process (Task Scheduler: env của task).
 */
export function runAiCheckChild({
  repo,
  execPath = process.execPath,
  env = process.env,
  exists = existsSync,
  spawn = spawnSync,
  timeoutMs = AI_CHECK_TIMEOUT_MS,
  command = aiCheckCommand(execPath, repo, join),
}) {
  if (findTsx(repo, exists, join) === undefined) return { lines: [{ level: "SKIP", detail: "needs_pnpm_install" }], stderr: "" };
  const r = spawn(command.cmd, command.args, { cwd: command.cwd, env, encoding: "utf8", windowsHide: true, shell: false, timeout: timeoutMs, killSignal: "SIGKILL" });
  if (r.error) return { lines: [{ level: "FAIL", detail: aiCheckSpawnFailure(r.error) }], stderr: r.stderr ?? "" };
  return { lines: aiCheckSayLines(r.stdout, r.status), stderr: r.stderr ?? "" };
}
