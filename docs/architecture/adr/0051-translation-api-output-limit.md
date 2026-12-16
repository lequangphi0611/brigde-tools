# ADR-0051: Trần output token và hạn thời gian của job dịch qua API; lỗi `output_too_large` không thử lại

- Trạng thái: Proposed (2026-12-16, story 121)
- Ngày: 2026-12-16
- Liên quan: story 121 (spec `docs/features/121-translator-output-token-limit/spec.md`), ADR-0039 (port `AiProvider`), ADR-0041 (provider `anthropic-api`, `max_tokens` cố định 16 384), ADR-0042 (provider dịch cấp app chọn theo từng lần chạy job), ADR-0012 (hàng đợi dịch, thử lại)

## Bối cảnh
- Job dịch qua API (071) dựng `AnthropicApiProvider` với `max_tokens` = 16 384 (mặc định của ai-core) và hạn = `timeoutSeconds` của cấu hình Claude CLI (300 giây mặc định). Lô dịch lớn (tới `maxInputChars` 30 000 ký tự) chạm `max_tokens`: provider ném `AiCallFailure("bad_output")` (`diagnostic` `stop=max_tokens`), job thử lại 3 lần cùng kết quả (tốn trọn trần token mỗi lần) rồi `failed` với nhãn "kết quả dịch không hợp lệ". User nâng tạm lên 32 768 thì chạy.
- `packages/ai-core` dùng chung với worklog-assistant: adapter AI soạn nháp trả nguyên `AiCallFailure.reason` cho các lý do không gộp (`draftAiReasonOf`). `packages/core-translate` dùng chung với một tool dịch chat khác.
- Cấu hình Claude CLI (`claude-cli.local.json`) là của provider CLI; `<dataDir>/config.json` là cấu hình app, hiện đọc một lần lúc khởi động.

## Các lựa chọn
1. Nâng `DEFAULT_MAX_OUTPUT_TOKENS` của ai-core lên 32 768. Loại: đổi cả `translate-parity` và bất kỳ provider nào không truyền tường minh; không có lỗi riêng, không có hạn đi kèm.
2. Thêm lý do `output_too_large` vào `AiCallFailureReason`. Loại: lọt sang worklog qua `draftAiReasonOf` (đổi hành vi worklog, roadmap cấm).
3. **Chọn:** trần + hạn của job dịch qua API thành khối `translator` trong `config.json`; ai-core giữ `bad_output` và thêm cờ `outputLimitReached`; `core-translate` map cờ sang lý do dịch mới `output_too_large`; job coi là lỗi hẳn.

## Quyết định
- `<dataDir>/config.json` có khối tuỳ chọn `translator { maxOutputTokens (1024–64000, mặc định 32768), timeoutSeconds (10–1800, mặc định 900) }`, chỉ áp cho job dịch khi provider là `anthropic-api`. Kiểm lúc khởi động (`config_invalid field=translator.<khoá>`), đọc lại mỗi lần chạy job qua API (không restart); sai lúc chạy → `TranslationFailure("not_configured")`, job chờ, không dùng mặc định im lặng. Job qua API thôi dùng `timeoutSeconds` của cấu hình CLI; `maxInputChars` vẫn từ cấu hình CLI.
- `AiCallResult` thêm `usage?: { outputTokens }`; `AiCallFailure` thêm `outputLimitReached: boolean` (mặc định `false`), `anthropic-api` đặt `true` khi `stop_reason = max_tokens`. `AiCallFailureReason` không đổi.
- `TranslationFailureReason` và `JobErrorCode` thêm `output_too_large`; `retryDecision` → `failed` ngay (như `input_too_large`); `statusProblems` không tính là `engine_failed`. `TranslationResult` thêm `outputTokens?` (lớn nhất trong các lần gọi con); dòng `[translate] OK` thêm `outTokens=<n>`.
- Provider `claude-cli`, worklog-assistant không đổi. `translate-parity` giữ `--max-tokens` (mặc định 16384), nhưng mẫu chạm trần giờ có mã `translate:output_too_large` trong `report.json` (trước là `translate:bad_output`) vì dùng chung `AiTranslator`; `calls[].result` vẫn `bad_output`, `stopMaxTokens` không đổi.

## Hệ quả
- Tốt: lỗi chạm trần không tốn quota thử lại; admin thấy khoá cần tăng; con số thật trên log để chốt trần và quyết hướng `maxInputChars` sau.
- Xấu: `TranslationFailureReason` là union công khai của `core-translate`; tool dịch chat dùng chung phải xử lý giá trị mới khi nâng phiên bản. Hai khoá "hạn thời gian" (CLI và API) cùng tồn tại; câu hướng dẫn của `timeout` phải nêu cả hai vì `job.last_error` không ghi provider.
- Rủi ro: model của key có giới hạn output thấp hơn trần đặt → gateway 400 → `process_failed` (không phải `output_too_large`); LiteLLM có thể không trả `usage` (khi đó `outTokens=` vắng). Cần kiểm chứng ở spec 121.
