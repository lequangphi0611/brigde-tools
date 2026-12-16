# 097 — Cảnh báo log trùng

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: thêm một luật thuần trong domain, `PreviewLogBatch` đọc thêm worklog đã có qua `ReadMyWorklogs.range`, `LoggedWorklogRepository` thêm một phương thức đọc). **Không** đổi `JiraGateway`, không migration, không đổi `POST /log-batch`, không đổi Logging Rules
- Cần UI: **có** (nhỏ): nhãn cảnh báo mới trên dòng của hộp xác nhận 096, một dòng chi tiết worklog đã có, một câu đếm trong tóm tắt, một câu "không kiểm được". Ghép từ component sẵn có của hộp 096 (`StatusBadge warning`, `t-meta`). Mục UI để trống chờ designer (yêu cầu ở D-7)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 097 (M2, cỡ S, phụ thuộc 096) và mục "Đường cắt" (cắt 097 → bảng review hiện sẵn worklog đã có của ngày). Spec 090 (`ReadMyWorklogs`, ngày VN của `started`, lọc tác giả theo liên kết), 096 (hộp xác nhận, `PreviewLogBatch`, `checkDraftLine`, `LoggedWorklogRepository`, kết quả `uncertain`, phản biện 6: "cảnh báo trùng tự động là 097"; đường cắt "đánh dấu bền không rõ đã ghi chưa": "097 cảnh báo trùng che phần lớn rủi ro"). ADR-0044 (cổng Jira; "Bổ sung 090": `listWorklogs` không đọc comment), ADR-0046 (không đổi).

## User story
Là một người dùng được cấp Worklog Assistant, tôi muốn hộp xác nhận đánh dấu những dòng nháp trông như đã có worklog trên Jira (cùng ticket, cùng ngày, giờ gần bằng hoặc cùng description với worklog tool đã log), để không log hai lần một việc, nhất là sau khi lô trước "không rõ đã ghi chưa" hay khi tôi đã log tay trên Jira, mà vẫn tự quyết log tiếp được.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`, HEAD `b96965d`)
- `PreviewLogBatch` (`application/preview-log-batch.ts`): kiểm ngày → `JiraCredentials.forUser` → đọc nháp + bộ rule → `checkDraftLine` → `readIssue` tuần tự (≤ 30 ticket, hạn tổng 30 giây) → tóm tắt. **Không** đọc worklog đã có. `LogLineCheckDto.warnings`: `outside_rules` | `ticket_from_ai_outside` (`LOG_WARNINGS`, `domain/log-check.ts`).
- `ReadMyWorklogs.range(userId, from, to, { signal })` (090/091): 1–31 ngày liên tiếp ≤ hôm nay, đúng **một** `listWorklogs` (hạn tổng 30 giây), chỉ worklog của **chính người dùng** (tác giả so `author.key`, dự phòng `name`), mỗi worklog có `id`, `issueKey`, `startedAt`, `startTime` (`HH:mm` VN), `timeSpentSeconds`, `issueUrl`; 401 → `reportUnauthorized` rồi `jira_read_failed { kind: "unauthorized" }`; đọc thành công gọi `onDayTotals` (092 vá bản đếm ngày thiếu); một dòng `[jira] WORKLOG_READ`. L17 đã cho `ReadWorklogCalendar`, `ShortDayTracker` đọc Jira chỉ qua `readMyWorklogs.range(`.
- `JiraWorklog` **không có comment** (090 cố ý không đọc). Description chỉ biết được cho worklog **do tool log**: bảng `worklog_logged_entry` (096) có `jira_worklog_id` + `comment`, riêng tư, không route nào đọc; port `LoggedWorklogRepository` hiện chỉ có `startBatch`, `recordLogged`, `finishBatch` (+ hai hàm chỉ cho test).
- Kết quả `uncertain` của 096 (timeout/mạng/thân lạ sau khi gửi): dòng ở lại nháp, **không** có bản ghi đã log, Jira có thể đã tạo worklog. Đây là ca chính của 097: chỉ phát hiện được bằng ticket + ngày + giờ.
- Jira giả: worklog do `addWorklog` tạo được thêm vào dữ liệu `listWorklogs` của token; `setJiraWorklogs` **thay** toàn bộ dữ liệu của token (kể cả worklog tool vừa tạo); kịch bản lỗi của `setJiraWorklogs` làm ticket "không tồn tại" với `readIssue` trừ khi đặt thêm qua `setJiraIssues`; `unreachable timeout` khi ghi **không** tạo worklog.
- **e2e đã khoá phải xanh, không re-lock** (đã đọc, không thấy xung đột): `096-log-batch.spec.ts` (không dòng nháp nào trùng ticket + ngày với worklog của mai trong `MAI_JIRA`; AC-4 lấy `readsBefore` **sau** khi hộp `ready` nên lần đọc thêm của preview không lọt vào phép đếm; AC-10 kiểm preview **không chứa địa chỉ Jira**: 097 giữ bất biến này; câu "Đang kiểm…" không bị e2e so); `095-chat-draft-by-day.spec.ts` AC-4 ("log đi" mở hộp, không đếm lần đọc Jira); `101`, `092`, `091`, `090`.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 097; ranh giới với 096: 096 không so worklog đã có; 097 chỉ **cảnh báo**, không chặn, không đổi `POST /log-batch` (lô không kiểm lại trùng: cảnh báo thuộc bước xem).
2. **"Description gần giống" không làm được cho worklog log tay** nếu không đổi `JiraGateway`: 090 không đọc comment. Đọc comment = kéo thêm nội dung công ty về server và thêm trường vào port dùng chung (ADR). Mặc định: so description **chỉ** với worklog có trong bản ghi đã log của chính tool (biết comment qua worklog id), còn lại chỉ so ticket + ngày + giờ (Câu hỏi 2).
3. **Độ "giống" của description:** so khớp mờ (khoảng cách chuỗi) khó giải thích cho người dùng và khó khoá test. Mặc định: **bằng nhau sau chuẩn hoá** (NFC, trim, gộp khoảng trắng, không phân biệt hoa thường). Ca "AI viết lại câu khác chút" vẫn được bắt bởi luật giờ nếu giờ gần bằng.
4. **Thêm một lần đọc Jira mỗi lần mở hộp** (một `listWorklogs` trên khoảng ngày có dòng nháp). Rủi ro: chậm hơn, có thể `too_many_issues` khi khoảng dài. Biện pháp: chỉ đọc khoảng từ ngày nhỏ nhất tới ngày lớn nhất **có dòng nháp mang ticket**; đọc lỗi (trừ 401) **không làm hỏng** hộp: hiện "không kiểm được log trùng", vẫn log được (story nói "không chặn") (Câu hỏi 3).
5. **Báo động giả có chủ ý:** hai worklog thật cùng ticket, cùng ngày, cùng giờ (vd sáng 2h, chiều 2h trên ticket dev) sẽ bị cảnh báo. Chấp nhận vì chỉ là cảnh báo và người dùng thấy giờ bắt đầu của worklog đã có.
6. **Kích thước:** giữ S: một hàm domain, một phương thức đọc của repository, sửa một use case, DTO thêm trường, web thêm nhãn + hai câu. Không harness mới.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Luật trùng (domain `domain/duplicate-check.ts`, thuần, `duplicatesOf`)
Một dòng nháp `L` có **khả năng trùng** worklog đã có `W` khi **cả ba**:
1. `W` là worklog của **chính người dùng** (đã lọc bởi `ReadMyWorklogs`);
2. `W.issueKey` bằng `L.logTicket` (không phân biệt hoa thường) **và** ngày VN của `W.startedAt` bằng `L.date`;
3. **ít nhất một** tiêu chí:
   - `duration`: `L.durationMinutes ≠ null` và `|W.timeSpentSeconds − L.durationMinutes × 60| ≤ 15 × 60` (`DUPLICATE_DURATION_TOLERANCE_MINUTES = 15`, biên 15 phút **tính** là trùng);
   - `description`: `W.id` có trong bản ghi đã log của chính người dùng (096) và `normalize(comment) = normalize(L.description)`, `normalize` = NFC → trim → gộp mọi khoảng trắng liên tiếp thành một dấu cách → chữ thường; description rỗng không bao giờ khớp.
- Dòng không có `logTicket` → không xét. Dòng bị chặn (096) vẫn được xét (người dùng sửa xong sẽ log) nhưng tóm tắt chỉ đếm dòng sẽ log (D-6).
- Kết quả mỗi dòng: tối đa **3** worklog khớp (`MAX_DUPLICATES_PER_LINE`), sắp theo `startedAt` tăng dần rồi `id`; mỗi mục `{ worklogId, startTime, timeSpentSeconds, source: "tool" | "jira", match: ("duration" | "description")[] }` (`match` theo thứ tự đó). `source = "tool"` khi `W.id` có trong bản ghi đã log của người dùng, ngược lại `"jira"` (log tay, công cụ khác, hoặc lần ghi `uncertain` của tool).
- Không "tiêu thụ" worklog: hai dòng nháp cùng khớp một worklog thì cả hai đều được cảnh báo.
- Có ít nhất một mục → thêm cảnh báo `possible_duplicate` vào `warnings` của dòng, **sau** các cảnh báo 096 (`LOG_WARNINGS = ["outside_rules", "ticket_from_ai_outside", "possible_duplicate"]`). Không bao giờ là mã chặn.

### D-2. Đọc worklog đã có trong `PreviewLogBatch`
- Phụ thuộc mới: `myWorklogs: Pick<ReadMyWorklogs, "range">` và `logged: Pick<LoggedWorklogRepository, "commentsOf">`. Không gọi `JiraGateway.listWorklogs` trực tiếp (L17: preview đọc worklog chỉ qua `readMyWorklogs.range(`).
- Thứ tự: sau bước đọc ticket **thành công** (bước 4 của 096 D-9). Đọc ticket lỗi / `too_many_tickets` / chưa kết nối → trả lỗi như 096, **không** đọc worklog.
- Khoảng đọc = từ ngày nhỏ nhất tới ngày lớn nhất trong các dòng nháp **có `logTicket`** (mọi ngày của preview đều ≤ hôm nay; tối đa 31 ngày nháp nhưng hai ngày có thể cách nhau quá 31 ngày, khi đó `range` từ chối và kiểm trùng thành `unavailable`, xem Workflow log 4 Implement). Không dòng nào có ticket → không đọc, `duplicateCheck = "checked"`.
- `range` trả:
  - `ok` → áp D-1 theo từng ngày; `commentsOf(userId, ids)` chỉ với id của các worklog cùng ticket + ngày với ít nhất một dòng; `duplicateCheck = "checked"`.
  - `jira_read_failed` với `kind = "unauthorized"` (đã `reportUnauthorized` bên trong) → preview `409 needs_reentry` (như mọi lần đọc Jira bằng PAT).
  - mọi lỗi khác (`jira_read_failed` khác, `jira_url_not_set` / `not_connected` / `needs_reentry` do đổi giữa chừng, ngoại lệ) → **không** thêm cảnh báo trùng, `duplicateCheck = "unavailable"`, preview vẫn `200` với kết quả kiểm 096 nguyên vẹn.
- Hệ quả của việc dùng `range`: một dòng `[jira] WORKLOG_READ` như 090; đọc thành công vá bản đếm ngày thiếu (092 `onDayTotals`): chấp nhận, đúng nghĩa. Thời gian tối đa của preview: 30 giây đọc ticket + 30 giây đọc worklog (Câu hỏi 4, đổi câu chờ của hộp).

### D-3. Bản ghi đã log: một phương thức đọc
`LoggedWorklogRepository.commentsOf(ownerUserId, jiraWorklogIds: readonly string[]): Map<string, string>`: comment đã gửi của các worklog id thuộc **chính** người đó (id của người khác hoặc không có → không có mục). Tối đa 200 id mỗi lần (vượt → chỉ 200 id đầu, bên gọi không bao giờ vượt vì chỉ hỏi id cùng ticket + ngày). Dùng index `(owner_user_id, jira_worklog_id)` sẵn có. Không migration. Comment **không** ra HTTP (chỉ dùng để so).

### D-4. HTTP (`GET /api/worklog-assistant/log-batch/preview`, thêm trường, không đổi mã lỗi)
```ts
type DuplicateDto = { worklogId: string; startTime: string /* HH:mm VN */; timeSpentSeconds: number; source: "tool" | "jira"; match: Array<"duration" | "description"> };
type LogLineCheckDto = { /* … 096 … */ warnings: Array<"outside_rules" | "ticket_from_ai_outside" | "possible_duplicate">; duplicates: DuplicateDto[] /* luôn có, ≤ 3 */ };
type LogBatchPreviewDto = { /* … 096 … */ duplicateCheck: "checked" | "unavailable" };
```
- Giữ bất biến 096: preview **không** có địa chỉ Jira (không `issueUrl`), không tác giả, không comment của worklog đã có, không `aiOrigin`. Link tới worklog đã có nằm ở khối "Đã log trên Jira" của bảng ngày (090/095).
- `POST /log-batch`, `PUT /drafts/:date`, `POST /chat/messages`: không đổi.

### D-5. Web (`features/chat`, hộp 096)
- `api.ts`: nhận `possible_duplicate`, `duplicates`, `duplicateCheck` (giá trị lạ → response hỏng như 096).
- Dòng của hộp (`ready`): cảnh báo `possible_duplicate` hiện như cảnh báo 096 (`worklog-log-warning[data-code="possible_duplicate"]`) + mỗi mục `duplicates` một dòng chi tiết (`worklog-log-duplicate`, `data-worklog-id`, `data-source`, `data-match`).
- Tóm tắt: khi có dòng **sẽ log** của các **ngày đang chọn** mang `possible_duplicate` (`k > 0`): thêm một dòng `worklog-log-duplicate-summary` (`data-count = k`), tính lại ở web khi bỏ/chọn ngày như các số khác. `k = 0` → không có dòng này (câu tóm tắt 096 giữ nguyên).
- `duplicateCheck = "unavailable"` → một câu `worklog-log-duplicate-unavailable` trong thân hộp (không phải Notice lỗi, hộp vẫn `ready`).
- Nút "Log N dòng lên Jira": **không đổi** (N gồm cả dòng có cảnh báo trùng; không thêm bước xác nhận).
- Câu chờ ở `checking`: Câu hỏi 4.

### D-6. Copy đề xuất (designer chốt)
| Chỗ | Copy |
|---|---|
| Nhãn cảnh báo `possible_duplicate` | Có thể trùng worklog đã có |
| Dòng chi tiết | "Đã có trên Jira: {HH:mm} · {giờ} · {nguồn}" (+ " · cùng description" khi `match` có `description`); nguồn `tool` "tool đã log", `jira` "log ngoài tool". Giờ qua `formatWorklogDuration` |
| Tóm tắt (`k > 0`) | {k} dòng có thể trùng worklog đã có trên Jira: xem lại trước khi log. |
| Không kiểm được | Không kiểm được log trùng lúc này: xem khối "Đã log trên Jira" của từng ngày trước khi log. |
| Đang kiểm (Câu hỏi 4) | Đang kiểm nháp, ticket và worklog đã có trên Jira… Có thể mất tới 1 phút. |

### D-7. Yêu cầu cho designer (không phải thiết kế)
Vị trí dòng chi tiết dưới hàng nhãn của dòng nháp 096 (thụt theo cột ticket), câu tóm tắt dưới dòng phụ của `worklog-log-summary`, câu "không kiểm được" (màu, icon, chỗ đặt: gợi ý ngay dưới tóm tắt). Dòng có cả `outside_rules` và `possible_duplicate`. Hẹp 720px, theme tối. Không primitive, không token mới. Có thể làm nhẹ ngay trên canvas 096 (thêm một artboard "Duplicate").

## Acceptance criteria
Nhân vật, dữ liệu, đồng hồ, bộ rule như 096 (đồng hồ `2026-12-11T03:00:00Z` = 10:00 thứ Sáu 11/12/2026 VN; mai PAT `pat-mai-…`, `myself` key `mai.k`; bộ rule "Sao Mai" kiểu B, ticket mặc định `SM-1`, "họp" → `SM-2`, mẫu `sao-mai/{tên}#{số}`; nháp đặt qua `PUT /drafts/:date`). Mỗi AC tự đặt worklog Jira của mai bằng `setJiraWorklogs` (tác giả mai trừ khi ghi khác; `khac.k` là người Jira khác).

```gherkin
Scenario: AC-1 Trùng theo ticket + ngày + giờ gần bằng: cảnh báo, không chặn
  Given Jira của mai có: SM-1 worklog "30001" của mai 11/12 09:00 1h 30m; SM-1 worklog "30002" của khac.k 11/12 14:00 1h;
        SM-2 worklog "30003" của mai 10/12 10:00 1h
  And nháp 11/12: (1) SM-1 · 90 phút · "Sửa form đăng nhập sao-mai/web#12"; (2) SM-1 · 60 phút · "Review sao-mai/web#13";
      (3) SM-2 · 60 phút · "Họp daily"; (4) SM-1 · 75 phút · "Sửa CSS sao-mai/web#14"
  When mai mở hộp từ "Log ngày này lên Jira"
  Then hộp ở ready; dòng 1 và dòng 4 có đúng một cảnh báo "possible_duplicate" ("Có thể trùng worklog đã có"), mỗi dòng một chi tiết
       worklog "30001" "Đã có trên Jira: 09:00 · 1h 30m · log ngoài tool" (data-source "jira", data-match "duration")
  And dòng 2 (lệch 30 phút), dòng 3 (khác ngày) không có cảnh báo; worklog "30002" của người khác không gây cảnh báo cho dòng nào
  And tóm tắt vẫn "Sẽ log 4 dòng · 4h 45m", có thêm "2 dòng có thể trùng worklog đã có trên Jira: xem lại trước khi log." (data-count 2)
  And preview gọi listWorklogs đúng 1 lần, response có duplicateCheck "checked", không chứa địa chỉ Jira, tác giả hay key Jira của ai
  When mai bấm "Log 4 dòng lên Jira"
  Then Jira giả nhận đúng 4 lần ghi, cả 4 dòng "Đã log" (cảnh báo không chặn, POST /log-batch không đổi)

Scenario: AC-2 Trùng description với worklog do tool đã log, dù giờ khác
  Given nháp 11/12 một dòng SM-1 · 90 phút · "Sửa form sao-mai/web#12" và mai đã log dòng này qua hộp (worklog "700001")
  And mai lưu nháp 11/12 mới: (1) SM-1 · 30 phút · "  sửa FORM   Sao-Mai/web#12 "; (2) SM-1 · 30 phút · "Viết test sao-mai/web#15"
  When mai mở lại hộp
  Then dòng 1 có cảnh báo "possible_duplicate" với chi tiết worklog "700001" "Đã có trên Jira: 09:00 · 1h 30m · tool đã log · cùng description"
       (data-source "tool", data-match "description")
  And dòng 2 không có cảnh báo (lệch 60 phút, description khác)
  And response preview không chứa nguyên văn comment đã gửi "Sửa form sao-mai/web#12" (comment chỉ dùng để so, không ra HTTP)

Scenario: AC-3 Không đọc được worklog đã có: không chặn, nói rõ; 401 thì cần nhập lại
  Given SM-1 có trên Jira giả của mai (setJiraIssues) và listWorklogs của mai trả 500
  And nháp 11/12 một dòng SM-1 · 90 phút · "Sửa form sao-mai/web#12"
  When mai mở hộp
  Then hộp ở ready, có câu "Không kiểm được log trùng lúc này…", không dòng nào có "possible_duplicate", nút "Log 1 dòng lên Jira" bật
  And bấm nút thì dòng được log
  Given listWorklogs của mai trả 401 và mai lưu lại nháp 11/12 một dòng SM-1 · 30 phút · "Viết test sao-mai/web#15"
  When mai mở hộp
  Then hộp ở error với Notice cần nhập lại (link Kết nối Jira); GET kết nối trả needs_reentry lý do jira_rejected; không thêm lần ghi Jira nào

Scenario: AC-4 Sau lô "không rõ đã ghi chưa", mở lại hộp thấy cảnh báo trùng
  Given nháp 11/12: (1) SM-1 · 60 phút · "a sao-mai/web#1"; (2) SM-1 · 30 phút · "b sao-mai/web#2"
  And Jira giả ghi dòng 1 thành công, lần ghi thứ hai unreachable timeout
  When mai log từ hộp
  Then dòng 1 "Đã log", dòng 2 "Không rõ đã ghi chưa" và ở lại nháp (096)
  Given Jira của mai thật ra đã có worklog "40002" của mai trên SM-1 11/12 10:00 30m (đặt bằng setJiraWorklogs)
  When mai đóng hộp và mở lại từ bảng ngày
  Then dòng 2 có cảnh báo "possible_duplicate", chi tiết "Đã có trên Jira: 10:00 · 30m · log ngoài tool"; nút "Log 1 dòng lên Jira" vẫn bật
```

```gherkin
Scenario: AC-5 Domain: luật trùng (unit)
  Then duplicatesOf: biên 15 phút trùng, 16 phút không; ticket không phân biệt hoa thường; khác ngày VN (gồm worklog 23:30 và 00:30 VN
       quanh nửa đêm) không trùng; durationMinutes null chỉ xét description; description chỉ xét khi id có trong bản ghi tool, chuẩn hoá
       NFC/trim/khoảng trắng/hoa thường, rỗng không khớp; source tool/jira; match đủ hai khi thoả cả hai; tối đa 3 mục, sắp startedAt rồi id;
       dòng không ticket → rỗng; một worklog khớp nhiều dòng; cảnh báo possible_duplicate đứng sau outside_rules, ticket_from_ai_outside

Scenario: AC-6 Use case PreviewLogBatch (unit, port giả)
  Then khoảng đọc = ngày nhỏ nhất..lớn nhất của dòng có ticket (dòng không ticket không mở rộng khoảng); không dòng có ticket → không gọi range,
       duplicateCheck checked; đọc ticket lỗi / too_many_tickets / chưa kết nối → không gọi range; range unauthorized → needs_reentry;
       lỗi khác hoặc ngoại lệ → 200, duplicateCheck unavailable, blocks/warnings 096 nguyên vẹn; commentsOf chỉ nhận id của worklog cùng
       ticket + ngày với một dòng; DTO không có issueUrl, tác giả, comment; LogDraftBatch không đọc worklog và không bị possible_duplicate chặn

Scenario: AC-7 Lưu trữ, kiến trúc, web (unit)
  Then SqliteLoggedWorklogRepository.commentsOf chỉ trả id của chính người đó; L17: preview-log-batch.ts đọc worklog chỉ qua
       readMyWorklogs.range(, không gọi .listWorklogs(; test HTTP preview có duplicates/duplicateCheck; web parse từ chối source/match/
       duplicateCheck lạ; selectionView đếm k theo dòng sẽ log của ngày đang chọn; copy chi tiết theo source/match và formatWorklogDuration
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-4 | e2e | `e2e/specs/097-duplicate-warning.spec.ts` |
| AC-5 | unit | `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/duplicate-check.test.ts`, bổ sung `log-check.test.ts` (thứ tự `LOG_WARNINGS`) |
| AC-6 | unit | bổ sung `apps/app/src/tools/worklog-assistant/contexts/worklog/application/preview-log-batch.test.ts`, `log-draft-batch.test.ts` |
| AC-7 | unit | bổ sung `sqlite-logged-worklog-repository.test.ts`, `apps/app/src/architecture.test.ts` (L17), `http/worklog-assistant-api.test.ts`; `apps/app/web/src/tools/worklog-assistant/features/chat/log-batch-logic.test.ts` (và test parse của `api.ts` nếu có) |

## Harness
**Không thêm endpoint hay helper.** Dùng sẵn có (090/096, `e2e/support/harness.ts`):
- `setJiraWorklogs({ token, issues: [{ key, summary?, worklogs: [{ id, author: { key, name }, started, timeSpentSeconds }] }] })`: đặt worklog đã có (cả của người khác); dạng lỗi `{ token, status: 500 | 401 }` cho AC-3. Lưu ý cho e2e-writer: lệnh này **thay** toàn bộ dữ liệu worklog của token (kể cả worklog tool vừa ghi), và khi đặt dạng lỗi thì ticket chỉ "tồn tại" với `readIssue` nếu đặt thêm `setJiraIssues`.
- `setJiraIssues`, `setJiraWrites` (AC-4: `steps: [{ ok: true }, { unreachable: "timeout" }]`), `jiraWrites()`, `jiraWorklogWrites()`, `jiraWorklogReads()` (AC-1: preview +1), `jiraIssueReads()`.
- Worklog do tool ghi (AC-2) tự xuất hiện trong `listWorklogs` của token (fake 096), id `"700001"` sau `/reset`.

## Đường cắt (giữ S)
| Cắt | Thay bằng | Ghi chú |
|---|---|---|
| So description với worklog do tool log (D-1 tiêu chí `description`, D-3 `commentsOf`) | Chỉ ticket + ngày + giờ | Bỏ AC-2; ca uncertain (AC-4) vẫn được bắt |
| Dòng chi tiết worklog đã có | Chỉ nhãn cảnh báo | Người dùng xem khối Đã log của bảng ngày |
| Câu đếm trong tóm tắt | Chỉ nhãn trên dòng | |
| Toàn bộ 097 (roadmap) | Khối "Đã log trên Jira" sẵn có của bảng ngày | |

## Ngoài phạm vi
- Đọc comment worklog từ Jira (đổi `JiraGateway`, ADR-0044); so khớp mờ description.
- Trùng giữa hai dòng **trong cùng nháp**; cảnh báo trùng trong bảng nháp hay bảng trong chat (ngoài hộp xác nhận).
- Chặn hay hỏi xác nhận thêm khi có dòng trùng; kiểm trùng lại trong `POST /log-batch`.
- Đánh dấu bền "không rõ đã ghi chưa" (vẫn là đường cắt của 096); sửa/xoá worklog (sau MVP).
- Số đo/log mới cho cảnh báo trùng (Câu hỏi 6).

## Tác động domain
- Thuật ngữ mới (→ `ubiquitous-language.md`): **Cảnh báo log trùng** (`duplicatesOf`, cảnh báo `possible_duplicate`, nguồn `tool` | `jira`, tiêu chí `duration` | `description`, `duplicateCheck`).
- Aggregate / invariant: cảnh báo trùng không bao giờ chặn dòng hay đổi lô; chỉ so với worklog của chính người dùng; comment của bản ghi đã log chỉ dùng để so, không ra HTTP; preview vẫn không chứa địa chỉ Jira. Không event. **Sửa bởi 113** (`docs/features/113-worklog-description/spec.md`): comment trong bản ghi đã log (DB) vẫn không route nào đọc và preview vẫn không có comment/description; description lấy từ Jira của worklog của chính mình nay ra HTTP ở `GET /worklogs` và bảng worklog đã log của câu hỏi 101. Luật trùng không đổi (worklog log tay vẫn chỉ so ticket + ngày + giờ).
- Port mới hoặc đổi: `LoggedWorklogRepository.commentsOf` (application Worklog). `PreviewLogBatch` phụ thuộc thêm `ReadMyWorklogs.range`. `JiraGateway` **không đổi**.
- ADR cần viết: không (không đổi cổng Jira, không quyết định khó đảo ngược).

## UI (nếu có)
Canvas: https://claude.ai/artifact/Gj1oEKEpTWskBYdtSBpPyi ("097 Cảnh báo log trùng", design system GH Issue Translator, cùng `bt.css` với canvas 096 https://claude.ai/artifact/Gm4BcvbKq2svuf85DvrqaY + mục "097" ở cuối; 4 artboard: Main (AC-1) · Variants (AC-2, hai tiêu chí, Ngoài bộ rule + trùng, tối đa 3 mục, dòng bị chặn) · Unavailable (đang kiểm + AC-3) · Narrow720Dark). Chỉ thêm vào hộp 096 (`LogBatchDialog.tsx` + `LogBatchDialog.module.css`, copy ở `chat-copy.ts` mục `logBatch`, logic ở `log-batch-logic.ts`). Không primitive mới, không token mới: `StatusBadge warning`, `IconWarn`, `t-meta`. Giờ qua `formatWorklogDuration` (`timeSpentSeconds` → phút).

### UI-1. Dòng nháp có cảnh báo trùng (`ready` và `logging`)
- **Nhãn:** `possible_duplicate` là một `StatusBadge warning` (`worklog-log-warning`, `data-code="possible_duplicate"`) trong hàng nhãn 096 (`.codes`, thụt theo cột ticket), đứng **sau** mọi nhãn chặn và sau `outside_rules` / `ticket_from_ai_outside` (đúng thứ tự `warnings` server trả). Dòng chỉ có cảnh báo trùng vẫn có hàng nhãn (một nhãn); dòng sẽ log không cảnh báo vẫn không có hàng nhãn.
- **Dòng chi tiết:** ngay dưới hàng nhãn, một `ul` (CSS `.dups`: `list-style: none`, `margin: 0`, `padding-left: calc(88px + var(--space-2))` như `.codes`, gap 2px dọc), mỗi mục `duplicates` một `li` `t-meta`, màu `--ink-muted`, `font-variant-numeric: tabular-nums`, `overflow-wrap: anywhere` (không ellipsis: câu ngắn, ở 720px vẫn vừa một dòng). Thứ tự = thứ tự server (`startedAt` rồi `id`), tối đa 3. Không link (preview không có địa chỉ Jira; link worklog ở khối "Đã log trên Jira" của bảng ngày).
- **Dòng bị chặn** cũng có nhãn + chi tiết (Câu hỏi 5) nhưng không vào câu đếm của tóm tắt.
- **720px:** `padding-left: calc(80px + var(--space-2))` như `.codes`. **Theme tối:** chỉ token.
- `logging`: dòng giữ nguyên nhãn + chi tiết như `ready` (hộp 096 vẫn render dòng ở `logging`). `done`: không có cảnh báo trùng (`LogLineResultDto` không đổi).

### UI-2. Tóm tắt (`worklog-log-summary`)
- Thêm tối đa **một** dòng phụ thứ hai trong khối tóm tắt (sau dòng "bị chặn / không có dòng bị chặn"), cùng dáng dòng phụ 096 (`t-meta`, flex, `IconWarn` 14px + chữ, màu `--status-warning`):
  - `k > 0` (dòng **sẽ log** của **ngày đang chọn** mang `possible_duplicate`): `worklog-log-duplicate-summary`, `data-count = k`. Tính lại ở web khi bỏ/chọn ngày. `k = 0` → không render.
  - `duplicateCheck = "unavailable"`: `worklog-log-duplicate-unavailable`. Không phụ thuộc ngày đang chọn; hiện cả khi N = 0. Hai dòng này không bao giờ cùng có (unavailable → không có cảnh báo trùng).
- Đặt **trong** khối tóm tắt (không phải dưới khối) để `aria-describedby` của hộp (trỏ khối tóm tắt) đọc kèm; e2e 096 so tóm tắt bằng `toContainText` nên không vỡ. Không `role="alert"`/`status` (hộp vẫn `ready`, không phải lỗi).
- Câu chính "Sẽ log N dòng · {giờ}" và nút "Log N dòng lên Jira" **không đổi** (N gồm cả dòng có cảnh báo trùng).

### UI-3. Đang kiểm (`checking`)
- Chỉ đổi chữ của `worklog-log-checking` (dáng, icon, `role="status"`, `aria-busy` giữ như 096).

### UI-4. Copy (nguyên văn)
| Chỗ | Copy |
|---|---|
| Nhãn `possible_duplicate` | Có thể trùng worklog đã có |
| Dòng chi tiết | `Đã có trên Jira: {HH:mm} · {giờ} · {nguồn}` + ` · cùng description` khi `match` có `description`; nguồn `tool` "tool đã log", `jira` "log ngoài tool"; `{HH:mm}` = `startTime` nguyên văn; `{giờ}` = `formatWorklogDuration(timeSpentSeconds / 60)` ("1h 30m", "30m", "2h") |
| Câu đếm (`k > 0`) | {k} dòng có thể trùng worklog đã có trên Jira: xem lại trước khi log. |
| Không kiểm được | Không kiểm được log trùng lúc này: xem khối "Đã log trên Jira" của từng ngày trước khi log. |
| Đang kiểm (thay câu 096) | Đang kiểm nháp, ticket và worklog đã có trên Jira… Có thể mất tới 1 phút. |

Ví dụ (canvas): "Đã có trên Jira: 09:00 · 1h 30m · log ngoài tool" · "Đã có trên Jira: 09:00 · 1h 30m · tool đã log · cùng description" · "Đã có trên Jira: 09:00 · 2h · tool đã log · cùng description" (`match` đủ hai) · "2 dòng có thể trùng worklog đã có trên Jira: xem lại trước khi log."

### UI-5. `data-testid` và thuộc tính
- `worklog-log-warning` `data-code="possible_duplicate"` (testid 096, mã mới).
- `worklog-log-duplicate` (trên `li`, bên trong `worklog-log-line`): `data-worklog-id`, `data-source` (`tool` | `jira`), `data-match` = các tiêu chí nối bằng một dấu cách theo thứ tự server (`"duration"`, `"description"`, `"duration description"`).
- `worklog-log-duplicate-summary` (`data-count`), `worklog-log-duplicate-unavailable`: bên trong `worklog-log-summary`.
- `worklog-log-checking`: giữ testid, đổi chữ. Mọi testid 095/096/101 giữ.
- a11y: trạng thái luôn có chữ (nhãn + câu), không chỉ màu; dòng chi tiết là danh sách thật (`ul`/`li`) trong `li` của dòng nháp, đọc sau nhãn; câu đếm / không kiểm được nằm trong vùng `aria-describedby` của hộp; icon `aria-hidden`. Tương phản (WCAG, giá trị token): `--status-warning` trên `--status-warning-bg` sáng 6.3 / tối 7.9 (nhãn); `--status-warning` trên `--surface-1` sáng 6.6 / tối 10.0 (dòng phụ); `--ink-muted` trên `--bg` sáng 6.6 / tối 7.8 (dòng chi tiết).

### UI-6. Làm rõ so với AC (designer đề xuất, chờ GATE 2)
1. Câu đếm và câu "không kiểm được" đặt **trong** khối tóm tắt (dòng phụ thứ hai) thay vì "ngay dưới tóm tắt" (D-7 gợi ý), để `aria-describedby` đọc kèm. Không đổi API.
2. Câu "không kiểm được" màu `--status-warning` + `IconWarn` (không phải Notice, không `role`), vì người dùng cần tự kiểm tay. Không đổi API.
3. `data-match` là chuỗi tiêu chí nối bằng dấu cách theo thứ tự `duration`, `description` (AC-1 "duration", AC-2 "description"; đủ hai = "duration description"). Không đổi API.
4. Dòng chi tiết dùng `startTime` server trả nguyên văn, không tự tính từ `startedAt` (preview không trả `startedAt`). Không đổi API.
5. Câu "không kiểm được" hiện theo `duplicateCheck`, không theo ngày đang chọn (kể cả N = 0); câu đếm theo dòng sẽ log của ngày đang chọn (D-5). Không đổi API.
6. `logging` giữ nhãn + chi tiết trên dòng; `done` (kết quả) không hiện cảnh báo trùng. Không đổi API.
7. Copy "không kiểm được" giữ ngoặc kép thẳng quanh "Đã log trên Jira" như D-6 (câu 096 khác viết không ngoặc). Không đổi API.

Thêm ngoài AC: không. Token thiếu: không. Không tự kiểm được: hình render thật (chỉ rà nguồn, chiều cao ước).

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất**.
- [ ] 1. **Luật trùng:** **mặc định cùng ticket + cùng ngày VN + worklog của chính mình, và (giờ lệch ≤ 15 phút HOẶC description bằng nhau sau chuẩn hoá với worklog do tool log).** Phương án chặt hơn: chỉ giờ **bằng đúng** (ít báo động giả hơn, bỏ lỡ ca log tay làm tròn giờ).
- [ ] 2. **Description của worklog log tay:** **mặc định không so** (090 không đọc comment; đọc thêm = đổi `JiraGateway`, kéo nội dung công ty về server). Phương án: story sau thêm đọc comment (ADR-0044 bổ sung).
- [ ] 3. **Đọc worklog lỗi:** **mặc định không chặn, hiện "Không kiểm được log trùng lúc này", vẫn log được; riêng 401 → cần nhập lại PAT** như mọi lần đọc bằng PAT. Phương án: lỗi đọc thì chặn cả hộp (an toàn hơn, nhưng Jira chập chờn là không log được).
- [ ] 4. **Thời gian mở hộp:** **mặc định đọc worklog sau khi đọc ticket (tuần tự, tối đa ~1 phút) và đổi câu chờ thành "Đang kiểm nháp, ticket và worklog đã có trên Jira… Có thể mất tới 1 phút."** (câu cũ không bị e2e khoá). Phương án: đọc song song với đọc ticket, giữ "30 giây" (hai luồng request cùng lúc tới Jira).
- [ ] 5. **Dòng bị chặn có được xét trùng không:** **mặc định có (hiện nhãn trên dòng), nhưng câu đếm trong tóm tắt chỉ đếm dòng sẽ log của ngày đang chọn.**
- [ ] 6. **Đo cảnh báo trùng:** **mặc định không thêm trường log hay số đo.** Phương án: thêm `dup=<n>` vào dòng `[jira] ISSUE_CHECK` để cổng dùng thật 2 đếm số lần cảnh báo (đổi mẫu dòng log L17, chỉ unit).

## Kế hoạch implement
(Mỗi bước một commit; một lượt implementer.)
1. **Domain** `domain/duplicate-check.ts` (`duplicatesOf`, `normalizeDescription`, hằng 15 phút / 3 mục), `LOG_WARNINGS` thêm `possible_duplicate`. Test AC-5.
2. **Lưu trữ** `LoggedWorklogRepository.commentsOf` + `SqliteLoggedWorklogRepository`. Test AC-7 (phần lưu trữ).
3. **Application** `PreviewLogBatch` thêm phụ thuộc `myWorklogs` (`ReadMyWorklogs.range`) và `logged.commentsOf`, D-2, DTO D-4; composition root nối; L17 (`readMyWorklogs.range(` trong `preview-log-batch.ts`, không `.listWorklogs(`). Test AC-6, AC-7 (kiến trúc, HTTP).
4. **Web** `api.ts` (parse), `log-batch-logic.ts` (`selectionView` thêm `duplicateCount`, view dòng chi tiết), `LogBatchDialog.tsx` + CSS, `chat-copy.ts` (D-6, theo mục UI sau design). Test AC-7 (web).
5. **Docs** hướng dẫn tool (đoạn hộp xác nhận + bảng màn hình: testid mới), `worklog.md`, UL (nếu bước phân tích chưa ghi đủ), roadmap đánh dấu 097.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 7 AC (4 e2e + 3 unit), Cần UI có (nhỏ, ghép component hộp 096), 6 câu hỏi mở có mặc định. Không đổi `JiraGateway`, không migration, không harness mới; preview đọc worklog qua `ReadMyWorklogs.range`, so description chỉ với worklog tool đã log. Đã đọc e2e 096/095: không xung đột khoá. UL, `worklog.md` |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 6 câu hỏi mở (lệch thời lượng tới 15 phút hoặc cùng description chuẩn hoá; không so comment của log tay; lỗi đọc Jira không chặn, hiện thông báo, 401 thì nhập lại PAT; câu chờ đổi sang "1 phút"; kiểm cả dòng bị chặn; không thêm trường log). Nhận các đường cắt. |
| 2 Design | 2026-12-12 | Designer: canvas https://claude.ai/artifact/Gj1oEKEpTWskBYdtSBpPyi (4 artboard: Main · Variants · Unavailable · Narrow720Dark), mục UI điền (nhãn + dòng chi tiết thụt theo cột ticket, câu đếm và câu không kiểm được trong khối tóm tắt, câu chờ 1 phút; testid theo D-5, `data-match` nối bằng dấu cách). 7 điểm làm rõ, không thêm ngoài AC, không token/primitive mới. Không đổi API |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 7 điểm làm rõ. |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/097-duplicate-warning.spec.ts`, 4 test (AC-1…AC-4; còn lại là unit); không đổi harness, không đổi spec đã khoá. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer, một lượt: server (domain `duplicate-check.ts` `duplicatesOf`/`normalizeDescription`/`withDuplicateWarning`, `LOG_WARNINGS` thêm `possible_duplicate`; `LoggedWorklogRepository.commentsOf` + SQLite; `PreviewLogBatch` phụ thuộc `myWorklogs` (`ReadMyWorklogs.range`) + `logged`, DTO `duplicates`/`duplicateCheck`, composition root; L17) + web (`api.ts` parse, `log-batch-logic.ts` `duplicateView`/`selectionView.duplicates`/`duplicateUnavailable`, `LogBatchDialog` nhãn + `ul.dups` + hai dòng phụ trong tóm tắt, copy UI-4, câu chờ 1 phút) + docs (hướng dẫn tool, vận hành, worklog.md, UL). `pnpm typecheck`, `pnpm test` (5560), `pnpm e2e:lock:check`, build web xanh; e2e 097 chưa chạy (không có trình duyệt). Lệch nhỏ: `range` từ chối khoảng (ngày rời nhau quá 31 ngày; `batchDatesOf` chỉ giới hạn số ngày) → `unavailable` như mọi lỗi khác; `commentsOf` ném lỗi cũng → `unavailable`; ADR-0044 không đổi (spec: không ADR) |
| 5 Verify | 2026-12-12 | Local: typecheck, 5560 unit test, `e2e:lock:check` (49 file), build đều qua. CI cb9d3d8 (job verify, gồm e2e) xanh, 493 e2e passed |
| 6 Review | 2026-12-12 | reviewer: APPROVE, nhận hai chỗ lệch (khoảng ngày bị từ chối hoặc `commentsOf` lỗi → `unavailable`). Đã sửa ở c5e15d4: chỉ phần đọc (Jira, SQLite) rơi về `unavailable`, lỗi trong luật trùng nổi lên; D-2 sửa nhận xét về khoảng ngày |
