# 096 — Kiểm, xác nhận, log hàng loạt

- Trạng thái: done
- Tool: worklog-assistant
- Context: **Worklog** (`tools/worklog-assistant/contexts/worklog`: kiểm dòng nháp, lô log, ghi Jira, bản ghi đã log; **một migration mới**). Đọc bộ rule đang dùng qua port sẵn có `ActiveRuleSetReader` (095). Cổng Jira (`JiraGateway`, port dùng chung trong tool) thêm **hai** phương thức: đọc một ticket và ghi một worklog (ADR-0044 "Bổ sung 096", Proposed). Không đổi Logging Rules, Kho bí mật AI, `packages/*`
- Cần UI: **có**: nút "Log lên Jira" trên bảng ngày của trang chat, **hộp xác nhận** (tóm tắt + dòng bị chặn), kết quả theo dòng; "Log đi" trong chat mở cùng hộp. Mục UI để trống chờ designer (yêu cầu ở D-13, D-14)

> **Nguồn:** `docs/product/tools/worklog-assistant/roadmap.md` dòng 096 (M2, cỡ M, phụ thuộc 095), dòng 086 (GZ4 múi giờ của `started`, GZ10 giả mạo tác giả, deep link: **chưa làm**, không làm được từ môi trường này), "Không nên cắt" (liên kết định danh + kiểm lại trước mỗi lô; hộp xác nhận + lưu worklog id; kiểm khớp mẫu tham chiếu), "Đường cắt" (deep link → link issue), Checklist nghiệm thu MVP. `vision.md` mục 3 (G2, G3), 4 (Log), 6 (GZ4, GZ10), R10 (một hộp cho cả lô). Spec 089 (`JiraCredentials`, `reportIdentity`, `reportUnauthorized`), 090 (`ReadMyWorklogs`, ngày VN của `started`), 093 D-3 (ngữ nghĩa khớp mẫu tham chiếu, code khớp viết ở 096), 094 (bộ đang dùng), 095 (nháp theo ngày có phiên bản, `aiOrigin`, `log_request`, bảng ngày), 101 (không chạm 096). ADR-0044, ADR-0045, ADR-0046.

## User story
Là một người dùng được cấp Worklog Assistant, tôi muốn xem một hộp tóm tắt (số dòng, giờ theo ngày, ticket) của các dòng nháp sắp log, thấy ngay dòng nào bị chặn và vì sao, rồi bấm một lần để log hàng loạt lên Jira bằng PAT của chính mình, để xong log work cả ngày trong vài phút mà không có dòng nào sai ngày, sai tác giả, thiếu tham chiếu, và dòng lỗi vẫn còn trong nháp để sửa rồi log lại.

## Hiện trạng (dữ kiện, đọc repo 2026-12-12, nhánh `claude/code-run-oxqlbq`, HEAD `55d36a0`)
- **Cổng Jira** (`tools/worklog-assistant/shared/ports/jira-gateway.port.ts`): `checkServer`, `whoAmI` (`GET …/rest/api/2/myself`, Bearer PAT), `listWorklogs` (search + `issue/{key}/worklog`). **Chưa có** phương thức đọc một ticket hay ghi worklog. Adapter `HttpJiraGateway` (`redirect: "manual"`, không retry, timeout, giới hạn thân, kết quả union có mã); fake `FakeJiraGateway` theo token (bảng `myself`, dữ liệu worklog từng token), contract chung fake + adapter thật.
- **PAT**: `JiraCredentials.forUser(userId)` → `{ baseUrl, token, link { jiraKey, jiraName, linkedAt }, patRef }` hoặc `jira_url_not_set | not_connected | needs_reentry`; `reportUnauthorized(credential)`; `reportIdentity(credential, identity)` → `same` (làm mới tên) | `changed` (đánh dấu `identity_changed`). Lối duy nhất tới PAT (L17).
- **Nháp** (095): `DraftEntry { id, date, logTicket | null, workRef | null, durationMinutes | null, description, ticketSource, aiOrigin | null }`; `DraftDay.version` theo (người, ngày); `DraftRepository`, `SqliteDraftRepository`; `SaveDraftDay` (`baseVersion`, 409 `version_conflict`); `SendChatMessage` có khoá một lượt mỗi người trong bộ nhớ, kiểm lại phiên bản trước khi áp (`draft_changed`). `log_request` hiện câu cố định "Bước kiểm và log lên Jira chưa có ở bản này: nháp vẫn được giữ." (`FIXED_AI_REPLIES`, `domain/draft-ai-output.ts`).
- **Bộ rule** (093/094): `DraftRuleSet { ruleSetId, version, rows[{ project, kind A|B, defaultLogTicket, workTypeTickets, signals { jiraPrefixes, repos, keywords }, referencePatterns (1–10, dạng chuẩn `{số}`/`{tên}`) }], instruction }` qua `ActiveRuleSetReader.current(userId)`. `parseReferencePattern` (kiểm cú pháp) ở `contexts/logging-rules/domain/reference-pattern.ts`; **chưa có** code khớp mẫu với description (093 D-3 chốt ngữ nghĩa, giao cho 096). Worklog không import Logging Rules (L17).
- **Đọc worklog** (090): ngày của worklog = ngày VN của `started` (offset bắt buộc, `parseJiraDateTime`); tác giả so `author.key`, dự phòng `author.name`. `jiraBrowseUrlOf(baseUrl, key)` dựng link issue.
- **Lời nhắc** (092): `ShortDayTracker` giữ bản đếm ngày thiếu trong bộ nhớ 30 phút; trang ngày/lịch vá bản đếm sau mỗi lần đọc thành công.
- **Migration cuối:** `0025-worklog-draft-chat.sql`.
- **e2e đã khoá phải xanh, không re-lock:** 088–095, 101, 068, 073. **Xung đột đã xác nhận:** `e2e/specs/095-chat-draft-by-day.spec.ts` AC-4 so **nguyên văn** câu cố định của `log_request` ("Bước kiểm và log lên Jira chưa có ở bản này: nháp vẫn được giữ.", hằng `FIXED.log_request`) và sau tin "log đi" còn kiểm bảng nháp, số lần gọi AI. Vì vậy đổi câu này cần user đồng ý re-lock một dòng của 095; và hộp xác nhận tự mở sau `log_request` không được làm hỏng các kiểm tra còn lại của 095 AC-4 (Câu hỏi 6).
- **086 chưa làm**, không làm được ở đây: chưa biết Jira công ty xử lý `started` có offset `+0700` thế nào (GZ4), có bỏ qua `author` gửi kèm không (GZ10), có deep link tới worklog không, ghi vào ticket đã đóng trả mã gì. User sẽ thử thứ Hai bằng cách log **một ngày nhỏ trước** (mục "Cần kiểm chứng trên Jira thật").
- **Tài liệu Jira** (đọc 2026-12-12; trang tham chiếu REST chính thức của Jira Server/DC không tải được bằng công cụ tự động, nên các điểm dưới là **chưa xác nhận bằng tài liệu chính thức**, xếp vào "Cần kiểm chứng"):
  - Nguồn Atlassian (issue tracker công khai, JRASERVER-63577, trạng thái "Gathering Interest"): Jira Server **chưa** cho thêm/sửa worklog qua REST mà không gửi thông báo. Nghĩa là watcher của ticket có thể nhận email mỗi worklog (tuỳ notification scheme).
  - Cộng đồng (community.atlassian.com, không phải tài liệu chính thức): thân ví dụ có `"started": "2017-03-14T10:35:37.095+0000"` (offset không dấu `:`); `adjustEstimate`/`newEstimate` là **query param**, đưa vào thân bị 400 `Unrecognized field`; lỗi 400 có dạng `{ "errorMessages": [...], "errors": { ... } }`. Các luồng này gắn nhãn Cloud hoặc không rõ bản, nên chỉ là gợi ý.
  - Theo hiểu biết chung (không có nguồn đọc được hôm nay): `POST /rest/api/2/issue/{key}/worklog` trả 201 kèm worklog vừa tạo (`id`, `started`, `author`, `timeSpentSeconds`); query `adjustEstimate` = `new | leave | manual | auto` (mặc định `auto`); 403 khi không có quyền log; 404 khi ticket không tồn tại hoặc không xem được. **Không dựa vào** điều nào ở đây mà không có đường lùi an toàn.

## Phản biện story (analyst)
1. **Không mâu thuẫn vision, không trùng.** Đúng dòng 096; ranh giới: 097 cảnh báo trùng (096 không so worklog đã có), 099 dùng cặp (nháp AI → đã log) mà 096 lưu, sửa/xoá worklog sau MVP (dùng worklog id 096 lưu).
2. **Thứ tự roadmap bị đảo có chủ ý:** roadmap dời 086 (ghi thử) tới **trước** 096; 086 chưa làm. Theo lời user ("vận hành thật rồi sửa sau"), 096 làm trên API chuẩn và **mọi giả định 086 lẽ ra kiểm được** ghi vào "Cần kiểm chứng" với mặc định an toàn: luôn gửi `started` có offset `+0700` tường minh, giờ bắt đầu nằm giữa ngày (D-6, an toàn với lệch ±7 giờ), **không bao giờ gửi `author`**, **đọc lại ngay trên response của chính lần ghi** (ngày VN của `started` và tác giả, không tốn request thêm), link issue thay deep link. Rủi ro còn lại: GZ10 chỉ được kiểm nửa (tool không gửi `author` nên không thể giả mạo qua tool; "Jira có bỏ qua `author` không" không còn quan trọng với tool, vẫn thuộc 086).
3. **Quá to nếu làm đủ chữ.** Dòng roadmap gồm: bốn loại kiểm, hộp xác nhận, ghi tuần tự, kết quả theo dòng, giữ dòng lỗi, link + worklog id, lưu cặp riêng tư, hai số đo, kiểm định danh, chống bấm hai lần, chống lô dở. Thêm hai endpoint Jira mới + fake + contract. Sát trần M. Cắt phần trình bày/tiện ích (mục "Đường cắt"): tin tổng kết lô trong chat, đánh dấu bền "không rõ đã log chưa", kiểm quyền log trước bằng `mypermissions`, deep link, giờ đã log trong hộp, màn số đo, chọn từng dòng. Kế hoạch implement chia ba lượt như 095.
4. **"Tham chiếu khớp mẫu" áp cho mọi dòng sẽ chặn dòng họp** (dự án kiểu B log họp vào ticket họp, không có issue GHES nào để tham chiếu). Dòng roadmap viết "không khớp → chặn dòng" không có ngoại lệ. Mặc định đề xuất: **miễn** kiểm tham chiếu cho dòng log vào **ticket theo loại việc** của dự án; dự án kiểu A thì **chính ticket log** khớp mẫu cũng tính là có tham chiếu (Câu hỏi 1). Không tự quyết thay user: chờ GATE 1.
5. **Kiểm "có quyền" trước khi ghi chưa chắc làm được:** `GET issue` chỉ cho biết ticket tồn tại và xem được; quyền log ("Work On Issues") cần `mypermissions` (tham số và tên quyền theo phiên bản Jira: chưa kiểm). Mặc định: kiểm tồn tại/xem được lúc mở hộp; **quyền log do chính lần ghi trả** (403 → dòng lỗi "không có quyền log", các dòng khác vẫn ghi). Mỗi dòng là một worklog độc lập nên không có lô "hỏng một nửa" khó gỡ (Câu hỏi 3).
6. **Ghi Jira không hoàn tác được trong tool và POST không idempotent.** Biện pháp: hộp xác nhận một lần cho cả lô; khoá một lô mỗi người; lô mang phiên bản các ngày người dùng đã xem trong hộp (lệch → không ghi gì); mỗi dòng ghi xong được chốt ngay trong DB (xoá khỏi nháp + bản ghi đã log) trước khi ghi dòng sau; lỗi mạng sau khi đã gửi (`timeout`, `network`) → dòng "không rõ đã log chưa", **dừng lô**, dòng vẫn ở nháp, bảng đọc lại "Đã log trên Jira" để người dùng tự thấy trước khi log lại (cảnh báo trùng tự động là 097).
7. **Thông báo email** (JRASERVER-63577): mỗi worklog có thể gửi email cho watcher; tool không tắt được qua REST trên Server. Ghi vào "Cần kiểm chứng", không chặn.
8. **Rủi ro lộ dữ liệu:** description đi lên Jira công ty (đích dự kiến). Câu lỗi Jira (có thể chứa tên ticket, trạng thái) chỉ trả cho chính người dùng trong response, không vào log, không lưu. Log `[worklog] LOG_BATCH` và `[jira] WORKLOG_WRITE` chỉ mã/số đếm.

## Quyết định thiết kế (đề xuất, chờ GATE 1)

### D-1. Phạm vi trong context
Code mới trong `contexts/worklog/{domain,application,infrastructure}`, route trong `http/worklog-assistant-api.ts`, web trong `features/chat` (bảng ngày + hộp xác nhận). Hai phương thức mới của `JiraGateway` (port dùng chung, ADR-0044). Worklog **không** import Logging Rules, Kho bí mật AI, `@app/ai-core` (L17 giữ nguyên). Không event; chủ đề đẩy 052 `worklog-assistant.reminder` vẫn phát sau route `self` 2xx như mọi route của tool.

### D-2. Khớp mẫu tham chiếu (domain `domain/reference-match.ts`, thuần)
- `referenceMatches(pattern, text): boolean` theo **đúng ngữ nghĩa 093 D-3**: có một đoạn con của `text` khớp mẫu; ký tự cố định so không phân biệt hoa thường (so sau NFC); `{số}` ăn **trọn** dãy `0-9` dài 1–18, `{tên}` ăn **trọn** dãy `A-Za-z0-9._-` dài 1–100 (ký tự ngay sau đoạn khớp không thuộc lớp của chỗ trống cuối nếu mẫu kết thúc bằng chỗ trống); mẫu bắt đầu bằng chữ/số thì ký tự ngay trước đoạn khớp không được là chữ/số. Không dùng regex dựng từ chuỗi người dùng (tránh ReDoS): so tuần tự từng vị trí bắt đầu, mỗi chỗ trống tham lam trọn lớp. Mẫu đã ở dạng chuẩn (bộ rule đã kiểm khi lưu); mẫu sai dạng lỡ có trong bản chụp → không khớp.
- Ví dụ khoá bằng unit: `ABC-{số}` khớp trong `"(ABC-12) sửa"`, không khớp trong `"XABC-12"`, khớp trọn `"ABC-123"`; `sao-mai/{tên}#{số}` khớp `"Sửa form sao-mai/web#12"` và `"SAO-MAI/Web#12"`, không khớp `"sao-mai/web#"`, `"sao-mai/#12"`.

### D-3. Dự án của một dòng (domain `domain/log-check.ts`, thuần)
- `projectsOfLine(logTicket, ruleSet)` → danh sách dự án ứng viên, theo thứ tự bộ rule:
  1. ticket bằng `defaultLogTicket` hoặc một `workTypeTickets.ticket` của dự án → dự án đó (ghi rõ là ticket theo loại việc hay mặc định);
  2. không khớp ở bước 1: tiền tố khoá ticket (phần trước `-`) nằm trong `signals.jiraPrefixes` của dự án **kiểu A** → dự án đó.
- Không ứng viên nào (hoặc chưa có bộ rule) → dòng "ngoài bộ rule": **không kiểm tham chiếu**, chỉ cảnh báo `outside_rules` (vision: "ticket ngoài bảng bị đánh dấu", không chặn).
- Nhiều ứng viên: dòng qua kiểm tham chiếu nếu qua với **một** ứng viên ("khớp một là đủ").

### D-4. Kiểm một dòng (domain `domain/log-check.ts`, thuần, `checkDraftLine`)
Mỗi dòng nhận danh sách **lỗi chặn** (theo thứ tự cố định) và **cảnh báo**; dòng có ít nhất một lỗi chặn không được log, ở lại nháp.

| Mã | Loại | Điều kiện |
|---|---|---|
| `future_date` | chặn | ngày của dòng > hôm nay giờ VN (nháp vốn không cho, kiểm lại vì đồng hồ có thể lùi) |
| `ticket_missing` | chặn | `logTicket = null` |
| `duration_missing` | chặn | `durationMinutes = null` |
| `description_missing` | chặn | description rỗng sau trim |
| `reference_missing` | chặn | dòng có dự án (D-3) và không ứng viên nào qua: description không chứa đoạn khớp một mẫu của dự án; **trừ** (Câu hỏi 1) dòng log vào ticket theo loại việc của dự án đó, và dự án kiểu A khi chính `logTicket` khớp một mẫu của dự án |
| `ticket_not_found` | chặn | lúc xem trước, Jira trả 404 cho `GET issue` (không tồn tại hoặc không xem được; Jira không phân biệt) |
| `ticket_forbidden` | chặn | lúc xem trước, Jira trả 403 cho `GET issue` |
| `outside_rules` | cảnh báo | không có dự án (D-3) |
| `ticket_from_ai_outside` | cảnh báo | `ticketSource = outside` (095: ticket không trong bộ rule và người dùng không gõ) |

- `workRef` **không** gửi lên Jira và **không** kiểm (Câu hỏi 2): Jira chỉ nhận description làm comment, nên kiểm tham chiếu trên description.
- Một lô tối đa **30** dòng loggable (`MAX_BATCH_LINES`); tối đa **30** ticket khác nhau mỗi lần xem trước (`MAX_PREVIEW_TICKETS`, vượt → `422 too_many_tickets`, không đọc Jira).

### D-5. Tóm tắt hộp xác nhận (domain `domain/log-batch.ts`, thuần, `batchSummaryOf`)
- Đầu vào: các ngày người dùng chọn + kết quả kiểm từng dòng. Ra: `loggableLines`, `blockedLines`, theo ngày `{ date, version, loggableMinutes, loggableLines, blockedLines }` (tăng dần theo ngày), theo ticket `{ ticket, lines, minutes, summary | null }` (summary từ `GET issue`, sắp theo phút giảm dần rồi theo khoá), `overLimit` (loggable > 30). Mọi số do code tính.
- **Không** gồm giờ đã log trên Jira (Đường cắt: cần một lần đọc range; bảng ngày đã hiện "Đã log" của ngày đang xem).

### D-6. Worklog gửi lên Jira (domain `domain/log-batch.ts`, thuần, `worklogRequestOf`)
- Thân JSON **đúng ba khoá** `{ comment, started, timeSpentSeconds }`: `comment` = description (nguyên văn sau chuẩn hoá của 095); `timeSpentSeconds` = `durationMinutes × 60`; **không bao giờ** có `author`, `updateAuthor`, `visibility`, `id`. Không query param (Câu hỏi 4: `adjustEstimate` để mặc định của Jira).
- `started` = ngày của dòng + giờ bắt đầu theo giờ VN, định dạng `YYYY-MM-DDTHH:mm:ss.SSS+0700` (offset tường minh, không `:`). Giờ bắt đầu: dòng đầu tiên của mỗi ngày trong lô lúc **09:00**, dòng sau bắt đầu ở cuối dòng trước (theo thứ tự dòng trong nháp), **kẹp tối đa 16:00** (dòng vượt thì bắt đầu đúng 16:00). Lý do: mọi giờ trong [09:00, 16:00] VN vẫn cùng ngày lịch nếu Jira hiểu sai offset ±7 giờ (GZ4 chưa đo). Các lô khác nhau của cùng ngày đều bắt đầu lại từ 09:00 (worklog trùng giờ bắt đầu được Jira chấp nhận: **Cần kiểm chứng**).
- Đọc lại từ response của lần ghi (`verifyLogged`): ngày VN của `started` Jira trả **bằng** ngày của dòng, và tác giả (`author.key`, dự phòng `name`) **bằng** liên kết định danh. Lệch → dòng vẫn là "đã log" (Jira đã tạo) nhưng gắn cảnh báo `check_day` / `check_author` ("Kiểm tra lại trên Jira"), đếm `verify=` trong log. Không tốn request thêm.

### D-7. Cổng Jira: hai phương thức mới (port + adapter + fake + contract, ADR-0044 "Bổ sung 096")
- `readIssue(baseUrl, token, key, opts)` → `GET <baseUrl>/rest/api/2/issue/<KEY>?fields=summary` (khoá đã qua `isJiraIssueKey`, mã hoá đường dẫn). Kết quả: `ok { key, summary | null }` / `not_found` (404) / `forbidden` (403) / `unauthorized` (401) / `redirect` / `http { status }` / `not_jira` / `unreachable { reason }`. Thân ≤ 64 KiB, timeout 10 giây, cùng rào của `whoAmI` (Bearer, `redirect: "manual"`, `credentials: "omit"`, không retry).
- `addWorklog(baseUrl, token, key, request, opts)` → `POST <baseUrl>/rest/api/2/issue/<KEY>/worklog`, `Content-Type: application/json`, thân đúng ba khoá của D-6 (adapter tự dựng từ kiểu `WorklogWriteRequest`, không nhận object tuỳ ý). Kết quả:
  - `created { worklog: { id, startedAt (ISO UTC), author { key | null, name | null }, timeSpentSeconds } }` (2xx, thân qua `jiraWorklogOf` sẵn có, không cần `issueKey` trong thân);
  - `rejected { status: 400, messages }` (thông điệp Jira đã làm sạch: lấy `errorMessages[]` + giá trị chuỗi của `errors{}`, bỏ ký tự điều khiển, gộp khoảng trắng, mỗi câu ≤ 200 ký tự, tối đa 3 câu; không HTML, không thân thô);
  - `forbidden { messages }` (403), `not_found` (404), `unauthorized` (401), `redirect`, `http { status, messages }` (4xx/5xx khác), `not_jira` (2xx mà thân sai dạng: **Jira có thể đã tạo**), `unreachable { reason }`.
  - Thân response ≤ 64 KiB; timeout 10 giây mỗi lần ghi. Không retry trong mọi trường hợp.
- `messages` chỉ đi tới response của chính người dùng; không vào log, không lưu DB.
- **Fake** (mục "Harness"): hai phương thức theo token, ghi lại mọi lần ghi; worklog tạo ra **xuất hiện** trong `listWorklogs` của token đó (để trang ngày và khối "Đã log" thấy).
- **Contract** chạy cho fake và adapter thật (server `node:http`): đường dẫn và query đúng, thân đúng ba khoá, không `author`; 3xx sang origin khác không làm Authorization rời origin; 400 có `errorMessages`/`errors` → `messages` đã làm sạch; 2xx thân hỏng → `not_jira`; quá thân → `not_jira`.

### D-8. Cổng một lô mỗi người (application `LogBatchGate`)
- Đăng ký trong bộ nhớ tiến trình (như khoá lượt chat, đủ cho single-instance ADR-0015): `tryEnter(userId)` / `leave(userId)` / `isRunning(userId)`.
- Trong lúc lô của một người chạy: lô thứ hai → `409 batch_in_progress`; `PUT /drafts/:date` (`SaveDraftDay`) → `409 batch_in_progress`, không ghi; lượt chat (`SendChatMessage`) vẫn gọi AI được nhưng ở bước áp thao tác (trong `UnitOfWork`) thấy cổng đang chạy → `409 batch_in_progress`, không lưu gì (giống `draft_changed`). Xem trước (`GET /log-batch/preview`) không bị chặn.
- Hạn tổng một lô **120 giây** (`LOG_BATCH_DEADLINE_MS`): không bắt đầu lần ghi mới khi phần còn lại của hạn ít hơn một timeout ghi (10 giây, `LOG_BATCH_CALL_TIMEOUT_MS`), vì timeout rút ngắn sau khi Jira đã nhận sẽ biến dòng chắc thành `uncertain`; dòng đó và các dòng sau là `not_attempted`, `stopped: "deadline"`. Cổng luôn được nhả (kể cả ngoại lệ).

### D-9. Use case (application)
**`PreviewLogBatch`** (`GET /log-batch/preview?dates=`):
1. Kiểm `dates` (1–31 ngày khác nhau, mỗi ngày `parseVnDate`, ≤ hôm nay) → `400 invalid_date`.
2. `JiraCredentials.forUser` → `409 jira_url_not_set | not_connected | needs_reentry` (không gọi Jira).
3. Đọc nháp các ngày (dòng + phiên bản), bộ rule đang dùng; kiểm từng dòng bằng code (D-4, chưa có `ticket_*`).
4. Ticket khác nhau của các dòng chưa bị chặn: > 30 → `422 too_many_tickets { max: 30 }`; còn lại `readIssue` **tuần tự** (hạn tổng 30 giây). 404/403 → lỗi chặn của các dòng có ticket đó; 401 → `reportUnauthorized` → `409 needs_reentry`; lỗi khác (redirect, http, not_jira, unreachable) → `422 jira_check_failed { kind[, status][, reason] }` (không trả kết quả một phần).
5. Trả dòng (mọi dòng của các ngày, theo ngày rồi thứ tự nháp) + tóm tắt D-5; ngày không có dòng nháp nào bị bỏ khỏi `days`. Không ghi gì, không gọi `whoAmI`.

**`LogDraftBatch`** (`POST /log-batch`, thân `{ days: [{ date, version }], entryIds }`):
1. Kiểm thân (1–31 ngày khác nhau, ≤ hôm nay; `entryIds` 1–30 số nguyên khác nhau) → `400 invalid_input` / `invalid_date` / `422 too_many_lines { max: 30 }`.
2. `LogBatchGate.tryEnter` → `409 batch_in_progress`.
3. `JiraCredentials.forUser` → `409` như trên.
4. Đọc nháp các ngày: phiên bản ngày nào khác `version` gửi lên → `409 draft_changed { dates }`; `entryId` không thuộc người dùng / không thuộc các ngày đó → `400 invalid_input` (không lộ dòng của người khác). Kiểm lại bằng code (D-4, không đọc Jira): dòng nào bị chặn → `422 lines_blocked { entryIds }`. Không ghi gì.
5. **Kiểm định danh** (bắt buộc, trước mọi lần ghi): `whoAmI`. `ok` cùng `key` → `reportIdentity` (`same`, làm mới tên), tiếp; `ok` khác `key` → `reportIdentity` (`changed`) → `409 needs_reentry { reason: "identity_changed" }`; `unauthorized` → `reportUnauthorized` → `409 needs_reentry`; lỗi khác → `422 identity_check_failed { kind[, status][, reason] }`. Không ghi gì.
6. Ghi **tuần tự** theo thứ tự (ngày tăng dần, thứ tự dòng trong nháp), `started` theo D-6. Mỗi dòng:
   - `created` → trong **một** `UnitOfWork`: xoá dòng khỏi nháp, tăng phiên bản ngày **chỉ ở dòng đầu tiên của ngày đó trong lô** (mỗi lô tăng một lần mỗi ngày, e2e AC-1/AC-3 khoá), thêm bản ghi đã log (D-10); kết quả `logged` (+ cảnh báo đọc lại D-6). Ghi DB lỗi (hoặc bất kỳ bước nào sau `created` ném lỗi, kể cả dòng nháp không còn để xoá) sau khi Jira đã tạo → rollback, kết quả `uncertain` `{ kind: "storage" }` và **dừng lô** (`stopped: "storage"`).
   - `rejected` / `forbidden` / `not_found` / `http` 4xx → `failed { kind, status?, messages? }`, dòng ở lại nháp, **đi tiếp** dòng sau.
   - `unauthorized` → `failed`, `reportUnauthorized`, **dừng** (`stopped: "unauthorized"`).
   - `unreachable` `dns` / `refused` / `tls` → `failed`, **dừng** (`stopped: "unreachable"`) (request chưa tới Jira).
   - `unreachable` `timeout` / `network`, `not_jira`, `redirect`, `http` 5xx → `uncertain` ("Không rõ Jira đã ghi chưa"), dòng ở lại nháp, **dừng** (`stopped: "uncertain"`).
   - Dòng chưa tới lượt khi dừng → `not_attempted`.
7. Nhả cổng; dựng số đo (D-11), một dòng `[worklog] LOG_BATCH`; nếu có ≥ 1 dòng `logged`: đánh dấu bản đếm ngày thiếu của người đó là cũ (`ShortDayTracker.invalidate(userId)`, không tự gọi Jira) để lần hỏi sau làm mới.
8. Trả `200` (kể cả khi mọi dòng lỗi): kết quả theo dòng, `stopped`, phiên bản mới của các ngày.

### D-10. Lưu trữ (migration mới `0026-worklog-log-batch.sql`, bảng `STRICT`)
- `worklog_log_batch (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_user_id, started_at, finished_at, lines, logged, failed, uncertain, not_attempted, stopped TEXT NULL, verify_warnings, ai_lines, kept_ticket, g2_seconds INTEGER NULL)`: chỉ số đếm, không nội dung.
- `worklog_logged_entry (id AUTOINCREMENT, owner_user_id, batch_id REFERENCES worklog_log_batch, draft_entry_id, date, issue_key, jira_worklog_id TEXT, started TEXT /* chuỗi đã gửi */, time_spent_seconds, comment, work_ref, ticket_source, rule_set_id NULL, rule_version NULL, ai_origin TEXT NULL /* JSON AiOrigin của dòng nháp, nguyên văn */, verify TEXT NULL /* "day" | "author" | "day,author" */, logged_at)`, index `(owner_user_id, logged_at)`, `(owner_user_id, jira_worklog_id)`.
- **Cặp (nháp AI → bản đã log)** = `ai_origin` (bản AI đề xuất + câu chat gốc + bộ rule + model) và các cột đã log. **Riêng tư**: không route nào trả bảng này (kể cả admin); chỉ 099 đọc sau. Giữ vô hạn ở 096 (099 chốt giới hạn ~50 ví dụ; bảng này còn là nơi giữ worklog id cho sửa/xoá sau MVP). Xoá tài khoản/gỡ liên kết không xoá.
- Port `LoggedWorklogRepository` (application Worklog: `startBatch`, `recordLogged` (trong cùng `UnitOfWork` với xoá dòng nháp), `finishBatch`), cài `SqliteLoggedWorklogRepository` ở infrastructure Worklog, chỉ composition root dựng. `DraftRepository` thêm thao tác xoá một dòng + tăng phiên bản (hoặc dùng `replace` sẵn có: implementer chọn, có test). `/__test__/reset` làm rỗng hai bảng (`clearAllTables`).

### D-11. Số đo G2/G3 (không nội dung)
- **G3** (vision): trên các dòng `logged` có `aiOrigin`: `ai_lines` = số dòng, `kept_ticket` = số dòng có `logTicket` lúc log **bằng** `aiOrigin.aiEntry.logTicket`.
- **G2**: `g2_seconds` = `finished_at` − thời điểm sớm nhất `aiOrigin.at` trong các dòng `logged` của lô; không dòng AI nào → `null`. **Xấp xỉ** (Câu hỏi 7): `aiOrigin.at` là lượt AI gần nhất tạo/sửa dòng, nên dòng bị AI sửa lại tính từ lần sửa (đánh giá thấp G2 một chút); 095 không giữ thời điểm tin đầu tiên của ngày.
- Dòng log: `[worklog] LOG_BATCH user=<id> lines=<n> logged=<n> failed=<n> uncertain=<n> skipped=<n> stopped=<code|-> verify=<n> aiLines=<n> keptTicket=<n> g2s=<n|-> ms=<n>`; mỗi lần ghi Jira một dòng `[jira] WORKLOG_WRITE by=<id> result=<kind>[ status][ reason] ms=<n>`; xem trước `[jira] ISSUE_CHECK by=<id> tickets=<n> result=<kind> ms=<n>`. **Không** ngày, ticket, description, câu lỗi Jira, worklog id, token, host. L17 khoá mẫu dòng.
- Không có màn số đo ở 096 (Đường cắt); user đọc log hoặc bảng `worklog_log_batch`.

### D-12. HTTP (`/api/worklog-assistant/*`, `createApiRouter`, tool `worklog-assistant`, `Cache-Control: no-store`, người dùng luôn là người của phiên)

| Method + path | Metadata | Vào | Ra |
|---|---|---|---|
| `GET /log-batch/preview` | `read` | `?dates=YYYY-MM-DD[,YYYY-MM-DD…]` bắt buộc (khoá lạ/lặp → `400 invalid_input`) | `200 LogBatchPreviewDto` · `400 invalid_input` / `invalid_date` · `409 jira_url_not_set` / `not_connected` / `needs_reentry` · `422 too_many_tickets { max }` / `{ error: "jira_check_failed", check: JiraCheckDto }` |
| `POST /log-batch` | `self` | strict `{ days: [{ date, version }], entryIds: number[] }` | `200 LogBatchResultDto` · `400 invalid_input` / `invalid_date` · `409 batch_in_progress` / `jira_url_not_set` / `not_connected` / `{ error: "needs_reentry"[, reason] }` / `{ error: "draft_changed", dates }` · `422 too_many_lines { max: 30 }` / `{ error: "lines_blocked", entryIds }` / `{ error: "identity_check_failed", check: JiraCheckDto }` |

```ts
type LogLineCheckDto = { entryId: number; date: string; logTicket: string | null; workRef: string | null; durationMinutes: number | null;
  description: string; ticketSource: "rules" | "user" | "outside" | null; issueSummary: string | null;
  blocks: Array<"future_date" | "ticket_missing" | "duration_missing" | "description_missing" | "reference_missing" | "ticket_not_found" | "ticket_forbidden">;
  warnings: Array<"outside_rules" | "ticket_from_ai_outside"> };
type LogBatchPreviewDto = { today: string; days: Array<{ date: string; version: number; loggableMinutes: number; loggableLines: number; blockedLines: number }>;
  lines: LogLineCheckDto[]; tickets: Array<{ ticket: string; summary: string | null; lines: number; minutes: number }>;
  loggableLines: number; blockedLines: number; maxLines: 30 };
type LogLineResultDto = { entryId: number; date: string; logTicket: string;
  status: "logged" | "failed" | "uncertain" | "not_attempted";
  worklogId?: string; issueUrl?: string;                 // chỉ khi logged: `<địa chỉ Jira>/browse/<KEY>`
  warnings?: Array<"check_day" | "check_author">;        // chỉ khi logged
  error?: { kind: "rejected" | "forbidden" | "not_found" | "unauthorized" | "unreachable" | "redirect" | "http" | "not_jira" | "storage"; status?: number; reason?: string; messages?: string[] } };
// `check` của 422 `jira_check_failed` và `identity_check_failed` (403 của `readIssue`/`whoAmI` → `forbidden`).
type JiraCheckDto = { kind: "redirect" | "not_jira" | "forbidden" } | { kind: "http"; status: number } | { kind: "unreachable"; reason: string };
type LogBatchResultDto = { results: LogLineResultDto[]; stopped: null | "unauthorized" | "unreachable" | "uncertain" | "deadline" | "storage";
  days: Array<{ date: string; version: number }> };
```
- Không response nào chứa token, `jiraKey`/`jiraName`, tác giả worklog, `aiOrigin`, bản ghi đã log ngoài `worklogId`/`issueUrl` của chính lần ghi.
- 095: `PUT /drafts/:date` và `POST /chat/messages` thêm `409 batch_in_progress` (D-8); không đổi hình dạng khác.

### D-13. Web (`features/chat`)
- **Bảng ngày**: nút **"Log ngày này lên Jira"** (`worklog-board-log`) ở khối Nháp; vô hiệu khi nháp ngày đó không có dòng, bảng đang có thay đổi chưa lưu (câu nhắc như chat), đang chờ lượt chat. Bấm → mở hộp với `dates = [ngày đang xem]`.
- **"Log đi" trong chat**: khi response `POST /chat/messages` có tin AI `kind = log_request`, web mở hộp với `dates` = 31 ngày tới hôm nay (hôm nay của server, như bảng ngày); preview bỏ khỏi `days` và `lines` các ngày không có dòng nháp nào, nên hộp chỉ hiện **ngày có nháp**. Mở lại trang không tự mở hộp (chỉ khi vừa nhận tin). Câu cố định của `log_request`: Câu hỏi 6.
- **Hộp xác nhận** (`Dialog`): đang kiểm (`GET /log-batch/preview`) → tóm tắt: số dòng sẽ log, giờ theo ngày (mỗi ngày một ô chọn, mặc định chọn hết; bỏ chọn thì tóm tắt tính lại ở web từ dữ liệu preview, không gọi lại server), danh sách ticket (khoá + summary + số dòng + giờ), dòng bị chặn kèm lý do (copy theo mã), cảnh báo "Ngoài bộ rule"; câu "Ghi lên Jira không hoàn tác được trong tool. Jira có thể gửi email cho người theo dõi ticket."; nút chính **"Log N dòng lên Jira"** (vô hiệu khi N = 0 hoặc N > 30 kèm câu "Tối đa 30 dòng mỗi lần: bỏ chọn bớt ngày."), "Huỷ". Lỗi preview (409/422) → Notice trong hộp (chưa kết nối / cần nhập lại → link Kết nối Jira; `jira_check_failed` → câu theo `kind` + "Thử lại").
- **Chống bấm hai lần (web)**: bấm nút chính → khoá nút ngay, hiện "Đang log lên Jira…" (`aria-busy`), không đóng hộp được tới khi có response; server vẫn là chốt chặn (D-8).
- **Kết quả** (cùng hộp): mỗi dòng một hàng: "Đã log" + link "Mở trên Jira" (`issueUrl`, tab mới) + "Worklog #<id>"; cảnh báo đọc lại "Kiểm tra lại trên Jira: ngày / tác giả khác dự kiến"; "Lỗi" + câu lỗi (copy theo `kind`, kèm `messages` Jira đã làm sạch dạng chữ thuần); "Không rõ đã ghi chưa" (+ câu "Xem khối Đã log trên Jira trước khi log lại dòng này"); "Chưa log" (`not_attempted`). Dòng tổng "Đã log X/N dòng". Nút "Đóng".
- Sau response 200 (hoặc `draft_changed`): làm mới nháp các ngày (`invalidate drafts`), đọc lại khối "Đã log trên Jira" của ngày đang xem **một lần** (refetch), invalidate query nhắc. `draft_changed` → Notice "Nháp vừa đổi ở nơi khác: kiểm lại" + tự gọi lại preview. `needs_reentry` → Notice + link Kết nối Jira. `batch_in_progress` → câu "Một lô log khác của bạn đang chạy (có thể ở tab khác)." (cả ở bảng nháp khi lưu và ở chat khi gửi).

### D-14. Yêu cầu cho designer (không phải thiết kế)
- Hộp xác nhận đọc lướt được trong vài giây (R10): tóm tắt trước, chi tiết dòng sau; dòng bị chặn nổi rõ nhưng không làm hộp dài vô hạn (gọn theo ngày). Trạng thái: đang kiểm, sẵn sàng, không có gì để log, quá 30 dòng, lỗi preview, đang log, kết quả (toàn bộ thành công / có lỗi / có "không rõ" / bị dừng), `draft_changed`, `needs_reentry`. Hẹp 720px, theme tối. Testid tối thiểu: `worklog-board-log`, `worklog-log-dialog[data-state]`, `worklog-log-day[data-date][data-selected]`, `worklog-log-ticket`, `worklog-log-line[data-entry-id][data-blocked]`, `worklog-log-block[data-code]`, `worklog-log-warning[data-code]`, `worklog-log-confirm`, `worklog-log-cancel`, `worklog-log-notice[data-error]`, `worklog-log-result[data-entry-id][data-status]`, `worklog-log-result-link`, `worklog-log-result-id`, `worklog-log-result-error[data-kind]`, `worklog-log-result-warning[data-code]`, `worklog-log-summary` (`data-loggable`, `data-blocked`).

## Acceptance criteria
Nhân vật, dữ liệu (như 095): admin; member "mai" (cấp worklog-assistant), "an" (cấp), "khach" (không cấp). Đồng hồ server `2026-12-11T03:00:00Z` (10:00 thứ Sáu 11/12/2026 giờ VN). Jira: mai kết nối PAT `pat-mai-…` với `myself` key `mai.k`; `setJiraWorklogs` cho mai: ticket `SM-1` (summary "Sao Mai dev"), `SM-2` ("Sao Mai họp"), `SM-7` (một worklog 2h của mai ngày 11/12). Bộ rule của mai (phiên bản 1): dự án "Sao Mai" kiểu B, ticket mặc định `SM-1`, loại việc "họp" → `SM-2`, mẫu tham chiếu `sao-mai/{tên}#{số}`. Nháp đặt qua `PUT /api/worklog-assistant/drafts/:date` (095). `D11` = nháp ngày 11/12 phiên bản 1: dòng 1 `SM-1` · 90 phút · "Sửa form đăng nhập sao-mai/web#12"; dòng 2 `SM-2` · 60 phút · "Họp daily".

```gherkin
Scenario: AC-1 Log một ngày từ bảng ngày: hộp tóm tắt, ghi đúng, kết quả theo dòng
  Given mai có D11
  When mai mở /worklog-assistant/chat?date=2026-12-11 và bấm "Log ngày này lên Jira"
  Then hộp xác nhận hiện: 2 dòng sẽ log, ngày 11/12 2h 30m, ticket SM-1 "Sao Mai dev" 1 dòng 1h 30m và SM-2 "Sao Mai họp" 1 dòng 1h, không dòng bị chặn
  And chưa có lần ghi nào tới Jira giả; jira issueReads = 2; myselfCalls không tăng
  When mai bấm "Log 2 dòng lên Jira"
  Then mỗi dòng có trạng thái "Đã log", link "Mở trên Jira" tới …/browse/SM-1 và …/browse/SM-2, "Worklog #<id>" đúng id Jira giả trả
  And Jira giả ghi đúng 2 lần, theo thứ tự: SM-1 { started "2026-12-11T09:00:00.000+0700", timeSpentSeconds 5400, comment "Sửa form đăng nhập sao-mai/web#12" }, SM-2 { started "2026-12-11T10:30:00.000+0700", timeSpentSeconds 3600, comment "Họp daily" }; mỗi thân đúng ba khoá, không có "author"; cả hai bằng PAT của mai
  And myselfCalls tăng đúng 1, trước lần ghi đầu
  When mai đóng hộp
  Then bảng Nháp ngày 11/12 trống; khối "Đã log trên Jira" có SM-7 2h, SM-1 1h 30m, SM-2 1h; tổng ngày 4h 30m
  And GET /drafts?date=2026-12-11 trả version 2, entries []
  And trang /worklog-assistant/day?date=2026-12-11 hiện tổng 4h 30m

Scenario: AC-2 Kiểm bằng code chặn dòng; chỉ dòng hợp lệ được log
  Given nháp ngày 11/12 của mai có: (1) SM-1 60 phút "Sửa form sao-mai/web#12"; (2) SM-1 30 phút "Sửa form" (không tham chiếu); (3) SM-1 không giờ "sao-mai/web#13"; (4) không ticket 30 phút "Review"; (5) SM-2 30 phút "Họp khách" (ticket theo loại việc: miễn tham chiếu); (6) QQ-5 45 phút "Việc ngoài" (ngoài bộ rule, có trên Jira giả); (7) SM-404 15 phút "sao-mai/web#14" (Jira giả trả 404)
  When mai mở hộp xác nhận cho ngày 11/12
  Then dòng 2 bị chặn "reference_missing", dòng 3 "duration_missing", dòng 4 "ticket_missing", dòng 7 "ticket_not_found"; dòng 6 có cảnh báo "outside_rules" nhưng không bị chặn
  And tóm tắt: 3 dòng sẽ log (1, 5, 6), 4 dòng bị chặn, ngày 11/12 2h 15m; nút "Log 3 dòng lên Jira"
  When mai xác nhận
  Then Jira giả ghi đúng 3 lần (SM-1, SM-2, QQ-5); bảng Nháp còn đúng dòng 2, 3, 4, 7, nội dung không đổi
  Given nháp ngày 11/12 chỉ còn các dòng bị chặn
  Then nút xác nhận vô hiệu; POST /log-batch với entryId của dòng 2 trả 422 lines_blocked; Jira giả không có lần ghi mới

Scenario: AC-3 Lỗi Jira theo dòng: dòng lỗi ở lại nháp, sửa rồi log lại
  Given mai có nháp 11/12: (1) SM-1 60 phút "a sao-mai/web#1"; (2) SM-1 30 phút "b sao-mai/web#2"; (3) SM-2 30 phút "Họp"
  And Jira giả: lần ghi thứ hai trả 400 { errorMessages: ["Ticket đang ở kỳ đã khoá"] }, ghi vào SM-2 trả 403
  When mai mở hộp và xác nhận
  Then dòng 1 "Đã log"; dòng 2 "Lỗi" kèm câu lỗi và chữ "Ticket đang ở kỳ đã khoá" (chữ thuần); dòng 3 "Lỗi" với câu không có quyền log; "Đã log 1/3 dòng"
  And bảng Nháp còn dòng 2 và 3; GET /drafts version tăng đúng 1
  Given Jira giả cho mọi lần ghi thành công
  When mai mở lại hộp và xác nhận
  Then Jira giả chỉ ghi thêm 2 lần (dòng 2 và 3), dòng 1 không bị ghi lại; nháp trống

Scenario: AC-4 Mất kết nối giữa lô: dừng, không rõ đã ghi chưa, không ghi tiếp
  Given mai có nháp 11/12 ba dòng hợp lệ
  And Jira giả: lần ghi thứ hai unreachable "timeout"
  When mai xác nhận
  Then dòng 1 "Đã log"; dòng 2 "Không rõ đã ghi chưa" kèm câu nhắc xem khối Đã log trước khi log lại; dòng 3 "Chưa log"
  And Jira giả nhận đúng 2 lần ghi (không có lần thứ ba); bảng Nháp còn dòng 2 và 3; khối Đã log được đọc lại một lần

Scenario: AC-5 Kiểm lại định danh trước mỗi lô
  Given mai có D11; hộp xác nhận đang mở (preview xong)
  When Jira giả đổi myself của PAT mai thành key "khac.k" và mai xác nhận
  Then hộp hiện Notice cần nhập lại token + link tới trang Kết nối Jira; Jira giả không có lần ghi nào
  And GET /api/worklog-assistant/connection trả trạng thái needs_reentry; nháp ngày 11/12 không đổi (version 1)
  Given (reset dữ liệu như trên) Jira giả trả 401 cho myself của PAT mai
  Then POST /log-batch trả 409 needs_reentry, không lần ghi nào
  Given Jira giả myself unreachable "refused"
  Then POST /log-batch trả 422 identity_check_failed, không lần ghi nào, kết nối vẫn connected

Scenario: AC-6 Chống bấm hai lần và lô dựa trên nháp cũ
  Given mai có D11 và mở hộp xác nhận
  When mai bấm nút xác nhận hai lần liên tiếp
  Then Jira giả ghi đúng 2 lần; kết quả hiện một lần
  Given mai có D11 phiên bản 1; mở hộp ở tab A; tab B sửa dòng 2 thành 45 phút và Lưu nháp (phiên bản 2)
  When tab A xác nhận
  Then tab A hiện Notice nháp vừa đổi và hộp kiểm lại (tóm tắt mới 2h 15m); Jira giả không có lần ghi nào
  And POST /log-batch với days [{ date: 2026-12-11, version: 1 }] trả 409 draft_changed { dates: ["2026-12-11"] }
  And gửi lại POST /log-batch đúng thân của một lô vừa thành công trả 409 draft_changed, không ghi gì

Scenario: AC-7 "Log đi" trong chat mở hộp cho các ngày có nháp; bỏ chọn ngày để log một ngày
  Given mai có D11 và nháp ngày 10/12 một dòng SM-1 30 phút "c sao-mai/web#3"; harness AI = [log_request]
  When mai gửi "log đi" trong chat
  Then hộp xác nhận mở với hai ngày 10/12 (30m) và 11/12 (2h 30m), cả hai được chọn; tin AI là câu cố định của code (không chữ AI), không bảng trong chat; nháp không đổi
  When mai bỏ chọn ngày 11/12 rồi xác nhận
  Then tóm tắt trước khi xác nhận là 1 dòng, 30m; Jira giả ghi đúng 1 lần (SM-1, started "2026-12-10T09:00:00.000+0700"); nháp 11/12 giữ nguyên version 1
  When mai tải lại trang chat
  Then hộp không tự mở

Scenario: AC-8 Đọc lại response của lần ghi: lệch ngày hoặc tác giả thì cảnh báo
  Given mai có D11
  And Jira giả trả worklog vừa tạo cho SM-1 với started lệch sang "2026-12-10T23:30:00.000+0700", cho SM-2 với author key "khac.k"
  When mai xác nhận
  Then cả hai dòng "Đã log" (có link, worklog id) và mỗi dòng có cảnh báo "Kiểm tra lại trên Jira" (data-code "check_day" cho dòng 1, "check_author" cho dòng 2)
  And nháp ngày 11/12 trống (Jira đã tạo, không log lại)

Scenario: AC-9 Điều kiện trước: chưa kết nối, cần nhập lại, chưa có bộ rule, bảng bẩn
  Given an có nháp 11/12 một dòng AB-1 60 phút "Việc A", chưa kết nối Jira, chưa có bộ rule
  When an bấm "Log ngày này lên Jira"
  Then hộp hiện Notice chưa kết nối + link "Mở trang Kết nối Jira", không nút xác nhận; GET /log-batch/preview trả 409 not_connected; jira issueReads không tăng
  Given an kết nối Jira (AB-1 có trên Jira giả của an)
  Then hộp hiện dòng AB-1 với cảnh báo "outside_rules", không bị chặn (không có bộ rule thì không kiểm tham chiếu); xác nhận ghi đúng 1 lần bằng PAT của an
  Given mai có D11 và sửa ô Giờ dòng 1 mà chưa lưu
  Then "Log ngày này lên Jira" vô hiệu kèm câu nhắc lưu hoặc huỷ; nháp ngày 12/12 (tương lai) không mở được (GET /log-batch/preview?dates=2026-12-12 trả 400 invalid_date)

Scenario: AC-10 Quyền và riêng tư
  Given mai có D11 (entryId 1, 2); an đã kết nối Jira
  When an gọi POST /log-batch { days: [{ date: "2026-12-11", version: 0 }], entryIds: [1] }
  Then 400 invalid_input (an không có nháp ngày 11/12 nên phiên bản 0 khớp; entryId 1 không phải của an); Jira giả không có lần ghi nào, myselfCalls không tăng; nháp của mai không đổi
  And khach gọi GET /log-batch/preview và POST /log-batch nhận 403
  And mọi response của hai route không chứa PAT, key/name Jira, tác giả worklog, chữ "aiOrigin", base URL AI; địa chỉ Jira chỉ có trong issueUrl dạng …/browse/<KEY>
```

```gherkin
Scenario: AC-11 Domain: khớp mẫu, dự án của dòng, kiểm dòng, tóm tắt, worklog gửi đi (unit)
  Then referenceMatches đúng 093 D-3: không phân biệt hoa thường, chỗ trống ăn trọn lớp, chặn đầu chữ/số, `.`/`?`/`*` là ký tự thường, {số} ≤ 18 chữ số và {tên} ≤ 100 ký tự, mẫu dài trên chuỗi dài không chậm bất thường (không regex từ chuỗi người dùng)
  And projectsOfLine: ticket mặc định / theo loại việc → dự án (đánh dấu loại việc); tiền tố trong jiraPrefixes chỉ với dự án kiểu A; không bộ rule hoặc không khớp → không dự án; nhiều ứng viên → qua nếu qua một
  And checkDraftLine: thứ tự mã chặn cố định; miễn tham chiếu cho ticket theo loại việc; kiểu A chính ticket khớp mẫu thì qua; ngoài bộ rule chỉ cảnh báo; ticketSource outside thêm cảnh báo; workRef không ảnh hưởng
  And batchSummaryOf: giờ theo ngày chỉ cộng dòng loggable, ticket sắp theo phút giảm dần rồi khoá, overLimit khi > 30
  And worklogRequestOf: đúng ba khoá; started 09:00 + cộng dồn trong ngày theo thứ tự nháp, kẹp 16:00; định dạng "…T09:00:00.000+0700"; mỗi ngày bắt đầu lại 09:00; timeSpentSeconds = phút × 60
  And verifyLogged: ngày VN của started trả về khác ngày dòng → check_day; author.key khác (dự phòng name) → check_author
  And sanitize thông điệp Jira: lấy errorMessages + giá trị errors, bỏ ký tự điều khiển, ≤ 200 ký tự mỗi câu, tối đa 3 câu
  And số đo: ai_lines, kept_ticket (so với aiOrigin.aiEntry.logTicket), g2_seconds (null khi không dòng AI)

Scenario: AC-12 Use case PreviewLogBatch và LogDraftBatch (unit, port giả)
  Then preview: kiểm ngày; 409 khi chưa kết nối (không gọi Jira); readIssue tuần tự chỉ cho ticket của dòng chưa bị chặn, mỗi ticket một lần; 404/403 thành mã chặn; 401 → reportUnauthorized + needs_reentry; lỗi khác → jira_check_failed (không kết quả một phần); > 30 ticket → too_many_tickets không gọi Jira; không gọi whoAmI, không ghi gì
  And log: cổng một lô mỗi người (lô thứ hai batch_in_progress, người khác không bị chặn, cổng nhả cả khi ngoại lệ); SaveDraftDay và bước áp của SendChatMessage trả batch_in_progress khi cổng chạy
  And phiên bản lệch → draft_changed không gọi Jira; entryId lạ → invalid_input; dòng bị chặn → lines_blocked; whoAmI trước lần ghi đầu, đúng một lần mỗi lô; khác key → reportIdentity changed + needs_reentry; 401 → reportUnauthorized
  And ghi tuần tự; created → xoá dòng + tăng phiên bản + bản ghi đã log trong một UnitOfWork; rejected/forbidden/not_found/http 4xx → failed đi tiếp; unauthorized, dns/refused/tls → failed dừng; timeout/network/not_jira/redirect/5xx → uncertain dừng; còn lại not_attempted; hạn 120 giây → deadline; lỗi DB sau created → uncertain + storage
  And bản ghi đã log giữ aiOrigin nguyên văn, worklog id, started đã gửi, verify; lô ghi số đếm; ShortDayTracker.invalidate chỉ khi có ≥ 1 dòng logged
  And đúng một dòng [worklog] LOG_BATCH mỗi lô và một [jira] WORKLOG_WRITE mỗi lần ghi, không chứa ngày, ticket, description, câu lỗi Jira, worklog id, token

Scenario: AC-13 Cổng Jira: readIssue, addWorklog (unit + contract)
  Then contract chạy cho FakeJiraGateway và HttpJiraGateway (server node:http): readIssue gửi GET /rest/api/2/issue/<KEY>?fields=summary với Bearer PAT; 200/404/403/401/3xx/5xx/thân hỏng/thân quá 64 KiB → đúng kết quả
  And addWorklog gửi POST /rest/api/2/issue/<KEY>/worklog, Content-Type application/json, thân đúng ba khoá comment/started/timeSpentSeconds, không query, không author; 201 thân hợp lệ → created (id, startedAt ISO UTC, author, timeSpentSeconds); 400 errorMessages/errors → rejected với messages đã làm sạch; 403, 404, 401, 3xx (không theo, Authorization không rời origin), 5xx, 2xx thân hỏng → not_jira, timeout → unreachable timeout
  And kết quả không mang token, URL, host, thân thô; không retry (server đếm đúng một request mỗi lần gọi)
  And fake: worklog tạo bằng addWorklog xuất hiện trong listWorklogs của cùng token (tác giả = myself của token); ghi lại mọi lần ghi (khoá ticket, thân, danh tính token) cho harness

Scenario: AC-14 Lưu trữ, HTTP, kiến trúc, harness (unit)
  Then migration 0026 chạy trên schema 0025: hai bảng mới, schemaVersion tăng 1, không sửa migration cũ; ai_origin JSON hỏng → StorageError corrupt; /__test__/reset làm rỗng hai bảng
  And api-route.test.ts: GET /log-batch/preview { access: "read" }, POST /log-batch { access: "self" }; tool worklog-assistant; no-store; thân strict; query lạ → invalid_input
  And L17 mở rộng: `.addWorklog(` chỉ trong application `log-draft-batch.ts`, `.readIssue(` chỉ trong `preview-log-batch.ts` (và 093b sau này), cả hai với PAT qua JiraCredentials.forUser; LoggedWorklogRepository chỉ khai ở application Worklog, chỉ Sqlite cài; worklog không import logging-rules, @app/ai-core, contexts/ gốc
  And harness: route /__test__/worklog-assistant/jira/issues, /jira/writes (POST kịch bản, GET bản ghi) đúng hợp đồng mục "Harness"; GET /jira có thêm issueReads, worklogWrites; /reset xoá kịch bản và bản ghi

Scenario: AC-15 Logic web (unit)
  Then tóm tắt hộp tính lại đúng khi bỏ/chọn ngày (dòng, giờ theo ngày, ticket); nút xác nhận vô hiệu khi 0 dòng hoặc > 30, khi đang log; copy đúng cho mọi mã chặn, cảnh báo, lỗi preview, lỗi lô, trạng thái kết quả; messages Jira hiện chữ thuần
  And "Log ngày này lên Jira" vô hiệu khi nháp trống, bảng bẩn, đang chờ lượt chat; tin log_request vừa nhận mở hộp, tin cũ khi tải lại thì không
  And sau kết quả: invalidate nháp các ngày, refetch Đã log của ngày đang xem đúng một lần, invalidate query nhắc
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1 … AC-10 | e2e | `e2e/specs/096-log-batch.spec.ts` (tạo ở bước 3; mục "Harness") |
| AC-11 | unit | `reference-match.test.ts`, `log-check.test.ts`, `log-batch.test.ts` dưới `apps/app/src/tools/worklog-assistant/contexts/worklog/domain/` |
| AC-12 | unit | `preview-log-batch.test.ts`, `log-draft-batch.test.ts`, `log-batch-gate.test.ts`, bổ sung `save-draft-day.test.ts`, `send-chat-message.test.ts`, `short-day-tracker.test.ts` dưới `.../worklog/application/` |
| AC-13 | unit | `shared/ports/testing/jira-gateway.contract.ts` (+ ca mới), `http-jira-gateway.test.ts`, `fake-jira-gateway.test.ts` |
| AC-14 | unit | `sqlite-logged-worklog-repository.test.ts`, test migration có sẵn, `apps/app/src/server/api-route.test.ts`, `apps/app/src/architecture.test.ts`, `.../http/worklog-assistant-api.test.ts`, `tools/worklog-assistant/test-harness/routes.test.ts` |
| AC-15 | unit | `features/chat/log-batch-logic.test.ts` (và test logic sẵn có) dưới `apps/app/web/src/tools/worklog-assistant/` |
| 088–095, 101, 068, 073 | e2e đã khoá | phải xanh; **ngoại lệ đề xuất:** re-lock một hằng câu `log_request` của 095 AC-4 nếu user đồng ý (Câu hỏi 6) |

Tổng: 15 AC (10 e2e + 5 unit).

> Ghi chú cho e2e-writer: nháp đặt bằng `PUT /drafts/:date` (095) để `entryId` tất định sau `/reset`. "Bấm hai lần" (AC-6) dùng `dblclick` hoặc hai `click` liền; chốt bằng số lần ghi của Jira giả. AC-6 hai tab như 095 AC-8. AC-7 dùng `setWorklogAi` với đầu ra `{ kind: "log_request", message: "x", operations: [], question: null }`. Thứ tự và nội dung lần ghi đọc qua helper bản ghi lần ghi (mục "Harness"), không qua UI.

## Harness (nhánh fake, thêm tối thiểu)
`FakeJiraGateway` (`tools/worklog-assistant/test-harness/fake-jira-gateway.ts`) và route `/__test__/worklog-assistant/*` (`routes.ts`) thêm, cập nhật `docs/architecture/testing-harness.md`:
1. **Tập ticket theo token**: ticket "tồn tại" với token = ticket có trong dữ liệu `setJiraWorklogs` của token đó **hoặc** đặt qua route mới `POST /__test__/worklog-assistant/jira/issues` strict `{ token, issues: [{ key, summary? }] }` (thêm/thay summary, không xoá worklog). Kịch bản theo ticket cho `readIssue`: `{ token, key, status: 400–599 } | { token, key, redirect } | { token, key, notJira: true } | { token, key, unreachable }` qua cùng route (khoá `script`). Ticket không có → `not_found`. Token lạ → `unauthorized`.
2. **Ghi worklog**: `addWorklog` mặc định thành công khi ticket tồn tại với token: tạo worklog id tự tăng (chuỗi số, bắt đầu `"700001"` sau `/reset`), tác giả = phản hồi `myself` dạng `user` của token, `started` = chuỗi đã gửi, **thêm vào** dữ liệu worklog của token (để `listWorklogs` của 090 và khối Đã log thấy). Ticket không có → 404; token lạ → 401.
3. **Kịch bản ghi** `POST /__test__/worklog-assistant/jira/writes` strict `{ token, steps: Array<{ ok: true, startedOverride?: string, authorOverride?: { key, name } } | { status: 400–599, errorMessages?: string[], errors?: Record<string,string> } | { unreachable: reason } | { notJira: true } | { redirect: 300–399 }>, perIssue?: Record<KEY, step> }`: `steps` là hàng đợi theo thứ tự lần ghi của token (hết hàng đợi → mặc định thành công); `perIssue` áp cho mọi lần ghi vào ticket đó (ưu tiên hơn hàng đợi). `startedOverride`/`authorOverride` chỉ đổi **response** (giả Jira hiểu sai múi giờ / ghi tác giả khác), worklog lưu theo response đó. Kịch bản lỗi không tạo worklog; `unreachable timeout` sau khi "gửi" **không** tạo worklog (giữ e2e tất định).
4. **Bản ghi lần ghi** `GET /__test__/worklog-assistant/jira/writes` → `{ writes: [{ issueKey, body, query, asKey }] }` theo thứ tự (`body` = thân JSON nhận được nguyên văn, `query` = chuỗi query, `asKey` = key `myself` của token dùng để ghi; không trả token, URL).
5. `GET /__test__/worklog-assistant/jira` thêm `issueReads`, `worklogWrites` (mọi kết quả). `/reset`: xoá tập ticket thêm, kịch bản đọc/ghi, bản ghi lần ghi, bộ đếm, id về `700001`; hai bảng mới qua `clearAllTables`; cổng lô (D-8) rỗng.
6. Helper e2e (e2e-writer thêm ở `e2e/support/harness.ts`, không phải analyst): `setJiraIssues`, `setJiraWrites`, `jiraWrites()`, `jiraIssueReads()`, `jiraWorklogWrites()`.

## Đường cắt (giữ M; mỗi dòng là việc của story sau)
| Cắt | Thay bằng ở 096 | Ghi chú |
|---|---|---|
| Deep link tới đúng worklog | Link issue `…/browse/<KEY>` + "Worklog #id" | Bật khi user xác nhận dạng link trên Jira công ty (checklist thứ Hai) |
| Kiểm quyền log trước (`mypermissions`) | Kiểm tồn tại/xem được lúc mở hộp; quyền log do lần ghi trả (403 → dòng lỗi) | Tham số, tên quyền theo phiên bản Jira: Cần kiểm chứng |
| Đánh dấu bền "không rõ đã ghi chưa" trên dòng nháp | Kết quả trong hộp + bảng đọc lại Đã log | 097 cảnh báo trùng che phần lớn rủi ro |
| Tin tổng kết lô trong chat (bảng trạng thái Đã log / Lỗi) | Kết quả trong hộp | Dòng roadmap 095 nhắc trạng thái "Lỗi" trong bảng trong chat |
| Giờ đã log trên Jira trong hộp (tổng ngày sau khi log) | Bảng ngày hiện Đã log + tổng của ngày đang xem | Cần một lần đọc range mỗi lần mở hộp |
| Chọn/bỏ từng dòng | Chọn theo ngày; dòng bị chặn tự ở lại | |
| Chọn `adjustEstimate`, giờ bắt đầu tuỳ chỉnh | Mặc định Jira; 09:00 cộng dồn, kẹp 16:00 | |
| Màn xem số đo G2/G3 | Log `[worklog] LOG_BATCH` + bảng `worklog_log_batch` | Cổng dùng thật 2 đọc log |
| Gửi `updateAuthor`/`visibility`, worklog riêng tư | Không gửi | |

## Cần kiểm chứng trên Jira thật (086 chưa làm)
Mỗi mục có **mặc định an toàn** đã nằm trong thiết kế; nếu thực tế khác thì sửa bằng `/bugfix` hoặc replan.

| # | Giả định | Mặc định ở 096 | Cách kiểm (thứ Hai) |
|---|---|---|---|
| K1 (GZ4) | Jira tôn trọng offset `+0700` của `started`; worklog rơi đúng ngày VN khi đọc qua `started` (090) | Giờ bắt đầu trong [09:00, 16:00] VN (đúng ngày kể cả khi Jira lệch ±7 giờ); đọc lại ngày từ response, lệch → cảnh báo `check_day` | Log một dòng, xem kết quả có cảnh báo không; trên Jira, worklog hiện đúng ngày/giờ 09:00 |
| K2 (GZ10, nửa) | Jira ghi tác giả = chủ PAT | Không bao giờ gửi `author`; đọc lại tác giả từ response, lệch → `check_author`; kiểm định danh `myself` trước mỗi lô | Trên Jira, tác giả worklog là bạn. Phần "Jira có bỏ qua `author` gửi kèm không" vẫn là việc của 086 (tool không gửi nên không ảnh hưởng tool) |
| K3 | `POST …/worklog` trả 201 kèm `id`, `started`, `author`, `timeSpentSeconds` | Thân thiếu/sai → `uncertain` (không xoá khỏi nháp, dừng lô) | Kết quả "Đã log" có "Worklog #<số>" |
| K4 | Định dạng `started` `YYYY-MM-DDTHH:mm:ss.SSS+0700` được nhận | 400 → dòng lỗi, nháp giữ | Lần ghi đầu thành công |
| K5 | `adjustEstimate` mặc định `auto` (giảm Remaining Estimate như nút Log work mặc định) | Không gửi query param | Xem Remaining Estimate của ticket thử trước/sau |
| K6 | Watcher nhận email mỗi worklog (Server không tắt được qua REST, JRASERVER-63577) | Không tắt; hộp xác nhận nói trước | Hỏi một watcher của ticket thử có nhận email không |
| K7 | Ticket đóng / kỳ khoá / không có quyền log trả mã nào (400 hay 403) và thông điệp gì | 400/403/404 → dòng lỗi với thông điệp Jira đã làm sạch, đi tiếp | Nếu có sẵn ticket đóng hoặc không có quyền: thử một dòng, ghi lại mã (`[jira] WORKLOG_WRITE … status=`) |
| K8 | `GET issue?fields=summary` trả 404 cho ticket không tồn tại hoặc không xem được | 404/403 → chặn dòng lúc mở hộp | Gõ một ticket không tồn tại vào nháp, mở hộp |
| K9 | Deep link tới worklog (`…/browse/<KEY>?focusedWorklogId=<id>&page=com.atlassian.jira.plugin.system.issuetabpanels%3Aworklog-tabpanel#worklog-<id>`, dạng thường thấy, chưa xác nhận) | Chỉ link issue | Tự ghép URL đó trên máy với id vừa có, xem có cuộn tới worklog không |
| K10 | Hai worklog cùng ticket cùng giờ bắt đầu được nhận | Mỗi lô bắt đầu lại 09:00 | Log hai lô nhỏ cùng ngày |
| K11 | Độ trễ một lần ghi | Timeout 10 giây mỗi lần, hạn lô 120 giây | Đọc `ms=` của `[jira] WORKLOG_WRITE` |

**Checklist thứ Hai (user, máy công ty, PAT thật)**
1. Chọn **một ngày nhỏ** chưa đủ giờ (vd hôm qua), nháp **một dòng** 15–30 phút trên một ticket bạn chắc chắn được log, description có tham chiếu đúng mẫu.
2. Trang chat ngày đó → "Log ngày này lên Jira" → đọc hộp (1 dòng, giờ, ticket + summary đúng) → xác nhận.
3. Kết quả phải là "Đã log", có "Worklog #<số>", **không** có cảnh báo "Kiểm tra lại trên Jira" (K1, K2, K3, K4).
4. Bấm "Mở trên Jira": worklog có trên ticket, tác giả là bạn, đúng ngày, bắt đầu 09:00, thời lượng và comment đúng (K1, K2). Ghi lại Remaining Estimate đổi thế nào (K5).
5. Trên tool: bảng ngày "Đã log trên Jira" và trang Worklog theo ngày có dòng mới, tổng ngày đúng.
6. Log server: một dòng `[worklog] LOG_BATCH … logged=1 verify=0` và `[jira] WORKLOG_WRITE … result=created`; ghi lại `ms=` (K11).
7. Tuỳ chọn: tự ghép deep link với id vừa có (K9); hỏi watcher về email (K6); thử ticket không tồn tại (K8) và ticket không có quyền/đã đóng nếu có sẵn (K7). Chỉ ghi lại mã/số, không chép nội dung ra ngoài.
8. Có gì sai: xoá worklog đó bằng tay trên Jira, báo lại mã/cảnh báo; chưa log tiếp các ngày khác.

## Tác động domain
- **Thuật ngữ mới** (`docs/domain/ubiquitous-language.md`, context Worklog): Khớp mẫu tham chiếu (`referenceMatches`), Dự án của dòng (`projectsOfLine`), Kiểm dòng nháp (`checkDraftLine`, mã chặn / cảnh báo), Xem trước lô log (`PreviewLogBatch`, hộp xác nhận), Lô log (`LogDraftBatch`, `LogBatchGate`, `batch_in_progress`, kết quả theo dòng `logged | failed | uncertain | not_attempted`, `stopped`), Worklog đã log (`LoggedWorklog`, worklog id, cặp nháp AI → đã log), Đọc lại lần ghi (`verifyLogged`, `check_day`, `check_author`), Số đo lô (G2 `g2_seconds`, G3 `kept_ticket`).
- **Aggregate / invariant:** mỗi người tối đa một lô chạy; lô chỉ ghi khi phiên bản các ngày bằng phiên bản người dùng đã xem trong hộp; `whoAmI` cùng `key` liên kết ngay trước lần ghi đầu của mỗi lô; thân ghi không bao giờ có `author`; mỗi dòng ghi xong được xoá khỏi nháp cùng transaction với bản ghi đã log; dòng lỗi/không rõ/chưa tới lượt ở lại nháp; lỗi mạng sau khi gửi dừng lô; bản ghi đã log và `aiOrigin` không ra HTTP. Không event.
- **Port mới hoặc đổi:** `JiraGateway.readIssue`, `JiraGateway.addWorklog` (port dùng chung trong tool); `LoggedWorklogRepository` (application Worklog); `DraftRepository` thêm xoá-một-dòng (hoặc dùng `replace`); `ShortDayTracker.invalidate(userId)`.
- **Migration:** `0026-worklog-log-batch.sql`.
- **ADR:** ADR-0044 thêm "Bổ sung 096" (**Proposed**): hai endpoint mới, luật thân ghi (không `author`, ba khoá), không retry ghi, phân loại lỗi mạng chắc/không chắc. ADR-0046 không đổi (`log_request` chỉ đổi câu cố định và web mở hộp).

## UI (nếu có)
Canvas: https://claude.ai/artifact/Gm4BcvbKq2svuf85DvrqaY ("096 Log hàng loạt lên Jira", design system GH Issue Translator, cùng `bt.css` với canvas 095/101 + mục "096"; 10 artboard: Main · Checks · Results · Stopped · Progress · Entry · MultiDay · Errors · Narrow720 · Dark). Không primitive mới, không token mới. Ghép từ `Dialog` (`wide`), `Notice`, `Button`, `StatusBadge` (`ok` / `failed` / `warning` / `neutral`), `Icons` + CSS module của feature (gợi ý `LogBatchDialog.tsx` + `LogBatchDialog.module.css`, copy trong `chat-copy.ts` mục `logBatch`, logic thuần trong `log-batch-logic.ts`). Giờ luôn qua `formatWorklogDuration` (phút × 60): "2h", "1h 30m", "45m".

### UI-1. Điểm vào
- **Bảng ngày, khối Nháp:** nút **"Log ngày này lên Jira"** (`Button` secondary, `worklog-board-log`) ở hàng tiêu đề khối Nháp, sau "N dòng", đẩy sang phải (`margin-left: auto`). Vô hiệu khi: nháp ngày đang xem không có dòng đã lưu (không câu nhắc), bảng bẩn, đang chờ lượt chat. Hai trường hợp sau có câu nhắc `t-meta` muted ngay dưới hàng tiêu đề (`worklog-board-log-hint`, `data-reason` = `draft_dirty` | `chat_pending`, nút trỏ `aria-describedby` tới câu). Bấm → mở hộp với `dates = [ngày đang xem]`, focus trả lại nút khi đóng.
- **Chat "Log đi":** tin AI `kind = log_request` hiện câu cố định mới (UI-3) như mọi tin AI 095 (không bảng). Ngay khi response `POST /chat/messages` chứa tin đó, web mở hộp với 31 ngày tới hôm nay của server; preview chỉ trả ngày có nháp. Tải lại trang không mở hộp. Focus trả về ô soạn khi đóng.
- 409 `batch_in_progress` ở `PUT /drafts/:date`: câu ở vùng alert của thanh lưu (`worklog-board-save-error`, thêm `data-error="batch_in_progress"`); ở `POST /chat/messages`: lỗi lượt `worklog-chat-error` `data-error="batch_in_progress"` (chữ giữ trong ô soạn như mọi lỗi lượt).

### UI-2. Hộp (`Dialog` `wide` 560px, `worklog-log-dialog`, `data-state` = `checking` | `ready` | `logging` | `done` | `error`)
- Ba vùng dọc: **đầu** (h2 `t-title-section` "Log lên Jira", ở `done` là "Kết quả log lên Jira"; `worklog-log-title`, `tabindex="-1"`), **thân** cuộn (`overflow-y: auto`, `min-height: 0`, gap `--space-4`), **chân** đứng yên (đường `--border-subtle` phía trên, hàng nút trái sang phải: nút chính rồi nút phụ, như hộp "Chat mới" 095). Hộp không vượt `100vh − 32px`; canvas vẽ mở hết chiều cao. Bấm nền không đóng (primitive).
- **Focus đầu:** tiêu đề (`initialFocus: ['[data-testid="worklog-log-title"]']`), không phải nút log, để Enter không ghi Jira. Khi có kết quả, focus chuyển tới khối tóm tắt kết quả (`tabindex="-1"`). Hộp `aria-describedby` khối tóm tắt.
- **Thân ở `ready`**, theo thứ tự (R10: tóm tắt trước, chi tiết sau):
  1. Vùng `role="alert"` (rỗng hoặc Notice lỗi lô, UI-2 lỗi).
  2. **Tóm tắt** (`worklog-log-summary`, `data-loggable`, `data-blocked`): hộp nền `--surface-1`, bo `--radius-lg`, padding `--space-3` `--space-4`; dòng chính 17/24 đậm "Sẽ log N dòng · {giờ}" (+ " trong D ngày" khi D > 1 ngày đang chọn có dòng sẽ log); dòng phụ `t-meta`: có dòng bị chặn → icon cảnh báo + chữ màu `--status-warning`; không có → muted. Số đếm theo **ngày đang chọn**.
  3. **Ngày** (`fieldset`, legend `t-label` "Ngày sẽ log"): mỗi ngày một `label` lưới `20px | 1fr | auto` (viền `--border`, bo `--radius-md`, cao ≥ 40px): ô chọn thật (`accent-color: --ai`), nhãn ngày `t-body-strong` (nhãn 090 "Thứ Sáu, 11/12/2026"), bên phải `t-meta` muted "{n} dòng · {giờ loggable}" (+ " · {k} bị chặn"). Bỏ chọn → nhãn muted, tóm tắt/ticket/dòng/nút tính lại ở web. Luôn hiện cả khi chỉ một ngày.
  4. **Ticket** (h3 15/24 đậm): bảng `.ctbl` của 095 trong hộp cuộn ngang (viền `--border`, bo `--radius-md`, 13/20, `min-width` 480): Ticket (88px, mono) · Tiêu đề ticket (còn lại, "—" khi `null`, muted) · Dòng (52px, phải) · Giờ (72px, phải). Chỉ dòng sẽ log của ngày đang chọn; sắp như server. Không link (preview không có `issueUrl`). Ẩn khi không có dòng sẽ log.
  5. **Các dòng nháp** (h3): mỗi ngày đang chọn một nhóm (nhãn ngày `t-label` muted), mỗi dòng một `li` (đường `--border-subtle` trên): hàng lưới `88px | 64px | 1fr`, 14/20: ticket (mono, "—" khi thiếu) · giờ (phải, "—") · description một dòng (ellipsis, `title` đủ). Dòng có mã chặn/cảnh báo thêm hàng nhãn thụt theo cột ticket: chữ "Bị chặn:" (`t-label`, `--status-failed`) + mỗi mã chặn một `StatusBadge failed`, mỗi cảnh báo một `StatusBadge warning`. Không ẩn hay gộp dòng nào; dòng sẽ log không có nhãn.
  6. Câu không hoàn tác (`worklog-log-irreversible`, icon cảnh báo, `t-meta`, `--status-warning`).
- **Chân ở `ready`:** câu (nếu có) rồi hàng nút: "Log N dòng lên Jira" (primary, `worklog-log-confirm`) · "Huỷ" (secondary, `worklog-log-cancel`). Nút chính vô hiệu khi N = 0 (kèm `worklog-log-empty` `data-reason`) hoặc N > 30 (kèm `worklog-log-over-limit`, icon + `--status-warning`).
- **`checking`:** thân chỉ có vùng alert + dòng chờ (`worklog-log-checking`, `role="status"`, `aria-busy`, icon đồng hồ `--ai`); chân chỉ "Huỷ" (đóng hộp, bỏ kết quả preview đang chờ).
- **`logging`:** bấm nút chính → **ngay lập tức** chuyển `logging` trước khi gửi request (chống bấm hai lần): nút chính "Đang log lên Jira…" vô hiệu + `aria-busy`, "Huỷ" vô hiệu, ô ngày vô hiệu, Escape không đóng (`dismissible={false}`); đầu thân thêm dòng `worklog-log-progress` (`role="status"`). Không có tiến độ từng dòng (một request).
- **`done`:** thân = tóm tắt kết quả (`worklog-log-result-summary`, `data-logged`, `data-total`, "Đã log X/N dòng."; có dòng lỗi/không rõ/chưa log thêm dòng phụ muted) · Notice dừng lô (`worklog-log-stopped`, warning, `role="note"`) khi `stopped ≠ null` · h3 "Kết quả theo dòng" + nhóm theo ngày, mỗi dòng (`worklog-log-result`) cùng hàng lưới ticket · giờ · description (lấy từ preview theo `entryId`) + hàng dưới: nhãn trạng thái (`worklog-log-result-status`: `StatusBadge` ok "Đã log" / failed "Lỗi" / warning "Không rõ đã ghi chưa" / neutral "Chưa log"), rồi với `logged`: link "Mở trên Jira" (`issueUrl`, tab mới, icon ngoài, `aria-describedby` câu ẩn "Mở Jira trong tab mới") + "Worklog #{worklogId}" (mono muted) + mỗi cảnh báo đọc lại một dòng (icon + `--status-warning`); với `failed`/`uncertain`: câu lỗi theo `kind` (`failed` màu `--status-failed`, `uncertain` màu `--status-warning`) + mỗi `messages[i]` một dòng chữ thuần "Jira báo: …" (`--ink`, `overflow-wrap: anywhere`); `not_attempted`: câu muted. Chân: "Đóng" (primary, `worklog-log-close`) + (UI-6) "Kiểm lại dòng còn lại" (secondary, `worklog-log-recheck`) khi có dòng `failed`/`not_attempted` và `stopped` ∉ {`uncertain`, `storage`}. Escape đóng.
- **`error`:** thân = Notice (`worklog-log-notice`, `data-error`), không tóm tắt, không nút xác nhận; chân "Đóng". Notice có link "Mở trang Kết nối Jira" (`worklog-log-connect-link`, `/worklog-assistant`, cùng tab, đóng hộp) hoặc nút "Thử lại" (`worklog-log-retry`, gọi lại preview, về `checking`).
- **Lỗi lô có thể làm lại** (409 `draft_changed`, 422 `lines_blocked`: tự gọi lại preview rồi về `ready`; 409 `batch_in_progress`, 422 `identity_check_failed`, `too_many_lines`: giữ `ready`): Notice trong vùng alert đầu thân, giữ tới lần bấm log sau hoặc đóng hộp. Kiểm lại giữ lựa chọn ngày cũ cho ngày còn trong preview; ngày mới mặc định chọn.
- **Sau response 200** (và `draft_changed`, `lines_blocked`, không response): làm mới nháp các ngày, refetch khối Đã log của ngày đang xem một lần, invalidate query nhắc, ngay khi có response (bảng phía sau hộp đã đúng khi đóng).
- **720px** (`Narrow720`): hộp `max-width: calc(100vw − 32px)` = 688px; lưới dòng `80px | 56px | 1fr`; bảng ticket vẫn trong hộp cuộn ngang. **Theme tối**: chỉ token. Tương phản (WCAG từ giá trị token): `--status-failed` trên `--status-failed-bg` sáng 6.4 / tối 7.9; `--status-warning` trên `--status-warning-bg` sáng 6.3 / tối 7.9; `--status-ok` trên `--status-ok-bg` sáng 5.7 / tối 7.8; `--ink-muted` trên `--surface-1` sáng 6.2 / tối 7.1.

### UI-3. Copy (nguyên văn)
| Chỗ | Copy |
|---|---|
| Nút bảng ngày | Log ngày này lên Jira |
| Câu nhắc nút vô hiệu | `draft_dirty` "Lưu hoặc huỷ thay đổi nháp trước khi log." · `chat_pending` "Đợi AI soạn xong rồi log." · nháp trống: không câu |
| `log_request` (thay `FIXED.log_request`, Câu hỏi 6) | Mình mở hộp xác nhận để bạn kiểm rồi log lên Jira. |
| Tiêu đề hộp | "Log lên Jira" · `done`: "Kết quả log lên Jira" |
| Đang kiểm | Đang kiểm nháp và ticket trên Jira… Có thể mất tới 30 giây. |
| Tóm tắt | chính: "Sẽ log {N} dòng · {giờ}" (+ " trong {D} ngày" khi D > 1) · N = 0: "Chưa có dòng nào để log" · phụ: "{k} dòng bị chặn: ở lại nháp để sửa." / "Không có dòng bị chặn." |
| Ngày | legend "Ngày sẽ log" · nhãn ngày 090 · "{n} dòng · {giờ}" (+ " · {k} bị chặn") |
| Ticket | h3 "Ticket" · cột "Ticket" · "Tiêu đề ticket" · "Dòng" · "Giờ" · summary `null` "—" |
| Các dòng | h3 "Các dòng nháp" · nhóm = nhãn ngày · ô thiếu "—" · `aria-label` danh sách "Dòng nháp {nhãn ngày}" · "Bị chặn:" |
| Mã chặn (nhãn) | `future_date` "Ngày chưa tới" · `ticket_missing` "Thiếu ticket log" · `duration_missing` "Thiếu giờ" · `description_missing` "Thiếu description" · `reference_missing` "Thiếu tham chiếu đúng mẫu" · `ticket_not_found` "Jira không thấy ticket" · `ticket_forbidden` "Không xem được ticket trên Jira" |
| Cảnh báo (nhãn) | `outside_rules` "Ngoài bộ rule" · `ticket_from_ai_outside` "Ticket do AI chọn" |
| Không hoàn tác | Ghi lên Jira không hoàn tác được trong tool. Jira có thể gửi email cho người theo dõi ticket. |
| Nút | "Log {N} dòng lên Jira" · "Huỷ" · đang log "Đang log lên Jira…" · "Đóng" · "Thử lại" · "Kiểm lại dòng còn lại" |
| Quá 30 | Tối đa 30 dòng mỗi lần: bỏ chọn bớt ngày. |
| N = 0 (`worklog-log-empty`) | `no_draft` "Không có dòng nháp nào trong 31 ngày tới hôm nay. Kể việc ở khung chat để AI soạn nháp trước." · `all_blocked` "Mọi dòng đều bị chặn: sửa ở bảng nháp rồi log lại." · `none_selected` "Chọn ít nhất một ngày để log." |
| Đang log | Đang ghi {N} dòng lên Jira, từng dòng một. Có thể mất tới 2 phút: đừng đóng trang. |
| Tóm tắt kết quả | "Đã log {X}/{N} dòng." · phụ (khi có dòng không `logged`) "Dòng lỗi vẫn ở nháp: sửa rồi log lại." |
| Trạng thái dòng | `logged` "Đã log" · `failed` "Lỗi" · `uncertain` "Không rõ đã ghi chưa" · `not_attempted` "Chưa log" |
| Dòng đã log | link "Mở trên Jira" (ẩn: "Mở Jira trong tab mới") · "Worklog #{worklogId}" · `check_day` "Kiểm tra lại trên Jira: ngày khác dự kiến." · `check_author` "Kiểm tra lại trên Jira: tác giả khác dự kiến." |
| Lỗi dòng `failed` | `rejected` "Jira từ chối ghi dòng này." · `forbidden` "Bạn không có quyền log vào ticket này trên Jira." · `not_found` "Jira không thấy ticket này nữa." · `unauthorized` "Jira từ chối token của bạn." · `unreachable` (dns/refused/tls) "Không kết nối được tới Jira; dòng này chưa được gửi." · `http` "Jira trả lỗi {status}." · mỗi message "Jira báo: {message}" |
| Lỗi dòng `uncertain` (+ " Xem khối Đã log trên Jira trước khi log lại dòng này.") | `unreachable` timeout "Jira không trả lời trong 10 giây." · network "Mất kết nối khi đang gửi." · `not_jira` "Jira trả về dữ liệu không đọc được." · `redirect` "Jira chuyển hướng yêu cầu." · `http` (5xx) "Jira lỗi {status}." · `storage` "Jira đã nhận nhưng app không lưu được kết quả." |
| `not_attempted` | Lô dừng trước dòng này; dòng vẫn ở nháp. |
| Dừng lô (tiêu đề "Lô đã dừng") | `uncertain` "Không rõ Jira đã ghi dòng vừa gửi hay chưa nên app không ghi tiếp. Xem khối Đã log trên Jira trước khi log lại các dòng còn lại." · `unauthorized` "Jira từ chối token của bạn. Nhập lại token ở trang Kết nối Jira rồi log lại các dòng còn lại." + link · `unreachable` "Không kết nối được tới Jira nên app không ghi tiếp. Các dòng chưa log vẫn ở nháp: thử lại sau." · `deadline` "Lô chạy quá 2 phút nên app dừng. Các dòng chưa log vẫn ở nháp: mở lại hộp để log tiếp." · `storage` "Jira đã ghi một dòng nhưng app không lưu được kết quả nên app không ghi tiếp. Xem khối Đã log trên Jira trước khi log lại." |
| 409 `not_connected` (preview hoặc lô) | "Chưa kết nối Jira" · "Kết nối Jira bằng Personal Access Token của chính bạn để log work. Nháp vẫn giữ nguyên." · link "Mở trang Kết nối Jira" |
| 409 `needs_reentry` | "Cần nhập lại token Jira" · "Token Jira đã lưu của bạn không dùng được nữa. Nhập lại token ở trang Kết nối Jira rồi log lại. Chưa có gì được ghi lên Jira." · `reason: identity_changed`: "Token Jira hiện thuộc một tài khoản Jira khác tài khoản đã liên kết. Nhập lại token ở trang Kết nối Jira rồi log lại. Chưa có gì được ghi lên Jira." · link |
| 409 `jira_url_not_set` | "Chưa đặt địa chỉ Jira" · "Admin cần đặt địa chỉ Jira của công ty trước khi log được. Báo admin." (không link) |
| 422 `jira_check_failed { kind }` | "Chưa kiểm được ticket trên Jira" · `unreachable` "Không kết nối được tới Jira." · `http` "Jira trả lỗi {status}." · `redirect` "Jira chuyển hướng yêu cầu: kiểm tra địa chỉ Jira với admin." · `not_jira` "Địa chỉ Jira không trả về dữ liệu của Jira." + " Chưa có gì được ghi lên Jira." · nút "Thử lại" |
| 422 `too_many_tickets { max }` | "Quá {max} ticket khác nhau" · "Các ngày có nháp dùng hơn {max} ticket khác nhau nên chưa kiểm được. Log từng ngày bằng nút Log ngày này lên Jira ở bảng ngày." |
| 400 `invalid_date` (preview) | "Ngày không hợp lệ" · "Ngày cần log sai dạng hoặc ở sau hôm nay." |
| 409 `draft_changed` | "Nháp vừa đổi ở nơi khác: kiểm lại" · "Chưa có gì được ghi lên Jira. Hộp đã kiểm lại theo nháp mới nhất." |
| 422 `lines_blocked` | "Có dòng vừa bị chặn" · "Nháp vừa đổi khiến một số dòng không hợp lệ. Hộp đã kiểm lại; chưa có gì được ghi lên Jira." |
| 409 `batch_in_progress` | trong hộp: tiêu đề "Một lô log khác của bạn đang chạy (có thể ở tab khác)." · "Đợi lô đó xong rồi bấm log lại." · bảng nháp và chat: "Một lô log khác của bạn đang chạy (có thể ở tab khác)." |
| 422 `identity_check_failed { kind }` | "Chưa kiểm được tài khoản Jira" · câu theo `kind` như `jira_check_failed` + " Chưa có gì được ghi lên Jira. Bấm log lại để thử lại." |
| 422 `too_many_lines` | Tối đa 30 dòng mỗi lần: bỏ chọn bớt ngày. |
| Preview lỗi khác (mạng, 5xx, 400 `invalid_input`) | "Không kiểm được nháp" · "App không phản hồi: kiểm tra app còn chạy rồi thử lại." · nút "Thử lại" |
| Lô không có response (mạng, 5xx, 400 `invalid_input`/`invalid_date`) | "Không nhận được kết quả từ app" · "Lô có thể đã chạy một phần. Xem bảng nháp và khối Đã log trên Jira trước khi log lại." |

### UI-4. `data-testid` và thuộc tính
- **Bảng ngày:** `worklog-board-log` · `worklog-board-log-hint` (`data-reason` `draft_dirty` | `chat_pending`) · `worklog-board-save-error` thêm `data-error` khi có mã (`batch_in_progress`). Chat: `worklog-chat-error` `data-error="batch_in_progress"` (có sẵn). Mọi testid 095/101 giữ.
- **Hộp:** `worklog-log-dialog` (`role="dialog"`, `aria-modal`, `data-state`) · `worklog-log-title` · `worklog-log-checking` · `worklog-log-progress` · `worklog-log-summary` (`data-loggable`, `data-blocked`: theo ngày đang chọn) · `worklog-log-day` (`data-date`, `data-selected`, `data-lines`, `data-minutes` loggable của ngày; ô chọn là `input[type=checkbox]` bên trong, tên truy cập = nhãn ngày) · `worklog-log-ticket` (`data-ticket`, `data-lines`, `data-minutes`) · `worklog-log-line` (`data-entry-id`, `data-blocked`) · `worklog-log-block` (`data-code`) · `worklog-log-warning` (`data-code`) · `worklog-log-irreversible` · `worklog-log-empty` (`data-reason`) · `worklog-log-over-limit` · `worklog-log-confirm` · `worklog-log-cancel` · `worklog-log-notice` (`data-error`; `data-reason` khi có, vd `identity_changed`; `data-kind` cho `jira_check_failed`/`identity_check_failed`) · `worklog-log-connect-link` · `worklog-log-retry` · `worklog-log-result-summary` (`data-logged`, `data-total`) · `worklog-log-stopped` (`data-reason`) · `worklog-log-result` (`data-entry-id`, `data-status`) · `worklog-log-result-status` · `worklog-log-result-link` · `worklog-log-result-id` · `worklog-log-result-warning` (`data-code`) · `worklog-log-result-error` (`data-kind`) · `worklog-log-result-message` · `worklog-log-close` · `worklog-log-recheck`.
- `worklog-log-line` chỉ có ở `ready`/`logging`; `worklog-log-result` chỉ ở `done`. Dòng của ngày bỏ chọn không render.
- a11y: `Dialog` `labelledBy` tiêu đề, `describedBy` tóm tắt; ô ngày là `fieldset` + `legend`, mỗi ô chọn `aria-describedby` dòng số liệu của ngày; bảng ticket `th scope="col"` + `aria-labelledby` h3; danh sách dòng `ul` có `aria-label`; trạng thái/mã luôn có chữ (không chỉ màu); vùng `role="alert"` có sẵn từ đầu thân; chờ/đang log `role="status"`; nút đang log `aria-busy`; link Jira `rel="noopener noreferrer"` + mô tả ẩn tab mới; nút "Log ngày này lên Jira" vô hiệu có `aria-describedby` câu nhắc.

### UI-5. Làm rõ so với AC (designer đề xuất, chờ GATE 2)
1. Nút trên bảng là "Log ngày này lên Jira" (AC-1/AC-9, D-13); brief nói "Log lên Jira" là tiêu đề hộp. Không đổi API.
2. `data-state` của hộp chỉ năm giá trị (`checking`, `ready`, `logging`, `done`, `error`); "không có gì để log" và "quá 30 dòng" là `ready` + `worklog-log-empty`/`worklog-log-over-limit`; `draft_changed`, `batch_in_progress`, `identity_check_failed` là `ready` + Notice; `needs_reentry`/`not_connected`/`jira_url_not_set`/preview lỗi/lô không response là `error` (không nút xác nhận, AC-5/AC-9). Không đổi API.
3. Tóm tắt, ticket, dòng tính theo **ngày đang chọn**; `data-loggable`/`data-blocked` đổi khi bỏ chọn (AC-7 "1 dòng, 30m"). Dòng của ngày bỏ chọn không render. Không đổi API.
4. Ô chọn ngày hiện cả khi chỉ một ngày (lối vào từ bảng): một kiểu hộp, bỏ chọn → N = 0 + "Chọn ít nhất một ngày để log." Không đổi API.
5. Nhãn mã chặn ngắn (UI-3) thay câu dài để hộp đọc lướt; `reference_missing` không nêu tên dự án/mẫu vì preview không trả (chỉ "Thiếu tham chiếu đúng mẫu"). Không đổi API.
6. Bảng ticket không có link Jira (preview không có `issueUrl`); link chỉ ở kết quả. Không đổi API.
7. Focus đầu là tiêu đề, không phải nút log; Escape/Huỷ khoá khi `logging`; kết quả hiện trong cùng hộp, focus tới tóm tắt kết quả. Không đổi API.
8. Kết quả dùng ticket/giờ/description của preview theo `entryId` (`LogLineResultDto` không có giờ/description). Không đổi API.
9. Mã `uncertain` có câu theo `kind` + câu nhắc chung; `failed` theo `kind`. `messages` hiện mỗi câu một dòng "Jira báo: …" (AC-3 "chữ thuần"). Không đổi API.
10. Lô không nhận được response (mạng/5xx): `error` + câu "Lô có thể đã chạy một phần…" và vẫn làm mới nháp + Đã log (không giả định chưa ghi). Không đổi API.
11. `draft_changed` và `lines_blocked` tự gọi lại preview, giữ lựa chọn ngày cũ (AC-6 "hộp kiểm lại"). Không đổi API.
12. Làm mới nháp/Đã log/nhắc ngay khi có response, không đợi đóng hộp (AC-1 kiểm sau khi đóng vẫn khớp). Không đổi API.
13. "Huỷ" ở `checking` đóng hộp và bỏ preview đang chờ (không huỷ được request server, chỉ đọc). Không đổi API.
14. Câu nhắc nút vô hiệu chỉ cho bảng bẩn và chờ lượt chat; nháp trống không câu (khối Nháp đã ghi "0 dòng" + câu trống của 095). Không đổi API. **Bổ sung 144:** "nháp trống" là không có dòng đã lưu **và** không có thay đổi; có dòng chưa lưu thì vẫn hiện câu `draft_dirty`.

### UI-6. Thêm ngoài AC (để user quyết)
1. Nút "Kiểm lại dòng còn lại" ở kết quả (gọi lại preview cùng `dates`) khi có dòng lỗi/chưa log và lô không dừng vì "không rõ"; AC-3 vẫn chạy được bằng đóng rồi mở lại.
2. Bảng ticket có cột "Tiêu đề ticket" (summary từ preview), số dòng và giờ mỗi ticket (D-13 có, nêu để chốt cột).
3. Câu `worklog-board-log-hint`, `worklog-log-progress`, dòng phụ tóm tắt, mọi copy lỗi ở UI-3 ngoài các câu D-13.
4. Notice dừng lô (`worklog-log-stopped`) với câu theo `stopped`.
5. Testid ngoài D-14: `worklog-board-log-hint`, `worklog-log-title`, `worklog-log-checking`, `worklog-log-progress`, `worklog-log-irreversible`, `worklog-log-empty`, `worklog-log-over-limit`, `worklog-log-connect-link`, `worklog-log-retry`, `worklog-log-result-summary`, `worklog-log-result-status`, `worklog-log-result-message`, `worklog-log-stopped`, `worklog-log-close`, `worklog-log-recheck`; thuộc tính `data-lines`, `data-minutes`, `data-ticket`, `data-reason`/`data-kind` trên notice, `data-error` trên `worklog-board-save-error`.

Token thiếu: không. Không tự kiểm được: hình render thật (chỉ rà nguồn, chiều cao ước), dáng ô chọn và cuộn thân hộp theo trình duyệt.

## Ngoài phạm vi
- Cảnh báo trùng với worklog đã có (097); few-shot từ cặp đã log (099); sửa/xoá worklog trong tool (sau MVP); mọi mục "Đường cắt".
- Lệnh `jira-check` ghi thử (086).
- Đổi trang ngày 090, lịch 091, nhắc 092 (ngoài `ShortDayTracker.invalidate`).

## Câu hỏi mở
Mỗi câu có **mặc định đề xuất**.
- [ ] 1. **Kiểm tham chiếu áp cho dòng nào:** **mặc định mọi dòng có dự án, trừ dòng log vào ticket theo loại việc (vd họp); dự án kiểu A thì chính ticket log khớp mẫu cũng tính là có tham chiếu.** Phương án chặt theo đúng chữ roadmap: mọi dòng có dự án phải có tham chiếu trong description (dòng họp sẽ bị chặn tới khi user có mẫu cho họp).
- [ ] 2. **`workRef`:** **mặc định không gửi lên Jira, không kiểm;** chỉ description là comment Jira và là chỗ kiểm tham chiếu. Phương án: chặn khi `workRef` có mà không nằm trong description.
- [ ] 3. **Kiểm quyền trước khi ghi:** **mặc định chỉ `GET issue` lúc mở hộp (tồn tại + xem được); quyền log do lần ghi trả, dòng 403 thành lỗi, lô đi tiếp.** Phương án: thêm `mypermissions` sau khi user xác nhận tham số trên Jira công ty.
- [ ] 4. **Remaining Estimate:** **mặc định không gửi `adjustEstimate` (Jira dùng mặc định, như nút Log work).** Phương án: `adjustEstimate=leave` (không đụng estimate).
- [ ] 5. **Giờ bắt đầu và giới hạn:** **mặc định 09:00 cộng dồn theo thứ tự nháp, kẹp 16:00; tối đa 30 dòng mỗi lô, 30 ticket mỗi lần xem trước; timeout 10 giây mỗi lần ghi, hạn lô 120 giây; lỗi mạng sau khi gửi thì dừng lô.**
- [ ] 6. **Câu cố định `log_request` (e2e 095 AC-4 so nguyên văn câu cũ):** **mặc định user đồng ý re-lock đúng một hằng của e2e 095 (`FIXED.log_request`) sang "Mình mở hộp xác nhận để bạn kiểm rồi log lên Jira.";** e2e-writer của 096 cũng xác nhận 095 AC-4 vẫn xanh khi hộp tự mở sau "log đi" (nếu không, hộp chỉ mở khi `log_request` đến lúc bảng có nháp, hoặc xin user re-lock thêm). Không đồng ý → giữ câu cũ ở 096 (sai nghĩa: "chưa có ở bản này") và vẫn mở hộp.
- [ ] 7. **Định nghĩa G2:** **mặc định thời điểm sớm nhất `aiOrigin.at` của các dòng trong lô tới lúc lô xong (xấp xỉ, có thể thấp hơn thật một chút);** phương án chính xác hơn cần 095 lưu thời điểm tin đầu tiên của ngày (migration, story sau).
- [ ] 8. **Phạm vi "Log đi":** **mặc định mọi ngày có nháp trong 31 ngày tới hôm nay, mỗi ngày một ô chọn (mặc định chọn hết);** nút trên bảng ngày chỉ ngày đang xem (đường log một ngày nhỏ cho thứ Hai).
- [ ] 9. **Giữ bản ghi đã log:** **mặc định giữ vô hạn, riêng tư, không màn xem ở 096;** 099 chốt số ví dụ dùng làm few-shot.

## Kế hoạch implement
(Mỗi bước một commit; chia ba lượt implementer: bước 1–3, 4–6, 7–8.)
1. **Domain** (`reference-match.ts`, `log-check.ts`, `log-batch.ts`): khớp mẫu theo 093 D-3, dự án của dòng, kiểm dòng, tóm tắt, `worklogRequestOf`, `verifyLogged`, làm sạch thông điệp, số đo. Test AC-11.
2. **Cổng Jira:** `readIssue`, `addWorklog` trong port + `HttpJiraGateway` + `FakeJiraGateway` (tập ticket, ghi, kịch bản, bản ghi; worklog tạo ra vào `listWorklogs`) + contract. ADR-0044 "Bổ sung 096". Test AC-13.
3. **Lưu trữ:** migration `0026`, `LoggedWorklogRepository` + Sqlite, xoá-một-dòng trong `DraftRepository`. Test AC-14 (phần lưu trữ).
4. **Application:** `LogBatchGate`, `PreviewLogBatch`, `LogDraftBatch`; `SaveDraftDay`/`SendChatMessage` kiểm cổng; `ShortDayTracker.invalidate`; dòng log. Test AC-12.
5. **Composition root + harness:** nối use case; route harness `/jira/issues`, `/jira/writes`, bộ đếm; `testing-harness.md`. Test AC-14 (harness).
6. **HTTP:** hai route D-12, `409 batch_in_progress` ở hai route 095; `api-route.test.ts`, `architecture.test.ts` (L17), test HTTP. Test AC-14.
7. **Web:** nút trên bảng ngày, hộp xác nhận + kết quả (theo mục UI sau design), mở hộp từ `log_request`, câu `log_request` (Câu hỏi 6), copy lỗi `batch_in_progress`. Test AC-15.
8. **Docs:** hướng dẫn tool (màn hình, route, giới hạn, "Cần kiểm chứng"), `docs/operations/README.md` (dòng log mới, bảng mới trong `app.db`), `docs/spikes/diagnose.md` (bảng kiểm Windows = checklist thứ Hai), `worklog.md`, UL, context map; ADR-0044 ghi nhận khi triển khai.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-12 | Analyst: spec draft, 15 AC (10 e2e + 5 unit), Cần UI có, 9 câu hỏi mở có mặc định; migration mới `0026`; ADR-0044 "Bổ sung 096" (Proposed); UL, `worklog.md`. 086 chưa làm: mọi giả định ghi ở "Cần kiểm chứng trên Jira thật" (K1–K11) + checklist thứ Hai (log một ngày nhỏ trước). Harness: tập ticket, ghi worklog, kịch bản ghi, bản ghi lần ghi |
| GATE 1 | 2026-12-12 | orchestrator duyệt theo quyền uỷ campaign worklog-usable (user: "Xong hết phần worklog. T2 tôi vận hành thật rồi sửa sau"): chọn mặc định cả 9 câu hỏi mở, gồm khoá lại một hằng ở e2e 095 AC-4 (câu "Log đi" mở hộp xác nhận). Ghi Jira theo API chuẩn, các giả định của 086 để "Cần kiểm chứng"; user thử một ngày ít dòng trước khi dùng thật. Nhận các đường cắt. |
| 2 Design | 2026-12-12 | Designer: canvas https://claude.ai/artifact/Gm4BcvbKq2svuf85DvrqaY (10 artboard), mục UI điền (bố cục, trạng thái hộp `checking/ready/logging/done/error`, bảng copy, testid + a11y); 14 điểm làm rõ, 5 mục thêm ngoài AC; không đổi AC, API, không token/primitive mới |
| GATE 2 | 2026-12-12 | orchestrator duyệt theo quyền uỷ: nhận cả 14 điểm làm rõ và 5 phần thêm ngoài AC (gồm nút "Kiểm lại dòng còn lại"). |
| 3 Khoá hành vi | 2026-12-12 | e2e-writer: `e2e/specs/096-log-batch.spec.ts`, 10 test (AC-1…AC-10; còn lại là unit); e2e 095 AC-4 đổi hằng `FIXED.log_request`; harness thêm trợ giúp đọc issue / ghi worklog của Jira giả (ghi ở `testing-harness.md`). Làm rõ D-9: phiên bản nháp tăng một lần mỗi ngày mỗi lô. Orchestrator chạy `pnpm e2e:lock` (GATE 3, quyền uỷ campaign). |
| 4 Implement | 2026-12-12 | implementer, hai lượt: server (domain kiểm dòng/khớp mẫu/lô, `readIssue`/`addWorklog` + adapter + fake + contract, migration `0026`, `LogBatchGate`/`PreviewLogBatch`/`LogDraftBatch`, route `/log-batch`, `batch_in_progress` ở hai route 095, harness, L17) + web (`features/chat`: nút "Log ngày này lên Jira", hộp xác nhận/kết quả `LogBatchDialog`, "Log đi" mở hộp, copy `batch_in_progress`) + docs (ADR-0044 "Bổ sung 096" Accepted + ghi nhận khi triển khai, hướng dẫn tool kèm "Lần đầu dùng với Jira thật", worklog/UL/context map, operations, diagnose, CLAUDE.md server/web). `pnpm typecheck`, `pnpm test`, `pnpm e2e:lock:check`, build web xanh; e2e 096 chưa chạy (không có trình duyệt). Lệch: check `forbidden` của `jira_check_failed` hiện "Jira trả lỗi 403."; Notice `too_many_tickets` không có nút thử lại; kết quả preview chỉ dùng khi tải sau lúc mở hộp; lô bị từ chối trước khi ghi không in `LOG_BATCH`; cổng ở chat chỉ chặn lượt có `operations`; signal request không huỷ lô đang ghi |
| 5 Verify | 2026-12-12 | Local: typecheck, 5529 unit test, `e2e:lock:check` (48 file), build đều qua. CI deae998 (job verify, gồm e2e) xanh 489 passed; CI b96965d xanh 488 passed + 1 flaky (089 AC-17, `response.text: Test ended`, không liên quan 096). Ghi Jira thật **chưa kiểm chứng** (086 chưa làm): xem mục "Cần kiểm chứng trên Jira thật" |
| 6 Review | 2026-12-12 | reviewer: APPROVE, nhận cả 6 lựa chọn của implementer. Đã sửa ở b96965d: còn dưới 10 giây của hạn lô thì dừng `deadline`, không gửi POST với timeout rút ngắn (tránh `uncertain` giả rồi log trùng); mọi lỗi sau khi Jira trả `created` (ghi log, đọc lại, `deleteEntry` trả false) thành `uncertain`/`storage` và dừng lô; tiêu đề ADR; D-12 thêm `forbidden`; "log đi" mở hộp khi `serverToday` tải xong |
