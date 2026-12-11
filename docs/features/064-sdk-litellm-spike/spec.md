# 064 — Spike Messages API ↔ LiteLLM: lệnh `litellm-check`

- Trạng thái: done
- Tool: platform (hạ tầng AI, spike M0 của epic claude-sdk-migration)
- Context: **AI core** (`@app/ai-core`: entry phụ mới `@app/ai-core/anthropic-api` chứa phép thử gọi LiteLLM bằng `@anthropic-ai/sdk`, chưa phải provider) + **CLI nền tảng** phía app (`apps/app/src/cli/litellm-check/`, cùng hàng `cli/service`, `cli/user`). Không đụng context nào của translator, không bảng, không migration, không event
- Cần UI: **không**

> **Nguồn:** `docs/product/epics/claude-sdk-migration.md`: Nhật ký 2026-12-10 (đổi provider sang `@anthropic-ai/sdk`, replan R1–R7), 6.1 (D13, D16–D18), 6.2 (G2', G4, G17, G18; G3 hết hiệu lực), 11.2 (dòng 064, "Điểm dừng sau 064", "Xong khi"), 11.10 mục 2 (ADR provider `anthropic-api` để 069). Slug thư mục giữ `sdk-litellm-spike` để khỏi gãy link: "SDK" ở đây là `@anthropic-ai/sdk`. Cỡ M.

## User story
Là admin sắp bật provider "API (LiteLLM)" cho app, tôi muốn một lệnh chẩn đoán chạy ở terminal trên laptop công ty, gọi LiteLLM (https) bằng virtual key của tôi qua chính `@anthropic-ai/sdk` mà provider sau này dùng, và chỉ in mã + số đếm, để biết trước khi viết code sản phẩm: Node có tới được LiteLLM không (TLS/CA/proxy, G18), header xác thực nào được chấp nhận (G2'), có `/v1/messages` và model Claude không (G4), structured output có qua LiteLLM không hay phải ép JSON qua prompt (G17) — rồi quyết định đi tiếp hay dừng epic.

## Hiện trạng (dữ kiện, đọc repo và gói npm ngày 2026-12-10)
- `@app/ai-core` (066): port `AiProvider`, provider `claude-cli`, `FakeAiProvider`; `package.json` chỉ phụ thuộc `zod ^4.1.0`; `exports` có `"."` và `"./testing"`. Test kiến trúc `packages/ai-core/src/architecture.test.ts`: không import `apps/`/`core-translate`; chỉ `infrastructure/claude-cli/` được import `node:child_process`. `apps/app` chưa phụ thuộc `@app/ai-core`.
- Lockfile hiện **không** có `@anthropic-ai/*` (commit `fd1e837` đã gỡ Agent SDK và peer của nó). Bản WIP đã revert (`25416b5`, `e5f582d`, `706536a`) có ý tưởng dùng lại được: đọc argv/env/hỏi ẩn, kiểm base URL https, băm URL 8 hex, lọc tên model `claude-*`, dòng kết quả, khung phán quyết.
- Mẫu lệnh chẩn đoán: `github-check` (`apps/app/src/tools/translator/cli/github-check/`): `main.ts` mỏng + `run-*.ts` thuần theo deps, exit 2 = đầu vào sai, exit 1 = lỗi, lỗi bất ngờ → `internal`. CLI nền tảng `cli/service/main.ts` tự lắp adapter thật (không qua `composition-root.ts`). `scripts/diagnose/` là Node thuần, không nạp được gói npm.
- `@anthropic-ai/sdk` (npm `latest` = **1.19.0**, phát hành 2026-12-09; cũng là bản có trong lockfile trước `fd1e837`, D18). Gói JS thuần, không `install`/`postinstall`; dependencies `standardwebhooks`, `json-schema-to-ts`, `@opentelemetry/api`; peer `zod ^3.25 || ^4` (optional); có export `./package.json`. Đọc trực tiếp `client.d.ts`, `client.js`, `core/error.d.ts`, `resources/messages/messages.d.ts`, `resources/models.d.ts` của bản 1.19.0 (không đoán):
  - `ClientOptions`: `baseURL` (vắng → `ANTHROPIC_BASE_URL` → `https://api.anthropic.com`), `apiKey`, `authToken`, `timeout` (ms; mặc định 10 phút), `maxRetries` (mặc định 2; lỗi kết nối và 5xx được retry), `fetch?: (input, init) => Promise<Response>` (**tiêm được**), `fetchOptions` (`RequestInit` thêm), `defaultHeaders` (đặt `null` để xoá một header), `logLevel` (`'off'|'error'|'warn'|'info'|'debug'`, vắng → `ANTHROPIC_LOG`), `logger`, `openTelemetry` (`false` tắt span).
  - **Cả `apiKey` lẫn `authToken` đều gửi `Authorization: Bearer <key>`** (`apiKeyAuth()` và `bearerAuth()` trong `client.js`); bản 1.19.0 không còn tự gửi `x-api-key`. `validateHeaders` chấp nhận request nếu đã có header `x-api-key` hoặc `authorization`. Hệ quả: kiểu `x-api-key` chỉ thử được bằng header tường minh (`defaultHeaders: { authorization: null, "x-api-key": key }`), và epic 6.2 ghi "`x-api-key` (SDK `apiKey`)" không còn đúng với bản này.
  - Truyền đúng một credential tường minh thì SDK **không** đọc `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` và không chạy chuỗi credential mặc định (profile trên đĩa, workload identity). Không truyền credential nào → chuỗi mặc định đọc file cấu hình trên đĩa. Hai credential cùng lúc → `TypeError`.
  - Constructor **luôn** đọc `ANTHROPIC_CUSTOM_HEADERS` (mỗi dòng `Tên: giá trị`, gộp vào `defaultHeaders`) bất kể credential.
  - Header cố định SDK tự gửi: `anthropic-version: 2026-10-21`, `User-Agent: Anthropic/JS 1.19.0`, `X-Stainless-*` (nền tảng, phiên bản runtime, số lần retry, timeout).
  - URL = `baseURL` + `/v1/messages` (hoặc `/v1/models`): base URL **không** được kèm `/v1`.
  - Lỗi có kiểu: `APIError` (`status`, `headers`, `type` = `error.type` của body nếu có, thuộc `ErrorType` = `invalid_request_error | authentication_error | billing_error | permission_error | not_found_error | rate_limit_error | timeout_error | api_error | overloaded_error | …`, `errorCode` = `error.details.error_code` nếu có, `apiMessage`, `requestID`); lớp con theo mã: `BadRequestError` 400, `AuthenticationError` 401, `PaymentRequiredError` 402, `PermissionDeniedError` 403, `NotFoundError` 404, `RateLimitError` 429, `InternalServerError` ≥500 (…`OverloadedError`). Lỗi của `fetch` → `APIConnectionError` với `cause` = lỗi gốc (Node: `TypeError("fetch failed")` có `cause.code` như `ENOTFOUND`, `SELF_SIGNED_CERT_IN_CHAIN`); hết giờ → `APIConnectionTimeoutError`; huỷ → `APIUserAbortError`. **`message` của lỗi chứa host** (`Connection to <host> failed…`, `Request to <host> timed out`) và `apiMessage` là văn bản của server → không bao giờ in.
  - `messages.create` nhận `output_config?: { format?: { type: "json_schema", schema } | null, effort? }`; `Message` có `content[]`, `model`, `stop_reason` (`end_turn | max_tokens | stop_sequence | tool_use | pause_turn | refusal | model_context_window_exceeded`), `usage`. `models.list()` gọi `GET /v1/models`, trả trang `ModelInfo` (`id`, …). `APIPromise.withResponse()` cho cả `Response` (đọc header).
- Lời orchestrator (D18): trên model mới, forced `tool_choice` (`any`/`tool`) trả 400 → phép thử không gửi `tools`/`tool_choice`.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** 064 là phép thử, không phải provider (069). Ranh giới: 064 trả lời G18 (ở terminal), G2', `/v1/messages`, G4, G17, hai lỗi rẻ; 069 lo 429/hết budget, huỷ, retry, ánh xạ sang `AiCallFailure` (unit test); 072 lo G18 dưới Task Scheduler.
2. **Phát hiện khi đọc SDK: `apiKey` không còn là `x-api-key`.** Epic và roadmap viết "`x-api-key` (SDK `apiKey`) hoặc `Authorization: Bearer` (SDK `authToken`)". Ở 1.19.0 cả hai đều là Bearer. Spike vì vậy thử hai **kiểu header** (`bearer`, `x-api-key`), không thử hai tuỳ chọn SDK. Hệ quả cho 067/069: nếu LiteLLM chỉ nhận `x-api-key`, provider phải đặt header tường minh và xoá `authorization`. Ghi vào "Hệ quả cho 067/069" của file spike; epic nên sửa câu ở G2' (orchestrator quyết, ngoài phạm vi analyst).
3. **Luật "gọi model luôn qua AI core" (`CLAUDE.md`).** Mọi lần gọi SDK nằm trong `@app/ai-core` (entry phụ `./anthropic-api`, chỗ đã chốt cho provider 069), như tiền lệ `probeClaudeCliVersion` (phép thử riêng, không qua port). Phía app chỉ đọc đầu vào, điều phối, in dòng.
4. **Dùng chính SDK hay `fetch` thuần?** Chọn SDK (D-1). Đánh đổi:

| | (a) `@anthropic-ai/sdk` với `fetch` tiêm được (**đề xuất**) | (b) `fetch` thuần |
|---|---|---|
| Bằng chứng cho 069 | Kiểm luôn hành vi SDK qua LiteLLM: header `anthropic-version: 2026-10-21`, cách ghép URL, tuần tự hoá `output_config`, lớp lỗi có kiểu, timeout | Chỉ chứng minh LiteLLM; 069 có thể vấp header/đường dẫn SDK tự thêm |
| Kiểm soát request | Phải khoá lại vài mặc định của SDK (đọc `ANTHROPIC_CUSTOM_HEADERS`, `ANTHROPIC_LOG`, retry, redirect) — chính những điều 069 cũng phải khoá, nên làm sớm là có lợi | Toàn quyền |
| Dependency | Vào lockfile từ 064 (gói JS ~vài MB, không binary, không script cài) | Không thêm |
| Test | Unit test chạy SDK thật trên `fetch` giả (`Response` của Node), không mạng; khoá luôn hiểu biết về SDK (vd `apiKey` → Bearer) | Đơn giản hơn |
5. **Lỗi mạng che mọi thứ khác.** Nếu Node không tới được LiteLLM (CA nội bộ, proxy), mọi bước sau đều fail cùng một kiểu. Kế hoạch chạy (D-4) đặt bước rẻ không tốn token (`/v1/models`) lên trước và dừng sớm khi không có HTTP response nào, in gợi ý cấu hình thay vì 6 dòng lỗi giống nhau.
6. **Phân biệt "không có `/v1/messages`" với "model sai".** Cả hai có thể là 404. Phán quyết `messages=fail` (điểm dừng epic) chỉ khi mọi kiểu header nhận 404/405 **không** kèm `error.type` dạng Anthropic, trong khi `/v1/models` đã tới server; 404 có `type=not_found_error` hoặc 400 → coi là model sai (`unknown`, chạy lại với model khác). Cách LiteLLM báo model không tồn tại: Cần kiểm chứng.
7. **Không in gì nhận dạng được hệ nội bộ.** Base URL là host nội bộ, tên model có thể là alias nội bộ, văn bản lỗi của LiteLLM có thể nhắc key/host. Chỉ in: mã HTTP, `type`/`errorCode` đã lọc theo mẫu, mã lỗi Node (`ENOTFOUND`…), số đếm, ms, tên model khớp mẫu `claude-*`, băm 8 hex của URL.
8. **Cỡ M, sát trần.** Phần mới so với WIP: probe trên SDK + `fetch` giả, phân loại lỗi mạng + gợi ý, hai cách ép JSON. Đường cắt nếu vượt: bỏ `x-litellm-version` (AC-6) và dòng `cheap kind=bad_url` (AC-9 nửa sau); không tách story (một lần user chạy tay).
9. **PowerShell lưu lịch sử lệnh** (PSReadLine): `$env:X = "sk-…"` có thể nằm lại trên đĩa. Mặc định lệnh tự hỏi key không hiện ký tự; biến môi trường là đường cho chạy không tương tác. Không nhận key/base URL qua argv.
10. **Không e2e.** Lệnh CLI không có UI; mọi AC khoá bằng unit/test kiến trúc. Lần chạy thật trên Windows là việc tay (AC-17), không chặn merge.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Chỗ đặt và dependency
- **Lệnh**: `pnpm -s litellm-check` (script gốc `tsx apps/app/src/cli/litellm-check/main.ts`), thư mục `apps/app/src/cli/litellm-check/`: `main.ts` mỏng (lắp `fetch` thật, stdin/stdout, env) + `run-litellm-check.ts` thuần theo deps + `litellm-check-input.ts`, `litellm-check-verdict.ts`, `litellm-check-line.ts`. Không vào `scripts/diagnose` (không nạp được gói npm); 072 quyết định đưa phần nào vào `diagnose --scheduler`.
- **Gọi SDK**: `packages/ai-core/src/infrastructure/anthropic-api/` (mới), export qua entry phụ **`@app/ai-core/anthropic-api`** (`"./anthropic-api": "./src/anthropic-api.ts"`). Entry `"."` không import gì từ thư mục này. 069 đặt provider `anthropic-api` vào cùng entry (chốt ở ADR của 069).
- **Dependency**:
  - `packages/ai-core/package.json`: `peerDependencies` `"@anthropic-ai/sdk": "^1.19.0"` + `peerDependenciesMeta` `{ optional: true }`; `devDependencies` `"@anthropic-ai/sdk": "1.19.0"`. Không ở `dependencies`.
  - `apps/app/package.json`: `dependencies` `"@app/ai-core": "workspace:*"` và `"@anthropic-ai/sdk": "1.19.0"` (ghim đúng; SDK phát hành vài ngày một bản).
  - `packages/core-translate/package.json`: không đổi.

### D-2. Đầu vào
- **Base URL**: `LITELLM_CHECK_BASE_URL`; vắng + stdin TTY → hỏi (hiện ký tự); vắng + không TTY → `FAIL base_url_unset` exit 2. Kiểm như 067 sẽ kiểm: URL tuyệt đối, scheme `https:`, không `user:pass@`, không query, không fragment; sai → `FAIL base_url_invalid` exit 2 (không in giá trị). Path khác rỗng được phép (LiteLLM có thể nằm dưới path con); path kết thúc bằng `/v1` → dòng `env` có `basePath=v1` và một dòng `hint code=base_url_v1_suffix` (SDK tự thêm `/v1/...`), không dừng.
- **Key (virtual key admin)**: `LITELLM_CHECK_TOKEN`; vắng + TTY → hỏi **không hiện ký tự** (raw mode, Enter kết thúc, Backspace xoá, Ctrl+C → exit 130); vắng + không TTY, rỗng hoặc chỉ khoảng trắng → `FAIL token_unset` exit 2. Không cờ argv nhận key, không đọc file.
- **Model**: `--model <id>` hoặc `LITELLM_CHECK_MODEL` (tên model không phải bí mật, nhưng có thể là alias nội bộ: chỉ in nếu khớp mẫu Claude, D-5); vắng + TTY → hỏi (hiện ký tự, "bỏ trống để chỉ liệt kê model"); vắng/bỏ trống → **chế độ chỉ liệt kê**: chạy bước `models` và `cheap`, các bước `call`/`structured` in `SKIP reason=model_unset`. Giá trị phải khớp `^[A-Za-z0-9._:/@-]{1,128}$` và không chứa `://`, sai → `usage` exit 2.
- Cờ: `--model <id>`, `--timeout <giây 5-300>` (mỗi request, mặc định 60), `--help`. Mọi cờ khác (kể cả `--token`, `--key`, `--base-url`) → USAGE ra stderr, `FAIL usage` exit 2.
- Không đọc `ANTHROPIC_*` của shell làm đầu vào; dòng `env` chỉ báo **tên** biến `ANTHROPIC_*` đang có trong process.

### D-3. Phép thử trong `@app/ai-core/anthropic-api`
- `createLiteLlmProbeClient({ baseUrl, token, authHeader, timeoutMs, fetch? })` (nội bộ entry, test được): dựng `Anthropic` với `baseURL` = base URL admin nhập, **đúng một** credential tường minh `authToken: token` (chặn SDK đọc env và chuỗi credential mặc định), `maxRetries: 0`, `timeout: timeoutMs`, `logLevel: "off"`, `logger` câm, `openTelemetry: false`, `fetchOptions: { redirect: "manual" }`; `authHeader = "x-api-key"` → `defaultHeaders: { authorization: null, "x-api-key": token }`. `fetch` vắng → `globalThis.fetch`. Bọc `fetch` truyền cho SDK để: (1) bỏ mọi header có tên lấy từ `ANTHROPIC_CUSTOM_HEADERS`, (2) kiểm request chỉ đi tới origin của base URL (khác → ném trước khi gửi). Cơ chế cụ thể do implementer chọn, hành vi khoá bằng AC-4.
- `probeLiteLlmModels(client)` → `{ outcome: "ok", total, claudeIds, otherCount, litellmVersion } | { outcome: "http", status, type, errorCode } | { outcome: "network", kind, cause }`. Dùng `client.models.list().withResponse()` (chỉ trang đầu; LiteLLM có thể không có `has_more`: Cần kiểm chứng), đọc header `x-litellm-version` (Cần kiểm chứng tên header). Body không có mảng `data` các phần tử có `id` chuỗi → `outcome: "http", status, type: null, errorCode: "bad_output"`.
- `probeLiteLlmMessages(client, { model, mode })` với `mode` = `plain` | `output_config` | `prompt`:
  - Prompt là **hằng số** của module, không chứa dữ liệu công ty: `plain` = một câu yêu cầu trả lời đúng một từ, `max_tokens: 16`; `output_config` = `output_config: { format: { type: "json_schema", schema: PROBE_SCHEMA } }`, `max_tokens: 64`; `prompt` = cùng yêu cầu nhưng schema mô tả bằng lời trong `system` ("chỉ trả một object JSON, không văn bản, không code fence"), không `output_config`, `max_tokens: 64`. `PROBE_SCHEMA` = object một khoá `answer` kiểu string `enum ["ok"]`, `required`, `additionalProperties: false`; kiểm bằng zod.
  - Request body **không bao giờ** có `tools`, `tool_choice`, `stream: true`, `thinking`.
  - Trả `{ outcome: "ok", ms, status, model, stopReason, inputTokens, outputTokens, textBlocks, json? }` với `json` (mode `output_config`/`prompt`) = `strict` (JSON.parse nguyên văn bản đã trim) | `fenced` (parse được sau khi bỏ một code fence ```json) | `not_json`, cộng `schema` = `ok` | `mismatch`; hoặc `{ outcome: "http", status, type, errorCode, ms }` hoặc `{ outcome: "network", kind, cause, ms }`. `ok` của mode structured nghĩa là HTTP 200; đạt G17 khi `json=strict` và `schema=ok` (`fenced` ghi nhận cho 069, không tính là đạt với `output_config`).
  - `stopReason` chỉ nhận giá trị trong enum `StopReason` của SDK, khác → `other`. `model` (của response) và `type` qua bộ lọc D-5; `errorCode` chỉ giữ nếu khớp `^[a-z0-9_]{1,64}$`, khác → `other`.
- `classifyNetworkError(error)` (thuần): đi chuỗi `cause` tối đa 5 tầng, chỉ đọc thuộc tính `code` kiểu chuỗi và tên lớp lỗi của SDK. Bảng:

| `kind` | Mã nguồn (Node/undici, lớp SDK) | Gợi ý in ra (`hint code=<kind>`) |
|---|---|---|
| `tls_untrusted` | `SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, `UNABLE_TO_GET_ISSUER_CERT`, `DEPTH_ZERO_SELF_SIGNED_CERT` | CA nội bộ: đặt `NODE_EXTRA_CA_CERTS=<file .pem của CA công ty>`, hoặc bật kho chứng chỉ hệ thống của Node (`--use-system-ca` qua `NODE_OPTIONS`; Cần kiểm chứng trên Node của máy) |
| `tls_hostname` | `ERR_TLS_CERT_ALTNAME_INVALID` | Host trong base URL không khớp chứng chỉ: dùng đúng tên miền của chứng chỉ |
| `tls_expired` | `CERT_HAS_EXPIRED`, `CERT_NOT_YET_VALID` | Chứng chỉ hết hạn/chưa hiệu lực: kiểm đồng hồ máy, báo bên vận hành LiteLLM |
| `dns` | `ENOTFOUND`, `EAI_AGAIN` | Không phân giải được host: kiểm tên host, VPN |
| `refused` | `ECONNREFUSED` | Không có dịch vụ ở cổng đó: kiểm cổng, VPN |
| `reset` | `ECONNRESET`, `UND_ERR_SOCKET` | Kết nối bị cắt: có thể proxy công ty chặn; xem `proxy` |
| `timeout` | `ETIMEDOUT`, `UND_ERR_CONNECT_TIMEOUT`, `APIConnectionTimeoutError` | Có thể phải đi qua proxy: đặt `HTTPS_PROXY` + `NODE_USE_ENV_PROXY=1` (fetch của Node không tự dùng biến proxy; Cần kiểm chứng trên Node của máy), hoặc `NO_PROXY` nếu host nội bộ không đi proxy |
| `network` | khác (có `code` khớp `^[A-Z][A-Z0-9_]{1,40}$` thì in `cause=<code>`, không thì `cause=other`) | Gợi ý chung: xem các biến trên |

- Lệnh in mỗi `kind` gặp được **một lần** dạng `hint`, văn bản cố định trong code (chỉ tên biến, không giá trị).

### D-4. Kế hoạch chạy (thứ tự cố định, tuần tự)

| # | Dòng | Request | Header | Token | Trả lời |
|---|---|---|---|---|---|
| 1 | `env` | không | – | – | Node, phiên bản SDK (đọc `@anthropic-ai/sdk/package.json`), nền tảng, `base=https hash=<8 hex> basePath=none\|v1\|other`, `model=<lọc>\|unset`, tên biến TLS/proxy đang đặt (`NODE_EXTRA_CA_CERTS`, `HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY`, `NODE_USE_ENV_PROXY`, `NODE_USE_SYSTEM_CA`, `systemCa=yes\|no` theo `NODE_OPTIONS`/`execArgv` có `--use-system-ca`), `anthropicEnv=<tên ANTHROPIC_* có trong process>\|none` |
| 2 | `models auth=bearer` | `GET /v1/models` | Bearer | thật | G18, G4, header Bearer ở route rẻ, phiên bản LiteLLM |
| 3 | `models auth=x-api-key` | `GET /v1/models` | `x-api-key` | thật | header `x-api-key` ở route rẻ |
| – | (dừng sớm) | | | | Nếu dòng 2 và 3 đều `network`: in `hint`, các dòng 4–9 in `SKIP reason=network`, tới RESULT |
| 4 | `call auth=bearer` | `POST /v1/messages` `plain` | Bearer | thật | G2', `/v1/messages`, G4 (model trả về) |
| 5 | `call auth=x-api-key` | `POST /v1/messages` `plain` | `x-api-key` | thật | G2' |
| 6 | `structured mode=output_config` | `POST /v1/messages` | kiểu đầu tiên OK ở 4–5 (ưu tiên Bearer) | thật | G17 |
| 7 | `structured mode=prompt` | `POST /v1/messages` | như 6 | thật | dự phòng G17 (cách chính của 069 nếu 6 fail) |
| 8 | `cheap kind=fake_token` | `POST /v1/messages` `plain` | kiểu như 6 (không có thì Bearer) | giả | lỗi rẻ: 401 thật trông thế nào; LiteLLM có kiểm key không |
| 9 | `cheap kind=bad_url` | `POST /v1/messages` `plain` tới `https://litellm-check.invalid` | Bearer | giả | lỗi rẻ: URL sai ra `kind` nào |
| 10 | `RESULT` | – | – | – | phán quyết (D-6) |

- Token giả: hằng số `litellm-check-invalid-token`. Base URL hỏng: `https://litellm-check.invalid` (TLD `.invalid`, RFC 2606, không bao giờ phân giải). Key thật **không bao giờ** đi tới URL này.
- Không có model (chế độ chỉ liệt kê): 4–7 `SKIP reason=model_unset`; 8–9 vẫn chạy (model dùng hằng số `claude-litellm-check`, request bị từ chối trước khi tới model).
- Không kiểu header nào OK ở 4–5: 6–7 `SKIP reason=no_working_auth`.
- Mỗi request tối đa `--timeout`; tổng số request tốn token ≤ 4, `max_tokens` ≤ 64.

### D-5. Định dạng dòng
- Mỗi dòng: `litellm-check <bước> <OK|FAIL|WARN|INFO|SKIP> key=value …`; giá trị chỉ là mã, enum, số, phiên bản, tên biến, băm. Dòng cuối luôn là `litellm-check RESULT …`, trừ khi dừng ở đầu vào (`litellm-check FAIL <mã>` là dòng cuối).
- Mẫu id Claude được in tên: `^(anthropic/)?claude-[a-z0-9][a-z0-9.\-]{0,62}(@[a-z0-9.\-]{1,32})?$`. Tên khác chỉ đếm (`other=<n>`); model admin nhập hoặc model trả về không khớp → in `custom`.
- `type`: chỉ giá trị trong `ErrorType` của SDK, khác → `other`; vắng → không in.
- Băm base URL: 8 hex đầu của sha256 của URL đã chuẩn hoá (`new URL(x).href` bỏ `/` cuối) — so khớp với cấu hình 067 sau này mà không in giá trị (G16).
- Mẫu (số minh hoạ):
```
litellm-check env        INFO node=v24.9.0 sdk=1.19.0 platform=win32 base=https hash=1a2b3c4d basePath=none model=claude-sonnet-4-5 tlsEnv=NODE_EXTRA_CA_CERTS proxyEnv=HTTPS_PROXY,NO_PROXY systemCa=no anthropicEnv=none
litellm-check models     OK   auth=bearer status=200 total=9 claude=3 names=claude-haiku-4-5,claude-opus-4-1,claude-sonnet-4-5 other=6 litellm=1.77.3 ms=180
litellm-check models     FAIL auth=x-api-key status=401 type=authentication_error ms=95
litellm-check call       OK   auth=bearer status=200 model=claude-sonnet-4-5 stop=end_turn in=18 out=2 blocks=1 ms=1400
litellm-check call       FAIL auth=x-api-key status=401 type=authentication_error ms=90
litellm-check structured FAIL mode=output_config auth=bearer status=400 type=invalid_request_error ms=120
litellm-check structured OK   mode=prompt auth=bearer status=200 json=strict schema=ok stop=end_turn in=60 out=7 ms=1600
litellm-check cheap      OK   kind=fake_token status=401 type=authentication_error ms=80
litellm-check cheap      OK   kind=bad_url network=dns cause=ENOTFOUND ms=30
litellm-check RESULT     g18=pass g2=pass auth=bearer messages=pass g4=pass g17=fallback structured=prompt authEnforced=yes decision=continue
```
- Lỗi mạng: `litellm-check models FAIL auth=bearer network=tls_untrusted cause=SELF_SIGNED_CERT_IN_CHAIN ms=40` rồi `litellm-check hint code=tls_untrusted <văn bản cố định>`.

### D-6. Phán quyết (hàm thuần `decideLiteLlmCheck`)
- **g18** `pass` nếu ít nhất một request tới base URL admin nhập nhận HTTP response (mã bất kỳ); `fail` nếu mọi request tới base URL đó là `network`; kèm `network=<kind>` đầu tiên khi `fail`.
- **g2** `pass` nếu dòng 4 hoặc 5 `status=200`; `auth=` = `bearer`, `x-api-key`, `bearer,x-api-key` hoặc `none`. `fail` nếu cả 4 và 5 là 401/403 và dòng 8 cũng 401/403 (LiteLLM kiểm key, nhưng từ chối key admin theo cả hai cách). Còn lại `unknown` (kể cả chế độ chỉ liệt kê: dùng dòng 2–3 để in `modelsAuth=` như thông tin).
- **messages** `pass` nếu dòng 4 hoặc 5 `status=200`; `fail` nếu g18 `pass` và cả 4, 5 đều 404/405 **không có** `type`; còn lại `unknown`.
- **g4** `pass` nếu có dòng `call OK` với model trả về khớp mẫu Claude, **hoặc** dòng `models OK` có `claude ≥ 1`; `fail` nếu có dòng `models OK` với `claude=0` và không dòng `call` nào OK; còn lại `unknown`.
- **g17** `pass` nếu dòng 6 `status=200 json=strict schema=ok`; `fallback` nếu 6 không đạt và 7 `json=strict|fenced schema=ok`; `fail` nếu cả hai không đạt; `skipped` nếu 6–7 SKIP. `structured=` = `output_config` | `prompt` | `none`.
- **authEnforced** `yes` nếu dòng 8 là 401/403; `no` nếu dòng 8 `status=200` (WARN: LiteLLM không kiểm key — báo bên vận hành, không đổi decision); `unknown` khác.
- **decision** (ưu tiên theo thứ tự): `stop` nếu g4 `fail` hoặc messages `fail` (điểm dừng epic 11.2); `fix_network` nếu g18 `fail`; `ask_litellm_ops` nếu g2 `fail`; `incomplete` nếu g2, messages hoặc g4 `unknown`, hoặc g17 `skipped`; `continue` khi g18, g2, messages, g4 đều `pass` và g17 ∈ {`pass`, `fallback`, `fail`} (g17 `fail` vẫn đi tiếp: epic chốt JSON qua prompt + zod, 069 phải xử lý; kèm WARN).
- Exit: `0` chỉ khi `continue`; `1` mọi phán quyết khác hoặc lỗi chạy; `2` đầu vào sai; `130` huỷ khi đang hỏi. Phán quyết là gợi ý; quyết định cuối ghi trong file spike và Nhật ký epic.

### D-7. File spike và docs
- File mới **`docs/spikes/litellm-messages-api.md`** (tên trung tính): chuẩn bị (`pnpm install`, Node), lệnh chạy PowerShell (không gõ key vào dòng lệnh; dùng lời nhắc ẩn), bảng đọc từng dòng, **bảng để user điền** (một hàng mỗi dòng output, cột "Kết quả gõ lại"), bảng `kind` → gợi ý (bản chép D-3), bảng phán quyết → hành động (bản chép D-6 + điểm dừng epic 11.2), ô "Quyết định: đi tiếp / dừng / hỏi vận hành LiteLLM / sửa mạng — ngày, người", mục "Hệ quả cho 067/068/069/072": kiểu header (067), structured output hay JSON qua prompt (069), danh sách model `claude-*` (068), biến CA/proxy cần đặt (072, hướng dẫn vận hành).
- `docs/spikes/diagnose.md`: mục ngắn "Kiểm Messages API ↔ LiteLLM (`litellm-check`)" trỏ tới file trên. `apps/app/src/CLAUDE.md`: thêm `cli/litellm-check/` vào cây và luật import. `docs/domain/bounded-contexts/ai-core.md`: thêm đường dẫn thật của thư mục `anthropic-api` khi đã có. `docs/operations/README.md` không đổi (lệnh không chạy nền).

## Acceptance criteria

Không e2e (lệnh CLI, không UI). "`fetch` giả" = hàm tiêm vào client SDK, trả `Response` của Node hoặc ném lỗi dạng undici (`TypeError("fetch failed", { cause })`); không test nào gọi mạng thật hay model thật.

```gherkin
Scenario: AC-1 Thiếu hoặc sai đầu vào thì dừng trước mọi request
  Given stdin không phải TTY
  When chạy litellm-check thiếu LITELLM_CHECK_TOKEN (hoặc rỗng/chỉ khoảng trắng)
  Then dòng cuối là "litellm-check FAIL token_unset", exit 2
  And thiếu LITELLM_CHECK_BASE_URL thì "litellm-check FAIL base_url_unset", exit 2
  And LITELLM_CHECK_BASE_URL là "http://…", có "user:pass@", có query, có fragment hoặc không phải URL tuyệt đối thì "litellm-check FAIL base_url_invalid", exit 2
  And output không chứa giá trị đã nhập
  And fetch giả không nhận request nào

Scenario: AC-2 Key không bao giờ qua argv, hỏi không hiện ký tự khi chạy tay
  Given argv có "--token x", "--key x", "--base-url x", "--model" không kèm giá trị, "--model a://b", "--timeout 4" hoặc một cờ lạ
  Then USAGE ra stderr, dòng cuối "litellm-check FAIL usage", exit 2
  Given stdin là TTY và LITELLM_CHECK_TOKEN vắng
  When người dùng gõ key rồi Enter
  Then không ký tự nào của key xuất hiện trên stdout/stderr (chỉ dòng nhắc cố định)
  And Ctrl+C khi đang hỏi thì exit 130, không request nào được gửi
  And "--help" in USAGE ra stdout, exit 0

Scenario: AC-3 Gói SDK không nạp được
  Given nạp "@anthropic-ai/sdk" thất bại (loader tiêm vào ném lỗi)
  When chạy litellm-check với đầu vào hợp lệ
  Then dòng "litellm-check env" vẫn in với sdk=missing
  And dòng cuối "litellm-check FAIL sdk_not_installed", exit 1, không stack trace, không thông báo lỗi gốc

Scenario: AC-4 Request đúng kiểu header, không lấy gì từ env của máy
  Given process có ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL (một host khác), ANTHROPIC_CUSTOM_HEADERS "X-Leak: abc", ANTHROPIC_LOG "debug" giả
  And fetch giả ghi lại mọi request
  When litellm-check chạy đủ kế hoạch
  Then mọi request mang key thật có origin bằng origin của base URL admin nhập, path bắt đầu bằng path của base URL rồi "/v1/"
  And request auth=bearer có đúng "Authorization: Bearer <key>" và không có "x-api-key"
  And request auth=x-api-key có đúng "x-api-key: <key>" và không có "Authorization"
  And không request nào chứa giá trị của ANTHROPIC_API_KEY/ANTHROPIC_AUTH_TOKEN giả, không request nào tới host của ANTHROPIC_BASE_URL giả, không request nào có header "X-Leak"
  And SDK không ghi gì ra stdout/stderr (ANTHROPIC_LOG bị bỏ qua)
  And mỗi bước gửi đúng một request (maxRetries 0: fetch giả trả 500 hoặc ném lỗi mạng thì không có request lặp)
  And fetch giả trả 302 thì không có request thứ hai theo Location, dòng ghi status=302

Scenario: AC-5 Nội dung request cố định, không tool
  Given fetch giả ghi lại body của mọi POST /v1/messages
  Then body không có khoá tools, tool_choice, thinking, và không có stream=true
  And max_tokens ≤ 64; model đúng bằng model admin nhập (riêng bước cheap trong chế độ chỉ liệt kê: hằng số claude-litellm-check)
  And messages và system đúng bằng các hằng số prompt của module (không chứa gì từ env, argv hay dữ liệu khác)
  And chỉ bước structured mode=output_config có output_config.format { type: "json_schema", schema: PROBE_SCHEMA }

Scenario: AC-6 G4 và header ở route rẻ: danh sách model
  Given fetch giả trả 200 cho GET /v1/models khi auth=bearer với data id claude-sonnet-4-5, anthropic/claude-haiku-4-5, gpt-x, noi-bo-alias và header x-litellm-version "1.77.3"
  And trả 401 body { error: { type: "authentication_error", message: "<chứa key và host>" } } khi auth=x-api-key
  When litellm-check chạy
  Then có dòng "litellm-check models OK auth=bearer status=200 total=4 claude=2 names=anthropic/claude-haiku-4-5,claude-sonnet-4-5 other=2 litellm=1.77.3" kèm ms
  And có dòng "litellm-check models FAIL auth=x-api-key status=401 type=authentication_error" kèm ms
  And không in "gpt-x", "noi-bo-alias", key hay host
  And body không có mảng data gồm id chuỗi thì "status=200 code=bad_output"; header phiên bản vắng hoặc không khớp semver thì litellm=unknown

Scenario: AC-7 G2' và /v1/messages: thử cả hai kiểu header
  Given fetch giả trả 200 Message hợp lệ (model "claude-sonnet-4-5", stop_reason "end_turn", một text block "CONTENT-CANARY") cho auth=bearer và 401 cho auth=x-api-key
  When litellm-check chạy với --model claude-sonnet-4-5
  Then có dòng "litellm-check call OK auth=bearer status=200 model=claude-sonnet-4-5 stop=end_turn" kèm in, out, blocks, ms
  And có dòng "litellm-check call FAIL auth=x-api-key status=401 type=authentication_error" kèm ms
  And RESULT có "g2=pass auth=bearer messages=pass g4=pass"
  And khi cả hai 200 thì "auth=bearer,x-api-key"; khi chỉ x-api-key 200 thì các bước 6–8 dùng x-api-key
  And output không chứa "CONTENT-CANARY"

Scenario: AC-8 G17: structured output rồi dự phòng JSON qua prompt
  Given bước call auth=bearer OK
  When fetch giả trả cho mode=output_config lần lượt: 200 với text '{"answer":"ok"}'; 400 type invalid_request_error; 200 với text không phải JSON; 200 với '{"answer":"x"}'
  Then dòng structured mode=output_config lần lượt: OK json=strict schema=ok; FAIL status=400 type=invalid_request_error; WARN json=not_json; WARN json=strict schema=mismatch
  And mode=prompt với text bọc trong code fence ```json thì "json=fenced schema=ok"
  And g17 = pass khi output_config đạt; fallback khi output_config không đạt và prompt đạt; fail khi cả hai không đạt; structured= ghi cách đạt đầu tiên
  And stop_reason ngoài enum của SDK in stop=other; refusal và max_tokens in nguyên tên

Scenario: AC-9 Lỗi rẻ: token giả và URL sai
  Given fetch giả trả 401 cho request mang token giả "litellm-check-invalid-token"
  Then có dòng "litellm-check cheap OK kind=fake_token status=401" và RESULT có authEnforced=yes
  And fetch giả trả 200 cho token giả thì dòng là WARN và authEnforced=no, decision không đổi vì điều này
  Given request tới "https://litellm-check.invalid" bị fetch giả ném lỗi cause.code "ENOTFOUND"
  Then có dòng "litellm-check cheap OK kind=bad_url network=dns cause=ENOTFOUND"
  And request tới litellm-check.invalid chỉ mang token giả, không bao giờ mang key thật

Scenario: AC-10 G18: phân loại lỗi mạng và gợi ý, dừng sớm
  Given fetch giả ném lỗi với cause.code lần lượt SELF_SIGNED_CERT_IN_CHAIN, ERR_TLS_CERT_ALTNAME_INVALID, CERT_HAS_EXPIRED, ECONNREFUSED, ECONNRESET, ETIMEDOUT, một mã lạ "EWEIRD", một mã không khớp mẫu, và lỗi hết giờ của SDK
  Then network lần lượt là tls_untrusted, tls_hostname, tls_expired, refused, reset, timeout, network (cause=EWEIRD), network (cause=other), timeout
  And cause lồng tới tầng thứ 3 vẫn được tìm thấy
  And mỗi kind gặp được in đúng một dòng "litellm-check hint code=<kind> …" chỉ chứa tên biến môi trường cố định (vd NODE_EXTRA_CA_CERTS, HTTPS_PROXY, NODE_USE_ENV_PROXY)
  And khi cả hai dòng models là network thì các bước 4–9 in "SKIP reason=network", không request nào thêm được gửi, RESULT có "g18=fail network=<kind> decision=fix_network", exit 1

Scenario: AC-11 Dòng env chỉ in tên và băm
  Given base URL "https://litellm.noibo.example/proxy/v1", process có NODE_EXTRA_CA_CERTS, HTTPS_PROXY, NODE_OPTIONS "--use-system-ca", ANTHROPIC_LOG
  When litellm-check chạy
  Then dòng env có base=https, hash=<8 hex của URL chuẩn hoá>, basePath=v1, tlsEnv chứa NODE_EXTRA_CA_CERTS, proxyEnv chứa HTTPS_PROXY, systemCa=yes, anthropicEnv=ANTHROPIC_LOG
  And có dòng "litellm-check hint code=base_url_v1_suffix"
  And dòng env không chứa giá trị của biến nào, không chứa "litellm.noibo.example" hay "/proxy"
  And model không khớp mẫu Claude in model=custom; vắng in model=unset

Scenario: AC-12 Chế độ chỉ liệt kê model
  Given không có --model, LITELLM_CHECK_MODEL vắng và stdin không phải TTY (hoặc TTY và người dùng bỏ trống)
  When litellm-check chạy
  Then các bước call và structured in "SKIP reason=model_unset", không POST /v1/messages nào mang key thật
  And bước models và cheap vẫn chạy
  And RESULT có "decision=incomplete", exit 1

Scenario: AC-13 Phán quyết và exit code
  Given các tổ hợp kết quả bước 2–9 (bảng test theo D-6)
  Then RESULT in g18, g2, auth, messages, g4, g17, structured, authEnforced, decision đúng bảng D-6
  And decision=stop khi g4 fail hoặc messages fail (cả 4 và 5 là 404 không có type trong khi models tới server)
  And 404 có type=not_found_error hoặc 400 ở bước call thì messages=unknown, không phải fail
  And exit 0 chỉ khi decision=continue; còn lại exit 1

Scenario: AC-14 Không lộ key, URL, host, nội dung
  Given key "sk-admin-SECRET-123", base URL "https://litellm.noibo.example"
  And fetch giả trả text block "CONTENT-CANARY", body lỗi có message chứa key và host, header lạ chứa key; và ném lỗi mạng có message chứa host
  When litellm-check chạy
  Then stdout + stderr không chứa "sk-admin-SECRET-123", "litellm.noibo.example", "CONTENT-CANARY"
  And lỗi bất ngờ trong lúc chạy chỉ in "litellm-check FAIL internal", exit 1

Scenario: AC-15 Dependency SDK không vào core-translate và entry chính của ai-core
  Given repo sau 064
  Then chỉ file trong packages/ai-core/src/infrastructure/anthropic-api/ import "@anthropic-ai/sdk" (test kiến trúc ai-core; thêm tạm import vào file khác thì đỏ)
  And đồ thị import tĩnh từ packages/ai-core/src/index.ts không chạm infrastructure/anthropic-api/
  And packages/core-translate không phụ thuộc và không import "@anthropic-ai/sdk" hay "@app/ai-core/anthropic-api"
  And packages/ai-core/package.json có SDK ở peerDependencies (optional) + devDependencies, không ở dependencies; apps/app/package.json ghim "1.19.0"
  And "pnpm install --frozen-lockfile", "pnpm typecheck", "pnpm test" xanh và không test nào cần mạng

Scenario: AC-16 Luật import của CLI litellm-check phía app
  Given mọi file .ts không phải test trong apps/app/src/cli/litellm-check/
  Then chỉ import node built-in, "@app/ai-core/anthropic-api" và file cùng thư mục
  And không import tools/, contexts/, server/, shared/, test-harness/, composition-root.ts, và không import trực tiếp "@anthropic-ai/sdk"

Scenario: AC-17 (thủ công, không chặn merge) Chạy thật trên laptop Windows công ty
  Given pnpm install trên laptop, virtual key admin, base URL LiteLLM, model admin chọn
  When user chạy "pnpm -s litellm-check" ở terminal
  Then user gõ lại các dòng output vào docs/spikes/litellm-messages-api.md, orchestrator ghi quyết định đi tiếp/dừng vào Nhật ký epic theo D-6
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/cli/litellm-check/litellm-check-input.test.ts`, `run-litellm-check.test.ts` |
| AC-2 | unit + process | `litellm-check-input.test.ts` (hỏi ẩn với stdin/TTY giả), `apps/app/src/cli/litellm-check/litellm-check.process.test.ts` (usage, token_unset; không request) |
| AC-3 | unit | `packages/ai-core/src/infrastructure/anthropic-api/litellm-probe.test.ts` (loader ném lỗi), `run-litellm-check.test.ts` |
| AC-4 | unit | `packages/ai-core/src/infrastructure/anthropic-api/litellm-probe-client.test.ts` (SDK thật + `fetch` giả, `vi.stubEnv`) |
| AC-5 | unit | `litellm-probe.test.ts` |
| AC-6 | unit | `litellm-probe.test.ts`, `run-litellm-check.test.ts` |
| AC-7 | unit | `litellm-probe.test.ts`, `run-litellm-check.test.ts` |
| AC-8 | unit | `litellm-probe.test.ts`, `litellm-check-verdict.test.ts` |
| AC-9 | unit | `run-litellm-check.test.ts` |
| AC-10 | unit | `packages/ai-core/src/infrastructure/anthropic-api/network-error.test.ts`, `run-litellm-check.test.ts` |
| AC-11 | unit | `run-litellm-check.test.ts`, `litellm-check-line.test.ts` |
| AC-12 | unit | `run-litellm-check.test.ts` |
| AC-13 | unit | `litellm-check-verdict.test.ts` |
| AC-14 | unit | `run-litellm-check.test.ts`, `litellm-probe.test.ts` |
| AC-15 | test kiến trúc + lệnh | `packages/ai-core/src/architecture.test.ts`, `packages/core-translate/src/architecture.test.ts`, `pnpm verify` |
| AC-16 | test kiến trúc | `apps/app/src/architecture.test.ts` (luật mới cho `cli/litellm-check/`) |
| AC-17 | thủ công | `docs/spikes/litellm-messages-api.md` |

## Tác động domain
- Thuật ngữ (→ `ubiquitous-language.md`, đã sửa dạng draft): **Gateway LLM (LiteLLM)** (base URL truyền qua `baseURL` của client, không qua `ANTHROPIC_BASE_URL`), **Virtual key**, **Kiểu header xác thực** (`bearer` | `x-api-key`), **Kiểm Messages API ↔ LiteLLM** (`litellm-check`, `probeLiteLlm*`), **Cách ép JSON** (`output_config` | `prompt`), **Lỗi mạng phân loại** (`NetworkFailureKind`). Bỏ "Kiểm Agent SDK ↔ gateway" và "Phép thử mồi".
- Aggregate / invariant / event: không aggregate, không event, không bảng. Invariant mới của AI core (đã ghi `bounded-contexts/ai-core.md`): entry `@app/ai-core` không nạp `@anthropic-ai/sdk`; chỉ entry phụ `@app/ai-core/anthropic-api` chạm SDK; client SDK luôn dựng với đúng một credential tường minh + base URL tường minh, không đọc credential/base URL/header từ env hay file của máy; request body không có `tools`/`tool_choice`.
- Port: không đổi `AiProvider`. Seam kỹ thuật: `fetch` tiêm vào client SDK (069 dùng lại).
- ADR: **không** ở 064. Chỗ đặt (entry phụ + peer optional) đã chốt ở replan; ADR "Provider `anthropic-api`" của 069 (epic 11.10 mục 2) chính thức hoá kèm kiểu header, cách ép JSON theo kết quả 064.

## UI (nếu có)
Không có.

## Ngoài phạm vi
- Provider `anthropic-api`, nới port thêm `model`, ánh xạ lỗi sang `AiCallFailure`, bộ hợp đồng, test T5 (069).
- 429/hết budget, huỷ giữa chừng, retry có chủ đích, header `retry-after` (069, 078).
- Kiểm dưới Task Scheduler, mục provider trong `diagnose`/trang Tình trạng (072).
- Kho key 067, trang Cài đặt AI 068.
- Streaming, prompt caching, thinking.
- Sửa câu G2' trong epic/roadmap theo phát hiện ở Phản biện 2 (orchestrator/strategist).

## Câu hỏi mở
Mỗi câu có mặc định; orchestrator duyệt theo quyền uỷ của campaign.
- [ ] 1. **Dùng chính SDK hay `fetch` thuần cho spike?** Mặc định: SDK `@anthropic-ai/sdk` 1.19.0 với `fetch` tiêm được (Phản biện 4): bằng chứng chuyển thẳng sang 069, test chạy SDK thật không mạng.
- [ ] 2. **Lệnh và gói đặt ở đâu?** Mặc định: `pnpm -s litellm-check`, `apps/app/src/cli/litellm-check/`; phép thử trong entry phụ `@app/ai-core/anthropic-api`; SDK peer optional `^1.19.0` + devDependency của ai-core, dependency ghim `1.19.0` của `apps/app`; `core-translate` không đổi.
- [ ] 3. **Đầu vào?** Mặc định: `LITELLM_CHECK_BASE_URL` / `LITELLM_CHECK_TOKEN` / `LITELLM_CHECK_MODEL` (hoặc `--model`); vắng mà chạy trong terminal thì hỏi (key không hiện ký tự); không argv cho key/URL, không file; https bắt buộc.
- [ ] 4. **Thiếu model thì sao?** Mặc định: chế độ chỉ liệt kê (models + lỗi rẻ), decision `incomplete`; admin chạy lại với `--model <id từ dòng models>`. Không đặt model mặc định (tên model trên LiteLLM công ty chưa biết).
- [ ] 5. **Thử cả `x-api-key` khi Bearer đã chạy?** Mặc định: có (thêm 1 lần gọi ~20 token) — 067 cần biết mọi kiểu dùng được, và câu G2' đã sai giả định về SDK.
- [ ] 6. **G17 fail có làm decision khác `continue`?** Mặc định: không — epic đã chốt JSON qua prompt + zod là cách chính; RESULT ghi `g17=fail` kèm WARN để báo bên vận hành; chỉ khi cả hai cách đều fail mới là tín hiệu đáng dừng tay xem lại (vẫn `continue`, 069 quyết).
- [ ] 7. **In tên model nào?** Mặc định: chỉ id khớp mẫu `claude-*` / `anthropic/claude-*` (kể cả hậu tố `@…`); tên khác chỉ đếm.
- [ ] 8. **File spike**: Mặc định `docs/spikes/litellm-messages-api.md`, mẫu như D-7.

## Cần kiểm chứng
- LiteLLM công ty trả `GET /v1/models` với virtual key (Bearer và/hoặc `x-api-key`) dạng `{ data: [{ id }] }`, có `has_more` không, có header phiên bản (tên `x-litellm-version`?). Cách kiểm: dòng `models` trên máy thật.
- LiteLLM chuyển header `anthropic-version: 2026-10-21` (SDK 1.19.0 tự gửi) và `output_config` tới backend thế nào (D16, D17). Cách kiểm: dòng `call` và `structured mode=output_config`; 400 → ghi `type`/`errorCode`.
- LiteLLM báo model không tồn tại bằng mã nào (400 hay 404, có `error.type` không). Cách kiểm: chạy thêm một lần với `--model claude-khong-co` trên máy thật, ghi vào file spike.
- Node trên máy công ty (v24.9 theo epic) có `--use-system-ca` và `NODE_USE_ENV_PROXY`/`NODE_USE_SYSTEM_CA` không. Cách kiểm: `node --help` và tài liệu Node đúng phiên bản; implementer viết văn bản gợi ý theo kết quả, không khẳng định cờ chưa kiểm.
- Lỗi proxy (407, proxy chặn CONNECT) hiện ra bằng `code` nào qua undici. Cách kiểm: dòng `network=… cause=…` trên máy thật; mã lạ rơi vào `network` kèm `cause` để bổ sung bảng sau.
- `redirect: "manual"` qua `fetchOptions` có làm SDK trả 3xx thành `APIError` (không theo redirect) như AC-4 mong đợi. Cách kiểm: unit test của AC-4 với SDK thật.
- pnpm bỏ qua peer optional của `@app/ai-core` cho bên tiêu thụ không cài SDK (G9). Cách kiểm khi implement: `pnpm why @anthropic-ai/sdk` chỉ ra `apps/app` và devDependency của ai-core.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit `feat(ai-core): … (064)` / `feat(cli): … (064)`, TDD.)
1. **Dependency + khung entry phụ**: SDK (peer optional + devDependency) vào `packages/ai-core`, `"./anthropic-api"` vào `exports` (`src/anthropic-api.ts`); `apps/app`: `@app/ai-core` + SDK ghim; `pnpm install`, commit `pnpm-lock.yaml`; mở rộng `packages/ai-core/src/architecture.test.ts` và `packages/core-translate/src/architecture.test.ts` (AC-15). Kiểm: `pnpm typecheck`, `pnpm test`, `pnpm why`, không có cảnh báo build script.
2. **Lọc chuỗi + phân loại lỗi mạng (thuần)**: mẫu id Claude, `safe` cho `type`/`errorCode`/`stopReason`, `classifyNetworkError` + văn bản gợi ý (AC-10 phần ai-core).
3. **Client phép thử**: `createLiteLlmProbeClient` (credential tường minh, header theo kiểu, `maxRetries: 0`, log tắt, redirect manual, bọc `fetch`) + test bằng SDK thật + `fetch` giả (AC-4).
4. **`probeLiteLlmModels` / `probeLiteLlmMessages`** (3 mode, hằng số prompt + `PROBE_SCHEMA`, kiểm zod, loader động bắt lỗi nạp) + test (AC-3, AC-5, AC-6, AC-7, AC-8, phần ai-core của AC-14).
5. **Đầu vào CLI**: `litellm-check-input.ts` (argv, env, hỏi ẩn qua stdin giả, kiểm base URL, băm, `basePath`) + test (AC-1, AC-2).
6. **Phán quyết + dòng**: `litellm-check-verdict.ts` (`decideLiteLlmCheck`, bảng D-6), `litellm-check-line.ts` (dòng env, models, call, structured, cheap, hint, RESULT) + test (AC-11 phần dòng, AC-13).
7. **Điều phối**: `run-litellm-check.ts` (kế hoạch D-4, dừng sớm, chế độ chỉ liệt kê, `runLiteLlmCheckSafely`) + test (AC-6, AC-7, AC-9, AC-10, AC-11, AC-12, AC-14); luật `cli/litellm-check/` trong `apps/app/src/architecture.test.ts` (AC-16).
8. **Lệnh**: `main.ts`, script `litellm-check` ở `package.json` gốc, `litellm-check.process.test.ts` (usage, token_unset, không request) (AC-2).
9. **Docs**: `docs/spikes/litellm-messages-api.md` (mẫu D-7), mục trỏ trong `docs/spikes/diagnose.md`, `apps/app/src/CLAUDE.md` (cây + luật import), `docs/domain/bounded-contexts/ai-core.md` (đường dẫn thật của thư mục `anthropic-api`), dòng lệnh trong `CLAUDE.md` gốc nếu còn chỗ (không số story). Kiểm: `pnpm test scripts/docs`.
10. **Cổng**: `pnpm verify`, `git diff -- e2e/` rỗng; AC-17 vào "Việc user phải làm tay" của campaign.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 0 Replan | 2026-12-10 | Spec cũ theo Agent SDK bị thay (replan 2026-12-10); code WIP đã revert ở fd1e837 |
| 1 Phân tích | 2026-12-10 | Analyst viết lại spec draft: lệnh `litellm-check` gọi LiteLLM qua `@anthropic-ai/sdk` 1.19.0 (entry phụ `@app/ai-core/anthropic-api`, `fetch` tiêm được), 17 AC (15 unit/test kiến trúc, 1 process, 1 thủ công Windows không chặn merge), không e2e, Cần UI: không. Phát hiện: SDK 1.19.0 gửi Bearer cho cả `apiKey` lẫn `authToken` → thử hai kiểu header bằng header tường minh. 8 câu hỏi mở đều có mặc định. Sửa `ubiquitous-language.md`, `bounded-contexts/ai-core.md`; không ADR (để 069) |
| GATE 1 | 2026-12-10 | Orchestrator duyệt (campaign sdk-admin-verify, quyền uỷ toàn bộ): chấp nhận 8 mặc định. Đã sửa câu G2' trong epic (SDK 1.19.0 gửi Bearer cho cả hai tuỳ chọn) |
| 2 Design | 2026-12-10 | Bỏ qua: Cần UI: không |
| 3 e2e | 2026-12-10 | Bỏ qua: lệnh CLI, không đổi hành vi người dùng trên web |
| 4 Implement | 2026-12-10 | Implementer: 6 commit (dependency + entry phụ, bộ lọc + lỗi mạng, client SDK, probe models/messages, đầu vào CLI, phán quyết + dòng, điều phối + luật import + main) và docs. AC-1..AC-16 khoá bằng unit/process/kiến trúc; AC-17 thủ công. `pnpm verify` xem báo cáo |
| 5 Verify | 2026-12-10 | Orchestrator: `pnpm verify` xanh (285 file/2830 test, e2e lock OK, 282 e2e) |
| 6 Review | 2026-12-10 | APPROVE; đã sửa should-fix (200 không phải Message -> `status=200 code=bad_output`, phán quyết coi là không có `/v1/messages` hợp lệ: `messages=unknown`, không `continue`) và 4 nit (body null/content:[null], hint ở bước structured, dòng `summary WARN` trước RESULT khi `g17=fail`/`authEnforced=no`, siết regex sdk) |
| 7 Đóng | 2026-12-10 | Gộp PR cuối campaign; AC-17 chờ user chạy tay |
