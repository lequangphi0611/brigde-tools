# Bounded Context: AI core (package `@app/ai-core`, `packages/ai-core`)

Generic, của nền tảng (mọi tool AI dùng). Quyết định: ADR-0039, thay một phần ADR-0003. Epic: `docs/product/epics/claude-sdk-migration.md` (mục 5.1).

Mục đích: một chỗ duy nhất để gọi model. Tool (translator qua `core-translate`, tool dịch chat, prompt-coach sau này) gửi **một lần gọi có cấu trúc** và nhận JSON, không biết provider nào chạy bên dưới.

Phụ thuộc: không import `apps/`, `@app/app`, `@app/core-translate`. `core-translate` → AI core (một chiều, chỉ qua tên package). Phía app dùng qua re-export của `core-translate` (066), import thẳng khi cần chọn provider (071).

## Model
- Không aggregate, không bảng, không event. AI core không lưu gì: credential (key, base URL) do phía app giữ (kho bí mật, 067) và truyền theo từng lần gọi.
- `AiCallRequest` (VO): `systemPrompt`, `content`, `outputSchema` (JSON Schema), `timeoutMs?`, `credential?: AiCredential`.
- `AiCallResult` (VO): `output` (JSON đã parse, chưa kiểm schema), `model` (model thực tế nếu engine báo, không thì `null`).
- `AiCallFailure`: `reason` (`timeout` | `bad_output` | `process_failed` | `aborted` | `credential_unsupported`), `hasCustomMessage`, `diagnostic` (chỉ log local).

## Invariant (mọi provider, khoá bằng bộ hợp đồng + test adapter)
- `content` là dữ liệu bên thứ ba: không bao giờ nằm trong argv/dòng lệnh, log, thông báo lỗi.
- Credential không bao giờ nằm trong log, thông báo lỗi, `String(error)`.
- Provider không hỗ trợ credential mà nhận credential → `credential_unsupported` **trước khi** gọi engine (fail closed; không chạy bằng xác thực sẵn có của máy thay cho credential được yêu cầu).
- Signal đã huỷ trước khi gọi → `aborted`, engine không chạy. Huỷ giữa chừng → `aborted`, engine (process) bị dừng.
- Mọi thất bại là `AiCallFailure` có `reason`; lỗi phân loại không chứa nội dung.
- Model không có tool, không MCP, không lưu phiên (claude-cli: cờ cố định ADR-0003; agent-sdk: bộ tuỳ chọn khoá, 069).
- Test không gọi AI thật: `FakeAiProvider` ở mức port, script giả `fake-claude-cli.mjs` ở mức process, `AgentSdkQueryFn` kịch bản cho phép thử Agent SDK.
- (064) Entry chính `@app/ai-core` không bao giờ nạp Agent SDK (đồ thị import từ `index.ts` không chạm phần agent-sdk); chỉ entry phụ `@app/ai-core/agent-sdk` import `@anthropic-ai/claude-agent-sdk`. `core-translate` không import entry phụ đó.
- (064) Credential thật chỉ được ghép với base URL do bên gọi truyền và chỉ chạy với `settingSources: []` (settings user có thể đổi `ANTHROPIC_BASE_URL`, làm key đi tới host khác). `env` của lần gọi SDK dựng từ danh sách cho phép, không thừa hưởng `ANTHROPIC_*`/`CLAUDE_*` của process cha.

## Ports
- `AiProvider.call(request: AiCallRequest, options?: { signal?: AbortSignal }): Promise<AiCallResult>`; `id` để log provider (071).
- Provider `claude-cli` (`ClaudeCliProvider`): runner `runClaudeCli` (`packages/ai-core/src/infrastructure/claude-cli/`, dời từ `core-translate` không đổi code), dựng từ `CliConfig` đã đọc; `timeoutMs` vắng → `timeoutSeconds` của cấu hình; chưa nhận credential. Cấu hình CLI (`loadCliConfig`, `checkCliConfig`, `FORBIDDEN_CLI_FLAGS`, `extractConfiguredModel`) và kiểm `--version` (`probeClaudeCliVersion`) cũng ở đây. Nợ biết trước: `concurrency` (hàng đợi app) và `maxInputChars` (chia lô của dịch) nằm trong cấu hình CLI vì không đổi định dạng file ở 066.
- Phép thử Agent SDK (064, draft): entry phụ `@app/ai-core/agent-sdk` (`probeAgentSdkCall`, `probeAgentSdkModels`, seam `AgentSdkQueryFn` tiêm vào để test). Không qua port, như `probeClaudeCliVersion`. Dùng bởi lệnh `sdk-check` (CLI nền tảng phía app). Agent SDK là peer optional + devDependency của package, không phải dependency.
- Provider `agent-sdk`: 069 (dự kiến cùng entry phụ `@app/ai-core/agent-sdk`, chốt ở ADR của 069).
- Bộ hợp đồng `runAiProviderContract` (`@app/ai-core/testing`).
