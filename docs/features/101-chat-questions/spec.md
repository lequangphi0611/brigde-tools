# 101 — Hỏi đáp trong chat

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: mở rộng lượt chat của 095; **không migration**: câu trả lời nằm trong cột JSON `payload` có sẵn của `worklog_chat_message`). Đọc bộ rule đang dùng qua port `ActiveRuleSetReader` có sẵn (095), worklog qua `ReadMyWorklogs.range` (090/091), ngày nghỉ qua `DayOffRepository` (091). Không đổi `JiraGateway`, Logging Rules, Kho bí mật AI, `packages/*`. Không route HTTP mới. Web: chỉ khung chat của trang `/worklog-assistant/chat` (095)
- Cần UI: **có (nhỏ)**: tin AI loại câu hỏi hiện câu trả lời của code + **bảng worklog đã log** (chỉ xem, dòng Tổng) + một link tuỳ trường hợp, trong khung chat sẵn có của 095. Không trang mới, không mục sidebar. Thiết kế ở mục UI (canvas https://claude.ai/artifact/1kmCSpiC4mh9Ax4Rn41tPh)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 101 (M2, cỡ S–M, phụ thuộc 095, 090, 091), "Xong khi" của M2 (hỏi "hôm qua log gì, mấy giờ" / "tuần này thiếu ngày nào" / "dự án X log vào đâu" ra đúng số liệu của Jira và bộ rule), "Câu hỏi mở theo story" dòng 101 (danh sách loại câu hỏi, mẫu câu trả lời, câu hỏi ngoài danh sách), "ADR cần viết" mục 5. Dòng 095 (bảng trong chat chỉ xem, ảnh chụp, dòng Tổng; "câu hỏi chuyển cho 101"). Spec 095 (D-4 schema đầu ra, D-5 prompt, D-6 luồng chat, D-8 lượt chat, câu cố định `question` "chưa có ở bản này… (101 thay)"), ADR-0046 ("101 dùng lại cùng mẫu: AI chỉ phân loại + rút tham số, code trả lời"), spec 090 (đọc worklog, Jira là nguồn sự thật, gồm log tay), 091 (ngày thiếu < 7h, T2–T6, ngày nghỉ), 093/094 (bản chụp bộ rule đang dùng, instruction). Campaign `worklog-usable` (user dùng thật từ thứ Hai 2026-12-14, quyền uỷ: chọn mặc định).

## User story
Là một người dùng Worklog Assistant, tôi muốn hỏi ngay trong khung chat soạn log những câu như "tuần này tôi log bao nhiêu giờ", "hôm qua log gì", "tháng này thiếu ngày nào", "dự án Sao Mai log vào ticket nào, format ra sao", để có câu trả lời đúng số liệu Jira và bộ rule đang dùng mà không phải rời chat sang trang ngày, lịch hay bộ rule; số liệu do code đọc và tính, AI không tự cộng số.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`, HEAD `90d64a8`)
- **Lượt chat 095** (`contexts/worklog/application/send-chat-message.ts`, `SendChatMessage`): xoá tin quá hạn → kiểm chữ + `boardDate` → khoá một lượt mỗi người → `DraftAssistantAi.status` → đọc bộ rule, nháp 31 ngày, đã log của `boardDate` (`ReadMyWorklogs.day`, một lần đọc Jira), 6 tin gần nhất → **một** lần gọi AI có cấu trúc → `parseDraftAiOutput` → `operations` áp trong một `UnitOfWork.run`; kind khác lưu hai tin, không đụng nháp. Một dòng `[worklog-ai] TURN …` mỗi lượt. Chỉ lượt thành công được lưu.
- **Đầu ra AI** (`domain/draft-ai-output.ts`): `DRAFT_AI_OUTPUT_SCHEMA = { kind, message, operations }`, `kind` gồm sẵn `"question"`. `displayTextOf`: `question` → câu cố định `FIXED_AI_REPLIES.question` = "Hỏi đáp về worklog chưa có ở bản này. Bạn xem trang Worklog theo ngày hoặc Lịch." (bỏ `message` của AI). `parseDraftAiOutput` chịu khoá thừa, `kind ≠ operations` thì bỏ qua `operations`.
- **System prompt** (`domain/draft-prompt.ts`, `DRAFT_SYSTEM_PROMPT`, tiếng Anh, có test chụp): kind `question` = "the user asks a question about their worklogs, totals or rules"; `content` = JSON `{ now, boardDate, ruleSet, drafts, logged, recentMessages, message }`.
- **Payload tin AI** (`domain/chat-thread.ts`): `AssistantPayload { kind, focusDate, table: ChatTable | null }`, `ChatTable` chỉ cho dòng nháp (`entryId`, `change`), lưu JSON trong `worklog_chat_message.payload`; DTO `ChatMessageView { …, kind?, focusDate?, table? }` (`application/draft-views.ts`).
- **Đọc worklog** (`application/read-my-worklogs.ts`): `ReadMyWorklogs.range(userId, from, to, { signal })` khoảng 1–31 ngày liên tiếp, không sau hôm nay, **một** `listWorklogs` (worklog của chính mình theo liên kết định danh, mọi worklog kể cả log tay trên Jira), hạn 30 giây, lỗi `invalid_date | jira_url_not_set | not_connected | needs_reentry | jira_read_failed`; mỗi worklog có `issueKey`, `issueSummary`, `startTime`, `timeSpentSeconds`, `issueUrl`. **Không đọc comment worklog** (`JiraWorklog` của port không có comment).
- **Ngày thiếu** (`domain/worklog-calendar.ts`): `SHORT_DAY_THRESHOLD_SECONDS = 25 200` (7h), `baseStatusOf` (T7/CN, tương lai, hôm nay, `short`, `ok`), `dayStatusOf` (ngày nghỉ thắng trừ cuối tuần), `vnWeekdayOf`. Ngày nghỉ: `DayOffRepository.listBetween(userId, from, to)`.
- **Bộ rule** (`ActiveRuleSetReader.current(userId)` → `DraftRuleSet { ruleSetId, version, rows: DraftRuleRow[], instruction }`; `DraftRuleRow { project, kind A/B, defaultLogTicket, workTypeTickets, signals { jiraPrefixes, repos, keywords }, referencePatterns }`); instruction tối đa 4000 ký tự (094).
- **Định dạng giờ** chỉ có ở web (`formatWorklogDuration`: "0h", "2h", "45m", "1h 30m", làm tròn xuống phút). Server chưa có.
- **Harness**: `POST /__test__/worklog-assistant/ai` (kịch bản đầu ra AI giả, `output` JSON bất kỳ), `GET …/ai` (`calls`, `lastModel`), `POST …/jira/worklogs` (dữ liệu worklog theo token), `GET …/jira` (`worklogReads`), `POST /__test__/clock`; ngày nghỉ và bộ rule đặt qua API thật. Đủ cho 101 (D-10).
- **e2e đã khoá:** 088–095, 068, 073. 095 AC-4 so **nguyên văn** câu cố định cũ của `question` (`e2e/specs/095-chat-draft-by-day.spec.ts`, hằng `FIXED.question`, đầu ra AI giả `{ kind: "question", message: "y", operations: [] }` không có khoá `question`) → **phải re-lock đúng chỗ đó** (D-10).

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 101 và nguyên tắc ADR-0046 (AI không tính số). Không chạm 096 (kiểm/log), 097, 099. Story về "đọc", không ghi gì (nháp, Jira).
2. **Một lần gọi AI hay hai?** Lượt 095 đã gọi AI một lần và AI đã phân loại `question`. Gọi thêm một lần chỉ để rút tham số làm chậm gấp đôi (độ trễ chưa đo) và tốn key người dùng. **Mặc định: mở rộng schema 095 bằng một khoá `question` (đối tượng tham số, `null` khi không phải câu hỏi), vẫn một lần gọi mỗi lượt** (Câu hỏi 1, D-1). Giá phải trả: prompt của mọi lượt (kể cả câu hỏi) vẫn mang nháp 31 ngày + đã log của ngày đang xem, vì code chưa biết loại tin trước khi gọi.
3. **"AI không cộng số" bảo đảm được bằng cấu trúc:** với `kind = question`, code **bỏ hẳn `message` của AI**; mọi câu chữ và số trong câu trả lời do code dựng từ mẫu câu. AI chỉ cho loại câu hỏi + khoảng ngày + ticket + dự án. Ngày thì AI vẫn hiểu từ lời tự nhiên (như 095 với nháp): code **nhắc lại khoảng ngày đã hiểu** ở đầu câu trả lời ("Từ 07/12 (T2) tới 11/12 (T6, hôm nay): …") để người dùng thấy AI hiểu sai ngày.
4. **"Chỉ dữ liệu của chính người hỏi" bảo đảm được bằng cấu trúc:** schema không có trường người; code luôn đọc bằng `userId` của phiên. Câu về người khác → AI phân loại `other_person` → câu từ chối cố định. Nếu AI phân loại nhầm câu về người khác thành `worklogs`, câu trả lời vẫn là số của chính người hỏi và nói rõ "bạn đã log…": sai câu trả lời nhưng **không lộ dữ liệu**. Ghi là rủi ro chất lượng, đo khi dùng thật.
5. **Số lần đọc Jira:** câu hỏi worklog/ngày thiếu đọc Jira **hai lần** trong một lượt (đã log của `boardDate` cho prompt, như 095; rồi `range` cho câu trả lời). Tái dùng lần đầu khi khoảng trùng `boardDate` tiết kiệm được một lần nhưng thêm nhánh; mặc định không tái dùng (đường cắt). Khoảng > 31 ngày cần nhiều lần đọc → từ chối có câu hướng dẫn (Câu hỏi 3).
6. **Bảng worklog đã log khác bảng nháp của 095:** dòng đã log không có `entryId`, `change`, tham chiếu hay description (090 không đọc comment worklog). Mặc định một dạng bảng mới trong payload (`logged`), cùng khung hiển thị với bảng 095, cột Tham chiếu "—", cột Description là tiêu đề ticket (Câu hỏi 5). Đọc comment cần đổi `JiraGateway` → đường cắt.
7. **Không có nháp trong câu trả lời:** "worklog của tôi" = đã log trên Jira (nguồn sự thật, 090). Nháp đã nằm ngay ở bảng ngày bên cạnh (Câu hỏi 4).
8. **Cỡ:** domain thuần (phân giải khoảng, lọc, mẫu câu) + mở rộng một use case + payload + phần hiển thị nhỏ ở web. Không migration, không route, không harness mới. Vừa S–M nếu giữ đường cắt.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Mở rộng đầu ra AI của 095 (domain `domain/draft-ai-output.ts`)
- `DRAFT_AI_OUTPUT_SCHEMA` thêm khoá bắt buộc `question` (giữ mọi khoá bắt buộc, giá trị có thể `null`, không khoá thừa):
  ```ts
  question: {
    type: "worklogs" | "short_days" | "rule" | "other_person" | "unsupported";
    from: string | null;   // YYYY-MM-DD
    to: string | null;     // YYYY-MM-DD
    ticket: string | null; // khoá Jira người dùng nhắc
    project: string | null // tên dự án người dùng nhắc
  } | null
  ```
- `DraftAiOutput` thêm `question: QuestionRequest | null`. `parseDraftAiOutput`:
  - `kind ≠ question` → bỏ qua khoá `question` (có, vắng hay sai đều được: giữ đầu ra AI giả của e2e 095 không có khoá này hợp lệ).
  - `kind = question` mà `question` vắng, `null`, sai hình dạng hoặc `type` ngoài danh sách → `{ type: "unsupported", from: null, to: null, ticket: null, project: null }` (không `bad_output`: câu hỏi không gây hỏng lượt). Các trường chuỗi: trim; rỗng → `null`; quá 100 ký tự → `null` (tham số dài bất thường không dùng).
- `displayTextOf` không còn dùng cho `question`: chữ của tin AI loại câu hỏi là `answerTextOf` (D-4). `FIXED_AI_REPLIES.question` bị bỏ. `message` của AI cho `question` không lưu, không hiển thị.

### D-2. Prompt (domain `domain/draft-prompt.ts`)
- `content` không đổi. `DRAFT_SYSTEM_PROMPT` thêm đoạn câu hỏi (test chụp cập nhật):
  - `kind = question` khi người dùng hỏi về worklog đã log, tổng giờ, ngày thiếu giờ, hay bộ rule của chính họ; điền `question`; `operations` là `[]`; `message` để `""` (ứng dụng tự trả lời, **không tự viết số hay câu trả lời**).
  - `type`: `worklogs` (worklog đã log/tổng giờ theo ngày, tuần, tháng, ticket, dự án), `short_days` (ngày thiếu giờ, ngày chưa log đủ), `rule` (dự án nào log vào ticket nào, mẫu tham chiếu, format description, instruction), `other_person` (hỏi worklog/giờ/rule của **người khác**), `unsupported` (câu hỏi khác).
  - `from`/`to`: khoảng ngày theo `now` (giờ VN, có thứ), "tuần này" = Thứ Hai tới Chủ Nhật của tuần chứa `now.date`, "tháng này" = ngày 1 tới cuối tháng; một ngày → `from = to`; không nói ngày → cả hai `null`. Không tự cắt theo hôm nay (code cắt).
  - `ticket` chỉ khi người dùng nhắc một khoá Jira; `project` chỉ khi người dùng nhắc tên dự án; không đoán.
  - Với kind khác: `question: null`.

### D-3. Tham số câu hỏi (domain mới `domain/chat-question.ts`, thuần)
- **Khoảng ngày** `questionRangeOf(type, from, to, today)`:
  - Cả hai `null` → `worklogs`: hôm nay; `short_days`: Thứ Hai của tuần hiện tại tới hôm nay.
  - Một bên `null` → ngày còn lại (một ngày).
  - Sai dạng (`parseVnDate`), trước `2000-01-01`, hoặc `from > to` → `range_invalid`.
  - `from > today` → `range_future`.
  - `to > today` → cắt `to = today`.
  - Sau khi cắt > **31** ngày (`MAX_VN_RANGE_DAYS`) → `range_too_long`.
  - Kết quả `{ from, to }` (kiểu `VnDateRange`).
- **Ticket**: trim + chữ hoa; khác `null` mà không qua `isJiraIssueKey` → `ticket_invalid`.
- **Dự án** `matchProject(rows, name)`: so sau NFC + trim + chữ thường; khớp nguyên tên trước; không có thì khớp **chứa** nếu đúng **một** dòng; còn lại → không khớp. Dùng chung cho `worklogs` (lọc) và `rule`.
- **Lọc worklog theo dự án** `belongsToProject(issueKey, row)`: khoá ∈ ticket của dòng (`defaultLogTicket` + `workTypeTickets`, không phân biệt hoa thường) **hoặc** tiền tố khoá (phần trước `-` cuối) ∈ `signals.jiraPrefixes` (không phân biệt hoa thường).
- Có cả `ticket` và `project` → chỉ lọc theo `ticket` (câu trả lời nêu bộ lọc đã dùng).
- `short_days` bỏ qua `ticket`, `project`. `rule` bỏ qua khoảng ngày, `ticket`. `other_person`, `unsupported` bỏ qua mọi tham số.
- Mọi kiểm tham số chạy **trước** khi đọc Jira: lỗi tham số → không đọc Jira.

### D-4. Câu trả lời (domain `domain/chat-question.ts`, thuần, mẫu câu cố định của code)
- Kết quả `QuestionAnswer { type, status, reason?, link, range | null, logged: LoggedTable | null }` + `answerTextOf(answer, ctx)` → chữ thuần, ≤ **4000** code point. `status`: `answered | range_invalid | range_future | range_too_long | ticket_invalid | project_not_found | no_rule_set | jira_unavailable`; `reason` (chỉ `jira_unavailable`): `jira_url_not_set | not_connected | needs_reentry | jira_read_failed`; `link`: `rules | jira_connection | calendar | null`.
- **Nhãn khoảng** `rangeLabelOf`: một ngày "Ngày {dd/MM} ({Tn})", khoảng "Từ {dd/MM} ({Tn}) tới {dd/MM} ({Tn})"; ngày là hôm nay ghi "({Tn}, hôm nay)". `Tn` = T2…T7, CN.
- **Giờ** `formatDuration(seconds)` ở domain server, cùng luật `formatWorklogDuration` của web (cộng giây rồi làm tròn xuống phút: "0h", "2h", "45m", "1h 30m").
- **`worklogs`** (đọc `ReadMyWorklogs.range` một lần, lọc D-3, sắp theo ngày rồi giờ bắt đầu):
  - Có worklog: "{Nhãn khoảng}: bạn đã log {tổng} trên Jira, {n} worklog{bộ lọc}." Bộ lọc: "" · " trên ticket {KEY}" · " thuộc dự án {tên dự án trong bộ rule} (theo bộ rule: ticket {T1, T2}; tiền tố {P1, P2})" (bỏ phần rỗng). Kèm `logged` (D-5). Quá 50 dòng → thêm dòng "Bảng chỉ hiện 50 worklog đầu trên {n}; tổng đã tính đủ."
  - Không có: "{Nhãn khoảng}: bạn chưa log worklog nào trên Jira{bộ lọc}." `logged = null`.
  - Lọc theo dự án mà chưa có bộ rule → `no_rule_set`: "Bạn chưa có bộ rule đang dùng nên chưa lọc theo dự án được." `link = rules`. Không khớp → `project_not_found` (như `rule`). Hai lỗi này không đọc Jira.
- **`short_days`** (đọc `range` một lần + ngày nghỉ của chính người hỏi trong khoảng): ngày thiếu = `dayStatusOf(baseStatusOf(…), dayOff) === "short"` (T2–T6, đã qua, không phải hôm nay, không nghỉ, < 7h).
  - Có: "{Nhãn khoảng}: có {k} ngày thiếu giờ." + mỗi ngày một dòng "- {dd/MM} ({Tn}): đã log {x}, thiếu {7h − x}" + dòng "Tính ngày T2–T6 dưới 7h, trừ ngày nghỉ bạn đã đánh dấu và hôm nay."
  - Không: "{Nhãn khoảng}: không có ngày nào thiếu giờ." + cùng dòng giải thích. `link = calendar`. Không bảng.
- **`rule`** (không đọc Jira): `link = rules`.
  - Chưa có bộ rule → `no_rule_set`: "Bạn chưa có bộ rule log work đang dùng."
  - `project = null` → "Bộ rule đang dùng (phiên bản {v}) có {k} dự án:" + mỗi dự án "- {tên} (kiểu {A|B}): log vào {ticket mặc định | "chưa đặt ticket mặc định"}" + "Hỏi tên một dự án để xem chi tiết." (k = 0: "Bộ rule đang dùng (phiên bản {v}) chưa có dự án nào.")
  - Khớp một dự án → "Dự án {tên} (kiểu {A|B}), bộ rule phiên bản {v}:" + "- Ticket log mặc định: {T | chưa đặt}" + "- Ticket theo loại việc: {loại} → {T}; … | không có" + "- Mẫu tham chiếu: {m1}; {m2} | không có" + "- Nhận diện: tiền tố {…}; repo {…}; từ khoá {…} | không có" (bỏ nhóm rỗng); instruction khác rỗng → thêm "Instruction của bộ rule (áp cho mọi dự án):" + instruction (cắt 1000 code point + "…").
  - Không khớp → `project_not_found`: "Bộ rule đang dùng không có dự án khớp tên bạn hỏi. Các dự án: {A, B}." (không nhắc lại chữ AI rút ra).
- **`other_person`**: "Mình chỉ trả lời về worklog và bộ rule của chính bạn, không xem được của người khác."
- **`unsupported`**: "Mình chưa trả lời được câu này. Mình trả lời được: worklog bạn đã log trên Jira theo ngày, tuần, tháng, ticket hoặc dự án (kèm tổng giờ); ngày thiếu giờ; dự án nào log vào ticket nào, mẫu tham chiếu và instruction của bộ rule."
- **Lỗi khoảng/ticket** (không đọc Jira): `range_invalid` "Mình chưa rõ khoảng ngày bạn hỏi. Nói rõ ngày, vd "tuần này" hoặc "từ 01/12 tới 05/12"." · `range_future` "Khoảng ngày bạn hỏi chưa tới nên chưa có worklog." · `range_too_long` "Mỗi câu hỏi xem được tối đa 31 ngày. Hỏi theo tháng hoặc khoảng ngắn hơn." · `ticket_invalid` "Mã ticket trong câu hỏi không đúng dạng khoá Jira (vd ABC-123)."
- **Jira không đọc được** (`jira_unavailable`, sau khi tham số hợp lệ): `not_connected` "Bạn chưa kết nối Jira nên chưa đọc được worklog." (`link = jira_connection`) · `needs_reentry` "Token Jira của bạn cần nhập lại nên chưa đọc được worklog." (`jira_connection`) · `jira_url_not_set` "Admin chưa đặt địa chỉ Jira nên chưa đọc được worklog. Báo admin." (`null`) · `jira_read_failed` "Không đọc được worklog từ Jira lúc này. Hỏi lại sau ít phút." (`null`).
- Copy cuối cùng chốt ở design; e2e khoá theo copy đã chốt.

### D-5. Bảng worklog đã log trong chat (payload, ảnh chụp)
- `LoggedTable { snapshotAt, rows: Array<{ date, startTime, issueKey, issueSummary | null, seconds, issueUrl }>, totalSeconds, count, shown }`: `rows` tối đa **50** dòng đầu theo thứ tự D-4; `totalSeconds`, `count` tính trên **mọi** worklog sau lọc; `shown = rows.length`. Ảnh chụp lúc trả lời, không cập nhật về sau (như 095).
- Hiển thị (gợi ý cho designer, cùng khung bảng 095): Ngày · Ticket log (link Jira, tab mới) · Tham chiếu "—" · Giờ · Description = tiêu đề ticket (`issueSummary`, "—" khi `null`) · Trạng thái "Đã log"; dòng **Tổng** "Tổng: {tổng} ({count} worklog)"; chân "Chụp lúc {createdTime}, không tự cập nhật." Không có link "Xem nháp hiện tại".

### D-6. Lượt chat (application `SendChatMessage`, mở rộng bước 6 của 095 D-8)
- Bước 1–5 như 095 (gồm đọc đã log của `boardDate` cho prompt). Sau `parseDraftAiOutput`:
  - `kind = question` → `AnswerQuestion` (hàm application mới `answer-question.ts`, deps: `ActiveRuleSetReader`, `ReadMyWorklogs.range`, `DayOffRepository`, `Clock`): kiểm tham số (D-3) → (chỉ `worklogs`/`short_days` hợp lệ) **một** `range(userId của phiên, from, to, { signal })` → dựng `QuestionAnswer` + chữ (D-4). Không dùng `message` của AI.
  - Rồi trong một `UnitOfWork.run`: lưu tin người dùng + tin AI (`payload { kind: "question", focusDate: null, table: null, answer }`). **Không đụng nháp, không tăng phiên bản ngày**, không kiểm phiên bản.
  - Lỗi Jira **không** làm hỏng lượt: là `status: jira_unavailable` của câu trả lời, lượt vẫn lưu (Câu hỏi 6). `signal` bị huỷ trong lúc đọc Jira → `ai_failed aborted` như 095, không lưu gì.
- Dòng log thành công: `[worklog-ai] TURN user=<id> kind=question q=<type> status=<status> ms=<n>` (thêm `q`, `status`; không khoảng ngày, ticket, dự án hay nội dung). Lần đọc Jira tự ghi `[jira] WORKLOG_READ` như 090. Kind khác giữ nguyên dòng log 095.
- `AssistantPayload` thêm `answer: QuestionAnswer | null`. Repository đọc payload cũ không có `answer` → `null` (không migration); `answer` sai hình dạng → `StorageError("corrupt")` như phần còn lại của payload.

### D-7. HTTP (không route mới)
- `ChatMessageDto` (cả `GET /chat` và `POST /chat/messages`) thêm `answer?: QuestionAnswerDto` khi tin AI là câu hỏi: `{ type, status, reason?, link, range: { from, to } | null, logged: LoggedTable | null }`. Không chứa token, base URL AI, PAT; địa chỉ Jira chỉ trong `issueUrl` (link ticket như 090). Mã lỗi của `POST /chat/messages` không đổi.

### D-8. Web (`features/chat`)
- Tin AI `data-kind="question"`: chữ thuần của server (như mọi tin AI) + bảng `logged` nếu có + link theo `link` ("Mở Bộ rule log work" `/worklog-assistant/rules`, "Mở trang Kết nối Jira" (đích như link kết nối của trang ngày 090), "Mở Lịch worklog" `/worklog-assistant/calendar`). Logic thuần (tổng, nhãn link, ghi chú bảng cắt) ở `chat-logic.ts`.
- Câu hỏi không đổi bảng ngày, không điều hướng ngày (`focusDate = null`), không làm mới nháp.

### D-9. Yêu cầu cho designer (không phải thiết kế)
- Một biến thể tin AI trong khung chat 095: chữ nhiều dòng (danh sách ngày thiếu, chi tiết dự án) + bảng worklog đã log (cùng khung bảng trong chat 095, trạng thái "Đã log", dòng Tổng, chân "Chụp lúc…", ghi chú bảng cắt 50 dòng) + một link. Artboard: trả lời worklog có bảng; không có worklog; ngày thiếu; rule chi tiết; rule danh sách; từ chối/không hỗ trợ; Jira chưa kết nối (có link); hẹp 720px; tối.
- `data-testid` đề xuất (chốt ở design): `worklog-chat-answer` (`data-question-type`, `data-status`, `data-reason` khi có), `worklog-chat-logged-table`, `worklog-chat-logged-row` (`data-date`, `data-issue-key`, `data-seconds`), `worklog-chat-logged-total` (`data-total-seconds`, `data-count`), `worklog-chat-logged-truncated` (`data-shown`, `data-count`), `worklog-chat-answer-link` (`data-link`). Giữ mọi testid 095.
- Câu giới thiệu khi chat trống (095 UI-3) có thể thêm một ví dụ câu hỏi (designer đề xuất; nhớ ghi chú của 095 về `getByText` bắt nhầm lời kể e2e).

### D-10. Harness và e2e
- **Không cần năng lực harness mới.** Dùng: `setWorklogAi` (đầu ra AI giả có khoá `question` theo D-1), `worklogAiCalls`, `setJiraWorklogs` + `jiraWorklogReads` (090), `setClock`, ngày nghỉ qua `PUT /api/worklog-assistant/days-off/:date` (091), bộ rule qua `PUT /api/worklog-assistant/rules` (093/094), key AI và kết nối Jira như e2e 095.
- **Re-lock 095 AC-4 (một chỗ):** ca `question` của `e2e/specs/095-chat-draft-by-day.spec.ts` (đầu ra `{ kind: "question", message: "y", operations: [] }`, không khoá `question`) nay hiện câu `unsupported` của 101 thay cho `FIXED.question`; mọi khẳng định khác của AC-4 (không hiện "y", không bảng nháp, nháp vẫn phiên bản 1) giữ. e2e-writer sửa hằng đó khi khoá 101; mọi e2e khác của 088–095, 068, 073 phải xanh không đổi.
- Lưu ý số đọc Jira: lượt câu hỏi `worklogs`/`short_days` hợp lệ làm `worklogReads` +2 (prompt + câu trả lời) khi mở trang chat đã đọc xong; lỗi tham số / `rule` / `other_person` / `unsupported`: +1 (chỉ phần prompt của 095). Khi người hỏi chưa kết nối Jira: +0.

## Acceptance criteria
Nhân vật, dữ liệu (như 095): admin; member "mai", "an" được cấp worklog-assistant; "khach" không được cấp. Đồng hồ server `2026-12-11T03:00:00Z` (10:00 thứ Sáu 11/12/2026 giờ VN). Base URL AI admin đặt; mai và an lưu key AI. Jira: mai kết nối PAT; `setJiraWorklogs` cho mai **W**: `SM-1` 7h ngày 07/12 (T2), `XY-9` 3h ngày 08/12 (T3), `HA-3` 1h30 ngày 09/12 (T4), `SM-7` 2h ngày 11/12 (T6) (không worklog nào ngày 10/12; mọi worklog log tay trên Jira, không qua tool). mai đánh dấu nghỉ 09/12. Bộ rule của mai (phiên bản 1): "Sao Mai" kiểu B, ticket log mặc định `SM-1`, ticket họp `SM-2`, tiền tố `SM`, mẫu tham chiếu `sao-mai/web#{số}`; "Hải Âu" kiểu A, không ticket mặc định, tiền tố `HA`; instruction "Description bắt đầu bằng động từ.". mai có nháp ngày 11/12: một dòng `SM-1` 1h30 (từ 095). `Q(type, from, to, ticket, project, message)` = đầu ra AI giả `{ kind: "question", message, operations: [], question: { type, from, to, ticket, project } }`. Số và câu dưới đây theo mẫu D-4; e2e khoá theo copy chốt ở design.

```gherkin
Scenario: AC-1 Hỏi worklog tuần này: code đọc Jira, trả lời bằng mẫu câu và bảng chỉ xem
  Given mai mở /worklog-assistant/chat?date=2026-12-11 và chờ khối Đã log đọc xong
  And harness AI = [Q("worklogs", "2026-12-07", "2026-12-13", null, null, "Bạn đã log 99h")]
  When mai gửi "tuần này tôi log bao nhiêu giờ?"
  Then tin AI có data-kind "question", worklog-chat-answer data-question-type "worklogs" data-status "answered"
  And chữ tin AI là "Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 13h 30m trên Jira, 4 worklog." và không chứa "99h"
  And bảng worklog đã log có 4 dòng theo thứ tự 07/12 SM-1 7h, 08/12 XY-9 3h, 09/12 HA-3 1h 30m, 11/12 SM-7 2h; mỗi dòng trạng thái "Đã log", ticket là link Jira; dòng Tổng data-total-seconds 48600 data-count 4
  And nháp 1h30 của 11/12 không được cộng vào câu trả lời; GET /drafts?date=2026-12-11 vẫn version cũ
  And bảng ngày không đổi ngày (URL vẫn ?date=2026-12-11); worklogAiCalls() = { calls: 1, lastModel: model của mai }
  And jiraWorklogReads tăng đúng 2 so với trước khi gửi

Scenario: AC-2 Lọc theo ticket và theo dự án; một ngày; dự án không có
  Given như AC-1
  And harness AI = [Q("worklogs", "2026-12-01", "2026-12-11", "sm-7", null, ""), Q("worklogs", "2026-12-07", "2026-12-11", null, "sao mai", ""), Q("worklogs", "2026-12-10", "2026-12-10", null, null, ""), Q("worklogs", null, null, null, "Biển Xanh", "")]
  When mai gửi lần lượt bốn câu hỏi
  Then câu 1: "Từ 01/12 (T3) tới 11/12 (T6, hôm nay): bạn đã log 2h trên Jira, 1 worklog trên ticket SM-7." bảng 1 dòng SM-7
  And câu 2: chữ nêu 9h, 2 worklog, "thuộc dự án Sao Mai" kèm ticket SM-1, SM-2 và tiền tố SM; bảng gồm SM-1 và SM-7, không có XY-9, HA-3
  And câu 3: "Ngày 10/12 (T5): bạn chưa log worklog nào trên Jira." không có bảng
  And câu 4: data-status "project_not_found", chữ liệt kê "Sao Mai, Hải Âu", link data-link "rules"; câu 4 không làm jiraWorklogReads tăng ngoài lần đọc của prompt

Scenario: AC-3 Hỏi ngày thiếu giờ: ngưỡng 7h, ngày nghỉ, hôm nay
  Given như AC-1
  And harness AI = [Q("short_days", "2026-12-07", "2026-12-13", null, null, "Bạn thiếu 5 ngày")]
  When mai gửi "tuần này tôi thiếu ngày nào?"
  Then worklog-chat-answer data-question-type "short_days" data-status "answered"
  And chữ tin AI có "Từ 07/12 (T2) tới 11/12 (T6, hôm nay): có 2 ngày thiếu giờ." và đúng hai dòng "- 08/12 (T3): đã log 3h, thiếu 4h" và "- 10/12 (T5): đã log 0h, thiếu 7h"
  And 07/12 (đúng 7h), 09/12 (ngày nghỉ), 11/12 (hôm nay) không có trong danh sách; chữ không chứa "5 ngày"
  And không có bảng worklog; có link data-link "calendar" tới /worklog-assistant/calendar

Scenario: AC-4 Hỏi bộ rule: dự án log vào ticket nào, format ra sao; không đọc Jira
  Given như AC-1
  And harness AI = [Q("rule", null, null, null, "sao mai", ""), Q("rule", null, null, null, null, "")]
  When mai gửi "dự án Sao Mai log vào ticket nào, format sao?" rồi "bộ rule của tôi có những dự án nào?"
  Then câu 1: chữ có "Dự án Sao Mai (kiểu B), bộ rule phiên bản 1:", "Ticket log mặc định: SM-1", "họp → SM-2", "Mẫu tham chiếu: sao-mai/web#{số}", "tiền tố SM" và "Description bắt đầu bằng động từ."
  And câu 2: chữ có "có 2 dự án", dòng Sao Mai log vào SM-1 và dòng Hải Âu "chưa đặt ticket mặc định"
  And cả hai có link data-link "rules"; jiraWorklogReads chỉ tăng theo lần đọc của prompt (mỗi lượt 1)
  Given an có key AI, chưa có bộ rule, harness AI = [Q("rule", null, null, null, "Sao Mai", "")]
  When an gửi "dự án Sao Mai log vào đâu?"
  Then data-status "no_rule_set", chữ "Bạn chưa có bộ rule log work đang dùng.", link data-link "rules"

Scenario: AC-5 Hỏi về người khác, câu không hỗ trợ, khoảng ngày không dùng được
  Given như AC-1
  And harness AI = [Q("other_person", "2026-12-07", "2026-12-11", null, null, "An log 40h"), Q("unsupported", null, null, null, null, "x"), { kind: "question", message: "y", operations: [] } (không có khoá question), Q("worklogs", "2026-10-01", "2026-12-11", null, null, ""), Q("worklogs", "2026-12-14", "2026-12-18", null, null, ""), Q("worklogs", "2026-12-07", "2026-12-11", "SM 7", null, "")]
  When mai gửi lần lượt sáu câu hỏi
  Then câu 1 hiện câu từ chối other_person, không chứa "40h", không bảng
  And câu 2 và câu 3 hiện đúng câu unsupported (liệt kê loại câu hỏi trả lời được), không hiện "x", "y"
  And câu 4 data-status "range_too_long", câu 5 "range_future", câu 6 "ticket_invalid", mỗi câu đúng mẫu D-4, không bảng
  And sáu lượt đều được lưu (12 tin mới trong khung chat); không lượt nào làm jiraWorklogReads tăng ngoài lần đọc của prompt; nháp không đổi

Scenario: AC-6 Chỉ dữ liệu của chính người hỏi; Jira chưa kết nối hoặc lỗi
  Given an có key AI, chưa kết nối Jira; harness AI = [Q("worklogs", "2026-12-07", "2026-12-11", null, null, "")]
  When an gửi "tuần này tôi log bao nhiêu?"
  Then data-status "jira_unavailable" data-reason "not_connected", chữ "Bạn chưa kết nối Jira nên chưa đọc được worklog.", link data-link "jira_connection"; lượt được lưu; không thấy worklog hay tin của mai
  Given mai có Jira trả lỗi (setJiraWorklogs status 500), harness AI = [Q("short_days", null, null, null, null, "")]
  When mai gửi "tuần này thiếu ngày nào?"
  Then data-status "jira_unavailable" data-reason "jira_read_failed", chữ "Không đọc được worklog từ Jira lúc này. Hỏi lại sau ít phút.", không link, không bảng; lượt được lưu, nháp không đổi
  And khach gọi POST /chat/messages trả 403; response GET /chat của mai không chứa PAT, token AI hay base URL AI

Scenario: AC-7 Câu trả lời là ảnh chụp, giữ qua tải lại, theo luồng chat của 095
  Given mai đã hỏi như AC-1 (bảng 4 dòng, tổng 13h 30m)
  When setJiraWorklogs cho mai thêm SM-7 1h ngày 10/12 và mai tải lại trang
  Then tin AI cũ vẫn hiện bảng 4 dòng, tổng 13h 30m, chân "Chụp lúc 10:00, không tự cập nhật."
  When harness AI = [Q("worklogs", "2026-12-07", "2026-12-13", null, null, "")] và mai hỏi lại
  Then câu trả lời mới nêu 14h 30m, 5 worklog
  When mai bấm "Chat mới" và xác nhận
  Then khung chat trống; nháp các ngày không đổi
```

```gherkin
Scenario: AC-8 Đầu ra AI và prompt (unit)
  Then DRAFT_AI_OUTPUT_SCHEMA có khoá bắt buộc question (object | null) với type enum đủ 5 giá trị, from, to, ticket, project (string | null), additionalProperties false
  And parseDraftAiOutput: kind question + question hợp lệ → question đã trim (rỗng/quá 100 ký tự → null); kind question + question vắng, null, sai hình dạng, type lạ → type unsupported, không bad_output; kind khác → question bỏ qua kể cả khi vắng (đầu ra kiểu 095 vẫn hợp lệ); message của question không vào chữ hiển thị
  And DRAFT_SYSTEM_PROMPT (test chụp) nêu: điền question khi kind question, năm type, other_person cho câu về người khác, ngày theo now ("tuần này" T2–CN, "tháng này"), message để rỗng và không tự viết số, question null cho kind khác

Scenario: AC-9 Tham số và mẫu câu (unit, chat-question.ts)
  Then questionRangeOf: cả hai null (worklogs → hôm nay; short_days → T2 tuần này tới hôm nay), một bên null, sai dạng, trước 2000-01-01, from > to → range_invalid; from > hôm nay → range_future; to > hôm nay bị cắt; > 31 ngày sau khi cắt → range_too_long; đúng 31 ngày hợp lệ
  And ticket: chuẩn hoá chữ hoa, sai dạng → ticket_invalid; ticket thắng project khi có cả hai
  And matchProject: nguyên tên không phân biệt hoa thường/NFC trước, chứa khi đúng một dòng, hai dòng chứa → không khớp; belongsToProject theo ticket của dòng hoặc tiền tố (không phân biệt hoa thường, "SM-7" thuộc tiền tố SM, "SMX-1" không)
  And mẫu câu đúng nguyên văn cho mọi type/status của D-4; nhãn khoảng (một ngày, khoảng, "hôm nay", T2…CN); formatDuration cùng kết quả formatWorklogDuration của web cho 0, 45m, 2h, 1h 30m, 59 giây
  And worklogs: sắp theo ngày rồi giờ bắt đầu; > 50 worklog → rows 50, totalSeconds và count tính đủ, có dòng ghi chú; không có worklog → logged null
  And short_days: ngưỡng 25 200 giây (đúng 7h không thiếu), T7/CN, ngày nghỉ, hôm nay không tính; "thiếu" = 7h − đã log
  And rule: không bộ rule, danh sách (k = 0 và k > 0), chi tiết (nhóm rỗng bị bỏ, instruction cắt 1000 + "…"), không khớp liệt kê tên dự án; chữ trả lời không bao giờ chứa message của AI hay tham số AI rút ra ngoài khoá ticket đã chuẩn hoá và tên dự án lấy từ bộ rule; ≤ 4000 code point

Scenario: AC-10 Lượt câu hỏi (unit, SendChatMessage + AnswerQuestion với port giả)
  Then worklogs/short_days hợp lệ → đúng một ReadMyWorklogs.range với userId của phiên và khoảng đã phân giải; rule/other_person/unsupported và mọi lỗi tham số → không gọi range
  And short_days đọc ngày nghỉ của chính người đó trong khoảng
  And Jira lỗi (từng reason) → lượt thành công với status jira_unavailable + reason + link; signal huỷ khi đang đọc → ai_failed aborted, không lưu gì
  And lượt câu hỏi lưu hai tin trong một UnitOfWork, payload kind question, answer, table null, focusDate null; không ghi nháp, không đổi phiên bản ngày; changedDates []
  And dòng log "[worklog-ai] TURN user=<id> kind=question q=<type> status=<status> ms=<n>", không khoảng ngày, ticket, dự án, chữ tin
  And kind khác question giữ nguyên hành vi 095 (bộ test 095 xanh)

Scenario: AC-11 Lưu trữ, HTTP, web (unit)
  Then SqliteChatRepository: payload có answer lưu và đọc lại nguyên vẹn; payload cũ không có answer → answer null; answer sai hình dạng → StorageError corrupt
  And ChatMessageDto của tin câu hỏi có answer (type, status, reason khi có, link, range, logged), không aiOrigin, không token/PAT/base URL AI; tin kiểu 095 không có answer; route và mã lỗi không đổi (api-route.test.ts không đổi)
  And L17 giữ: chat-question.ts thuần, answer-question.ts chỉ dùng port của Worklog; worklog không import logging-rules hay @app/ai-core
  And web chat-logic: link → nhãn + đích (rules, jira_connection, calendar, null); tổng bảng hiển thị qua formatWorklogDuration; ghi chú bảng cắt khi shown < count
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-7 | e2e | `e2e/specs/101-chat-questions.spec.ts` (tạo ở bước 3; harness có sẵn, D-10) |
| AC-8 | unit | `draft-ai-output.test.ts`, `draft-prompt.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/` |
| AC-9 | unit | `chat-question.test.ts` (cùng thư mục) |
| AC-10 | unit | `answer-question.test.ts`, `send-chat-message.test.ts` dưới `.../worklog/application/` |
| AC-11 | unit | `sqlite-chat-repository.test.ts` (`.../worklog/infrastructure/`), `.../http/worklog-assistant-api.test.ts`, `apps/app/src/architecture.test.ts`, `features/chat/chat-logic.test.ts` dưới `apps/app/web/src/tools/worklog-assistant/` |
| 095 AC-4 | e2e đã khoá | **re-lock một hằng** (`FIXED.question` → câu `unsupported` của 101), D-10 |
| 088–094, 095 (trừ chỗ trên), 068, 073 | e2e đã khoá | phải xanh, không re-lock |

Tổng: 11 AC (7 e2e + 4 unit).

> Ghi chú cho e2e-writer: dữ liệu **W** đặt bằng một lần `setJiraWorklogs` (`started` theo giờ VN, `jqlOffsetMinutes` mặc định); ngày nghỉ 09/12 qua `PUT /api/worklog-assistant/days-off/2026-12-09` bằng phiên mai; nháp 1h30 qua `PUT /api/worklog-assistant/drafts/2026-12-11`. Đếm `jiraWorklogReads` sau khi khối Đã log của bảng ngày đọc xong (095 đọc một lần khi mở trang). AC-6 Jira lỗi: `setJiraWorklogs({ token, status: 500 })`. Bước AI giả trả ngay, không cần chờ.

## Đường cắt (giữ S–M; mỗi dòng là việc của story sau)
| Cắt | Thay bằng ở 101 | Ghi chú |
|---|---|---|
| Hỏi về nháp ("nháp hôm nay bao nhiêu") | Không tính nháp; bảng ngày bên cạnh có sẵn | Câu hỏi 4 |
| Tham chiếu và description thật của worklog đã log | Cột Tham chiếu "—", Description = tiêu đề ticket | Cần đọc comment worklog: đổi `JiraGateway` |
| Khoảng > 31 ngày | Câu `range_too_long` | Cần nhiều lần đọc Jira |
| Tái dùng lần đọc Jira của prompt khi khoảng = `boardDate` | Luôn đọc `range` riêng (+1 lần đọc) | Tối ưu sau khi có số đo độ trễ |
| Gộp theo ticket / theo ngày (bảng tổng con) | Bảng từng worklog + một dòng Tổng | |
| Tra ngược "SM-1 thuộc dự án nào" | `rule` theo tên dự án hoặc danh sách | |
| Một tin vừa kể việc vừa hỏi | AI chọn một kind | |
| Nút gợi ý câu hỏi | Ví dụ trong câu giới thiệu (nếu designer thêm) | |

## Tác động domain
- **Thuật ngữ mới** (`ubiquitous-language.md`, context Worklog): Câu hỏi trong chat (`question`, `QuestionRequest`, năm `type`), Câu trả lời của code (`QuestionAnswer`, `status`, `answerTextOf`, mẫu câu), Bảng worklog đã log trong chat (`LoggedTable`); sửa dòng "Đầu ra AI soạn nháp" (thêm khoá `question`, `question` không còn câu cố định).
- **Invariant:** câu trả lời câu hỏi chỉ do code dựng từ dữ liệu đọc bằng `userId` của phiên; `message` của AI không bao giờ hiển thị cho `question`; schema không có trường người; câu hỏi không ghi nháp, không ghi Jira; khoảng ≤ 31 ngày, không sau hôm nay; lỗi tham số không đọc Jira. Không event.
- **Port:** không port mới (dùng `ActiveRuleSetReader`, `ReadMyWorklogs`, `DayOffRepository` có sẵn). **Migration:** không.
- **ADR:** không ADR mới; ADR-0046 thêm mục "Bổ sung 101 (Proposed)" ghi quyết định mở rộng schema thay vì lần gọi thứ hai, và hai bảo đảm cấu trúc (bỏ `message` AI, không trường người).
- `docs/domain/bounded-contexts/worklog.md` thêm "Model (101)" + "Invariant (101)"; tool README cập nhật ở bước docs.

## UI (nếu có)
Canvas: https://claude.ai/artifact/1kmCSpiC4mh9Ax4Rn41tPh ("101 Hỏi đáp trong chat", design system GH Issue Translator, cùng `bt.css` với canvas 095 https://claude.ai/artifact/6G8KB9dUZ8kbdhdMsH2QBy; 10 artboard: Main · Worklogs · ShortDays · Rules · Refusals · JiraErrors · Truncated · Parts · Narrow720 · Dark). Không primitive mới, không token mới, không trang mới. Chỉ thêm một biến thể tin AI trong `ChatPanel` của 095 (component mới gợi ý `ChatAnswer.tsx` + `LoggedTable.tsx`, CSS trong `ChatPanel.module.css`, copy trong `chat-copy.ts`).

### UI-1. Bố cục tin AI loại câu hỏi
- Khung tin như 095: `worklog-chat-message` `data-role="assistant"` `data-kind="question"`, dòng meta "Trợ lý AI · HH:mm", căn trái, không nền. Bên dưới meta là **một** khối `worklog-chat-answer` (cột flex, gap `--space-2`) chứa theo thứ tự:
  1. **Chữ** của server (`message.text` = `answerTextOf`), `t-body`, `white-space: pre-wrap`, `overflow-wrap: anywhere`, đúng lớp `.text` của tin AI 095. Chữ thuần: dòng "- …" hiện nguyên là chữ, không markdown, không link trong chữ.
  2. **Bảng worklog đã log** (chỉ khi `answer.logged ≠ null`): cùng khung bảng trong chat 095 (`.tableBlock` / `.tableScroll` / `.table`: viền `--border`, bo `--radius-md`, chữ 13/20, `min-width` 480px, cuộn ngang trong hộp khi hẹp). Sáu cột, `table-layout: fixed`: **Ngày** (48px, "dd/MM", số bảng) · **Bắt đầu** (52px, "HH:mm" giờ VN của `startTime`) · **Ticket log** (88px, mono, link `issueUrl` tab mới, màu `--ai`) · **Giờ** (64px, phải, `formatWorklogDuration(seconds)`) · **Tiêu đề ticket** (còn lại, `issueSummary`, "—" khi `null`) · **Trạng thái** (72px, "Đã log"). Dòng **không** tô `--ai-soft` (không phải thay đổi). `tfoot` một dòng Tổng (ô gộp 6 cột, nền `--surface-1`, đậm). Dưới hộp một dòng `t-meta` muted: (khi `shown < count`) ghi chú cắt, rồi "Chụp lúc HH:mm, không tự cập nhật.". **Không** có link "Xem nháp hiện tại".
  3. **Link** (chỉ khi `answer.link ≠ null`): `Link` của router, `t-ui`, màu `--ai`, icon mũi tên phải 14px `aria-hidden`, căn trái (`align-self: flex-start`), cùng tab (trang nội bộ).
- Thứ tự sắp dòng bảng, cắt 50 dòng, tổng: theo server (D-4, D-5); web chỉ hiển thị, tổng hiển thị = `formatWorklogDuration(totalSeconds)`.
- Câu trả lời là lỗi (Jira, khoảng ngày, ticket, dự án, từ chối, không hỗ trợ) **hiện như chữ thường** của tin AI: không Notice, không màu trạng thái, không icon, không dùng `worklog-chat-error` (lượt vẫn thành công, ô soạn trống như mọi lượt thành công).
- Câu hỏi không đổi bảng ngày, không điều hướng ngày, không đọc lại nháp (D-8); khung tin cuộn xuống đáy khi lượt xong như 095.
- 720px (`< 1100px`): như 095 (chat trên, bảng ngày dưới); bảng worklog đã log cuộn ngang trong hộp (480px tối thiểu), chữ và link xuống dòng tự nhiên.
- Theme tối: chỉ token. Tương phản (WCAG từ giá trị token, như 095): link `--ai` trên `--bg` sáng 8.5 / tối 8.5; `--ink` trên `--surface-1` (dòng Tổng) sáng 16.4 / tối 14.0; `--ink-muted` trên `--bg` 6.6 / 7.8.

### UI-2. Trạng thái (artboard)
- **Main** (AC-1): trang đủ 1280px, tin nháp 095 cũ ở trên, câu hỏi "tuần này tôi log bao nhiêu giờ?" + câu trả lời có bảng 4 dòng, Tổng "13h 30m (4 worklog)".
- **Worklogs** (AC-2): lọc ticket SM-7 (bảng 1 dòng); lọc dự án Sao Mai (bảng 2 dòng); không có worklog (chỉ chữ); `project_not_found` và `no_rule_set` (chữ + link "Mở Bộ rule log work").
- **ShortDays** (AC-3): có 2 ngày thiếu (danh sách chữ) + link "Mở Lịch worklog"; không ngày thiếu.
- **Rules** (AC-4): chi tiết Sao Mai (kèm instruction), danh sách 2 dự án, `no_rule_set` của an; cả ba có link Bộ rule.
- **Refusals** (AC-5): `other_person`, `unsupported`, `range_too_long`, `range_future`, `ticket_invalid`, `range_invalid`: chỉ chữ, không bảng, không link.
- **JiraErrors** (AC-6): `not_connected`, `needs_reentry` có link "Mở trang Kết nối Jira"; `jira_read_failed`, `jira_url_not_set` không link.
- **Truncated**: 73 worklog, bảng 50 dòng (canvas lược dòng 4–49), Tổng "62h 15m (73 worklog)", ghi chú cắt ở chân bảng.
- **Parts**: khối giới thiệu có nhóm ví dụ câu hỏi (UI-6); link câu trả lời bị khoá khi bảng nháp bẩn (UI-5 làm rõ 4).
- **Narrow720**, **Dark**.

### UI-3. Copy (nguyên văn)
Mẫu câu do server dựng (D-4); web không tự viết câu trả lời. Copy dưới đây **chốt** cho e2e và unit (AC-9 so nguyên văn). `{Nhãn}` = `rangeLabelOf` ("Ngày dd/MM (Tn)" · "Từ dd/MM (Tn) tới dd/MM (Tn)", ngày hôm nay ghi "(Tn, hôm nay)"); giờ theo `formatDuration` ("0h", "2h", "45m", "1h 30m").

| Chỗ | Copy |
|---|---|
| `worklogs` có worklog | {Nhãn}: bạn đã log {tổng} trên Jira, {n} worklog{bộ lọc}. |
| Bộ lọc | "" · " trên ticket {KEY}" · " thuộc dự án {tên} (theo bộ rule: ticket {T1, T2}; tiền tố {P1, P2})" (nhóm rỗng bỏ cả nhóm; cả hai rỗng bỏ cả ngoặc) |
| `worklogs` > 50 (dòng thêm cuối chữ) | Bảng chỉ hiện 50 worklog đầu trên {n}; tổng đã tính đủ. |
| `worklogs` không có worklog | {Nhãn}: bạn chưa log worklog nào trên Jira{bộ lọc}. |
| `worklogs` `no_rule_set` (lọc dự án) | Bạn chưa có bộ rule đang dùng nên chưa lọc theo dự án được. |
| `short_days` có | "{Nhãn}: có {k} ngày thiếu giờ." · mỗi ngày "- dd/MM (Tn): đã log {x}, thiếu {7h − x}" · "Tính ngày T2–T6 dưới 7h, trừ ngày nghỉ bạn đã đánh dấu và hôm nay." |
| `short_days` không | "{Nhãn}: không có ngày nào thiếu giờ." · cùng dòng "Tính ngày T2–T6…" |
| `rule` `no_rule_set` | Bạn chưa có bộ rule log work đang dùng. |
| `rule` danh sách | "Bộ rule đang dùng (phiên bản {v}) có {k} dự án:" · mỗi dự án "- {tên} (kiểu {A\|B}): log vào {ticket}" hoặc, khi chưa có ticket mặc định, "- {tên} (kiểu {A\|B}): chưa đặt ticket mặc định" · "Hỏi tên một dự án để xem chi tiết." · k = 0: "Bộ rule đang dùng (phiên bản {v}) chưa có dự án nào." |
| `rule` chi tiết | "Dự án {tên} (kiểu {A\|B}), bộ rule phiên bản {v}:" · "- Ticket log mặc định: {T \| chưa đặt}" · "- Ticket theo loại việc: {loại} → {T}; …" · "- Mẫu tham chiếu: {m1}; {m2}" · "- Nhận diện: tiền tố {…}; repo {…}; từ khoá {…}" (bốn dòng luôn có; dòng rỗng ghi "không có", "Ticket log mặc định" rỗng ghi "chưa đặt"; trong dòng Nhận diện bỏ nhóm rỗng, cả ba rỗng thì "không có", như D-4) · instruction khác rỗng: "Instruction của bộ rule (áp cho mọi dự án):" + instruction (cắt 1000 code point + "…") |
| `project_not_found` | Bộ rule đang dùng không có dự án khớp tên bạn hỏi. Các dự án: {A, B}. |
| `other_person` | Mình chỉ trả lời về worklog và bộ rule của chính bạn, không xem được của người khác. |
| `unsupported` (cũng là câu thay `FIXED.question` của e2e 095 AC-4) | Mình chưa trả lời được câu này. Mình trả lời được: worklog bạn đã log trên Jira theo ngày, tuần, tháng, ticket hoặc dự án (kèm tổng giờ); ngày thiếu giờ; dự án nào log vào ticket nào, mẫu tham chiếu và instruction của bộ rule. |
| `range_invalid` | Mình chưa rõ khoảng ngày bạn hỏi. Nói rõ ngày, vd "tuần này" hoặc "từ 01/12 tới 05/12". |
| `range_future` | Khoảng ngày bạn hỏi chưa tới nên chưa có worklog. |
| `range_too_long` | Mỗi câu hỏi xem được tối đa 31 ngày. Hỏi theo tháng hoặc khoảng ngắn hơn. |
| `ticket_invalid` | Mã ticket trong câu hỏi không đúng dạng khoá Jira (vd ABC-123). |
| `jira_unavailable` `not_connected` | Bạn chưa kết nối Jira nên chưa đọc được worklog. |
| `jira_unavailable` `needs_reentry` | Token Jira của bạn cần nhập lại nên chưa đọc được worklog. |
| `jira_unavailable` `jira_url_not_set` | Admin chưa đặt địa chỉ Jira nên chưa đọc được worklog. Báo admin. |
| `jira_unavailable` `jira_read_failed` | Không đọc được worklog từ Jira lúc này. Hỏi lại sau ít phút. |
| Link `rules` · `jira_connection` · `calendar` | "Mở Bộ rule log work" → `/worklog-assistant/rules` · "Mở trang Kết nối Jira" → `/worklog-assistant` (đích của `worklog-board-connect-link`) · "Mở Lịch worklog" → `/worklog-assistant/calendar` |
| Bảng: cột | Ngày · Bắt đầu · Ticket log · Giờ · Tiêu đề ticket · Trạng thái |
| Bảng: ô | trạng thái "Đã log" · tiêu đề `null` "—" · Ngày "dd/MM" · Bắt đầu "HH:mm" |
| Bảng: Tổng | Tổng: {formatWorklogDuration(totalSeconds)} ({count} worklog) |
| Bảng: ghi chú cắt (web, chỉ khi `shown < count`) | Bảng hiện {shown} trên {count} worklog. |
| Bảng: chân | Chụp lúc {createdTime của tin AI}, không tự cập nhật. |
| Bảng: `aria-label` | Worklog đã log trên Jira, chụp lúc {createdTime} |
| Link ticket: mô tả ẩn (`aria-describedby`, `sr-only`, như 090) | Mở Jira trong tab mới |
| Giới thiệu khi chat trống (thêm, UI-6) | sau danh sách ví dụ 095: nhãn "Hỏi cũng được (số liệu đọc từ Jira và bộ rule)" · "hôm qua tôi log những gì?" · "tháng này tôi thiếu ngày nào?" · "dự án nào log vào ticket nào?" (đoạn `intro` và ba ví dụ cũ giữ nguyên) |

Giữ nguyên mọi copy 095 khác (gồm label ô soạn "Kể việc bạn đã làm", câu chờ "AI đang soạn nháp… Có thể mất tới 60 giây.", câu cố định `off_topic`, `log_request`); câu cố định `question` của 095 bị bỏ (D-1).

### UI-4. `data-testid` và thuộc tính
- Giữ mọi testid 095. Tin câu hỏi: `worklog-chat-message` `data-role="assistant"` `data-kind="question"` (có sẵn).
- `worklog-chat-answer` (con của tin AI; bọc chữ + bảng + link): `data-question-type` (5 type), `data-status` (8 status), `data-reason` chỉ khi `status = jira_unavailable`.
- `worklog-chat-logged-table` (phần tử `table`, trong hộp cuộn).
- `worklog-chat-logged-row`: `data-date` (YYYY-MM-DD), `data-issue-key`, `data-seconds`.
- `worklog-chat-logged-status` (mới, ô Trạng thái, chữ đúng "Đã log"; như `worklog-chat-table-status` 095).
- `worklog-chat-logged-total` (dòng `tfoot`): `data-total-seconds`, `data-count`.
- `worklog-chat-logged-truncated` (chỉ khi `shown < count`): `data-shown`, `data-count`.
- `worklog-chat-answer-link`: `data-link` (`rules` | `jira_connection` | `calendar`); `aria-disabled="true"` khi bảng nháp bẩn (UI-5 làm rõ 4).
- Không có: `worklog-chat-table*` (bảng nháp 095) trong tin câu hỏi; `worklog-chat-error` cho câu trả lời lỗi.
- a11y: tin nằm trong khung `role="log"` có sẵn (đọc khi lượt xong); bảng `th scope="col"` + `aria-label` có giờ chụp; link ticket tên truy cập là khoá, "mở tab mới" qua `aria-describedby`, `rel="noopener noreferrer"`; link câu trả lời là `<a href>` thật, nhãn đủ nghĩa không cần icon; khoá bằng `aria-disabled` + chặn bấm (như `worklog-chat-table-open-draft`), câu nhắc "Lưu hoặc huỷ thay đổi nháp trước khi chat." của 095 đã hiện ở ô soạn; trạng thái luôn có chữ (không chỉ màu).

### UI-5. Làm rõ so với AC (designer đề xuất, chờ GATE 2)
1. **Cột bảng khác gợi ý D-5:** bỏ cột Tham chiếu (luôn "—" vì 090 không đọc comment worklog), thêm cột **Bắt đầu** ("HH:mm", `startTime` đã có trong `LoggedTable`); cột tiêu đề tên "Tiêu đề ticket" thay "Description" vì nội dung là summary của ticket, không phải description worklog. AC-1 (thứ tự, "Đã log", link Jira, Tổng) giữ. Không đổi API.
2. **Ghi chú bảng cắt xuất hiện hai nơi:** câu D-4 "Bảng chỉ hiện 50 worklog đầu trên {n}; tổng đã tính đủ." ở cuối chữ (server, AC-9) **và** dòng ngắn "Bảng hiện {shown} trên {count} worklog." ở chân bảng (`worklog-chat-logged-truncated`, web, D-8). Đề xuất giữ cả hai (khác chữ, cạnh bảng giúp đọc); nếu user muốn chỉ một chỗ thì bỏ dòng trong chữ server (đổi mẫu câu D-4, không đổi API). Cần chốt.
3. **Mẫu câu danh sách rule khi chưa có ticket mặc định:** D-4 ghép thành "log vào chưa đặt ticket mặc định" (sai ngữ pháp). Chốt "- {tên} (kiểu {A|B}): chưa đặt ticket mặc định" (bỏ "log vào"); AC-4 ("dòng Hải Âu "chưa đặt ticket mặc định"") vẫn khớp. Không đổi API.
4. **Link câu trả lời khoá khi bảng nháp bẩn** (`aria-disabled`, chặn bấm), như "Xem nháp hiện tại" (095 UI-5 làm rõ 9), để rời trang không mất thay đổi chưa lưu. AC không nêu. Không đổi API. (Đã được 201 D-8 thay: nháp tự lưu nên link không còn khoá; bấm thì lưu rồi mới đi.)
5. **Câu trả lời lỗi hiện như chữ thường** (không Notice, không màu, không `worklog-chat-error`): lượt thành công (D-6), giống câu cố định `off_topic` của 095. Không đổi API.
6. "Chụp lúc" lấy `createdTime` của tin AI (như 095 UI-5 làm rõ 3), không đọc `logged.snapshotAt`; hai giá trị cùng lượt. AC-7 "Chụp lúc 10:00" khớp. Không đổi API.
7. Link `calendar` tới `/worklog-assistant/calendar` không kèm tháng của khoảng (D-8); câu hỏi tháng trước vẫn mở tháng hiện tại. Không đổi API.
8. Giữ label ô soạn "Kể việc bạn đã làm" (e2e 095 khoá bằng `getByLabel`) và câu chờ "AI đang soạn nháp…" dù tin có thể là câu hỏi (code chưa biết loại trước khi AI trả lời); đổi chữ là việc story sau nếu cần. Không đổi API.

### UI-6. Thêm ngoài AC (để user quyết)
1. Nhóm ví dụ câu hỏi trong khối giới thiệu khi chat trống (copy ở UI-3; chữ khác mọi câu gửi trong AC 095/101 nên không bắt nhầm `getByText`; `worklog-chat-empty` vẫn `toContainText(INTRO)` của 095).
2. Cột Bắt đầu; testid `worklog-chat-logged-status`.
3. Dòng ghi chú cắt ngắn ở chân bảng (UI-5 làm rõ 2).

Token thiếu: không. Không tự kiểm được: hình render thật (chỉ rà nguồn và ước chiều cao), độ rộng cột khi tiêu đề ticket dài.

## Ngoài phạm vi
- Mọi mục ở "Đường cắt". Ghi Jira, hộp xác nhận, "Log đi" (096). Few-shot (099). Đổi `JiraGateway`, Logging Rules, Kho bí mật AI. Trang/route mới.

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất**.
- [ ] 1. **Một hay hai lần gọi AI:** **mặc định mở rộng schema 095 bằng khoá `question` (một lần gọi mỗi lượt)**; không có lần gọi thứ hai chuyên rút tham số.
- [ ] 2. **Danh sách loại câu hỏi:** **mặc định `worklogs` (gồm tổng giờ; lọc theo khoảng ngày, ticket hoặc dự án), `short_days`, `rule`, `other_person` (từ chối), `unsupported` (câu cố định liệt kê điều trả lời được)**; "tổng giờ" là câu đầu của câu trả lời `worklogs`, không phải loại riêng.
- [ ] 3. **Khoảng ngày:** **mặc định tối đa 31 ngày mỗi câu; không nói ngày → hôm nay (`worklogs`) / T2 tuần này tới hôm nay (`short_days`); phần sau hôm nay bị cắt; sai, ngược, toàn tương lai → câu hướng dẫn, không đọc Jira.** Câu trả lời luôn nhắc lại khoảng đã hiểu.
- [ ] 4. **Nháp trong câu trả lời:** **mặc định không: chỉ worklog đã log trên Jira** (nguồn sự thật); nháp xem ở bảng ngày.
- [ ] 5. **Bảng worklog đã log:** **mặc định tối đa 50 dòng (tổng tính đủ, có ghi chú cắt); cột Tham chiếu "—", Description = tiêu đề ticket** vì chưa đọc comment worklog (đọc comment là đường cắt).
- [ ] 6. **Jira lỗi khi trả lời:** **mặc định lượt vẫn thành công, câu trả lời là câu cố định nêu nguyên nhân (+ link Kết nối Jira khi phù hợp)**, không phải lỗi lượt giữ chữ trong ô soạn.
- [ ] 7. **Ngày thiếu:** **mặc định đúng luật lịch 091 (< 7h, T2–T6, trừ ngày nghỉ, không tính hôm nay) trên mọi khoảng ≤ 31 ngày**, không giới hạn theo ngày liên kết Jira như badge 092.
- [ ] 8. **Instruction trong câu trả lời `rule`:** **mặc định hiện khi hỏi chi tiết một dự án, cắt 1000 ký tự + link "Mở Bộ rule log work"**; câu danh sách không kèm instruction.

## Kế hoạch implement
(Mỗi bước một commit; một lượt implementer.)
1. **Domain câu hỏi** `chat-question.ts`: `questionRangeOf`, chuẩn hoá ticket, `matchProject`, `belongsToProject`, `rangeLabelOf`, `formatDuration`, dựng `QuestionAnswer` + `LoggedTable`, `answerTextOf` (mọi mẫu câu D-4). Test AC-9.
2. **Đầu ra AI + prompt:** khoá `question` trong schema, `parseDraftAiOutput`, bỏ `FIXED_AI_REPLIES.question`, đoạn câu hỏi trong `DRAFT_SYSTEM_PROMPT`. Cập nhật test AC-8 (và test chụp/ schema của 095).
3. **Payload + lưu trữ:** `AssistantPayload.answer`, đọc/ghi JSON ở `SqliteChatRepository` (payload cũ → `null`), `ChatMessageView.answer`. Test AC-11 (lưu trữ, view).
4. **Application:** `AnswerQuestion` (`answer-question.ts`), nhánh `kind = question` trong `SendChatMessage` (không đụng nháp), dòng log `q=`/`status=`; nối deps ở composition root (`DayOffRepository`, `ReadMyWorklogs` có sẵn). Test AC-10.
5. **HTTP + kiến trúc:** DTO `answer`, test HTTP, `architecture.test.ts` (file mới thuần). Test AC-11.
6. **Web:** hiển thị câu trả lời trong `ChatPanel`/`ChatTable` (biến thể bảng đã log, dòng Tổng, ghi chú cắt, link), `chat-logic.ts`, copy. Test AC-11 (web). Theo mục UI sau design.
7. **Docs:** hướng dẫn tool (hỏi đáp trong chat, loại câu hỏi, giới hạn), `docs/operations/README.md` (dòng `[worklog-ai] … q= status=`), ADR-0046 ghi nhận khi triển khai, roadmap đánh dấu.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 11 AC (7 e2e + 4 unit), Cần UI có (nhỏ: biến thể tin AI trong khung chat 095), 8 câu hỏi mở có mặc định. Mở rộng schema 095 bằng khoá `question` (một lần gọi AI), code trả lời bằng mẫu câu; không migration, không route, không port, không harness mới; re-lock một hằng ở e2e 095 AC-4. ADR-0046 thêm "Bổ sung 101 (Proposed)"; UL, `worklog.md` |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 8 câu hỏi mở (một lần gọi AI với khoá `question`; năm loại câu hỏi; khoảng tối đa 31 ngày, không nói ngày thì hôm nay hoặc từ thứ Hai, câu trả lời nhắc lại khoảng đã hiểu; không tính nháp; bảng tối đa 50 dòng; lỗi Jira thành câu trả lời; ngày thiếu theo luật 091; instruction cắt 1000 ký tự). Nhận các đường cắt và việc khoá lại một hằng ở e2e 095 AC-4. |
| 2 Design | 2026-12-12 | Designer: canvas "101 Hỏi đáp trong chat" (10 artboard), mục UI: biến thể tin AI `worklog-chat-answer` (chữ server + bảng worklog đã log 6 cột + dòng Tổng + ghi chú cắt + một link), copy chốt mọi mẫu câu D-4, testid D-9 + `worklog-chat-logged-status`; 8 điểm làm rõ, 3 thêm ngoài AC; không đổi AC, không đổi API, không token mới |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 8 điểm làm rõ và 3 phần thêm ngoài AC. |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/101-chat-questions.spec.ts`, 7 test (AC-1…AC-7; còn lại là unit); e2e 095 AC-4 đổi hằng `FIXED.question` sang câu `unsupported` của 101; không đổi harness. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer: domain `chat-question.ts` (+27 test), schema/prompt khoá `question`, `AnswerQuestion`, nhánh question trong `SendChatMessage` (log `q=`/`status=`), payload `answer` (tin cũ → null), DTO, L17; web `ChatAnswer`/`LoggedTable` (Tổng, ghi chú cắt, link); docs tool guide, operations, ADR-0046 ghi nhận. Typecheck, unit, build, e2e:lock:check xanh; e2e chưa chạy (không trình duyệt) |
| 5 Verify | 2026-12-12 | Local: typecheck, 5293 unit test, `e2e:lock:check` (47 file), build đều qua. CI 36d1a5d (job verify, gồm e2e) xanh, 479 e2e passed |
| 6 Review | 2026-12-12 | reviewer: APPROVE, không must-fix/should-fix; nhận bốn chỗ lệch đã khai. Đã sửa nit ở a76b532: prompt yêu cầu tên dự án trần (không kèm chữ "dự án"). Để lại (nit): tin AI loại câu hỏi dài tới 4000 ký tự làm prompt các lượt sau lớn hơn (theo dõi `ms` ở `[worklog-ai]`); "hôm nay" của câu trả lời đọc đồng hồ riêng, chỉ lệch khi lượt chạy qua nửa đêm |
