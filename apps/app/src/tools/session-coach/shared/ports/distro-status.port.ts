/** `unknown`: không hỏi được (không có `wsl.exe`, hết giờ, lỗi). */
export type DistroState = "running" | "stopped" | "not_installed" | "unknown";

/** Trạng thái của một distro WSL trên máy này (200). Hỏi không làm distro chạy lên. Không ném lỗi. */
export interface DistroStatus {
  stateOf(distro: string): Promise<DistroState>;
  /** Mọi distro đã cài (203). `null`: không hỏi được, hoặc máy không có WSL. */
  installed(): Promise<ReadonlyArray<{ readonly name: string; readonly running: boolean }> | null>;
}
