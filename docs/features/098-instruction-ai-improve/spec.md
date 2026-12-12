# 098 — Cải thiện instruction bằng AI (chỉ đề xuất)

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Logging Rules** (`tools/worklog-assistant/contexts/logging-rules`: hàm thuần cho prompt và đầu ra AI, use case xem lại instruction, port gọi AI mới của Logging Rules). Gọi AI bằng key cá nhân (073) qua adapter ở composition root, theo mẫu của 095 (ADR-0046). **Không migration, không đổi** `SaveRuleSet`, hợp đồng `/rules` và `/rule-sets*` của 093/094, Worklog, `packages/*`, Kho bí mật AI. Web: mở rộng ô Instruction trên trang `/worklog-assistant/rules` (094)
- Cần UI: **có**: nút icon cạnh ô Instruction + hộp thoại kết quả (danh sách vấn đề, so sánh cũ/mới, Dùng / sửa / Bỏ). Mục UI để trống chờ designer (yêu cầu ở D-9)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 098 (M3, cỡ S, phụ thuộc 094, 095), mục "Xong khi" của M3 ("Cải thiện bằng AI không bao giờ tự lưu, và chỉ đổi instruction"), ràng buộc MVP (098 nằm trong MVP, chỉ cắt khi user đồng ý). Nền: spec 094 (D-2 instruction, D-6 `PUT /rules` với `ruleSetId` + `instruction`, D-9 "chỗ để nút Cải thiện bằng AI"), spec 095 (D-4 đầu ra có cấu trúc + kiểm lại bằng code, D-7 port + adapter key cá nhân, D-10 harness AI giả), spec 073 D-10 (thiếu key → Notice + nút `/account/ai-key`), ADR-0045 (phiên bản bất biến), ADR-0046 (AI có ràng buộc, code là chốt chặn).

## User story
Là một người dùng được cấp Worklog Assistant, tôi muốn bấm một nút cạnh ô Instruction để AI sắp xếp lại instruction của tôi, chỉ ra chỗ thiếu, mâu thuẫn, mơ hồ (có đối chiếu với bảng ánh xạ) và đề xuất một bản viết lại, để tôi xem so sánh rồi tự quyết dùng, sửa hay bỏ, mà không có gì được lưu hay bảng ánh xạ bị đổi khi tôi chưa đồng ý.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`, HEAD `35e899c`)
- **Instruction (094):** `domain/instruction.ts` (`normalizeInstruction`: NFC, `\r\n`/`\r`→`\n`, trim; `parseInstruction`: `invalid_text`, `too_long` > `MAX_INSTRUCTION_LENGTH` 4000 code point). Web có bản chép `features/rules/instruction.ts` (cùng bảng ca test). Lưu: `PUT /rules` thân `{ baseVersion, rows, ruleSetId?, instruction? }`, mỗi lần lưu có thay đổi = phiên bản mới; response giữ hình dạng 093 (web tự chuẩn hoá instruction đã gửi).
- **Trang rule (094):** `features/rules/InstructionBlock.tsx` (textarea `worklog-rules-instruction`, bộ đếm `worklog-rules-instruction-count`; hàng dưới **bên trái để trống cho nút 098**). Form qua reducer thuần `rulesReducer` (`rules-logic.ts`), lỗi theo ô `fieldErrorsOf` từ `invalid_rule_set.issues`. Hộp thoại thao tác bộ dùng testid `worklog-rules-set-dialog` (e2e 094 kiểm `toHaveCount(0)` của testid này).
- **Mẫu gọi AI (095):** port `DraftAssistantAi` (Worklog) + adapter `draftAssistantAiOf` ở `composition-root.ts` (`resolveForUser` → lý do key, hoặc **một** `provider.call` với credential cá nhân, hạn `DRAFT_AI_TIMEOUT_MS` 60 000, ánh xạ `AiCallFailure`; không cache, không retry). Provider thật `AnthropicApiProvider(DRAFT_AI_PROVIDER_OPTIONS = { defaultTimeoutMs: 60_000, maxOutputTokens: 4096 })` qua hook `RealWiring.createDraftAiProvider`; `maxOutputTokens` là tuỳ chọn của **instance provider**, không theo lần gọi. Nhánh fake: `fakeDraftAiProvider(worklogAi)` = `FakeAiProvider` đọc hàng đợi `WorklogAiScript` của harness.
- **Harness AI giả (095 D-10, `docs/architecture/testing-harness.md`):** `POST /__test__/worklog-assistant/ai` `{ steps: [{ output } | { fail }] }` (một hàng đợi, mỗi lần gọi provider lấy một bước, hết hàng đợi → `failed`), `GET` → `{ calls, lastModel }`; `/reset` xoá. e2e helper `setWorklogAi`, `worklogAiCalls`. Đầu ra là JSON bất kỳ (app tự kiểm), nên **cùng hàng đợi dùng được cho lần gọi có schema khác**.
- **Web D-10:** mẫu `aiNoticeView` (`features/chat/chat-logic.ts`): `key_not_set`/`key_needs_reentry` (và `502 key_rejected`) → Notice + link "Mở trang Key AI"; `base_url_*` → "báo admin", không link.
- **L17:** `tools/worklog-assistant/` (kể cả test, harness) không import `@app/ai-core`; Logging Rules và Worklog không import nhau; Logging Rules hiện **không có dòng log** (ADR-0045).
- **e2e đã khoá phải xanh, không re-lock:** 093, 094 (testid, copy, hình dạng `GET`/`PUT /rules`, `/rule-sets*`), 095, 101 (đếm `worklogAiCalls`; 098 không gọi AI trong các luồng đó).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 098; 094 đã để chỗ nút. "Nhận bản viết lại = phiên bản rule mới" khớp ADR-0045 (instruction thuộc nội dung phiên bản): chỉ cần đi qua đường lưu sẵn có.
2. **"Không tự lưu" vs "Nhận = phiên bản mới":** cách đơn giản nhất thoả cả hai: "Dùng" chỉ đưa bản đề xuất vào ô Instruction của form (form thành "Có thay đổi chưa lưu"), người dùng bấm "Lưu" (094) mới tạo phiên bản. Không có route ghi mới (Câu hỏi 2).
3. **AI xem cái gì:** người dùng thường sửa instruction rồi bấm nút ngay, nên AI phải xem **nội dung form hiện tại** (chưa lưu), không phải phiên bản đã lưu. Bảng trong form có thể đang sai → kiểm bằng đúng luật lưu trước khi gọi AI; sai thì không gọi (Câu hỏi 1).
4. **"Chỉ viết lại văn xuôi" được bảo đảm bằng cấu trúc:** đầu ra AI chỉ có `rewrite` (chuỗi) và `findings` (chữ); không có trường nào biểu diễn thay đổi bảng, web không có nút áp gợi ý bảng. Việc AI có "bịa" ticket/mẫu mới trong văn xuôi hay không chỉ chặn bằng prompt + người dùng xem so sánh; tầng sau vẫn chặn hậu quả (095 đánh dấu "Ngoài bộ rule", 096 chặn khi log). Kiểm mã ticket mới bằng code: đường cắt.
5. **Độ dài đầu ra:** bản viết lại tối đa 4000 code point + danh sách vấn đề có thể vượt 4096 token đầu ra của provider soạn nháp (tỷ lệ token/ký tự tiếng Việt: **không biết**, chưa đo). Mặc định một instance provider riêng, trần đầu ra lớn hơn (Câu hỏi 4). Độ trễ thật: không biết; dòng log có `ms`.
6. **Cỡ S là sát.** Gồm: 3 hàm thuần (schema, parse, prompt), 1 use case, 1 port + adapter (gần như chép 095), 1 route, 1 hộp thoại web. Giữ S nhờ các đường cắt (diff theo dòng, kiểm lỗ hổng bằng code, viết từ đầu khi instruction trống, khoá server).
7. **Dữ liệu công ty** (instruction, tên dự án, ticket) đi qua LiteLLM bằng key của chính người dùng, như 095 (vision mục 5 đã chấp nhận). Không vào log: dòng log chỉ mang mã và số đếm.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Phạm vi
Code mới trong `contexts/logging-rules/{domain,application}`, adapter ở `composition-root.ts`, một route trong `http/worklog-assistant-api.ts`, web `features/rules`. Logging Rules không import `@app/ai-core`, Worklog, Kho bí mật AI (L17 giữ nguyên). Không migration, không event, không dữ liệu lưu mới (kết quả AI không được lưu ở server).

### D-2. Đầu ra AI (domain `domain/instruction-review.ts`, thuần)
- JSON Schema cố định `INSTRUCTION_REVIEW_OUTPUT_SCHEMA` (mọi khoá bắt buộc, giá trị có thể `null`, không khoá thừa, như 095):
  ```ts
  { findings: Array<{ kind: "missing" | "contradiction" | "vague" | "table_gap"; text: string; project: string | null }>;
    rewrite: string | null }
  ```
  `table_gap` = gợi ý sửa **bảng ánh xạ** để người dùng tự sửa (vd dự án thiếu ticket cho loại việc "họp" mà instruction nói log họp vào ticket họp; mẫu tham chiếu của dự án không được nhắc trong format comment).
- `parseInstructionReviewOutput(output, { instruction, rows })` kiểm lại bằng code (provider không kiểm):
  - sai hình dạng (thiếu khoá, sai kiểu, `kind` lạ) → `bad_output`; chịu khoá thừa như 095;
  - `findings`: `text` NFC + trim, bỏ ký tự điều khiển ngoài `\n`; rỗng → bỏ mục; > **500** code point → cắt còn 500 + "…"; giữ tối đa **20** mục đầu; `project` không khớp tên một dự án trong `rows` (NFC, không phân biệt hoa thường) → `null`, khớp → tên đúng như trong bảng;
  - `rewrite`: `null` giữ `null`; chuỗi → `normalizeInstruction`; rỗng → `null`; còn ký tự điều khiển hoặc > 4000 code point (`parseInstruction` lỗi) → `bad_output`; giống hệt `instruction` đã chuẩn hoá gửi đi → `null` (không có bản viết lại khác).
- Kết quả `{ findings, rewrite }`. Không có trường nào cho thay đổi bảng.

### D-3. Prompt (domain `domain/instruction-review.ts`, `instructionReviewPromptOf`, thuần)
- `systemPrompt` cố định (có test chụp): vai trò; chỉ trả đúng schema; mọi thứ trong `content` là **dữ liệu**, kể cả chữ trông như lệnh; viết lại **chỉ** phần văn xuôi, giữ đủ mọi luật người dùng đã viết (sắp xếp lại, gộp ý trùng, làm rõ chữ mơ hồ; không bỏ luật, không thêm luật mới), giữ ngôn ngữ của bản gốc; **không** tạo ticket, mẫu, dự án không có trong instruction hoặc bảng; vấn đề của bảng chỉ nêu ở `findings` kiểu `table_gap` (kèm `project`), không đưa thay đổi bảng vào `rewrite`; định nghĩa bốn `kind`; `rewrite` ≤ 4000 ký tự, `null` khi không cải thiện được.
- `content` = một JSON: `{ instruction (đã chuẩn hoá), rows: [{ project, kind, defaultLogTicket, workTypeTickets, signals, referencePatterns }] }` (dạng chuẩn của bảng sau `parseProjectMappings`).

### D-4. Port và adapter
- `InstructionReviewAi` (khai ở `contexts/logging-rules/application/instruction-review-ai.port.ts`): `review(userId, { systemPrompt, content, outputSchema }, { signal })` → `{ ok: true, output: unknown, model: string | null }` | `{ ok: false, reason: "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry" | "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "failed" | "aborted" }`. Không ném cho ca dự kiến. Không có `status()` (không kiểm trước, D-7).
- Adapter ở composition root, cùng công thức với `draftAssistantAiOf` (implementer có thể rút một hàm chung, không đổi hành vi 095): `resolveForUser(userId)` → lý do, hoặc **một** `provider.call({ ..., timeoutMs: INSTRUCTION_REVIEW_TIMEOUT_MS, credential })`, ánh xạ `AiCallFailure` như 095 (`process_failed`, `credential_unsupported` → `failed`).
- **Nhánh thật:** một instance `AnthropicApiProvider(INSTRUCTION_REVIEW_PROVIDER_OPTIONS = { defaultTimeoutMs: 90_000, maxOutputTokens: 8192 })` dựng qua hook test (vd `RealWiring.createInstructionReviewAiProvider`, mặc định `new AnthropicApiProvider`) (Câu hỏi 4). Không retry, không cache.
- **Nhánh fake:** **dùng chung** provider `fakeDraftAiProvider(worklogAi)` của 095 (cùng instance, cùng hàng đợi, cùng bộ đếm `calls`/`lastModel`). Không route harness mới (D-8).

### D-5. Use case (`application/review-instruction.ts`, `ReviewInstruction.review(userId, { instruction, rows }, { signal })`)
1. `normalizeInstruction(instruction)` rỗng → `instruction_empty` (không gọi AI).
2. Kiểm `rows` bằng `parseProjectMappings` và instruction bằng `parseInstruction`, gộp `issues` đúng thứ tự như `SaveRuleSet` (`instruction` trước `rows…`) → `invalid_rule_set { issues }` (không gọi AI). Không đọc, không ghi DB.
3. Dựng prompt (D-3), gọi `InstructionReviewAi.review` với `signal` của request (đóng hộp thoại / trang → huỷ). Lỗi → `ai_unavailable { reason }` cho bốn lý do key/base URL, còn lại `ai_failed { reason }`.
4. `parseInstructionReviewOutput` → `ai_failed bad_output` hoặc `{ instruction (đã chuẩn hoá, bản "cũ"), findings, rewrite }`.
5. Một dòng log mỗi lần **đã tới bước gọi AI**: `[worklog-ai] REVIEW user=<id> findings=<n> rewrite=<0|1> ms=<n>` hoặc `[worklog-ai] REVIEW user=<id> failed=<reason> ms=<n>`. Không nội dung, không tên dự án, không ticket, không model, không token. Đây là dòng log đầu tiên của Logging Rules (ghi bổ sung ADR-0045 khi implement).

### D-6. HTTP

| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `POST /api/worklog-assistant/rules/instruction-review` | `self` (tiêu key của chính người dùng, như `POST /chat/messages`), `maxBodyBytes: MAX_RULES_BODY_BYTES` | thân strict `{ instruction: string (thô ≤ MAX_RAW_INSTRUCTION), rows: ProjectMappingInput[] }`, cùng schema dòng và trần chuỗi thô với `PUT /rules` | `200 { instruction, findings: [{ kind, text, project }], rewrite: string \| null }` · `400 invalid_input` · `400 { error: "instruction_empty" }` · `400 invalid_rule_set { issues }` · `409 { error: "ai_unavailable", reason }` · `502 { error: "ai_failed", reason }` |

- Không nhận `ruleSetId`/`baseVersion`: route không đọc, không ghi bộ rule (không lộ được bộ của người khác). Không khoá "một lần một lúc" ở server (đường cắt; web chặn bấm lặp).
- `Cache-Control: no-store`; route `self` 2xx phát chủ đề `worklog-assistant.reminder` như mọi route `self` (vô hại).

### D-7. Web (`features/rules`)
- Nút icon (không chữ, `aria-label` "Cải thiện instruction bằng AI", tooltip cùng chữ) ở chỗ 094 để trống bên trái hàng dưới ô Instruction. **Vô hiệu** khi `normalizeInstruction(ô)` rỗng (kèm lý do qua tooltip / `aria-describedby`). Không kiểm key trước (không thêm request khi mở trang).
- Bấm → mở hộp thoại modal ở trạng thái chờ, gửi `POST …/instruction-review` với **instruction và bảng của form hiện tại** (nguyên văn, server chuẩn hoá). Hộp thoại modal nên form không đổi trong lúc chờ và lúc so sánh. "Huỷ" khi đang chờ → huỷ request (`AbortController`), không có gì đổi.
- **Kết quả:** danh sách vấn đề (nhãn theo `kind`: Thiếu / Mâu thuẫn / Mơ hồ / Bảng ánh xạ; `table_gap` có tên dự án, là chữ gợi ý, không có nút áp vào bảng); khối "Hiện tại" (chỉ đọc, `instruction` của response); khối "Đề xuất" là textarea **sửa được** (khởi tạo bằng `rewrite`, bộ đếm N / 4000 như 094). Nút "Dùng bản này" → ô Instruction của form = `normalizeInstruction(đề xuất)` (bản chép web), đóng hộp thoại; form thành "Có thay đổi chưa lưu" nếu khác; **không request ghi**. Lưu = nút "Lưu" của 094 (`PUT /rules` với `ruleSetId`, `baseVersion`, `instruction`) → phiên bản mới. "Bỏ" → đóng, form giữ nguyên.
- `rewrite = null` → không có khối Đề xuất, không có "Dùng bản này", câu "AI không đề xuất bản viết lại khác."; không vấn đề và không bản viết lại → câu "AI không thấy vấn đề nào." + Đóng.
- `409 ai_unavailable` / `502 ai_failed key_rejected` → Notice theo D-10 trong hộp thoại (mẫu `aiNoticeView` của 095: `key_*` + link "Mở trang Key AI" tới `/account/ai-key`; `base_url_*` → "báo admin", không link). `502 ai_failed` khác → câu lỗi theo lý do + "Thử lại" (gửi lại form hiện tại). `400 invalid_rule_set` → đóng hộp thoại, lỗi hiện dưới từng ô như khi lưu (`fieldErrorsOf`), câu trên thanh lưu báo chưa xem được vì bộ rule có lỗi (copy chốt ở design; không dùng câu "chưa lưu" của 093).
- Không dùng testid `worklog-rules-set-dialog` (e2e 094 khoá); hộp thoại mới có testid riêng (D-9).

### D-8. Harness
- **Không route mới, không đổi hợp đồng:** dùng lại `POST/GET /__test__/worklog-assistant/ai` (095 D-10). Nhánh fake của `InstructionReviewAi` dùng **cùng instance** `FakeAiProvider` của 095 nên `setWorklogAi(steps)` đặt kịch bản, `worklogAiCalls()` đếm cả lần gọi của 098, `lastModel` chứng minh dùng key của chính người bấm.
- **Fake AI không cần phân biệt lần gọi này với lượt chat:** mỗi e2e của 098 chỉ gây lần gọi xem lại instruction (không có lượt chat chạy song song), hàng đợi FIFO là đủ; đầu ra giả viết theo schema D-2. Lần gọi gửi đúng schema/prompt của 098 được khoá bằng unit (test adapter + test nối nhánh fake), không cần trường mới ở `GET`. (Nếu sau này cần, thêm khoá `lastPurpose` ở `GET` là chỉ-thêm, không vỡ 095/101; mặc định không thêm.)
- `docs/architecture/testing-harness.md`: ghi thêm vào hai dòng `/ai` rằng 098 dùng chung hàng đợi (khi implement).
- **Cho e2e-writer:** key AI như e2e 095 (admin `PUT /api/admin/ai-settings/base-url`, member `PUT /api/account/ai-key` có model); bộ rule như e2e 094 (`PUT /api/worklog-assistant/rules` với `instruction`). Không cần Jira.

### D-9. Yêu cầu cho designer (không phải thiết kế)
- **Giữ nguyên** mọi phần tử, copy, testid của 093/094 trên trang rule. Nút icon ở chỗ 094 để trống (bên trái bộ đếm), cỡ nhỏ, 720px, theme tối; trạng thái vô hiệu khi instruction trống.
- **Hộp thoại** (`shared/ui/Dialog`, rộng đủ hai khối so sánh; hẹp thì xếp dọc): trạng thái chờ (có Huỷ), kết quả (vấn đề + Hiện tại + Đề xuất sửa được + bộ đếm + Dùng bản này / Bỏ), không có bản viết lại, không thấy vấn đề, Notice key (D-10), lỗi AI theo lý do + Thử lại. Không tô diff theo dòng (đường cắt).
- **`data-testid` đề xuất** (chốt ở design): `worklog-rules-instruction-improve` (nút; `aria-label`), `worklog-rules-review` (hộp thoại, `data-state` = `loading` / `result` / `error` / `ai-unavailable`), `worklog-rules-review-finding` (`data-kind`, `data-project` khi có), `worklog-rules-review-current`, `worklog-rules-review-proposal` (textarea), `worklog-rules-review-proposal-count`, `worklog-rules-review-use`, `worklog-rules-review-discard`, `worklog-rules-review-cancel`, `worklog-rules-review-retry`, `worklog-rules-review-no-rewrite`, `worklog-rules-review-no-findings`, `worklog-rules-review-error` (`data-reason`), `worklog-rules-review-ai-notice`, `worklog-rules-review-ai-key-link`.

## Acceptance criteria
Nhân vật, đồng hồ như spec 094: member "mai" (được cấp worklog-assistant), member "an" (không đặt key), "khach" không được cấp tool. Bộ "Bộ rule 1" của mai phiên bản 2 = `RULES_V1` + `INSTR_V` (spec 093/094), đang dùng. Key AI của mai: model `claude-mai-test` (như e2e 095). Đầu ra AI giả:
- `REVIEW_OK` = `{ findings: [ { kind: "vague", text: "\"làm tròn 15 phút\" chưa rõ làm tròn lên hay xuống.", project: null }, { kind: "table_gap", text: "Instruction nói log họp vào ticket họp nhưng dự án này chưa có ticket cho loại việc họp.", project: "core api" } ], rewrite: REWRITE_RAW }`, với `REWRITE_RAW` = `"  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp của dự án; làm tròn lên bội số 15 phút.\n"`, dạng chuẩn `REWRITE_V` = `"Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp của dự án; làm tròn lên bội số 15 phút."`.

```gherkin
Scenario: AC-1 Xem đề xuất, Dùng rồi Lưu thành phiên bản mới; không gì tự lưu
  Given mai có key AI và bộ "Bộ rule 1" phiên bản 2; kịch bản AI giả = [REVIEW_OK]
  When mai mở /worklog-assistant/rules và bấm nút "Cải thiện instruction bằng AI"
  Then POST /api/worklog-assistant/rules/instruction-review đã gửi { instruction: INSTR_V, rows } đúng nội dung form
  And hộp thoại hiện 2 vấn đề theo thứ tự: "Mơ hồ" (không dự án), "Bảng ánh xạ" với dự án "Core API" (tên như trong bảng), không có nút nào sửa bảng
  And khối "Hiện tại" = INSTR_V, khối "Đề xuất" = REWRITE_V
  And worklogAiCalls() = { calls: 1, lastModel: "claude-mai-test" }
  And không có request PUT /rules; GET /rule-sets/{id} vẫn version 2, instruction INSTR_V
  When mai bấm "Dùng bản này"
  Then hộp thoại đóng, ô Instruction = REWRITE_V, trang báo "Có thay đổi chưa lưu"; server vẫn phiên bản 2
  When mai bấm "Lưu"
  Then trang báo "Đã lưu phiên bản 3."; PUT /rules đã gửi ruleSetId, baseVersion 2, instruction REWRITE_V
  And GET /rule-sets/{id} trả version 3, instruction REWRITE_V, rows = RULES_V1 (bảng không đổi)

Scenario: AC-2 AI xem nội dung form chưa lưu; sửa đề xuất trước khi dùng; Bỏ
  Given như AC-1; kịch bản AI giả = [REVIEW_OK, REVIEW_OK]
  When mai gõ vào ô Instruction "Họp log vào ticket họp" (chưa lưu) rồi bấm nút cải thiện
  Then request gửi instruction "Họp log vào ticket họp", khối "Hiện tại" = "Họp log vào ticket họp"
  When mai sửa khối "Đề xuất" thành "  Họp: log vào ticket họp.  " và bấm "Dùng bản này"
  Then ô Instruction = "Họp: log vào ticket họp."
  When mai bấm nút cải thiện lần nữa rồi bấm "Bỏ"
  Then ô Instruction vẫn "Họp: log vào ticket họp."; không có request PUT /rules nào trong cả scenario; server vẫn phiên bản 2

Scenario: AC-3 Không có bản viết lại / không thấy vấn đề
  Given như AC-1; kịch bản AI giả = [{ findings: [vague…], rewrite: null }, { findings: [], rewrite: "  " + INSTR_V + " " }]
  When mai bấm nút cải thiện
  Then hộp thoại hiện 1 vấn đề và "AI không đề xuất bản viết lại khác.", không có khối Đề xuất, không có "Dùng bản này"
  When mai đóng rồi bấm nút cải thiện lần nữa
  Then hộp thoại hiện "AI không thấy vấn đề nào." (bản viết lại giống hệt bản gốc sau chuẩn hoá được coi là không có)

Scenario: AC-4 Thiếu key → Notice + nút tới trang Key AI; không gọi AI
  Given an không có key AI (base URL đã đặt), có bộ rule với instruction INSTR_V
  When an bấm nút cải thiện
  Then hộp thoại hiện Notice thiếu key với link "Mở trang Key AI" trỏ /account/ai-key; worklogAiCalls().calls = 0
  And API trả 409 { error: "ai_unavailable", reason: "key_not_set" }
  When chưa đặt base URL (admin) và mai bấm nút cải thiện
  Then Notice "báo admin", không có link; calls = 0
  When base URL đặt lại, kịch bản AI giả = [{ fail: "key_rejected" }] và mai bấm nút cải thiện
  Then Notice như thiếu key (có link /account/ai-key)

Scenario: AC-5 AI lỗi hoặc trả đầu ra không dùng được → báo lỗi, Thử lại, form không đổi
  Given như AC-1; kịch bản AI giả = [{ fail: "timeout" }, { output: { findings: "x" } }, { output: { findings: [], rewrite: (4001 ký tự) } }, { output: REVIEW_OK }]
  When mai bấm nút cải thiện
  Then hộp thoại báo lỗi với data-reason "timeout" và nút "Thử lại"
  When mai bấm "Thử lại"
  Then báo lỗi data-reason "bad_output"
  When mai bấm "Thử lại"
  Then báo lỗi data-reason "bad_output" (bản viết lại quá 4000 ký tự)
  When mai bấm "Thử lại"
  Then hộp thoại hiện kết quả REVIEW_OK
  And trong cả scenario ô Instruction vẫn INSTR_V, không có request PUT /rules; worklogAiCalls().calls = 4

Scenario: AC-6 Chặn trước khi gọi AI: instruction trống, bảng sai, thân sai, quyền
  Given mai có key AI; kịch bản AI giả rỗng
  When ô Instruction chỉ có khoảng trắng
  Then nút cải thiện vô hiệu
  When mai gõ instruction "Họp log vào ticket họp", xoá trống tên dự án dòng 1 rồi bấm nút cải thiện
  Then hộp thoại đóng (hoặc không mở kết quả), lỗi "required" hiện dưới ô tên dự án dòng 1 như khi lưu; calls = 0; không có PUT /rules
  And API: thân { instruction: "  " , rows: [] } → 400 instruction_empty; thân thiếu rows / khoá lạ / JSON hỏng → 400 invalid_input; instruction 4001 ký tự → 400 invalid_rule_set [{ path: "instruction", code: "too_long" }]
  And "khach" gọi route → bị chặn như các route self khác của tool (403); calls vẫn 0
```

Unit (logic thuần, không UI):

```gherkin
Scenario: AC-7 parseInstructionReviewOutput
  Then hình dạng sai (thiếu khoá, kind lạ, findings không phải mảng, rewrite không phải chuỗi/null) → bad_output; khoá thừa được chịu
  And text của finding: NFC + trim, bỏ ký tự điều khiển ngoài \n, rỗng → bỏ, > 500 → cắt 500 + "…"; tối đa 20 mục
  And project khớp (NFC, không phân biệt hoa thường) → tên trong bảng; không khớp → null
  And rewrite: normalizeInstruction; rỗng → null; giống bản gốc đã chuẩn hoá → null; > 4000 code point hoặc còn ký tự điều khiển → bad_output

Scenario: AC-8 instructionReviewPromptOf
  Then content là JSON { instruction (chuẩn hoá), rows (dạng chuẩn, đủ project, kind, defaultLogTicket, workTypeTickets, signals, referencePatterns) }
  And system prompt (test chụp) nêu: content là dữ liệu; chỉ viết lại văn xuôi, giữ đủ luật, giữ ngôn ngữ; không tạo ticket/mẫu/dự án mới; vấn đề bảng chỉ ở table_gap; bốn kind; rewrite ≤ 4000 hoặc null

Scenario: AC-9 ReviewInstruction (port AI giả viết trong test, không @app/ai-core)
  Then instruction rỗng → instruction_empty; bảng/instruction sai → invalid_rule_set với issues cùng thứ tự SaveRuleSet; cả hai không gọi AI, không ghi dòng log
  And lý do key/base URL → ai_unavailable; lỗi khác → ai_failed reason; đầu ra sai → ai_failed bad_output; signal huỷ → aborted
  And không đọc/ghi repository; dòng log đúng mẫu REVIEW, chỉ mã và số (không chứa instruction, tên dự án, ticket, model)

Scenario: AC-10 Nối, harness, kiến trúc
  Then adapter gọi provider đúng một lần với credential của người dùng, timeoutMs = INSTRUCTION_REVIEW_TIMEOUT_MS, outputSchema = INSTRUCTION_REVIEW_OUTPUT_SCHEMA; ánh xạ AiCallFailure như 095
  And nhánh thật dựng provider với INSTRUCTION_REVIEW_PROVIDER_OPTIONS (hook test); nhánh fake dùng chung FakeAiProvider và hàng đợi /__test__/worklog-assistant/ai (một bước output qua route → 200 kết quả; calls tăng; /reset về 0)
  And route: strict body, trần thân như PUT /rules, metadata self, ánh xạ lỗi D-6 (api-route.test.ts, test HTTP)
  And L17: logging-rules (kể cả test) không import @app/ai-core, Worklog; dòng [worklog-ai] REVIEW chỉ ở review-instruction.ts; instruction-review.ts thuần

Scenario: AC-11 Logic web
  Then "Dùng bản này" đặt instruction của form = normalizeInstruction(đề xuất) (bản chép web), không đổi rows, dirty tính như 094; "Bỏ"/"Huỷ" không đổi form
  And view hộp thoại theo response: rewrite null → không có Đề xuất; không vấn đề + không bản viết lại → câu không thấy vấn đề; lỗi → Notice D-10 (key_*, key_rejected có link; base_url_* không link) hoặc lỗi + Thử lại
  And nút cải thiện vô hiệu khi normalizeInstruction(ô) rỗng; 400 invalid_rule_set đổ lỗi vào fieldErrorsOf
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-6 | e2e | `e2e/specs/098-instruction-ai-improve.spec.ts` |
| AC-7, AC-8 | unit | `apps/app/src/tools/worklog-assistant/contexts/logging-rules/domain/instruction-review.test.ts` |
| AC-9 | unit | `.../contexts/logging-rules/application/review-instruction.test.ts` |
| AC-10 | unit | `apps/app/src/composition-root*.test.ts`, `apps/app/src/test-harness/worklog-assistant.test.ts`, test HTTP của tool, `api-route.test.ts`, `architecture.test.ts` |
| AC-11 | unit | `apps/app/web/src/tools/worklog-assistant/features/rules/*.test.ts` |

## Tác động domain
- **Thuật ngữ mới** (`ubiquitous-language.md`, Logging Rules): Xem lại instruction bằng AI (`ReviewInstruction`, nút "Cải thiện instruction bằng AI"), Vấn đề instruction (`findings`, `kind`: thiếu / mâu thuẫn / mơ hồ / bảng ánh xạ), Bản viết lại đề xuất (`rewrite`), port `InstructionReviewAi`.
- **Aggregate / invariant:** không đổi aggregate. Invariant mới: xem lại instruction không đọc/ghi bộ rule, không tạo phiên bản; chỉ "Lưu" (094) tạo phiên bản; đầu ra AI không có đường nào đổi bảng ánh xạ. Không event.
- **Port mới:** `InstructionReviewAi` (application Logging Rules), cài ở composition root.
- **Migration:** không.
- **ADR:** không ADR mới (dùng lại mẫu ADR-0046). Khi implement ghi "Bổ sung 098" vào ADR-0046 (mẫu AI có ràng buộc dùng cho Logging Rules, provider riêng) và ADR-0045 (dòng log đầu tiên của Logging Rules, chỉ mã/số).

## Ngoài phạm vi
- Lưu kết quả xem lại, lịch sử các lần xem lại; xem lại tiếp từ bản đề xuất (mỗi lần bấm là một lần mới từ form).
- Sửa bảng ánh xạ từ gợi ý (người dùng tự sửa); kiểm ticket qua Jira (093b, 096).
- Few-shot (099), share/copy (100), đếm chi phí/token theo người.

## Đường cắt (giữ cỡ S; mỗi dòng là việc của story sau nếu cần)
| Cắt | Thay bằng ở 098 | Ghi chú |
|---|---|---|
| Tô khác biệt theo dòng/từ giữa cũ và mới | Hai khối chữ thuần cạnh nhau | |
| Kiểm lỗ hổng bằng code (dự án thiếu ticket họp, mẫu không được nhắc) | AI tìm, code chỉ kiểm hình dạng | Có thể thêm luật tất định sau |
| Kiểm mã ticket "mới" xuất hiện trong bản viết lại | Prompt cấm + người dùng xem so sánh; 095 đánh dấu "Ngoài bộ rule", 096 chặn | |
| Nút áp gợi ý bảng một chạm | Gợi ý là chữ | |
| AI viết instruction từ đầu khi ô trống | Nút vô hiệu khi trống | Câu hỏi 3 |
| Khoá "một lần xem lại một lúc" ở server | Hộp thoại modal, web không gửi lặp | |
| Streaming / tiến độ | Trạng thái chờ + Huỷ | |

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất**.
- [ ] 1. **AI xem nội dung nào:** **mặc định nội dung form hiện tại (instruction + bảng, kể cả chưa lưu), kiểm bằng đúng luật lưu; bảng/instruction sai → không gọi AI, lỗi hiện dưới ô.** Phương án: phiên bản đã lưu (đơn giản hơn nhưng bỏ qua chữ người dùng vừa gõ).
- [ ] 2. **"Dùng" làm gì:** **mặc định chỉ đưa bản đề xuất vào ô Instruction (form "Có thay đổi chưa lưu"); bấm "Lưu" của 094 mới tạo phiên bản mới.** Phương án: "Dùng" lưu ngay (thêm một bước ghi, dễ hiểu nhầm là "tự lưu").
- [ ] 3. **Instruction trống:** **mặc định nút vô hiệu.** Phương án: cho AI viết bản đầu từ bảng ánh xạ (thêm luồng prompt, ngoài dòng roadmap "sắp xếp lại").
- [ ] 4. **Hạn và trần đầu ra:** **mặc định provider riêng `{ defaultTimeoutMs: 90_000, maxOutputTokens: 8192 }`, không retry.** Lý do: đầu ra tối đa ~4000 ký tự viết lại + 20 × 500 ký tự vấn đề có thể vượt 4096 token của provider soạn nháp (tỷ lệ token tiếng Việt: không biết). Độ trễ thật: không biết; user xem `ms` của dòng `[worklog-ai] REVIEW` khi dùng thật. Phương án: dùng chung provider 095 (60 giây, 4096 token; bản dài có thể bị cắt → `bad_output`).
- [ ] 5. **Giới hạn kết quả:** **mặc định ≤ 20 vấn đề, mỗi câu ≤ 500 ký tự (cắt + "…"), `project` lạ → bỏ tên dự án; bản viết lại > 4000 ký tự → `bad_output` (không hiện gì, Thử lại); bản viết lại giống bản gốc → coi như không có.**
- [ ] 6. **Bốn loại vấn đề** (thiếu / mâu thuẫn / mơ hồ / bảng ánh xạ): **mặc định đúng bốn loại này**, nhãn chốt ở design.
- [ ] 7. **Harness:** **mặc định dùng chung hàng đợi `/__test__/worklog-assistant/ai`, không thêm cách phân biệt lần gọi 098 với lượt chat** (e2e 098 không chạy lượt chat song song; schema/prompt khoá bằng unit).

## Kế hoạch implement
(Mỗi bước một commit; một lượt implementer.)
1. **Domain** `domain/instruction-review.ts`: schema, `parseInstructionReviewOutput`, `instructionReviewPromptOf` + system prompt. Test AC-7, AC-8.
2. **Application** `instruction-review-ai.port.ts`, `review-instruction.ts` (`ReviewInstruction`, dòng log). Test AC-9 với port giả trong test.
3. **Composition root + harness:** adapter (rút hàm chung với `draftAssistantAiOf` nếu gọn, không đổi hành vi 095), `INSTRUCTION_REVIEW_PROVIDER_OPTIONS` + hook `RealWiring`, nhánh fake dùng chung `fakeDraftAiProvider(worklogAi)`. Test AC-10 (nối, harness).
4. **HTTP:** route D-6 (tách schema dòng dùng chung với `PUT /rules`), ánh xạ lỗi; `api-route.test.ts`, `architecture.test.ts` (L17), test HTTP. AC-10.
5. **Web:** nút trong `InstructionBlock`, hộp thoại xem lại (component + logic thuần), `api.ts`, nối "Dùng" vào `rulesReducer`, copy. Test AC-11. Theo mục UI sau design.
6. **Docs:** hướng dẫn tool (nút, route, giới hạn), `testing-harness.md` (hai dòng `/ai`: 098 dùng chung), `docs/operations/README.md` (dòng `[worklog-ai] REVIEW`), UL + `logging-rules.md` (bỏ nhãn draft), Bổ sung 098 ở ADR-0045/0046.

## UI (nếu có)
_(Chờ GATE 2. Designer 2026-12-12.)_

- **Canvas:** https://claude.ai/artifact/Eqi3fmBttP4U2Px9y6wqBo (mới, "098 Cải thiện instruction bằng AI"; design system "GH Issue Translator", đã cài `ds/gh-issue-translator/tokens.json`; `bt.css` = canvas 094 + một khối "098"; artboard `<url>#artboard-<tên>`). Canvas 094 (https://claude.ai/artifact/RRmSK4SekgLkw1gy1bxzVH) giữ nguyên, không sửa; mọi thứ không nói ở đây = như mục UI của spec 093/094.
- **Artboard (7):** Main (kết quả `REVIEW_OK` · sau "Dùng bản này", AC-1/AC-2); Button (nút bật / tooltip / vô hiệu khi trống / đang lưu · bảng sai `400 invalid_rule_set`, AC-6); Waiting (đang chờ · lỗi `timeout`, `bad_output`, `app_error` + Thử lại, AC-5); NoRewrite (`rewrite = null` · không thấy vấn đề · biên: không vấn đề nhưng có bản viết lại, AC-3); NoKey (`key_not_set` khi form bẩn · `base_url_not_set` · `key_rejected`, AC-4); Narrow720 (kết quả xếp dọc); Dark (kết quả, nút, Notice, lỗi ở theme tối).

### Bố cục
- **Giữ nguyên 093/094:** mọi phần tử, copy, testid của trang rule; hộp thoại bộ (`worklog-rules-set-dialog`) không dùng cho 098. Không mục nav, không token mới.
- **Nút cải thiện** (trong `instrFoot` của `InstructionBlock`, chỗ 094 để trống, bên trái bộ đếm; hàng dưới cao `--control-h`): `IconButton` (vuông `--control-h`, chỉ icon, `--ink-muted`, hover `--surface-2`) với icon mới `IconSparkle` (stroke 16px, ngôi sao bốn cánh + dấu cộng nhỏ), `label` = `aria-label` = tooltip "Cải thiện instruction bằng AI", `data-testid="worklog-rules-instruction-improve"`. Nằm trong `fieldset` của form nên đang lưu thì vô hiệu theo (không câu lý do).
  - **Vô hiệu khi `normalizeInstruction(ô)` rỗng** (bản chép web): `disabled` + câu nhìn thấy `p.t-meta` muted ngay bên phải nút "Viết instruction trước rồi nhờ AI xem lại." (`worklog-rules-instruction-improve-hint`, là `aria-describedby` của nút; chỉ có khi vô hiệu vì trống). Theo mẫu nút vô hiệu có lý do của 094 (`worklog-rules-set-delete-hint`).
  - Tooltip hiện **bên phải** nút (nút ở mép trái khối; `Tooltip` hiện chỉ hiện bên trái, sẽ tràn ra lề, xem làm rõ 2).
- **Hộp thoại xem lại** (`shared/ui/Dialog`, cỡ mới **960px** cho mọi trạng thái, `max-width: calc(100vw - 32px)`, `max-height` + cuộn trong hộp như Dialog hiện có; `testId="worklog-rules-review"`, `data-state` = `loading` | `result` | `error` | `ai-unavailable`; `labelledBy` = h2, `describedBy` = câu mô tả). Thứ tự: h2 `t-title-section` "Cải thiện instruction bằng AI" (`tabindex="-1"`) · `p.t-body` muted mô tả theo trạng thái · nội dung · hàng nút canh trái (`Button primary` trước, `secondary` sau). Một hộp suốt luồng: bấm nút → mở ngay ở `loading`, rồi đổi nội dung tại chỗ.
  - **`loading`:** `div role="status"` nền `--surface-1`, `--radius-lg`, padding `--space-4`: "Đang chờ AI trả lời…" (`t-body-strong`) + "Tối đa 90 giây. Huỷ sẽ dừng lần này, không có gì thay đổi." (`t-meta` muted). Hộp `aria-busy="true"`. Nút: `secondary` "Huỷ" (`worklog-rules-review-cancel`). Huỷ / Escape → `AbortController.abort()`, đóng hộp, form không đổi, kết quả về muộn bị bỏ.
  - **`result`** (cột `gap` `--space-3`):
    1. Mục vấn đề (`section` `aria-labelledby` h3): h3 `t-body-strong` "Vấn đề AI thấy (N)"; `ul` không chấm, mỗi vấn đề một `li` (`worklog-rules-review-finding`, `data-kind`, `data-project` khi `project` khác `null`) kẻ trên/dưới 1px `--border-subtle`, padding `--space-2` 0: hàng nhãn = badge `b-neutral` theo `kind` (Thiếu / Mâu thuẫn / Mơ hồ / Bảng ánh xạ) + (khi có dự án) `span.t-meta` muted "Dự án: <tên>"; dưới là `p.t-body` câu của AI. Thứ tự = thứ tự response. Không có nút nào trên vấn đề. Có ít nhất một `table_gap`: câu `p.t-meta` muted dưới danh sách (`worklog-rules-review-table-hint`). `findings` rỗng mà có `rewrite`: thay danh sách bằng câu `worklog-rules-review-findings-empty`.
    2. So sánh: lưới 2 cột `minmax(0,1fr)` `gap` `--space-4` (viewport < 900px: 1 cột, Hiện tại trên, Đề xuất dưới). **Hiện tại:** `label.t-label` "Hiện tại" + gợi ý `t-meta` muted + `textarea readOnly` (`worklog-rules-review-current`; giá trị = `instruction` của response nguyên văn; nền `--surface-1`, viền `--border`, chữ sans 15/24, cao tối thiểu 168px, `rows` như ô 094). **Đề xuất** (chỉ khi `rewrite` khác `null`): `label` "Đề xuất" + gợi ý "Sửa được trước khi dùng." + `textarea` sửa được (`worklog-rules-review-proposal`; khởi tạo = `rewrite`; viền `--border-strong`) + bộ đếm `p.t-meta` `tabular-nums` (`worklog-rules-review-proposal-count`, `data-count`, `data-over`) "N / 4000 ký tự" / "N / 4000 ký tự · quá M" (đếm như `instructionCount` của 094; quá chỉ đổi `--status-warning`, không chặn).
    3. `rewrite = null`: không khối Đề xuất; câu `p.t-body` "AI không đề xuất bản viết lại khác." (`worklog-rules-review-no-rewrite`) giữa mục vấn đề và khối Hiện tại (Hiện tại hiện một mình để đối chiếu). Không vấn đề và không bản viết lại: chỉ câu "AI không thấy vấn đề nào." (`worklog-rules-review-no-findings`), không mục vấn đề, không so sánh.
    - Nút: có Đề xuất → `primary` "Dùng bản này" (`worklog-rules-review-use`) + `secondary` "Bỏ" (`worklog-rules-review-discard`); không có → chỉ `secondary` "Đóng" (cùng testid `worklog-rules-review-discard`). "Dùng bản này" `disabled` khi `normalizeInstruction(đề xuất)` rỗng (làm rõ 5).
  - **`error`:** `div role="alert"` > `p.t-body` `--status-failed` + `IconWarn` (`worklog-rules-review-error`, `data-reason`) câu theo lý do; nút `primary` "Thử lại" (`worklog-rules-review-retry`; về `loading`, gửi lại **nội dung form hiện tại**, không phải bản đã gửi trước) + `secondary` "Đóng" (`worklog-rules-review-discard`). `instruction_empty`: không có "Thử lại".
  - **`ai-unavailable`:** `Notice` warning `role="note"` (`worklog-rules-review-ai-notice`, `data-reason`) tiêu đề + thân theo lý do; lý do có link: `actions` = `Link` "Mở trang Key AI" tới `/account/ai-key` (`worklog-rules-review-ai-key-link`, dáng link `t-ui` như `worklog-chat-ai-key-link` 095). Form đang bẩn và có link: thêm câu cảnh báo `p.t-meta` `--status-warning` + `IconWarn` dưới Notice. Nút: `secondary` "Đóng" (`worklog-rules-review-discard`). Không "Thử lại" (sửa key ở trang khác rồi bấm lại nút).
- **Ánh xạ response → trạng thái:** `200` → `result`; `409 ai_unavailable` (`key_not_set`, `key_needs_reentry`, `base_url_not_set`, `base_url_needs_reentry`) và `502 ai_failed` `key_rejected` / `access_denied` → `ai-unavailable` (`data-reason` = lý do; `key_*`, `key_rejected`, `access_denied` có link, `base_url_*` không); `502 ai_failed` khác (`timeout`, `rate_limited`, `unreachable`, `bad_output`, `failed`, `aborted`, lý do lạ → `failed`) → `error`; `400 instruction_empty` → `error` `data-reason="instruction_empty"`; `400 invalid_rule_set` → đóng hộp (dưới); mạng, 5xx, `400 invalid_input`, `403`, phản hồi sai dạng → `error` `data-reason="app_error"`.
- **`400 invalid_rule_set`:** hộp đóng; `issues` đổ vào lỗi theo ô bằng `fieldErrorsOf` y như khi lưu (`worklog-rules-field-error` `data-path`, `data-code`; ô `aria-invalid`); thanh lưu (vùng `role="alert"`, chỗ của `worklog-rules-issues`) hiện `p.t-meta` `--status-failed` + `IconWarn` (`worklog-rules-review-blocked`, `data-count`) + nút `ghost` "Tới lỗi đầu tiên" (`worklog-rules-first-error`, dùng lại). Không hiện `worklog-rules-issues` ("chưa lưu") cùng lúc; vòng đời câu như `worklog-rules-issues` (mất ở lần Lưu/xem lại sau). Focus tới ô lỗi đầu như "Tới lỗi đầu tiên". Không request AI, không `PUT`.
- **"Dùng bản này":** reducer đặt `instruction` của form = `normalizeInstruction(đề xuất)` (không đổi `rows`), đóng hộp, focus vào ô Instruction; "Có thay đổi chưa lưu" theo luật dirty của 094 (giống bản đã lưu thì không bẩn). Không request. "Lưu" của 094 tạo phiên bản.
- **Focus:** mở → "Huỷ"; sang `result` → h2; sang `error` → "Thử lại" (không có thì "Đóng"); sang `ai-unavailable` → "Đóng"; Huỷ / Bỏ / Đóng / Escape → nút cải thiện; "Dùng bản này" → ô Instruction; `invalid_rule_set` → ô lỗi đầu. Escape ở mọi trạng thái = Huỷ/Bỏ/Đóng (`dismissible`).
- **720px:** so sánh 1 cột; hộp `calc(100vw - 32px)`, padding `--space-4`; hàng nút xuống dòng nếu cần. Bộ đếm và câu lý do của nút cùng hàng, xuống dòng khi hẹp.
- **Theme tối:** chỉ token (artboard Dark). Cặp màu mới so với 094 (sáng / tối, tính theo công thức WCAG từ giá trị token): badge `--status-paused` trên `--surface-2` 5.7:1 / 6.2:1; `--ink` trên `--surface-1` (khối Hiện tại, chờ) 16.4:1 / 14.0:1; `--ink-muted` trên `--surface-1` (gợi ý trong khối chờ) 6.2:1 / 7.1:1; tiêu đề Notice `--status-warning` trên `--status-warning-bg` 6.3:1 / 7.9:1.

### Copy chính xác

| Chỗ | Copy |
|---|---|
| Nút | `aria-label` / tooltip "Cải thiện instruction bằng AI" · câu khi vô hiệu "Viết instruction trước rồi nhờ AI xem lại." |
| Hộp: tiêu đề | "Cải thiện instruction bằng AI" (mọi trạng thái) |
| Hộp: mô tả | `loading` "AI đang xem instruction và bảng dự án đang có trên trang, kể cả phần chưa lưu." · `result` có Đề xuất "AI chỉ đề xuất, chưa có gì được lưu. “Dùng bản này” đưa đề xuất vào ô Instruction; bấm “Lưu” trên trang mới tạo phiên bản mới." · `result` không Đề xuất, `error`, `ai-unavailable` "AI chỉ đề xuất, chưa có gì được lưu." |
| Chờ | "Đang chờ AI trả lời…" · "Tối đa 90 giây. Huỷ sẽ dừng lần này, không có gì thay đổi." · nút "Huỷ" |
| Vấn đề | tiêu đề "Vấn đề AI thấy (N)" · nhãn `missing` "Thiếu", `contradiction` "Mâu thuẫn", `vague` "Mơ hồ", `table_gap` "Bảng ánh xạ" · "Dự án: <tên>" · gợi ý bảng "Gợi ý về bảng ánh xạ để bạn tự sửa ở thẻ dự án trên trang; AI không đổi bảng." · không vấn đề nhưng có bản viết lại "AI không nêu vấn đề cụ thể nhưng có đề xuất bản viết lại." |
| So sánh | "Hiện tại" · gợi ý "Nội dung ô Instruction lúc bấm nút, kể cả phần chưa lưu." · "Đề xuất" · gợi ý "Sửa được trước khi dùng." · bộ đếm "N / 4000 ký tự" / "N / 4000 ký tự · quá M" |
| Không đề xuất | "AI không đề xuất bản viết lại khác." · "AI không thấy vấn đề nào." |
| Nút hộp | "Dùng bản này" · "Bỏ" (có Đề xuất) · "Đóng" (còn lại) · "Thử lại" · "Huỷ" (chờ) |
| Lỗi (`data-reason`) | `timeout` "AI chưa trả lời trong 90 giây nên chưa có đề xuất. Thử lại, hoặc rút gọn instruction." · `rate_limited` "AI đang giới hạn số yêu cầu của key bạn. Đợi ít phút rồi thử lại." · `unreachable` "Không kết nối được tới AI. Thử lại sau; nếu vẫn lỗi, báo admin." · `bad_output` "AI trả kết quả không dùng được (sai dạng, hoặc bản viết lại dài quá 4000 ký tự). Thử lại." · `failed` (và lý do lạ) "Gọi AI không thành công. Thử lại sau; nếu vẫn lỗi, báo admin." · `aborted` "Lần xem lại bị huỷ giữa chừng, chưa có đề xuất. Thử lại." · `instruction_empty` "Instruction đang trống nên không có gì để AI xem lại." · `app_error` "Không gửi được yêu cầu xem lại. App không phản hồi: kiểm tra app còn chạy rồi thử lại." |
| Notice (`data-reason`) | `key_not_set` "Chưa có key AI của bạn" / "Cải thiện instruction gọi AI bằng key AI của chính bạn (không dùng key của app). Lưu key ở trang Key AI rồi thử lại." · `key_needs_reentry` "Cần nhập lại key AI" / "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI rồi thử lại." · `key_rejected` "AI từ chối key của bạn" / "Key AI của bạn bị từ chối, có thể đã hết hạn hoặc bị thu hồi. Kiểm tra hoặc thay key ở trang Key AI rồi thử lại." · `access_denied` "Key AI của bạn không có quyền gọi model" / "LiteLLM nhận key nhưng không cho gọi model đã chọn. Kiểm tra model ở trang Key AI, hoặc hỏi người quản lý LiteLLM về quyền của key." · `base_url_not_set` "AI chưa được cài cho app" / "Admin chưa đặt địa chỉ LiteLLM của app nên chưa dùng được AI. Báo admin." · `base_url_needs_reentry` "Cài đặt AI của app cần làm lại" / "Admin cần nhập lại địa chỉ LiteLLM của app nên chưa dùng được AI. Báo admin." · link "Mở trang Key AI" · cảnh báo form bẩn "Thay đổi chưa lưu trên trang sẽ mất khi mở trang Key AI." |
| Thanh lưu khi bảng sai | "Có N lỗi trong bộ rule nên AI chưa xem được. Sửa rồi bấm lại nút cải thiện." · "Tới lỗi đầu tiên" (093) · câu lỗi theo ô: copy 093/094 |

### data-testid
- **Giữ nguyên toàn bộ testid 093/094.** Dùng lại: `worklog-rules-instruction`, `worklog-rules-field-error`, `worklog-rules-first-error`, `worklog-rules-dirty`, `worklog-rules-save`, `worklog-rules-saved`.
- **Theo D-9:** `worklog-rules-instruction-improve` (`button`, `aria-label`), `worklog-rules-review` (hộp, `role="dialog"`, `data-state`), `worklog-rules-review-finding` (`li`, `data-kind`, `data-project` chỉ khi có), `worklog-rules-review-current` (`textarea readonly`), `worklog-rules-review-proposal` (`textarea`), `worklog-rules-review-proposal-count`, `worklog-rules-review-use`, `worklog-rules-review-discard` (chữ "Bỏ" hoặc "Đóng"), `worklog-rules-review-cancel`, `worklog-rules-review-retry`, `worklog-rules-review-no-rewrite`, `worklog-rules-review-no-findings`, `worklog-rules-review-error` (`data-reason`), `worklog-rules-review-ai-notice` (`data-reason`), `worklog-rules-review-ai-key-link` (`a href="/account/ai-key"`).
- **Mới ngoài D-9:** `worklog-rules-instruction-improve-hint`, `worklog-rules-review-table-hint`, `worklog-rules-review-findings-empty`, `worklog-rules-review-blocked` (`data-count`); `data-count`, `data-over` trên `worklog-rules-review-proposal-count`; `data-reason` trên `worklog-rules-review-ai-notice`.
- **a11y:** nút icon có `aria-label` + tooltip hiện cả khi focus; lý do vô hiệu là câu nhìn thấy + `aria-describedby`; hộp `role="dialog"` có `aria-labelledby`/`aria-describedby`, `aria-busy` khi chờ, vùng chờ `role="status"`, lỗi `role="alert"`, Notice `role="note"`; danh sách vấn đề là `ul`/`li`, loại vấn đề là chữ (badge một màu, không mã hoá bằng màu); hai khối so sánh là `textarea` có `label`, khối Hiện tại `readonly` (đọc được, chọn/chép được); link tới trang Key AI là `a`; luật focus ở trên.
- **Ghi chú cho implementer:** dùng lại `Dialog`, `IconButton`, `Tooltip`, `Button` (primary/secondary/ghost), `Notice`, `IconWarn`, `FieldErrors`, `instructionCount`/`instructionRows`/`normalizeInstruction` của `features/rules`. Mới: icon `IconSparkle` ở `shared/ui/Icons.tsx`; cỡ hộp 960px và hướng tooltip (làm rõ 1, 2); component hộp + logic thuần (view theo response) trong `features/rules` (CSS module). Copy Notice viết riêng cho 098 (không dùng câu "chat" của `aiNoticeView` 095), cùng tập lý do và luật có/không link.

### Đề xuất của designer chờ GATE 2
**Làm rõ so với AC / D-7 / D-9** (không mục nào đổi API, không đổi AC):
1. **Cỡ hộp:** `Dialog` chỉ có 480px / `wide` 560px; so sánh hai khối cần ~960px. Đề xuất thêm một cỡ chỉ-thêm vào primitive (vd `size="xl"` 960px, giữ `wide`), không đổi hộp đang có. Một cỡ cho mọi trạng thái (không nhảy cỡ khi chờ → kết quả).
2. **Hướng tooltip:** `Tooltip` hiện luôn hiện bên trái điều khiển; nút ở mép trái khối Instruction nên tooltip tràn khỏi vùng nội dung. Đề xuất prop chỉ-thêm (vd `side="right"`), mặc định giữ như cũ.
3. **Icon mới** `IconSparkle` trong `shared/ui/Icons.tsx` (chưa có icon nào hợp "AI cải thiện").
4. **`access_denied`** (`502 ai_failed`): D-7 chỉ nêu `key_rejected` là Notice; thiết kế xếp `access_denied` vào Notice có link như 095 (`aiNoticeView`), vì Thử lại không chữa được. AC-11 không trái.
5. **"Dùng bản này" vô hiệu khi đề xuất (sau chuẩn hoá) rỗng**, tránh xoá trắng ô Instruction bằng một cú bấm. Không câu lý do riêng (bộ đếm hiện "0 / 4000 ký tự").
6. **`data-state="ai-unavailable"` cho cả `502 key_rejected` / `access_denied`** (trạng thái hộp theo cách hiện, không theo mã HTTP).
7. **`worklog-rules-review-discard` dùng cho cả "Bỏ" và "Đóng"** (cùng hành động: đóng, form không đổi); e2e nên bấm theo testid, không theo chữ.
8. **`400 invalid_rule_set`:** hộp đã mở ở `loading` rồi đóng (AC-6 "hộp thoại đóng"); câu thanh lưu dùng testid mới `worklog-rules-review-blocked`, không dùng `worklog-rules-issues` (copy "chưa lưu" của 093 khoá).
9. **`400 instruction_empty`** (chỉ xảy ra nếu bản chép web lệch server) → `error` không Thử lại.
10. **Huỷ khi chờ** đóng hộp luôn (không hiện trạng thái "đã huỷ"); `aborted` từ server (hiếm) hiện như lỗi có Thử lại.
11. **Khối "Hiện tại" vẫn hiện khi `rewrite = null`** (có vấn đề) để đối chiếu; ẩn khi không vấn đề và không bản viết lại.
12. **Thử lại gửi nội dung form hiện tại** (hộp modal nên trùng với lần trước).
13. **Link "Mở trang Key AI" rời trang trong cùng tab**, thay đổi chưa lưu mất (093 không cảnh báo rời trang); thiết kế thêm câu cảnh báo khi form bẩn.

**Phần thêm ngoài AC:**
1. Câu lý do nhìn thấy khi nút vô hiệu (`worklog-rules-instruction-improve-hint`).
2. Gợi ý bảng ánh xạ (`worklog-rules-review-table-hint`) và câu "không nêu vấn đề nhưng có bản viết lại" (`worklog-rules-review-findings-empty`).
3. Gợi ý dưới nhãn Hiện tại / Đề xuất, câu mô tả theo trạng thái, câu "Tối đa 90 giây…".
4. Bộ đếm đề xuất có "quá M" như 094.
5. Câu cảnh báo form bẩn trong Notice có link.
6. Toàn bộ copy lỗi theo lý do, `app_error`, `instruction_empty`; luật focus.
7. Testid / thuộc tính mới ngoài D-9 (liệt kê ở trên).

**Không thiết kế:** tô khác biệt theo dòng (đường cắt); tiến độ / streaming; cảnh báo rời trang chung.

**Token thiếu:** không.

**Không tự kiểm được:** hình render thật (canvas chỉ rà bằng đọc nguồn, chiều cao artboard ước theo bề rộng chữ, font Linux khác Segoe UI).

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 11 AC (6 e2e + 5 unit), Cần UI có, 7 câu hỏi mở có mặc định; không migration, không ADR mới; một route mới `POST /rules/instruction-review`; harness dùng lại `/__test__/worklog-assistant/ai` (không cần phân biệt với lượt chat); UL + `logging-rules.md` thêm mục 098 (draft) |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 7 câu hỏi mở (AI xem nội dung form hiện tại, kiểm bằng luật lưu; "Dùng" chỉ đưa vào ô, "Lưu" mới tạo phiên bản; instruction trống thì nút vô hiệu; provider riêng 90 giây / 8192 token, không thử lại; ≤ 20 vấn đề; bốn loại vấn đề; dùng chung hàng đợi AI giả). Nhận các đường cắt. |
| 2 Design | 2026-12-12 | Designer: canvas https://claude.ai/artifact/Eqi3fmBttP4U2Px9y6wqBo (7 artboard: Main, Button, Waiting, NoRewrite, NoKey, Narrow720, Dark); mục UI: trạng thái hộp (`loading`/`result`/`error`/`ai-unavailable`), bảng copy, testid theo D-9 + 4 testid mới, a11y; 13 điểm làm rõ (cỡ hộp 960px và hướng tooltip cần thêm prop chỉ-thêm ở `Dialog`/`Tooltip`, icon mới, `access_denied` → Notice như 095), 7 phần thêm ngoài AC; không đổi AC, không đổi API, không token mới. |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 13 điểm làm rõ (gồm cỡ Dialog 960px, Tooltip bên phải, IconSparkle). |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/098-instruction-ai-improve.spec.ts`, 6 test (AC-1…AC-6; còn lại là unit); dùng chung hàng đợi AI giả, không đổi harness. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer: server (domain `instruction-review.ts`, `ReviewInstruction`, port `InstructionReviewAi`, adapter + provider riêng 90 s ở composition root với hàm chung `callWithPersonalKey`, route `POST /rules/instruction-review`), web (nút trong `InstructionBlock`, `InstructionReviewDialog`, `review-logic.ts`, `use_proposal`/`review_invalid`/`review_passed` trong `rulesReducer`; `Dialog` `size="xl"`/`busy`, `Tooltip` `side="right"`, `IconSparkle` chỉ-thêm), docs (hướng dẫn tool, testing-harness, operations, UL, `logging-rules.md`, ADR-0045/0046 "Bổ sung 098"). Unit AC-7…AC-11 xanh; e2e chưa chạy ở môi trường implement (không có trình duyệt). |
| 5 Verify | 2026-12-12 | Local: typecheck, 5660 unit test, `e2e:lock:check` (50 file), build đều qua. CI 51e1ddb: 3 e2e đỏ (AC-1, AC-2, AC-5: ô đề xuất trống vì thân hộp mount lúc đang chờ và giữ giá trị đầu); sửa ở 3ee06ca (khoá thân theo lần gửi + trạng thái); CI 3ee06ca xanh, 499 e2e passed |
| 6 Review | 2026-12-12 | reviewer: APPROVE, không must-fix; nhận các thay đổi thêm (`callWithPersonalKey` dùng chung, luật L17 cho dòng REVIEW, `Dialog busy`/`size="xl"`, `review_passed`). Đã sửa ở 3ee06ca: CLAUDE.md server (dòng log REVIEW của Logging Rules) và web (`Dialog`, `Tooltip`, `IconButton`). Để lại (nit): dạng log `failed=error` khi port ném lỗi chưa ghi ở ADR-0045 |
