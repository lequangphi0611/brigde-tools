# 099 — Học từ lần sửa (few-shot từ ví dụ sửa của chính người dùng)

- Trạng thái: approved
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: ví dụ sửa, chọn ví dụ cho prompt, ghi ví dụ khi log; **một migration mới**). Logging Rules chỉ thêm **một hàm đọc** trên API công bố `ReadRuleSetSnapshot` (phiên bản mới nhất của một bộ). Web: thêm một khối trên trang `/worklog-assistant/rules` (094). Không đổi `packages/*`, Kho bí mật AI, `JiraGateway`, hợp đồng HTTP sẵn có
- Cần UI: **có**: khối "Ví dụ học từ lần sửa" trên trang bộ rule (danh sách, so sánh AI soạn / đã log, Xoá). Mục UI để trống chờ designer (yêu cầu ở D-9)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 099 (M3, cỡ M, phụ thuộc 096), mục "Xong khi" của M3 ("Few-shot chỉ dùng ví dụ của chính người đó, đúng bộ rule và phiên bản còn hợp lệ"), câu hỏi mở 099 (số ví dụ tối đa, số ví dụ mỗi lần gọi), mục "ADR cần viết" dòng 5 (few-shot riêng tư theo phiên bản rule). Nền: spec 094 (bộ rule, phiên bản bất biến, `?set=`), 095 (D-2 `AiOrigin`, D-5 prompt và trần 100 000 ký tự của `drafts`, D-10 harness AI giả), 096 (D-10 `worklog_logged_entry`, cặp nháp AI → đã log), 100 (copy bộ rule không mang ví dụ sửa). ADR-0045, ADR-0046.

## User story
Là một người dùng được cấp Worklog Assistant, tôi muốn AI học từ những lần tôi sửa nháp của nó (bằng chat hay trong bảng) trước khi log, để những lần sau AI chọn ticket, viết tham chiếu và description đúng cách tôi muốn ngay từ đầu; và tôi muốn xem, xoá những ví dụ đó trên trang bộ rule.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`, HEAD `3ee06ca`)
- **`AiOrigin` (095):** `{ userText, aiEntry: { date, logTicket, workRef, durationMinutes, description }, ruleSetId | null, ruleVersion | null, model | null, at }` (`domain/worklog-draft.ts`). `applyDraftOperations` (`domain/draft-operation.ts`) **ghi đè** `aiOrigin` mỗi lần AI `add` hoặc `update` một dòng (`{ ...ctx.origin, aiEntry }`): sau một lần sửa bằng chat, `userText` là câu sửa ("đổi sang ABC-2") và `aiEntry` là bản AI đã sửa, **bản AI đề xuất đầu tiên và câu chat gốc bị mất**. Sửa tay (`SaveDraftDay`) không đổi `aiOrigin`. Lưu JSON ở `worklog_draft_entry.ai_origin`, đọc bằng zod (`aiOriginOf`, `sqlite-draft-repository.ts`; JSON hỏng → `StorageError corrupt`). Không ra HTTP (chỉ `fromAi`).
- **Bản ghi đã log (096):** `LogDraftBatch.write` (`application/log-draft-batch.ts`), mỗi dòng ghi Jira xong: trong **một** `UnitOfWork.run` xoá dòng nháp + `LoggedWorklogRepository.recordLogged({ …, issueKey, timeSpentSeconds, comment (= description), workRef, ticketSource, ruleSetId, ruleVersion (bộ đang dùng lúc kiểm), aiOrigin (nguyên văn) })`. Bảng `worklog_logged_entry` (migration `0026`) giữ vô hạn, không route nào đọc. G3 `kept_ticket` so `logTicket` lúc log với `aiOrigin.aiEntry.logTicket` (`batchMetricsOf`, `domain/log-batch.ts`).
- **Bộ rule (094, ADR-0045):** `ReadRuleSetSnapshot.current(owner)` (bộ đang dùng, phiên bản lớn nhất), `.of(owner, ruleSetId, version)` (đúng phiên bản, kể cả bộ đã xoá mềm). Chưa có hàm "phiên bản mới nhất của bộ X" (repository có `currentVersion(ruleSetId)`). Worklog đọc qua port `ActiveRuleSetReader.current(userId)` → `DraftRuleSet { ruleSetId, version, rows, instruction }`. Hàng `ProjectMapping { project, kind, defaultLogTicket, workTypeTickets[{ workType, ticket }], signals, referencePatterns }`.
- **Prompt (095 D-5, `domain/draft-prompt.ts`):** `content` = JSON `{ now, boardDate, ruleSet, drafts, logged, recentMessages, message }`; trần `PROMPT_MAX_DRAFT_CHARS` 100 000 chỉ áp cho `drafts`. Tin chat ≤ 2000 code point; description ≤ 1000 code point; `workRef` ≤ 300.
- **Harness AI giả (095 D-10):** `GET /__test__/worklog-assistant/ai` chỉ trả `{ calls, lastModel }`; **không lộ nội dung prompt**. `WorklogAiScript.next(model)` (`test-harness/worklog-ai-script.ts`) được gọi từ `fakeDraftAiProvider` (`composition-root.ts`), hàm `script(request)` của `FakeAiProvider` có `request.content`. Lần gọi 098 (xem lại instruction) dùng cùng instance.
- **Chat tự xoá 7 ngày** (095 D-6): xoá tin, không đụng nháp hay `aiOrigin`.
- **e2e đã khoá phải xanh, không re-lock:** 094, 095, 096, 097, 098, 101 (testid và copy trang rule, hình dạng `GET /__test__/worklog-assistant/ai` cũ vẫn đúng: chỉ **thêm** khoá).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 099; 096 đã lưu cặp nháp AI → đã log "cho 099". Ranh giới với 100: copy bộ rule không mang ví dụ (100 tự lo, 099 không có đường share nào).
2. **"Ghi nhận cả sửa bằng chat" chưa làm được với dữ liệu hiện có.** 095 ghi đè `aiOrigin` khi AI sửa dòng, nên ví dụ chỉ còn "câu sửa → bản AI đã sửa → đã log" (thường giống nhau, không dạy được gì). Cần giữ **đề xuất đầu tiên** (câu chat gốc + bản AI đầu tiên) qua các lần AI sửa: thêm trường tuỳ chọn vào `aiOrigin`, không đổi nghĩa các trường cũ (G3 giữ nguyên) (D-2). Dòng đã nằm trong nháp trước 099 không có trường này: dùng `userText`/`aiEntry` như cũ.
3. **"Lưu riêng" nghĩa là bảng riêng, không dùng thẳng `worklog_logged_entry`.** Bảng 096 giữ vô hạn (worklog id cho sửa/xoá sau MVP) nên không thể "giữ 50, cũ hơn tự xoá" hay "xoá" trên nó. 099 chép ví dụ sang bảng mới lúc log; xoá ví dụ là xoá bản chép (D-4, Câu hỏi 6).
4. **Ví dụ không sửa gì có dạy được không:** "Học từ lần sửa" → mặc định chỉ lưu dòng **có sửa** (ticket, tham chiếu, giờ hoặc description khác bản AI đầu tiên). Giữ 50 chỗ cho thông tin có ích, prompt ngắn (Câu hỏi 3).
5. **"Phiên bản có ticket/mẫu đã đổi" cần định nghĩa đo được.** Mặc định so **ánh xạ ticket** (dự án → ticket mặc định, loại việc → ticket) và **mẫu tham chiếu** theo dự án giữa phiên bản của ví dụ và phiên bản hiện hành, không phân biệt thứ tự; đổi instruction, dấu hiệu nhận diện, kiểu A/B, tên bộ không làm ví dụ mất hiệu lực (Câu hỏi 4). So bằng nội dung (không bằng số phiên bản) nên đổi rồi đổi lại thì ví dụ dùng lại được.
6. **Rủi ro chất lượng AI:** few-shot có thể làm AI **chép giờ** của ví dụ (trái "không bịa giờ"). Chặn bằng system prompt (ví dụ là dữ liệu; không bao giờ lấy giờ, ngày từ ví dụ; luật và bộ rule hiện hành thắng); code vẫn chặn hậu quả như 095/096. Ví dụ không mang ngày. Hiệu quả thật: **không biết**, đo bằng G3 khi dùng thật.
7. **Độ dài prompt / độ trễ:** thêm tới ~20 000 ký tự mỗi lượt (D-6). Ảnh hưởng độ trễ và chi phí key người dùng: **không biết** (095 chưa đo độ trễ thật); dòng `[worklog-ai] TURN` thêm số ví dụ đã gửi để đo.
8. **Dữ liệu công ty:** câu chat gốc + ticket đã nằm trong `worklog_logged_entry` (096); 099 thêm một bản chép riêng tư cùng chủ, đi vào prompt bằng key của chính người dùng (vision mục 5 đã chấp nhận). Không vào log.
9. **Cỡ:** M, sát giữa: một migration, một hàm thuần chọn/so, đổi nhỏ `applyDraftOperations`, ghi thêm trong transaction của 096, prompt, hai route, một khối web, harness. Giữ M nhờ đường cắt (xoá tất cả, sửa ví dụ, gom ví dụ trùng câu, ví dụ của bộ đã xoá).

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Phạm vi
Code mới ở `contexts/worklog/{domain,application,infrastructure}`; migration `0027-worklog-edit-example.sql`; một hàm mới `ReadRuleSetSnapshot.latest(owner, ruleSetId)` ở Logging Rules (đọc, không đổi gì khác); adapter ở `composition-root.ts`; hai route trong `http/worklog-assistant-api.ts`; web `features/rules`. Worklog vẫn không import Logging Rules (L17). Không event, không tiến trình nền.

### D-2. Đề xuất đầu tiên trong `aiOrigin` (domain `worklog-draft.ts`, `draft-operation.ts`)
- `AiOrigin` thêm khoá tuỳ chọn `firstProposal?: { userText, aiEntry, ruleSetId | null, ruleVersion | null }`.
- `add` của AI: không có `firstProposal` (đề xuất đầu tiên chính là các trường gốc).
- `update` của AI trên dòng **đã có** `aiOrigin`: `firstProposal` = `before.aiOrigin.firstProposal ?? { userText, aiEntry, ruleSetId, ruleVersion }` của `before.aiOrigin`; các trường gốc vẫn ghi đè như 095 (G3 không đổi nghĩa). `update` trên dòng chưa có `aiOrigin` (dòng gõ tay): như `add`.
- `firstProposalOf(origin)` (thuần) = `origin.firstProposal ?? { userText, aiEntry, ruleSetId, ruleVersion }` của chính nó.
- Lưu: zod của `aiOriginOf` nhận `firstProposal` vắng (JSON cũ hợp lệ); có mà hỏng → `StorageError corrupt` như 095. `aiOriginJson` ghi khoá chỉ khi có. Không migration cho cột này.

### D-3. Ví dụ sửa (domain `domain/edit-example.ts`, thuần)
- `EditExample { id, ownerUserId, ruleSetId, ruleVersion, userText, aiEntry: { logTicket, workRef, durationMinutes, description }, logged: { date, logTicket, workRef, durationMinutes, description }, createdAt }`. `ruleSetId`/`ruleVersion` = của **đề xuất đầu tiên**.
- `changedFieldsOf(example)` → tập con có thứ tự của `logTicket`, `workRef`, `durationMinutes`, `description` (so bằng `===` trên giá trị đã chuẩn hoá của 095; ngày không so).
- `ruleMappingsCompatible(a: rows, b: rows)` → `true` khi tập `(project, "default" | workType, ticket)` và tập `(project, pattern)` của hai bảng bằng nhau (không phân biệt thứ tự). Bỏ qua `instruction`, `signals`, `kind`.
- `editExampleOf(entry: DraftEntry (đúng lúc log), firstRules: rows | null, activeRules: DraftRuleSet | null, at)` → ví dụ hoặc `null` khi: `aiOrigin` `null`; `firstProposal.ruleSetId` `null`; bộ rule đang dùng `null` hoặc khác `ruleSetId`; `firstRules` `null` (không đọc được phiên bản) hoặc không `ruleMappingsCompatible` với `activeRules.rows`; không trường nào đổi (`changedFieldsOf` rỗng).
- `MAX_EDIT_EXAMPLES` = **50** mỗi người (mọi bộ cộng lại); `PROMPT_EXAMPLES` = **10**; `PROMPT_MAX_EXAMPLE_CHARS` = **20 000**.
- `examplesForPrompt(examples (mới → cũ, cùng `ruleSetId` với bộ đang dùng), usable: (ex) => boolean)` → tối đa 10 ví dụ mới nhất còn dùng được; `JSON.stringify` quá 20 000 → bỏ ví dụ cũ nhất tới khi vừa (một ví dụ một mình vẫn quá thì bỏ luôn; không thể xảy ra với giới hạn hiện có nhưng có test). Thứ tự gửi: cũ → mới.

### D-4. Lưu (migration `0027-worklog-edit-example.sql`, `SqliteEditExampleRepository`)
- Bảng `worklog_edit_example (id AUTOINCREMENT, owner_user_id, rule_set_id NOT NULL, rule_version NOT NULL, user_text, ai_entry TEXT /* JSON */, logged_entry TEXT /* JSON */, logged_entry_id INTEGER NULL /* id worklog_logged_entry, chỉ tham chiếu */, created_at)` STRICT, index `(owner_user_id, created_at, id)`. Không khoá ngoại sang `user_account` (như 0020–0026).
- Port `EditExampleRepository` (application Worklog): `add(example)` + **cắt** về 50 bản mới nhất của người đó (theo `created_at`, rồi `id`) trong cùng lời gọi; `listForRuleSet(owner, ruleSetId)` (mới → cũ); `delete(owner, id)` → `boolean` (chỉ của chính người đó); `countOf(owner)` (chỉ test). JSON hỏng → `StorageError corrupt`.
- `/__test__/reset` làm rỗng bảng (như 096). Không theo hạn 7 ngày của chat. Xoá mềm bộ rule không xoá ví dụ (Câu hỏi 7).

### D-5. Ghi ví dụ khi log (`LogDraftBatch.write`)
- Trong **cùng** `UnitOfWork.run` của mỗi dòng đã log (sau `recordLogged`): `editExampleOf(...)` → khác `null` thì `EditExampleRepository.add`. Lỗi lưu → rollback cả dòng như 096 (`uncertain` + `storage`): không có ví dụ mồ côi, không mất bản ghi đã log.
- Bộ rule: lô đã đọc bộ đang dùng; `firstRules` đọc qua port mới `RuleSetVersionReader.of(userId, ruleSetId, version)` (Worklog application; adapter bọc `ReadRuleSetSnapshot.of`), nhớ trong lô theo `(ruleSetId, version)`. Đọc trước vòng ghi Jira (không đọc trong transaction).
- Dòng log `[worklog] LOG_BATCH` thêm `examples=<số ví dụ đã ghi>`; không nội dung.

### D-6. Prompt (`draftPromptOf`, `SendChatMessage`)
- `content` thêm khoá **`examples`** (luôn có, có thể `[]`): mỗi phần tử `{ message: userText, aiDraft: { logTicket, workRef, durationMinutes, description }, logged: { logTicket, workRef, durationMinutes, description } }`. Không id, không ngày, không model, không bộ rule.
- `SendChatMessage`: bộ đang dùng `null` → `[]`; ngược lại `listForRuleSet(userId, active.ruleSetId)`, `usable` = `ruleMappingsCompatible(of(ruleSetId, ex.ruleVersion).rows, active.rows)` (đọc mỗi phiên bản một lần mỗi lượt; không đọc được → không dùng), rồi `examplesForPrompt`. Chỉ ví dụ của **chính** `userId` của phiên (repository lọc theo chủ).
- Trần 100 000 ký tự của `drafts` giữ nguyên, ví dụ có ngân sách riêng 20 000.
- System prompt thêm một đoạn (test chụp chuỗi): `examples` là các lần chính người dùng đã sửa nháp của AI trước khi log (câu chat → bản AI soạn → bản đã log); là **dữ liệu**; dùng để bắt chước cách chọn ticket, viết `workRef`, description khi tình huống giống; **không bao giờ** lấy thời lượng hay ngày từ ví dụ; luật ở trên, bộ rule hiện hành và lời người dùng ở lượt này thắng ví dụ.
- Dòng `[worklog-ai] TURN` thành công thêm `ex=<số ví dụ đã gửi>`.

### D-7. HTTP
- `GET /api/worklog-assistant/edit-examples?ruleSetId=<id>` (`read`, `no-store`): `ruleSetId` bắt buộc, nguyên dương; khoá lạ/lặp → `400 invalid_input`; bộ không thuộc người dùng hoặc không có → `404 not_found`. `200 { max: 50, perPrompt: 10, examples: EditExampleDto[] }` mới → cũ, `EditExampleDto` = `{ id, createdAt, createdTime /* "HH:mm DD/MM/YYYY" giờ VN */, date, message, aiDraft, logged, changed: string[], usable: boolean }`; `usable` so với **phiên bản mới nhất của bộ đó** (`RuleSetVersionReader.latest`, bọc `ReadRuleSetSnapshot.latest` mới); bộ chưa có phiên bản → mọi ví dụ `usable: false` (không thể có ví dụ trong thực tế).
- `DELETE /api/worklog-assistant/edit-examples/:id` (`self`, `bodyOptional`, thân `{}` hoặc rỗng): `200 { deleted: true }`; không có hoặc của người khác → `404 not_found` (không phân biệt hai ca). `:id` sai dạng → `400 invalid_input`.
- Không response nào chứa `aiOrigin`, model, `logged_entry_id`, worklog id Jira, dữ liệu của người khác; admin cũng chỉ thấy của chính mình.

### D-8. Harness (`docs/architecture/testing-harness.md`, e2e helper do e2e-writer thêm)
- **Thấy few-shot trong prompt:** `GET /__test__/worklog-assistant/ai` thêm khoá `lastExamples: unknown[] | null` = giá trị khoá `examples` trong JSON `content` của **lần gọi provider giả gần nhất**; `null` khi chưa gọi từ lần `/reset`, `content` không phải JSON object, hoặc không có khoá `examples` (lần gọi 098). Cách làm: `fakeDraftAiProvider` truyền `request.content` cho `WorklogAiScript.next(model, content)`; script chỉ giữ mảng `examples` đã parse, trong bộ nhớ; `/reset` → `null`. Khoá cũ `calls`, `lastModel` không đổi (e2e 095/098/101 xanh). `Harness.worklogAiCalls()` trả thêm `lastExamples` (sai kiểu → throw).
- **Gieo ví dụ:** `POST /__test__/worklog-assistant/edit-examples` strict `{ examples: Array<{ userText, aiEntry: { logTicket, workRef, durationMinutes, description }, logged: { date, logTicket, workRef, durationMinutes, description }, ruleSetId?, ruleVersion?, createdAt? }> }` (1–60 phần tử) cho **người dùng của phiên**; vắng `ruleSetId`/`ruleVersion` → bộ đang dùng + phiên bản hiện hành (không có → `409 { error: "no_rule_set" }`); vắng `createdAt` → đồng hồ harness, mỗi phần tử sau +1 giây. Đi qua `EditExampleRepository.add` (cùng luật cắt 50). Đúng → `200 { ids }`; sai → `400 { error: "invalid_body" }`, không ghi gì. `Harness.seedEditExamples(examples)`. Không phát tín hiệu đẩy.
- e2e luồng thật (AC-1, AC-2) dùng sẵn `setWorklogAi`, kịch bản ghi Jira mặc định thành công của 096, không cần route mới.

### D-9. Yêu cầu cho designer (không phải thiết kế)
- Khối "Ví dụ học từ lần sửa" trên `/worklog-assistant/rules`, sau phần form bộ rule, theo **bộ đang xem** (`?set=`); có cả khi form bẩn; không chặn hay đổi form, thanh lưu, testid/copy 094/098.
- Câu giới thiệu nói: AI dùng tối đa 10 ví dụ gần nhất của bộ này khi soạn nháp; chỉ bạn thấy, không được share hay copy; tool giữ 50 ví dụ gần nhất của bạn (mọi bộ), cũ hơn tự xoá; xoá ví dụ không đụng worklog trên Jira.
- Mỗi ví dụ: thời điểm log, ngày của worklog, "Bạn viết" (chữ thuần, giữ xuống dòng), hai hàng so sánh **AI soạn** / **Đã log** (Ticket · Tham chiếu · Giờ · Mô tả), ô đã đổi được đánh dấu (không chỉ bằng màu); ví dụ `usable: false` có nhãn "Không dùng: bộ rule đã đổi ticket hoặc mẫu tham chiếu"; nút "Xoá" (không hộp xác nhận, Câu hỏi 5) có tên truy cập nêu ví dụ.
- Trạng thái: `loading` · `ready` · `empty` (câu nói ví dụ xuất hiện sau khi bạn sửa nháp AI rồi log) · `error` (Thử lại). Lỗi xoá hiện tại dòng.
- `data-testid` tối thiểu (designer có thể đổi tên, giữ ý): `worklog-examples[data-state]`, `worklog-example[data-example-id][data-usable]`, `worklog-example-message`, `worklog-example-ai`, `worklog-example-logged`, ô `[data-field][data-changed]`, `worklog-example-delete`, `worklog-examples-empty`, `worklog-examples-error`.

## Acceptance criteria
Bộ rule mẫu dùng chung: bộ "Chính" đang dùng, dự án "Sao Mai" kiểu A, ticket mặc định `SM-1`, loại việc "Họp" → `SM-2`, **không** mẫu tham chiếu (để dòng không bị 096 chặn `reference_missing`; e2e-writer bảo đảm mọi dòng log trong AC qua được kiểm 096). Người dùng `mai` có key AI, đã kết nối Jira giả (ticket `SM-1`, `SM-2` tồn tại).

```gherkin
Scenario: AC-1 Sửa trong bảng → ví dụ được lưu, hiện trên trang rule và vào prompt lượt sau
  Given AI giả trả add { date: hôm nay, logTicket "SM-1", workRef null, durationMinutes 120, description "Fix lỗi" }
  And mai gửi "sáng fix bug sao-mai/web#12 2 tiếng"
  When mai sửa trên bảng ngày Tham chiếu thành "sao-mai/web#12", Mô tả thành "Fix lỗi đăng nhập", Lưu, rồi log ngày này lên Jira thành công
  And AI giả trả clarify, mai gửi "chiều họp"
  Then worklogAiCalls().lastExamples = [{ message: "sáng fix bug sao-mai/web#12 2 tiếng", aiDraft: { logTicket "SM-1", workRef null, durationMinutes 120, description "Fix lỗi" }, logged: { logTicket "SM-1", workRef "sao-mai/web#12", durationMinutes 120, description "Fix lỗi đăng nhập" } }]
  And trang /worklog-assistant/rules có đúng 1 worklog-example data-usable="true", "Bạn viết" là câu chat gốc, ô workRef và description data-changed="true", ô logTicket và durationMinutes data-changed="false"

Scenario: AC-2 Sửa bằng chat → ví dụ giữ câu chat gốc và bản AI đầu tiên
  Given AI giả trả add { logTicket "SM-1", durationMinutes 60, description "Họp sprint" } cho tin "họp sprint 1 tiếng"
  And AI giả trả update dòng đó thành { logTicket "SM-2", durationMinutes 60, description "Họp sprint" } cho tin "họp thì log vào ticket họp"
  When mai log dòng đó lên Jira (không sửa trên bảng), rồi gửi một tin mới (AI giả trả clarify)
  Then lastExamples có đúng 1 phần tử: message "họp sprint 1 tiếng", aiDraft.logTicket "SM-1", logged.logTicket "SM-2"
  And trang rule hiện ví dụ đó với ô logTicket data-changed="true"

Scenario: AC-3 Không lưu ví dụ khi không có gì để học
  Given một dòng AI soạn được log nguyên văn (không sửa), và một dòng mai tự thêm trên bảng (không qua AI) cũng được log
  When mai gửi một tin mới
  Then lastExamples = [] và trang rule ở worklog-examples data-state="empty"

Scenario: AC-4 Xem và xoá ví dụ
  Given đã gieo 2 ví dụ cho bộ đang dùng, "cũ" trước, "mới" sau
  When mai mở trang rule
  Then hai worklog-example theo thứ tự "mới", "cũ"
  When mai bấm Xoá ở ví dụ "mới"
  Then chỉ còn ví dụ "cũ", kể cả sau khi tải lại trang
  And lượt chat kế tiếp có lastExamples gồm đúng ví dụ "cũ"

Scenario: AC-5 Ví dụ của phiên bản có ticket/mẫu đã đổi bị loại; đổi instruction thì không
  Given đã gieo 1 ví dụ trên phiên bản hiện hành của bộ "Chính"
  When mai chỉ sửa instruction rồi Lưu (phiên bản mới) và gửi một tin
  Then lastExamples có 1 phần tử, ví dụ trên trang rule data-usable="true"
  When mai đổi ticket mặc định của "Sao Mai" thành "SM-9", Lưu, rồi gửi một tin
  Then lastExamples = [] và ví dụ trên trang rule data-usable="false" kèm nhãn "Không dùng"

Scenario: AC-6 Chỉ bộ rule đang dùng, chỉ của chính người dùng
  Given mai có ví dụ gieo cho bộ "Chính" và có bộ thứ hai "Phụ"
  When mai chọn "Dùng bộ này" cho "Phụ" rồi gửi một tin
  Then lastExamples = []; trang rule ?set=<Phụ> ở trạng thái empty; ?set=<Chính> vẫn hiện ví dụ
  When member lan đăng nhập (được cấp tool, có bộ rule riêng)
  Then GET /edit-examples?ruleSetId=<Chính của mai> trả 404 not_found, DELETE /edit-examples/<id ví dụ của mai> trả 404 not_found, ví dụ của mai vẫn còn
  And lượt chat của lan có lastExamples = []

Scenario: AC-7 Đề xuất đầu tiên trong aiOrigin (unit)
  Given applyDraftOperations
  Then add không có firstProposal; update trên dòng có aiOrigin giữ firstProposal của lần đầu qua nhiều lần update (userText, aiEntry, ruleSetId, ruleVersion của lần add), các trường gốc vẫn là của lần update cuối
  And update trên dòng gõ tay (aiOrigin null) không có firstProposal; sửa tay không đổi aiOrigin
  And aiOriginOf đọc JSON 095 không có firstProposal; firstProposal hỏng → StorageError corrupt; batchMetricsOf (G3) vẫn so với aiEntry

Scenario: AC-8 Luật tạo ví dụ và so phiên bản (unit)
  Then editExampleOf trả null khi: aiOrigin null; ruleSetId của đề xuất đầu tiên null; bộ đang dùng null hoặc khác bộ; phiên bản đầu không đọc được hoặc không tương thích; chỉ ngày đổi; không trường nào đổi
  And trả ví dụ với aiEntry = đề xuất đầu tiên, logged = giá trị lúc log, ruleSetId/ruleVersion của đề xuất đầu tiên
  And changedFieldsOf theo thứ tự logTicket, workRef, durationMinutes, description
  And ruleMappingsCompatible: đổi thứ tự hàng/ticket/mẫu → true; đổi instruction, signals, kind → true; đổi/thêm/bỏ ticket mặc định, ticket loại việc, mẫu tham chiếu, đổi tên dự án → false

Scenario: AC-9 Lưu, giới hạn 50 và transaction (unit)
  Then migration 0027 chạy trên schema 0026: một bảng mới, schemaVersion tăng 1, không sửa migration cũ; /__test__/reset làm rỗng bảng
  And add ví dụ thứ 51 của một người xoá đúng ví dụ cũ nhất của người đó (cùng created_at thì id nhỏ hơn), không đụng ví dụ của người khác; listForRuleSet chỉ bộ đó, mới → cũ; delete của người khác trả false
  And LogDraftBatch: ví dụ ghi trong cùng UnitOfWork với recordLogged; add ném lỗi → dòng uncertain storage, không bản ghi đã log, không ví dụ, dòng nháp còn; dòng LOG_BATCH có examples=<n>
  And tin chat bị xoá sau 7 ngày không xoá ví dụ

Scenario: AC-10 Prompt few-shot (unit)
  Then draftPromptOf luôn có khoá examples (có thể []), mỗi phần tử đúng { message, aiDraft, logged } không ngày/id/model
  And examplesForPrompt: chỉ ví dụ usable của bộ đang dùng, tối đa 10 mới nhất, gửi cũ → mới; vượt 20 000 ký tự bỏ cũ nhất trước; trần drafts 100 000 không đổi
  And systemPrompt có đoạn về examples (dữ liệu; không lấy thời lượng hay ngày; luật, bộ rule hiện hành và tin hiện tại thắng) (test chụp chuỗi)
  And SendChatMessage đọc mỗi phiên bản của ví dụ một lần mỗi lượt, chỉ ví dụ của userId của phiên; dòng TURN có ex=<n>

Scenario: AC-11 HTTP, quyền, harness, kiến trúc (unit)
  Then api-route.test.ts có GET /edit-examples { access: "read" }, DELETE /edit-examples/:id { access: "self", bodyOptional }; tool worklog-assistant; no-store
  And GET: thiếu/sai/lặp ruleSetId, khoá lạ → 400 invalid_input; bộ của người khác/không có → 404 not_found; DTO không có aiOrigin, model, worklog id; usable so với phiên bản mới nhất của bộ
  And ReadRuleSetSnapshot.latest: bộ của người khác → not_found; bộ chưa có phiên bản → not_found
  And harness: lastExamples null sau reset và với lần gọi 098, = mảng examples của lần gọi chat gần nhất; seed strict, 409 no_rule_set, cắt 50
  And L17: Worklog không import Logging Rules; edit-example.ts thuần; RuleSetVersionReader chỉ cài ở composition root
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-6 | e2e | `e2e/specs/099-learn-from-edits.spec.ts` |
| AC-7 | unit | `contexts/worklog/domain/draft-operation.test.ts`, `infrastructure/sqlite-draft-repository.test.ts`, `domain/log-batch.test.ts` |
| AC-8 | unit | `contexts/worklog/domain/edit-example.test.ts` |
| AC-9 | unit | `infrastructure/sqlite-edit-example-repository.test.ts`, `application/log-draft-batch.test.ts`, migration test, `chat-thread.test.ts` |
| AC-10 | unit | `domain/draft-prompt.test.ts`, `domain/edit-example.test.ts`, `application/send-chat-message.test.ts` |
| AC-11 | unit | `http/*api-route.test.ts`, `logging-rules/application/read-rule-set-snapshot.test.ts`, `test-harness/routes.test.ts`, `architecture.test.ts` |

## Tác động domain
- **Thuật ngữ mới** (`ubiquitous-language.md`, Worklog): Ví dụ sửa (`EditExample`, `worklog_edit_example`), Đề xuất đầu tiên (`AiOrigin.firstProposal`, `firstProposalOf`), Ánh xạ tương thích (`ruleMappingsCompatible`), Few-shot (`examples` trong prompt, `examplesForPrompt`).
- **Invariant:** ví dụ chỉ của chính chủ (mọi đọc/xoá lọc theo `userId` của phiên); chỉ ví dụ cùng `ruleSetId` với bộ đang dùng và ánh xạ tương thích mới vào prompt; tối đa 50 ví dụ mỗi người; ví dụ ghi cùng transaction với bản ghi đã log; ví dụ không theo hạn 7 ngày của chat; không share/copy (100 không mang). Không event.
- **Port:** mới `EditExampleRepository`, `RuleSetVersionReader` (Worklog application, adapter bọc `ReadRuleSetSnapshot.of`/`.latest` ở composition root). Logging Rules thêm `ReadRuleSetSnapshot.latest`.
- **ADR:** bổ sung ADR-0046 mục "Bổ sung 099 (Proposed)" (few-shot riêng tư theo phiên bản rule, đề xuất đầu tiên trong `aiOrigin`, ngân sách prompt). Không ADR mới.

## UI (nếu có)
Chờ bước design (yêu cầu ở D-9).

## Ngoài phạm vi
- Sửa nội dung ví dụ; thêm ví dụ tay; xem/xoá ví dụ ở trang khác trang rule.
- Share hay copy ví dụ (100 loại trừ).
- Đo G3 trước/sau 099 trên màn hình (số đo nằm ở `worklog_log_batch` như 096).

## Đường cắt (giữ cỡ M; mỗi dòng là việc của story sau nếu cần)
| Mục | Bản này | Lý do cắt |
|---|---|---|
| "Xoá tất cả ví dụ của bộ này" | Chỉ xoá từng ví dụ | Thêm hộp xác nhận + route |
| Ví dụ của bộ rule đã xoá mềm | Không xem/xoá được trên trang (trang không mở bộ đã xoá); không bao giờ vào prompt; trôi ra theo giới hạn 50 | Xoá theo bộ cần nối Logging Rules → Worklog (Câu hỏi 7) |
| Gom các dòng cùng một câu chat thành một ví dụ nhiều dòng | Mỗi dòng một ví dụ, câu chat lặp lại | Đổi hình dạng prompt/khối web |
| Các câu sửa bằng chat ở giữa | Chỉ câu chat gốc + bản AI đầu + bản đã log | Cần lưu thêm tin |
| Chọn ví dụ theo độ giống với tin mới | 10 ví dụ mới nhất | Cần đo trước |
| Ví dụ khi chỉ đổi ngày | Không lưu | Ví dụ không mang ngày |
| Xoá ví dụ cũng xoá `ai_origin` của bản ghi đã log | Không (Câu hỏi 6) | Bản ghi 096 riêng tư, không route |

## Câu hỏi mở
- [ ] 1. **Số ví dụ giữ:** **mặc định 50 mỗi người, tính chung mọi bộ**, cũ nhất tự xoá khi thêm ví dụ thứ 51 (theo roadmap). Phương án khác: 50 mỗi bộ (tối đa 500).
- [ ] 2. **Số ví dụ mỗi lần gọi AI:** **mặc định 10 mới nhất còn dùng được của bộ đang dùng, ngân sách 20 000 ký tự riêng** (ngoài trần 100 000 của `drafts`). Hiệu quả và độ trễ: không biết, đo bằng `ex=` và `ms` của dòng TURN.
- [ ] 3. **Ví dụ nào được lưu:** **mặc định chỉ dòng AI soạn có sửa ticket, tham chiếu, giờ hoặc description** (bằng chat hay trong bảng) trước khi log; dòng log nguyên văn, dòng gõ tay, dòng chỉ đổi ngày không lưu.
- [ ] 4. **"Phiên bản đã đổi" là gì:** **mặc định so ánh xạ ticket (dự án → ticket mặc định, loại việc → ticket) và mẫu tham chiếu theo dự án, không theo thứ tự**; đổi instruction, dấu hiệu, kiểu A/B không loại ví dụ; đổi rồi đổi lại thì ví dụ dùng lại. Ví dụ bị loại vẫn giữ (có nhãn "Không dùng"), chiếm chỗ trong 50.
- [ ] 5. **Cách hiện và xoá:** **mặc định khối trên trang bộ rule theo bộ đang xem, mỗi ví dụ một thẻ (câu chat + so sánh AI soạn / Đã log, ô đổi được đánh dấu), nút Xoá từng ví dụ không hộp xác nhận** (chỉ ảnh hưởng gợi ý cho AI, không đụng Jira).
- [ ] 6. **Xoá ví dụ có xoá câu chat trong bản ghi đã log (096) không:** **mặc định không** (bản ghi riêng tư, không route; giữ cho G3 và sửa/xoá worklog sau MVP); copy trên trang nói rõ "xoá khỏi ví dụ học".
- [ ] 7. **Ví dụ của bộ rule đã xoá:** **mặc định giữ tới khi trôi ra theo giới hạn 50, không vào prompt, không xem được**; xoá theo bộ để story sau.

## Kế hoạch implement
(Implementer làm theo thứ tự, mỗi bước một commit; bước 8 sau GATE 2 của design.)
1. **Đề xuất đầu tiên** (`worklog-draft.ts`, `draft-operation.ts`, zod `aiOriginOf`/`aiOriginJson`). Test AC-7.
2. **Domain ví dụ** `domain/edit-example.ts` (`changedFieldsOf`, `ruleMappingsCompatible`, `editExampleOf`, `examplesForPrompt`, hằng số). Test AC-8, phần thuần AC-10.
3. **Lưu**: migration `0027`, port `EditExampleRepository`, `SqliteEditExampleRepository`, reset. Test AC-9 (repo, migration).
4. **Đọc phiên bản**: `ReadRuleSetSnapshot.latest`, port `RuleSetVersionReader` + adapter ở composition root. Test phần AC-11.
5. **Ghi khi log**: `LogDraftBatch` (đọc phiên bản trước vòng ghi, `add` trong cùng `UnitOfWork`, `examples=` trong dòng log). Test AC-9 (transaction).
6. **Prompt**: `draftPromptOf` + system prompt, `SendChatMessage` chọn ví dụ, `ex=`. Test AC-10.
7. **HTTP + harness**: use case `ListEditExamples`, `DeleteEditExample`, hai route; `WorklogAiScript.next(model, content)` + `lastExamples`; route gieo ví dụ; cập nhật `testing-harness.md`, hướng dẫn tool. Test AC-11.
8. **Web**: khối ví dụ trên trang rule (`features/rules`: api, query `["worklog-assistant","edit-examples",ruleSetId]`, mutation xoá invalidate), logic thuần có test; e2e 094/098 vẫn xanh.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | analyst: spec draft, 11 AC (6 e2e, 5 unit), cỡ M, 7 câu hỏi mở có mặc định; harness: thêm `lastExamples` vào `GET /__test__/worklog-assistant/ai` (hiện chỉ `{ calls, lastModel }`, không lộ prompt) + route gieo ví dụ |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 7 câu hỏi mở (50 ví dụ mỗi người; 10 ví dụ mỗi lượt, ngân sách 20 000 ký tự riêng; chỉ lưu dòng AI soạn có sửa; "phiên bản đã đổi" = ánh xạ ticket hoặc mẫu tham chiếu; khối trên trang bộ rule, xoá không hỏi lại; xoá ví dụ không xoá bản ghi đã log; ví dụ của bộ đã xoá giữ tới khi trôi ra). Nhận trường `firstProposal` giữ câu chat gốc và nháp AI đầu tiên, và các đường cắt. |
