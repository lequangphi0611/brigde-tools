import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const url = (rel: string): string => JSON.stringify(new URL(rel, import.meta.url).href);

// Đọc một ống FIFO không ai ghi là cách duy nhất dựng được thao tác file treo thật; Windows không có mkfifo.
it.skipIf(process.platform === "win32")("thao tác file treo không giữ lệnh lại, output vẫn ra đủ (200 D-7)", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "session-exit-"));
  try {
    const fifo = path.join(root, "treo.jsonl");
    execFileSync("mkfifo", [fifo]);
    const script = path.join(root, "run.mjs");
    await writeFile(
      script,
      `import { NodeSessionFiles } from ${url("../../contexts/session-reading/infrastructure/node-session-files.ts")};
import { exitProcess } from ${url("./exit-process.ts")};
const files = new NodeSessionFiles();
try { for await (const _ of files.read(${JSON.stringify(fifo)}, { timeoutMs: 50 })); } catch (e) { process.stdout.write(e.code); }
await exitProcess(1, () => files.hasPending());`,
    );
    const r = await new Promise<{ out: string; timedOut: boolean }>((resolve) => {
      execFile(process.execPath, ["--import", "tsx", script], { cwd: process.cwd(), timeout: 20_000, killSignal: "SIGTERM" }, (e, out) => resolve({ out, timedOut: e?.signal === "SIGTERM" }));
    });
    expect(r).toEqual({ out: "timeout", timedOut: false });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);
