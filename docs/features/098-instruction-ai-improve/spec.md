# 098 — Cải thiện instruction bằng AI (chỉ đề xuất)

- Trạng thái: approved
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
(Chờ bước design.)

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 11 AC (6 e2e + 5 unit), Cần UI có, 7 câu hỏi mở có mặc định; không migration, không ADR mới; một route mới `POST /rules/instruction-review`; harness dùng lại `/__test__/worklog-assistant/ai` (không cần phân biệt với lượt chat); UL + `logging-rules.md` thêm mục 098 (draft) |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 7 câu hỏi mở (AI xem nội dung form hiện tại, kiểm bằng luật lưu; "Dùng" chỉ đưa vào ô, "Lưu" mới tạo phiên bản; instruction trống thì nút vô hiệu; provider riêng 90 giây / 8192 token, không thử lại; ≤ 20 vấn đề; bốn loại vấn đề; dùng chung hàng đợi AI giả). Nhận các đường cắt. |
