import { spawn } from "node:child_process";

// Dừng một process con và cây con của nó (006b, ADR-0020). Dùng chung cho timeout, quá tải output và huỷ bằng AbortSignal.
// Windows: `taskkill /PID <pid> /T /F`, không shell. Nơi khác: SIGKILL process con.

export interface KillablePid {
  readonly pid?: number | undefined;
  kill(signal?: NodeJS.Signals): boolean;
}

export interface KillDeps {
  readonly platform: NodeJS.Platform;
  /** Chạy một lệnh không shell, không chờ kết quả. Lỗi bị nuốt. */
  readonly spawnDetached: (command: string, args: string[]) => void;
}

const defaultDeps: KillDeps = {
  platform: process.platform,
  spawnDetached: (command, args) => {
    try {
      const p = spawn(command, args, { shell: false, windowsHide: true, stdio: "ignore" });
      p.on("error", () => {});
      p.unref();
    } catch {
      // không kill được cây: đã có child.kill dự phòng
    }
  },
};

/** Tạo hàm kill cây process; `deps` để test tiêm platform. */
export function createKillProcessTree(deps: Partial<KillDeps> = {}): (child: KillablePid) => void {
  const d = { ...defaultDeps, ...deps };
  return (child) => {
    if (d.platform === "win32" && child.pid !== undefined) {
      d.spawnDetached("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    }
    // Luôn kill process con trực tiếp: dự phòng khi taskkill lỗi, và là đường chính ngoài Windows.
    try {
      child.kill("SIGKILL");
    } catch {
      // đã thoát
    }
  };
}

export const killProcessTree = createKillProcessTree();
