import { spawn } from "node:child_process";

// Dừng một process con và cây con của nó (006b, ADR-0020). Dùng chung cho timeout, quá tải output và huỷ bằng AbortSignal.
// Windows: `taskkill /PID <pid> /T /F`, không shell. Nơi khác: SIGKILL process con.

export interface KillablePid {
  readonly pid?: number | undefined;
  kill(signal?: NodeJS.Signals): boolean;
}

export interface KillDeps {
  readonly platform: NodeJS.Platform;
  /** Chạy một lệnh không shell; resolve khi xong với mã thoát (`null` nếu lỗi spawn hoặc bị signal). Không bao giờ reject. */
  readonly spawnDetached: (command: string, args: string[]) => Promise<number | null>;
}

const defaultDeps: KillDeps = {
  platform: process.platform,
  spawnDetached: (command, args) =>
    new Promise((resolve) => {
      try {
        const p = spawn(command, args, { shell: false, windowsHide: true, stdio: "ignore" });
        p.on("error", () => resolve(null));
        p.on("close", (code) => resolve(code));
      } catch {
        resolve(null);
      }
    }),
};

function killDirect(child: KillablePid): void {
  try {
    child.kill("SIGKILL");
  } catch {
    // đã thoát
  }
}

/**
 * Tạo hàm kill cây process; `deps` để test tiêm platform.
 * Windows: chỉ `child.kill` dự phòng SAU khi taskkill kết thúc với mã ≠ 0 hoặc lỗi; kill cha trước khi taskkill
 * liệt kê cây sẽ làm cháu mồ côi và sống sót.
 */
export function createKillProcessTree(deps: Partial<KillDeps> = {}): (child: KillablePid) => void {
  const d = { ...defaultDeps, ...deps };
  return (child) => {
    if (d.platform === "win32" && child.pid !== undefined) {
      void d
        .spawnDetached("taskkill", ["/PID", String(child.pid), "/T", "/F"])
        .then((code) => {
          if (code !== 0) killDirect(child);
        }, () => killDirect(child));
      return;
    }
    killDirect(child);
  };
}

export const killProcessTree = createKillProcessTree();
