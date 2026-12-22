import type { Translator } from "@app/core-translate";
import type { JobKeySource, TranslationRequester } from "../domain/translation-job.ts";
import type { TranslationProviderId } from "../domain/translation-provider.ts";

/** Engine dùng cho trọn một lần chạy job (071, D-2): provider để ghi log + translator đã bọc cache. */
export interface SelectedTranslationEngine {
  readonly provider: TranslationProviderId;
  readonly translator: Translator;
  /**
   * (116, D-4) Nguồn key của lần chạy: `cli` (radio Claude CLI), `app` (key của app: luật `app`/null, hoặc key chung của luật
   * `requester`), `user` (key riêng của người yêu cầu). `null` = luật `requester` không cho key nào (translator ném `not_configured`,
   * engine không được gọi).
   */
  readonly keySource: JobKeySource | null;
}

/**
 * Port: chọn engine dịch cho một lần chạy job (071, D-2). Worker gọi `select(requester)` ngay trước `translate` của MỖI lần chạy (kể cả
 * thử lại) và giữ kết quả tới hết lần chạy: đổi provider không chạm lần chạy đang dở. Đồng bộ, ngoài transaction; đọc setting và
 * credential mỗi lần (không cache). Credential không dùng được → translator trả về ném `TranslationFailure("not_configured")`, không
 * rơi sang provider khác. Ném lỗi thường chỉ khi chính việc đọc lỗi (worker coi như `internal`).
 * (116, D-4) `requester` = người yêu cầu của job (null = job của app/poll). Radio `claude-cli` → CLI cho mọi job; radio `anthropic-api`:
 * null hoặc luật `app` → key của app (071); luật `requester` → luật key chung của người đó (tính năng `member-translate`), model theo key,
 * một credential cho trọn lần chạy, không rơi từ key riêng sang key app.
 */
export interface TranslationEngineSelector {
  select(requester: TranslationRequester | null): SelectedTranslationEngine;
}
