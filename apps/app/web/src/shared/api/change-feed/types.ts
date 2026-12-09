/** Trạng thái luồng đẩy (052, D-7): `closed` = đang chờ nối lại sau lỗi; `unauthenticated` = 401/403, dừng tới khi có `reconnect`. */
export type FeedStatus = "connecting" | "open" | "closed" | "unauthenticated";

/** Worker → tab. */
export type FeedMessage =
  | { readonly type: "status"; readonly status: FeedStatus }
  | { readonly type: "change"; readonly topics: readonly string[] };

/** Tab → worker. */
export interface FeedCommand {
  readonly type: "reconnect" | "bye";
}
