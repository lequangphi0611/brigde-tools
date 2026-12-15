/** Kết quả tra một login trên GitHub công ty (104). `unavailable` mang mã lỗi (vd `network`, `timeout`, `not_authenticated`). */
export type GitHubUserLookup =
  | { readonly kind: "found"; readonly login: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "unavailable"; readonly reason: string };

/**
 * Port: tra người dùng GitHub theo login (104, ADR-0049 quyết định 6). Adapter ở `server/identity/` bọc `findUser` của
 * `GitHubGateway` theo cấu trúc (context nền tảng không import tool), có giới hạn thời gian. Không ném. Gọi ngoài transaction.
 */
export interface GitHubUserDirectory {
  find(login: string): Promise<GitHubUserLookup>;
}
