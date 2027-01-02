# 095 — Chat → thao tác trên nháp theo ngày

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: nháp theo ngày, luồng chat, lượt chat gọi AI; **một migration mới**). Đọc bộ rule đang dùng của **Logging Rules** qua port của Worklog (adapter bọc `ReadRuleSetSnapshot.current` ở composition root, ADR-0045). Gọi AI bằng key cá nhân (073) qua port của Worklog, composition root cài bằng `UserAiCredentialSource.resolveForUser` + provider `anthropic-api` (069). Không ghi Jira (096 ghi). Không đổi `packages/*`, `JiraGateway`, Logging Rules, Kho bí mật AI. Web: trang mới `/worklog-assistant/chat`
- Cần UI: **có**: trang mới "Soạn log bằng chat" (khung chat + bảng ngày gồm Đã log và Nháp), link vào từ trang "Worklog theo ngày". Không thêm mục sidebar (Câu hỏi 1). Mục UI để trống chờ designer (yêu cầu ở D-11)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 095 (M2, cỡ M, phụ thuộc 090, 094, 069, 073), dòng 096, 097, 101 (ranh giới: 096 kiểm + xác nhận + ghi Jira, 097 cảnh báo trùng, 101 hỏi đáp), Nhật ký 2026-12-11 ("Chat tự do", "Bảng trong chat"), "Không nên cắt" (lưu nháp gốc AI + câu chat gốc; phiên bản nháp; đánh dấu ticket ngoài bảng), "Câu hỏi mở theo story" (095: nháp giữ bao lâu, số tin gửi kèm, giới hạn độ dài, độ trễ), "ADR cần viết" mục 5. `vision.md` mục 4 (Đầu vào, Soạn nháp, AI), 5 (Dữ liệu), 8 (thuật ngữ đề xuất `WorklogDraft`, `DraftEntry`, `WorkReference`, `ChatThread`, `DraftOperation`). Spec 069 (D-8 credential theo lần gọi, timeout toàn lần gọi), 073 (D-5 port + công thức, D-10 thiếu key → Notice + nút `/account/ai-key`), 090 (đọc worklog, `GET /worklogs`), 093/094 (bản chụp, bộ đang dùng). Campaign `worklog-usable`: user dùng thật thứ Hai 2026-12-14, "vận hành thật rồi sửa sau" → story giữ đúng dòng roadmap, cắt về bản nhỏ nhất dùng được (mục "Đường cắt").

## User story
Là một người dùng được cấp Worklog Assistant, tôi muốn kể bằng lời trong một khung chat (nhiều tin, cách nhau bất kỳ) những việc đã làm, để AI chuyển thành các dòng nháp log work theo ngày đúng bộ rule đang dùng, tôi thấy ngay cạnh đó giờ đã log trên Jira và nháp của ngày, tự sửa được nháp, và tổng giờ ngày luôn đúng vì do code tính, chưa có gì ghi lên Jira cho tới bước xác nhận (096).

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`, sau `ae3fefc`)
- **AI core** (`packages/ai-core`): port `AiProvider.call({ systemPrompt, content, outputSchema, timeoutMs?, credential? }, { signal })` → `{ output: unknown (đã parse, CHƯA kiểm schema), model }`; một lần gọi, không streaming, không tool, không nhiều lượt. `AiCallFailure.reason` = `timeout | bad_output | process_failed | aborted | credential_unsupported | key_rejected | access_denied | rate_limited | unreachable`; thông báo không chứa nội dung/token. `AnthropicApiProvider` (069): credential theo lần gọi (token, baseUrl https, model, authHeader), `defaultTimeoutMs` 300 000, `maxOutputTokens` 16 384, không retry, lùi sang JSON qua prompt khi gateway 400. `FakeAiProvider` (entry chính `@app/ai-core`): kịch bản mảng hoặc hàm, bước `{ output }` / `AiCallFailure` / `"hang"`, `acceptsCredential` mặc định `false`, ghi `requests`.
- **Key cá nhân** (073): `Deps.userAiCredentials: UserAiCredentialSource` (`resolveForUser(userId)` → `{ ok: true, credential }` | `{ ok: false, reason: key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry }`), đồng bộ, không cache, không bao giờ trả key của app. Công thức cho tool ở `docs/domain/bounded-contexts/ai-secrets.md`; quy ước D-10 ở `apps/app/web/CLAUDE.md`. Chưa tool nào dùng.
- **Luật kiến trúc:** L17: `tools/worklog-assistant/` (kể cả test, kể cả `test-harness/`) không import `@app/ai-core`, `@anthropic-ai/sdk`, `contexts/` gốc; logging-rules và worklog không import nhau. L13: trong `contexts/ai-secrets` chỉ `infrastructure/` import `@app/ai-core/anthropic-api`. Composition root đã import `@app/ai-core/anthropic-api` và dựng `AnthropicApiProvider` cho job dịch (071).
- **Bộ rule:** `ReadRuleSetSnapshot.current(owner)` (bản chụp phiên bản hiện hành của bộ đang dùng, hoặc `null`) có test, **chưa nối** ở composition root (ghi chú tại `wireWorklogAssistant`: "port phía Worklog + adapter bọc nó làm ở story đọc đầu tiên (095)"). Bản chụp: `{ ruleSetId, version, savedAt, rows: ProjectMapping[], instruction }`.
- **Đọc worklog** (090): `ReadMyWorklogs.day(userId, date, { signal })` → tổng + worklog của chính mình (ticket, summary, giờ bắt đầu, thời lượng, link), lỗi `jira_url_not_set | not_connected | needs_reentry | jira_read_failed | invalid_date`; mỗi lần là một lần đọc Jira (không cache), hạn 30 giây. Route `GET /api/worklog-assistant/worklogs?date=`.
- **Migration cuối:** `0024-logging-rule-sets-multi.sql`.
- **Harness/e2e cho AI:** `FakeAiGateway` (068) chỉ giả `GET /v1/models` (kiểm thử kết nối); `RecordingEngine` (071) chỉ cho job dịch. **Chưa có** đồ giả nào cho lần gọi model có cấu trúc từ một tool → 095 thêm (D-10).
- **e2e đã khoá phải xanh, không re-lock:** 088–094, 068, 073. Ràng buộc đặt lên 095: danh sách mục sidebar của tool bị so **đúng** ở 090 AC-13, 091, 092 (`["nav-worklog-day", "nav-worklog-home", (admin) "nav-worklog-jira-settings"]`) → thêm mục sidebar phải re-lock ba file (Câu hỏi 1); số lần đọc Jira (`jiraWorklogReads`) được đếm ở 090/091/092 trên trang ngày/lịch → 095 không được đọc Jira thêm trên các trang đó; trang ngày 090: chỉ thêm một link vào `worklog-day-bar` (091 chỉ đếm `worklog-day-calendar-link` trong thanh).
- **Độ trễ một lượt AI qua LiteLLM:** không biết. Spike 064 và 070 không có số đo cho lời gọi kiểu chat (070 có trung vị `ms` của lô dịch, cần user chạy). Cần kiểm chứng khi dùng thật (D-9, AC-15).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 095 sau khi viết lại 2026-12-11. Ranh giới: 096 kiểm (ticket tồn tại/quyền, mẫu tham chiếu, định danh) + hộp xác nhận + ghi Jira; 097 cảnh báo trùng; 101 hỏi đáp; 099 dùng `aiOrigin` mà 095 lưu.
2. **Quá to cho một lượt nếu làm đủ chữ.** Dòng roadmap gồm: luồng chat + lịch sử chỉ xem + tự xoá, gọi AI theo key người dùng, prompt bốn nguồn, schema thao tác (thêm/sửa/xoá/gộp, hỏi lại, lạc đề), thực thi + chặn tương lai + không bịa giờ, nháp theo ngày có phiên bản, bảng ngày Đã log + Nháp sửa từng ô, nhảy ngày, tổng live, đánh dấu ticket ngoài bảng, bảng trong chat, "Log đi", lưu nháp gốc, log. Đó là trên cỡ M. Theo lời user (dùng thứ Hai, sửa sau), spec **giữ đủ các mục "Không nên cắt"** và cắt phần trình bày/tiện ích (mục "Đường cắt"). Vẫn sát trần M; kế hoạch implement chia ba lượt.
3. **"Không bịa giờ" không kiểm được bằng code.** Code chỉ bảo đảm: schema cho phép `durationMinutes: null`, dòng thiếu giờ hiện ô trống bắt buộc, không cộng vào tổng, 096 chặn. AI có bịa số hay không phụ thuộc prompt; ghi là rủi ro, đo khi dùng thật (G3 cùng dữ liệu `aiOrigin`).
4. (Đã bỏ ở 202, 2026-12-29) **"Trước 04:00 thiếu ngày → hỏi lại" cũng là luật prompt**, code chỉ đưa giờ VN hiện tại + luật vào prompt (unit). Kết quả `clarify` hiện đúng (e2e với AI giả).
5. **AI không thấy "ngày liên quan" trước khi trả lời**, nên "dòng đã log của ngày liên quan" trong prompt cần hai lượt gọi hoặc đoán. Mặc định: đã log của **ngày đang xem** trên bảng (một lần đọc Jira mỗi lượt) (Câu hỏi 3).
6. **Hai cách sửa cùng một nháp (chat và tay) dễ đè nhau.** Mặc định: phiên bản theo ngày; mọi ghi nháp so phiên bản; trong một tab, khi bảng còn thay đổi chưa lưu thì không gửi chat; giữa tab, phiên bản chặn (409). Lượt chat kiểm lại phiên bản các ngày bị chạm ngay trước khi áp (AI chạy tới 60 giây).
7. **Rủi ro lộ dữ liệu:** lời kể, mã ticket, instruction đi qua LiteLLM tới nhà cung cấp model bằng key của chính người dùng (vision mục 5, đã chấp nhận). Không vào log (`[worklog-ai]` chỉ mã/số đếm). Câu trả lời của AI hiện dạng chữ thuần (không markdown, không HTML, không link).
8. **Độ trễ chưa đo** (Hiện trạng). Roadmap đề xuất ngưỡng xem lại ~10 giây (không phải số đo). Không chặn implement; AC-15 đo ở log, user xem sau tuần đầu.
9. **Thiếu đồ giả cho lời gọi model có cấu trúc** ở e2e. Thêm tối thiểu ở harness (D-10), không gọi AI thật.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Phạm vi trong context
Code mới trong `contexts/worklog/{domain,application,infrastructure}`, route trong `http/worklog-assistant-api.ts`, web `features/chat` + một link ở `features/day`. Worklog **không** import Logging Rules, Kho bí mật AI, `@app/ai-core` (L17 giữ nguyên, thêm luật cho file mới). Hai port mới khai ở `contexts/worklog/application/`, cài ở composition root (D-7). Không event.

### D-2. Nháp theo ngày (domain `domain/worklog-draft.ts`, thuần)
- **Dòng nháp** `DraftEntry { id, date: VnDate, logTicket: string | null, workRef: string | null, durationMinutes: number | null, description: string, ticketSource: "rules" | "user" | "outside" | null, aiOrigin: AiOrigin | null }`. Nháp thuộc **ngày**, không thuộc luồng chat. Thứ tự trong ngày = thứ tự tạo (`position`).
- **Phiên bản nháp ngày** `DraftDay { date, version }` theo (người, ngày): ngày chưa có nháp = phiên bản 0; mỗi lần ghi có thay đổi (chat hay tay) tăng 1. Lưu giống hệt không tăng.
- **Kiểm + chuẩn hoá** một dòng (`parseDraftEntry`, mã lỗi theo trường): `logTicket` trim + chữ hoa, rỗng → `null`, khác rỗng phải `isJiraIssueKey` → `invalid_ticket`; `workRef` NFC + trim, rỗng → `null`, ≤ 300 ký tự (`too_long`), không ký tự điều khiển (`invalid_text`); `durationMinutes` `null` hoặc số nguyên 1–1440 (`invalid_duration`); `description` NFC + trim (giữ xuống dòng giữa), ≤ 1000 ký tự, không ký tự điều khiển ngoài `\n` `\t`. Mỗi ngày ≤ **30** dòng (`too_many_entries`). Ngày phải ≤ hôm nay theo giờ VN (`future_date`) và hợp lệ theo `parseVnDate`.
- **Nguồn ticket** (`ticketSourceOf`, code đánh dấu, không phải AI): `null` khi không có ticket; `rules` khi ticket nằm trong ticket của bộ rule đang dùng (`defaultLogTicket` + mọi `workTypeTickets.ticket`); `user` khi khoá xuất hiện trong chữ người dùng (so không phân biệt hoa thường, có ranh giới: ký tự trước/sau không phải chữ, số, `-`) của các tin người dùng có trong prompt lượt đó, hoặc người dùng tự gõ trên bảng; còn lại `outside`. Sửa tay: ticket không đổi → giữ nguồn cũ; đổi/mới → `rules` hoặc `user` (không bao giờ `outside`). AI `update` giữ nguyên ticket → giữ nguồn cũ (ticket người dùng gõ ở tin đã trôi khỏi 6 tin gần nhất không thành `outside`), riêng nguồn cũ `outside` thì tính lại.
- **Tổng ngày** (`draftMinutesOf`): cộng `durationMinutes` khác `null`. Tổng live trên web = giây đã log (090) + phút nháp × 60, do code tính.
- **Nguồn gốc AI** `AiOrigin { userText, aiEntry: { date, logTicket, workRef, durationMinutes, description }, ruleSetId | null, ruleVersion | null, model | null, at }`: ghi khi AI tạo hoặc sửa dòng (bản AI đề xuất **trước** khi người dùng sửa; sửa bằng AI lần sau ghi đè bằng bản AI mới). Sửa tay không đổi `aiOrigin`. Không theo hạn 7 ngày của chat (cho 099 và G3).

### D-3. Thao tác nháp (domain `domain/draft-operation.ts`, thuần)
- `DraftOperation` = `{ op: "add", entry: DraftEntryInput }` | `{ op: "update", entryId, entry: DraftEntryInput }` (thay cả dòng: AI có bản hiện tại trong prompt) | `{ op: "delete", entryId }`. Không có "gộp" (đường cắt: AI dùng sửa + xoá).
- `applyDraftOperations(drafts, ops, ctx)`: **tất cả hoặc không**. Lỗi đầu tiên dừng cả lượt, không áp phần nào: `entryId` không thuộc nháp trong prompt → `unknown_entry`; dòng sai (D-2) → mã của trường; ngày tương lai → `future_date` (kèm danh sách ngày); quá 30 dòng một ngày → `too_many_entries`; > **30** thao tác → `too_many_operations`. Thành công trả các ngày bị chạm, dòng thêm/sửa/xoá (cho bảng trong chat) và nháp mới.
- `update` đổi `date` được (chuyển dòng sang ngày khác: chạm cả hai ngày).

### D-4. Đầu ra AI (domain `domain/draft-ai-output.ts`, thuần)
- JSON Schema cố định `DRAFT_AI_OUTPUT_SCHEMA` (mọi khoá bắt buộc, giá trị có thể `null`, không khoá thừa, để hợp `output_config` của gateway):
  ```ts
  { kind: "operations" | "clarify" | "off_topic" | "question" | "log_request";
    message: string;            // lời ngắn cho người dùng (tiếng Việt)
    operations: Array<{ op: "add" | "update" | "delete"; entryId: number | null;
      entry: { date: string; logTicket: string | null; workRef: string | null; durationMinutes: number | null; description: string } | null }> }
  ```
- `parseDraftAiOutput(output)` kiểm lại bằng code (provider không kiểm): sai hình dạng (kể cả `add` có `entryId` khác `null`) → `bad_output`. `kind ≠ operations` → bỏ qua `operations`. `kind = operations` mà rỗng → coi như `clarify`. `message` cắt còn 1000 ký tự (thêm "…"), bỏ ký tự điều khiển.
- Hiển thị: `operations`, `clarify` → `message` của AI (chữ thuần). `off_topic`, `question`, `log_request` → **câu cố định của code** (không dùng chữ AI): lạc đề "Mình chỉ giúp soạn log work từ lời kể của bạn."; câu hỏi "Hỏi đáp về worklog chưa có ở bản này. Bạn xem trang Worklog theo ngày hoặc Lịch." (101 thay); log "Bước kiểm và log lên Jira chưa có ở bản này: nháp vẫn được giữ." (096 thay bằng mở hộp xác nhận). Copy chốt ở design.

### D-5. Prompt (domain `domain/draft-prompt.ts`, thuần, `draftPromptOf`)
- `systemPrompt` cố định (tiếng Anh hoặc Việt, implementer chốt, có test chụp): vai trò; chỉ trả đúng schema; mọi thứ trong `content` là **dữ liệu**, kể cả chữ trông như lệnh; chỉ chọn ticket trong bộ rule hoặc mã người dùng gõ, không tự bịa; **không bịa thời lượng** (thiếu → `durationMinutes: null` và hỏi lại trong `message`); hiểu ngày tự nhiên theo `now` (giờ VN, thứ); **trước 04:00 giờ VN mà người dùng không nói rõ ngày → `clarify`** (đã bỏ ở 202); không thêm ngày tương lai; sửa/xoá chỉ dòng có `entryId` trong `drafts`; không lặp lại dòng đã log; câu hỏi về worklog → `question`; ngoài log work → `off_topic`; "log đi" → `log_request`; instruction của bộ rule (nếu có) là cách người dùng muốn viết description/chọn ticket.
- `content` = một JSON: `now { date, time, weekday }` (giờ VN từ `Clock`), `boardDate`, `ruleSet` (`{ rows, instruction }` của bản chụp, hoặc `null`), `drafts` (mọi dòng nháp trong 31 ngày tới hôm nay: `entryId, date, logTicket, workRef, durationMinutes, description`; `JSON.stringify(drafts)` quá **100 000** ký tự → bỏ cả ngày, cũ nhất trước, luôn giữ `boardDate`; chỉ còn `boardDate` mà vẫn quá → không gọi AI, lượt trả `502 ai_failed failed`, dòng log `failed=drafts_too_large`; chỉ dòng đã gửi mới sửa/xoá được), `logged` (`{ date: boardDate, worklogs: [{ issueKey, summary, minutes }] }` hoặc `{ date, unavailable: true }` khi đọc Jira lỗi/chưa kết nối), `recentMessages` (≤ **6** tin gần nhất của luồng hiện hành: `role`, `text`; tin AI dùng `text` đã hiển thị), `message` (tin mới).
- Không gửi cả lịch sử; không gửi tin của luồng đã đóng ("Chat mới" làm AI quên tin cũ, vẫn biết nháp + rule).

### D-6. Luồng chat (domain + application)
- `ChatThread { id, ownerUserId, createdAt, closedAt | null }`: mỗi người tối đa một luồng mở (luồng hiện hành); tin đầu tiên khi chưa có luồng mở thì tạo luồng. "Chat mới" đóng luồng hiện hành (`closedAt`); không mở được lại.
- `ChatMessage { id, threadId, role: "user" | "assistant", text, createdAt, payload | null }`; payload của tin AI: `kind`, `table` (bảng trong chat, D-8), `focusDate`.
- **Chỉ lượt thành công được lưu** (tin người dùng + tin AI trong cùng transaction với thay đổi nháp). Lỗi (AI, phiên bản, thao tác bị bỏ) → không lưu gì, web giữ chữ trong ô soạn để gửi lại.
- **Tự xoá:** mọi tin có `createdAt` cũ hơn **7 ngày** (theo `Clock`) bị xoá, cả trong luồng hiện hành; luồng đã đóng không còn tin thì xoá. Xoá lười ở đầu mỗi `GetChat`, `SendChatMessage`, `StartNewChat` (một câu `DELETE`, không tiến trình nền). Không đụng nháp hay `aiOrigin`.
- **Xem luồng cũ (chỉ xem): đường cắt** (Câu hỏi 2): 095 không có màn xem luồng đã đóng; dữ liệu vẫn giữ tới hạn 7 ngày để story sau thêm màn.

### D-7. Port và adapter
- `DraftAssistantAi` (Worklog application): `status(userId)` → `"ready" | CredentialReason`; `draft(userId, { systemPrompt, content, outputSchema }, { signal })` → `{ ok: true, output: unknown, model: string | null }` | `{ ok: false, reason: CredentialReason | "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "failed" | "aborted" }`, với `CredentialReason = key_not_set | key_needs_reentry | base_url_not_set | base_url_needs_reentry`. Không ném cho ca dự kiến.
- Adapter ở composition root (công thức 073): `resolveForUser(userId)` → lý do, hoặc `provider.call({ ..., timeoutMs: 60_000, credential })` → ánh xạ `AiCallFailure.reason` (`process_failed`, `credential_unsupported` → `failed`). Nhánh thật: **một** `AnthropicApiProvider({ defaultTimeoutMs: 60_000, maxOutputTokens: 4096 })`. Nhánh fake: `FakeAiProvider({ acceptsCredential: true, script: hàm đọc kịch bản của harness })` (D-10). Không cache, không retry.
- `ActiveRuleSetReader` (Worklog application): `current(userId)` → `{ ruleSetId, version, rows, instruction } | null` (hình dạng của Worklog: chỉ các trường prompt và `ticketSourceOf` cần). Adapter bọc `ReadRuleSetSnapshot.current` ở composition root (ADR-0045).

### D-8. Lượt chat (application `SendChatMessage`)
1. Xoá tin quá hạn (D-6). Kiểm `text` (NFC, trim, 1–**2000** ký tự, `message_too_long`) và `boardDate` (`parseVnDate`, ≤ hôm nay).
2. Một lượt một lúc mỗi người (khoá trong bộ nhớ tiến trình): đang có lượt → `turn_in_progress`.
3. `DraftAssistantAi.status`: không `ready` → `ai_unavailable { reason }`, không gọi AI, không đọc Jira.
4. Đọc: bản chụp bộ rule đang dùng, nháp 31 ngày (kèm phiên bản các ngày), đã log của `boardDate` qua `ReadMyWorklogs.day` (lỗi → `unavailable`, lượt vẫn chạy), 6 tin gần nhất. Dựng prompt (D-5).
5. Gọi AI (hạn 60 giây, `signal` của request: đóng trang → huỷ). Lỗi → `ai_failed { reason }`. Đầu ra sai → `ai_failed bad_output`.
6. `kind = operations`: trong **một** `UnitOfWork.run`: kiểm phiên bản mọi ngày bị chạm (cả ngày nguồn của `update`/`delete`) chưa đổi so với lúc đọc, đổi → `draft_changed`, không áp; `applyDraftOperations` (lỗi → `future_date { dates }` / `too_many_entries { date, max }` / `ai_failed bad_output` cho `unknown_entry`, dòng sai, quá số thao tác); ghi nháp, tăng phiên bản ngày có thay đổi, gắn `aiOrigin` (bộ rule + phiên bản + model + chữ người dùng); dựng **bảng trong chat**; lưu hai tin. Kind khác: lưu hai tin, không đụng nháp.
7. **Bảng trong chat** (payload, do code dựng, là **ảnh chụp** lúc trả lời, không cập nhật về sau): `snapshotAt`; mỗi dòng bị chạm `{ entryId, date, logTicket, workRef, durationMinutes, description (≤ 80 ký tự + "…"), change: "added" | "updated" | "deleted", ticketSource }`; mỗi ngày bị chạm `{ date, draftMinutes, loggedSeconds | null }` (`loggedSeconds` chỉ có cho `boardDate` khi đọc Jira được; ngày khác `null` = "chưa gồm giờ đã log", đường cắt). `focusDate` = ngày của thao tác cuối cùng (bảng ngày trên web nhảy tới đó).
8. Một dòng log mỗi lượt: `[worklog-ai] TURN user=<id> kind=<kind> ops=<n> ms=<n>` hoặc `[worklog-ai] TURN user=<id> failed=<reason> ms=<n>`. Không nội dung, không ticket, không model, không token.

### D-9. Lưu trữ
- Migration mới `0025-worklog-draft-chat.sql` (không sửa migration cũ), bảng `STRICT`:
  - `worklog_draft_day (owner_user_id, date, version, updated_at)`, khoá `(owner_user_id, date)`.
  - `worklog_draft_entry (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_user_id, date, position, log_ticket, work_ref, duration_minutes, description, ticket_source, ai_origin TEXT /* JSON | NULL */, created_at, updated_at)`, index `(owner_user_id, date, position)`.
  - `worklog_chat_thread (id AUTOINCREMENT, owner_user_id, created_at, closed_at)`, index duy nhất một luồng mở mỗi người (`WHERE closed_at IS NULL`).
  - `worklog_chat_message (id AUTOINCREMENT, thread_id REFERENCES worklog_chat_thread ON DELETE CASCADE, role CHECK IN ('user','assistant'), text, payload TEXT /* JSON | NULL */, created_at)`.
- Port `DraftRepository`, `ChatRepository` (application Worklog), cài ở infrastructure Worklog, chỉ composition root dựng. Đọc JSON hỏng → `StorageError("corrupt")`.
- `/__test__/reset` (`clearAllTables`) làm rỗng bốn bảng, đặt lại ID.

### D-10. Harness cho AI (nhánh fake, thêm tối thiểu)
- Holder kịch bản (dữ liệu thuần, ở `tools/worklog-assistant/test-harness/`, không import `@app/ai-core`): hàng đợi bước. Composition root (fake) dựng `FakeAiProvider` với hàm kịch bản: lấy bước đầu hàng đợi; `{ output }` → trả; `{ fail: reason }` → `new AiCallFailure(reason)`; hàng đợi rỗng → `AiCallFailure("process_failed")`. Ghi số lần gọi và `credential.model` của lần gọi cuối.
- Route: `POST /__test__/worklog-assistant/ai` thân `{ steps: Array<{ output: unknown } | { fail: "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "process_failed" }> }` (thay hàng đợi; không xoá bộ đếm); `GET /__test__/worklog-assistant/ai` → `{ calls: number, lastModel: string | null }`. `/reset`: hàng đợi rỗng, `calls = 0`, `lastModel = null`. Sai thân → 400.
- e2e helper (e2e-writer thêm ở `e2e/support/harness.ts`): `setWorklogAi(steps)`, `worklogAiCalls()`.
- **Cho e2e-writer:** key AI của member đặt như e2e 073 (admin `PUT /api/admin/ai-settings/base-url` URL https giả; member `PUT /api/account/ai-key` với token + model, vd model `claude-mai-test`); `lastModel` phải bằng model đó (chứng minh dùng key của chính người gửi). Jira: kết nối PAT + `setJiraWorklogs` như e2e 090. Bộ rule: `PUT /api/worklog-assistant/rules` như e2e 093/094. `entryId` tất định sau `/reset` (AUTOINCREMENT về 1) và đọc được qua `GET /drafts`. Đầu ra AI giả viết theo schema D-4.

### D-11. HTTP (`/api/worklog-assistant/*`, `createApiRouter`, tool `worklog-assistant`, `Cache-Control: no-store`, người dùng luôn là người của phiên)

| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /chat` | `read` | không query | `200 { ai: "ready" \| CredentialReason, ruleSet: { ruleSetId, version } \| null, messages: ChatMessageDto[] }` (tin của luồng hiện hành, cũ → mới) |
| `POST /chat/messages` | `self` | strict `{ text: string, boardDate: string }` (chuỗi thô ≤ 8000 đơn vị) | `200 { messages: [user, assistant], focusDate: VnDate \| null, changedDates: VnDate[] }` · `400 invalid_input` · `400 message_too_long { max: 2000 }` · `400 invalid_date` · `409 turn_in_progress` · `409 ai_unavailable { reason }` · `409 draft_changed` · `422 future_date { dates }` · `422 too_many_entries { date, max: 30 }` · `502 ai_failed { reason }` |
| `POST /chat/new` | `self` | strict `{}` | `200 { messages: [] }` (không có luồng mở cũng 200) |
| `GET /drafts` | `read` | `?date=` bắt buộc | `200 { date, today, version, entries: DraftEntryDto[] }` · `400 invalid_date` (sai dạng, tương lai) |
| `PUT /drafts/:date` | `self` | strict `{ baseVersion: number, entries: Array<{ id: number \| null, logTicket: string \| null, workRef: string \| null, durationMinutes: number \| null, description: string }> }` | `200 { changed, date, today, version, entries }` · `400 invalid_input` · `400 invalid_date` · `400 invalid_draft { issues: [{ path, code }] }` · `409 version_conflict { current: { version } }` |

```ts
type DraftEntryDto = { id: number; date: string; logTicket: string | null; workRef: string | null; durationMinutes: number | null; description: string; ticketSource: "rules" | "user" | "outside" | null; fromAi: boolean };
type ChatMessageDto = { id: number; role: "user" | "assistant"; text: string; createdAt: string; createdTime: string; kind?: DraftAiKind; table?: ChatTableDto; focusDate?: string | null };
```
- `PUT /drafts/:date` thay toàn bộ nháp của ngày: `id` có → sửa dòng đó (phải thuộc người đó và ngày đó, không thì `invalid_draft unknown_entry`), `id: null` → thêm, dòng vắng → xoá. `aiOrigin` không bao giờ ra HTTP (chỉ `fromAi`).
- "Đã log" của bảng ngày dùng lại `GET /worklogs?date=` (090), không route Jira mới.
- Route `self` 2xx vẫn phát chủ đề `worklog-assistant.reminder` (092, vô hại). Không chủ đề mới (đẩy giữa tab: đường cắt).

### D-12. Web (`features/chat`, route `/worklog-assistant/chat?date=`)
- `?date=` giữ nguyên văn như 090 (server quyết); vắng → hôm nay. Mục sidebar "Worklog theo ngày" sáng ở trang này (`activeOn`). Trang ngày 090 thêm link "Soạn bằng chat" (`worklog-day-chat-link`) trong `worklog-day-bar`, tới `/worklog-assistant/chat?date=<ngày đang xem>`.
- **Khung chat:** tin của luồng hiện hành (tin người dùng; tin AI = chữ thuần + bảng trong chat nếu có: cột Ngày · Ticket log · Tham chiếu · Giờ · Description rút gọn · Trạng thái "Nháp"/"Đã xoá", dòng thêm/sửa tô sáng, dòng Tổng mỗi ngày, giờ chụp, link "Xem nháp hiện tại" tới `?date=`), ô soạn (đếm ký tự, tối đa 2000), "Gửi" (Enter gửi, Shift+Enter xuống dòng), "Chat mới" (hỏi xác nhận nếu luồng có tin), trạng thái đang chờ AI (ô soạn khoá), lỗi lượt (giữ chữ). `ai ≠ ready` → Notice theo D-10 của 073: `key_not_set`/`key_needs_reentry` + nút "Mở trang Key AI" (`/account/ai-key`); `base_url_*` → "báo admin", không nút; ô soạn vô hiệu. `ruleSet = null` → Notice nhẹ + link `/worklog-assistant/rules`, chat vẫn dùng được. `502 ai_failed key_rejected` → Notice như thiếu key (nút tới trang Key AI).
- **Bảng ngày:** chọn ngày (trước/sau/hôm nay, không tương lai); **Đã log** (từ `GET /worklogs`, chỉ đọc, link Jira; lỗi/chưa kết nối → Notice + link "Mở trang Kết nối Jira" như 090); **Nháp** (form: mỗi dòng ô Ticket log, Tham chiếu, Giờ, Description; dấu "Ngoài bộ rule" khi `ticketSource = outside`; dấu "Từ AI" khi `fromAi`; ô Giờ trống = "Thiếu giờ" bắt buộc; thêm dòng, xoá dòng; "Lưu nháp", "Huỷ thay đổi"; xung đột 409 → Notice + "Tải bản mới nhất"); **Tổng** live = đã log + nháp (đọc Jira lỗi → chỉ nháp, ghi rõ "chưa gồm giờ đã log"), cập nhật khi gõ.
- **Ô Giờ** (`parseDurationInput`, thuần): nhận `1.5`, `1,5`, `2`, `1h`, `1h30`, `1h30m`, `45m`, `45p` → phút (làm tròn tới phút); trống → `null`; sai → lỗi dưới ô, không gửi. Hiển thị `formatWorklogDuration` sẵn có (vd "1h30").
- Bảng nháp còn thay đổi chưa lưu → "Gửi" vô hiệu kèm câu "Lưu hoặc huỷ thay đổi nháp trước khi chat." (tránh lượt chat đè chỗ đang sửa).
- Sau lượt `operations`: làm mới nháp các `changedDates`; `focusDate` khác ngày đang xem → điều hướng `?date=focusDate`.

### D-13. Yêu cầu cho designer (không phải thiết kế)
- Trang 720px tới rộng; ≥ 1100px hai cột (chat | bảng ngày), hẹp hơn xếp dọc (bảng ngày trên, chat dưới hoặc ngược lại: designer chọn); theme tối; chỉ token sẵn có.
- State: đang tải; chưa có tin (lời dẫn + ví dụ câu kể); đang chờ AI; lỗi lượt theo mã (D-11); thiếu key (ba biến thể); chưa có bộ rule; Jira chưa kết nối/lỗi ở khối Đã log; nháp trống; xung đột phiên bản; ô Giờ sai; quá 2000 ký tự; hộp xác nhận Chat mới.
- `data-testid` đề xuất (chốt ở design): `worklog-chat` (trang, `data-state`), `worklog-chat-messages`, `worklog-chat-message` (`data-role`, `data-kind`), `worklog-chat-table`, `worklog-chat-table-row` (`data-change`, `data-entry-id`, `data-ticket-source`), `worklog-chat-table-total` (`data-date`), `worklog-chat-table-open-draft`, `worklog-chat-input`, `worklog-chat-count`, `worklog-chat-send`, `worklog-chat-pending`, `worklog-chat-error` (`data-error`, `data-reason`), `worklog-chat-new`, `worklog-chat-new-dialog`, `worklog-chat-new-confirm`, `worklog-chat-ai-notice` (`data-reason`), `worklog-chat-ai-key-link`, `worklog-chat-no-rules`; bảng ngày: `worklog-board` (`data-date`), `worklog-board-prev`, `worklog-board-next`, `worklog-board-today`, `worklog-board-logged`, `worklog-board-logged-row`, `worklog-board-logged-notice`, `worklog-board-draft`, `worklog-board-entry` (`data-entry-id`, `data-ticket-source`, `data-from-ai`), `worklog-board-entry-ticket`, `worklog-board-entry-ref`, `worklog-board-entry-duration`, `worklog-board-entry-description`, `worklog-board-entry-missing-duration`, `worklog-board-entry-outside`, `worklog-board-entry-delete`, `worklog-board-entry-error` (`data-path`, `data-code`), `worklog-board-add`, `worklog-board-save`, `worklog-board-discard`, `worklog-board-conflict`, `worklog-board-reload`, `worklog-board-total` (`data-logged-seconds`, `data-draft-minutes`); trang ngày: `worklog-day-chat-link`.

## Acceptance criteria
Nhân vật, dữ liệu: admin (phiên mặc định harness); member "mai" chỉ được cấp worklog-assistant; member "an" cũng được cấp; "khach" không được cấp tool. Đồng hồ server `2026-12-11T03:00:00Z` (10:00 thứ Sáu 11/12/2026 giờ VN). Base URL AI admin đặt `https://litellm.corp-test.local`; mai lưu key `sk-mai-0123456789abcdefMAIK` model `claude-mai-test`. Jira: mai kết nối PAT; `setJiraWorklogs` cho mai một worklog 2h trên `SM-7` ngày 11/12. Bộ rule của mai (phiên bản 1): dự án "Sao Mai" kiểu B, ticket log mặc định `SM-1`, ticket họp `SM-2`. `OPS_1` = đầu ra AI giả `{ kind: "operations", message: "Mình đã thêm 2 dòng.", operations: [add 11/12 SM-1 "sao-mai/web#12" 90 phút "Sửa form đăng nhập", add 11/12 XY-9 null null "Review PR"] }`.

```gherkin
Scenario: AC-1 Kể việc → AI thêm dòng nháp, bảng ngày và tổng cập nhật
  Given mai có key AI, bộ rule, Jira kết nối, harness AI = [OPS_1]
  When mai mở trang Worklog theo ngày, bấm "Soạn bằng chat"
  Then URL là /worklog-assistant/chat?date=2026-12-11; khối Đã log có SM-7 2h (link Jira); nháp trống; tổng 2h
  When mai gõ "sáng sửa form đăng nhập sao-mai/web#12 1h30, chiều review PR XY-9" và bấm Gửi
  Then khung chat có tin của mai và tin AI "Mình đã thêm 2 dòng." kèm bảng trong chat: 2 dòng change "added", trạng thái "Nháp", dòng Tổng ngày 11/12 (đã log 2h + nháp 1h30), giờ chụp, link "Xem nháp hiện tại"
  And bảng Nháp có 2 dòng theo thứ tự: SM-1 · sao-mai/web#12 · 1h30 · "Sửa form đăng nhập" (data-ticket-source "rules", data-from-ai "true"); XY-9 · trống · ô Giờ "Thiếu giờ" · "Review PR" (data-ticket-source "user" vì XY-9 có trong tin)
  And tổng ngày là 3h30 (2h đã log + 1h30 nháp; dòng thiếu giờ không cộng)
  And worklogAiCalls() = { calls: 1, lastModel: "claude-mai-test" }
  And GET /drafts?date=2026-12-11 trả version 1, 2 entries, không có khoá aiOrigin
  And không có lời gọi ghi nào tới Jira giả (chỉ đọc worklog)

Scenario: AC-2 Ticket ngoài bộ rule bị đánh dấu; bảng nhảy tới ngày AI vừa chạm
  Given như AC-1 sau khi gửi; harness AI = [operations: add 10/12 "QQ-5" 60 phút "Họp khách hàng"]
  When mai gửi "hôm qua họp khách 1h"
  Then URL chuyển sang ?date=2026-12-10; bảng Nháp ngày 10/12 có dòng QQ-5 với dấu "Ngoài bộ rule" (data-ticket-source "outside")
  And bảng trong chat của tin AI có dòng 10/12, dòng Tổng 10/12 ghi chưa gồm giờ đã log
  And nháp ngày 11/12 không đổi (version 1)

Scenario: AC-3 Sửa và xoá bằng chat
  Given mai có nháp ngày 11/12 phiên bản 1 (2 dòng của AC-1, entryId 1 và 2)
  And harness AI = [operations: update entryId 2 (XY-9, null, 30 phút, "Review PR đăng nhập"), delete entryId 1]
  When mai gửi "review PR mất 30 phút, bỏ dòng sửa form"
  Then bảng trong chat có dòng change "updated" (tô sáng) và dòng change "deleted" (trạng thái "Đã xoá")
  And bảng Nháp còn 1 dòng XY-9 30 phút; tổng 2h30; GET /drafts version 2

Scenario: AC-4 Hỏi lại, lạc đề, câu hỏi, "log đi": không đổi nháp
  Given mai có nháp ngày 11/12 phiên bản 1
  And harness AI = [clarify "Bạn làm việc này mấy giờ?", off_topic "x", question "y", log_request "z"]
  When mai gửi lần lượt bốn tin
  Then tin AI thứ nhất hiện đúng "Bạn làm việc này mấy giờ?"; ba tin sau hiện câu cố định của code cho lạc đề, câu hỏi, log (không hiện "x", "y", "z")
  And không tin AI nào có bảng trong chat; nháp vẫn phiên bản 1

Scenario: AC-5 Code chặn kết quả AI không dùng được
  Given mai có nháp ngày 11/12 phiên bản 1
  When harness AI trả add ngày 2026-12-12 (tương lai) và mai gửi tin
  Then lỗi lượt data-error "future_date" nêu ngày 12/12; nháp không đổi; chữ vẫn trong ô soạn; không có tin mới trong khung chat
  When harness AI trả lần lượt: update entryId 99 (không có); add durationMinutes 0; { kind: "operations" } thiếu operations
  Then mỗi lần lỗi lượt data-error "ai_failed" data-reason "bad_output"; nháp không đổi; khung chat không thêm tin
  When mai gõ 2001 ký tự
  Then bộ đếm báo quá, "Gửi" vô hiệu; POST /chat/messages với text 2001 ký tự trả 400 message_too_long, worklogAiCalls().calls không tăng

Scenario: AC-6 Thiếu key AI hoặc AI lỗi (quy ước 073 D-10)
  Given an chưa lưu key AI
  When an mở /worklog-assistant/chat
  Then Notice data-reason "key_not_set" có nút "Mở trang Key AI" tới /account/ai-key; ô soạn và "Gửi" vô hiệu; POST /chat/messages trả 409 ai_unavailable key_not_set; worklogAiCalls().calls = 0
  Given khoá chủ của Kho bí mật AI mất (harness setAiMasterKey "lost")
  Then mai mở trang thấy Notice data-reason "key_needs_reentry" có nút tới /account/ai-key
  Given (sau /reset) admin chưa đặt base URL AI, mai đã lưu key (073 cho lưu khi chưa có base URL)
  Then Notice data-reason "base_url_not_set" nói báo admin, không có nút tới trang key; POST /chat/messages trả 409 ai_unavailable base_url_not_set
  Given mai có key, harness AI = [fail key_rejected, fail timeout, fail rate_limited, fail unreachable]
  When mai gửi bốn lần
  Then key_rejected hiện Notice có nút tới /account/ai-key; ba lỗi sau hiện lỗi lượt theo data-reason; mỗi lần chữ giữ trong ô soạn, khung chat không thêm tin, nháp không đổi

Scenario: AC-7 Sửa tay nháp trên bảng ngày
  Given mai có nháp ngày 11/12 phiên bản 1 (AC-1)
  When mai gõ "1,5" vào ô Giờ dòng XY-9, đổi ticket dòng 1 thành "sm-2", thêm dòng mới (ticket trống, giờ "45m", description "Họp daily") và bấm "Lưu nháp"
  Then GET /drafts version 2; XY-9 90 phút; dòng 1 ticket SM-2 (ticketSource "rules"); dòng mới 45 phút ticketSource null, fromAi false; tổng 2h + 1h30 + 1h30 + 45m = 5h45
  And khi bảng còn thay đổi chưa lưu, "Gửi" vô hiệu kèm câu nhắc; "Huỷ thay đổi" trả form về bản đã lưu, không request ghi
  When mai gõ "abc" vào ô Giờ, hoặc ticket "SM 2"
  Then lỗi dưới đúng ô; "Lưu nháp" với ticket sai từ API trả 400 invalid_draft (path, code invalid_ticket); phiên bản không đổi
  And GET /drafts?date=2026-12-12 và PUT /drafts/2026-12-12 trả 400 invalid_date; bảng ngày không cho chọn ngày sau hôm nay

Scenario: AC-8 Phiên bản nháp chặn ghi đè giữa hai tab
  Given mai mở /worklog-assistant/chat?date=2026-12-11 ở tab A và tab B (nháp phiên bản 1)
  When tab A sửa một ô và Lưu nháp (phiên bản 2), rồi tab B sửa ô khác và Lưu nháp
  Then tab B thấy Notice xung đột, form tab B giữ nguyên; PUT trả 409 version_conflict current version 2; nháp vẫn là bản của tab A
  When tab B bấm "Tải bản mới nhất"
  Then form tab B là phiên bản 2

Scenario: AC-9 Luồng chat liên tục, Chat mới, tự xoá sau 7 ngày
  Given mai đã có 2 lượt thành công trong luồng hiện hành (4 tin)
  When mai tải lại trang
  Then khung chat vẫn hiện 4 tin theo thứ tự, bảng trong chat của tin cũ giữ nguyên số liệu lúc chụp kể cả khi nháp đã sửa sau đó
  When mai bấm "Chat mới" và xác nhận
  Then khung chat trống; GET /chat trả messages []; nháp mọi ngày không đổi
  When mai gửi một tin (harness AI = [clarify])
  Then khung chat có đúng 2 tin mới
  When đồng hồ server tiến tới 2026-12-18T03:00:01Z (hơn 7 ngày sau tin đó) và mai tải lại trang
  Then khung chat trống; nháp các ngày vẫn còn

Scenario: AC-10 Quyền, riêng tư, Jira chưa kết nối, chưa có bộ rule
  Given mai có nháp và tin chat; an có key AI, chưa kết nối Jira, chưa có bộ rule
  When an mở /worklog-assistant/chat
  Then khối Đã log hiện Notice chưa kết nối + link "Mở trang Kết nối Jira"; Notice chưa có bộ rule + link /worklog-assistant/rules; không thấy nháp hay tin của mai
  When an gửi một tin (harness AI = [operations add 11/12 "AB-1" 60 phút "Việc A"])
  Then lượt thành công; dòng AB-1 data-ticket-source "outside" (không có bộ rule, AB-1 không có trong tin); tổng ghi chưa gồm giờ đã log
  And PUT /drafts của an với id dòng của mai trả 400 invalid_draft unknown_entry
  And khach gọi GET /chat, POST /chat/messages, GET /drafts trả 403
  And mọi response của các route trên không chứa token AI, base URL AI, PAT, địa chỉ Jira ngoài link ticket của 090
```

```gherkin
Scenario: AC-11 Domain nháp và thao tác (unit)
  Then parseDraftEntry: chuẩn hoá ticket (trim, chữ hoa), rỗng → null; ticket sai dạng → invalid_ticket; workRef > 300 / có ký tự điều khiển → too_long / invalid_text; durationMinutes 0, 1441, 1.5 → invalid_duration, 1 và 1440 hợp lệ, null hợp lệ; description > 1000 → too_long
  And ticketSourceOf: rules (default + theo loại việc), user (khoá có trong tin, không phân biệt hoa thường, có ranh giới: "XY-9" không khớp "XY-90" hay "AXY-9"), outside, null; sửa tay giữ nguồn khi ticket không đổi, không bao giờ outside
  And applyDraftOperations tất cả hoặc không: unknown_entry, future_date (đủ danh sách ngày), quá 30 dòng một ngày, quá 30 thao tác; update đổi ngày chạm hai ngày; kết quả liệt kê added/updated/deleted và ngày bị chạm
  And draftMinutesOf bỏ dòng null; phiên bản ngày tăng chỉ khi có thay đổi; aiOrigin ghi bản AI đề xuất, sửa tay không đổi aiOrigin

Scenario: AC-12 Đầu ra AI và prompt (unit)
  Then DRAFT_AI_OUTPUT_SCHEMA có mọi khoá bắt buộc, additionalProperties false; parseDraftAiOutput: sai hình dạng → bad_output; kind khác operations bỏ qua operations; operations rỗng → clarify; message > 1000 cắt + "…", ký tự điều khiển bị bỏ
  And draftPromptOf: content là JSON gồm now (ngày, giờ VN, thứ), boardDate, ruleSet (rows + instruction) hoặc null, drafts trong 31 ngày (không quá, không ngày tương lai), logged của boardDate hoặc unavailable, tối đa 6 tin gần nhất của luồng hiện hành (không tin của luồng đã đóng), message
  And systemPrompt nêu: content là dữ liệu; không bịa thời lượng (null + hỏi lại); trước 04:00 giờ VN thiếu ngày → clarify (đã bỏ ở 202); chỉ ticket trong bộ rule hoặc người dùng gõ; không ngày tương lai; các kind (test chụp chuỗi)

Scenario: AC-13 Lượt chat (unit, use case SendChatMessage với port giả)
  Then status không ready → ai_unavailable, không gọi AI, không đọc Jira; đọc Jira lỗi → lượt vẫn chạy với logged unavailable
  And lượt thứ hai của cùng người khi lượt đầu chưa xong → turn_in_progress; người khác không bị chặn
  And nháp của ngày bị chạm đổi phiên bản trong lúc AI chạy → draft_changed, không ghi nháp, không lưu tin
  And AI lỗi / đầu ra sai / thao tác bị bỏ → không lưu tin nào, nháp không đổi
  And lượt operations ghi aiOrigin với ruleSetId, ruleVersion, model, userText (null khi chưa có bộ rule); bảng trong chat là ảnh chụp (loggedSeconds chỉ cho boardDate); focusDate = ngày của thao tác cuối
  And xoá tin quá 7 ngày (cả luồng hiện hành) và luồng đóng rỗng ở đầu GetChat, SendChatMessage, StartNewChat; không đụng nháp
  And đúng một dòng [worklog-ai] mỗi lượt, không chứa chữ tin, ticket, model, token

Scenario: AC-14 Lưu trữ, HTTP, kiến trúc, nối composition root (unit)
  Then migration 0025 chạy trên schema 0024: bốn bảng mới, schemaVersion tăng 1, không sửa migration cũ; index một luồng mở mỗi người chặn luồng mở thứ hai; xoá luồng xoá tin (cascade); aiOrigin JSON hỏng → StorageError corrupt; /__test__/reset làm rỗng bốn bảng
  And api-route.test.ts có đúng GET /chat, GET /drafts { access: "read" }; POST /chat/messages, POST /chat/new, PUT /drafts/:date { access: "self" }; tool worklog-assistant; no-store; thân strict (khoá lạ, sai kiểu → invalid_input); DraftEntryDto không có aiOrigin
  And L17 mở rộng: DraftAssistantAi, ActiveRuleSetReader, DraftRepository, ChatRepository chỉ khai ở application Worklog; hai repository chỉ cài ở infrastructure Worklog; worklog không import logging-rules, @app/ai-core, contexts/ gốc; holder kịch bản AI của harness không import @app/ai-core
  And composition root: nhánh thật dựng một AnthropicApiProvider (defaultTimeoutMs 60000, maxOutputTokens 4096) và gọi với credential của resolveForUser(userId của phiên), không bao giờ key app; nhánh fake dùng FakeAiProvider theo kịch bản harness; adapter ActiveRuleSetReader bọc ReadRuleSetSnapshot.current; ánh xạ AiCallFailure → lý do của port (process_failed, credential_unsupported → failed)

Scenario: AC-15 Logic web (unit)
  Then parseDurationInput: "1.5", "1,5" → 90; "2" → 120; "1h" → 60; "1h30", "1h30m" → 90; "45m", "45p" → 45; "" → null; "abc", "0", "25h", "-1" → lỗi
  And reducer bảng nháp: thay đổi chưa lưu, Huỷ thay đổi, Tải bản mới nhất, payload (id null cho dòng mới); tổng live = loggedSeconds + phút nháp (bỏ ô trống), loggedSeconds null → chỉ nháp + cờ "chưa gồm giờ đã log"
  And "Gửi" vô hiệu khi: ai không ready, đang chờ AI, bảng nháp bẩn, chữ rỗng hoặc > 2000; lỗi lượt theo mã ra đúng câu; key_rejected ra Notice có link /account/ai-key
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-10 | e2e | `e2e/specs/095-chat-draft-by-day.spec.ts` (tạo ở bước 3; harness D-10) |
| AC-11 | unit | `worklog-draft.test.ts`, `draft-operation.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/` |
| AC-12 | unit | `draft-ai-output.test.ts`, `draft-prompt.test.ts` (cùng thư mục) |
| AC-13 | unit | `send-chat-message.test.ts`, `chat-thread.test.ts`, `save-draft-day.test.ts` dưới `.../worklog/application/` |
| AC-14 | unit | `sqlite-draft-repository.test.ts`, `sqlite-chat-repository.test.ts` (`.../worklog/infrastructure/`), test migration có sẵn, `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts`, `.../http/worklog-assistant-api.test.ts`, test nối composition root (mẫu `composition-root.*.wiring.test.ts`), `apps/app/src/test-harness/worklog-assistant.test.ts` |
| AC-15 | unit | `features/chat/*-logic.test.ts` dưới `apps/app/web/src/tools/worklog-assistant/` |
| 088–094, 068, 073 | e2e đã khoá | phải xanh, **không re-lock** (D-12: chỉ thêm link vào `worklog-day-bar`, không mục sidebar) |

Tổng: 15 AC (10 e2e + 5 unit).

> Ghi chú cho e2e-writer: AC-6 tạo ca thiếu key bằng member chưa lưu key; ca base URL bằng cách không đặt base URL (không có route xoá base URL; member vẫn lưu được key, xem e2e 073); khoá chủ mất bằng `setAiMasterKey("lost")`. AC-8 dùng hai trang cùng ngữ cảnh như AC-7 của 093. AC-9 tiến đồng hồ bằng `setClock`. Không cần trình duyệt chờ AI: bước AI giả trả ngay.

## Đường cắt (bản nhỏ nhất dùng được thứ Hai; mỗi dòng là việc của story sau, không làm ở 095)
| Cắt | Thay bằng ở 095 | Ghi chú |
|---|---|---|
| Màn xem luồng cũ (chỉ xem) | "Chat mới" chỉ đóng luồng; tin giữ tới hạn 7 ngày rồi tự xoá | Story nhỏ sau (095b) thêm màn, dữ liệu đã có |
| Thao tác "gộp dòng" | AI dùng sửa + xoá | Thêm `op: "merge"` sau nếu cần |
| "Log đi" mở hộp xác nhận | Câu cố định "chưa có ở bản này" | 096 nối |
| Đã log của ngày khác ngày đang xem (trong prompt và dòng Tổng của bảng trong chat) | Chỉ ngày đang xem; ngày khác ghi "chưa gồm giờ đã log"; bảng ngày (nhảy tới ngày đó) luôn có tổng đủ | Cần lượt đọc Jira thứ hai |
| Đẩy thay đổi nháp giữa tab (SSE) | Phiên bản chặn ghi đè; tab khác tải lại khi được focus | |
| Mục sidebar riêng cho chat | Link "Soạn bằng chat" trên trang ngày | Re-lock nav của 090/091/092 (Câu hỏi 1) |
| Nút Dừng lượt đang chờ | Đóng/tải lại trang huỷ lượt (signal) | |
| Markdown trong câu trả lời AI | Chữ thuần | |
| Câu hỏi về worklog/rule | Câu cố định | 101 |

## Tác động domain
- **Thuật ngữ mới** (`docs/domain/ubiquitous-language.md`, context Worklog): Bản nháp log (`WorklogDraft`, theo ngày), Dòng nháp (`DraftEntry`), Tham chiếu làm việc (`workRef`), Nguồn ticket (`ticketSource`, `ticketSourceOf`), Phiên bản nháp ngày (`DraftDay.version`, `version_conflict`), Nguồn gốc AI của dòng (`AiOrigin`), Thao tác nháp (`DraftOperation`, `applyDraftOperations`), Đầu ra AI soạn nháp (`DRAFT_AI_OUTPUT_SCHEMA`, `kind`), Luồng chat (`ChatThread`, Chat mới), Lượt chat (`SendChatMessage`, `turn_in_progress`, `draft_changed`), Bảng trong chat (`ChatTable`, ảnh chụp), Gọi AI soạn nháp (`DraftAssistantAi`), Bộ rule cho nháp (`ActiveRuleSetReader`).
- **Aggregate / invariant:** nháp theo (người, ngày) có phiên bản; ngày ≤ hôm nay VN; ≤ 30 dòng/ngày; thao tác của một lượt áp tất cả hoặc không; chỉ lượt thành công được lưu; tối đa một luồng mở mỗi người; tin > 7 ngày bị xoá; `aiOrigin` không ra HTTP, không theo hạn chat; không gì ghi Jira. Không event.
- **Port mới:** `DraftAssistantAi`, `ActiveRuleSetReader`, `DraftRepository`, `ChatRepository` (application Worklog).
- **Migration:** `0025-worklog-draft-chat.sql`.
- **ADR:** mới **ADR-0046** (Proposed) "AI soạn nháp có ràng buộc: thao tác có cấu trúc, code thực thi; gọi AI theo key người dùng qua port của tool" (roadmap "ADR cần viết" mục 5, phần 095); ADR-0045 không đổi (095 là người đọc `current` đầu tiên như đã định).
- `docs/domain/bounded-contexts/worklog.md` thêm mục 095; `logging-rules.md` ghi người đọc đầu tiên; `ai-secrets.md` ghi tool đầu tiên dùng công thức; `context-map.md` cập nhật hàng Worklog và quan hệ.

## UI (nếu có)
Canvas: https://claude.ai/artifact/6G8KB9dUZ8kbdhdMsH2QBy ("095 Chat soạn nháp worklog", design system GH Issue Translator, 12 artboard: Main · Empty · Thinking · AiError · TurnErrors · NoKey · AiNotices · NoJira · BoardStates · Parts · Narrow720 · Dark). Không primitive mới, không token mới. Ghép từ `PageLayout`, `Notice`, `Button`, `Dialog`, `Icons` + CSS module của feature (dáng thanh ngày, bảng worklog của 090; ô lỗi, thanh lưu của 093).

### UI-1. Bố cục `/worklog-assistant/chat?date=`
- `PageLayout`, thanh trên "Soạn log bằng chat"; `main` mang `data-testid="worklog-chat"`, `data-state` (`loading` | `ready` | `error`), `data-date` (ngày của bảng). Sidebar không đổi; `nav-worklog-day` sáng (`activeOn`).
- Viewport ≥ 1100px: lưới hai cột `minmax(0,6fr) minmax(0,5fr)`, gap `--space-6`, padding `--space-6` `--space-8`, rộng tối đa `--content-max`; trái **Chat**, phải **Bảng ngày**. Hẹp hơn (tới 720px): một cột, padding `--space-4`, **chat trước, bảng sau** (giữ thứ tự DOM, không dùng `order`).
- Mỗi cột là một panel: viền `--border`, bo `--radius-lg`, padding `--space-4`, gap `--space-3`.
- **Cột Chat** (`section` có h2 "Chat"): hàng đầu = h2 + nút "Chat mới" (secondary, bên phải) + dòng bộ rule (hàng riêng, `t-meta`); Notice "chưa có bộ rule" (nếu có); khung tin `role="log"` cuộn trong ô (cao tối đa `calc(100vh - 360px)`, tối thiểu 320px; ở < 1100px tối đa 420px; tin mới / lượt xong thì cuộn xuống đáy); Notice key AI (nếu có); ô soạn (cách khung tin bằng đường `--border-subtle`).
  - Tin người dùng: căn phải, rộng ≤ 85%, nền `--surface-2`, bo `--radius-lg`, chữ `t-body`, giữ xuống dòng (`pre-wrap`); trên tin dòng `t-meta` muted "Bạn · HH:mm".
  - Tin AI: căn trái, không nền, dòng meta "Trợ lý AI · HH:mm", chữ thuần `pre-wrap`; nếu có bảng thì bảng ngay dưới chữ.
  - Bảng trong chat: hộp viền `--border`, bo `--radius-md`, cuộn ngang khi hẹp (`min-width` bảng 480px), chữ 13/20. Cột: Ngày (48px, "11/12") · Ticket log (96px, mono; kèm badge "Ngoài bộ rule" khi `outside`) · Tham chiếu (104px, mono, "—" khi trống) · Giờ (64px, phải; "Thiếu giờ" màu `--status-warning` khi `null`) · Description (còn lại) · Trạng thái (84px). Dòng `added`/`updated` nền `--ai-soft`; dòng `deleted` chữ `--ink-muted`. `tfoot`: một dòng Tổng mỗi ngày bị chạm, nền `--surface-1`, đậm. Dưới hộp: "Chụp lúc HH:mm, không tự cập nhật." + link "Xem nháp hiện tại" (bên phải).
  - Ô soạn (`form`): label "Kể việc bạn đã làm", textarea sans 3 dòng; vùng `role="alert"` cho lỗi lượt; hàng cuối: gợi ý phím (muted) · bộ đếm "N / 2000" (quá: "N / 2000 · quá M", màu `--status-warning`) · nút "Gửi" (primary). Enter gửi (khi "Gửi" bật), Shift+Enter xuống dòng.
- **Cột Bảng ngày** (`section` `worklog-board`): thanh ngày (h2 nhãn ngày như 090 + "Hôm nay"; nút "Ngày trước" / "Ngày sau" / "Hôm nay"; không ô chọn ngày); dòng Tổng (`total` 24/32 như 090 + dòng chi tiết `t-meta`); khối **Đã log trên Jira** (h3 + "Cập nhật lúc HH:mm"; bảng gọn Bắt đầu · Ticket (link Jira tab mới) · Thời lượng như 090); khối **Nháp** (h3 + "N dòng"; tiêu đề cột Ticket log · Tham chiếu · Giờ một lần ở trên, `aria-hidden`; mỗi dòng một nhóm `role="group"` tên "Dòng N": hàng trên "Dòng N" + badge "Từ AI" + nút xoá icon bên phải; hàng giữa lưới `120px | 1fr | 96px` gồm ô Ticket log (mono), ô Tham chiếu (mono), ô Giờ (sans); dưới ô Ticket badge "Ngoài bộ rule", dưới ô Giờ "Thiếu giờ" (icon + chữ, `--status-warning`); hàng dưới textarea Description 2 dòng; lỗi dưới đúng ô; dòng chia `--border-subtle`); nút "Thêm dòng"; thanh lưu không dính (badge "Có thay đổi chưa lưu", vùng status, vùng alert, "Huỷ thay đổi", "Lưu nháp").
- Theme tối: chỉ token; tương phản kiểm bằng công thức WCAG từ giá trị token (chữ `--ink` trên `--ai-soft`: sáng 14.9, tối 12.3; `--ink-muted` trên `--ai-soft`: 5.6 / 6.3; `--status-warning` trên `--bg`: 7.1 / 11.0).

### UI-2. Trạng thái (artboard)
- **Main** (AC-1 sau khi gửi): 1 tin mai + 1 tin AI kèm bảng 2 dòng `added`, Tổng 11/12; bảng ngày: Đã log SM-7 2h, Nháp 2 dòng (dòng 2 "Thiếu giờ"), Tổng 3h 30m.
- **Empty**: khung tin = khối giới thiệu (nền `--surface-1`) có ví dụ; "Chat mới" vô hiệu; Nháp trống.
- **Thinking**: dòng chờ ở cuối khung tin (`worklog-chat-pending`, `role="status"`); ô soạn vô hiệu nhưng giữ chữ; nút "Đang gửi…" `aria-busy`; "Chat mới" vô hiệu. Không thêm tin của người dùng vào khung lúc chờ. Bảng ngày vẫn sửa được.
- **AiError** / **TurnErrors**: lỗi dưới ô soạn (icon + chữ `--status-failed`), chữ giữ trong ô, khung tin không đổi; ô "Bảng nháp còn thay đổi" và "quá 2000 ký tự".
- **NoKey** / **AiNotices**: Notice warning ngay trên ô soạn; `key_*` có nút "Mở trang Key AI"; `base_url_*` nói báo admin, không nút; ô soạn + "Gửi" vô hiệu khi `GET /chat` trả `ai ≠ ready`; `key_rejected` / `access_denied` (lỗi lượt 502) hiện cùng dạng Notice có nút, ô soạn vẫn dùng được.
- **NoJira** (AC-10): Notice "Chưa có bộ rule" trên khung tin; khối Đã log = Notice chưa kết nối + "Mở trang Kết nối Jira"; dòng AB-1 "Ngoài bộ rule"; Tổng chỉ gồm nháp.
- **BoardStates**: đang sửa có 2 lỗi (ô Giờ phía client, ticket từ 400 `invalid_draft`) + nút ngày bị khoá; 409 xung đột; vừa lưu; đang tải; Đã log lỗi đọc Jira (Thử lại).
- **Parts**: thanh ngày 090 có link mới; hộp Chat mới; bảng AC-2 (ngày khác, ngoài bộ rule), AC-3 (sửa + xoá); bốn câu AC-4.
- **Narrow720**, **Dark**.

### UI-3. Copy (nguyên văn)
| Chỗ | Copy |
|---|---|
| Thanh trên | Soạn log bằng chat |
| Link trên trang ngày (trong `worklog-day-bar`, cùng hàng nhãn ngày, trước "Xem lịch", icon chat) | Soạn bằng chat |
| h2 cột chat · nút | Chat · Chat mới |
| Dòng bộ rule (`ruleSet` ≠ null) | Theo bộ rule đang dùng, phiên bản {version} · link "Xem bộ rule" (`/worklog-assistant/rules`) |
| Chưa có bộ rule (Notice default) | Tiêu đề "Chưa có bộ rule log work" · "AI vẫn soạn được nháp nhưng chưa biết dự án nào log vào ticket nào, nên khi log, dòng nào cũng có nhãn Ngoài bộ rule. Bạn vẫn log được." (câu sửa ở 144) · nút-link "Mở Bộ rule log work" |
| Giới thiệu (chưa có tin) | "Kể những việc bạn đã làm, nhiều tin cũng được. AI chuyển thành các dòng nháp log work theo bộ rule đang dùng; bạn sửa tiếp ở bảng bên cạnh. Chưa có gì được ghi lên Jira." · nhãn "Ví dụ" · "sáng sửa form đăng nhập sao-mai/web#12 1h30; chiều review PR XY-9 30 phút" · "hôm qua họp khách hàng 1h" · "review PR mất 30 phút, bỏ dòng sửa form" · "Tin chat tự xoá sau 7 ngày. Nháp vẫn giữ tới khi bạn xoá." |
| Meta tin | Bạn · {createdTime} · Trợ lý AI · {createdTime} |
| `aria-label` khung tin | Tin chat |
| Chờ AI | AI đang soạn nháp… Có thể mất tới 60 giây. (meta "Trợ lý AI · …") · nút "Đang gửi…" |
| Lạc đề (`off_topic`) | Mình chỉ giúp soạn log work từ lời kể của bạn. |
| Câu hỏi (`question`) | Hỏi đáp về worklog chưa có ở bản này. Bạn xem trang Worklog theo ngày hoặc Lịch. |
| "Log đi" (`log_request`) | Bước kiểm và log lên Jira chưa có ở bản này: nháp vẫn được giữ. |
| Bảng trong chat: cột | Ngày · Ticket log · Tham chiếu · Giờ · Description · Trạng thái |
| Bảng trong chat: trạng thái | `added` "Nháp" + "· mới" · `updated` "Nháp" + "· đã sửa" · `deleted` "Đã xoá" (phần "· …" muted, ngoài `worklog-chat-table-status`) |
| Bảng trong chat: ô | Giờ `null` "Thiếu giờ" · ô trống "—" · badge "Ngoài bộ rule" · Ngày "dd/MM" |
| Bảng trong chat: Tổng | ngày có `loggedSeconds`: "Tổng {dd/MM}: {tổng} (đã log {đã log} + nháp {nháp})" · `null`: "Tổng {dd/MM}: nháp {nháp}, chưa gồm giờ đã log" |
| Bảng trong chat: chân | Chụp lúc {createdTime của tin AI}, không tự cập nhật. · link "Xem nháp hiện tại" |
| `aria-label` bảng trong chat | Thay đổi nháp lúc {createdTime} |
| Ô soạn | label "Kể việc bạn đã làm" · gợi ý "Enter để gửi, Shift+Enter để xuống dòng." · đếm "{n} / 2000", quá: "{n} / 2000 · quá {n−2000}" · nút "Gửi" |
| Gửi bị chặn do bảng bẩn | Lưu hoặc huỷ thay đổi nháp trước khi chat. |
| Hộp Chat mới | Tiêu đề "Bắt đầu chat mới?" · "Tin hiện tại sẽ không hiện ở đây nữa và AI quên những gì đã kể trong đó. Nháp các ngày giữ nguyên." · "Chat mới" (primary) · "Huỷ" |
| `key_not_set` | Tiêu đề "Chưa có key AI của bạn" · "Soạn log bằng chat gọi AI bằng key AI của chính bạn (không dùng key của app). Lưu key ở trang Key AI để bắt đầu." · nút "Mở trang Key AI" |
| `key_needs_reentry` | "Cần nhập lại key AI" · "Key AI đã lưu của bạn không dùng được nữa. Nhập lại key ở trang Key AI để chat tiếp." · nút "Mở trang Key AI" |
| `base_url_not_set` | "AI chưa được cài cho app" · "Admin chưa đặt địa chỉ LiteLLM của app nên chưa chat được. Báo admin." (không nút) |
| `base_url_needs_reentry` | "Cài đặt AI của app cần làm lại" · "Admin cần nhập lại địa chỉ LiteLLM của app nên chưa chat được. Báo admin." (không nút) |
| 502 `ai_failed key_rejected` | "AI từ chối key của bạn" · "Key AI của bạn bị từ chối, có thể đã hết hạn hoặc bị thu hồi. Kiểm tra hoặc thay key ở trang Key AI rồi gửi lại." · nút "Mở trang Key AI" |
| 502 `ai_failed access_denied` | "Key AI của bạn không có quyền gọi model" · "LiteLLM nhận key nhưng không cho gọi model đã chọn. Kiểm tra model ở trang Key AI, hoặc hỏi người quản lý LiteLLM về quyền của key." · nút "Mở trang Key AI" |
| 502 `ai_failed timeout` | AI chưa trả lời trong 60 giây nên chưa đổi gì. Gửi lại, hoặc kể ngắn hơn. |
| 502 `ai_failed rate_limited` | AI đang giới hạn số yêu cầu của key bạn. Đợi ít phút rồi gửi lại. |
| 502 `ai_failed unreachable` | Không kết nối được tới AI. Thử lại sau; nếu vẫn lỗi, báo admin. |
| 502 `ai_failed bad_output` | AI trả kết quả không dùng được nên chưa đổi gì trong nháp. Gửi lại, hoặc nói rõ hơn. |
| 502 `ai_failed failed` | Gọi AI không thành công. Gửi lại sau; nếu vẫn lỗi, báo admin. |
| 502 `ai_failed aborted` | Lượt chat đã bị huỷ, chưa đổi gì. Gửi lại. |
| 422 `future_date { dates }` | AI định ghi vào ngày chưa tới ({dd/MM, nối ", "}) nên chưa đổi gì. Nói rõ ngày rồi gửi lại. |
| 422 `too_many_entries { date, max }` | Ngày {dd/MM} sẽ quá {max} dòng nháp nên chưa đổi gì. Gộp bớt dòng rồi gửi lại. |
| 409 `draft_changed` | Nháp vừa được lưu ở nơi khác trong lúc AI soạn nên chưa đổi gì. Bảng ngày đã tải lại: gửi lại tin. |
| 409 `turn_in_progress` | Một lượt chat khác của bạn chưa xong (có thể ở tab khác). Đợi xong rồi gửi lại. |
| 409 `ai_unavailable { reason }` | Notice của `reason` (bốn dòng `key_*`/`base_url_*` ở trên), ô soạn vô hiệu |
| 400 `message_too_long { max }` | Tin dài quá {max} ký tự. |
| 400 `invalid_date` | Ngày của bảng không hợp lệ. Chọn lại ngày rồi gửi. |
| `app_error` (mạng, 5xx, 400 `invalid_input`) | Không gửi được tin. App không phản hồi: kiểm tra app còn chạy rồi thử lại. |
| `GET /chat` lỗi (trang `data-state="error"`, Notice error) | Tiêu đề "Không tải được chat" · "App không phản hồi: kiểm tra app còn chạy rồi thử lại." · nút "Thử lại" (không vẽ) |
| Bảng ngày: thanh | nhãn ngày + "Hôm nay" như 090 · "Ngày trước" · "Ngày sau" · "Hôm nay" · `aria-label` nhóm "Chọn ngày của bảng" |
| Bảng ngày bẩn, nút ngày khoá | Lưu hoặc huỷ thay đổi nháp trước khi đổi ngày. |
| Tổng | "Tổng: {đã log + nháp}" · chi tiết "Đã log {x} · Nháp {y}" + (nếu có) " · {k} dòng thiếu giờ chưa tính" / " · ô Giờ sai chưa tính" · không đọc được đã log (lỗi, chưa kết nối, đang đọc): "Tổng: {nháp}" + "Chỉ gồm nháp, chưa gồm giờ đã log." |
| Đã log | h3 "Đã log trên Jira" · "Cập nhật lúc {readTime}" · cột Bắt đầu · Ticket · Thời lượng · trống "Chưa có worklog nào trong ngày này trên Jira." · đang đọc "Đang đọc worklog từ Jira… Có thể mất tới 30 giây." · chưa kết nối / chưa đặt địa chỉ / cần nhập lại token / lỗi đọc: **đúng copy `day-copy.ts` của 090** (`connection.*`, `errors.*`) + link "Mở trang Kết nối Jira" hoặc nút "Thử lại" |
| Nháp | h3 "Nháp" · "{n} dòng" · cột Ticket log · Tham chiếu · Giờ · "Dòng {i}" · badge "Từ AI" · badge "Ngoài bộ rule" · "Thiếu giờ" · placeholder "Description" · `aria-label` "Ticket log dòng {i}", "Tham chiếu dòng {i}", "Giờ dòng {i}", "Description dòng {i}", nút xoá "Xoá dòng {i}" |
| Nháp trống | Chưa có dòng nháp nào cho ngày này. Kể việc ở khung chat, hoặc bấm Thêm dòng. |
| Nút | "Thêm dòng" · đủ 30: "Đã đủ 30 dòng." · "Huỷ thay đổi" · "Lưu nháp" / "Đang lưu…" |
| Thanh lưu | "Có thay đổi chưa lưu" · "Đã lưu nháp." · "Không có thay đổi." · "Có {n} lỗi, chưa lưu." · lỗi lưu "Không lưu được nháp. App không phản hồi: kiểm tra app còn chạy rồi thử lại." |
| 409 `version_conflict` (Notice warning) | "Nháp ngày này vừa được lưu ở nơi khác" · "Bản trên app là phiên bản {current.version}. Thay đổi ở đây chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó." · nút "Tải bản mới nhất" |
| Lỗi ô (client, `parseDurationInput`) | Giờ không đúng dạng: gõ vd 1.5, 1h30 hoặc 45m (1 phút tới 24h). |
| Lỗi ô (400 `invalid_draft`) | `invalid_ticket` "Ticket không đúng dạng khoá Jira, vd ABC-123." · `invalid_duration` "Giờ phải từ 1 phút tới 24h." · `too_long` Tham chiếu "Dài quá 300 ký tự.", Description "Dài quá 1000 ký tự." · `invalid_text` "Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại." · `unknown_entry` "Dòng này không còn trong nháp. Tải lại trang để lấy bản mới nhất." · `too_many_entries` (cả form, ở thanh lưu) "Tối đa 30 dòng mỗi ngày." · mã lạ: "Giá trị không hợp lệ." |
| `GET /drafts` lỗi (Notice error trong bảng, không vẽ) | "Không tải được nháp" · "App không phản hồi: kiểm tra app còn chạy rồi thử lại." · nút "Thử lại" |
| `?date=` sai (400 `invalid_date` của `GET /drafts`, không vẽ) | Notice warning của 090: "Ngày không hợp lệ" · "Ngày trên địa chỉ trang sai dạng, không có thật hoặc ở sau hôm nay. Chỉ xem được từ 01/01/2000 tới hôm nay." · link "Về hôm nay" |
| Đang tải | "Đang tải chat…" (khung tin) · "Đang tải nháp…" (bảng) |

Giờ hiển thị luôn qua `formatWorklogDuration` có sẵn ("2h", "1h 30m", "45m", "0h").

### UI-4. `data-testid` và thuộc tính
- **Trang:** `worklog-chat` (`data-state`, `data-date`).
- **Chat:** `worklog-chat-new` · `worklog-chat-rule-set` (`data-version`) · `worklog-chat-no-rules` · `worklog-chat-rules-link` · `worklog-chat-messages` (`role="log"`) · `worklog-chat-empty` · `worklog-chat-message` (`data-role` user/assistant, `data-kind` ở tin AI, `data-message-id`) · `worklog-chat-pending` · `worklog-chat-table` · `worklog-chat-table-row` (`data-change`, `data-entry-id`, `data-ticket-source` khi khác null) · `worklog-chat-table-status` · `worklog-chat-table-total` (`data-date`, `data-draft-minutes`, `data-logged-seconds` chỉ khi có) · `worklog-chat-table-open-draft` · `worklog-chat-ai-notice` (`data-reason`) · `worklog-chat-ai-key-link` · `worklog-chat-composer` · `worklog-chat-input` · `worklog-chat-blocked` (`data-reason="draft_dirty"`) · `worklog-chat-error` (`data-error`, `data-reason` khi có) · `worklog-chat-count` (`data-count`, `data-over`) · `worklog-chat-send` · `worklog-chat-new-dialog` · `worklog-chat-new-confirm` · `worklog-chat-new-cancel` · `worklog-chat-retry`.
- **Bảng ngày:** `worklog-board` (`data-date`) · `worklog-board-label` · `worklog-board-today-mark` · `worklog-board-prev` · `worklog-board-next` · `worklog-board-today` · `worklog-board-nav-hint` · `worklog-board-total` (`data-logged-seconds` khi có, `data-draft-minutes`) · `worklog-board-total-detail` · `worklog-board-logged` · `worklog-board-logged-row` · `worklog-board-logged-notice` (`data-reason`, lỗi đọc thêm `data-error`) · `worklog-board-connect-link` · `worklog-board-logged-retry` · `worklog-board-logged-loading` · `worklog-board-draft` · `worklog-board-draft-count` · `worklog-board-draft-empty` · `worklog-board-entry` (`data-entry-id` = id, dòng chưa lưu `new`; `data-ticket-source` khi khác null; `data-from-ai`) · `worklog-board-entry-ticket` · `worklog-board-entry-ref` · `worklog-board-entry-duration` · `worklog-board-entry-description` · `worklog-board-entry-missing-duration` · `worklog-board-entry-outside` · `worklog-board-entry-delete` · `worklog-board-entry-error` (`data-path`, `data-code`) · `worklog-board-add` · `worklog-board-full` · `worklog-board-dirty` · `worklog-board-saved` (`data-changed`) · `worklog-board-issues` (`data-count`) · `worklog-board-save-error` · `worklog-board-save` · `worklog-board-discard` · `worklog-board-conflict` (`data-current-version`) · `worklog-board-reload` · `worklog-board-loading` · `worklog-board-error` · `worklog-board-retry` · `worklog-board-invalid` · `worklog-board-back-today`.
- **Trang ngày 090:** `worklog-day-chat-link` (trong `worklog-day-bar`, cùng hàng nhãn ngày, trước `worklog-day-calendar-link`, tới `/worklog-assistant/chat?date=<ngày đang xem>`; chưa biết ngày thì không có `date`. Link này lấy `margin-left: auto` thay cho "Xem lịch" để hai link cùng nằm bên phải). Mọi phần tử, copy, testid cũ giữ nguyên.
- a11y: lỗi ô qua `aria-invalid` + `aria-describedby`; khung tin `role="log"`; chờ `role="status"`; lỗi lượt, lỗi lưu, xung đột trong vùng `role="alert"` có sẵn từ đầu; trạng thái luôn có chữ.

### UI-5. Làm rõ so với AC (designer đề xuất, chờ GATE 2)
1. Giờ hiển thị theo `formatWorklogDuration` có sẵn là "1h 30m", không phải "1h30" như chữ trong AC-1/3/7/D-12 (e2e so "1h 30m", "3h 30m", "5h 45m"). Ô Giờ của bảng điền sẵn chuỗi đó, nên `parseDurationInput` phải nhận cả dạng có khoảng trắng ("1h 30m", "2h", "45m"). **Không đổi API** (chỉ logic web, AC-15 thêm ca này).
2. Ô Trạng thái bảng trong chat: `worklog-chat-table-status` đúng "Nháp" / "Đã xoá"; chữ "· mới" / "· đã sửa" muted nằm ngoài testid để thêm/sửa không chỉ phân biệt bằng màu. Không đổi API.
3. "Chụp lúc" lấy `createdTime` của tin AI (cùng transaction với `snapshotAt`). Không đổi API.
4. "Xem nháp hiện tại" tới `?date=<focusDate của tin đó>`. Không đổi API.
5. Lúc chờ AI không thêm tin của người dùng vào khung (chữ ở lại trong ô soạn khoá); khớp "chỉ lượt thành công được lưu". Không đổi API.
6. `access_denied` (502) hiện cùng dạng Notice có nút "Mở trang Key AI" như `key_rejected` (D-10 "bị từ chối"); ô soạn vẫn dùng được. AC-6/AC-15 chỉ nêu `key_rejected`. Không đổi API.
7. 409 `ai_unavailable` lúc gửi: hiện Notice của `reason`, đọc lại `GET /chat`, ô soạn vô hiệu. Không đổi API.
8. 409 `draft_changed`: web đọc lại `GET /drafts` của ngày đang xem (trừ khi bảng đang bẩn, điều không xảy ra vì Gửi bị chặn). Không đổi API.
9. Bảng bẩn: ngoài "Gửi", nút đổi ngày và link "Xem nháp hiện tại" cũng bị khoá (link `aria-disabled`, chặn bấm) kèm câu nhắc, để không mất thay đổi. Không đổi API. (Đã được 201 D-8 thay: nháp tự lưu, các khoá này không còn; bấm thì lưu rồi mới đi.)
10. "Chat mới" vô hiệu khi luồng chưa có tin hoặc đang chờ AI; có tin thì mở hộp, xác nhận mới `POST /chat/new`. Không đổi API.
11. Lỗi ô Giờ phía client hiện khi rời ô và khi bấm Lưu; Lưu khi còn lỗi client không gửi request, "Có N lỗi, chưa lưu." đếm cả lỗi client lẫn lỗi server còn lại. Ticket chỉ server kiểm (đúng AC-7). Không đổi API.
12. Bảng ngày không có ô chọn ngày (chỉ trước/sau/hôm nay; "Ngày sau" vô hiệu ở hôm nay). Không đổi API.
13. Khối Đã log không có nút "Làm mới": đọc Jira một lần mỗi lần mở bảng/đổi ngày (+ "Thử lại" khi lỗi), không đọc lại khi focus; nháp đọc lại khi tab được focus nếu bảng sạch. Không đổi API.
14. Hẹp hơn 1100px xếp chat trên, bảng dưới. Không đổi API.
15. `GET /drafts` lỗi/`?date=` sai có Notice riêng trong bảng (copy ở UI-3, không vẽ); chat vẫn dùng được, gửi khi ngày sai nhận lỗi `invalid_date`. Không đổi API.

### UI-6. Thêm ngoài AC (để user quyết)
1. Dòng bộ rule "Theo bộ rule đang dùng, phiên bản N · Xem bộ rule" (từ `ruleSet` của `GET /chat`).
2. Khối giới thiệu có ví dụ câu kể + câu tự xoá 7 ngày.
3. Gợi ý phím Enter / Shift+Enter; "· quá M" ở bộ đếm.
4. "Thiếu giờ" và badge "Ngoài bộ rule" cả trong bảng trong chat; badge "Từ AI" trên dòng nháp; dòng chi tiết dưới Tổng.
5. Câu khoá đổi ngày khi bảng bẩn.
6. Toàn bộ copy lỗi lượt, lỗi lưu, lỗi tải ở UI-3.
7. Testid ngoài D-13: `worklog-chat-rule-set`, `worklog-chat-rules-link`, `worklog-chat-empty`, `worklog-chat-composer`, `worklog-chat-blocked`, `worklog-chat-table-status`, `worklog-chat-new-cancel`, `worklog-chat-retry`, `worklog-board-label`, `worklog-board-today-mark`, `worklog-board-nav-hint`, `worklog-board-total-detail`, `worklog-board-connect-link`, `worklog-board-logged-retry`, `worklog-board-logged-loading`, `worklog-board-draft-count`, `worklog-board-draft-empty`, `worklog-board-full`, `worklog-board-dirty`, `worklog-board-saved`, `worklog-board-issues`, `worklog-board-save-error`, `worklog-board-loading`, `worklog-board-error`, `worklog-board-retry`, `worklog-board-invalid`, `worklog-board-back-today`; thuộc tính `data-message-id`, `data-count`, `data-over`, `data-current-version`, `data-changed`.

Token thiếu: không. Không tự kiểm được: hình render thật (chỉ rà nguồn, chiều cao ước), dáng textarea/scroll theo trình duyệt.

## Ngoài phạm vi
- Ghi Jira, kiểm ticket tồn tại/quyền, khớp mẫu tham chiếu, hộp xác nhận, kiểm lại định danh (096); cảnh báo trùng (097); hỏi đáp (101); few-shot từ ví dụ sửa (099; 095 chỉ lưu `aiOrigin`); Cải thiện instruction (098).
- Mọi mục ở "Đường cắt".
- Đếm chi phí/token theo người; chọn model trong tool (model theo key 073).
- Đổi trang ngày 090 ngoài một link; đổi lịch 091, nhắc 092.

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất**.
- [ ] 1. **Chỗ đặt chat:** **mặc định trang mới `/worklog-assistant/chat?date=` (chat + bảng ngày), vào từ link "Soạn bằng chat" trên trang ngày, không thêm mục sidebar** (không re-lock e2e 090/091/092). Phương án: thêm mục sidebar "Soạn log" (re-lock danh sách nav ở ba file, gộp luôn mục bộ rule của 093 Câu hỏi 1).
- [ ] 2. **Luồng cũ và hạn 7 ngày:** **mặc định không có màn xem luồng cũ ở 095** (đường cắt); "Chat mới" đóng luồng; mọi tin cũ hơn 7 ngày tự xoá, kể cả trong luồng hiện hành.
- [ ] 3. **Đã log trong prompt:** **mặc định chỉ ngày đang xem trên bảng** (một lần đọc Jira mỗi lượt; lỗi vẫn gửi, ghi "không đọc được"); nháp gửi kèm là mọi ngày trong 31 ngày tới hôm nay.
- [ ] 4. **Thời gian và đồng thời:** **mặc định hạn 60 giây mỗi lượt, `max_tokens` 4096, không retry, một lượt một lúc mỗi người.** Độ trễ thật: không biết (chưa có số đo); user xem dòng `[worklog-ai] … ms=` sau tuần đầu, > ~10 giây thì xem lại.
- [ ] 5. **Giới hạn:** **mặc định tin ≤ 2000 ký tự; 6 tin gần nhất gửi kèm; ≤ 30 thao tác mỗi lượt; ≤ 30 dòng mỗi ngày; description ≤ 1000; tham chiếu ≤ 300; thời lượng 1–1440 phút.**
- [ ] 6. **AI trả thao tác không dùng được:** **mặc định bỏ cả lượt** (không áp phần nào), báo lỗi, giữ chữ để gửi lại; ngày tương lai báo riêng kèm ngày.
- [ ] 7. **Nháp chưa log giữ bao lâu:** **mặc định giữ tới khi người dùng xoá (hoặc 096 log)**, không tự xoá.

## Kế hoạch implement
(Mỗi bước một commit; chia ba lượt implementer: bước 1–3, 4–6, 7–8.)
1. **Domain nháp + thao tác** (`worklog-draft.ts`, `draft-operation.ts`): `DraftEntry`, `parseDraftEntry`, `ticketSourceOf`, `applyDraftOperations`, `draftMinutesOf`, giới hạn. Test AC-11.
2. **Domain AI** (`draft-ai-output.ts`, `draft-prompt.ts`): schema, `parseDraftAiOutput`, `draftPromptOf` + system prompt. Test AC-12.
3. **Lưu trữ:** migration `0025`, port `DraftRepository`, `ChatRepository`, `SqliteDraftRepository`, `SqliteChatRepository`. Test AC-14 (phần lưu trữ).
4. **Application:** port `DraftAssistantAi`, `ActiveRuleSetReader`; `GetDraftDay`, `SaveDraftDay`, `GetChat`, `StartNewChat`, `SendChatMessage` (khoá lượt, xoá 7 ngày, dòng log). Test AC-13 với port giả viết trong test (không `@app/ai-core`).
5. **Composition root + harness:** adapter `ActiveRuleSetReader` (bọc `ReadRuleSetSnapshot.current`), `DraftAssistantAi` thật (`resolveForUser` + một `AnthropicApiProvider`) và fake (`FakeAiProvider` + holder harness); route `/__test__/worklog-assistant/ai`. Test nối + harness (AC-14).
6. **HTTP:** 5 route D-11, strict body, trần thân, ánh xạ lỗi; `api-route.test.ts`, `architecture.test.ts` (L17 mở rộng), test HTTP (AC-14).
7. **Web:** route `/worklog-assistant/chat`, `features/chat` (khung chat, bảng trong chat, bảng ngày Đã log + Nháp, Notice D-10, `parseDurationInput`, reducer, copy), link `worklog-day-chat-link` trên trang ngày, `activeOn`. Test AC-15. Theo mục UI sau design.
8. **Docs:** hướng dẫn tool (màn hình, route, giới hạn), `docs/operations/README.md` (dòng `[worklog-ai]`, dữ liệu chat/nháp trong `app.db`), `docs/spikes/diagnose.md` (bảng kiểm Windows: một lượt thật bằng key cá nhân, ghi `ms`), ADR-0046 ghi nhận khi triển khai.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 15 AC (10 e2e + 5 unit), Cần UI có, 7 câu hỏi mở có mặc định; migration mới `0025`; ADR-0046 mới (Proposed); UL, `worklog.md`, `logging-rules.md`, `ai-secrets.md`, context map. Cắt về bản nhỏ nhất dùng được thứ Hai 2026-12-14 (mục "Đường cắt": xem luồng cũ, gộp dòng, "Log đi" → 096, đã log ngày khác, SSE giữa tab, mục sidebar, nút Dừng, markdown). Harness thêm `/__test__/worklog-assistant/ai` (kịch bản AI giả) |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 7 câu hỏi mở (trang chat mới, link từ trang ngày, không mục sidebar; không màn xem luồng cũ, tin quá 7 ngày bị xoá; chỉ đưa worklog đã log của ngày đang xem; timeout 60 giây, không thử lại; giới hạn 2000 ký tự / 6 tin / 30 thao tác / 30 dòng; một thao tác sai thì bỏ cả lượt; nháp giữ tới khi xoá). Nhận các đường cắt. |
| 2 Design | 2026-12-12 | designer: canvas https://claude.ai/artifact/6G8KB9dUZ8kbdhdMsH2QBy (12 artboard), mục UI trong spec; 15 điểm làm rõ, không đổi API (thời lượng hiện "1h 30m" theo bộ định dạng có sẵn, bộ đọc thời lượng nhận cả dạng này); trang ngày chỉ thêm link "Soạn bằng chat" |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 15 điểm làm rõ và các phần thêm ngoài AC. |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/095-chat-draft-by-day.spec.ts`, 10 test (AC-1…AC-10; còn lại là unit); harness thêm `setWorklogAi`, `worklogAiCalls` (route `/__test__/worklog-assistant/ai`, ghi ở `testing-harness.md`); spec đã khoá không đổi. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer, hai lượt: server (domain, migration `0025`, use case, route, harness `/ai`, L17) + web (`features/chat`, link trên trang ngày) + docs (ADR-0046 Accepted + ghi nhận khi triển khai, hướng dẫn tool, worklog/UL/context map/logging-rules/ai-secrets, operations, diagnose, CLAUDE.md server/web). `pnpm typecheck`, `pnpm test`, `pnpm e2e:lock:check`, build web xanh; e2e 095 chưa chạy (không có trình duyệt). Lệch: ví dụ đầu câu giới thiệu dùng ";" thay "," (tránh trùng chữ AC-1 trong `getByText` của AC-10); bảng trong chat dùng `totals` |
| 5 Verify | 2026-12-12 | Local: typecheck, 5245 unit test, `e2e:lock:check` (46 file), build đều qua. CI ddd8c88 và 90d64a8 (job verify, gồm e2e) xanh, 472 e2e passed |
| 6 Review | 2026-12-12 | reviewer: APPROVE, không must-fix; nhận hai chỗ lệch. Đã sửa ở 90d64a8: trần nội dung nháp trong prompt 100k ký tự (bỏ ngày cũ trước, luôn giữ ngày đang xem); AI sửa dòng mà giữ ticket thì giữ nguồn ticket; siết trần thô `PUT /drafts/:date` (40 dòng, description 2000); `add` có `entryId` khác null → `bad_output`; UI-3 đổi ví dụ sang ";" |
