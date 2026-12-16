# 113 — Description worklog một dòng + tooltip

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`): `JiraWorklog` của cổng Jira mang thêm comment dạng chữ (Server: chuỗi; Cloud: ADF → chữ ngay trong adapter `infrastructure/jira-http`), `MyWorklog.description`, bảng worklog đã log của câu hỏi 101 mang thêm description. **Không migration** (ảnh chụp bảng 101 nằm trong cột JSON `payload` sẵn có), không route mới, không request Jira mới. Không đổi Logging Rules, Kho bí mật AI, `packages/*`, prompt AI
- Cần UI: **có** (một dòng description + tooltip ở ba bảng: trang Worklog theo ngày, khối "Đã log trên Jira" và bảng worklog đã log trong tin AI của trang chat; tooltip mới mở được bằng bàn phím). Mục UI để trống chờ bước design

> **Nguồn:** dòng 113 của `docs/product/roadmap.md` ("Description worklog một dòng + tooltip (mở được bằng bàn phím) ở trang ngày và bảng chat; `JiraGateway` đọc thêm comment (Cloud: ADF → chữ), sửa 090 D-3 và invariant 097"); epic `docs/product/epics/member-self-serve.md`: QĐ 8 (description một dòng + tooltip ở trang Worklog theo ngày và bảng worklog trong chat; tooltip mở được bằng focus bàn phím; chỉ worklog của chính mình), mục 5 (ràng buộc worklog), mục 6 M1 ("Xong khi": phân biệt hai worklog cùng ticket trên Jira thật mà không mở Jira), mục 9 dòng 113, mục 12 câu 7.
>
> **Đã đọc (2026-12-16, nhánh `claude/clever-wright-5uj7vv`, HEAD `a238181`):** `CLAUDE.md`, `.claude/agents/analyst.md`, `docs/features/_template.md`, `docs/product/tools/worklog-assistant/README.md`, epic member-self-serve, `.claude/campaigns/member-self-serve.md`, spec 090, 095 (mục Đã log), 097, 101, 102; `docs/domain/ubiquitous-language.md` (mục Worklog), `docs/domain/bounded-contexts/worklog.md`; ADR-0044, ADR-0047; code: `shared/ports/jira-gateway.port.ts`, `domain/jira-worklog.ts`, `domain/my-worklogs.ts`, `domain/chat-question.ts`, `application/read-my-worklogs.ts`, `application/answer-question.ts`, `application/send-chat-message.ts`, `infrastructure/sqlite-chat-repository.ts`, `infrastructure/jira-http/{cloud-jira-api.ts,http-jira-gateway.ts}`, `test-harness/{fake-jira-gateway.ts,routes.ts}`, `apps/app/src/architecture.test.ts` (L17, 102 D-13); web `features/day/DaySummary.tsx`, `features/chat/{DraftBoard.tsx,LoggedTable.tsx}`, `shared/ui/Tooltip.tsx`; e2e `090`, `095`, `096`, `097`, `101`, `102` (chỗ chạm bảng worklog).

## User story
Là người dùng Worklog Assistant, tôi muốn thấy description (comment worklog trên Jira) của từng worklog đã log ngay trong bảng worklog, gọn một dòng và đọc được đầy đủ khi rê chuột hoặc Tab tới, để phân biệt hai worklog cùng ticket trong một ngày mà không phải mở Jira.

## Hiện trạng (dữ kiện, đọc repo 2026-12-16)
- **Cổng Jira bỏ comment có chủ ý:** `JiraWorklog` (`shared/ports/jira-gateway.port.ts`) chỉ có `id`, `issueKey`, `issueSummary`, `author`, `startedAt`, `timeSpentSeconds`; JSDoc "không comment" (090 D-3, ADR-0044 "Bổ sung 090" mục 2). `jiraWorklogOf`/`cloudWorklogOf` (`domain/jira-worklog.ts`, adapter và fake dùng chung) bỏ mọi trường khác. Jira **đã trả** comment trong `GET …/issue/<key>/worklog` (Server REST v2: chuỗi; Cloud REST v3: tài liệu ADF): đọc comment **không thêm request, không đổi giới hạn thân** (8 MiB mỗi trang worklog).
- **ADF chỉ được ở `infrastructure/jira-http/**`:** luật L17 (102 D-13) trong `apps/app/src/architecture.test.ts` cấm chuỗi `hardBreak` / `type: "doc"` trong mọi file không phải test ngoài thư mục đó (kể cả `domain`, `test-harness`, `shared/ports/testing`). `adfDocOf` (chữ → ADF khi ghi) nằm ở `cloud-jira-api.ts`.
- **Ba bảng hiện worklog đã log**, cả ba chưa có description:
  1. Trang `/worklog-assistant/day`, bảng `worklog-day-list` (`features/day/DaySummary.tsx`): cột Bắt đầu · Ticket (khoá + summary) · Thời lượng; dòng `worklog-day-row[data-worklog-id]`.
  2. Trang `/worklog-assistant/chat`, khối "Đã log trên Jira" `worklog-board-logged` (`features/chat/DraftBoard.tsx`, cùng `GET /worklogs`): cùng ba cột; dòng `worklog-board-logged-row`.
  3. Trang chat, bảng worklog đã log trong tin AI loại câu hỏi 101 `worklog-chat-logged-table` (`features/chat/LoggedTable.tsx`): 6 cột Ngày · Bắt đầu · Ticket log · Giờ · Tiêu đề ticket · Trạng thái; ảnh chụp lúc trả lời, lưu trong `worklog_chat_message.payload` (schema zod `.strict()` ở `sqlite-chat-repository.ts`). 101 đã ghi "Tham chiếu và description thật của worklog đã log — cần đọc comment worklog" là đường cắt.
  - Ngoài ra bảng **thay đổi nháp** của 095 (`worklog-chat-table`, cột Mô tả cắt 80 ký tự) là dòng **nháp**, không phải worklog, đã có description.
- **Description đi đâu khác:** `send-chat-message.ts` gửi AI `logged` = `{ issueKey, summary, minutes }` (không comment); `PreviewLogBatch` (096/097) DTO không có comment; 097 so description chỉ với comment **do tool đã gửi** (`LoggedWorklogRepository.commentsOf`), vì Jira comment chưa đọc; invariant 097 "comment của bản ghi đã log không ra HTTP".
- **Tooltip có sẵn** (`shared/ui/Tooltip.tsx`): CSS `::after` từ `data-tooltip`, `white-space: nowrap`, cho nhãn ngắn của nút icon; không xuống dòng, không Esc, không `role="tooltip"`, bị khung cuộn `overflow` cắt nếu nằm trong bảng cuộn. Không hợp cho description dài nhiều dòng.
- **Jira công ty là Cloud** (dòng 102 của roadmap tool): nhánh ADF là nhánh dùng thật chính.
- **e2e đã khoá chạm tới:** `090` dòng 201 `DTO_WORKLOG_KEYS` (tập khoá **chính xác** của mỗi worklog trong `GET /worklogs`), `101` dòng 168 `LOGGED_COLUMNS` (6 tiêu đề cột **chính xác**), `097` AC-2 (preview không chứa comment đã gửi), `095` bảng thay đổi nháp (80 ký tự). Các e2e khác (`095`, `096`, `102`) kiểm dòng worklog bằng `toContainText` / theo `data-testid`, không vỡ khi thêm description.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng story khác.** Đúng QĐ 8 của epic; chỉ đọc, không ghi Jira. Không chạm key AI (114), nhắc, lịch.
2. **"Server chuỗi" là nhánh phụ:** công ty dùng Cloud (102). Rủi ro lớn nhất là **ADF thật** của worklog log tay trên Cloud (mention, link, danh sách, emoji…) không đúng như giả định → đặt luật chuyển ADF rõ (D-2), node lạ không làm hỏng lần đọc, và mục "Cần kiểm chứng" K1–K3 cho lần dùng thật.
3. **ADF phải ở adapter, không ở domain** (L17 102 D-13): chuyển ADF → chữ trong `infrastructure/jira-http`; domain chỉ nhận chuỗi và chuẩn hoá (D-1, D-2). Fake (test-harness) gọi lại đúng hàm chuyển của adapter (import, không viết chuỗi ADF) để e2e Cloud đi cùng đường.
4. **"Bảng worklog trong chat" là hai chỗ, không phải một:** khối "Đã log trên Jira" và bảng worklog đã log của 101. Bảng thay đổi nháp 095 là nháp, đã có description → **giữ nguyên** (đổi cách cắt 80 ký tự = re-lock 095) (Câu hỏi 2).
5. **Tránh re-lock e2e bằng hình dạng dữ liệu, không bằng mẹo:** `description` là khoá **tuỳ chọn** của DTO (vắng khi worklog không có description) → `090` `DTO_WORKLOG_KEYS` vẫn đúng với dữ liệu không comment (Câu hỏi 1). Bảng 101 **không thêm cột** (description nằm trong ô "Tiêu đề ticket", dưới summary) → `101` `LOGGED_COLUMNS` giữ nguyên (Câu hỏi 3). Nếu GATE chọn khác, mục "Re-lock e2e đã khoá" ghi đúng dòng phải đổi.
6. **Dữ liệu công ty thêm vào server:** comment của **mọi tác giả** trên ticket ứng viên được giữ trong bộ nhớ của một lần đọc (như summary hôm nay), rồi bị bỏ cùng worklog của người khác ở `myWorklogsOf` trước khi rời application. Không lưu DB, trừ ảnh chụp bảng 101 (chỉ worklog của chính người hỏi, sống theo hạn chat 7 ngày, như summary và `issueUrl` đang lưu). Không vào log, không vào prompt AI (Câu hỏi 6). Không truy vấn web hay dịch vụ ngoài.
7. **Ticket kiểu B (hàng nghìn worklog cả team):** giữ comment làm tăng bộ nhớ của một lần đọc. Trần 1000 ký tự mỗi description (D-1) chặn trường hợp xấu; thân trang worklog vẫn ≤ 8 MiB như cũ. Chấp nhận, theo dõi bằng dòng `WORKLOG_READ` (không đổi).
8. **Tooltip là component mới:** `Tooltip` có sẵn không đủ (một dòng, không Esc, bị khung cuộn cắt; tiền lệ 084 panel chuông bị cắt). Ba nơi dùng → đủ điều kiện `shared/ui` (quy tắc hai lần). Designer chốt hình và cơ chế a11y (đọc đủ một lần, không đọc lặp).
9. **Không cải tiến 097 và AI trong story này:** dùng comment Jira để 097 so description cả với worklog log tay, hay gửi description đã log cho AI để tránh soạn trùng, đều hợp lý nhưng đổi hành vi đã duyệt / prompt (Câu hỏi 5, 6). Ghi thành story sau.
10. **Cỡ:** S–M (khoảng một ngày): domain + chuyển ADF + contract + harness + ba chỗ hiển thị + một component. Không tách.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Domain: description của worklog (`domain/jira-worklog.ts`)
- `JiraWorklog` (port) thêm `comment: string | null`: chữ thuần đã chuẩn hoá. JSDoc port đổi "không comment" → "comment chỉ dạng chữ đã chuẩn hoá (113); không email, avatar, `updateAuthor`, `self`".
- Hàm thuần mới `worklogDescriptionOf(raw: unknown): string | null` (domain): không phải chuỗi → `null`; `\r\n` / `\r` → `\n`; NFC; tab → một dấu cách; bỏ mọi ký tự điều khiển khác (C0 trừ `\n`, DEL, C1); trim hai đầu; rỗng → `null`; dài hơn `WORKLOG_DESCRIPTION_MAX_LENGTH = 1000` điểm mã → 1000 điểm mã đầu + `…` (U+2026). Giữ xuống dòng bên trong và khoảng trắng giữa chữ.
- `jiraWorklogOf(raw, …)` đọc `raw.comment` qua `worklogDescriptionOf`. **Comment sai dạng không bao giờ làm worklog sai dạng** (không `not_jira`, tổng giờ vẫn có): description là phụ.
- `cloudWorklogOf(raw, …)` không đọc ADF: nhận `raw.comment` đã được adapter (hoặc fake) chuyển sang chữ (D-2), rồi đi cùng `worklogDescriptionOf`.
- `JiraCreatedWorklog` (kết quả `addWorklog`) **không đổi** (không comment).
- `myWorklogsOf`, `dayTotalsOf` không đổi; comment của worklog người khác bị bỏ cùng worklog đó.

### D-2. Adapter: Server chuỗi, Cloud ADF → chữ (`infrastructure/jira-http`)
- **Server** (`http-jira-gateway.ts`): không đổi request; `jiraWorklogOf` tự đọc `comment` chuỗi.
- **Cloud** (`cloud-jira-api.ts`): hàm thuần mới `adfPlainTextOf(raw: unknown): string | null` (file mới `infrastructure/jira-http/jira-adf.ts`, cạnh hoặc thay chỗ của `adfDocOf`; `adfDocOf` chuyển về cùng file). `cloudListWorklogs` đưa vào `cloudWorklogOf` bản thô với `comment` đã thay bằng `adfPlainTextOf(raw.comment)`. `cloudAddWorklog` không đổi.
- **Luật `adfPlainTextOf`** (theo tài liệu công khai Atlassian Document Format; **cần kiểm chứng** K2):
  - Gốc phải là object `type: "doc"` có `content` là mảng; khác (kể cả chuỗi) → `null`.
  - Khối chứa khối (`doc`, `blockquote`, `bulletList`, `orderedList`, `listItem`, `panel`, `expand`, `nestedExpand`, `table`, `tableRow`, `tableHeader`, `tableCell`, `layoutSection`, `layoutColumn`, `mediaSingle`, `mediaGroup`): chữ của các con nối bằng `\n`, bỏ con không có chữ.
  - Khối chữ (`paragraph`, `heading`, `codeBlock`): nối liền chữ của các con inline.
  - Inline: `text` → `text` (chuỗi); `hardBreak` → `\n`; `mention` → `attrs.text`; `emoji` → `attrs.text`, không có thì `attrs.shortName`; `inlineCard` → `attrs.url`; `status` → `attrs.text`; `date`, `media`, `mediaInline`, `rule` → bỏ. Mark (đậm, link…) bỏ, giữ chữ.
  - Mục của `bulletList` có tiền tố `- `; của `orderedList` có tiền tố `<n>. `, `n` bắt đầu từ `attrs.order` (số nguyên ≥ 0, vắng = 1) và tăng dần.
  - Node lạ có `content` là mảng → nối liền chữ của con; node lạ không có `content` hay phần tử không phải object → bỏ. `attrs.*` không phải chuỗi → bỏ.
  - Trần: sâu quá 32 cấp hoặc đã thăm 5000 node → dừng đi tiếp, dùng chữ đã gom (rồi `worklogDescriptionOf` cắt 1000).
  - Bất biến khứ hồi: với `s` đã qua `worklogDescriptionOf` (≤ 1000 điểm mã, không `…` cắt), `worklogDescriptionOf(adfPlainTextOf(adfDocOf(s))) === s`.
- Không request mới, không đổi trần thân, không đổi số request, không đổi kết quả lỗi; chuỗi kết quả/lỗi vẫn không chứa token, URL, host.

### D-3. Application
- `MyWorklog` thêm `description: string | null` (từ `JiraWorklog.comment`). `ReadMyWorklogs` không đổi cách đọc; `ShortDayTracker`, `ReadWorklogCalendar` bỏ qua trường này (DTO lịch không đổi).
- Câu hỏi 101: `AnswerWorklog` và `LoggedRow` (`domain/chat-question.ts`) thêm `description: string | null`; `worklogsReplyOf` chép sang dòng bảng. **Chữ câu trả lời (`text` của tin AI) không chứa description** (AI chỉ thấy `text` của tin cũ qua `recentMessages`).
- Lưu trữ: schema `logged.rows[]` ở `sqlite-chat-repository.ts` thêm `description: z.string().optional()` (vắng = `null`): tin cũ không có khoá vẫn đọc được; giá trị không phải chuỗi → `corrupt` như mọi khoá khác. Ghi: chỉ ghi khoá khi khác `null`.
- **Không đổi:** prompt AI (`draftPromptOf`: `logged` giữ `{ issueKey, summary, minutes }`), `PreviewLogBatch` và DTO preview (không comment, không description), luật trùng 097 (`commentsOf`), `LoggedWorklogRepository`, mọi dòng log (`[jira] WORKLOG_READ` không đổi định dạng, không chứa description).

### D-4. HTTP (không route mới, không query mới)
- `GET /api/worklog-assistant/worklogs`: mỗi phần tử `worklogs[]` thêm khoá **tuỳ chọn** `description: string` (chỉ có khi `MyWorklog.description !== null`); các khoá khác như 090 D-6.
- `GET /api/worklog-assistant/chat` và response `POST …/chat/messages`: `answer.logged.rows[]` thêm khoá tuỳ chọn `description: string`, cùng luật.
- Không response nào chứa comment của worklog người khác; preview log-batch không đổi.

### D-5. Web (designer chốt hình, chữ, cơ chế)
- `features/day/api.ts` và `features/chat/api.ts` nhận `description` tuỳ chọn (chuỗi; sai kiểu → coi như hỏng như các khoá khác).
- Ba bảng ở Hiện trạng (1)(2)(3): dòng có description hiện description **trên một dòng** (xuống dòng hiện thành dấu cách, quá rộng thì cắt bằng `…`), kèm tooltip chứa **toàn văn** (giữ xuống dòng). Dòng không có description: không có phần tử description (như summary `null`).
- Tooltip: mở khi rê chuột **và** khi phần tử description nhận focus bàn phím (phần tử focus được, có trong thứ tự Tab); `Esc` đóng (focus giữ nguyên); mất focus / chuột rời thì đóng; nằm trọn trong viewport, không bị khung cuộn của bảng cắt; trình đọc màn hình đọc được toàn văn đúng một lần.
- Bảng 101: **không thêm, không đổi tiêu đề cột**; description nằm trong ô "Tiêu đề ticket" sau summary (Câu hỏi 3).
- Component dùng chung mới ở `apps/app/web/src/shared/ui/` (tên do designer chọn), cập nhật bảng `shared/ui` của `apps/app/web/CLAUDE.md`.
- `data-testid` đề xuất: `worklog-day-row-description`, `worklog-board-logged-description`, `worklog-chat-logged-description` (phần tử một dòng); tooltip có `role="tooltip"`.

### D-6. Harness và fake (`test-harness`, `e2e/support/harness.ts`; không sửa `e2e/specs/**` đã khoá)
- Seed worklog (`POST /__test__/worklog-assistant/jira/worklogs`, `JiraWorklogSeed`) thêm `comment?`: chuỗi ≤ 4000 ký tự **hoặc** object JSON (≤ 64 KiB khi `JSON.stringify`). Fake đọc như adapter thật: token Server → `jiraWorklogOf` (object → `null`); token Cloud → `adfPlainTextOf` (import từ `infrastructure/jira-http`, chuỗi → `null`) rồi `cloudWorklogOf`.
- Worklog do `addWorklog` của fake tạo ra (096) lưu comment như Jira sẽ trả: Server chuỗi `request.comment`; Cloud `adfDocOf(request.comment)` (import). Nhờ vậy "Đã log trên Jira" sau một lô log hiện description khứ hồi qua ADF.
- Không thêm route harness.

## Acceptance criteria
Dữ liệu chung (trừ khi ghi khác): đồng hồ harness 2026-12-11 10:00 VN; mai kết nối Jira Server (PAT giả), bộ rule có sẵn; Jira giả có cho token của mai, ngày 11/12/2026:

| id | ticket (summary) | tác giả | bắt đầu VN | giờ | comment (thô) |
|---|---|---|---|---|---|
| 10001 | ABC-1 ("Form đăng nhập") | mai | 09:00 | 2h | `"Sửa form đăng nhập sao-mai/web#12"` |
| 10002 | ABC-1 | mai | 13:00 | 1h 30m | `"  Review PR sao-mai/web#15\r\nvà họp với team <b>QA</b>  "` |
| 10003 | OPS-7 ("Vận hành") | mai | 15:00 | 3h | (không có khoá `comment`) |
| 10004 | OPS-7 | mai | 16:00 | 30m | `"   "` |
| 10005 | ABC-1 | an | 11:00 | 1h | `"Ghi chú riêng của an"` |

```gherkin
Scenario: AC-1 Trang ngày (Server): mỗi worklog của tôi có description một dòng, hai worklog cùng ticket phân biệt được
  Given dữ liệu chung
  When mai mở /worklog-assistant/day?date=2026-12-11
  Then trang ở trạng thái ready, "Tổng: 7h", đúng 4 dòng theo thứ tự 10001, 10002, 10003, 10004 (10005 của an không có)
  And dòng 10001 có description "Sửa form đăng nhập sao-mai/web#12"
  And dòng 10002 có description hiện trên một dòng "Review PR sao-mai/web#15 và họp với team <b>QA</b>" (xuống dòng thành dấu cách, "<b>" là chữ, không thành định dạng)
  And dòng 10003 và 10004 không có phần tử description
  And response GET /api/worklog-assistant/worklogs?date=2026-12-11 (200): worklog 10001 có "description": "Sửa form đăng nhập sao-mai/web#12", 10002 có "description": "Review PR sao-mai/web#15\nvà họp với team <b>QA</b>", 10003 và 10004 không có khoá "description"; mọi khoá khác đúng như 090 D-6
  And harness ghi đúng 1 lần đọc worklog, cùng số request như khi không có comment

Scenario: AC-2 Description dài: một dòng, tooltip toàn văn mở bằng chuột và bằng bàn phím
  Given dữ liệu chung, và worklog 10001 đổi comment thành chuỗi 1200 điểm mã gồm 3 dòng, dòng đầu bắt đầu bằng "テスト 🙂 Sửa form"
  When mai mở trang ngày 11/12 ở cửa sổ 1280×800
  Then description của dòng 10001 chiếm đúng một dòng chữ (không xuống dòng), bị cắt bằng "…" ở cuối khung
  When mai rê chuột lên description của dòng 10001
  Then một tooltip (role tooltip) hiện, chứa 1000 điểm mã đầu của comment đã chuẩn hoá + "…", giữ 3 dòng
  When chuột rời description
  Then tooltip ẩn
  When mai focus link ticket của dòng 10001 rồi bấm Tab
  Then focus ở description của dòng 10001 và tooltip hiện với cùng nội dung
  When mai bấm Esc
  Then tooltip ẩn, focus vẫn ở description
  When mai bấm Tab
  Then tooltip ẩn và focus sang phần tử kế tiếp
  And ở cả 1280×800 và 390×844, khi tooltip hiện, toàn bộ khung tooltip nằm trong viewport và không bị khung cuộn của bảng che

Scenario: AC-3 Khối "Đã log trên Jira" của trang chat có description + tooltip bàn phím
  Given dữ liệu chung
  When mai mở /worklog-assistant/chat?date=2026-12-11
  Then khối worklog-board-logged có 4 dòng; dòng 10001, 10002 có description như AC-1; dòng 10003, 10004 không có
  And Tab tới description của dòng 10002 thì tooltip hiện "Review PR sao-mai/web#15" và "và họp với team <b>QA</b>" trên hai dòng; Esc đóng
  And trang chỉ đọc worklog từ Jira đúng 1 lần (không đọc thêm vì description)

Scenario: AC-4 Bảng worklog đã log trong tin AI (101) có description, không đổi cột
  Given dữ liệu chung, kịch bản AI giả trả câu hỏi loại worklogs cho hôm nay
  When mai gửi "Hôm nay tôi log những gì?"
  Then tin AI có bảng worklog-chat-logged-table với đúng 6 tiêu đề cột như 101 (Ngày · Bắt đầu · Ticket log · Giờ · Tiêu đề ticket · Trạng thái)
  And dòng ABC-1 09:00 có description "Sửa form đăng nhập sao-mai/web#12" trong ô Tiêu đề ticket, sau summary "Form đăng nhập"; dòng ABC-1 13:00 có description một dòng như AC-1; hai dòng OPS-7 không có phần tử description
  And Tab tới description của dòng ABC-1 13:00 thì tooltip hiện toàn văn; Esc đóng
  And chữ của tin AI (worklog-chat-answer) không chứa "Sửa form đăng nhập" hay "Review PR"
  And trong response POST …/chat/messages, answer.logged.rows của ABC-1 09:00 có "description", hai dòng OPS-7 không có khoá "description"
  When mai tải lại trang chat
  Then bảng (ảnh chụp) vẫn hiện đúng các description đó mà không đọc lại Jira cho bảng

Scenario: AC-5 Jira Cloud: comment ADF thành chữ; worklog tool vừa log hiện lại đúng description
  Given Loại Jira = Cloud, mai kết nối bằng email + API token giả; Jira giả cho mai ngày 11/12:
    | id    | ticket | bắt đầu | giờ | comment (ADF)                                                                                                   |
    | 20001 | SM-1   | 09:00   | 1h  | doc > paragraph [text "Sửa form ", text "đăng nhập" (mark strong), hardBreak, text "sao-mai/web#12"]            |
    | 20002 | SM-1   | 10:00   | 1h  | doc > paragraph [text "Họp với ", mention attrs.text "@Lan", text " về ", inlineCard attrs.url "https://jira.e2e.test/browse/SM-3"], bulletList [listItem > paragraph "Chốt scope", listItem > paragraph "Chia việc"] |
    | 20003 | SM-2   | 11:00   | 1h  | 42 (không phải ADF)                                                                                             |
    | 20004 | SM-2   | 12:00   | 1h  | (không có khoá comment)                                                                                         |
  When mai mở trang ngày 11/12
  Then "Tổng: 4h", 4 dòng; GET /worklogs: 20001 "description" = "Sửa form đăng nhập\nsao-mai/web#12"; 20002 = "Họp với @Lan về https://jira.e2e.test/browse/SM-3\n- Chốt scope\n- Chia việc"; 20003 và 20004 không có khoá "description"
  And tooltip của 20002 (mở bằng Tab) hiện ba dòng "Họp với @Lan về https://jira.e2e.test/browse/SM-3", "- Chốt scope", "- Chia việc"
  When mai log một dòng nháp ngày 11/12 ticket SM-1, 30 phút, description "Dòng 1\nDòng 2 sao-mai/web#20" qua hộp "Log lên Jira" và lô thành công
  Then khối "Đã log trên Jira" có dòng của worklog mới với description một dòng "Dòng 1 Dòng 2 sao-mai/web#20", tooltip hai dòng "Dòng 1" và "Dòng 2 sao-mai/web#20"

Scenario: AC-6 Chỉ description của chính mình rời server
  Given dữ liệu chung (10005 của an trên ABC-1 có comment "Ghi chú riêng của an")
  When mai mở trang ngày 11/12, mở trang chat ngày 11/12 và hỏi "Hôm nay tôi log những gì?"
  Then không response nào (GET /worklogs, POST …/chat/messages, GET /chat) và không HTML trang nào chứa "Ghi chú riêng của an"
  And response GET /log-batch/preview khi mai mở hộp "Log lên Jira" không chứa "Sửa form đăng nhập sao-mai/web#12" hay "Review PR" (preview giữ như 096/097)

Scenario: AC-7 Domain: chuẩn hoá description (Server)
  Then worklogDescriptionOf: "Sửa form" → "Sửa form"; "  a\r\nb\rc  " → "a\nb\nc"; "a\tb" → "a b"; "a\u0000b\u007f\u0085c" → "abc"; "é" → "é" (NFC); "" / "   " / "\n" → null; 42, null, {}, [] → null
  And 1000 điểm mã (có emoji, chữ Nhật) giữ nguyên; 1001 điểm mã → 1000 điểm mã đầu + "…"
  And jiraWorklogOf: comment chuỗi → comment đã chuẩn hoá; comment vắng / số / object → comment null và worklog vẫn hợp lệ (không null, các trường khác như cũ); started sai dạng vẫn → null như 090
  And cloudWorklogOf: comment là chuỗi (đã chuyển từ ADF) → đã chuẩn hoá; không phải chuỗi → null; tác giả accountId như 102

Scenario: AC-8 Adapter Cloud: luật ADF → chữ
  Then adfPlainTextOf theo D-2 cho bảng ca: gốc không phải doc / chuỗi / null / mảng → null; doc rỗng → ""; paragraph + hardBreak; hai paragraph → nối "\n"; heading, blockquote, codeBlock; mention (attrs.text), emoji (attrs.text, rồi attrs.shortName), inlineCard (attrs.url), status (attrs.text); date, media, rule bị bỏ; bulletList "- ", orderedList "1. ", "2. " và attrs.order = 3 → "3. ", "4. "; danh sách lồng; table (mỗi ô một dòng); mark strong/link giữ chữ; node lạ có content → chữ của con; attrs không phải chuỗi → bỏ
  And sâu 40 cấp hoặc 6000 node → không ném, trả chữ gom được trong trần
  And khứ hồi: với mọi s ở bảng ca (một dòng, nhiều dòng, dòng trống giữa, ≤ 1000 điểm mã), worklogDescriptionOf(adfPlainTextOf(adfDocOf(s))) === s
  And luật L17 (102 D-13) vẫn xanh: chuỗi ADF chỉ có trong infrastructure/jira-http/**; test-harness chỉ import adfPlainTextOf/adfDocOf, không viết ADF

Scenario: AC-9 Contract listWorklogs mang comment (Fake, HttpJiraGateway Server, HttpJiraGateway Cloud)
  Then cùng dữ liệu seed theo subject (Server: comment chuỗi; Cloud: subject tự dựng ADF bằng adfDocOf), listWorklogs ok trả JiraWorklog có comment đã chuẩn hoá, comment null khi vắng hoặc sai dạng
  And số request, kết quả giới hạn và lỗi giống hệt trước 113 với cùng dữ liệu (comment sai dạng không bao giờ thành not_jira)
  And kết quả, lỗi ném và chuỗi phát sinh không chứa token, URL, host; addWorklog created vẫn không có comment

Scenario: AC-10 Application, lưu trữ, HTTP, các chỗ không đổi
  Then ReadMyWorklogs.day/range: MyWorklog.description = comment của worklog của chính mình; worklog của người khác (kể cả có comment) bị bỏ như 090
  And route GET /worklogs ghi khoá "description" chỉ khi khác null; DTO lịch 091 không đổi khoá
  And worklogsReplyOf chép description vào LoggedRow; answerTextOf không chứa description
  And SqliteChatRepository: đọc được payload cũ có rows không khoá description (description null); ghi rồi đọc lại rows có description; rows có description không phải chuỗi → StorageError corrupt
  And draftPromptOf: khoá logged vẫn đúng { issueKey, summary, minutes } (không description) dù worklog đã log có comment
  And PreviewLogBatch: DTO không có description/comment; duplicatesOf và commentsOf không đổi hành vi (test 097 xanh không sửa)
  And dòng [jira] WORKLOG_READ giữ định dạng 090 và không chứa chữ của comment
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 | e2e | `e2e/specs/113-worklog-description.spec.ts` |
| AC-2 | e2e | `e2e/specs/113-worklog-description.spec.ts` |
| AC-3 | e2e | `e2e/specs/113-worklog-description.spec.ts` |
| AC-4 | e2e | `e2e/specs/113-worklog-description.spec.ts` |
| AC-5 | e2e | `e2e/specs/113-worklog-description.spec.ts` |
| AC-6 | e2e | `e2e/specs/113-worklog-description.spec.ts` |
| AC-7 | unit | `contexts/worklog/domain/jira-worklog.test.ts` |
| AC-8 | unit | `contexts/worklog/infrastructure/jira-http/jira-adf.test.ts` (mới), `apps/app/src/architecture.test.ts` (L17 có sẵn) |
| AC-9 | unit | `shared/ports/testing/jira-gateway.contract.ts` (+ subject ở `http-jira-gateway.test.ts`, `http-jira-gateway.cloud.test.ts`, test fake) |
| AC-10 | unit | `read-my-worklogs.test.ts`, `chat-question.test.ts`, `sqlite-chat-repository.test.ts`, `draft-prompt.test.ts`, `preview-log-batch.test.ts`, test HTTP của tool |

### Re-lock e2e đã khoá
**Không cần** với mặc định của Câu hỏi 1–3. Chỉ phải re-lock nếu GATE chọn khác:
- Câu hỏi 1 chọn `description: string | null` luôn có mặt → `e2e/specs/090-my-worklogs-by-day.spec.ts` dòng 201 `DTO_WORKLOG_KEYS` thêm `"description"` (test dùng hằng này: kiểm khoá DTO ở dòng 216).
- Câu hỏi 3 chọn thêm cột "Mô tả" vào bảng 101 → `e2e/specs/101-chat-questions.spec.ts` dòng 168 `LOGGED_COLUMNS` thêm tiêu đề cột mới (dùng ở `expectLoggedTable`, dòng 405).
- Câu hỏi 2 chọn đổi bảng thay đổi nháp 095 → các kiểm cột Mô tả 80 ký tự của `e2e/specs/095-chat-draft-by-day.spec.ts` (epic mục 9 dòng 113).
- Đã kiểm không vỡ: `096` (dòng 549–560, `toContainText`), `097` AC-2 (preview không chứa comment: preview không đổi), `102` (dòng 889–901, theo `data-testid`), `095` (dòng 562–569, `toContainText`).

### Cần kiểm chứng trên Jira thật (sau deploy; ghi mã/số vào Workflow log, không chép nội dung)
- **K1 (Server/DC):** `GET /rest/api/2/issue/<key>/worklog` trả `comment` là chuỗi (wiki markup thô, hiện nguyên như chữ). Cách kiểm: một worklog log tay có xuống dòng và chữ đậm `*x*`; mở trang ngày, so tooltip với Jira.
- **K2 (Cloud, nhánh chính):** `GET /rest/api/3/issue/<key>/worklog` trả `comment` là ADF; worklog log tay trên UI Cloud có những node nào (mention, link/`inlineCard`, danh sách, emoji, `date`). Cách kiểm: log tay trên Jira Cloud một worklog có xuống dòng, @mention, link, danh sách gạch đầu dòng, emoji; mở trang ngày, so tooltip với Jira; node chưa có trong luật → ghi tên node (không ghi nội dung) để bổ sung.
- **K3:** worklog do tool log (096, ADF một đoạn + `hardBreak`) hiện lại đúng description từng dòng (khứ hồi trên site thật). Gộp vào mục "Lần đầu dùng với Jira thật" của hướng dẫn tool.

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): **Description worklog** (`JiraWorklog.comment`, `MyWorklog.description`, `worklogDescriptionOf`; Cloud: `adfPlainTextOf` ở adapter). Sửa dòng "Worklog của tôi".
- Aggregate / invariant / event thay đổi: không aggregate, không event. Invariant mới: description chỉ của worklog của chính mình rời server; comment sai dạng không làm hỏng lần đọc; description không vào log, prompt AI, preview log-batch. **Sửa 090 D-3** (cổng nay giữ comment dạng chữ) và **sửa invariant 097** ("comment của bản ghi đã log không ra HTTP" → comment trong bản ghi đã log (DB) vẫn không route nào đọc; description lấy từ Jira của worklog của chính mình ra HTTP ở `GET /worklogs` và bảng 101; preview vẫn không có). Cập nhật ở `docs/domain/bounded-contexts/worklog.md`.
- Port mới hoặc đổi: `JiraGateway` (kiểu `JiraWorklog` thêm `comment`; phương thức, endpoint, giới hạn không đổi). `MyWorklog`, `AnswerWorklog`, `LoggedRow` thêm `description`.
- ADR cần viết: **ADR-0044 "Bổ sung 113" (Accepted)** (đọc comment worklog cả hai biến thể; ADF → chữ ở adapter; trần 1000; không request mới); ghi chú ở ADR-0047.

## UI (nếu có)
Canvas: https://claude.ai/artifact/NJTmLK7GC9W17BMdEew7T8 (artboard Main 1280×800, DayNarrow 390×844, ChatDark theme tối, Component đặc tả). Duyệt GATE 2 ngày 2026-12-16 (orchestrator, quyền uỷ).
- **Component mới `shared/ui/TruncatedText`** (props `text`, `testId?`): trigger `<button type="button">` `display:block; width:100%`, bên trong `<span>` một dòng (`nowrap` + `text-overflow: ellipsis`), chữ 13/20 `--ink-muted`, hover/đang mở `--ink`, focus theo outline chung. Chữ một dòng = hàm thuần `oneLineOf` (`\n` → dấu cách). Tên truy cập của nút là chữ một dòng; không `aria-describedby` (tránh đọc lặp).
- **Tooltip**: portal vào `body`, `position: fixed`, `role="tooltip"` có `id`, testid `<testId>-tooltip`, chỉ có trong DOM khi mở; nền `--bg`, viền 1px `--border`, `--radius-md`, `--shadow-popover`, padding `--space-2` `--space-3`, 13/20 `--ink`, `white-space: pre-wrap`, `overflow-wrap: anywhere`, `max-width: min(480px, 100vw - 16px)`, `max-height: calc(100vh - 16px)` cuộn bên trong, z-index 30. Vị trí do hàm thuần `tooltip-placement.ts` (có unit test): dưới trigger 4px, căn trái theo trigger; dưới thiếu chỗ mà trên rộng hơn thì lật lên; kẹp ngang trong [8px, rộng - 8px].
- **Tương tác**: hover mở sau 150 ms, focus mở ngay; chuột rời cả trigger lẫn tooltip thì đóng sau 100 ms (WCAG 1.4.13: rê sang tooltip vẫn mở); Enter/Space/bấm/chạm chỉ mở (mở lại được sau Esc); Esc đóng, giữ focus, chỉ `preventDefault` khi đang mở; Tab đi tiếp (blur) đóng; mỗi lúc một tooltip; cuộn/đổi cỡ tính lại vị trí, trigger ra khỏi viewport thì đóng.
- **Trang ngày (`DaySummary`) và khối Đã log (`DraftBoard`)**: ô Ticket thành cột flex — dòng 1 link khoá + summary như cũ, dòng 2 description (chỉ khi có). Cột, cuộn, loading/empty/error không đổi. Description là phần tử anh em, không nằm trong `worklog-day-row-summary` hay link.
- **Bảng 101 (`LoggedTable`)**: description dưới summary trong ô "Tiêu đề ticket"; summary null vẫn "—"; không thêm/đổi cột.
- **Copy**: không có chữ giao diện mới; chỉ chính description (một dòng; tooltip toàn văn giữ xuống dòng). Chữ như `<b>` hiện nguyên văn (React escape).
- **data-testid**: `worklog-day-row-description`, `worklog-board-logged-description`, `worklog-chat-logged-description`; tooltip `<testId>-tooltip` (vd. `worklog-day-row-description-tooltip`), e2e cũng dùng được `getByRole("tooltip")`.
- Tooltip mới không thay `Tooltip` cũ (nhãn nút icon, nền đảo). Không đặt `lang` cho tooltip (lẫn Việt/Nhật).

## Ngoài phạm vi
- Bảng thay đổi nháp 095 (`worklog-chat-table`, cột Mô tả 80 ký tự) — giữ nguyên.
- Dùng comment Jira để 097 so description cả với worklog log tay; gửi description đã log cho AI (prompt `logged`) để tránh soạn trùng.
- Sửa / xoá worklog đã log; hiện description ở lịch (091), lời nhắc (092), hộp xác nhận log (096/097).
- Hiển thị định dạng giàu (đậm, link bấm được, danh sách) của comment: chỉ chữ thuần.
- Tìm / lọc theo description.

## Câu hỏi mở
(Orchestrator duyệt GATE 1 theo mặc định đề xuất.)
- [ ] 1. **Hình dạng DTO:** **mặc định `description?: string` tuỳ chọn (vắng = không có description)**. Lý do: nghĩa rõ, giống `table?` của 095; không phải re-lock `090` dòng 201. Phương án khác: `description: string | null` luôn có mặt (đồng dạng `issueSummary`) → re-lock 090 dòng 201.
- [ ] 2. **"Bảng worklog trong chat" gồm những gì:** **mặc định khối "Đã log trên Jira" + bảng worklog đã log của 101; không đổi bảng thay đổi nháp 095**. Lý do: 095 là dòng nháp, đã có description; đổi cách cắt 80 ký tự là re-lock 095 mà không thêm giá trị cho mục tiêu "phân biệt worklog đã log".
- [ ] 3. **Bảng 101 đặt description ở đâu:** **mặc định trong ô "Tiêu đề ticket", sau summary, không thêm cột**. Lý do: không re-lock 101 dòng 168; bảng 6 cột đã chật trong khung chat. Phương án khác: cột "Mô tả" riêng (rõ hơn) → re-lock 101.
- [ ] 4. **Trần độ dài:** **mặc định 1000 điểm mã + "…"**. Lý do: bằng trần description nháp 095 (comment do tool log không bao giờ bị cắt); chặn bộ nhớ với ticket kiểu B.
- [ ] 5. **097 dùng comment Jira?** **Mặc định không đổi trong 113** (giữ `commentsOf`, worklog log tay chỉ so ticket + ngày + giờ). Lý do: hành vi 097 đã duyệt; tách thành story sau nếu user muốn bắt trùng description với worklog log tay.
- [ ] 6. **Gửi description đã log cho AI?** **Mặc định không** (prompt `logged` giữ nguyên). Lý do: đổi prompt có test chụp và đụng chi phí token; không cần cho mục tiêu M1. Story sau nếu thấy AI soạn trùng.
- [ ] 7. **Luật ADF:** **mặc định danh sách node ở D-2, danh sách có tiền tố "- " / "N. ", node lạ lấy chữ của con, không ném**. Lý do: đủ cho comment worklog thường gặp; chỉnh sau K2 mà không đổi port.
- [ ] 8. **Phần tử description có luôn nằm trong thứ tự Tab không:** **mặc định luôn (khi dòng có description), kể cả khi không bị cắt**. Lý do: đơn giản, nhất quán, kiểm được; "chỉ khi bị cắt" phụ thuộc bề rộng màn hình, khó kiểm và đổi theo cỡ cửa sổ. Giá: thêm một điểm Tab mỗi dòng.
- [ ] 9. **Màn hình cảm ứng:** **mặc định chạm vào description (nhận focus) mở tooltip, chạm chỗ khác đóng**. Lý do: theo luôn cơ chế focus, không thêm nút.
- [ ] 10. **Bước design:** **mặc định có bước design ngắn** (component tooltip mới + vị trí description trong ba bảng). Lý do: `Tooltip` có sẵn không dùng được; cần chốt a11y và chống bị cắt.

## Kế hoạch implement
(Do analyst đề xuất; implementer làm theo thứ tự, mỗi bước một commit.)
1. **Domain** `worklogDescriptionOf`, `WORKLOG_DESCRIPTION_MAX_LENGTH`, `JiraWorklog.comment` (port + JSDoc), `jiraWorklogOf`/`cloudWorklogOf` đọc comment chuỗi. Sửa các test cũ so `toEqual` trên `JiraWorklog` (thêm `comment: null`). Test AC-7. `pnpm typecheck` + `pnpm test`.
2. **Adapter** `infrastructure/jira-http/jira-adf.ts` (`adfPlainTextOf`, chuyển `adfDocOf` về đây), Cloud `cloudListWorklogs` chuyển comment trước `cloudWorklogOf`; contract `listWorklogs` thêm ca comment theo subject (subject Cloud dựng ADF bằng `adfDocOf`, không viết chuỗi ADF trong file contract). Test AC-8, AC-9, L17 xanh.
3. **Fake + harness** seed `comment?` (schema `test-harness/routes.ts`, kiểu `FakeJiraWorklogSeed`, `JiraWorklogSeed` ở `e2e/support/harness.ts`), fake đọc như adapter (import `adfPlainTextOf`), `appendWorklog` lưu comment (Server chuỗi, Cloud `adfDocOf`). Test fake trong contract.
4. **Application + lưu trữ** `MyWorklog.description`, `AnswerWorklog`/`LoggedRow.description`, schema `sqlite-chat-repository.ts` (khoá tuỳ chọn), kiểm prompt/preview/log không đổi. Test AC-10.
5. **HTTP** DTO `GET /worklogs` và `answer.logged.rows` ghi khoá tuỳ chọn. Test HTTP (AC-10).
6. **Web** parse `description` ở `features/day/api.ts`, `features/chat/api.ts`; component tooltip mới ở `shared/ui` (theo design); hiển thị ở `DaySummary.tsx`, `DraftBoard.tsx` (khối Đã log), `LoggedTable.tsx`; cập nhật bảng `shared/ui` của `apps/app/web/CLAUDE.md`. e2e AC-1…AC-6 (đã khoá ở bước e2e) xanh trên CI.
7. **Docs** hướng dẫn tool (`docs/product/tools/worklog-assistant/README.md`: mô tả ba bảng, DTO, hàng Hệ ngoài Jira Server/Cloud "comment", mục "Lần đầu dùng với Jira thật" thêm K1–K3); ghi chú "sửa bởi 113" ở 090 D-3 và mục "Tác động domain" của 097; ADR-0044 "Bổ sung 113" → Accepted + "Ghi nhận khi triển khai (113)"; dòng 113 roadmap ✅.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-16 | analyst: spec draft, 10 AC (6 e2e, 4 unit), Cần UI có; không cần re-lock e2e với mặc định; ADR-0044 "Bổ sung 113" (Proposed); cập nhật UL, `worklog.md` |
| GATE 1 | 2026-12-16 | orchestrator tự duyệt (quyền uỷ toàn bộ, campaign member-self-serve): chốt 10 câu hỏi mở theo đề xuất mặc định (DTO `description?` tuỳ chọn; khối "Đã log" + bảng 101 trong ô Tiêu đề ticket; trần 1000; không đổi 097/prompt AI; có bước design ngắn); spec approved. |
| 2 Design + GATE 2 | 2026-12-16 | designer: canvas https://claude.ai/artifact/NJTmLK7GC9W17BMdEew7T8. Orchestrator tự duyệt (uỷ quyền): nhận 6 điểm làm rõ (không `aria-describedby`; hover giữ khi rê sang tooltip; Enter/Space chỉ mở; `--shadow-popover` cho tooltip; testid `<testId>-tooltip`; không `lang`). Không copy mới. |
| 3 Khoá hành vi + GATE 3 | 2026-12-16 | e2e-writer: `e2e/specs/113-worklog-description.spec.ts` 6 test (AC-1..AC-6); seed `comment?` ở harness (D-6 nới nhận cả số). Phiên cloud không có trình duyệt → không chạy đỏ cục bộ; orchestrator tự duyệt, `pnpm e2e:lock` (65 file), kiểm đỏ trên CI PR nháp. Implementer cần: fake Cloud chuyển `comment` qua `adfPlainTextOf`. |
| 4–5 Implement + verify | 2026-12-16 | implementer 2 lượt: backend 60393dd..43bc454, web eb7477d, docs 49ac738; nit review 6d46977. CI 6d46977: 636 e2e xanh, 1 đỏ 113 AC-4 do lỗi của chính test: `answer.getByText` gặp description trong bảng 101 (bảng nằm trong `worklog-chat-answer` theo 101 UI-1). Orchestrator re-lock 113 (uỷ quyền): chỉ so đoạn chữ `:scope > p`, không đổi hành vi. |
| 6 Review + 7 Đóng | 2026-12-16 | reviewer APPROVE, 4 nit: sửa JSDoc `RuleSetDto` + emoji text rỗng (6d46977); để lại Esc tooltip vs Dialog, chạm iOS. CI 385cef5 xanh toàn bộ (gồm 6 e2e 113). Spec done, roadmap ✅, ADR-0044 Bổ sung 113 Accepted. |
