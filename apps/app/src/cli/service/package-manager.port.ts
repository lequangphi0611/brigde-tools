export type PackageResult = { readonly ok: true } | { readonly ok: false; readonly exitCode: number | null };

/** Port: pnpm trong một thư mục (adapter thật: `node <npm_execpath>`, không qua shell). `install` = `--frozen-lockfile`, `build` = `pnpm build`. Không ném: lỗi trả `ok: false`. */
export interface PackageManager {
  install(dir: string): Promise<PackageResult>;
  build(dir: string): Promise<PackageResult>;
}
