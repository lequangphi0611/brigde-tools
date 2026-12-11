# 069 — Provider `anthropic-api` (Messages API qua LiteLLM)

- Trạng thái: done
- Tool: platform (hạ tầng dùng chung gọi model; người dùng đầu tiên: translator qua 070/071, sau đó prompt-coach)
- Context: AI core (`packages/ai-core`)
- Cần UI: **không** (provider thuần, chưa nối vào job dịch; nối vào composition root và radio là 071)

> **Nguồn:** `docs/product/roadmap.md` dòng 069; `docs/product/epics/claude-sdk-migration.md` mục 11.3 dòng 069, 11.7 ("không nên cắt": test T5), 11.10 mục 2 (ADR provider `anthropic-api`), mục 3 T5, 6.1 D16–D18, 6.2 G17/G18; Nhật ký 2026-12-10 (đổi provider sang `@anthropic-ai/sdk`; replan R1–R7, "G17 fail → JSON qua prompt + zod là cách chính"; kết quả 064 chạy thật: `g17=pass`, 403 = model không được phép; model sau key có thể không phải Claude → tự lùi khi LiteLLM trả 400 vì `output_config`). Kết quả spike: `docs/spikes/litellm-messages-api.md` ("Hệ quả cho 067 / 068 / 069 / 072"). Phụ thuộc: 064 ✅, 066 ✅, 067 ✅ (068 ✅ đã thêm `listLiteLlmModels` cùng thư mục). Cỡ S–M.

## User story
Là admin (và sau này member) của Bridge Tools, tôi muốn AI core có provider `anthropic-api` gọi Messages API qua LiteLLM https bằng virtual key, base URL và model truyền theo từng lần gọi, để tool dịch (và prompt-coach) chạy được mà không cần `claude -p`, với lỗi phân loại rõ (key sai, model không được phép, hết hạn mức, không tới được, output hỏng) và không lộ key, địa chỉ nội bộ hay nội dung issue.

## Bối cảnh hiện có (đọc từ code)
- Port `AiProvider.call(request, { signal })` ở `packages/ai-core/src/application/ai-provider.port.ts`; `AiCredential { token, baseUrl? }` là hình dạng tạm (ADR-0039 mục 4). `AiCallFailureReason` = `timeout | bad_output | process_failed | aborted | credential_unsupported` (`packages/ai-core/src/application/ai-call-failure.ts`).
- Entry phụ `@app/ai-core/anthropic-api` (`packages/ai-core/src/anthropic-api.ts`) đã có client có rào của 064: `createLiteLlmProbeClient` + `guardedFetch` (`packages/ai-core/src/infrastructure/anthropic-api/litellm-probe-client.ts`: đúng một credential tường minh, khoá origin của base URL, lọc header, `redirect: "manual"`, `maxRetries: 0`, log SDK tắt, không đọc `ANTHROPIC_*`), `classifyNetworkError`, bộ lọc giá trị in được (`safe-values.ts`), `listLiteLlmModels` (068). `@anthropic-ai/sdk` 1.19.0 là peer optional + devDependency; test kiến trúc khoá entry chính không nạp SDK.
- Bộ hợp đồng `runAiProviderContract` (`packages/ai-core/src/application/ai-provider.contract.ts`) đang gắn với CLI: request không có credential, kịch bản `fail` đòi `diagnostic` chứa `"not logged in"`.
- `ClaudeCliTranslator` (`packages/core-translate/src/infrastructure/claude-cli/claude-cli-translator.ts`) có `FAILURE_MESSAGE satisfies Record<Exclude<AiCallFailure["reason"], "aborted" | "credential_unsupported">, string>` → thêm lý do mới vào `AiCallFailureReason` làm vỡ typecheck ở đây.
- Kho bí mật AI (067): `AiCredentialSource.resolve(owner)` → `ResolvedAiCredential { token, baseUrl, model, authHeader }` (`apps/app/src/contexts/ai-secrets/application/ai-credential-source.port.ts`), `AiAuthHeader = "bearer" | "x-api-key"`, đọc DB + mở mỗi lần gọi, không cache.
- SDK 1.19.0 (đọc `node_modules`): lớp lỗi `AuthenticationError` (401), `PermissionDeniedError` (403), `RateLimitError` (429), `PaymentRequiredError` (402), `APIConnectionError`, `APIConnectionTimeoutError`, `APIUserAbortError`; `output_config: { format: { type: "json_schema", schema } }`; `messages.create` không streaming khi **không** có `timeout` tường minh sẽ tự tính timeout và ném "Streaming is required…" nếu `max_tokens` lớn (> ~21 333) → provider luôn truyền `timeout` tường minh.

## Phản biện
1. **Không mâu thuẫn vision, không trùng.** 064 là phép thử (không qua port), 068 là liệt kê model cho nút kiểm thử. 069 là provider đầu tiên nhận credential. Không nối vào job dịch, không radio (071), không lệnh parity (070), không `diagnose` (072).
2. **Bộ hợp đồng hiện tại không chạy được cho provider HTTP.** Request của bộ hợp đồng không có credential (anthropic-api bắt buộc) và kịch bản `fail` đòi `diagnostic` chứa chữ của stderr CLI (với HTTP, `diagnostic` chỉ được chứa mã đã lọc, không chứa văn bản lỗi của LiteLLM). Đề xuất (D-7): nới bộ hợp đồng **cộng thêm** — `credential` mặc định cho mọi request của subject và `failDiagnostic` (mặc định `"not logged in"`), fake và CLI không đổi.
3. **Thêm lý do mới vỡ typecheck `core-translate`.** 069 phải sửa một chỗ trong `ClaudeCliTranslator` (lý do mới → `process_failed`, như `credential_unsupported` hôm nay; CLI không bao giờ phát ra chúng). API công khai của `core-translate` và `TranslationFailure` không đổi → tool dịch chat không sửa code.
4. **070 cần translator chạy trên `AiProvider` bất kỳ.** `ClaudeCliTranslator` tự dựng `ClaudeCliProvider`; lệnh parity (070) phải cho bản dịch qua anthropic-api đi cùng "kiểm tra chặt của adapter". Không thuộc 069 (đổi `core-translate`); ghi để 070 tính vào cỡ.
5. **"JSON qua prompt + zod": zod nằm ở bên gọi.** Port trả `output: unknown` (JSON đã parse, chưa kiểm schema; ADR-0039 mục 2). Provider chỉ parse JSON (nguyên văn hoặc trong một code fence); bên gọi (translator: `TranslationOutputSchema`) kiểm zod như với CLI. Không thêm helper validate chung ở 069 (YAGNI; chỉ một bên gọi).
6. **Điều kiện lùi sang JSON qua prompt.** Nhận diện đúng "400 vì `output_config`" bằng chữ trong message lỗi là mong manh (phụ thuộc phiên bản LiteLLM và backend; D17). Đề xuất (D-4, Câu hỏi 2): **mọi 400 ở lần gọi structured** (trừ hết budget) → lùi đúng một lần sang JSON qua prompt. 400 không tốn token; giá: một request thừa khi 400 vì lý do khác (vd. input quá dài), kết quả cuối vẫn là `process_failed`.
7. **`max_tokens` bắt buộc với Messages API, CLI không có khái niệm này.** Lô dịch tối đa `maxInputChars` 30 000 ký tự → output có thể lớn; model sau alias có thể có trần output thấp hơn. Đề xuất: tuỳ chọn constructor `maxOutputTokens`, mặc định 16 384 (Câu hỏi 5); `stop_reason = max_tokens` → `bad_output` có `diagnostic` `stop=max_tokens` để 070 thấy. Giá trị đúng: **Cần kiểm chứng** ở 070 trên model thật.
8. **Timeout của SDK có thể chỉ tính tới khi có header response** (mỗi lần fetch một timer). Provider tự giữ hạn **toàn lần gọi** (gồm đọc body, parse, cả lần lùi) và vẫn truyền `timeout` tường minh cho SDK. Cách cụ thể: implementer chọn; hành vi khoá bằng AC-9.
9. **Hết budget của LiteLLM trả mã gì: Cần kiểm chứng** (402/`billing_error`, 429, hay 400 kèm `type` riêng). Đề xuất gộp mọi dấu hiệu "hạn mức" vào `rate_limited` (Câu hỏi 9); 078 tách nếu cần. Kiểm chứng: lần chạy thật đầu tiên ở 070/072, hoặc hỏi bên vận hành LiteLLM.
10. **Cỡ S–M giữ được** vì client có rào, phân loại lỗi mạng, bộ lọc giá trị đã có từ 064. Đường cắt nếu phình: bỏ nhận diện 402/budget (để 078), bỏ AC-17 (trả model báo về), giữ T5 (không cắt được, epic 11.7).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Chỗ đặt và đóng gói
- `AnthropicApiProvider` (`id = "anthropic-api"`) ở `packages/ai-core/src/infrastructure/anthropic-api/` (file mới `anthropic-api-provider.ts`), export **chỉ** qua entry phụ `@app/ai-core/anthropic-api`. Entry chính không import (test kiến trúc hiện có giữ). `core-translate` không import entry phụ và không phụ thuộc SDK.
- Tái dùng client có rào của 064 (`createLiteLlmProbeClient`/`guardedFetch`, có thể đổi tên trung tính, giữ hành vi). Không client thứ hai.
- Constructor (không có bí mật): `{ fetch?, loadSdk?, defaultTimeoutMs = 300_000, maxOutputTokens = 16_384 }`. `fetch`/`loadSdk` chỉ để test tiêm. Module SDK nạp một lần (cache promise import); **client SDK dựng mới mỗi lần gọi** theo credential của lần đó (không cache client theo token).
- Provider không log gì (không nhận hàm log). Bên gọi log `reason` + `diagnostic`.

### D-2. Port nới cộng thêm (ADR-0039 mục 4)
- `AiCredential` thêm `model?: string` và `authHeader?: "bearer" | "x-api-key"` (kiểu khai ở port, `AuthHeaderKind` của entry phụ trỏ về cùng kiểu). `AiCallRequest` **không** đổi. Lý do đặt model trong credential: model là "Model của key" (067, user chốt mỗi key một model); `ClaudeCliProvider` đã từ chối mọi credential nên không phải thêm luật "CLI nhận model theo lần gọi thì làm gì" (Câu hỏi 1).
- `AiCallFailureReason` thêm 4 lý do (tên khớp phân loại của 068): `key_rejected` (401), `access_denied` (403, model không được phép với key), `rate_limited` (429 và dấu hiệu hết hạn mức, D-5), `unreachable` (không có HTTP response). Lý do cũ giữ nguyên nghĩa.
- `ClaudeCliTranslator`: lý do mới → `process_failed` (không xảy ra với CLI). `FakeAiProvider` không đổi.

### D-3. Một lần gọi
1. `signal` đã huỷ → `aborted`, không nạp SDK, không fetch.
2. Kiểm credential trước mọi I/O mạng: phải có `credential` với `token` khác rỗng, `baseUrl` là URL tuyệt đối `https:` không user/pass, không query/hash, `model` khác rỗng. Sai → `AiCallFailure("credential_unsupported", <thông báo cố định>)` (Câu hỏi 7). `authHeader` vắng → `bearer` (064: cả hai chạy).
3. Không nạp được SDK → `process_failed`, `diagnostic` = `sdk_missing`.
4. Lần gọi structured: `POST <baseUrl>/v1/messages`, body **đúng** các khoá `model` (= `credential.model`), `max_tokens` (= `maxOutputTokens`), `system` (= `systemPrompt`), `messages` (= `[{ role: "user", content }]`), `output_config` (= `{ format: { type: "json_schema", schema: outputSchema } }`). Tuỳ chọn request: `timeout` tường minh, `signal` gộp (huỷ của bên gọi + hạn toàn lần gọi), `maxRetries: 0`.
5. 400 ở bước 4 (trừ dấu hiệu hết hạn mức) → lần gọi JSON qua prompt (D-4), đúng một lần.
6. Response 200: phải là object `type: "message"` có mảng `content`; nối mọi block `text`; parse JSON nguyên văn (sau trim) hoặc bên trong **một** code fence ` ```json `/` ``` `. Parse được → `{ output, model }`. Mọi trường hợp khác → `bad_output` (D-5).
7. `model` trả về: `message.model` nếu là chuỗi 1–200 ký tự không ký tự điều khiển, ngược lại `credential.model` (Câu hỏi 10).

### D-4. Lùi sang JSON qua prompt
- Body: bỏ `output_config`; `system` = `systemPrompt` + `"\n\n"` + chỉ dẫn cố định (tiếng Anh, hằng số trong code: "trả đúng một JSON object khớp JSON Schema sau, không văn xuôi, không code fence") + `JSON.stringify(outputSchema)`. `messages`, `model`, `max_tokens` như lần đầu. Nội dung (`content`) không bao giờ vào `system`.
- Lần lùi dùng chung hạn toàn lần gọi và `signal`. Lỗi ở lần lùi ánh xạ như D-5; 400 ở lần lùi → `process_failed` (không lùi tiếp).
- Không nhớ "đã lùi" giữa các lần gọi (Câu hỏi 3): mỗi lần gọi thử structured trước.

### D-5. Ánh xạ lỗi → `AiCallFailure`

| Tình huống | `reason` | `diagnostic` (chỉ giá trị đã lọc, D-6) |
|---|---|---|
| `signal` huỷ (trước hoặc giữa chừng, kể cả trong lần lùi) | `aborted` | rỗng |
| Hết hạn toàn lần gọi / `APIConnectionTimeoutError` | `timeout` | `ms=<n>`; khi đồng hồ hạn của provider chưa nổ mà runtime báo timeout kết nối (undici `UND_ERR_CONNECT_TIMEOUT`): `network=timeout cause=<code>` (`classifyNetworkError`) |
| `APIConnectionError` khác (không có status) | `unreachable` | `network=<kind> cause=<code>` (`classifyNetworkError`) |
| 401 | `key_rejected` | `status=401 type=… code=…` |
| 403 | `access_denied` | như trên |
| 429; 402; `type` ∈ {`billing_error`, `budget_exceeded`} ở mọi status (Cần kiểm chứng, Phản biện 9) | `rate_limited` | như trên |
| 400 ở lần structured (không phải hạn mức) | (lùi, D-4) | – |
| 400 ở lần lùi; 3xx; 404; 405; 4xx khác; 5xx | `process_failed` | `status=… type=… code=… mode=output_config\|prompt` |
| 200 nhưng body không phải Message; không có block text; không parse được JSON; `stop_reason` ∈ {`max_tokens`, `refusal`} | `bad_output` | `stop=<safeStopReason> json=not_json\|ok mode=…` |
| Credential thiếu/sai (D-3 bước 2) | `credential_unsupported` | rỗng |
| Không nạp được SDK; lỗi khác không phải của SDK | `process_failed` | `sdk_missing` / tên lớp lỗi |

- Không retry trong provider (`maxRetries: 0`): hàng đợi job đã retry có backoff (Câu hỏi 4). Số fetch tối đa của một lần gọi: 2 (chỉ khi lùi).
- `message` của `AiCallFailure`: mặc định (= `reason`), trừ `credential_unsupported` (thông báo cố định). Bên gọi tự đặt câu hiển thị.

### D-6. Bí mật và T5
- `AiCallFailure` không bao giờ chứa (ở `message`, `diagnostic`, `String(e)`, `JSON.stringify(e)`, `stack`): token, base URL, host, path của base URL, model của credential, `content`, `systemPrompt`, văn bản lỗi từ LiteLLM/SDK. Không gắn `cause` (lỗi SDK mang URL trong message). `type`/`code`/`stop` đi qua `safeErrorType`/`safeErrorCode`/`safeStopReason`; `status` là số.
- Request body chỉ có các khoá ở D-3/D-4: không `tools`, `tool_choice`, `stream`, `thinking`, `metadata`, `mcp_servers`. Header: chỉ danh sách cho phép của `guardedFetch` + đúng một header xác thực theo `authHeader`.
- Provider không gọi `console.*`; log SDK tắt (client 064).

### D-7. Bộ hợp đồng nới cộng thêm
- `AiContractSubject` thêm `credential?: AiCredential` (trộn vào mọi request của bộ hợp đồng; case "signal đã huỷ trước khi gọi" vẫn `aborted`, engine 0 lần) và `failDiagnostic?: string` (mặc định `"not logged in"`). Fake và CLI không truyền → hành vi cũ.
- anthropic-api chạy bộ hợp đồng với `fetch` giả: `ok` → 200 Message có text JSON object; `garbage` → 200 Message có text không phải JSON; `fail` → 500 (`failDiagnostic` = `status=500`); `hang` → fetch treo tới khi signal của nó bị huỷ (ném lỗi abort như `fetch` thật). `engineCalls` = số lần fetch.

### D-8. Credential theo lần gọi ăn khớp `AiCredentialSource` (067)
- `ResolvedAiCredential { token, baseUrl, model, authHeader }` ↔ `AiCredential { token, baseUrl, model, authHeader }`: **trùng tên trường, trùng giá trị** `authHeader` (`AiAuthHeader` phía app = `"bearer" | "x-api-key"`). Ánh xạ là gán thẳng, không đổi dạng.
- Chỗ ánh xạ: composition root (071, và lệnh parity 070), **không** ở 069. Kho bí mật AI vẫn không import `@app/ai-core` ở application/domain (context map); AI core vẫn không biết kho.
- Thứ tự ở 071: `resolve(owner)` mỗi job/lần gọi → `ok: false` (`key_not_set` | `key_needs_reentry` | `base_url_not_set` | `base_url_needs_reentry`) thì **không** gọi provider (từ chối ở phía app) → `ok: true` thì truyền `credential` vào `AiProvider.call`. Vì `resolve` không cache và provider dựng client mới mỗi lần gọi, thay key/base URL/model có hiệu lực ở lần gọi kế tiếp; key member (073, `owner = "user:<id>"`) đi cùng đường, không lẫn credential giữa hai lần gọi (AC-2).
- Kiểm tra `https`/URL tuyệt đối ở D-3 là lớp phòng thủ thứ hai (067 đã kiểm khi lưu), không thay `parseAiBaseUrl`.

## Acceptance criteria
Không có UI → mọi AC khoá bằng unit test (Vitest, `fetch` giả tiêm vào client, không mạng, không AI thật) hoặc test kiến trúc. `CRED` = `{ token: "sk-test-TOKEN-069", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2" }`; `CONTENT` = chuỗi tiếng Nhật có code block và link; `SCHEMA` = JSON Schema object.

```gherkin
Scenario: AC-1 Thành công bằng structured output
  Given fetch giả trả 200 Message có một block text '{"segments":[]}' và model "corp/Fast-Alias@2"
  When gọi AnthropicApiProvider.call({ systemPrompt, content: CONTENT, outputSchema: SCHEMA, credential: CRED })
  Then đúng 1 request POST tới "https://litellm.corp-test.local/gw/v1/messages"
  And body có model = CRED.model, max_tokens = maxOutputTokens, system = systemPrompt,
      messages = [{ role: "user", content: CONTENT }], output_config = { format: { type: "json_schema", schema: SCHEMA } }
  And kết quả là { output: { segments: [] }, model: "corp/Fast-Alias@2" }
  And provider.id = "anthropic-api"

Scenario: AC-2 Credential theo lần gọi, kiểu header, không đọc env
  Given process.env có ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL, ANTHROPIC_CUSTOM_HEADERS (giá trị khác CRED)
  When gọi với CRED (authHeader vắng), rồi với CRED2 (token, baseUrl, model khác, authHeader "x-api-key")
  Then request 1 có "authorization: Bearer <CRED.token>", không có x-api-key, tới origin của CRED.baseUrl
  And request 2 có "x-api-key: <CRED2.token>", không có authorization, tới origin của CRED2.baseUrl, model = CRED2.model
  And không request nào chứa token, base URL hay header lấy từ env, và request 2 không chứa CRED.token

Scenario Outline: AC-3 Credential thiếu hoặc sai bị từ chối trước khi gọi mạng
  When gọi với <credential>
  Then ném AiCallFailure reason "credential_unsupported", fetch được gọi 0 lần
  Examples:
    | credential                                  |
    | không có credential                         |
    | token rỗng                                  |
    | không có baseUrl                            |
    | baseUrl "http://litellm.corp-test.local"    |
    | baseUrl "https://u:p@litellm.corp-test.local" |
    | baseUrl không phải URL tuyệt đối            |
    | không có model / model rỗng                 |

Scenario: AC-4 400 ở lần structured → lùi sang JSON qua prompt
  Given fetch giả trả 400 { type: "invalid_request_error", message: "Unknown parameter: 'output_config'" } cho request có output_config
  And trả 200 Message có text '```json\n{"segments":[]}\n```' cho request không có output_config
  When gọi call
  Then đúng 2 request; request 2 không có output_config, system bắt đầu bằng systemPrompt và chứa JSON.stringify(SCHEMA),
       messages như request 1
  And kết quả là { output: { segments: [] }, model }

Scenario: AC-5 Lần lùi cũng thất bại, hết budget không lùi
  Given fetch giả trả 400 cho cả hai request
  When gọi call
  Then AiCallFailure reason "process_failed", diagnostic chứa "status=400" và "mode=prompt", đúng 2 request
  Given fetch giả trả 400 với error.type "budget_exceeded" ở lần structured
  Then AiCallFailure reason "rate_limited", đúng 1 request

Scenario Outline: AC-6 Output của model
  Given fetch giả trả 200 với <body>
  When gọi call
  Then <kết quả>
  Examples:
    | body                                                       | kết quả                                  |
    | text '{"a":1}' (có khoảng trắng/xuống dòng hai đầu)        | output { a: 1 }                          |
    | hai block text '{"a":' và '1}'                             | output { a: 1 }                          |
    | text trong một code fence ```json                          | output parse từ trong fence              |
    | text "Xin chào"                                            | bad_output, diagnostic chứa "json=not_json" |
    | không có block text                                        | bad_output                               |
    | stop_reason "max_tokens" (text JSON bị cắt)                | bad_output, diagnostic chứa "stop=max_tokens" |
    | stop_reason "refusal"                                      | bad_output, diagnostic chứa "stop=refusal" |
    | body không phải Message (vd. trang HTML, type khác)         | bad_output                               |

Scenario Outline: AC-7 Lỗi HTTP có kiểu
  Given fetch giả trả <status> với body lỗi dạng Anthropic có message chứa CRED.token và host của base URL
  When gọi call
  Then AiCallFailure reason <reason>, diagnostic chứa "status=<status>", đúng 1 request (không lùi, không retry)
  Examples:
    | status | reason         |
    | 401    | key_rejected   |
    | 403    | access_denied  |
    | 429    | rate_limited   |
    | 402    | rate_limited   |
    | 404    | process_failed |
    | 500    | process_failed |
    | 302    | process_failed |

Scenario Outline: AC-8 Không tới được LiteLLM
  Given fetch giả ném lỗi có cause.code <code> (message chứa base URL)
  When gọi call
  Then AiCallFailure reason "unreachable", diagnostic chứa "network=<kind>" và "cause=<code>", đúng 1 request
  Examples:
    | code                       | kind          |
    | ENOTFOUND                  | dns           |
    | SELF_SIGNED_CERT_IN_CHAIN  | tls_untrusted |
    | ECONNREFUSED               | refused       |

Scenario: AC-9 Hết thời gian
  Given fetch giả treo tới khi signal của nó bị huỷ
  When gọi call với timeoutMs 300
  Then AiCallFailure reason "timeout" trong vòng 1,3 giây
  Given provider dựng với defaultTimeoutMs 300 và request không có timeoutMs
  Then cũng "timeout" trong vòng 1,3 giây
  Given fetch giả trả 200 header ngay nhưng body treo
  Then vẫn "timeout" (hạn tính toàn lần gọi, kể cả đọc body)
  And mọi request mang tuỳ chọn timeout tường minh (không để SDK tự tính)

Scenario: AC-10 Huỷ
  Given signal đã huỷ trước khi gọi
  Then AiCallFailure "aborted", fetch 0 lần, SDK không được nạp
  Given fetch giả treo, huỷ signal sau khi fetch bắt đầu
  Then "aborted" trong vòng 2 giây và signal truyền cho fetch đã bị huỷ
  Given lần structured trả 400 và lần lùi treo, huỷ trong lúc lùi
  Then "aborted"

Scenario: AC-11 Không retry trong provider
  Given fetch giả trả 429, 500, 529 hoặc ném ECONNRESET
  When gọi call
  Then đúng 1 request mỗi trường hợp

Scenario: AC-12 T5 request body và header
  When gọi call ở lần structured và ở lần lùi (dùng fetch giả ghi lại request)
  Then tập khoá của body đúng bằng { model, max_tokens, system, messages, output_config } (structured)
       và { model, max_tokens, system, messages } (lùi)
  And body không có tools, tool_choice, stream, thinking, metadata, mcp_servers
  And header chỉ gồm danh sách cho phép của client 064 cộng đúng một header xác thực

Scenario: AC-13 T5 bí mật và nội dung không lộ
  Given mọi kịch bản lỗi của AC-3 đến AC-11, với body/message lỗi chứa CRED.token, base URL, CRED.model, CONTENT, systemPrompt
  When bắt AiCallFailure
  Then message, diagnostic, String(e), JSON.stringify(e) và stack không chứa token, base URL, host, CRED.model, CONTENT, systemPrompt
  And e.cause là undefined
  And console.log/info/warn/error/debug không được gọi trong suốt các lần gọi

Scenario: AC-14 Qua bộ hợp đồng chung
  Given runAiProviderContract nới cộng thêm (credential mặc định, failDiagnostic)
  When chạy cho AnthropicApiProvider với fetch giả (ok, garbage, fail = 500, hang)
  Then mọi case xanh
  And FakeAiProvider và ClaudeCliProvider vẫn chạy bộ hợp đồng không truyền thêm gì và vẫn xanh

Scenario: AC-15 Đóng gói: tool dịch chat không bị kéo SDK
  Then AnthropicApiProvider export từ "@app/ai-core/anthropic-api", không export từ "@app/ai-core"
  And đồ thị import tĩnh từ index.ts của ai-core không chạm infrastructure/anthropic-api/ (test hiện có)
  And mã nguồn packages/core-translate không import "@app/ai-core/anthropic-api" hay "@anthropic-ai/sdk",
      package.json của core-translate không khai @anthropic-ai/sdk
  And ai-core giữ @anthropic-ai/sdk ở peerDependencies (optional) + devDependencies, không ở dependencies

Scenario: AC-16 Port nới cộng thêm, không phá
  Then AiCredential có thêm model? và authHeader?, AiCallRequest không đổi
  And AiCallFailureReason có thêm key_rejected, access_denied, rate_limited, unreachable; năm lý do cũ còn nguyên
  And ClaudeCliProvider vẫn từ chối mọi credential (kể cả có model) bằng credential_unsupported trước khi spawn
  And ClaudeCliTranslator ánh xạ lý do mới thành TranslationFailure "process_failed"; tập lý do TranslationFailure không đổi
  And pnpm typecheck xanh, mọi test của 066/064/068 không sửa vẫn xanh

Scenario: AC-17 Model trả về
  Given 200 Message có model "" (hoặc không phải chuỗi, hoặc dài hơn 200 ký tự, hoặc có ký tự điều khiển)
  Then kết quả có model = CRED.model
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 – AC-13, AC-17 | unit (`fetch` giả, SDK thật 1.19.0) | `packages/ai-core/src/infrastructure/anthropic-api/anthropic-api-provider.test.ts` (mới) |
| AC-14 | unit (bộ hợp đồng) | `anthropic-api-provider.test.ts` gọi `runAiProviderContract`; `packages/ai-core/src/application/ai-provider.contract.ts` (nới); test fake/CLI hiện có |
| AC-15 | test kiến trúc | `packages/ai-core/src/architecture.test.ts` (bổ sung export); test kiến trúc của `core-translate` (bổ sung nếu chưa có) |
| AC-16 | unit + typecheck | `packages/ai-core/src/infrastructure/claude-cli/claude-cli-provider.test.ts`, `packages/core-translate/src/infrastructure/claude-cli/claude-cli-translator.test.ts`, `pnpm typecheck` |

Không e2e: không có hành vi người dùng mới; không đổi `e2e/specs/**`.

### Bảng AC → test (sau implement)
`P` = `packages/ai-core/src/infrastructure/anthropic-api/anthropic-api-provider.test.ts` (101 test, `fetch` giả tiêm vào SDK thật 1.19.0, không mạng).

| AC | Test |
|---|---|
| AC-1 | `P` › "lần gọi structured (AC-1)" (URL, body đúng, `max_tokens` mặc định 16 384, `id`) |
| AC-2 | `P` › "credential theo lần gọi (AC-2)" (env `ANTHROPIC_*` đặt bằng `vi.stubEnv`) |
| AC-3 | `P` › "credential thiếu hoặc sai (AC-3)" (11 trường hợp, kể cả base URL có query/hash; fetch 0 lần, SDK không nạp) |
| AC-4 | `P` › "lùi sang JSON qua prompt (AC-4)" (kể cả không nhớ đã lùi, lỗi/output hỏng ở lần lùi `mode=prompt`) |
| AC-5 | `P` › "lần lùi thất bại, hết budget không lùi (AC-5)" |
| AC-6 | `P` › "output của model (AC-6)" |
| AC-7 | `P` › "lỗi HTTP có kiểu (AC-7)" (401/403/429/402/404/500/302, `type` lạ → `other`, `budget_exceeded` ở 400) |
| AC-8 | `P` › "không tới được LiteLLM (AC-8)" |
| AC-9 | `P` › "hết thời gian (AC-9)" (timeoutMs, defaultTimeoutMs, body treo, timeout kết nối undici `UND_ERR_CONNECT_TIMEOUT` → `network=timeout cause=…`, `timeout` tường minh + `maxRetries: 0` qua client SDK bọc spy ở cả hai request khi lùi, `maxOutputTokens` 64 000 không đòi streaming); "huỷ và hạn trong lúc lùi" |
| AC-10 | `P` › "huỷ (AC-10)" (kể cả huỷ trong lúc đang nạp SDK); "huỷ và hạn trong lúc lùi"; "nạp SDK" (loader ném đồng bộ → `process_failed sdk_missing`) |
| AC-11 | `P` › "không retry trong provider (AC-11)" |
| AC-12 | `P` › "T5 request body và header (AC-12)" (cả `bearer` và `x-api-key`; danh sách cho phép = `ALLOWED_HEADERS` của client 064) |
| AC-13 | `P` › "T5 bí mật và nội dung không lộ (AC-13)" (28 kịch bản lỗi; spy `console.*`; `cause` undefined) |
| AC-14 | `P` › `runAiProviderContract("AnthropicApiProvider + fetch giả")`; `fake-ai-provider.test.ts`, `claude-cli-provider.test.ts` không đổi lời gọi |
| AC-15 | `packages/ai-core/src/architecture.test.ts` › "069 AC-15: AnthropicApiProvider export từ entry phụ…" + test SDK/đồ thị import/package.json hiện có; `packages/core-translate/src/architecture.test.ts` › "core-translate không dùng SDK Messages API (064)" (hiện có) |
| AC-16 | `claude-cli-provider.test.ts` › "069 AC-16 vẫn từ chối credential có model và authHeader…"; `claude-cli-translator.test.ts` › "ánh xạ lý do AiCallFailure → TranslationFailure (069, AC-16)"; `pnpm typecheck` |
| AC-17 | `P` › "model trả về (AC-17)" |

## Tác động domain
- Thuật ngữ mới/đổi (→ `ubiquitous-language.md`, đã sửa, đánh dấu draft 069): Provider `anthropic-api` (`AnthropicApiProvider`); Lùi sang JSON qua prompt; `AiCredential` thêm `model`, `authHeader`; `AiCallFailureReason` thêm `key_rejected`, `access_denied`, `rate_limited`, `unreachable`; Cách ép JSON (cập nhật: `output_config` là cách chính theo 064).
- Aggregate / invariant / event: không aggregate, không event. Invariant mới của AI core (→ `bounded-contexts/ai-core.md`, đã sửa): client SDK dựng mới mỗi lần gọi theo credential của lần đó; tối đa 2 request mỗi lần gọi (chỉ khi lùi); `AiCallFailure` không gắn `cause`; credential thiếu → từ chối trước mọi I/O mạng.
- Port đổi: `AiCredential` (cộng thêm), `AiCallFailureReason` (cộng thêm), bộ hợp đồng (cộng thêm). Không port mới.
- ADR: **ADR-0041 "Provider `anthropic-api`" (Proposed, nháp)** — `docs/architecture/adr/0041-anthropic-api-provider.md`. ADR-0039: thêm một dòng ghi chú (không superseded).

## UI (nếu có)
Không.

## Ngoài phạm vi
- Nối provider vào job dịch, composition root, radio "API (LiteLLM)" / "Claude CLI", khoá cache theo provider + model, log `[translate]` ghi provider (071). Ánh xạ `ResolvedAiCredential` → `AiCredential` (071/070, D-8).
- Translator của `core-translate` chạy trên `AiProvider` bất kỳ; lệnh parity (070).
- Helper validate zod chung trong ai-core; trả `usage` (token) trong `AiCallResult`; streaming; prompt caching; nhớ "đã lùi" theo (base URL, model).
- `retry-after`, sức khoẻ key, tách lỗi key khỏi lỗi job, toast (078); trần đồng thời (077).
- `diagnose --scheduler`, TLS/CA/proxy dưới Task Scheduler (072). Một lần gọi `/v1/messages` cho nút kiểm thử 068.
- Đổi `litellm-check` (064/082).

## Câu hỏi mở
(Mỗi câu có đề xuất mặc định; orchestrator duyệt theo uỷ quyền.)
- [x] 1. **Model đặt ở `AiCredential.model` hay `AiCallRequest.model`?** **Mặc định: `AiCredential.model`** (D-2). Lý do: model là của key (067), ánh xạ từ `ResolvedAiCredential` là gán thẳng, `ClaudeCliProvider` không phải thêm luật vì đã từ chối mọi credential (fail closed, ADR-0039 mục 4). Đổi lại nếu sau này cần chọn model theo lần gọi độc lập với key (chưa có nhu cầu).
- [x] 2. **Điều kiện lùi sang JSON qua prompt?** **Mặc định: mọi 400 ở lần structured, trừ dấu hiệu hết hạn mức** (D-4). Lý do: chữ trong message lỗi phụ thuộc phiên bản LiteLLM/backend (D17), 400 không tốn token, tối đa thêm 1 request. Phương án khác: chỉ lùi khi message chứa `output_config` (chính xác hơn, dễ vỡ).
- [x] 3. **Nhớ "đã lùi" theo (base URL, model) trong bộ nhớ?** **Mặc định: không.** Lý do: thêm trạng thái và câu hỏi khi nào quên; giá của không nhớ chỉ là một request 400 mỗi lô. Xét lại nếu 070 thấy độ trễ đáng kể.
- [x] 4. **`maxRetries`?** **Mặc định: 0** (tường minh). Lý do: hàng đợi job đã retry có backoff (ADR-0012); retry ẩn trong SDK nhân đôi chi phí token và làm sai độ trễ đo ở 070.
- [x] 5. **`max_tokens` mặc định?** **Mặc định: 16 384, tuỳ chọn constructor `maxOutputTokens`**, không đưa vào port. Lý do: lô dịch tới 30 000 ký tự cần output lớn; SDK không ném "Streaming is required" vì luôn có `timeout` tường minh. Cần kiểm chứng ở 070 trên model thật (model sau alias có thể có trần thấp hơn → 400 hai lần → `process_failed`).
- [x] 6. **Timeout khi request không có `timeoutMs`?** **Mặc định: 300 000 ms** (bằng mặc định `timeoutSeconds` của CLI), tuỳ chọn constructor `defaultTimeoutMs`. 071 có thể truyền `timeoutMs` theo cấu hình.
- [x] 7. **Credential thiếu/sai dùng lý do nào?** **Mặc định: `credential_unsupported` kèm thông báo cố định** ("anthropic-api cần credential gồm token, baseUrl https và model"). Lý do: không thêm lý do thứ 5; đây là lỗi lập trình (071 kiểm `AiCredentialSource` trước). Phương án khác: lý do mới `credential_missing`.
- [x] 8. **Tên 4 lý do mới?** **Mặc định: `key_rejected`, `access_denied`, `rate_limited`, `unreachable`** — khớp phân loại kiểm thử kết nối của 068 (`AiConnectionResult`), để 071/078 dùng chung từ vựng.
- [x] 9. **Hết budget LiteLLM gộp vào `rate_limited`?** **Mặc định: có** (429, 402, `type` `billing_error`/`budget_exceeded`). Mã thật khi hết budget: Cần kiểm chứng (lần chạy thật ở 070/072 hoặc hỏi bên vận hành). 078 tách "tạm thời" và "hết hạn mức" nếu cần.
- [x] 10. **`model` trong kết quả: model gateway báo hay model đã yêu cầu?** **Mặc định: model gateway báo, hợp lệ thì dùng, không thì model đã yêu cầu** (đúng nghĩa port 066 "model thực tế nếu engine báo"). Khoá cache dùng model của key là việc của 071 (G16).
- [x] 11. **ADR mới hay bổ sung ADR-0039?** **Mặc định: ADR-0041 mới** (epic 11.10 mục 2), ADR-0039 chỉ thêm ghi chú (không superseded).

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit, TDD.)
1. **Port nới cộng thêm** (`ai-provider.port.ts`, `ai-call-failure.ts`): `AiCredential.model?`, `authHeader?`; 4 lý do mới. Sửa `ClaudeCliTranslator` (lý do mới → `process_failed`). Test: AC-16 (CLI từ chối credential có model; translator ánh xạ lý do mới), `pnpm typecheck`.
2. **Bộ hợp đồng nới cộng thêm** (`ai-provider.contract.ts`): `credential?`, `failDiagnostic?`. Test fake/CLI hiện có xanh không sửa.
3. **Provider khung** `anthropic-api-provider.ts` trong `infrastructure/anthropic-api/`, tái dùng client có rào: kiểm abort + credential, lần structured, parse output, model trả về. Test: AC-1, AC-2, AC-3, AC-6, AC-17.
4. **Ánh xạ lỗi, hạn toàn lần gọi, huỷ, không retry**. Test: AC-7, AC-8, AC-9, AC-10, AC-11.
5. **Lùi sang JSON qua prompt**. Test: AC-4, AC-5.
6. **T5 + hợp đồng + đóng gói**: export qua entry phụ; test AC-12, AC-13, AC-14 (chạy `runAiProviderContract`), AC-15 (test kiến trúc ai-core + core-translate).
7. **Docs**: ADR-0041 → Accepted khi review; bỏ "draft 069" ở `ubiquitous-language.md`, `bounded-contexts/ai-core.md`; dòng "069" trong mục "Hệ quả" của `docs/spikes/litellm-messages-api.md` ghi đã làm; roadmap/epic đánh dấu khi xong (orchestrator).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-11 | Analyst viết spec draft: provider `anthropic-api` ở entry phụ, tái dùng client có rào 064, structured output là cách chính, mọi 400 ở lần structured → lùi một lần sang JSON qua prompt, 4 lý do mới (`key_rejected`, `access_denied`, `rate_limited`, `unreachable`), model + kiểu header trong `AiCredential` (khớp `ResolvedAiCredential` của 067), bộ hợp đồng nới cộng thêm. 17 AC (unit/test kiến trúc), không e2e, Cần UI: không. 11 câu hỏi mở đều có mặc định. Sửa `ubiquitous-language.md`, `bounded-contexts/ai-core.md`, ghi chú ADR-0039; ADR-0041 nháp (Proposed) |
| GATE 1 | 2026-12-11 | Orchestrator tự duyệt theo quyền uỷ campaign: nhận cả 11 đề xuất mặc định. Không e2e (provider thư viện, không HTTP/UI): khoá hành vi bằng unit + test hợp đồng + test kiến trúc như spec ghi; bỏ bước 2 và 3 |
| 4 Implement | 2026-12-11 | Implementer làm đủ 7 bước kế hoạch, 6 commit code + 1 commit docs. `AnthropicApiProvider` ở entry phụ, tái dùng client có rào 064 (không đổi tên); hạn toàn lần gọi bằng controller gộp + đua, đọc response thô rồi tự parse; dấu hiệu hết hạn mức thắng mọi status; `ClaudeCliTranslator` dùng bảng lý do `satisfies` đủ lý do. Không nối composition root/job dịch (071). typecheck, test (301 file, 3191 test), build, e2e:lock:check xanh; không chạy e2e (không đổi hành vi người dùng). ADR-0041 vẫn Proposed (thêm mục ghi nhận triển khai), chuyển Accepted ở bước PR nếu user đồng ý |
| 6 Review | 2026-12-11 | APPROVE, sửa 1 should-fix + 4 nit (timeout kết nối của undici khi hạn provider chưa nổ → `timeout` với `network=timeout cause=<code>` thay `ms=<n>`; loader SDK ném đồng bộ vẫn ra `AiCallFailure`, huỷ trong lúc nạp SDK → `aborted`; base URL có query/hash → `credential_unsupported`; đổi tên biến che `stopped`; test `timeout` tường minh ở cả hai request khi lùi) |
| 5 Verify (sau review) | 2026-12-11 | Orchestrator tự chạy ở 9e1a675: typecheck exit 0, `pnpm test` 301 file / 3200 test pass, build xanh, `e2e:lock:check` OK (33 file). Không chạy `pnpm e2e` cục bộ (phiên cloud thiếu trình duyệt Playwright; story không có e2e); CI của PR #36 chạy bộ e2e |
| 7 PR | 2026-12-11 | Gộp vào PR nháp #36 của campaign sdk-admin-verify. ADR-0041 → Accepted, roadmap 069 ✅ (orchestrator duyệt theo quyền uỷ campaign) |
