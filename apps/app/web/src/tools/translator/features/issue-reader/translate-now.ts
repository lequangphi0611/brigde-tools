/** Nhãn nút Dịch ngay (N = số nội dung cần dịch). */
export const translateNowLabel = (count: number): string => `Dịch ngay (${count})`;

/** Nút chỉ hiện khi còn nội dung cần dịch (kể cả issue đã đóng và chế độ "Chỉ tiếng Việt"). */
export const showTranslateNow = (count: number): boolean => count > 0;

/** Câu báo sau khi gửi yêu cầu. */
export const translateNowDoneText = (queued: number): string =>
  queued > 0 ? `Đã đưa ${queued} nội dung vào hàng đợi dịch.` : "Không còn nội dung nào cần dịch.";

export const TRANSLATE_NOW_ERROR_TEXT = "Không gửi được yêu cầu dịch. Kiểm tra app còn đang chạy rồi thử lại.";
export const TRANSLATE_NOW_CLOSED_NOTE = "Nút “Dịch ngay” vẫn dịch được nội dung app đang lưu.";

/** Lần gửi đã xong: `baselineCount` là số nội dung cần dịch ngay sau khi tải lại dữ liệu. */
export interface TranslateNowDone {
  readonly queued: number;
  readonly baselineCount: number;
}

/** Câu "đã gửi" hiện tới khi số nội dung cần dịch đổi (vd. job lỗi làm nút hiện lại). */
export const isDoneVisible = (done: TranslateNowDone | null, count: number): boolean => done !== null && done.baselineCount === count;

// ── 116 UI-1: Notice của Dịch ngay (member) ─────────────────────────────────

/** Lý do của `409 { error: "ai_unavailable", reason }` (116, D-2): luật key chung của người bấm không cho key nào. */
export type AiUnavailableReason = "key_not_set" | "key_needs_reentry" | "shared_key_off" | "base_url_not_set" | "base_url_needs_reentry";

/** Lỗi key của job do chính người xem yêu cầu (`translateNow.requesterKeyProblem.reason`, 116 D-7). */
export type RequesterKeyProblemReason = "key_rejected" | "rate_limited" | "key_unavailable";

/** Nội dung một Notice: `keyLink` = có link "Mở trang Key AI" (`/account/ai-key`, quy ước 073 D-10). */
export interface TranslateNowNotice<R extends string> {
  readonly reason: R;
  readonly title: string;
  readonly body: string;
  readonly keyLink: boolean;
}

export const TRANSLATE_NOW_AI_KEY_LINK = "Mở trang Key AI";

const AI_UNAVAILABLE: Readonly<Record<AiUnavailableReason, Omit<TranslateNowNotice<AiUnavailableReason>, "reason">>> = {
  key_not_set: {
    title: "Chưa có key AI của bạn",
    body: "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được nên chưa dịch được. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
    keyLink: true,
  },
  key_needs_reentry: {
    title: "Cần nhập lại key AI",
    body: "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI rồi bấm Dịch ngay lại.",
    keyLink: true,
  },
  shared_key_off: {
    title: "Key chung không dùng cho Dịch ngay",
    body: "Admin đã tắt key chung của app cho Dịch ngay của thành viên, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
    keyLink: true,
  },
  base_url_not_set: {
    title: "AI chưa được cài cho app",
    body: "Admin chưa đặt địa chỉ LiteLLM của app nên chưa dịch được. Báo admin.",
    keyLink: false,
  },
  base_url_needs_reentry: {
    title: "Cài đặt AI của app cần làm lại",
    body: "Admin cần nhập lại địa chỉ LiteLLM của app nên chưa dịch được. Báo admin.",
    keyLink: false,
  },
};

const KEY_PROBLEM: Readonly<Record<RequesterKeyProblemReason, Omit<TranslateNowNotice<RequesterKeyProblemReason>, "reason">>> = {
  key_rejected: {
    title: "AI từ chối key của bạn",
    body: "Lần dịch issue này bằng key AI riêng của bạn bị từ chối: key có thể đã hết hạn, bị thu hồi hoặc không có quyền gọi model. Kiểm tra hoặc thay key ở trang Key AI rồi bấm Dịch ngay lại.",
    keyLink: true,
  },
  rate_limited: {
    title: "Key AI của bạn đang bị giới hạn",
    body: "Lần dịch issue này bằng key AI riêng của bạn không chạy được vì key đang bị giới hạn số yêu cầu hoặc đã hết hạn mức. Đợi ít phút rồi bấm Dịch ngay lại; nếu vẫn lỗi, báo admin.",
    keyLink: false,
  },
  key_unavailable: {
    title: "Không có key AI để dịch",
    body: "Lúc dịch, bạn không còn key AI riêng dùng được và key chung của app không dùng được cho Dịch ngay của bạn. Lưu key ở trang Key AI rồi bấm Dịch ngay lại, hoặc báo admin.",
    keyLink: true,
  },
};

export const isAiUnavailableReason = (reason: string): reason is AiUnavailableReason => Object.hasOwn(AI_UNAVAILABLE, reason);

export const aiUnavailableNotice = (reason: AiUnavailableReason): TranslateNowNotice<AiUnavailableReason> => ({ reason, ...AI_UNAVAILABLE[reason] });

/** Notice lỗi key của người yêu cầu; mã lạ (server mới hơn web) → `null` (không hiện). */
export function keyProblemNotice(reason: string): TranslateNowNotice<RequesterKeyProblemReason> | null {
  if (!Object.hasOwn(KEY_PROBLEM, reason)) return null;
  const r = reason as RequesterKeyProblemReason;
  return { reason: r, ...KEY_PROBLEM[r] };
}

export interface TranslateNowNoticesInput {
  readonly count: number;
  readonly pending: boolean;
  /** Lần gửi gần nhất lỗi mạng / 5xx / phản hồi hỏng (không phải 409 `ai_unavailable`). */
  readonly failed: boolean;
  /** Lý do của 409 `ai_unavailable` ở lần gửi gần nhất; `null` khi không có. */
  readonly aiReason: AiUnavailableReason | null;
  readonly keyProblem: { readonly reason: string } | null;
}

export interface TranslateNowNotices {
  /** `translate-now-error`. */
  readonly error: boolean;
  /** `translate-now-ai-notice`. */
  readonly ai: TranslateNowNotice<AiUnavailableReason> | null;
  /** `translate-now-key-problem`. */
  readonly keyProblem: TranslateNowNotice<RequesterKeyProblemReason> | null;
}

/**
 * Các Notice về Dịch ngay ở một chỗ, dưới đầu trang (116 UI-1). Ưu tiên: `translate-now-error` hoặc `translate-now-ai-notice` (loại trừ
 * nhau: 409 có `reason` không phải lỗi mạng), rồi `translate-now-key-problem`; ai-notice đang hiện thì ẩn key-problem. Đang gửi: không
 * error, không ai-notice (Notice mất khi bấm lần kế). `count = 0`: không ai-notice, không key-problem (giữ 031 AC-10/AC-14).
 */
export function translateNowNotices(input: TranslateNowNoticesInput): TranslateNowNotices {
  const error = input.failed && !input.pending;
  const ai = !input.pending && input.count > 0 && input.aiReason !== null ? aiUnavailableNotice(input.aiReason) : null;
  const keyProblem = ai === null && input.count > 0 && input.keyProblem !== null ? keyProblemNotice(input.keyProblem.reason) : null;
  return { error, ai, keyProblem };
}
