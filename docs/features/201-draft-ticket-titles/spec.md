# 201 — Bảng nháp hiện title ticket, nói rõ ticket nào có nhiều dòng

- Trạng thái: done
- Tool: worklog-assistant
- Context: Worklog (`tools/worklog-assistant/contexts/worklog`): một use case và một route chỉ đọc mới; đếm dòng cùng ticket là việc của web
- Cần UI: có (phần `f`, phiên Claude Code; mục UI bên dưới)
- Epic: `docs/product/epics/worklog-auto-log.md` (V2, mốc 1). Chiến dịch: `worklog-auto-log`, mục 201b (backend) và 201f

## User story
Là người soát nháp trước khi log work, tôi muốn thấy title của từng ticket, và biết ticket nào có nhiều dòng với tổng giờ bao nhiêu, để nhận ra dòng gắn sai ticket hay bị kể hai lần trước khi nó lên Jira.

## Hành trình
Vai: member log work (`docs/product/users.md`). Cuối ngày mở "Soạn log" → bảng nháp hiện ngay với mã ticket như hiện nay → title lần lượt hiện cạnh mã → hai dòng SM-1 đều nói ticket này có 2 dòng, tổng 3h → thấy một dòng nằm dưới title lạ, sửa mã rồi Lưu. Lỗi (Jira chậm hoặc hỏng): bảng vẫn soạn, lưu, log được; chỗ title nói chưa đọc được.

## Acceptance criteria

```gherkin
Background:
  Given mai dùng được Worklog Assistant, đã kết nối Jira
  And Jira có SM-1 "Sửa form đăng nhập" và SM-2 "Họp tuần"
  And nháp hôm nay của mai theo thứ tự: A (SM-1, 1h), B (SM-2, 30m), C (SM-1, 2h), D (chưa có ticket, 15m)

Scenario: AC-1 Thấy title của ticket
  When mai mở bảng nháp hôm nay
  Then cạnh SM-1 có "Sửa form đăng nhập", cạnh SM-2 có "Họp tuần"
  And mỗi ticket chỉ đọc một lần dù có nhiều dòng

Scenario: AC-2 Ticket có nhiều dòng thì nói ra, thứ tự giữ nguyên
  When mai mở bảng nháp hôm nay
  Then thứ tự trên bảng là A, B, C, D, đánh số 1, 2, 3, 4 như đã lưu
  And dòng A và C đều nói SM-1 có 2 dòng, tổng 3h; dòng B và D không có câu đó
  And log lên Jira vẫn ra hai worklog SM-1 riêng, 1h và 2h, đúng mô tả từng dòng

Scenario: AC-3 Bảng không chờ Jira
  Given Jira trả lời chậm
  When mai mở bảng nháp
  Then các dòng, nút Lưu và nút log dùng được ngay, trước khi có title nào

Scenario: AC-4 Ticket không xem được
  Given nháp có dòng gắn XX-9 (Jira trả 404) và dòng gắn SM-3 (Jira trả 403)
  Then cạnh XX-9 nói không tìm thấy hoặc không có quyền xem, cạnh SM-3 nói Jira từ chối cho xem
  And title của các ticket khác vẫn hiện, không dòng nào bị khoá

Scenario: AC-5 Jira hỏng giữa chừng
  Given Jira đọc được SM-1 rồi lỗi
  Then title SM-1 vẫn hiện; các ticket còn lại nói chưa đọc được, không nói là không tồn tại
  And mai đọc lại được mà không phải tải lại trang
  And vẫn sửa, lưu và mở hộp log được

Scenario: AC-6 Chưa kết nối Jira, hoặc token cần nhập lại
  Then bảng nháp vẫn soạn và lưu được, chỉ có mã ticket; không thêm một thông báo kết nối thứ hai cạnh thông báo của khối "Đã log"

Scenario: AC-7 Chỉ là cách hiển thị
  Then đọc title cho bảng nháp không ghi gì vào nháp hay Jira, và không đưa title đó vào lượt chat với AI
  And title và câu đếm dòng hiện ra không làm bảng thành "có thay đổi chưa lưu"

Scenario: AC-8 Không lộ dữ liệu
  Then title chỉ tới chính người có quyền xem ticket đó trên Jira, đọc bằng kết nối của họ
  And log của app không có mã ticket, title, địa chỉ Jira hay token

Scenario: AC-9 Đang sửa mã ticket
  When mai gõ lại mã ticket của dòng B
  Then trong lúc gõ không đọc Jira và chưa lưu mã gõ dở; title cũ không còn đứng cạnh mã mới
  And rời ô ticket hoặc đóng dòng thì mã được lưu, title mới được đọc, câu đếm dòng tính theo mã mới

Scenario: AC-10 Dòng nháp để đọc, không phải form
  When mai mở bảng nháp hôm nay
  Then mỗi dòng hiện gọn mã ticket, title, giờ và mô tả dạng chữ, không có ô nhập nào
  And mỗi dòng có sẵn nút bút "Sửa dòng N", không cần rê chuột mới thấy
  And cạnh bút có sẵn nút "Xoá dòng N", bấm là xoá ngay, có Hoàn tác
  And dòng thiếu giờ, chưa có ticket, ngoài bộ rule hay bị lần kiểm trước chặn vẫn nói rõ ngay ở dạng đọc

Scenario: AC-11 Bấm bút thì sửa ngay tại chỗ
  When mai bấm bút ở dòng B
  Then chỉ dòng B mở ô ticket, giờ, mô tả; con trỏ ở ô ticket; các dòng phía trên không xê dịch
  And bấm bút ở dòng C thì dòng B đóng lại, chữ vừa sửa vẫn còn và được lưu
  And bấm "Xong" hoặc Escape thì dòng đóng, giữ chữ đã sửa, focus về nút bút của dòng đó

Scenario: AC-12 Tự lưu nháp
  When mai sửa giờ hoặc mô tả rồi ngừng gõ
  Then nháp tự lưu, bảng nói đang lưu rồi đã lưu; không cần nút Lưu nháp
  And lưu xong khi mai còn đang gõ thì chữ, con trỏ và dòng đang mở không đổi
  And ô sai thì chỗ sai nói lỗi, bảng nói chưa lưu được; sửa đúng thì tự lưu lại
  And app không phản hồi thì chữ còn nguyên, có nút thử lại
  And nháp đã đổi ở nơi khác thì không đè, nói rõ và cho tải bản mới nhất
  And bấm Log hay chuyển ngày khi còn chữ chưa lưu thì lưu xong mới làm tiếp; lưu không được thì dừng và nói lý do

Scenario: AC-14 Lỡ tay thì lấy lại được
  When mai vừa sửa hoặc xoá một dòng
  Then có Hoàn tác, bấm thì mã, giờ, mô tả và vị trí của dòng về như trước và được lưu lại

Scenario: AC-13 Thêm dòng
  When mai bấm Thêm dòng
  Then dòng mới ở cuối bảng mở sẵn để nhập, con trỏ ở ô ticket
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-4, AC-5, AC-6 | e2e (201f) + unit | `e2e/specs/201-draft-ticket-titles.spec.ts`; `application/read-ticket-titles.test.ts`, `http/worklog-assistant-api.test.ts` |
| AC-2, AC-3, AC-9 | e2e (201f) + unit web | như trên |
| AC-7 | e2e (201f) + unit | như trên; luật L17 ở `apps/app/src/architecture.test.ts` |
| AC-10 tới AC-13 | e2e (201f) + unit web | như trên |
| AC-8 | unit | `application/read-ticket-titles.test.ts`, `application/jira-line.test.ts` |

## Quyết định thiết kế
- **D-1 Route riêng, gọi sau khi bảng đã hiện.** `GET /drafts` chỉ đọc DB và được web tải lại mỗi khi focus và sau lượt chat; gắn title vào đó thì mỗi lần như vậy bảng phải chờ Jira, và Jira hỏng là mất bảng.
- **D-2 Web gửi khoá ticket, không gửi ngày.** Web chỉ hỏi khoá chưa có kết quả, nên thêm một dòng hay đổi ngày không đọc lại cả bảng. Khoá do trình duyệt gửi không mở thêm quyền: server đọc bằng kết nối Jira của chính người đó, như khi họ lưu dòng ấy rồi mở hộp log.
- **D-3 Đọc tuần tự, trần 30 khoá mỗi lần** (`readIssue` của 096, 10 giây mỗi ticket, hạn tổng 30 giây). 30 bằng số dòng tối đa của một ngày. Vòng đọc dùng chung với 093b (`readIssuesInOrder`).
- **D-4 Giữ kết quả một phần.** Khác hộp log (096 đòi đọc đủ vì sắp ghi): ở đây title chỉ để nhìn, có bao nhiêu hiện bấy nhiêu. Trừ 401: token hỏng nên trả `needs_reentry` và đánh dấu kết nối, như mọi lần đọc khác.
- **D-5 Không lưu title ở server,** cả DB lẫn bộ nhớ: title đổi trên Jira, và quyền xem của từng người khác nhau. Trang giữ trong lúc mở.
- **D-6 Không gom dòng, không đổi thứ tự** (user chọn 2026-12-29, thay cho "nhóm khi xem"). Bảng giữ thứ tự đã lưu: thứ tự đó quyết giờ bắt đầu của worklog (`placeStarts`, 192) và là số dòng AI thấy trong prompt. Bản gom nhóm làm số dòng nhảy 1, 3, 2 và tiêu đề không có chỗ cố định; user và `user-tester` đều thấy khó đọc. Ticket có nhiều dòng thì từng dòng nói số dòng và tổng giờ.

- **D-7 Dòng nháp mặc định ở dạng đọc, bấm bút mới sửa** (user yêu cầu 2026-12-29). Nút bút luôn thấy được, không chỉ khi rê chuột: màn cảm ứng và bàn phím không có rê chuột. Mỗi lúc một dòng mở. Đóng dòng thì nháp tự lưu (D-8). Mở và đóng có chuyển động ngắn, tắt khi hệ điều hành đặt giảm chuyển động. E2e đã khoá gõ thẳng vào ô (095, 096, 099, 114, 144, 192, 203) phải thêm bước mở dòng.

- **D-8 Tự lưu nháp** (user yêu cầu trên canvas 2026-12-29, thay nút "Lưu nháp" và "Huỷ thay đổi"). Giờ và mô tả lưu sau khi ngừng gõ khoảng 1,5 giây; mã ticket chỉ lưu khi rời ô hoặc đóng dòng, vì "SM-1" gõ dở của "SM-12" vẫn là mã đúng dạng. Đóng dòng, thêm, xoá, rời trang thì lưu ngay. `PUT` ghi cả ngày nên mỗi lúc một request, request sau dùng phiên bản mới nhất; một dòng sai làm cả ngày chưa lưu được, phải nói rõ dòng nào. Lưu xong gộp phiên bản và id vào form, không dựng lại dòng (server cắt khoảng trắng cuối). Dòng mới trống hoàn toàn thì chưa lưu. Backend không đổi. Ví dụ học (099) chốt lúc log nên không bị ảnh hưởng. Hoàn tác xoá tạo dòng mới (id mới): chữ, giờ, mã, vị trí đủ, nhưng mất nhãn "AI" và dòng đó không thành ví dụ học; chấp nhận để không phải thêm đường khôi phục ở backend.

Phương án đã loại: gắn title vào `GET /drafts` (D-1); một lần `search` với JQL `key in (…)` (nhanh hơn, nhưng thêm một lời gọi mới vào cổng Jira cho cả hai loại, và theo tài liệu của Atlassian một khoá không tồn tại có thể làm hỏng cả câu JQL: **chưa kiểm trên Jira thật**); đọc song song (nhanh hơn, dồn tải lên Jira công ty, ngược với cách đọc tuần tự của ADR-0044). Nếu dùng thật thấy chậm thì xem lại hai cách sau.

## Hợp đồng API (cho 201f)

**`GET /api/worklog-assistant/ticket-titles?keys=SM-1,SM-2`** (`read`, `Cache-Control: no-store`). `keys`: đúng một lần, 1–30 khoá **chữ hoa, đúng dạng, không lặp**, cách nhau dấu phẩy.

| Status | Thân | Khi |
|---|---|---|
| 200 | `{ tickets: Array<{ key, status, summary }>, stopped }` | Đọc xong, kể cả khi dừng giữa chừng |
| 400 | `{ error: "invalid_input" }` | `keys` thiếu, sai dạng, lặp, quá 30; khoá query lạ |
| 409 | `{ error: "jira_url_not_set" \| "not_connected" \| "needs_reentry" }` | Chưa có địa chỉ Jira, chưa kết nối, token hỏng (kể cả vừa bị Jira từ chối ở lần này) |

- `tickets` đủ mọi khoá đã hỏi, đúng thứ tự hỏi. `status`: `ok` · `not_found` (404: không tồn tại **hoặc** không có quyền xem) · `forbidden` (403) · `unchecked` (chưa đọc được, không phải là không tồn tại).
- `summary: string | null`, khác `null` chỉ khi `ok`. `ok` mà `null`: Jira không trả title dùng được, chỉ hiện mã.
- `stopped`: `null`, hoặc lý do dừng: `{ kind: "unreachable", reason }` · `{ kind: "http", status }` · `{ kind: "redirect" }` · `{ kind: "not_jira" }`, cùng bảng câu với kiểm ticket bộ rule (093b).

Điều web phải lo:
- **Khoá để hỏi:** `logTicket` khác `null` của các dòng **đã lưu** trong ngày (server đã viết hoa và kiểm dạng), bỏ trùng, bỏ khoá đã có **kết quả**. `ok` (kể cả `summary: null`), `not_found`, `forbidden` đều là đã có kết quả; chỉ `unchecked` là chưa. Hỏi lại mọi khoá không có title mỗi lần dựng bảng sẽ thành vòng lặp. Không lấy từ ô đang gõ.
- **Sau mỗi lần lưu:** hỏi theo nháp trong response của `PUT` (web không tải lại `GET /drafts` lúc đó).
- **Title có sẵn không cần hỏi:** khối "Đã log trên Jira" cùng trang (`GET /worklogs`, `issueSummary`) và hộp log (`GET /log-batch/preview`), khi `issueSummary` khác `null`. Không chờ khối "Đã log" đọc xong mới hỏi: khối đó có thể mất tới 30 giây.
- **Giữ kết quả trong lúc trang mở.** `unchecked` hỏi lại khi người dùng bấm đọc lại, mở lại ngày hoặc Lưu; `not_found`, `forbidden` chỉ hỏi lại khi bấm đọc lại. Bỏ hết khi đổi người đăng nhập, đổi kết nối hay loại Jira. Query đắt nên để tắt theo `apps/app/web/CLAUDE.md`, không để focus hay luồng đẩy tự đọc lại. **Chấp nhận:** đổi kết nối Jira cùng loại ở tab khác thì trang đang mở còn giữ tiêu đề cũ tới khi tải lại: trang này không đọc dữ liệu kết nối (thêm là thêm một request mỗi lần mở), và kết nối mới vẫn phải là đúng tài khoản Jira đã liên kết (089), trừ khi admin gỡ liên kết hay đổi địa chỉ Jira.
- **Nhiều ticket thì chờ lâu:** 30 ticket đọc tuần tự có thể mất nhiều giây. Gửi từng nhóm khoảng 5 khoá, hết nhóm này tới nhóm kia, thì title hiện dần. Nhóm nào có `stopped`, trả 409 hay không có response thì thôi các nhóm sau; title đã có vẫn giữ.
- **409:** thường khối "Đã log" đã hiện thông báo kết nối nên không báo thêm (AC-6). Riêng `needs_reentry` mà khối đó đang hiện dữ liệu (token hỏng đúng giữa hai lần đọc) thì đọc lại khối đó để thông báo hiện ra.
- **Đổi ngày hay rời trang:** huỷ request, server dừng đọc.
- **Câu đếm dòng:** đếm theo `logTicket` đã lưu, chỉ các dòng mà ô ticket vẫn đang là mã đó; từ 2 dòng mới hiện. Tổng tính theo ô giờ đang hiện như dòng Tổng của bảng, không tính dòng thiếu hoặc sai giờ và nói rõ khi có. Dòng mới chưa lưu không tính.
- **Ticket log và tham chiếu khác nhau:** dự án kiểu B log nhiều việc vào một ticket, nên title là của ticket log và nhiều dòng một ticket là bình thường; đừng tô câu đếm như một lỗi.
- **E2e đã khoá sẽ bị ảnh hưởng:** `e2e/specs/096-log-batch.spec.ts` đếm tuyệt đối số lần đọc ticket ở hai chỗ (`jiraIssueReads()` bằng 2 và bằng 4), nên sẽ đỏ khi bảng tự đọc title. Hai chỗ bằng 0 trong file đó và thứ tự dòng ở 095, 096 không đổi. Quyền khoá lại đã có trong file campaign.
- **Thử "Jira chậm" (AC-3):** chặn route `ticket-titles` ở Playwright; Jira giả không có chế độ treo.

## Tác động domain
- Thuật ngữ mới: Title ticket của nháp (`ubiquitous-language.md`).
- Không event, port, bảng hay migration mới. ADR-0044 "Bổ sung 201".

## UI (nếu có)
Canvas: https://claude.ai/artifact/B8YfkVy3kdA6ZwsSr4aYRY (21 artboard). Không thêm token.

**Dạng đọc** (73px một dòng, app cũ 109px): lưới số | nội dung | giờ | hai icon 32px (bút, xoá), ngăn nhau bằng một đường kẻ. Hàng 1: số, mã (mono) và tiêu đề đậm, giờ, nút bút luôn hiện. Hàng 2: mô tả chữ thường, tối đa 3 hàng, nhãn "AI" ở cột số. Hàng 3 khi cần: câu đếm, ngoài bộ rule, chưa lưu, lỗi. Tiêu đề xuống dòng, không cắt.

**Dạng sửa** (171px): nền `--surface-1`, nhãn nhỏ nằm trên viền ô, chữ mã không dịch ngang. Ô ticket và giờ; tiêu đề, câu đếm; ô mô tả; hàng nút Xong | Chuyển ngày (Chuyển ngày từng dòng chỉ có ở dạng sửa; nút xoá luôn hiện cạnh bút).

**Chuyển động:** `height` và màu nền 160ms ease-out, ô mô tả và hàng nút `opacity` 120ms; đo chiều cao bằng JS rồi CSS transition. Bấm bút dòng khác thì đóng và mở cùng lúc, bù `scrollTop` để dòng vừa bấm đứng yên. Focus với `preventScroll`, mở xong mới `scrollIntoView({ block: "nearest" })`. Giảm chuyển động: đổi ngay, cuộn cũng không mượt.

**Bàn phím:** mở thì focus ô ticket ("Sửa dòng này" từ hộp log: mở dòng, focus đúng ô). Enter ở ô ticket, giờ = Xong, không gửi form; ở mô tả = xuống dòng. Escape = Xong, giữ chữ. Bỏ qua cả hai khi `isComposing` hoặc keyCode 229. Đóng: focus về bút. Xoá: bút dòng kế, dòng trước, rồi "Thêm dòng". Nút bút có `aria-expanded`, bấm lại thì đóng. Lượt chat trả lời không được đóng dòng đang sửa (e2e 192).

**Copy:** `Sửa dòng N` · `Xong` · `Chuyển ngày` · `Xoá dòng` · `Chưa có ticket` · `Chưa có description` · `Đang đọc tiêu đề…` · `Không tìm thấy trên Jira hoặc bạn không có quyền xem.` · `Jira từ chối cho bạn xem ticket này.` · `Chưa đọc được tiêu đề.` + `Đọc lại` / `Đọc lại 2 ticket` · `Đổi từ SM-2. Rời ô thì đọc tiêu đề mới.` (lưu hỏng: `Đổi từ SM-2, chưa lưu.`) · `SM-1 có 2 dòng, tổng 3h` · `SM-1 có 2 dòng, tổng 1h (1 dòng thiếu giờ chưa tính)`. `ok` không tiêu đề, 409, chưa kết nối: chỉ mã. Trình đọc màn hình sau Đọc lại: `Đã đọc xong tiêu đề ticket.` / `Vẫn chưa đọc được tiêu đề của 2 ticket.` Đọc lại hỏi mọi ticket `unchecked`, kèm `not_found`, `forbidden`.

**`data-testid` mới:** `worklog-board-entry` thêm `data-mode="read|edit"`; `worklog-board-entry-edit`, `-done`, `-ticket-text`, `-duration-text`, `-description-text`, `-missing-ticket`, `-unsaved`, `-changing` (`data-from`), `-ticket-count`; `worklog-board-title` (`data-ticket`, `data-status`: `loading`, `ok`, `not_found`, `forbidden`, `unchecked`), `worklog-board-title-retry`, `worklog-board-title-status` (`role="status"`). Testid cũ giữ nguyên.

**Thanh dưới** (cao cố định, chừa hai hàng): hàng 1 tình trạng lưu, hàng 2 việc bấm được, bên phải nút Log. Tình trạng: `Đã lưu` · `Đang sửa…` (từ phím đầu tới khi lưu) · `Đang lưu…` (chỉ khi quá 400ms hoặc vừa bấm Log, Chuyển ngày) · `Đã lưu lúc 10:02` · `Chưa lưu: dòng 2 sai giờ` / `sai mã ticket` / `có lỗi` / `Chưa lưu: 2 dòng có lỗi` / `Chưa lưu: app không phản hồi` · `Chưa log: dòng 2 sai giờ` · `Chưa chuyển: dòng 2 sai giờ`. Nút: `Tới dòng 2` · `Thử lại` · `Hoàn tác sửa dòng 2` · `Hoàn tác xoá SM-2` · `Hoàn tác xoá dòng 4`; màn hẹp đứng cạnh nút khác thì ghi `Hoàn tác`, aria-label đủ. Lúc chờ lưu: nút Log `Đang lưu nháp…`, nút Chuyển ngày `Đang lưu…`.

**Hoàn tác:** một bước, không đếm giờ; hiện khi đóng dòng đã sửa hoặc khi xoá; mất khi sửa chỗ khác, thêm dòng, đổi ngày, log, rời trang. Bỏ qua cú bấm thứ hai của double-click vào nút xoá.

**Lưu rồi mới làm:** Log, Chuyển ngày, đổi ngày, Gửi chat, "Log các ngày", rời trang trong app. Lưu không được thì dừng, dòng sai tự mở, focus đúng ô; rời trang thì hỏi. Đóng tab giữ cảnh báo của trình duyệt khi còn chữ chưa lưu. Đang chờ AI thì hoãn tự lưu; AI về mà không đổi ngày đang mở thì lưu tiếp, có đổi thì hiện khối "nháp đổi ở nơi khác" (sẵn có), dính trên thanh dưới. Đang đứng trong ô mã thì chưa lưu gì, vì `PUT` ghi cả ngày.

**Trình đọc màn hình:** chữ tình trạng không nằm trong vùng đọc tự động. Chỉ đọc lỗi lưu (mỗi câu một lần), `Đã lưu được nháp.` sau lỗi, `Đã xoá dòng 2. Có nút Hoàn tác ở cuối bảng.`, `Đã hoàn tác xoá SM-2.`

**`data-testid` phần lưu:** thêm `worklog-board-save-state` (`data-state`: `saved`, `editing`, `saving`, `failed`, `conflict`, `waiting`), `worklog-board-save-retry`, `worklog-board-undo`; giữ `worklog-board-first-error` ("Tới dòng N"), `-conflict`, `-reload`, `-log`, `-log-hint`, `-move-hint` (chỉ còn lý do `chat_pending`); bỏ `worklog-board-save`, `-discard`, `-dirty`, `-saved`, `-undo-discard`, `-issues`, `-save-error`.

**Làm rõ khi viết e2e:** dạng đọc hiện giá trị đã chuẩn hoá sau khi lưu (`sm-2` → `SM-2`, `1,5` → `1h 30m`), ô đang mở thì giữ chữ đang gõ. Nút chuyển ngày từng dòng có chữ `Chuyển ngày`, tên truy cập `Chuyển ngày dòng N`. Thiếu giờ thì cột giờ chỉ hiện "Thiếu giờ". Nhãn trên viền ô vẫn đi qua `data-label` và `::before` của `.cell` (e2e 192). `worklog-chat-log-blocked` không còn dùng cho lý do chưa lưu. Nút Log bật khi mới có dòng chưa lưu.

**E2e đã khoá mất hẳn hành vi cũ** (user duyệt cùng design 2026-12-29; các chỗ khác chỉ thêm bước mở dòng hoặc chờ tự lưu):

| File | Hành vi cũ | Thay bằng |
|---|---|---|
| 095 | Chưa lưu thì khoá Gửi, khoá đổi ngày; "Huỷ thay đổi" về bản đã lưu; nhiều sửa gộp một lần lưu | Lưu rồi làm tiếp; Hoàn tác từng dòng; mỗi lần ngừng gõ là một lần lưu |
| 096, 144 AC-1 | Chưa lưu thì khoá Log kèm câu nhắc | Bấm Log thì lưu rồi mở hộp |
| 192 | "Huỷ thay đổi" rồi hoàn tác; "log đi" bị từ chối khi chưa lưu; đăng xuất khi chưa lưu thì hỏi | Hoàn tác từng dòng; lưu rồi mở hộp; chỉ hỏi khi lưu không được |
| 203 AC-9 | Chưa lưu thì khoá Chuyển ngày | Lưu rồi mở hộp |

## Hiệu năng
- Cỡ dữ liệu thật và trần: ≤ 30 ticket mỗi lần hỏi, thân Jira ≤ 64 KiB mỗi ticket, chỉ giữ title.
- Mở màn hoặc bấm nút: bảng hiện như cũ, không chờ thêm gì. Sau đó một request đọc title, tối đa một lần gọi Jira cho mỗi ticket chưa biết.
- Gọi AI: không.
- Chờ quá 1 giây: đọc title từ vài ticket trở lên. Độ trễ thật của Jira: chưa đo.

## Ngoài phạm vi
- Gộp nhiều dòng thành một worklog: user đã chọn không gộp (epic, mục 3).
- Title của tham chiếu làm việc, link mở ticket từ bảng nháp, câu đếm dòng trong hộp log, đổi thứ tự dòng bằng tay (chưa hỏi rõ user có cần không).
- Cảnh báo ticket không có thật ngay ở bảng như một lỗi chặn: vẫn là việc của hộp log (096).

## Kế hoạch implement
1. `domain/ticket-title.ts`; `readIssuesInOrder` ở `application/jira-issue-check.ts` (093b dùng lại); `application/read-ticket-titles.ts`; dòng log `TICKET_TITLES`; route; composition root; luật L17.
2. (201f) design, e2e, web.

## Workflow log

| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-29 | Phiên duet tự soạn spec, không qua agent `analyst`. GATE 1 tự duyệt theo quyền uỷ của campaign |
| 201b-4 Implement | 2026-12-29 | Phiên duet tự viết, không qua agent `implementer` |
| 201b-6 Review | 2026-12-29 | Độc lập: `general-purpose` theo `reviewer.md` — REQUEST CHANGES: code không có must-fix; 1 must-fix ở hợp đồng cho 201f (số dòng khi nhóm lệch với thứ tự AI thấy), 4 should-fix (khoá đã có kết quả, xử lý 409, danh sách e2e bị ảnh hưởng, test truyền signal), 6 nit; đã sửa cả, phần sửa chưa review lại |
| advisor | 2026-12-29 | Bỏ qua: không endpoint Jira, port, migration hay phụ thuộc mới; phương án đã loại ghi ở "Quyết định thiết kế" và ADR-0044 "Bổ sung 201" |
| 201b-5 Verify | 2026-12-29 | Typecheck, unit, khoá e2e, migration, bundle xanh; **e2e chưa chạy** (phiên duet không có Chromium), phiên `f` chạy `pnpm verify` trước khi làm |
| User duyệt điểm tự chốt | 2026-12-29 | "Duyệt cả 12": số dòng theo thứ tự đã lưu; title hiện dần, server không lưu; dòng chưa có ticket thành một nhóm cuối bảng |
| 201f-2 Design | 2026-12-29 | Agent `designer`, canvas ở mục UI. GATE 2 orchestrator tự duyệt theo quyền uỷ: dòng đang đổi ticket không tính vào tổng nhóm; thêm câu "Đang đổi từ…"; 096 AC-2 đổi thứ tự dòng nên cũng phải khoá lại |
| 201f-2 Design, xem lại | 2026-12-29 | **GATE 2 mở lại theo user:** "hơi khó phân biệt", "không order được", thêm tiêu đề kiểu này chưa hợp lý. `user-tester` xem ảnh canvas (chưa có app để bấm): không có chỗ cố định cho tiêu đề (trên cụm hay dưới ô ticket), khó thấy cụm bắt đầu và kết thúc ở đâu, số 1, 3, 2, 4 trông như danh sách bị lộn hoặc xếp lại được, tiêu đề dài bị cắt đúng lúc cần đọc. Mục UI ở trên **chưa được duyệt**. Đang chờ user chọn hướng xếp dòng; e2e chưa viết, chưa khoá |
| User chọn hướng | 2026-12-29 | "A đi": không gom nhóm, giữ thứ tự đã lưu, dòng nào cũng có tiêu đề ở cùng một chỗ, ticket lặp thì ghi số dòng và tổng giờ. Thay điểm "nhóm khi xem" và "dòng chưa có ticket ở cuối" đã duyệt trước đó; AC-2, AC-7, AC-9, D-6 đổi theo. Backend không đổi |
| User thêm yêu cầu | 2026-12-29 | Dòng nháp gọn hơn: mặc định dạng đọc, bấm bút mới hiện form tại chỗ, không giật. Gộp vào 201 (cùng một dòng, tránh làm giao diện hai lần): AC-10 tới AC-13, D-7. Ảnh design gửi user xem trước khi khoá e2e |
| 201f-2 Design, vòng 3 | 2026-12-29 | Agent `designer` vẽ lại dạng đọc và sửa tại chỗ. **Đang chờ user duyệt ảnh và bản bấm thử**; duyệt xong thì viết e2e 201, sửa và khoá lại 095, 096, 099, 114, 144, 192, 203 |
| User góp ý trên canvas | 2026-12-29 | "Tôi nghĩ nên để tự động lưu nháp sau khi user ngừng nhập": AC-9, AC-12, AC-14, D-8. Còn chờ user: dáng dòng |
| User góp ý trên canvas | 2026-12-29 | "Người dùng không biết vào edit mới xoá được, nên đặt icon xoá bên cạnh": nút xoá hiện sẵn cạnh bút (AC-10) |
| 201f-2 Design, vòng 4 | 2026-12-29 | Tự lưu, Hoàn tác, icon xoá. **Đang chờ user duyệt** design và bảng "E2e đã khoá mất hẳn hành vi cũ"; duyệt xong thì viết e2e 201, sửa và khoá lại 095, 096, 099, 114, 144, 192, 203 |
| GATE 2 | 2026-12-29 | User: "Dáng dòng ổn rồi", "Duyệt design này", sau khi xem ảnh, bản bấm thử và bảng hành vi cũ sẽ mất. Khoá lại e2e theo quyền uỷ của campaign |
| 201f-3 E2e | 2026-12-29 | Hai agent `e2e-writer`: 34 test mới, đỏ 34/34 vì thiếu tính năng (orchestrator tự chạy); sửa bảy file 095, 096, 099, 114, 144, 192, 203 theo bảng "mất hẳn hành vi cũ". **Chưa khoá:** `pnpm e2e:lock` bị chặn quyền trong phiên, `e2e:lock:check` đỏ tới khi khoá. Phần sau điểm đỏ của mỗi test chưa chạy được lần nào |
| 201f-4 Implement | 2026-12-29 | Agent `implementer`. Trần bundle worklog-assistant 265 lên 268 kB (đo 267,4). Orchestrator sửa hai lỗi kỹ thuật trong e2e, không đổi hành vi: 201 chờ thừa dấu chấm, 203 phải mở dòng trước khi bấm chuyển ngày |
| 201f-5b Dùng thử | 2026-12-29 | `user-tester` log đúng 5/5 dòng lên Jira giả. Đã sửa: Hoàn tác bỏ cả mã đã lưu trước đó; tooltip che số giờ. Tải lại khi mã chưa lưu: trình duyệt có hỏi, chữ còn (kiểm bằng Playwright). Chưa sửa: hộp log ở cửa sổ thấp phải cuộn mới soát hết dòng |
| 201f-5c Soát màn thật | 2026-12-29 | Designer soát: 2 phải sửa, 1 nên sửa, đã sửa cả; orchestrator tự xem lại ảnh, gồm Jira hỏng, app không phản hồi, xung đột ở 1440 và 390. Chưa chụp dòng có nhãn "AI" kèm "Ngoài bộ rule". Đã gửi user ảnh |
| 201f-6 Review | 2026-12-29 | Độc lập: agent `reviewer`, vòng 1: CHANGES_REQUESTED (3 must, 8 should); vòng 2: mọi mục đã đóng, 1 must-fix mới (đọc lại nháp xoá lần hoàn tác chưa gửi được). Orchestrator sửa đúng theo đề xuất kèm test đỏ trước, chưa review lại lần nữa. Còn 2 nit khi "log đi" đang đợi rời ô mã, không mất dữ liệu |
| 201f-6b Có gì mới | 2026-12-29 | `whats-new.json`, 3 mục |
| 201f-5 Verify | 2026-12-29 | Trên 739f9093: typecheck, unit 9816, migration, bundle xanh; e2e 1868/1868 (ba phần song song). `e2e:lock:check` chờ khoá tám file |
| 201f-3 Khoá e2e | 2026-12-29 | `pnpm e2e:lock` đã chạy: 201 mới, khoá lại 095, 096, 099, 114, 144, 192, 203; `e2e:lock:check` xanh. Story đóng |
