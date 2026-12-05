export type PackageResult = { readonly ok: true } | { readonly ok: false; readonly exitCode: number | null };

/**
 * Port: pnpm trong một thư mục (adapter thật: `node <npm_execpath>` hoặc chạy thẳng `pnpm.exe`, không qua shell). `install` = `--frozen-lockfile`, `build` = `pnpm build`.
 * Ghi nối stdout/stderr vào `logFile` (`<installRoot>\logs\install.log`, nằm ngoài release nên còn sau khi dọn release dở). Không ném: lỗi trả `ok: false`.
 */
export interface PackageManager {
  install(dir: string, logFile: string): Promise<PackageResult>;
  build(dir: string, logFile: string): Promise<PackageResult>;
}
