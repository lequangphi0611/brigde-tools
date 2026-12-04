import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PowerShell } from "../powershell.ts";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fake-powershell.mjs");
const KEYS = ["FAKE_PS_RECORD", "FAKE_PS_STDOUT", "FAKE_PS_STDERR", "FAKE_PS_EXIT", "FAKE_PS_MODE"] as const;

/** PowerShell thật của adapter nhưng executable = node + fake-powershell.mjs; `env` đặt vào process.env cho tới `dispose`. */
export function fakePowerShell(env: Partial<Record<(typeof KEYS)[number], string>> = {}, timeoutMs = 10_000) {
  const dir = mkdtempSync(path.join(tmpdir(), "fake-ps-"));
  const record = path.join(dir, "record.jsonl");
  for (const k of KEYS) delete process.env[k];
  process.env["FAKE_PS_RECORD"] = record;
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
  return {
    powershell: new PowerShell({ executable: process.execPath, prefixArgs: [FAKE], timeoutMs }),
    calls: (): Array<{ argv: string[]; script: string }> =>
      existsSync(record)
        ? readFileSync(record, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { argv: string[]; script: string })
        : [],
    dispose: () => {
      for (const k of KEYS) delete process.env[k];
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
