import { execFile } from "node:child_process";
import type { DistroState, DistroStatus } from "../../../shared/ports/distro-status.port.ts";

export const WSL_TIMEOUT_MS = 10_000;

/** Chạy một file thực thi với tham số cố định; `null` khi không chạy được hoặc hết giờ. */
export type RunWsl = (args: readonly string[]) => Promise<{ readonly code: number; readonly stdout: Uint8Array } | null>;

export const runWslExe: RunWsl = (args) =>
  new Promise((resolve) => {
    execFile("wsl.exe", [...args], { encoding: "buffer", timeout: WSL_TIMEOUT_MS, killSignal: "SIGKILL", windowsHide: true, env: { ...process.env, WSL_UTF8: "1" } }, (error, stdout) => {
      if (error === null) return resolve({ code: 0, stdout });
      resolve(typeof error.code === "number" ? { code: error.code, stdout } : null);
    });
  });

/** `wsl.exe` cũ in UTF-16LE không BOM và bỏ qua `WSL_UTF8`; nhận ra bằng byte 0. */
export function distroNames(stdout: Uint8Array): string[] {
  const text = new TextDecoder(stdout.includes(0) ? "utf-16le" : "utf-8").decode(stdout);
  return text.split(/\r?\n/).map((s) => s.trim()).filter((s) => s !== "");
}

/** Hỏi `wsl.exe` danh sách distro (200 AC-9). Tên distro chỉ dùng để so, không đưa vào tham số. */
export class WslDistroStatus implements DistroStatus {
  private readonly run: RunWsl;
  constructor(run: RunWsl = runWslExe) {
    this.run = run;
  }

  async installed(): Promise<ReadonlyArray<{ readonly name: string; readonly running: boolean }> | null> {
    const all = await this.run(["--list", "--quiet"]);
    if (all === null || all.code !== 0) return null;
    const running = await this.run(["--list", "--running", "--quiet"]);
    // Không distro nào chạy thì `wsl.exe` in một câu thông báo thay cho danh sách: chỉ tin tên có trong danh sách đã cài.
    const on = new Set(running === null ? [] : distroNames(running.stdout).map((n) => n.toLowerCase()));
    return distroNames(all.stdout).map((name) => ({ name, running: on.has(name.toLowerCase()) }));
  }

  async stateOf(distro: string): Promise<DistroState> {
    const has = (out: Uint8Array): boolean => distroNames(out).some((n) => n.toLowerCase() === distro.toLowerCase());
    const running = await this.run(["--list", "--running", "--quiet"]);
    if (running === null) return "unknown";
    if (running.code === 0 && has(running.stdout)) return "running";
    // Không có distro nào chạy thì mã thoát có thể khác 0 kèm một câu thông báo; hỏi danh sách đã cài để chắc.
    const installed = await this.run(["--list", "--quiet"]);
    if (installed === null || installed.code !== 0) return "unknown";
    return has(installed.stdout) ? "stopped" : "not_installed";
  }
}
