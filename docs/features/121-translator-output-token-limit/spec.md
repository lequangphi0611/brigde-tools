# 121 — Trần output token và hạn thời gian của job dịch qua API

- Trạng thái: done
- Tool: translator (composition root phía dịch, `contexts/translation`, `contexts/operations` (vấn đề vận hành), log `[translate]`, web `features/issue-reader`, `features/queue`, `features/status`). Package chạm: `packages/ai-core` (cộng thêm vào port), `packages/core-translate` (lý do lỗi mới). **Không chạm worklog-assistant**
- Context: **Translation** (chính), AI core (port `AiProvider` cộng thêm `usage`, cờ chạm trần trên `AiCallFailure`), Operations (`statusProblems` bỏ qua lỗi mới như `input_too_large`)
- Cần UI: **có** (câu hướng dẫn mới trên trang issue và Hàng đợi; nhãn lỗi mới ở trang issue, Hàng đợi, `/status`). Đề xuất bước design **ngắn** (Câu hỏi 8)

> **Nguồn:** dòng 121 của `docs/product/roadmap.md` (nguyên văn: "Translator qua API: lô dịch lớn chạm `max_tokens` (16 384) → lỗi chung chung; user tạm nâng 32 768 thì chạy. Khối cấu hình riêng của translator trong `<dataDir>/config.json`: trần output token (mặc định 32 768) + hạn thời gian; lỗi riêng `output_too_large` và hết giờ có câu dễ hiểu chỉ khoá cần tăng (trang issue, Hàng đợi); dòng `[translate]` thêm `outTokens=` (không nội dung) để chốt con số thật sau khi chạy; so sánh với hướng giảm `maxInputChars` để sau khi có số đo. Chỉ tool dịch, không đụng worklog"). Phụ thuộc 069, 071, 006c (đã xong). Campaign `member-self-serve` mục 1: leo thang từ `/bugfix` sang `/feature` (đổi port `AiCallResult` thêm usage, lý do lỗi mới xuyên ai-core/core-translate/job, không retry khi chạm trần, copy UI mới). Spec không đổi quyết định sản phẩm của dòng roadmap.
>
> **Đã đọc (2026-12-16):** `CLAUDE.md`, `docs/product/tools/translator/README.md`, `.claude/campaigns/member-self-serve.md`, roadmap dòng 121 và 240, `docs/features/_template.md`; UL (Lỗi dịch, Thử lại, Lần gọi AI, Lỗi gọi AI, `AiTranslator`, lệnh `translate-parity`, Vấn đề vận hành, Lần gọi model cuối); `bounded-contexts/translation.md`, `bounded-contexts/ai-core.md`. Mã: `packages/ai-core/src/application/{ai-provider.port.ts,ai-call-failure.ts}`, `infrastructure/anthropic-api/anthropic-api-provider.ts` (`DEFAULT_MAX_OUTPUT_TOKENS = 16_384`, `readMessage`: `stop=max_tokens` → `bad_output`), `infrastructure/fake-ai-provider.ts`, `infrastructure/claude-cli/{cli-config.ts,claude-cli-runner.ts}`; `packages/core-translate/src/{infrastructure/ai-translator.ts,application/translation-failure.ts,application/caching-translator.ts,application/translator.port.ts}`; `apps/app/src/composition-root.ts` (`buildRealTranslationEngines`, `apiJobTranslator`, `apiProviderOptions`, `DRAFT_AI_PROVIDER_OPTIONS` 4096, `INSTRUCTION_REVIEW_PROVIDER_OPTIONS` 8192, `draftAiReasonOf` dòng 782–791), `shared/infrastructure/app-config.ts`; `tools/translator/contexts/translation/{application/translation-worker.ts,application/translate-line.ts,domain/retry-decision.ts,domain/translation-job.ts}`, `test-harness/routes.ts` (`FAILURE_REASONS`), `cli/translate-parity/parity-measure.ts`; web `features/issue-reader/{status-labels.ts,ContentBlock.tsx,IssueReader.tsx}`, `features/queue/QueueRow.tsx`, `features/status/status-labels.ts`. E2E đã khoá soát bằng grep: `008-issue-page.spec.ts` AC-8/AC-9 (khoá **nguyên văn** nhãn "Dịch lỗi (quá thời gian), thử lại lúc 10:01" bằng `toHaveText` trên `content-status`), `006b-translation-queue.spec.ts` AC-B1, `009-status-page.spec.ts` (dòng 266–271), `011-translate-now.spec.ts` (dòng 235, 402).

## User story
Là admin của Bridge Tools đang cho translator dịch qua API (LiteLLM), tôi muốn trần output token và hạn thời gian của job dịch nằm trong `config.json` (mặc định đủ cho issue dài), và khi một issue vẫn chạm trần hoặc hết giờ thì trang issue và Hàng đợi nói rõ chuyện gì xảy ra và khoá nào cần tăng, để tôi tự sửa được mà không phải đọc code hay đoán từ lỗi chung chung "kết quả dịch không hợp lệ".

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story.** 069 đặt `max_tokens` cố định 16 384 cho provider `anthropic-api`; 071 cho job dịch dùng provider đó với `timeoutSeconds` của cấu hình Claude CLI. 121 chỉ đổi tham số của **job dịch qua API** và cách báo lỗi; không đổi chia lô (`maxInputChars`, để sau khi có số đo theo roadmap), không đổi provider `claude-cli`.
2. **Hiện trạng gây lỗi chung chung (đã đọc code).** `AnthropicApiProvider.readMessage` ném `AiCallFailure("bad_output", …, "stop=max_tokens json=… mode=…")` khi `stop_reason = max_tokens`; `AiTranslator` map thành `TranslationFailure("bad_output")`; job **thử lại 3 lần** (mỗi lần tốn trọn 16 384 token output, cùng kết quả) rồi `failed`; UI hiện "Dịch lỗi (kết quả dịch không hợp lệ)". Cả lãng phí quota lẫn câu sai hướng. 121 sửa cả hai: lỗi riêng, **không thử lại** (D-4).
3. **Không thêm lý do vào `AiCallFailureReason` (ai-core dùng chung với worklog).** `draftAiReasonOf` của worklog (`composition-root.ts` dòng 782–791) trả nguyên `error.reason` ở nhánh `default`: thêm lý do mới vào union sẽ lọt sang worklog (đổi hành vi worklog, có thể vỡ kiểu `DraftAiFailureReason`). Roadmap nói "không đụng worklog". Chốt: `AiCallFailure` giữ `reason = "bad_output"` và thêm cờ chỉ đọc `outputLimitReached: boolean` (cộng thêm, mặc định `false`); chỉ `core-translate` đọc cờ để map sang lý do dịch mới `output_too_large` (D-2, D-3). Worklog thấy y như trước (`bad_output`), `translate-parity` cũng vậy (`parity-measure` đếm theo `reason`, báo cáo vẫn có `stop=max_tokens`).
4. **`core-translate` dùng chung với một tool dịch chat khác.** Thêm `output_too_large` vào `TranslationFailureReason` là thay đổi union công khai: tool kia nếu `switch` vét cạn sẽ lỗi kiểu khi nâng phiên bản. Chấp nhận (cùng kiểu với 070 thêm `detail`), ghi trong ADR-0051 nháp và `public-api.test.ts`. Tool kia không gửi `max_tokens` qua đường này nên không gặp lý do mới trừ khi dùng `AiTranslator` với `AnthropicApiProvider` (Câu hỏi 9).
5. **Hai khoá "hạn thời gian" dễ nhầm.** Provider `claude-cli` vẫn dùng `timeoutSeconds` của file cấu hình Claude CLI; job qua API chuyển sang khoá mới trong `config.json`. Lỗi `timeout` lưu ở `job.last_error` không ghi provider (không có cột), nên câu hướng dẫn của `timeout` nêu **cả hai** khoá theo cách dịch (D-6). Phương án lưu provider theo job (migration) bị loại vì quá cỡ cho S–M (Câu hỏi 5).
6. **Trần 32 768 chưa chắc đủ cho lô lớn nhất.** `maxInputChars` mặc định 30 000 ký tự tiếng Nhật; bản Việt có thể nhiều token hơn bản nguồn. 32 768 là con số user đã thử chạy được, không phải giới hạn chứng minh. Vì vậy thêm `outTokens=` vào log để chốt con số thật (roadmap) và giữ hướng giảm `maxInputChars` cho story sau. Model của key có thể có giới hạn output thấp hơn trần đặt: gateway trả 400 → provider lùi sang JSON qua prompt → lại 400 → `process_failed` (không phải `output_too_large`). **Cần kiểm chứng** trên LiteLLM thật (mục "Cần kiểm chứng").
7. **Trần cao kéo dài thời gian sinh.** 32 768 token ở ~50 token/giây ≈ 11 phút, vượt `timeoutSeconds` mặc định 300 giây mà job API đang dùng. Nếu chỉ nâng trần mà giữ 300 giây thì lỗi đổi từ "kết quả không hợp lệ" sang "quá thời gian". Do đó khối cấu hình có cả hạn thời gian, mặc định 900 giây (D-1, Câu hỏi 2).
8. **Cỡ: S–M, không cần tách.** Một tham số cấu hình đọc mỗi job, một cờ + một trường cộng thêm ở ai-core, một lý do mới ở core-translate và job, một hậu tố log, nhãn + câu hướng dẫn ở ba màn đã có. Không migration (lỗi lưu ở `job.last_error` dạng TEXT; `EngineRunRecord.outcome` là JSON trong setting). Không route mới ngoài thêm một giá trị vào route harness có sẵn.
9. **Không làm hỏng e2e đã khoá.** Nhãn badge của `timeout` ("quá thời gian") và `input_too_large` giữ nguyên; câu hướng dẫn là phần tử **riêng**, ngoài `content-status` và ngoài `queue-row-retry` (D-6). Đã soát 008 AC-8/AC-9, 006b AC-B1, 009, 011: không cần re-lock.
10. **Copy đổi là hành vi.** Nhãn và câu hướng dẫn mới là copy UI cần duyệt ở GATE design (README translator: đổi copy là đổi hành vi đã duyệt).

## Quyết định thiết kế (đề xuất, chốt ở GATE 1)

### D-1. Khối cấu hình `translator` trong `<dataDir>/config.json`
```json
{ "translator": { "maxOutputTokens": 32768, "timeoutSeconds": 900 } }
```
- `translator.maxOutputTokens`: số nguyên 1024–64000 (cùng miền với `--max-tokens` của `translate-parity`), mặc định **32 768**. Là `max_tokens` gửi gateway ở **mỗi lần gọi con** của job dịch qua API.
- `translator.timeoutSeconds`: số nguyên 10–1800 (cùng miền với `timeoutSeconds` của cấu hình CLI), mặc định **900**. Là hạn của **mỗi lần gọi con** của job dịch qua API (như `timeoutMs` hôm nay).
- Cả khối và từng khoá đều tuỳ chọn; khoá lạ trong khối bị bỏ qua (như phần còn lại của `config.json`).
- **Chỉ áp cho job dịch khi provider là `anthropic-api`.** Provider `claude-cli` không đổi (CLI không nhận `max_tokens`; hạn vẫn là `timeoutSeconds` của cấu hình Claude CLI). `translate-parity` không đổi (vẫn `--max-tokens`, mặc định 16 384 và `timeoutSeconds` của cấu hình CLI; Câu hỏi 4). Worklog không đổi (4096/8192 tường minh). `DEFAULT_MAX_OUTPUT_TOKENS` của ai-core giữ 16 384.
- Job qua API **thôi đọc** `timeoutSeconds` của cấu hình CLI; vẫn đọc `maxInputChars` từ đó (không đổi, nợ đã biết của 066).
- Tên kiểu phía app: `TranslationApiLimits { maxOutputTokens, timeoutSeconds }`; hàm thuần `parseTranslationApiLimits(raw)` (miền, mặc định, field lỗi) ở `apps/app/src/tools/translator/contexts/translation/infrastructure/` hoặc `shared/infrastructure/app-config.ts` (implementer chọn theo ADR-0028; khoá thuộc tool translator nên ưu tiên phía tool, `app-config.ts` chỉ gọi để kiểm lúc khởi động).

### D-2. Đọc khối: kiểm lúc khởi động, đọc lại mỗi lần chạy job
- **Khởi động:** `loadAppConfig` kiểm khối; sai → `config_invalid field=translator.maxOutputTokens` (hoặc `translator.timeoutSeconds`, `translator` khi khối không phải object), app không khởi động (như `translationQueue`).
- **Mỗi lần `select()` trả engine API rồi dịch:** đọc lại `<dataDir>/config.json` (đồng bộ, file nhỏ) và lấy khối. Admin tăng khoá rồi bấm "Dịch ngay"/"Dịch lại" là có hiệu lực, **không cần restart** (như cấu hình Claude CLI đọc lại mỗi job). Lỗi lúc chạy (file mất, không phải JSON, khối sai) → `TranslationFailure("not_configured", "Tệp config.json sai ở khối translator: …", detail = mã, field = "translator.<khoá>")`: job **chờ** như `not_configured` hôm nay (ADR-0012), không gọi gateway, không rơi về mặc định im lặng (Câu hỏi 3).
- Nhánh fake (`APP_ADAPTERS=fake`) không có file thật: dùng mặc định; unit test dùng `readFile` tiêm.

### D-3. AI core: `usage` trên kết quả, cờ chạm trần trên lỗi (cộng thêm)
- `AiCallResult` thêm `usage?: AiUsage`, `AiUsage = { outputTokens: number }` (số nguyên ≥ 0). Vắng khi provider không báo.
  - `anthropic-api`: lấy `usage.output_tokens` của body Messages API nếu là số nguyên ≥ 0 (giá trị khác → vắng). Không lấy gì khác của body.
  - `claude-cli`: lấy `usage.output_tokens` của envelope `result` nếu có và hợp lệ; không có → vắng. **Cần kiểm chứng** CLI thật có trường này.
  - `FakeAiProvider`: bước kịch bản nhận `usage?` (mặc định vắng).
- `AiCallFailure` thêm `readonly outputLimitReached: boolean` (tham số constructor tuỳ chọn, mặc định `false`; không đổi chữ ký hiện có cho bên gọi cũ). `anthropic-api` đặt `true` **chỉ** khi `stop_reason = "max_tokens"` (cả mode `output_config` lẫn `prompt`); `reason` vẫn `bad_output`, `diagnostic` vẫn `stop=max_tokens json=… mode=…` (không đổi). Mọi lỗi khác: `false`.
- `AiCallFailureReason` **không đổi** (Phản biện 3). Bộ hợp đồng `runAiProviderContract` không đổi (trường mới tuỳ chọn).

### D-4. core-translate và job: lý do `output_too_large`, không thử lại
- `TranslationFailureReason` thêm `output_too_large`. `aiTranslationErrorOf`: `AiCallFailure` `bad_output` có `outputLimitReached` → `TranslationFailure("output_too_large", messages.output_too_large, undefined, diagnostic)`. `AiTranslationMessages` thêm khoá `output_too_large`: `AI_TRANSLATION_MESSAGES` "Bản dịch vượt giới hạn output token của model"; bản message của `ClaudeCliTranslator` thêm câu tương ứng (CLI hiện không đặt cờ nên không gặp).
- Một lần gọi con chạm trần → cả yêu cầu lỗi, các lô sau **không** được gọi, không trả một phần (invariant hiện có).
- `TranslationResult` thêm `outputTokens?: number` = **lớn nhất** `usage.outputTokens` trong các lần gọi con của yêu cầu (con số so với trần mỗi lần gọi). Không lần nào báo → vắng. `CachingTranslator`: trúng cache hết → vắng; trúng một phần → giá trị của lần gọi inner.
- `JobErrorCode` thêm `output_too_large`. `retryDecision("output_too_large")` → `fail` ngay, như `input_too_large` (không thử lại khi chạm trần, campaign). "Dịch ngay" (011) mở lại job `failed` này như mọi job `failed`; "Dịch lại" ở Hàng đợi cũng vậy.
- `EngineRunRecord.outcome` nhận `output_too_large` (job có gọi engine). `statusProblems`: `engine_failed` **không** tính `output_too_large` (lỗi của một issue, engine vẫn chạy), như `input_too_large`.
- Harness: `/__test__/translator/failures` nhận `reason: "output_too_large"` (thêm vào `FAILURE_REASONS`); không route mới.

### D-5. Dòng `[translate]`
- `OK` thêm ` outTokens=<n>` **ngay trước** ` provider=…` khi `TranslationResult.outputTokens` có giá trị; vắng khi `engine=skipped` hoặc provider không báo. Ví dụ: `[translate] OK job=7 segments=3 chars=41210 engine=called attempt=1 ms=412345 outTokens=27311 provider=anthropic-api`.
- `FAIL … reason=output_too_large attempt=1/3 … provider=anthropic-api` (không có `RETRY` cho lý do này). Không thêm `outTokens=` cho dòng lỗi (con số bằng trần đang đặt).
- Chỉ số và mã: không nội dung, không model, không base URL. Cập nhật bảng ở `docs/operations/README.md`.

### D-6. UI: nhãn và câu hướng dẫn (đề xuất cho designer, copy chốt ở GATE design)
- **Nhãn** mới cho `output_too_large`: trang issue `errorReasonLabel` "bản dịch vượt giới hạn độ dài" → badge `Dịch lỗi (bản dịch vượt giới hạn độ dài)` (`data-status="failed"`, `data-error-code="output_too_large"`, không "thử lại"); Hàng đợi cùng nhãn trong badge `Dịch lỗi (…)` + mã `output_too_large`; `/status` `QUEUE_REASONS.output_too_large` = { label "Bản dịch vượt giới hạn độ dài", hint câu dưới }, `engineState`/`engineBadge` coi như `input_too_large` (trung tính "Bản dịch vượt giới hạn độ dài"), `engineNote` "Lỗi của một issue, … vẫn chạy bình thường." theo provider. Nhãn `timeout`, `input_too_large` giữ nguyên.
- **Câu hướng dẫn** (chỉ cho hai mã `output_too_large` và `timeout`):
  - `output_too_large`: "Bản dịch dài hơn giới hạn output token của model. Tăng `translator.maxOutputTokens` trong `config.json` (mặc định 32768, tối đa 64000) rồi bấm Dịch ngay."
  - `timeout`: "Lần gọi model quá thời gian cho phép. Dịch qua API (LiteLLM): tăng `translator.timeoutSeconds` trong `config.json`. Dịch qua Claude CLI: tăng `timeoutSeconds` trong file cấu hình Claude CLI."
  - Trang issue: phần tử `translation-error-hint` (`data-error-code` = mã), **một** lần mỗi trang/panel (job theo issue nên mọi khối chung một lỗi), **chỉ admin** (member không sửa được cấu hình; Câu hỏi 6), ngoài `content-status`. Vị trí do designer chọn.
  - Hàng đợi (chỉ admin, 061): phần tử `queue-row-hint` trong hàng của job có `lastError` là một trong hai mã (nhóm đang chờ thử lại và nhóm lỗi), ngoài `queue-row-retry`.

## Acceptance criteria

```gherkin
Scenario: AC-1 Job dịch qua API gửi trần output token mặc định 32 768
  Given provider AI của app là "anthropic-api", credential của app dùng được
  And `config.json` không có khối `translator`
  When một job dịch chạy
  Then mỗi lần gọi Messages API có `max_tokens` = 32768
  And hạn của mỗi lần gọi là 900 giây (không còn lấy `timeoutSeconds` của cấu hình Claude CLI)

Scenario: AC-2 Khối `translator` đặt trần và hạn, đọc lại mỗi job
  Given `config.json` có `"translator": { "maxOutputTokens": 40000, "timeoutSeconds": 1200 }`
  When một job dịch qua API chạy
  Then `max_tokens` = 40000 và hạn mỗi lần gọi = 1200 giây
  When admin sửa file thành `"maxOutputTokens": 50000` mà không restart rồi một job khác chạy
  Then lần gọi của job đó có `max_tokens` = 50000

Scenario: AC-3 Khối `translator` sai
  Given `config.json` có `translator.maxOutputTokens` = 500 (hoặc 64001, 1.5, "32768"), hoặc `translator.timeoutSeconds` ngoài 10–1800, hoặc `translator` không phải object
  When app khởi động
  Then khởi động thất bại với `config_invalid field=translator.maxOutputTokens` (tương ứng `translator.timeoutSeconds`, `translator`)
  Given app đang chạy và file bị sửa sai như trên
  When một job dịch qua API chạy
  Then job chờ `not_configured` (`[translate] WAIT … reason=not_configured provider=anthropic-api`), không có lần gọi gateway nào
  And thông báo lỗi chỉ nêu tên khoá, không nêu giá trị

Scenario: AC-4 Provider Claude CLI, translate-parity và worklog không đổi
  Given provider AI của app là "claude-cli" và `config.json` có khối `translator`
  When một job dịch chạy
  Then lần gọi Claude CLI dùng hạn `timeoutSeconds` của cấu hình Claude CLI như trước
  And `translate-parity` không có `--max-tokens` vẫn gửi `max_tokens` = 16384
  And provider của AI soạn nháp và xem lại instruction (worklog) vẫn gửi 4096 và 8192

Scenario: AC-5 Provider anthropic-api đánh dấu chạm trần
  Given gateway trả message `stop_reason: "max_tokens"` (ở lần structured hoặc lần lùi JSON qua prompt)
  When provider `anthropic-api` xử lý
  Then ném `AiCallFailure` có `reason` = "bad_output", `outputLimitReached` = true, `diagnostic` bắt đầu bằng "stop=max_tokens"
  And mọi lỗi khác (JSON hỏng, không có text, `refusal`, HTTP, timeout) có `outputLimitReached` = false
  And AI soạn nháp của worklog gặp lỗi đó vẫn nhận lý do như trước (`bad_output`)

Scenario: AC-6 Dịch qua AI core báo `output_too_large` và dừng
  Given một yêu cầu dịch chia làm 3 lô, lần gọi lô 2 ném `AiCallFailure("bad_output")` có `outputLimitReached`
  When `AiTranslator` dịch
  Then ném `TranslationFailure` có `reason` = "output_too_large", message "Bản dịch vượt giới hạn output token của model"
  And lô 3 không được gọi, không có kết quả một phần
  And `bad_output` không có cờ vẫn thành `TranslationFailure("bad_output")` như trước

Scenario: AC-7 Job chạm trần không thử lại
  Given job dịch lỗi `output_too_large` ở lần thử 1 (`maxAttempts` = 3)
  When worker xử lý
  Then job sang `failed` ngay với `last_error` = "output_too_large", không hẹn thử lại
  And log có `[translate] FAIL job=<id> reason=output_too_large attempt=1/3 ms=… provider=anthropic-api`
  And "Lần gọi model cuối" ghi `outcome` = "output_too_large", không sinh vấn đề vận hành `engine_failed`

Scenario: AC-8 Số token output thật trong kết quả
  Given gateway trả body có `usage.output_tokens` = 27311
  When provider `anthropic-api` trả kết quả
  Then `AiCallResult.usage.outputTokens` = 27311
  And body không có `usage`, hoặc `output_tokens` không phải số nguyên ≥ 0 → `usage` vắng
  Given một yêu cầu dịch 3 lô có `outputTokens` 1200, 27311, (không báo)
  When `AiTranslator` dịch xong
  Then `TranslationResult.outputTokens` = 27311
  And trúng cache hết thì `outputTokens` vắng; trúng một phần thì bằng giá trị của lần gọi inner

Scenario: AC-9 Dòng `[translate] OK` có `outTokens=`
  Given job dịch qua API xong với `outputTokens` = 27311
  Then log có `[translate] OK job=<id> segments=… chars=… engine=called attempt=1 ms=… outTokens=27311 provider=anthropic-api`
  And job trúng cache hết (`engine=skipped`) hoặc provider không báo usage: dòng OK không có `outTokens=`
  And dòng không chứa nội dung, model, base URL

Scenario: AC-10 Trang issue: chạm trần, admin thấy khoá cần tăng
  Given admin đăng nhập, issue I_A có job lỗi `output_too_large` (harness nạp lỗi)
  When admin mở trang issue I_A
  Then mỗi khối nội dung có `content-status` `data-status="failed"`, `data-error-code="output_too_large"`, chữ bắt đầu "Dịch lỗi (" và không có "thử lại"
  And có đúng một `translation-error-hint` `data-error-code="output_too_large"` chứa "translator.maxOutputTokens" và "config.json"

Scenario: AC-11 Trang issue: hết giờ, admin thấy hai khoá theo cách dịch
  Given admin đăng nhập, issue I_A có job lỗi `timeout` đang chờ thử lại
  When admin mở trang issue I_A
  Then `content-status` giữ nguyên chữ "Dịch lỗi (quá thời gian), thử lại lúc 10:01" (như 008 AC-8)
  And có đúng một `translation-error-hint` `data-error-code="timeout"` chứa "translator.timeoutSeconds" và "timeoutSeconds" của file cấu hình Claude CLI

Scenario: AC-12 Member không thấy câu hướng dẫn cấu hình
  Given member có quyền translator trên project của I_A, I_A có job lỗi `output_too_large`
  When member mở trang issue I_A
  Then thấy `content-status` `data-error-code="output_too_large"`
  And không có `translation-error-hint`

Scenario: AC-13 Lỗi khác không có câu hướng dẫn
  Given issue I_A có job lỗi `input_too_large` (hoặc `process_failed`, `bad_output`)
  When admin mở trang issue I_A
  Then không có `translation-error-hint`

Scenario: AC-14 Hàng đợi: chạm trần và hết giờ có câu hướng dẫn
  Given issue F có job lỗi `timeout` đang chờ thử lại và issue G có job `failed` `output_too_large`
  When admin mở `/queue`
  Then hàng G nằm trong nhóm lỗi, badge "Dịch lỗi (…)" có nhãn của `output_too_large`, có mã `output_too_large`, và `queue-row-hint` chứa "translator.maxOutputTokens"
  And hàng F có `queue-row-retry` như trước và `queue-row-hint` chứa "translator.timeoutSeconds"
  And hàng lỗi `input_too_large` không có `queue-row-hint`

Scenario: AC-15 Dịch lại sau khi chạm trần
  Given issue G có job `failed` `output_too_large`
  When admin bấm "Dịch lại" ở hàng G trên `/queue` và hàng đợi chạy (lần dịch này thành công)
  Then trang issue G hiện bản dịch, không còn `content-status` lỗi và `translation-error-hint`

Scenario: AC-16 Tình trạng: lần gọi model cuối chạm trần là lỗi của một issue
  Given lần gọi model cuối có `outcome` = "output_too_large"
  When admin mở `/status`
  Then khối "Lần gọi model cuối" có huy hiệu trung tính và câu chứa mã `output_too_large` (không phải "Lỗi không rõ")
  And mục "Tình trạng" ở sidebar không có huy hiệu cảnh báo vì lý do này
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | unit | `apps/app/src/composition-root.test.ts` (hoặc file test của `buildRealTranslationEngines`, `createApiProvider` ghi tuỳ chọn) |
| AC-2 | unit | như AC-1 + test của `parseTranslationApiLimits` (`readFile` tiêm) |
| AC-3 | unit | `apps/app/src/shared/infrastructure/app-config.test.ts`; test selector (lỗi lúc chạy → `not_configured`) |
| AC-4 | unit | test selector (nhánh `claude-cli`), test `apiProviderOptions`/parity, test `DRAFT_AI_PROVIDER_OPTIONS`/`INSTRUCTION_REVIEW_PROVIDER_OPTIONS` |
| AC-5 | unit | `packages/ai-core/src/infrastructure/anthropic-api/anthropic-api-provider.test.ts`; test `draftAiReasonOf` |
| AC-6 | unit | `packages/core-translate/src/infrastructure/ai-translator.test.ts` |
| AC-7 | unit | `retry-decision.test.ts`, `translation-worker.test.ts`, `status-problems.test.ts` |
| AC-8 | unit | `anthropic-api-provider.test.ts`, `claude-cli-provider.test.ts`, `ai-translator.test.ts`, `caching-translator.test.ts` |
| AC-9 | unit | `translate-line.test.ts`, `translation-worker.test.ts` |
| AC-10 | e2e | `e2e/specs/121-translator-output-token-limit.spec.ts` |
| AC-11 | e2e | `e2e/specs/121-translator-output-token-limit.spec.ts` |
| AC-12 | e2e | `e2e/specs/121-translator-output-token-limit.spec.ts` |
| AC-13 | e2e | `e2e/specs/121-translator-output-token-limit.spec.ts` |
| AC-14 | e2e | `e2e/specs/121-translator-output-token-limit.spec.ts` |
| AC-15 | e2e | `e2e/specs/121-translator-output-token-limit.spec.ts` |
| AC-16 | e2e | `e2e/specs/121-translator-output-token-limit.spec.ts` |

Re-lock e2e đã khoá: **không cần** (Phản biện 9). Chạy toàn bộ e2e để xác nhận.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`, đã ghi nháp): "Giới hạn gọi API của dịch" `TranslationApiLimits` (`translator.maxOutputTokens`, `translator.timeoutSeconds`); "Chạm trần output" (`AiCallFailure.outputLimitReached`, lý do dịch `output_too_large`); "Usage của lần gọi AI" `AiUsage` (`outputTokens`). Cập nhật dòng Lỗi dịch, Thử lại, Lần gọi AI, Lỗi gọi AI, Vấn đề vận hành.
- Aggregate / invariant / event thay đổi: `TranslationJob` nhận `last_error = output_too_large` (lỗi hẳn, không thử lại). Không event mới. Invariant "một lần gọi con lỗi → cả yêu cầu lỗi" áp cho lý do mới.
- Port mới hoặc đổi: `AiProvider` (cộng thêm `AiCallResult.usage?`, `AiCallFailure.outputLimitReached`); `Translator` (cộng thêm `TranslationResult.outputTokens?`, `TranslationFailureReason` thêm `output_too_large`). Không port phía app mới (đọc `config.json` là việc của composition root).
- ADR cần viết: `docs/architecture/adr/0051-translation-api-output-limit.md` (Proposed, đã viết nháp): khối `translator` trong `config.json` đọc lại mỗi job, cờ thay vì lý do AI mới, lý do dịch `output_too_large` không thử lại. Bổ sung tham chiếu ở ADR-0041/0042 khi implement (không sửa nội dung đã Accepted).

## UI (nếu có)
Canvas: https://claude.ai/artifact/BHUyFqKnNtnERichYnzKRg (artboard: Main, IssueTimeoutDark, IssuePanel, IssueMember, Queue, QueueNarrow, Status). Chốt GATE 2 (orchestrator, quyền uỷ campaign). Chỗ nào khác D-6 thì mục này thắng.

**Trang issue + panel 112.** Một hộp `Notice` (biến thể mặc định, `role="note"`, `data-testid="translation-error-hint"`, `data-error-code`), render **đúng một lần** cho cả trang/panel: ngay dưới `<header>` (tiêu đề + "Dịch ngay") và dưới `translate-now-error` nếu có; trên `issue-closed`/`issue-unlistened`/`issue-queue-paused` và trên tiêu đề cột "Tiếng Việt / Bản gốc". Hiện khi: admin (`useIsAdmin`) **và** khối đầu tiên có job `failed`/`retrying` với `lastError` ∈ {`output_too_large`, `timeout`}. Job `running`/`queued` → không hiện. Tiêu đề hộp: `Cách khắc phục lỗi dịch`. Ngoài mọi `content-status`.

**Hàng đợi.** `<p class="t-meta">` `data-testid="queue-row-hint"` `data-error-code=<mã>`, phần tử cuối của lưới `.row`, `grid-column: 1 / -1`, `max-width: var(--measure)`, màu `--ink-muted`; dưới title/meta/cột trạng thái, trên hộp xác nhận và `queue-row-error`; anh em của `queue-row-retry` (không lồng). Áp cho nhóm "Đang chờ" (retrying) và "Lỗi". Không có tiêu đề.

**/status.** `output_too_large` hiển thị như nhánh `input_too_large` trong `EngineLast`: huy hiệu trung tính, `data-state="ok"`, một dòng `status-engine-outcome`.

**Copy chính xác** (phần trong backtick render `<code>`):
| Chỗ | Copy |
|---|---|
| `errorReasonLabel("output_too_large")` | `bản dịch vượt giới hạn độ dài` |
| Badge trang issue / Hàng đợi | `Dịch lỗi (bản dịch vượt giới hạn độ dài)` |
| `/status` `QUEUE_REASONS.output_too_large.label`, `engineBadge` | `Bản dịch vượt giới hạn độ dài` |
| `/status` outcome (API) | ``Lúc 10:00 · mã `output_too_large` · qua API (LiteLLM). Lỗi của một issue, API (LiteLLM) vẫn chạy bình thường.`` |
| `/status` outcome (CLI / bản ghi cũ) | `… Lỗi của một issue, Claude CLI vẫn chạy bình thường.` |
| Hint `output_too_large` (`errorHint`) | ``Bản dịch dài hơn giới hạn output token của model. Tăng `translator.maxOutputTokens` trong `config.json` (mặc định 32768, tối đa 64000) rồi dịch lại issue; không cần khởi động lại app.`` |
| Hint `timeout` (`errorHint`) | ``Lần gọi model quá thời gian cho phép. Dịch qua API (LiteLLM): tăng `translator.timeoutSeconds` trong `config.json`. Dịch qua Claude CLI: tăng `timeoutSeconds` trong file cấu hình Claude CLI.`` |
| `/status` `API_ENGINE_NOTES.timeout` (sửa cùng story, chưa e2e nào khoá) | ``Job tự thử lại theo lịch. Tăng `translator.timeoutSeconds` trong `config.json` nếu lặp lại.`` |
| `/status` `QUEUE_REASONS.timeout.hint` | = `errorHint("timeout")` |

Một hàm `errorHint(code)` dùng chung (trang issue, Hàng đợi, `QUEUE_REASONS.*.hint`); mã khác → `null`. Badge `timeout` ("quá thời gian", kèm "thử lại lúc …") và `input_too_large` giữ nguyên chữ.

**data-testid:** mới `translation-error-hint`, `queue-row-hint` (cả hai có `data-error-code`). Giữ nguyên: `content-status`, `queue-row`, `queue-row-retry`, `queue-retry`, `status-engine-last`, `status-engine-outcome`, `status-engine-provider`.

**Token:** chỉ dùng token có sẵn (`--surface-1`, `--code-surface`, `--ink`, `--ink-muted`, `--radius-lg`, `--space-*`, `--measure`); không thêm token.

**Nợ ngoài phạm vi:** hằng `CLAUDE_UNUSED` trong `e2e/specs/072-provider-aware-diagnose.spec.ts` (đã khoá) còn câu "Job API vẫn đọc … timeoutSeconds …", sau 121 không còn đúng. Ngoài quyền uỷ re-lock của campaign → giữ nguyên chữ, chờ user quyết đổi + re-lock.

## Ngoài phạm vi
- Giảm/đổi `maxInputChars`, chia lô theo token hay ước lượng output trước khi gọi (roadmap: để sau khi có số đo `outTokens=`).
- Tự chia nhỏ lô và thử lại khi chạm trần.
- Trần output/hạn cho provider `claude-cli` (`CLAUDE_CODE_MAX_OUTPUT_TOKENS` hay tương đương).
- Chỉnh khối `translator` từ UI (trang Cài đặt AI), hiện giá trị đang dùng trên `/status`.
- Đổi `translate-parity` (Câu hỏi 4), đổi bất cứ gì của worklog-assistant.
- Lưu provider theo job để câu `timeout` chỉ nêu một khoá (Câu hỏi 5).
- `inTokens`/chi phí trên log.

## Cần kiểm chứng
1. **LiteLLM trả `usage.output_tokens` ở body `/v1/messages`** (định dạng Anthropic). Cách kiểm: sau khi deploy, một job qua API có dòng `[translate] OK … outTokens=<n>`; không có `outTokens=` ở mọi dòng OK `engine=called` → gateway không trả `usage`, ghi vào spec và không coi là lỗi (trường tuỳ chọn).
2. **Model của key nhận `max_tokens` = 32 768.** User báo đã chạy với 32 768. Cách kiểm: `pnpm -s translate-parity <mẫu> --max-tokens 32768` → `report.json` không có lỗi 400 phía API; nếu model chỉ nhận ít hơn, job sẽ lỗi `process_failed` (`status=400` trong `diagnostic`), hạ `translator.maxOutputTokens`.
3. **`claude -p --output-format json` có `usage.output_tokens` trong envelope `result`.** Cách kiểm: `pnpm -s translate-issue <file>` với log `[translate]`, hoặc chạy CLI tay xem JSON; không có thì `outTokens=` vắng với provider `claude-cli` (chấp nhận).
4. **Thời gian sinh ~30 000 token qua gateway của công ty** (để chốt mặc định 900 giây). Cách kiểm: `ms=` trên dòng OK có `outTokens=` lớn sau vài ngày chạy.

## Câu hỏi mở
(Orchestrator có quyền uỷ: mỗi câu có đề xuất mặc định để chốt.)
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 1. Tên và vị trí khối: `translator.maxOutputTokens` / `translator.timeoutSeconds` phẳng trong `config.json`, hay lồng `translator.api.{…}` cho rõ là chỉ áp khi dịch qua API? **Đề xuất mặc định: phẳng** `translator.maxOutputTokens`, `translator.timeoutSeconds`; ghi rõ "chỉ áp khi dịch qua API (LiteLLM)" trong `docs/operations/README.md` và câu hướng dẫn. Lý do: khoá ngắn, dễ gõ đúng khi đọc câu hướng dẫn; tool chưa có khoá dịch nào khác trong `config.json`.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 2. Mặc định `translator.timeoutSeconds`? **Đề xuất mặc định: 900 giây** (miền 10–1800). Lý do: Phản biện 7 (32 768 token có thể mất > 10 phút); 900 là giá trị đã dùng trên Windows trong spike `docs/spikes/claude-cli-windows.md`. Hệ quả: admin đã nâng `timeoutSeconds` của cấu hình CLI > 900 cho job API sẽ thấy hạn giảm; ghi vào ghi chú nâng cấp ở `docs/operations/README.md`.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 3. Khối sai khi đang chạy: job chờ `not_configured` hay dùng mặc định? **Đề xuất mặc định: chờ `not_configured`** (D-2). Lý do: cùng cách với cấu hình Claude CLI hỏng (071 D-4: không rơi im lặng), admin thấy ngay ở trang issue "Claude CLI chưa được cấu hình"/`/status`; dùng mặc định im lặng sẽ che lỗi gõ.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 4. `translate-parity` có theo khối `translator` không? **Đề xuất mặc định: không** (giữ `--max-tokens`, mặc định 16 384). Lý do: lệnh có cờ riêng, mở DB chỉ đọc, đổi là ngoài phạm vi; ghi vào hướng dẫn tool: so parity với cùng trần của job thì chạy `--max-tokens 32768`.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 5. Câu hướng dẫn của `timeout` nêu cả hai khoá (không biết provider của lần lỗi) hay lưu provider theo job (migration)? **Đề xuất mặc định: nêu cả hai khoá** (D-6). Lý do: không migration, không đổi aggregate; câu ngắn có điều kiện "Dịch qua API… / Dịch qua Claude CLI…" đủ rõ.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 6. Member có thấy câu hướng dẫn không? **Đề xuất mặc định: không, chỉ admin.** Lý do: member không sửa được `config.json`; badge lỗi vẫn hiện cho member như hôm nay.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 7. `outTokens=` là lớn nhất hay tổng các lần gọi con? **Đề xuất mặc định: lớn nhất** (D-4, D-5). Lý do: con số dùng để chốt trần mỗi lần gọi (mục đích của roadmap); tổng không so được với trần.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 8. Có cần bước design? **Đề xuất mặc định: có, ngắn** (vị trí `translation-error-hint` trên trang issue/panel 112 và trong hàng Hàng đợi, chốt copy D-6). Nếu designer không có gì thêm, dùng nguyên D-6.
- [x] (chốt theo đề xuất mặc định, GATE 1 uỷ quyền campaign) 9. Tool dịch chat dùng chung `core-translate`: báo trước việc union `TranslationFailureReason` thêm `output_too_large`? **Đề xuất mặc định: ghi trong ADR-0051 và mục "Cần user xác nhận cuối chiến dịch"**, không chặn story.

## Kế hoạch implement
(Mỗi bước một commit `feat(<ctx>): … (121)`, TDD.)
1. **ai-core (port):** `AiUsage`, `AiCallResult.usage?`; `AiCallFailure` thêm `outputLimitReached` (tham số tuỳ chọn cuối, mặc định `false`); `FakeAiProvider` nhận `usage?` ở bước kịch bản; export qua `index.ts`. Test: hợp đồng vẫn xanh, Fake trả `usage`.
2. **ai-core (`anthropic-api`):** `readMessage` đặt `outputLimitReached` khi `stop=max_tokens` (hai mode), đọc `usage.output_tokens` hợp lệ. **`claude-cli`:** runner/provider đọc `usage.output_tokens` của envelope nếu hợp lệ. Test AC-5, AC-8 (phần provider). Kiểm `draftAiReasonOf` vẫn trả `bad_output` (AC-5).
3. **core-translate:** `TranslationFailureReason` + `output_too_large`; `AiTranslationMessages` + khoá mới (cả bản CLI); `aiTranslationErrorOf` đọc cờ; `TranslationResult.outputTokens?` (lớn nhất qua các lô) và `CachingTranslator` truyền qua. Cập nhật `public-api.test.ts`. Test AC-6, AC-8 (phần dịch).
4. **Translation domain/application (app):** `JobErrorCode` + `output_too_large`; `retryDecision` fail ngay; `TranslateOutcome.ok.outTokens?` và `formatTranslateLine`; worker truyền `result.outputTokens`. `statusProblems` bỏ qua `output_too_large`. Test AC-7, AC-9.
5. **Cấu hình + composition root:** `parseTranslationApiLimits` (miền, mặc định, field), kiểm trong `loadAppConfig` (AC-3 khởi động); `buildRealTranslationEngines` nhận `dataDir`/đường dẫn `config.json` + `readFile`, mỗi lần dịch API đọc lại khối, lỗi → `not_configured`; `apiJobTranslator` dựng provider với `maxOutputTokens`, `defaultTimeoutMs` từ khối (không dùng `timeoutSeconds` CLI). Nhánh fake dùng mặc định. Test AC-1…AC-4.
6. **Harness:** `FAILURE_REASONS` thêm `output_too_large`.
7. **Web:** nhãn `output_too_large` (`issue-reader/status-labels.ts`, `status/status-labels.ts` gồm `engineState`/`engineBadge`/`engineNote`/API notes); câu hướng dẫn (hàm thuần `errorHint(code)` dùng chung trang issue + Hàng đợi, trong `apps/app/web/src/tools/translator/shared/`); `translation-error-hint` (admin, một lần mỗi trang/panel), `queue-row-hint`. Theo kết quả design. E2E AC-10…AC-16 xanh.
8. **Docs:** `docs/operations/README.md` (khối `translator` trong `config.json`, dòng `[translate]` `outTokens=`, `reason=output_too_large`, ghi chú nâng cấp hạn 900 giây), `docs/spikes/diagnose.md` (khoá lạ/miền `config.json`, mục kiểm dịch qua API: đọc `outTokens=`), hướng dẫn tool translator (Hệ ngoài: LiteLLM dùng khối `translator`; Dòng log; Lệnh riêng: gợi ý `--max-tokens 32768` cho parity), UL/bounded context (chuyển "draft" sang chính thức), ADR-0051 → Accepted khi user duyệt.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 16 AC (9 unit, 7 e2e), Cần UI có (design ngắn), 9 câu hỏi mở có đề xuất mặc định; UL, `bounded-contexts/translation.md`, `bounded-contexts/ai-core.md` ghi nháp; ADR-0051 Proposed. Không re-lock e2e đã khoá. |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (quyền uỷ toàn bộ, campaign member-self-serve): chốt 9 câu hỏi mở theo đề xuất mặc định; spec approved. |
| 2 Design + GATE 2 | 2026-12-16 | designer: canvas https://claude.ai/artifact/BHUyFqKnNtnERichYnzKRg. Orchestrator tự duyệt (uỷ quyền): nhận đuôi câu hint "dịch lại issue; không cần khởi động lại app", tiêu đề hộp, `data-error-code` trên `queue-row-hint`, sửa copy timeout ở /status; câu khoá trong 072 để nợ (ngoài quyền re-lock). |
| 4 Implement | 2026-12-16 | implementer: 6 commit (ai-core usage + `outputLimitReached`, core-translate `output_too_large`/`outputTokens`, retry + `outTokens=`, khối `translator` của config.json, UI hint, docs). `TranslationApiLimits` đặt ở `shared/infrastructure` (shared không import tools; tiền lệ `translationQueue`). |
| 5 Verify | 2026-12-16 | orchestrator `pnpm verify` xanh: 6555 unit, lock OK 64 file, 631 e2e. |
| 6 Review | 2026-12-16 | reviewer APPROVE, 0 must-fix. Đã sửa should-fix (test `draftAiReasonOf` với cờ) + nit docs (translation.md, ADR-0051/README: `translate-parity` đổi mã `translate:output_too_large`). Để lại nit: chuyển parser về phía tool (validator tiêm vào `loadAppConfig`); gộp `HintText`/`RichText`; copy `engineNote` timeout nhánh CLI nêu cả hai khoá. |
| 7 Đóng | 2026-12-16 | spec done, roadmap ✅; ADR-0051 giữ Proposed chờ user. PR gộp cuối campaign (user tạm dừng campaign sau 121). |
