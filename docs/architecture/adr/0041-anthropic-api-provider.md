# ADR-0041: Provider `anthropic-api`: `@anthropic-ai/sdk` qua LiteLLM, credential + model theo lần gọi, structured output có đường lùi

- Trạng thái: Accepted
- Ngày: 2026-12-11
- Liên quan: story 069 (`docs/features/069-anthropic-api-provider/spec.md`), epic `docs/product/epics/claude-sdk-migration.md` (11.3, 11.10 mục 2, T5), ADR-0039 (port `AiProvider`, credential theo lần gọi, bổ sung không thay), ADR-0040 (kho bí mật AI, `AiCredentialSource`), ADR-0012 (hàng đợi job retry có backoff), spike `docs/spikes/litellm-messages-api.md` (064)

## Bối cảnh
- Epic đổi provider từ Claude Agent SDK sang `@anthropic-ai/sdk` (Messages API thuần qua LiteLLM https, virtual key). Dịch là một lần gọi JSON theo schema, không tool.
- 064 chạy thật: `/v1/messages` chạy, Bearer và `x-api-key` đều chạy, `output_config.format` chạy (json strict, schema ok), JSON qua prompt cũng chạy, model không được phép với key → 403, key sai → 401.
- Model sau alias có thể không phải Anthropic; LiteLLM từng trả 400 "Unknown parameter: 'output_config'" khi chuyển tới backend khác (BerriAI/litellm#22963).
- Mỗi key có model riêng (067); key member (073) và pool (075–077) sẽ đổi credential giữa các lần gọi.
- Client có rào của 064 đã khoá: một credential tường minh, khoá origin, lọc header, không redirect, không retry, log SDK tắt, không đọc `ANTHROPIC_*`.

## Quyết định
1. Provider `AnthropicApiProvider` (`id = "anthropic-api"`) ở entry phụ `@app/ai-core/anthropic-api`; `@anthropic-ai/sdk` là peer optional + devDependency. Entry chính và `core-translate` không nạp SDK.
2. Tái dùng client có rào của 064; client dựng mới mỗi lần gọi theo credential của lần đó (không cache theo token).
3. Nới port cộng thêm (ADR-0039 mục 4): `AiCredential` thêm `model?`, `authHeader?` (`bearer` mặc định | `x-api-key`), trùng tên trường với `ResolvedAiCredential` của 067; provider bắt buộc `token`, `baseUrl` https tuyệt đối, `model`, thiếu → `credential_unsupported` trước mọi I/O mạng. `AiCallRequest` không đổi.
4. Ép JSON: structured output `output_config.format` (`json_schema`) là cách chính; 400 ở lần structured (trừ dấu hiệu hết hạn mức) → lùi đúng một lần sang JSON qua prompt (schema trong system prompt). Parse JSON nguyên văn hoặc trong một code fence; kiểm schema (zod) vẫn ở bên gọi. **Cấm** `tools`/`tool_choice` (forced `tool_choice` 400 trên model mới), không streaming.
5. `max_tokens` từ tuỳ chọn constructor (mặc định 16 384); `timeout` luôn tường minh, provider giữ hạn toàn lần gọi; `maxRetries: 0` (retry là việc của hàng đợi job).
6. Lỗi có kiểu → `AiCallFailure` với 4 lý do mới: `key_rejected` (401), `access_denied` (403), `rate_limited` (429, 402, `billing_error`/`budget_exceeded`), `unreachable` (không có HTTP response, phân loại bằng `classifyNetworkError`). Khác → `process_failed`/`bad_output`/`timeout`/`aborted` như ADR-0039. `diagnostic` chỉ chứa giá trị đã lọc (status, type, code, kind, stop); không gắn `cause`.
7. T5: request body chỉ gồm `model`, `max_tokens`, `system`, `messages` (+ `output_config` ở lần structured); token, base URL, model của credential, nội dung, system prompt không vào lỗi; provider không log.
8. Test không mạng: `fetch` giả tiêm vào client SDK thật; bộ hợp đồng `runAiProviderContract` nới cộng thêm (`credential` mặc định, `failDiagnostic`).

## Hệ quả
- 071 ánh xạ `ResolvedAiCredential` → `AiCredential` bằng gán thẳng ở composition root; thay key có hiệu lực ở lần gọi kế tiếp.
- `core-translate` sửa một chỗ: lý do mới → `process_failed` (CLI không phát ra); API công khai không đổi.
- 070 phải cho translator chạy trên `AiProvider` bất kỳ để so parity.
- Cần kiểm chứng: mã LiteLLM trả khi hết budget; `max_tokens` phù hợp với model thật (070).

## Ghi nhận khi triển khai (069)
- Đúng quyết định 1–8. Client có rào của 064 dùng lại nguyên tên (`createLiteLlmProbeClient`, `guardedFetch`); `AuthHeaderKind` của entry phụ là bí danh của `AiAuthHeader` khai ở port.
- Hạn toàn lần gọi: một `AbortController` gộp huỷ của bên gọi và đồng hồ hạn, truyền làm `signal` của SDK; lần gửi (kể cả đọc body, parse, lần lùi) đua với controller đó; SDK nhận `timeout` tường minh bằng thời gian còn lại, `maxRetries: 0`.
- Provider đọc response thô (`.asResponse()`) rồi tự parse: body 200 không phải JSON Message → `bad_output`, không phải lỗi SDK.
- `error.type` `billing_error`/`budget_exceeded` thắng mọi status (kể cả 400, 401, 403) → `rate_limited`, không lùi.
- `diagnostic`: lỗi HTTP `status=<n> [type=<đã lọc>] [code=<đã lọc>] mode=output_config|prompt`; output hỏng `stop=<đã lọc|none> json=ok|not_json|no_text mode=…` hoặc `body=not_message mode=…`; mạng `network=<kind> cause=<code|none>`; hết hạn `ms=<n>` (timeout kết nối của runtime khi hạn provider chưa nổ: `network=timeout cause=<code>`); SDK thiếu `sdk_missing`; lỗi khác: tên lớp lỗi đã lọc.
- `ClaudeCliTranslator`: bảng `AiCallFailureReason` → lý do dịch (`satisfies` đủ mọi lý do trừ `aborted`) nên lý do mới sau này lại vỡ typecheck ở đây, có chủ ý.
