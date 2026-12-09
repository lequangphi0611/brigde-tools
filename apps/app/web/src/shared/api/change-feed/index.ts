import type { QueryClient } from "@tanstack/react-query";
import { connectChangeFeed, type FeedConnection } from "./client.ts";
import { createFeedController } from "./controller.ts";
import { setFeedStatus } from "./feed-status.ts";

export { useFeedStatus } from "./feed-status.ts";
export { pollIntervalMs } from "./schedule.ts";
export type { FeedStatus } from "./types.ts";

let connection: FeedConnection | undefined;

/** Mở luồng đẩy một lần cho tab (052). `onSessionChanged`: chủ đề `app.session`. */
export function installChangeFeed(client: QueryClient, onSessionChanged: () => void): void {
  if (connection !== undefined) return;
  const controller = createFeedController({ client, isHidden: () => document.visibilityState === "hidden", onSessionChanged });
  connection = connectChangeFeed({
    onStatus: (status) => {
      setFeedStatus(status);
      controller.handleStatus(status);
    },
    onChange: controller.handleChange,
  });
}

/** Sau đăng nhập, đăng xuất, đổi mật khẩu: nối lại để luồng mang cookie phiên mới (D-7). */
export function reconnectChangeFeed(): void {
  connection?.reconnect();
}
