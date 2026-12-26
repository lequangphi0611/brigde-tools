/** `unknown`: không hỏi được (không có `wsl.exe`, hết giờ, lỗi). */
export type DistroState = "running" | "stopped" | "not_installed" | "unknown";

/** Trạng thái của một distro WSL trên máy này (200). Hỏi không làm distro chạy lên. Không ném lỗi. */
export interface DistroStatus {
  stateOf(distro: string): Promise<DistroState>;
}
