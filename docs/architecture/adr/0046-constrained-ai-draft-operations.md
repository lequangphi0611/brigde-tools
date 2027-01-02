# ADR-0046: AI soạn nháp có ràng buộc: thao tác có cấu trúc, code thực thi; gọi AI theo key người dùng qua port của tool

- Trạng thái: Accepted (2026-12-12, implement 095)
- Ngày: 2026-12-12
- Liên quan: story 095 (`docs/features/095-chat-draft-by-day/spec.md`), 096/099/101 (người dùng tiếp theo của các quyết định này), roadmap worklog-assistant mục "ADR cần viết" dòng 5, vision worklog-assistant mục 4 (Soạn nháp, AI), 5 (Dữ liệu), Nhật ký 2026-12-11 (chat tự do, bảng trong chat); ADR-0039 (AI core, port `AiProvider`), ADR-0041 (provider `anthropic-api`), ADR-0045 (bản chụp bộ rule), spec 073 D-5 (port giải credential theo người, công thức cho tool), D-10 (thiếu key → Notice + nút)

## Bối cảnh
- Worklog Assistant cho người dùng kể việc bằng chat tự do; AI đổi lời kể thành dòng nháp log work theo bộ rule. Vision chốt: **AI không tự ghi Jira, không tự tính số liệu**; code cộng giờ, code kiểm.
- AI core chỉ có **một lần gọi có cấu trúc** (JSON Schema, không tool, không streaming, không nhiều lượt). Đầu ra đã parse nhưng **chưa** kiểm theo schema.
- Mỗi lượt gọi bằng **key cá nhân** của người đang dùng (073), không bao giờ key của app; tool không được import Kho bí mật AI hay `@app/ai-core` (L17).
- Nháp có thể bị sửa cùng lúc bằng chat và bằng tay, ở nhiều tab; một lượt AI có thể chạy hàng chục giây.
- Lời kể, mã ticket, instruction là dữ liệu công ty, đi qua LiteLLM tới nhà cung cấp model (đã chấp nhận ở vision mục 5) nhưng không được vào log.

## Các lựa chọn
1. **AI trả danh sách thao tác có cấu trúc** (thêm/sửa/xoá dòng theo `entryId`, hoặc hỏi lại / lạc đề / câu hỏi / log) theo JSON Schema cố định; code kiểm lại, áp **tất cả hoặc không**, tính tổng.
2. AI trả **toàn bộ nháp mới** của các ngày liên quan; code thay nháp cũ. Đơn giản cho prompt, nhưng AI có thể làm rơi/sửa im lặng dòng người dùng đã sửa tay; khó dựng "dòng vừa thêm/sửa" cho bảng trong chat; tốn token theo kích thước nháp.
3. AI trả **văn bản tự do** rồi code phân tích. Không kiểm được, trái nguyên tắc "code thực thi".
4. Nhiều lượt có tool (AI gọi hàm đọc Jira/nháp). AI core không hỗ trợ tool; tăng độ trễ và bề mặt rủi ro.

## Quyết định
Chọn **1**.
- **Schema** `DRAFT_AI_OUTPUT_SCHEMA` (domain Worklog): `{ kind, message, operations[] }`, mọi khoá bắt buộc, giá trị có thể `null`, không khoá thừa. `update` thay cả dòng (AI có bản hiện tại trong prompt). Không có "gộp" ở 095.
- **Code là chốt chặn:** `parseDraftAiOutput` kiểm hình dạng; `applyDraftOperations` kiểm từng dòng (ticket đúng dạng khoá Jira, thời lượng nguyên 1–1440 phút hoặc `null`, ngày ≤ hôm nay giờ VN, giới hạn số dòng/thao tác, `entryId` phải có trong nháp đã gửi cho AI); lỗi bất kỳ → bỏ cả lượt. Câu trả lời cho `off_topic`, `question`, `log_request` là câu cố định của code. Tổng giờ, bảng trong chat (ảnh chụp), **nguồn ticket** (`rules` / `user` / `outside`) do code tính; AI không tự khai.
- **Prompt:** system prompt cố định + `content` là một JSON dữ liệu (giờ VN hiện tại, bản chụp bộ rule đang dùng, nháp 31 ngày, đã log của ngày đang xem, ≤ 6 tin gần nhất của luồng hiện hành, tin mới). System prompt nói rõ `content` là dữ liệu, cấm bịa thời lượng, cấm ticket ngoài bộ rule/lời người dùng, trước 04:00 thiếu ngày thì hỏi lại (luật 04:00 đã bỏ, xem Bổ sung 202).
- **Gọi AI qua port của Worklog** `DraftAssistantAi` (`status`, `draft`), cài ở composition root theo công thức 073: `resolveForUser(userId)` → lý do (tool hiện Notice + nút `/account/ai-key`) hoặc `AnthropicApiProvider.call` với credential theo lần gọi, hạn 60 giây, `max_tokens` 4096, không retry. Nhánh fake: `FakeAiProvider` theo kịch bản harness. Worklog không thấy bản rõ, không import ai-core.
- **Bộ rule** đọc qua port `ActiveRuleSetReader` của Worklog, adapter bọc `ReadRuleSetSnapshot.current` (ADR-0045). Dòng do AI tạo/sửa lưu `aiOrigin` (chữ người dùng, bản AI đề xuất, `ruleSetId`, `version`, model, thời điểm) cho 099/G3, không theo hạn 7 ngày của chat, không ra HTTP.
- **Đồng thời:** nháp có phiên bản theo (người, ngày); một lượt một lúc mỗi người; trước khi áp, lượt kiểm lại phiên bản các ngày bị chạm (đổi → bỏ lượt). Chỉ lượt thành công được lưu (tin người dùng + tin AI + thay đổi nháp trong một transaction).
- **Log:** một dòng `[worklog-ai] TURN` mỗi lượt, chỉ mã/số đếm (kind, số thao tác, ms, lý do lỗi); không nội dung, ticket, model, token.

## Hệ quả
- (+) AI sai chỉ làm hỏng một lượt, không làm hỏng nháp; mọi số liệu người dùng thấy do code tính; dễ khoá bằng unit (hàm thuần) và e2e (AI giả theo kịch bản).
- (+) 101 dùng lại cùng mẫu (AI chỉ phân loại + rút tham số, code trả lời); 099 dùng `aiOrigin`.
- (−) "Không bịa giờ" (và "trước 04:00 hỏi lại", đã bỏ ở Bổ sung 202) chỉ bảo đảm bằng prompt; code chỉ chặn hậu quả (ô thiếu giờ bắt buộc, 096 chặn). Đo khi dùng thật.
- (−) Đã log của ngày khác ngày đang xem không vào prompt (cần lượt đọc Jira thứ hai); bảng trong chat ghi "chưa gồm giờ đã log" cho các ngày đó.
- (−) Tất cả hoặc không: một thao tác sai làm người dùng phải gửi lại cả tin.
- Độ trễ một lượt chưa đo (064/070 không có số cho chat); dòng log có `ms` để đo.

## Ghi nhận khi triển khai (095)
- Đúng quyết định. Code ở `apps/app/src/tools/worklog-assistant/contexts/worklog/`: domain `worklog-draft.ts`, `draft-operation.ts`, `draft-ai-output.ts`, `draft-prompt.ts`, `chat-thread.ts`; application `save-draft-day.ts` (`GetDraftDay`, `SaveDraftDay`), `chat-thread.ts` (`GetChat`, `StartNewChat`), `send-chat-message.ts` (`SendChatMessage`), `draft-views.ts`; port `draft-assistant-ai.port.ts`, `active-rule-set-reader.port.ts`, `draft-repository.port.ts`, `chat-repository.port.ts`; infrastructure `sqlite-draft-repository.ts`, `sqlite-chat-repository.ts`; migration `0025-worklog-draft-chat.sql`. Web `apps/app/web/src/tools/worklog-assistant/features/chat/`.
- **AI để trống `message`**: server dùng câu dự phòng `EMPTY_AI_MESSAGE_FALLBACK` (`operations` → "Mình đã cập nhật nháp.", `clarify` → "Bạn kể rõ hơn giúp mình nhé."); các kind còn lại luôn dùng câu cố định `FIXED_AI_REPLIES`, bỏ `message` của AI.
- **`parseDraftAiOutput` chịu khoá thừa** dù schema gửi AI là strict (khoá bắt buộc và kiểu vẫn kiểm chặt); `kind ≠ operations` thì bỏ qua hẳn `operations`; `operations: []` coi như `clarify`.
- Chữ rỗng sau trim → `400 invalid_input` (spec không có mã riêng).
- **Kiểm phiên bản trước khi áp**: các ngày trong cửa sổ 31 ngày đã gửi AI (kể cả ngày nguồn của `update`/`delete`) so với phiên bản đọc trước lần gọi AI, lệch → `draft_changed`. `add` vào ngày ngoài cửa sổ được phép: ngày đó đọc mới trong cùng `UnitOfWork`, dòng thêm vào cuối, không so phiên bản (AI chưa từng thấy ngày đó).
- Khoá một lượt mỗi người nằm trong bộ nhớ, phạm vi một instance `SendChatMessage` (một tiến trình app, đủ cho single-instance ADR-0015).
- **Dòng log**: thành công `[worklog-ai] TURN user=<id> kind=<kind> ops=<số thao tác> ms=<n>`; lỗi `[worklog-ai] TURN user=<id> failed=<mã> ms=<n>`, mã = `reason` với `ai_failed`/`ai_unavailable`, còn lại là mã `error`; ngoại lệ bất ngờ → `failed=error`. Lỗi kiểm đầu vào (chữ rỗng, quá dài, `invalid_date`) và `turn_in_progress` xảy ra trước khoá, không ghi dòng. L17 khoá: dòng chỉ ghi ở `send-chat-message.ts`, chỉ mang mã và số.
- Provider thật dựng qua hook test riêng `RealWiring.createDraftAiProvider` (tách khỏi `createApiProvider` của 071 để test của bản dịch không đổi), `DRAFT_AI_PROVIDER_OPTIONS = { defaultTimeoutMs: 60_000, maxOutputTokens: 4096 }`; adapter `draftAssistantAiOf` export từ composition root. `AiCallFailure` `process_failed`, `credential_unsupported` → `failed`; hàng đợi kịch bản rỗng ở harness → `502 ai_failed failed`.
- Adapter `ActiveRuleSetReader` (composition root) bọc `ReadRuleSetSnapshot.current`: người đọc đầu tiên của ADR-0045 như đã định.
- Bảng trong chat: trường tổng theo ngày tên `totals` (spec ghi `days`), mỗi ngày bị chạm một dòng, tăng dần theo ngày; `rows` theo thứ tự dòng được chạm lần đầu, dòng `deleted` mang bản trước khi xoá.
- **Web**: ngày của bảng khi URL không có `?date=` lấy `today` của query nhắc `["worklog-assistant","reminder"]` (server, cùng query banner của shell dùng), không dùng đồng hồ trình duyệt. Phần "Đã log trên Jira" là query tắt + `refetch` theo ngày (một lần đọc Jira mỗi lần mở / đổi ngày, không đọc lại sau lượt chat). Form nháp chỉ dựng lại từ server khi sạch, hoặc khi lưu / huỷ / tải lại / đổi ngày; lưu gửi `baseVersion` của bản form làm gốc. Ô Giờ nhận thêm `1h 30m` (dạng hiển thị của chính form, để sửa không phải gõ lại); lỗi Giờ phía web mang mã `invalid_format` (server không thấy giá trị sai). Ví dụ đầu của câu giới thiệu khi chat trống dùng dấu chấm phẩy ("…sao-mai/web#12 1h30; chiều review PR XY-9 30 phút") (UI-3 đã sửa theo, ban đầu ghi dấu phẩy), vì bản có dấu phẩy chứa nguyên văn lời kể của e2e AC-1 và làm `getByText` của AC-10 bắt nhầm.
- e2e 095 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI. Độ trễ một lượt thật chưa đo: bảng kiểm Windows ở `docs/spikes/diagnose.md` ghi `ms` của dòng `[worklog-ai]`.

## Bổ sung 101 (Accepted, 2026-12-12, implement 101; spec `docs/features/101-chat-questions/spec.md`)
- **Câu hỏi đi cùng lần gọi AI của lượt chat**, không có lần gọi thứ hai: `DRAFT_AI_OUTPUT_SCHEMA` thêm khoá bắt buộc `question` (`{ type: worklogs | short_days | rule | other_person | unsupported, from, to, ticket, project }` hoặc `null`). Lý do: AI đã phân loại `question` ở 095; lần gọi thứ hai gấp đôi độ trễ (chưa đo) và chi phí key người dùng. Giá: prompt của câu hỏi vẫn mang nháp + đã log của ngày đang xem.
- **Code trả lời**: với `kind = question`, `message` của AI bị bỏ; mọi chữ và số do code dựng từ mẫu câu cố định sau khi tự đọc Jira (`ReadMyWorklogs.range`, ≤ 31 ngày), ngày nghỉ, bộ rule đang dùng. Câu trả lời nhắc lại khoảng ngày đã hiểu (AI vẫn hiểu ngày tự nhiên như với nháp).
- **Chỉ dữ liệu của người hỏi bằng cấu trúc**: schema không có trường người; code luôn đọc bằng `userId` của phiên. Câu về người khác → `other_person` (từ chối); phân loại nhầm chỉ ra số của chính người hỏi, không lộ dữ liệu.
- `parseDraftAiOutput` chịu `question` vắng khi `kind ≠ question` (đầu ra kiểu 095 vẫn hợp lệ); `kind = question` mà `question` hỏng → `unsupported`, không `bad_output`.

### Ghi nhận khi implement 101
- Domain thuần `domain/chat-question.ts` (`parseQuestionRequest`, `questionRangeOf`, `matchProject`, `answerTextOf`, các hàm dựng câu trả lời); use case `application/answer-question.ts` (`AnswerQuestion`, deps `ActiveRuleSetReader`, `ReadMyWorklogs.range`, `DayOffRepository.listBetween`, đồng hồ). `SendChatMessage` nhận thêm dep `answerQuestion`; composition root nối bằng các đối tượng sẵn có.
- `FIXED_AI_REPLIES` chỉ còn `off_topic`, `log_request`. Chữ câu trả lời cắt cứng ở 4000 ký tự ("…").
- `matchProject`: khớp đúng tên dự án (NFC, không phân biệt hoa thường) trước; không có thì nhận dự án có tên chứa chuỗi hỏi nếu đúng một dự án như vậy; còn lại `project_not_found` (bộ rule không có dự án nào thì câu trả lời không kèm danh sách).
- Lỗi đọc Jira ngoài bốn lý do đã định (ví dụ `invalid_date` của `ReadMyWorklogs`) quy về `jira_read_failed`. Huỷ lượt (đóng trang) giữa lúc đọc → `ai_failed aborted` như 095.
- Payload tin AI trong SQLite thêm `answer` (zod strict, `nullable().optional()`); tin lưu trước 101 đọc ra `answer: null`, DTO bỏ khoá `answer`. Không migration.
- Dòng log thành công của câu hỏi: `[worklog-ai] TURN user=<id> kind=question q=<type> status=<status> ms=<n>`; L17 khoá thêm mẫu này và độ thuần của `chat-question.ts`.
- e2e 101 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI.

## Bổ sung 098 (Accepted, 2026-12-12, implement 098; spec `docs/features/098-instruction-ai-improve/spec.md`)
- **Mẫu AI có ràng buộc dùng cho context thứ hai (Logging Rules):** "Cải thiện instruction bằng AI" gọi AI một lần bằng **key cá nhân của người dùng** (073), không bao giờ key của app, không retry; AI chỉ trả JSON theo `INSTRUCTION_REVIEW_OUTPUT_SCHEMA` (`{ findings[{ kind, text, project }], rewrite }`), code kiểm lại mọi thứ (`parseInstructionReviewOutput`) trước khi trả web.
- **Chỉ đề xuất, không thao tác:** khác 095 (AI trả thao tác nháp để code áp), đầu ra 098 không có thao tác nào; use case không đọc/ghi bộ rule. Đưa bản viết lại vào form là việc của người dùng ("Dùng bản này"), tạo phiên bản là "Lưu" của 094. Đầu ra AI không có đường nào đổi bảng ánh xạ (vấn đề `table_gap` chỉ là chữ gợi ý).
- **Port riêng của context, adapter ở composition root:** `InstructionReviewAi` khai ở application Logging Rules (context không import `@app/ai-core` hay `ai-secrets`); adapter dùng chung hàm gọi bằng key cá nhân với `draftAssistantAiOf` của 095 nhưng **provider riêng** (`INSTRUCTION_REVIEW_PROVIDER_OPTIONS`: hạn 90 giây, `maxOutputTokens` 8192) vì instruction viết lại dài tới 4000 ký tự.
- Nhánh fake dùng chung một `FakeAiProvider` (hàng đợi `/__test__/worklog-assistant/ai`) với 095: không thêm route harness.

### Ghi nhận khi implement 098
- Code: domain `contexts/logging-rules/domain/instruction-review.ts`, use case `application/review-instruction.ts` (`ReviewInstruction`), port `application/instruction-review-ai.port.ts`; composition root `instructionReviewAiOf` + hook `RealWiring.createInstructionReviewAiProvider`; hàm chung `callWithPersonalKey` (rút từ adapter 095, hành vi 095 không đổi); route `POST /api/worklog-assistant/rules/instruction-review` (`self`, `maxBodyBytes` = trần của `PUT /rules`, `no-store`).
- Thứ tự kiểm: `instruction_empty` → `invalid_rule_set` (luật lưu, instruction trước bảng) → gọi AI. Lý do key/base URL → `409 ai_unavailable`; còn lại (gồm `key_rejected`, `access_denied`) → `502 ai_failed`.
- L17 (`architecture.test.ts`) khoá: `instruction-review.ts` chỉ import domain Logging Rules; `review-instruction.ts` chỉ import domain + port; context không import `ai-secrets`; `InstructionReviewAi` chỉ khai ở port, không lớp nào trong tool cài nó; dòng `[worklog-ai] REVIEW` chỉ ở `review-instruction.ts`.
- e2e 098 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI.

## Bổ sung 099 (Accepted, 2026-12-15, implement 099; spec `docs/features/099-learn-from-edits/spec.md`)
- **Few-shot riêng tư theo phiên bản rule:** prompt soạn nháp thêm khoá `examples` (luôn có, có thể rỗng): tối đa 10 ví dụ sửa mới nhất của **chính** người dùng, cùng bộ rule đang dùng, phiên bản tương thích (cùng ánh xạ ticket và mẫu tham chiếu theo dự án) với phiên bản hiện hành; ngân sách 20 000 ký tự riêng, trần 100 000 của `drafts` không đổi. System prompt: ví dụ là dữ liệu, không lấy giờ/ngày từ ví dụ, luật và bộ rule hiện hành thắng.
- **Đề xuất đầu tiên trong `aiOrigin`:** khoá tuỳ chọn `firstProposal` giữ câu chat gốc + bản AI đầu tiên qua các lần AI sửa dòng, để sửa bằng chat cũng thành ví dụ; các trường gốc giữ nghĩa 095 (G3 không đổi).
- **Ví dụ lưu riêng** (bảng `worklog_edit_example`, tối đa 50 mỗi người), ghi cùng transaction với bản ghi đã log của 096; không theo hạn 7 ngày của chat; xoá được từng ví dụ.
- Rủi ro: few-shot làm AI chép giờ (chỉ chặn bằng prompt; code chặn hậu quả như 095/096); độ dài prompt tăng, độ trễ chưa đo.

### Ghi nhận khi implement 099
- Code: domain `contexts/worklog/domain/edit-example.ts` (`changedFieldsOf`, `ruleMappingsCompatible`, `editExampleOf`, `examplesForPrompt`), `worklog-draft.ts` (`FirstProposal`, `firstProposalOf`; `draft-operation.ts` giữ đề xuất đầu tiên khi AI `update`); port `application/edit-example-repository.port.ts` (cắt về 50 mới nhất trong chính `add`), `application/rule-set-version-reader.port.ts` (adapter ở composition root bọc `ReadRuleSetSnapshot.of` / `.latest` mới của Logging Rules, Worklog không import Logging Rules); use case `application/edit-examples.ts` (`ListEditExamples`, `DeleteEditExample`); `infrastructure/sqlite-edit-example-repository.ts`; migration `0028-worklog-edit-example.sql`.
- Ghi ví dụ: `LogDraftBatch` đọc trước (ngoài transaction, trước vòng Jira) phiên bản bộ rule của đề xuất đầu tiên mỗi dòng, rồi trong transaction ghi bản ghi đã log (`recordLogged` trả id) và `EditExampleRepository.add`. Ví dụ không lưu khi không có dòng nào đổi trong 4 trường, khi dòng không do AI soạn, hoặc khi không đọc được phiên bản rule.
- Chọn ví dụ cho prompt: `SendChatMessage` đọc ví dụ của bộ đang dùng trong `UnitOfWork` đọc, so ánh xạ của mỗi phiên bản (mỗi phiên bản đọc một lần mỗi lượt) với phiên bản hiện hành; khoá `examples` nằm giữa `ruleSet` và `drafts` trong JSON `content`.
- Log: `TURN ... ex=<n>` (cả `kind=question`), `LOG_BATCH ... examples=<n>`; L17 khoá mẫu dòng mới.
- Khác spec: `ReadRuleSetSnapshot.latest` trả `snapshot: null` (không `not_found`) cho bộ còn sống chưa có phiên bản, để `GET /edit-examples` trả `200` (mọi ví dụ `usable: false`) như D-7; bộ không có / của người khác / đã xoá → `404`.
- Harness: `POST /__test__/worklog-assistant/edit-examples` (`tools/worklog-assistant/test-harness/edit-example-seed.ts`, đọc thân có trần 2 MiB), `lastExamples` trong `GET /__test__/worklog-assistant/ai` (`WorklogAiScript.next(model, content)`).
- e2e 099 chưa chạy ở môi trường implement (không có trình duyệt); lần chạy thật đầu tiên là CI.

## Bổ sung 114 (Accepted, 2026-12-16, implement 114; spec `docs/features/114-shared-app-key/spec.md`)
- Công thức của ADR này giữ nguyên (tool khai port, composition root cài bằng `resolveForUser`), nhưng `resolveForUser` giờ áp **luật key chung** của ADR-0052: người dùng chưa có key riêng (`not_set`) thì lần gọi dùng key của app. Kết quả của hai port của worklog-assistant (`DraftAssistantAi.draft`, `InstructionReviewAi.review`) mang thêm `keySource` (chỉ để log ` key=user|app`); lỗi gọi bằng key của app (`key_rejected`, `access_denied`, `rate_limited`) tới tool là `failed`. Chi tiết: ADR-0052.

## Bổ sung 115 (Accepted, 2026-12-16, implement 115; spec `docs/features/115-shared-key-scope/spec.md`)
- Công thức giữ nguyên; `resolveForUser` nhận thêm **mã tính năng** của danh mục key chung (`resolveForUser(userId, feature)`), adapter của worklog-assistant ở composition root truyền `WORKLOG_AI_FEATURE` (`"worklog"`) cho mọi lần gọi (chat 095, câu hỏi 101, học từ sửa 099, Cải thiện instruction 098). Admin tắt key chung cho tính năng mà người dùng chưa có key riêng → lý do mới `shared_key_off` đi qua hai port của tool như lý do key (`409 ai_unavailable`, Notice + nút tới trang Key AI). Chi tiết: ADR-0052 Bổ sung 115.
- **Bổ sung 192 (2026-12-26):** prompt không còn `referencePatterns`; phiên bản tương thích của ví dụ sửa chỉ xét ánh xạ ticket.

## Bổ sung 202 (Accepted, 2026-12-29, implement 202b, đổi hướng 202c cùng ngày; spec `docs/features/202-guessed-date/spec.md`)
- **Bối cảnh:** tin nhắn thiếu ngày thì AI tự chọn mà không ai biết là đoán. Hộp xác nhận cần chỉ ra dòng nào do tool tự để ngày, và 205/206 có thể cần tách chúng, nên "ngày rõ" phải là điều code kiểm được, không phải lời AI tự khai.
- **Đổi hướng 202c (user, 2026-12-29):** không nói ngày thì cứ để hôm nay, không xét giờ, đổi ngày ở hộp xác nhận. Bỏ lời báo ngày đoán trong chat (`dateGuesses`, ngày gợi ý) và luật trước 04:00 của 095. Dấu `dateGuessed` giữ lại trong dữ liệu và API, không hiện trên màn (user, 2026-12-29, sau 203f), không chặn log tay; có được tự log theo hẹn không thì chốt ở 205/206.
- **AI trích, code kiểm:** `entry` thêm khoá bắt buộc `dateQuote`: đúng chữ người dùng dùng để nói ngày, hoặc `null`. `resolveDraftDates` chỉ coi ngày là rõ khi chữ có thật trong tin đang gửi (hoặc tin cùng ngày mà bot vừa hỏi lại), là chữ chỉ một ngày trong danh sách của code (`day-words.ts`, xét ngữ cảnh trên tin gốc: "mấy hôm nay" không tính) và khớp ngày AI chọn. Không đạt hoặc thiếu khoá → giữ ngày AI chọn nhưng đánh dấu ngày đoán (không `bad_output`). Danh sách chữ là danh sách cho phép: thiếu một cách nói thì dòng mang dấu thừa. "Hôm nay", "hôm qua" theo lịch của ngày gửi tin, không xét giờ.
- **Không nói ngày thì code đặt ngày:** `null` ở `add` → ngày của bảng đang mở, bỏ qua ngày AI trả; ở `update` của dòng ngày rõ → giữ ngày cũ.
- **Prompt:** `recentMessages` mang ngày gửi; dòng `drafts` đang đoán mang `dateGuessed: true`; tin AI mang `assumedDayEntryIds` (các dòng lượt đó thêm, theo bảng trong chat đã lưu, mà còn ngày đoán) để "à hôm qua nhé" trỏ đúng dòng. Tin người dùng lưu giờ gửi (trước đây là giờ AI trả lời xong). AI được dặn không hỏi và không nhắc ngày tự để.
- **Đã loại:** (a) AI trả cờ `dateStated`: rẻ hơn nhưng không kiểm được; (b) code tự nhận chữ chỉ ngày trong tin: tiếng Việt viết tắt nhiều ("hqua", "t6"), và không biết chữ đó nói về việc nào khi một tin kể nhiều ngày; (c) luôn hỏi lại: thêm một lượt cho cả ca bình thường (epic mục 5); (d) lời báo trong chat kèm nút chuyển, xác nhận (bản 202b đầu): thêm một bước cho mọi tin không nói ngày, trong khi hộp xác nhận đã là chỗ soát trước khi ghi Jira.
- **Giá:** (−) cách nói lạ mang dấu ngày đoán thừa. (−) Quên nói ngày thì chỉ thấy ở hộp xác nhận, không thấy ngay trong chat. (−) "Thứ 6" chỉ kiểm được đúng thứ trong 14 ngày, không biết đúng tuần. (−) Một tin kể nhiều ngày thì code không biết chữ nào thuộc việc nào, dựa vào AI.
- Đồ giả: app fake bật `trustMissingDateQuote`, bước kịch bản không khai `dateQuote` được coi là ngày rõ, nên e2e đã khoá không đổi. App thật không bật. Chưa chạy với model thật.
