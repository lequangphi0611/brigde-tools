import type { Translator } from "@app/core-translate";
import type { TranslationProviderId } from "../domain/translation-provider.ts";

/** Engine dùng cho trọn một lần chạy job (071, D-2): provider để ghi log + translator đã bọc cache. */
export interface SelectedTranslationEngine {
  readonly provider: TranslationProviderId;
  readonly translator: Translator;
}

/**
 * Port: chọn engine dịch cho một lần chạy job (071, D-2). Worker gọi `select()` ngay trước `translate` của MỖI lần chạy (kể cả
 * thử lại) và giữ kết quả tới hết lần chạy: đổi provider không chạm lần chạy đang dở. Đồng bộ, ngoài transaction; đọc setting và
 * credential mỗi lần (không cache). Credential không dùng được → translator trả về ném `TranslationFailure("not_configured")`, không
 * rơi sang provider khác. Ném lỗi thường chỉ khi chính việc đọc lỗi (worker coi như `internal`).
 */
export interface TranslationEngineSelector {
  select(): SelectedTranslationEngine;
}
