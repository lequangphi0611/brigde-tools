export interface PnpmCommand {
  /** `false` = chạy `npm_execpath` trực tiếp (`.exe`); `true` = chạy bằng node, `npm_execpath` đứng đầu đối số. */
  readonly viaNode: boolean;
}

/**
 * Cách chạy pnpm từ `npm_execpath` (không shell; Node ≥ 20 trên Windows không spawn được `pnpm.cmd`):
 * `.exe` (pnpm standalone) chạy thẳng; `.js/.cjs/.mjs` chạy bằng `node <path>`; còn lại (rỗng, `.cmd`, không rõ) = `null` (`not_via_pnpm`).
 */
export function pnpmCommand(execPath: string | undefined): PnpmCommand | null {
  const p = (execPath ?? "").trim().toLowerCase();
  if (p.endsWith(".exe")) return { viaNode: false };
  if (/\.(?:c|m)?js$/.test(p)) return { viaNode: true };
  return null;
}
