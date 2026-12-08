/**
 * Port: login `gh` của máy server, dùng gợi ý username khi thiết lập admin lần đầu (029, D-6).
 * Adapter ở composition root (bọc `GitHubGateway.checkAccess()` của translator; context nền tảng không import tool).
 */
export interface ServerGitHubLogin {
  /** Login hiện tại; `null` khi `gh` lỗi, hết giờ hay chưa đăng nhập. Không ném. Gọi ngoài transaction. */
  currentLogin(): Promise<string | null>;
}
