# ADR-0039: AI core: package `ai-core`, port `AiProvider`, provider `claude-cli`

- Trạng thái: Accepted
- Ngày: 2026-12-09
- Thay một phần: ADR-0003 (chỗ đặt runner và luật "luôn qua `runClaudeCli`"; các bảo đảm an toàn mục 1-8 của ADR-0003 giữ nguyên)

## Bối cảnh
Runner `claude -p` nằm trong `packages/core-translate`, nên mọi tool gọi model phải kéo cả gói dịch. Sắp có tool AI thứ hai (prompt-coach) và provider `agent-sdk`. Cần một chỗ chung, không biết gì về dịch.

## Quyết định
1. Package mới `@app/ai-core` ở `packages/ai-core` (private, ESM, `exports` `.` và `./testing`, dependency `zod`). Chiều phụ thuộc một chiều: `core-translate` -> `ai-core`. `ai-core` không import `apps/`, `@app/app`, `core-translate`.
2. Port `AiProvider.call(request, { signal })` theo nhu cầu của tool, không theo hình dạng Agent SDK: `request = { systemPrompt, content, outputSchema, timeoutMs?, credential? }`, kết quả `{ output: unknown, model }`. `output` là JSON đã parse, **chưa** kiểm schema: bên gọi validate (xét helper chung khi có provider thứ hai). Không streaming, không tool, không nhiều lượt.
3. Lỗi là `AiCallFailure { reason: timeout | bad_output | process_failed | aborted | credential_unsupported, hasCustomMessage, diagnostic }`. `diagnostic` chỉ để log local. Thông báo lỗi không bao giờ chứa nội dung, system prompt, token hay base URL. Thêm lý do mới khi có provider mới mà không đổi lý do cũ.
4. Credential theo lần gọi (`{ token, baseUrl? }`, hình dạng tạm, có thể nới sau): provider không hỗ trợ thì từ chối (`credential_unsupported`) trước khi tạo thư mục tạm hay spawn (fail closed). Không bỏ qua im lặng, để job của member không chạy nhầm bằng đăng nhập `claude -p` của admin.
5. Provider `claude-cli` (`ClaudeCliProvider`) bọc runner đã dời nguyên (git mv) từ `core-translate`: `runClaudeCli`, `CliRunFailure`, `cli-config`, `kill-process-tree`, `fake-claude-cli.mjs`. Mọi bảo đảm ADR-0003 giữ nguyên.
6. `core-translate` giữ đúng danh sách export cũ; nhóm CLI thành re-export từ `@app/ai-core` kèm `@deprecated` (chỉ JSDoc). `ClaudeCliTranslator(configPath)` giữ chữ ký, đọc cấu hình một lần mỗi `translate`, gọi qua `ClaudeCliProvider`; validate zod và mã `detail` ở lại adapter dịch.
7. Luật mới thay "luôn qua `runClaudeCli`": gọi model luôn qua AI core; không tự `spawn` claude ở chỗ khác; test dùng `FakeAiProvider` hoặc `fake-claude-cli.mjs`.
8. Bộ hợp đồng `runAiProviderContract` (`@app/ai-core/testing`) chạy cho mọi provider.

## Nợ biết trước
- `cli-config` còn chứa `concurrency` (hàng đợi của app) và `maxInputChars` (chia lô của dịch), không phải của provider. Tách là đổi định dạng `claude-cli.local.json` nên chưa làm; xét lại khi chọn provider theo cấu hình.
- `fake-claude-cli.mjs` còn biết định dạng `<segment>` của dịch; dời nguyên để test cũ không đổi, thêm cờ `--fake-output` cho tool mẫu.
- Tool dịch chat dùng `core-translate` ngoài repo (chép thư mục hoặc git) phải lấy kèm `ai-core`. API công khai của `core-translate` không đổi nên không phải sửa code.

## Hệ quả
- Thêm provider mới (`agent-sdk`) không phải sửa tool; tool mới gọi model không kéo gói dịch.
- Phía app vẫn import qua `core-translate`, đổi sang `@app/ai-core` ở story sau.

## Ghi chú
- (2026-12-11, 069) Provider thứ hai là `anthropic-api` (`@anthropic-ai/sdk` qua LiteLLM), không phải `agent-sdk`: xem ADR-0041 (`docs/architecture/adr/0041-anthropic-api-provider.md`). ADR-0041 bổ sung mục 3 (lý do mới) và mục 4 (`AiCredential` thêm `model?`, `authHeader?`), không thay ADR này.
