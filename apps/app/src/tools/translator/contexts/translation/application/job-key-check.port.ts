import type { TranslationRequester } from "../domain/translation-job.ts";

/**
 * (116, D-2) Lý do luật key của người yêu cầu không cho key nào lúc bấm Dịch ngay. Khai lại ở Translation (context không import
 * Kho bí mật AI); cùng giá trị với lý do thất bại của `UserAiCredentialSource.resolveForUser`.
 */
export type JobKeyProblem = "key_not_set" | "key_needs_reentry" | "shared_key_off" | "base_url_not_set" | "base_url_needs_reentry";

export type JobKeyCheckResult = { readonly ok: true } | { readonly ok: false; readonly reason: JobKeyProblem };

/**
 * Port (116, D-2): kiểm lúc bấm Dịch ngay xem job của người yêu cầu (luật `requester`) có key để chạy không. Composition root cài:
 * radio `claude-cli` → ok (không kiểm key); radio `anthropic-api` → `resolveForUser(userId, "member-translate")`. Đồng bộ, đọc mỗi lần
 * (không cache), không log. Chỉ gọi cho luật `requester` khi có nội dung để xếp.
 */
export interface JobKeyCheck {
  check(requester: TranslationRequester): JobKeyCheckResult;
}
