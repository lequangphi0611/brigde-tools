/**
 * Cổng Slack (170, ADR-0070): ACL chỉ đọc tới Slack Web API. Không có thao tác ghi: không gửi, sửa, reaction, đánh dấu đã đọc.
 * Token đi theo từng lời gọi (không giữ trong adapter). Mọi phương thức trả `SlackResult`, không ném cho lỗi của Slack hay mạng.
 * Adapter thật: `HttpSlackGateway` (chỉ composition root dựng); fake: `FakeSlackGateway` (`tools/slack-catchup/test-harness/`).
 */

declare const slackUserTokenBrand: unique symbol;
/** User token Slack (`xoxp-…`) đã kiểm dạng; chỉ `parseSlackUserToken` (domain của catchup) tạo được. */
export type SlackUserToken = string & { readonly [slackUserTokenBrand]: true };

/** `proxy`: proxy công ty từ chối đường hầm tới Slack (Node đọc `HTTPS_PROXY` khi đặt `NODE_USE_ENV_PROXY`). */
export type SlackUnreachableReason = "dns" | "refused" | "timeout" | "tls" | "reset" | "proxy" | "network";

export type SlackCallFailure =
  /** Slack trả `ok: false`; `code` đã lọc (chữ thường, số, gạch dưới, ≤ 40 ký tự; còn lại `other`). */
  | { readonly kind: "slack_error"; readonly code: string }
  /** HTTP 429 hoặc `ok: false, error: ratelimited`; `retryAfterSec` từ header `Retry-After` (vắng/sai → `null`). */
  | { readonly kind: "rate_limited"; readonly retryAfterSec: number | null }
  | { readonly kind: "http_status"; readonly status: number }
  | { readonly kind: "redirected" }
  /** Thân không phải JSON, sai dạng, hoặc quá trần. */
  | { readonly kind: "bad_response" }
  | { readonly kind: "unreachable"; readonly reason: SlackUnreachableReason };

export type SlackResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: SlackCallFailure };

export interface SlackCallOptions {
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

export interface SlackAuthInfo {
  readonly url: string | null;
  readonly teamId: string | null;
  readonly userId: string | null;
  readonly enterpriseId: string | null;
  readonly isEnterpriseInstall: boolean;
  /** Scope thật của token theo header `x-oauth-scopes`; `null` = không có header. */
  readonly scopes: readonly string[] | null;
}

export interface SlackChannel {
  readonly id: string;
  readonly name: string;
  readonly isPrivate: boolean;
  readonly isOrgShared: boolean;
  /** Chung với tổ chức khác (Slack Connect); `null` = Slack không nói, không được coi là "không". */
  readonly isExtShared: boolean | null;
}

export interface SlackMessage {
  readonly ts: string;
  readonly threadTs: string | null;
  readonly replyCount: number;
  readonly latestReply: string | null;
  readonly userId: string | null;
  readonly subtype: string | null;
  readonly text: string;
}

/** Người dùng Slack theo `users.info` (172): chỉ mã và tên hiển thị (display name, rồi real name, rồi name; rỗng → `null`). */
export interface SlackUser {
  readonly id: string;
  readonly name: string | null;
}

export interface SlackPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface SlackHistoryQuery {
  readonly channelId: string;
  /** Mốc giây epoch dạng chuỗi Slack (vd "1700000000.000000"). Không gồm hai đầu (Slack `inclusive=false`); ts của Slack có phần micro giây. */
  readonly oldest: string;
  readonly latest: string;
  readonly cursor: string | null;
  readonly limit: number;
}

export interface SlackRepliesQuery extends SlackHistoryQuery {
  readonly threadTs: string;
}

export interface SlackGateway {
  /** `auth.test` không token: Slack trả JSON (kể cả `not_authed`) → `ok`. Dùng để đo máy có gọi ra được Slack không. */
  probe(opts: SlackCallOptions): Promise<SlackResult<{ readonly reachable: true }>>;
  authTest(token: SlackUserToken, opts: SlackCallOptions): Promise<SlackResult<SlackAuthInfo>>;
  /** `users.conversations` (channel công khai và riêng tư mà người dùng ở trong), một trang. */
  listMyChannels(token: SlackUserToken, cursor: string | null, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackChannel>>>;
  /** `conversations.history`, một trang. */
  history(token: SlackUserToken, query: SlackHistoryQuery, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>>;
  /** `conversations.replies`, một trang (Slack luôn trả tin mở thread trong trang đầu). */
  replies(token: SlackUserToken, query: SlackRepliesQuery, opts: SlackCallOptions): Promise<SlackResult<SlackPage<SlackMessage>>>;
  /** `users.info` (172): tên hiển thị của một người để AI biết ai viết tin. Không đọc email hay hồ sơ khác. */
  userInfo(token: SlackUserToken, userId: string, opts: SlackCallOptions): Promise<SlackResult<SlackUser>>;
}
