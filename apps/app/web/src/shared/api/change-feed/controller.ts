import type { InvalidateOptions, InvalidateQueryFilters, QueryKey } from "@tanstack/react-query";
import { queryKeysForTopics, rereadAfterInFlightKeys, rereadsAfterInFlight, SESSION_TOPIC } from "./topics.ts";
import type { FeedStatus } from "./types.ts";

interface InvalidatingClient {
  invalidateQueries: (filters?: InvalidateQueryFilters, options?: InvalidateOptions) => Promise<void>;
  /** Số query khớp đang tải (TanStack `isFetching`). */
  isFetching: (filters?: { queryKey?: QueryKey }) => number;
}

export interface FeedControllerDeps {
  readonly client: InvalidatingClient;
  /** Tab đang ẩn: chỉ đánh dấu cũ, tải lại khi hiện lại (`refetchOnWindowFocus`). */
  readonly isHidden: () => boolean;
  /** Đọc lại phiên + chạy lại guard nếu đổi (do `app/` cấp): chủ đề `app.session` và mọi lần tải lại chung. */
  readonly onSessionChanged: () => void;
}

/**
 * Nối tin của luồng đẩy với TanStack Query (D-8): chủ đề → `invalidateQueries` (`cancelRefetch: false`, không huỷ lần tải đang chạy;
 * query tắt không được tải lại); lần mở luồng đầu, mất luồng rồi có lại, hoặc luồng đóng/401 → tải lại mọi query đang mở.
 * Query của `rereadsAfterInFlight` (092): đang tải lúc tín hiệu tới → tải lại thêm một lần sau khi lần đó xong (không mất tín hiệu).
 */
export function createFeedController(deps: FeedControllerDeps): {
  readonly handleChange: (topics: readonly string[]) => void;
  readonly handleStatus: (status: FeedStatus) => void;
} {
  const refetchType = (): "active" | "none" => (deps.isHidden() ? "none" : "active");
  const run = (filters: InvalidateQueryFilters): Promise<void> => deps.client.invalidateQueries({ ...filters, refetchType: refetchType() }, { cancelRefetch: false });
  const invalidate = (filters: InvalidateQueryFilters): void => void run(filters);
  /**
   * Query đang tải: `invalidateQueries` chỉ trả lời bằng lần tải đang chạy (câu trả lời có thể có trước thay đổi), nên khi lần đó xong
   * (promise của `invalidateQueries` xong) tải lại thêm một lần; lần sau chắc chắn được server trả lời sau tín hiệu.
   */
  const invalidateKey = (queryKey: QueryKey): void => {
    if (!rereadsAfterInFlight(queryKey)) {
      invalidate({ queryKey });
      return;
    }
    const inFlight = deps.client.isFetching({ queryKey }) > 0;
    const done = run({ queryKey });
    if (inFlight) void done.then(() => invalidate({ queryKey }), () => invalidate({ queryKey }));
  };
  // Phiên đọc lại riêng (`onSessionChanged`: so với bản cache trước đó rồi chạy lại guard), nên bỏ khỏi lần tải lại chung.
  const notSession = (q: { queryKey: readonly unknown[] }): boolean => !(q.queryKey[0] === "app" && q.queryKey[1] === "session");
  const invalidateAll = (): void => {
    deps.onSessionChanged();
    invalidate({ predicate: (q) => notSession(q) && !rereadsAfterInFlight(q.queryKey) });
    for (const queryKey of rereadAfterInFlightKeys()) invalidateKey(queryKey);
  };

  let hadOpen = false;
  let lostPending = false;

  return {
    handleChange(topics) {
      if (topics.includes(SESSION_TOPIC)) {
        invalidateAll();
        return;
      }
      for (const queryKey of queryKeysForTopics(topics)) invalidateKey(queryKey);
    },
    handleStatus(status) {
      if (status === "open") {
        // Lần open đầu cũng bắt kịp: luồng mở sau lần tải đầu, thay đổi trong khoảng đó chưa ai báo.
        if (lostPending || !hadOpen) invalidateAll();
        hadOpen = true;
        lostPending = false;
        return;
      }
      if ((status === "closed" || status === "unauthenticated") && !lostPending) {
        lostPending = true;
        invalidateAll();
      }
    },
  };
}
