import path from "node:path";
import { runProcess, type ProcessOutcome, type RunProcess } from "./run-process.ts";

export interface PowerShellOptions {
  /** Mặc định `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`. */
  readonly executable?: string;
  /** Test: đường dẫn fake-powershell.mjs khi `executable` là node. */
  readonly prefixArgs?: readonly string[];
  readonly timeoutMs?: number;
  readonly run?: RunProcess;
}

export function defaultPowerShellPath(env: NodeJS.ProcessEnv = process.env): string {
  const root = env["SystemRoot"];
  return root ? path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
}

/** Chạy một script PowerShell qua `-EncodedCommand` (UTF-16LE base64), không shell. */
export class PowerShell {
  private readonly executable: string;
  private readonly prefixArgs: readonly string[];
  private readonly timeoutMs: number;
  private readonly run: RunProcess;

  constructor(options: PowerShellOptions = {}) {
    this.executable = options.executable ?? defaultPowerShellPath();
    this.prefixArgs = options.prefixArgs ?? [];
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.run = options.run ?? runProcess;
  }

  exec(script: string): Promise<ProcessOutcome> {
    const encoded = Buffer.from(`$ErrorActionPreference = 'Stop'\n${script}`, "utf16le").toString("base64");
    return this.run(this.executable, [...this.prefixArgs, "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], { timeoutMs: this.timeoutMs });
  }
}
