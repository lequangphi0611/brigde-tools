import fs from "node:fs";
import { hostname } from "node:os";
import path from "node:path";
import type { RestoreHost } from "../restore-host.port.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

/** App nền không nhận các biến này (ADR-0075), nên đăng nhập nhờ chúng không tính. */
const TOKEN_ENV = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];

export class MacRestoreHost implements RestoreHost {
  constructor(
    private readonly env: Readonly<Record<string, string | undefined>>,
    private readonly run: RunProcess = runProcess,
  ) {}

  findExecutable(name: string, dirs: readonly string[]): string | null {
    for (const dir of dirs) {
      const file = path.join(dir, name);
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return file;
      } catch {
        // không có ở đây
      }
    }
    return null;
  }

  async ghLoggedIn(host: string): Promise<boolean> {
    const env = Object.fromEntries(Object.entries(this.env).filter(([name]) => !TOKEN_ENV.includes(name)));
    return (await this.run("/usr/bin/env", ["gh", "auth", "status", "--hostname", host], { timeoutMs: 20_000, env })).code === 0;
  }

  hostName(): string {
    return hostname();
  }
}
