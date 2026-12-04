import type { PackageManager, PackageResult } from "../package-manager.port.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

export interface PnpmPackageManagerOptions {
  readonly nodePath: string;
  /** `npm_execpath` (đường dẫn pnpm.cjs); Node ≥ 20 trên Windows không spawn được `pnpm.cmd` khi không shell. */
  readonly pnpmPath: string;
  readonly run?: RunProcess;
  readonly timeoutMs?: number;
}

/** pnpm trong một thư mục: `node <npm_execpath> install --frozen-lockfile` / `build`. Không ném. */
export class PnpmPackageManager implements PackageManager {
  private readonly run: RunProcess;
  constructor(private readonly options: PnpmPackageManagerOptions) {
    this.run = options.run ?? runProcess;
  }

  install(dir: string): Promise<PackageResult> {
    return this.exec(dir, ["install", "--frozen-lockfile"]);
  }

  build(dir: string): Promise<PackageResult> {
    return this.exec(dir, ["build"]);
  }

  private async exec(dir: string, args: readonly string[]): Promise<PackageResult> {
    const outcome = await this.run(this.options.nodePath, [this.options.pnpmPath, ...args], { cwd: dir, timeoutMs: this.options.timeoutMs ?? 15 * 60_000 });
    return outcome.code === 0 ? { ok: true } : { ok: false, exitCode: outcome.code };
  }
}
